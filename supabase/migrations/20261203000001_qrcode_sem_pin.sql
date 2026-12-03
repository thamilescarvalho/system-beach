-- ==============================================================================
-- T-SYSTEM BEACH — QR CODE SEM PIN (EXPERIÊNCIA DIRETA DE 1 TOQUE NA MESA)
-- Data: 2026-12-03
-- Objetivo:
--   1. Remover a exigência de código PIN de 4 dígitos para abrir ou entrar em
--      comandas pelo QR Code da mesa, mantendo segurança (qr_token UUID,
--      controle qr_ativo, lock FOR UPDATE, estoque atômico, anti-flood 3s e
--      validação de conflitos de ficha/nome).
--   2. Preservar assinaturas das RPCs públicas existentes para compatibilidade
--      total com clientes ativos.
-- Script 100% idempotente.
-- ==============================================================================

-- Garante que todos os estabelecimentos operem no modo aberto (sem PIN)
UPDATE public.empresas
SET qr_modo_seguranca = 'aberto'
WHERE qr_modo_seguranca <> 'aberto';

-- ------------------------------------------------------------------------------
-- RPC PÚBLICA 1 — LEITURA DO CARDÁPIO E COMANDAS DA MESA SEM PIN
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.obter_cardapio_mesa_publico(
  p_qr_token uuid,
  p_chave_dispositivo text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mesa public.mesas%ROWTYPE;
  v_empresa public.empresas%ROWTYPE;
  v_nome_estab text;
  v_hash text;
  v_categorias jsonb;
  v_produtos jsonb;
  v_subs_raw jsonb;
  v_sub jsonb;
  v_comandas_mesa jsonb := '[]'::jsonb;
  v_meus_itens jsonb := '[]'::jsonb;
  v_elem jsonb;
  v_cmd_id text;
  v_autorizada boolean;
  v_hashes_json jsonb;
BEGIN
  IF p_qr_token IS NULL THEN
    RETURN jsonb_build_object('erro', 'MESA_NAO_ENCONTRADA');
  END IF;

  SELECT *
    INTO v_mesa
  FROM public.mesas
  WHERE qr_token = p_qr_token
    AND deletado_em IS NULL
    AND COALESCE(numero, 0) < 10000
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('erro', 'MESA_NAO_ENCONTRADA');
  END IF;

  IF NOT public.assinatura_empresa_ativa(v_mesa.empresa_id) THEN
    RETURN jsonb_build_object('erro', 'ESTABELECIMENTO_INDISPONIVEL');
  END IF;

  SELECT *
    INTO v_empresa
  FROM public.empresas
  WHERE id = v_mesa.empresa_id
  LIMIT 1;

  v_nome_estab := COALESCE(
    NULLIF(trim(COALESCE(v_empresa.nome_exibicao, '')), ''),
    NULLIF(trim(COALESCE(v_empresa.nome_fantasia, '')), ''),
    'Cardápio Digital'
  );

  IF NOT COALESCE(v_mesa.qr_ativo, true) THEN
    RETURN jsonb_build_object(
      'erro', 'QR_PAUSADO',
      'estabelecimento', v_nome_estab,
      'numero_mesa', v_mesa.numero
    );
  END IF;

  IF length(trim(COALESCE(p_chave_dispositivo, ''))) >= 16 THEN
    v_hash := md5(trim(p_chave_dispositivo) || ':' || v_mesa.id::text);
  ELSE
    v_hash := NULL;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'nome', c.nome,
        'icone', COALESCE(c.icone, 'Package'),
        'ordem', COALESCE(c.ordem, 0)
      )
      ORDER BY COALESCE(c.ordem, 0) ASC, c.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_categorias
  FROM public.categorias c
  WHERE c.empresa_id = v_mesa.empresa_id
    AND c.deletado_em IS NULL
    AND COALESCE(c.ativo, true) = true;

  -- Nunca retorna preco_custo ou dados internos administrativos
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'nome', p.nome,
        'preco', p.preco,
        'categoria', p.categoria,
        'subcategoria', p.subcategoria,
        'setor', p.setor,
        'imagem_url', p.imagem_url,
        'estoque', p.estoque,
        'ativo', true
      )
      ORDER BY p.nome ASC
    ),
    '[]'::jsonb
  )
  INTO v_produtos
  FROM public.produtos p
  WHERE p.empresa_id = v_mesa.empresa_id
    AND p.deletado_em IS NULL
    AND COALESCE(p.ativo, true) = true
    AND p.id NOT IN (998, 999);

  IF v_mesa.status = 'ocupada' THEN
    v_subs_raw := public._qr_extrair_subcomandas(v_mesa.nome_cliente, v_mesa.itens);

    FOR v_sub IN SELECT value FROM jsonb_array_elements(v_subs_raw)
    LOOP
      v_cmd_id := v_sub->>'id';
      v_autorizada := false;

      IF v_hash IS NOT NULL
         AND jsonb_typeof(v_mesa.comandas_tokens) = 'object'
         AND (v_mesa.comandas_tokens ? v_cmd_id) THEN
        v_hashes_json := v_mesa.comandas_tokens->v_cmd_id->'hashes';
        IF jsonb_typeof(v_hashes_json) = 'array' AND v_hashes_json ? v_hash THEN
          v_autorizada := true;
        END IF;
      END IF;

      v_comandas_mesa := v_comandas_mesa || jsonb_build_array(
        jsonb_build_object(
          'id', v_cmd_id,
          'numeroComanda', COALESCE(v_sub->>'numeroComanda', ''),
          'nomeCliente', COALESCE(v_sub->>'nomeCliente', ''),
          'autorizadaNesteAparelho', v_autorizada
        )
      );
    END LOOP;

    -- Retorna itens da mesa com identificação da sub-comanda para consulta em tempo real
    IF v_mesa.itens IS NOT NULL AND jsonb_typeof(v_mesa.itens) = 'array' THEN
      FOR v_elem IN SELECT value FROM jsonb_array_elements(v_mesa.itens)
      LOOP
        v_cmd_id := COALESCE(
          NULLIF(trim(COALESCE(v_elem->>'comandaId', '')), ''),
          CASE
            WHEN regexp_replace(COALESCE(v_elem->>'numeroComanda', ''), '\D', '', 'g') <> ''
              THEN 'cmd_' || (regexp_replace(v_elem->>'numeroComanda', '\D', '', 'g')::int)::text
            ELSE 'cmd_padrao'
          END
        );

        v_meus_itens := v_meus_itens || jsonb_build_array(
          jsonb_build_object(
            'id', v_elem->>'id',
            'produto', jsonb_build_object(
              'id', (v_elem->'produto'->>'id')::bigint,
              'nome', v_elem->'produto'->>'nome',
              'preco', COALESCE((v_elem->'produto'->>'preco')::numeric, 0),
              'categoria', COALESCE(v_elem->'produto'->>'categoria', ''),
              'imagem_url', v_elem->'produto'->>'imagem_url'
            ),
            'quantidade', COALESCE((v_elem->>'quantidade')::int, 1),
            'observacao', v_elem->>'observacao',
            'statusCozinha', COALESCE(v_elem->>'statusCozinha', 'pendente'),
            'horaPedido', v_elem->>'horaPedido',
            'comandaId', v_cmd_id,
            'numeroComanda', COALESCE(v_elem->>'numeroComanda', ''),
            'nomeClienteComanda', COALESCE(v_elem->>'nomeClienteComanda', '')
          )
        );
      END LOOP;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'estabelecimento', v_nome_estab,
    'qr_sem_pin', true,
    'mesa', jsonb_build_object(
      'numero', v_mesa.numero,
      'status', v_mesa.status,
      'exige_codigo_abertura', false
    ),
    'categorias', v_categorias,
    'produtos', v_produtos,
    'comandas_mesa', v_comandas_mesa,
    'meus_itens', v_meus_itens,
    'codigo_mesa_compartilhavel', NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.obter_cardapio_mesa_publico(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obter_cardapio_mesa_publico(uuid, text) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- RPC PÚBLICA 2 — VINCULAR COMANDA EXISTENTE SEM PIN (1 TOQUE)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.vincular_comanda_qrcode(
  p_qr_token uuid,
  p_comanda_id text,
  p_codigo_mesa text DEFAULT NULL,
  p_chave_dispositivo text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mesa public.mesas%ROWTYPE;
  v_hash text;
  v_subs jsonb;
  v_sub jsonb;
  v_sub_encontrada jsonb;
  v_tokens jsonb;
  v_entry jsonb;
  v_hashes jsonb;
BEGIN
  IF p_qr_token IS NULL THEN
    RAISE EXCEPTION 'QR Code inválido.';
  END IF;

  IF length(trim(COALESCE(p_chave_dispositivo, ''))) < 16 THEN
    RAISE EXCEPTION 'Identificador de dispositivo inválido. Recarregue a página.';
  END IF;

  SELECT *
    INTO v_mesa
  FROM public.mesas
  WHERE qr_token = p_qr_token
    AND deletado_em IS NULL
    AND COALESCE(numero, 0) < 10000
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mesa não encontrada para este QR Code.';
  END IF;

  IF NOT public.assinatura_empresa_ativa(v_mesa.empresa_id) THEN
    RAISE EXCEPTION 'Cardápio indisponível no momento.';
  END IF;

  IF NOT COALESCE(v_mesa.qr_ativo, true) THEN
    RAISE EXCEPTION 'Pedidos via QR Code estão pausados nesta mesa.';
  END IF;

  IF v_mesa.status <> 'ocupada' THEN
    RAISE EXCEPTION 'Esta mesa ainda não possui uma comanda aberta.';
  END IF;

  v_subs := public._qr_extrair_subcomandas(v_mesa.nome_cliente, v_mesa.itens);
  FOR v_sub IN SELECT value FROM jsonb_array_elements(v_subs)
  LOOP
    IF (v_sub->>'id') = trim(COALESCE(p_comanda_id, '')) THEN
      v_sub_encontrada := v_sub;
      EXIT;
    END IF;
  END LOOP;

  IF v_sub_encontrada IS NULL THEN
    RAISE EXCEPTION 'A comanda selecionada não está mais aberta nesta mesa.';
  END IF;

  v_hash := md5(trim(p_chave_dispositivo) || ':' || v_mesa.id::text);
  v_tokens := CASE
    WHEN jsonb_typeof(v_mesa.comandas_tokens) = 'object' THEN v_mesa.comandas_tokens
    ELSE '{}'::jsonb
  END;
  v_entry := COALESCE(v_tokens->(v_sub_encontrada->>'id'), '{}'::jsonb);
  v_hashes := CASE
    WHEN jsonb_typeof(v_entry->'hashes') = 'array' THEN v_entry->'hashes'
    ELSE '[]'::jsonb
  END;

  IF NOT (v_hashes ? v_hash) THEN
    v_hashes := v_hashes || jsonb_build_array(v_hash);
  END IF;

  v_tokens := jsonb_set(
    v_tokens,
    ARRAY[v_sub_encontrada->>'id'],
    jsonb_build_object(
      'hashes', v_hashes,
      'nome', COALESCE(v_sub_encontrada->>'nomeCliente', ''),
      'numero_comanda', COALESCE(v_sub_encontrada->>'numeroComanda', '')
    ),
    true
  );

  UPDATE public.mesas
  SET comandas_tokens = v_tokens
  WHERE id = v_mesa.id;

  RETURN jsonb_build_object(
    'ok', true,
    'comanda_id', v_sub_encontrada->>'id',
    'nome_cliente', COALESCE(v_sub_encontrada->>'nomeCliente', ''),
    'numero_comanda', COALESCE(v_sub_encontrada->>'numeroComanda', '')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.vincular_comanda_qrcode(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.vincular_comanda_qrcode(uuid, text, text, text) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- RPC PÚBLICA 3 — ENVIAR PEDIDO ATÔMICO VIA QR CODE SEM PIN
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_pedido_qrcode(
  p_qr_token uuid,
  p_chave_dispositivo text,
  p_modo_comanda text,
  p_comanda_id text DEFAULT NULL,
  p_nome_cliente text DEFAULT NULL,
  p_numero_comanda text DEFAULT NULL,
  p_codigo_mesa text DEFAULT NULL,
  p_itens jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mesa public.mesas%ROWTYPE;
  v_hash text;
  v_tokens jsonb;
  v_entry jsonb;
  v_hashes jsonb;
  v_subs jsonb;
  v_sub jsonb;
  v_sub_encontrada jsonb;
  v_comanda_id_final text;
  v_nome_comanda text := '';
  v_num_comanda text := '';
  v_num_digitos text;
  v_num_int integer;
  v_novo_nome_mesa text;
  v_segmento_novo text;
  v_slug text;
  v_codigo_mesa_atual text;
  v_conflito_mesa record;
  v_conflito_sub jsonb;
  v_item_elem jsonb;
  v_prod_id bigint;
  v_qtd integer;
  v_obs text;
  v_prod_req record;
  v_prod public.produtos%ROWTYPE;
  v_novos_itens jsonb := '[]'::jsonb;
  v_item_obj jsonb;
  v_prod_obj jsonb;
  v_recent_item jsonb;
  v_ultima_hora timestamptz;
BEGIN
  IF p_qr_token IS NULL THEN
    RAISE EXCEPTION 'QR Code inválido.';
  END IF;

  IF length(trim(COALESCE(p_chave_dispositivo, ''))) < 16 THEN
    RAISE EXCEPTION 'Identificador de sessão inválido. Recarregue a página.';
  END IF;

  IF p_modo_comanda NOT IN ('nova', 'existente') THEN
    RAISE EXCEPTION 'Modo de comanda inválido.';
  END IF;

  IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) < 1 OR jsonb_array_length(p_itens) > 25 THEN
    RAISE EXCEPTION 'Selecione entre 1 e 25 itens para enviar o pedido.';
  END IF;

  -- Validação estrutural prévia dos itens
  FOR v_item_elem IN SELECT value FROM jsonb_array_elements(p_itens)
  LOOP
    IF COALESCE(v_item_elem->>'produto_id', '') !~ '^\d+$' THEN
      RAISE EXCEPTION 'Produto inválido na sacola.';
    END IF;
    v_prod_id := (v_item_elem->>'produto_id')::bigint;
    IF v_prod_id <= 0 OR v_prod_id IN (998, 999) THEN
      RAISE EXCEPTION 'Produto não permitido para pedido.';
    END IF;

    IF COALESCE(v_item_elem->>'quantidade', '') !~ '^\d+$' THEN
      RAISE EXCEPTION 'Quantidade inválida na sacola.';
    END IF;
    v_qtd := (v_item_elem->>'quantidade')::integer;
    IF v_qtd < 1 OR v_qtd > 50 THEN
      RAISE EXCEPTION 'A quantidade por item deve ficar entre 1 e 50 unidades.';
    END IF;
  END LOOP;

  -- Lock transacional na linha da mesa
  SELECT *
    INTO v_mesa
  FROM public.mesas
  WHERE qr_token = p_qr_token
    AND deletado_em IS NULL
    AND COALESCE(numero, 0) < 10000
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mesa não encontrada para este QR Code.';
  END IF;

  IF NOT public.assinatura_empresa_ativa(v_mesa.empresa_id) THEN
    RAISE EXCEPTION 'Este estabelecimento não está aceitando pedidos no momento.';
  END IF;

  IF NOT COALESCE(v_mesa.qr_ativo, true) THEN
    RAISE EXCEPTION 'Pedidos por QR Code estão temporariamente pausados nesta mesa. Chame o garçom.';
  END IF;

  v_hash := md5(trim(p_chave_dispositivo) || ':' || v_mesa.id::text);
  v_tokens := CASE
    WHEN jsonb_typeof(v_mesa.comandas_tokens) = 'object' THEN v_mesa.comandas_tokens
    ELSE '{}'::jsonb
  END;

  v_codigo_mesa_atual := v_mesa.codigo_mesa;
  IF v_codigo_mesa_atual IS NULL OR v_codigo_mesa_atual !~ '^\d{4}$' THEN
    v_codigo_mesa_atual := lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');
  END IF;

  v_subs := CASE
    WHEN v_mesa.status = 'ocupada' THEN public._qr_extrair_subcomandas(v_mesa.nome_cliente, v_mesa.itens)
    ELSE '[]'::jsonb
  END;
  v_novo_nome_mesa := trim(COALESCE(v_mesa.nome_cliente, ''));

  IF p_modo_comanda = 'existente' THEN
    IF v_mesa.status <> 'ocupada' THEN
      RAISE EXCEPTION 'Esta mesa ainda não possui comanda ativa para selecionar.';
    END IF;

    v_comanda_id_final := trim(COALESCE(p_comanda_id, ''));
    FOR v_sub IN SELECT value FROM jsonb_array_elements(v_subs)
    LOOP
      IF (v_sub->>'id') = v_comanda_id_final THEN
        v_sub_encontrada := v_sub;
        EXIT;
      END IF;
    END LOOP;

    IF v_sub_encontrada IS NULL THEN
      RAISE EXCEPTION 'A comanda selecionada não está mais aberta nesta mesa.';
    END IF;

    v_entry := COALESCE(v_tokens->v_comanda_id_final, '{}'::jsonb);
    v_hashes := CASE
      WHEN jsonb_typeof(v_entry->'hashes') = 'array' THEN v_entry->'hashes'
      ELSE '[]'::jsonb
    END;

    IF NOT (v_hashes ? v_hash) THEN
      v_hashes := v_hashes || jsonb_build_array(v_hash);
    END IF;

    v_nome_comanda := COALESCE(v_sub_encontrada->>'nomeCliente', '');
    v_num_comanda := COALESCE(v_sub_encontrada->>'numeroComanda', '');

    v_tokens := jsonb_set(
      v_tokens,
      ARRAY[v_comanda_id_final],
      jsonb_build_object(
        'hashes', v_hashes,
        'nome', v_nome_comanda,
        'numero_comanda', v_num_comanda
      ),
      true
    );
  ELSE
    -- p_modo_comanda = 'nova'
    v_nome_comanda := upper(trim(regexp_replace(COALESCE(p_nome_cliente, ''), '[|#\r\n\t]+', ' ', 'g')));
    v_nome_comanda := regexp_replace(v_nome_comanda, '\s+', ' ', 'g');
    IF length(v_nome_comanda) < 2 OR length(v_nome_comanda) > 40 THEN
      RAISE EXCEPTION 'Informe seu nome ou apelido (entre 2 e 40 caracteres) para identificar a comanda.';
    END IF;

    v_num_digitos := regexp_replace(COALESCE(p_numero_comanda, ''), '\D', '', 'g');
    IF v_num_digitos <> '' THEN
      IF length(v_num_digitos) > 6 THEN
        RAISE EXCEPTION 'Número de cartão da comanda inválido (1 a 99999).';
      END IF;
      v_num_int := v_num_digitos::integer;
      IF v_num_int < 1 OR v_num_int > 99999 THEN
        RAISE EXCEPTION 'Número de cartão da comanda inválido (1 a 99999).';
      END IF;
      v_num_comanda := v_num_int::text;

      -- Valida conflito do cartão físico em todas as mesas ocupadas da mesma empresa
      FOR v_conflito_mesa IN
        SELECT id, numero, nome_cliente, itens
        FROM public.mesas
        WHERE empresa_id = v_mesa.empresa_id
          AND status = 'ocupada'
          AND deletado_em IS NULL
      LOOP
        IF v_conflito_mesa.numero >= 10000 AND (v_conflito_mesa.numero - 10000)::text = v_num_comanda THEN
          RAISE EXCEPTION 'O cartão #% já está em uso em uma comanda avulsa ativa.', v_num_comanda;
        END IF;

        FOR v_conflito_sub IN
          SELECT value FROM jsonb_array_elements(
            public._qr_extrair_subcomandas(v_conflito_mesa.nome_cliente, v_conflito_mesa.itens)
          )
        LOOP
          IF COALESCE(v_conflito_sub->>'numeroComanda', '') = v_num_comanda THEN
            IF v_conflito_mesa.id = v_mesa.id THEN
              RAISE EXCEPTION 'A comanda #% já está aberta nesta mesa. Selecione-a na lista acima.', v_num_comanda;
            ELSE
              RAISE EXCEPTION 'O cartão #% já está em uso na Mesa %. Confira o número ou deixe em branco.', v_num_comanda, v_conflito_mesa.numero;
            END IF;
          END IF;
        END LOOP;
      END LOOP;

      v_comanda_id_final := 'cmd_' || v_num_comanda;
      v_segmento_novo := '#' || v_num_comanda || ' ' || v_nome_comanda;
    ELSE
      v_num_comanda := '';
      IF v_mesa.status <> 'ocupada' AND v_novo_nome_mesa = '' AND jsonb_array_length(COALESCE(v_mesa.itens, '[]'::jsonb)) = 0 THEN
        v_comanda_id_final := 'cmd_padrao';
        v_segmento_novo := v_nome_comanda;
      ELSE
        v_slug := regexp_replace(
          lower(translate(
            v_nome_comanda,
            'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑáàâãäéèêëíìîïóòôõöúùûüçñ',
            'AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn'
          )),
          '[^a-z0-9]+',
          '_',
          'g'
        );
        v_slug := trim(both '_' from COALESCE(v_slug, ''));
        v_comanda_id_final := 'cmd_cli_' || COALESCE(NULLIF(v_slug, ''), substr(md5(v_nome_comanda), 1, 8));

        FOR v_conflito_sub IN SELECT value FROM jsonb_array_elements(v_subs)
        LOOP
          IF (v_conflito_sub->>'id') = v_comanda_id_final
             OR upper(trim(COALESCE(v_conflito_sub->>'nomeCliente', ''))) = v_nome_comanda THEN
            RAISE EXCEPTION 'Já existe uma comanda para % nesta mesa. Toque nela na lista aberta ou adicione seu sobrenome.', v_nome_comanda;
          END IF;
        END LOOP;

        v_segmento_novo := v_nome_comanda;
      END IF;
    END IF;

    IF v_novo_nome_mesa = '' THEN
      v_novo_nome_mesa := v_segmento_novo;
    ELSE
      v_novo_nome_mesa := v_novo_nome_mesa || ' | ' || v_segmento_novo;
    END IF;

    v_tokens := jsonb_set(
      v_tokens,
      ARRAY[v_comanda_id_final],
      jsonb_build_object(
        'hashes', jsonb_build_array(v_hash),
        'nome', v_nome_comanda,
        'numero_comanda', v_num_comanda
      ),
      true
    );
  END IF;

  -- Proteção anti-flood / duplo clique na mesma comanda (janela de 3 segundos)
  IF v_mesa.itens IS NOT NULL AND jsonb_typeof(v_mesa.itens) = 'array' THEN
    FOR v_recent_item IN SELECT value FROM jsonb_array_elements(v_mesa.itens)
    LOOP
      IF COALESCE(v_recent_item->>'comandaId', 'cmd_padrao') = v_comanda_id_final
         AND COALESCE(v_recent_item->>'origemPedido', '') = 'qrcode'
         AND COALESCE(v_recent_item->>'horaPedido', '') <> '' THEN
        BEGIN
          v_ultima_hora := (v_recent_item->>'horaPedido')::timestamptz;
          IF (clock_timestamp() - v_ultima_hora) < interval '3 seconds' THEN
            RAISE EXCEPTION 'Pedido já recebido! Aguarde alguns segundos antes de enviar outro.';
          END IF;
        EXCEPTION WHEN invalid_text_representation THEN
          NULL;
        END;
      END IF;
    END LOOP;
  END IF;

  -- Bloqueia e valida o estoque de todos os produtos em ordem crescente de ID (evita deadlock)
  FOR v_prod_req IN
    SELECT
      (elem->>'produto_id')::bigint AS produto_id,
      SUM((elem->>'quantidade')::integer)::integer AS qtd_total
    FROM jsonb_array_elements(p_itens) AS elem
    GROUP BY (elem->>'produto_id')::bigint
    ORDER BY (elem->>'produto_id')::bigint ASC
  LOOP
    SELECT *
      INTO v_prod
    FROM public.produtos
    WHERE id = v_prod_req.produto_id
      AND empresa_id = v_mesa.empresa_id
      AND deletado_em IS NULL
    FOR UPDATE;

    IF NOT FOUND OR NOT COALESCE(v_prod.ativo, true) THEN
      RAISE EXCEPTION 'Um dos itens selecionados não está mais disponível no cardápio.';
    END IF;

    IF v_prod.estoque IS NOT NULL THEN
      IF v_prod.estoque < v_prod_req.qtd_total THEN
        RAISE EXCEPTION 'Estoque insuficiente para % (restam % un.). Ajuste sua sacola.',
          upper(v_prod.nome),
          GREATEST(0, v_prod.estoque);
      END IF;

      UPDATE public.produtos
      SET estoque = v_prod.estoque - v_prod_req.qtd_total
      WHERE id = v_prod.id;
    END IF;
  END LOOP;

  -- Monta itens oficiais compatíveis com Mesas, Comanda, Cozinha (KDS) e Caixa
  FOR v_item_elem IN SELECT value FROM jsonb_array_elements(p_itens)
  LOOP
    v_prod_id := (v_item_elem->>'produto_id')::bigint;
    v_qtd := (v_item_elem->>'quantidade')::integer;
    v_obs := trim(regexp_replace(COALESCE(v_item_elem->>'observacao', ''), '[\r\n\t]+', ' ', 'g'));
    IF length(v_obs) > 140 THEN
      v_obs := left(v_obs, 140);
    END IF;

    SELECT *
      INTO v_prod
    FROM public.produtos
    WHERE id = v_prod_id
      AND empresa_id = v_mesa.empresa_id
    LIMIT 1;

    v_prod_obj := jsonb_strip_nulls(
      jsonb_build_object(
        'id', v_prod.id,
        'nome', v_prod.nome,
        'preco', v_prod.preco,
        'categoria', v_prod.categoria,
        'subcategoria', v_prod.subcategoria,
        'setor', v_prod.setor,
        'imagem_url', v_prod.imagem_url,
        'ativo', true
      )
    );

    v_item_obj := jsonb_build_object(
      'id', 'item_qr_' || (floor(extract(epoch from clock_timestamp()) * 1000))::bigint::text || '_' || substr(md5(random()::text || clock_timestamp()::text), 1, 6),
      'produto', v_prod_obj,
      'quantidade', v_qtd,
      'statusCozinha', 'pendente',
      'horaPedido', to_jsonb(now()),
      'comandaId', v_comanda_id_final,
      'numeroComanda', v_num_comanda,
      'nomeClienteComanda', v_nome_comanda,
      'origemPedido', 'qrcode'
    );

    IF v_obs <> '' THEN
      v_item_obj := v_item_obj || jsonb_build_object('observacao', v_obs);
    END IF;

    v_novos_itens := v_novos_itens || jsonb_build_array(v_item_obj);
  END LOOP;

  UPDATE public.mesas
  SET
    status = 'ocupada',
    itens = COALESCE(v_mesa.itens, '[]'::jsonb) || v_novos_itens,
    nome_cliente = v_novo_nome_mesa,
    codigo_mesa = v_codigo_mesa_atual,
    comandas_tokens = v_tokens,
    garcom_nome = CASE
      WHEN v_mesa.garcom_id IS NULL AND COALESCE(trim(v_mesa.garcom_nome), '') = '' THEN 'Autoatendimento QR'
      ELSE v_mesa.garcom_nome
    END
  WHERE id = v_mesa.id;

  RETURN jsonb_build_object(
    'ok', true,
    'comanda_id', v_comanda_id_final,
    'nome_cliente', v_nome_comanda,
    'numero_comanda', v_num_comanda
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_pedido_qrcode(uuid, text, text, text, text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_pedido_qrcode(uuid, text, text, text, text, text, text, jsonb) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
