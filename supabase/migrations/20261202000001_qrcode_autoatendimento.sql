-- ==============================================================================
-- T-SYSTEM BEACH — AUTOATENDIMENTO VIA QR CODE DE MESA E CARDÁPIO SINCRONIZADO
-- Data: 2026-12-02
-- Objetivo:
--   1. Adicionar tokens únicos não-enumeráveis (`qr_token`), toggle (`qr_ativo`),
--      PIN de sessão da mesa (`codigo_mesa`) e controle de posse de sub-comandas
--      (`comandas_tokens`) em `public.mesas`, além do modo de segurança na empresa.
--   2. Garantir ciclo automático de sessão: ao fechar/liberar mesa, PIN e tokens
--      de clientes são invalidados automaticamente via trigger.
--   3. Expor apenas RPCs SECURITY DEFINER para acesso público (`anon`), sem
--      abrir tabelas com dados sensíveis (ex.: `preco_custo`, financeiro, equipe).
--   4. Validar conflitos de cartão físico, autorização de sub-comandas e baixar
--      estoque atomicamente com lock `FOR UPDATE` em ordem determinística.
-- Script 100% idempotente.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- PASSO 1: EVOLUÇÃO DE SCHEMA
-- ------------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.mesas
  ADD COLUMN IF NOT EXISTS qr_token uuid NOT NULL DEFAULT gen_random_uuid(),
  ADD COLUMN IF NOT EXISTS qr_ativo boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS codigo_mesa text,
  ADD COLUMN IF NOT EXISTS comandas_tokens jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE UNIQUE INDEX IF NOT EXISTS idx_mesas_qr_token
  ON public.mesas (qr_token);

ALTER TABLE IF EXISTS public.empresas
  ADD COLUMN IF NOT EXISTS qr_modo_seguranca text NOT NULL DEFAULT 'aberto';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_empresas_qr_modo_seguranca'
  ) THEN
    ALTER TABLE public.empresas
      ADD CONSTRAINT chk_empresas_qr_modo_seguranca
      CHECK (qr_modo_seguranca IN ('aberto', 'codigo_mesa'));
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- PASSO 2: TRIGGER DE CICLO DE SESSÃO DA MESA (INVALIDA TOKENS AO LIBERAR MESA)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.gerenciar_ciclo_sessao_qr_mesa()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.qr_token IS NULL THEN
    NEW.qr_token := gen_random_uuid();
  END IF;

  IF NEW.qr_ativo IS NULL THEN
    NEW.qr_ativo := true;
  END IF;

  IF NEW.comandas_tokens IS NULL OR jsonb_typeof(NEW.comandas_tokens) <> 'object' THEN
    NEW.comandas_tokens := '{}'::jsonb;
  END IF;

  IF NEW.deletado_em IS NOT NULL OR COALESCE(NEW.status, 'livre') IN ('livre', 'desativada') THEN
    NEW.codigo_mesa := NULL;
    NEW.comandas_tokens := '{}'::jsonb;
  ELSIF NEW.status = 'ocupada' AND COALESCE(NEW.numero, 0) < 10000 THEN
    IF NEW.codigo_mesa IS NULL OR NEW.codigo_mesa !~ '^\d{4}$' THEN
      NEW.codigo_mesa := lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_gerenciar_ciclo_sessao_qr_mesa ON public.mesas;
CREATE TRIGGER tr_gerenciar_ciclo_sessao_qr_mesa
  BEFORE INSERT OR UPDATE ON public.mesas
  FOR EACH ROW
  EXECUTE FUNCTION public.gerenciar_ciclo_sessao_qr_mesa();

-- Preenche PIN de 4 dígitos para mesas físicas que já estejam ocupadas
UPDATE public.mesas
SET codigo_mesa = lpad((floor(random() * 9000) + 1000)::int::text, 4, '0')
WHERE status = 'ocupada'
  AND deletado_em IS NULL
  AND COALESCE(numero, 0) < 10000
  AND (codigo_mesa IS NULL OR codigo_mesa !~ '^\d{4}$');

-- ------------------------------------------------------------------------------
-- PASSO 3: HELPER INTERNO PARA RECONSTRUIR SUB-COMANDAS ATIVAS DA MESA
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._qr_extrair_subcomandas(
  p_nome_cliente text,
  p_itens jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mapa jsonb := '{}'::jsonb;
  v_ordem text[] := ARRAY[]::text[];
  v_elem jsonb;
  v_seg text;
  v_segs text[];
  v_num text;
  v_id text;
  v_nome text;
  v_match text[];
  v_slug text;
  v_chave_existente text;
  v_resultado jsonb := '[]'::jsonb;
  v_k text;
BEGIN
  -- 1. Mapeia sub-comandas já presentes nos itens da mesa
  IF p_itens IS NOT NULL AND jsonb_typeof(p_itens) = 'array' THEN
    FOR v_elem IN SELECT value FROM jsonb_array_elements(p_itens)
    LOOP
      v_num := regexp_replace(COALESCE(v_elem->>'numeroComanda', ''), '\D', '', 'g');
      IF v_num ~ '^\d+$' AND v_num::int BETWEEN 1 AND 99999 THEN
        v_num := (v_num::int)::text;
      ELSE
        v_num := '';
      END IF;

      v_id := COALESCE(
        NULLIF(trim(COALESCE(v_elem->>'comandaId', '')), ''),
        CASE WHEN v_num <> '' THEN 'cmd_' || v_num ELSE 'cmd_padrao' END
      );
      v_nome := upper(trim(COALESCE(v_elem->>'nomeClienteComanda', '')));

      IF NOT (v_mapa ? v_id) THEN
        v_mapa := jsonb_set(
          v_mapa,
          ARRAY[v_id],
          jsonb_build_object(
            'id', v_id,
            'numeroComanda', v_num,
            'nomeCliente', v_nome
          ),
          true
        );
        v_ordem := array_append(v_ordem, v_id);
      ELSIF COALESCE((v_mapa->v_id->>'nomeCliente'), '') = '' AND v_nome <> '' THEN
        v_mapa := jsonb_set(v_mapa, ARRAY[v_id, 'nomeCliente'], to_jsonb(v_nome), true);
      END IF;
    END LOOP;
  END IF;

  -- 2. Analisa segmentos de mesa.nome_cliente (ex: "JOAO | #105 MARIA | PEDRO")
  v_segs := regexp_split_to_array(COALESCE(p_nome_cliente, ''), '\|');
  IF v_segs IS NOT NULL THEN
    FOREACH v_seg IN ARRAY v_segs
    LOOP
      v_seg := trim(v_seg);
      IF v_seg = '' THEN
        CONTINUE;
      END IF;

      v_match := regexp_match(v_seg, '^#(\d+)\s*(.*)$');
      IF v_match IS NOT NULL THEN
        v_num := regexp_replace(v_match[1], '\D', '', 'g');
        IF v_num ~ '^\d+$' AND v_num::int BETWEEN 1 AND 99999 THEN
          v_num := (v_num::int)::text;
        ELSE
          v_num := '';
        END IF;
        v_nome := upper(trim(COALESCE(v_match[2], '')));
        v_id := CASE WHEN v_num <> '' THEN 'cmd_' || v_num ELSE 'cmd_padrao' END;

        IF NOT (v_mapa ? v_id) THEN
          v_mapa := jsonb_set(
            v_mapa,
            ARRAY[v_id],
            jsonb_build_object(
              'id', v_id,
              'numeroComanda', v_num,
              'nomeCliente', v_nome
            ),
            true
          );
          v_ordem := array_append(v_ordem, v_id);
        ELSIF COALESCE((v_mapa->v_id->>'nomeCliente'), '') = '' AND v_nome <> '' THEN
          v_mapa := jsonb_set(v_mapa, ARRAY[v_id, 'nomeCliente'], to_jsonb(v_nome), true);
        END IF;
      ELSE
        v_nome := upper(v_seg);
        v_chave_existente := NULL;

        FOREACH v_k IN ARRAY v_ordem
        LOOP
          IF COALESCE(v_mapa->v_k->>'numeroComanda', '') = ''
             AND upper(trim(COALESCE(v_mapa->v_k->>'nomeCliente', ''))) = v_nome THEN
            v_chave_existente := v_k;
            EXIT;
          END IF;
        END LOOP;

        IF v_chave_existente IS NULL THEN
          IF NOT (v_mapa ? 'cmd_padrao') THEN
            v_id := 'cmd_padrao';
          ELSE
            v_slug := regexp_replace(
              lower(translate(
                v_nome,
                'ÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑáàâãäéèêëíìîïóòôõöúùûüçñ',
                'AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn'
              )),
              '[^a-z0-9]+',
              '_',
              'g'
            );
            v_slug := trim(both '_' from COALESCE(v_slug, ''));
            v_id := 'cmd_cli_' || COALESCE(NULLIF(v_slug, ''), substr(md5(v_nome), 1, 8));
          END IF;

          IF NOT (v_mapa ? v_id) THEN
            v_mapa := jsonb_set(
              v_mapa,
              ARRAY[v_id],
              jsonb_build_object(
                'id', v_id,
                'numeroComanda', '',
                'nomeCliente', v_nome
              ),
              true
            );
            v_ordem := array_append(v_ordem, v_id);
          END IF;
        END IF;
      END IF;
    END LOOP;
  END IF;

  FOREACH v_k IN ARRAY v_ordem
  LOOP
    v_resultado := v_resultado || jsonb_build_array(v_mapa->v_k);
  END LOOP;

  RETURN v_resultado;
END;
$$;

REVOKE ALL ON FUNCTION public._qr_extrair_subcomandas(text, jsonb) FROM PUBLIC, anon, authenticated;

-- ------------------------------------------------------------------------------
-- PASSO 4: RPC PÚBLICA 1 — LEITURA DO CARDÁPIO E STATUS DA MESA VIA QR TOKEN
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
  v_ids_autorizados text[] := ARRAY[]::text[];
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
          v_ids_autorizados := array_append(v_ids_autorizados, v_cmd_id);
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

    IF array_length(v_ids_autorizados, 1) IS NOT NULL
       AND v_mesa.itens IS NOT NULL
       AND jsonb_typeof(v_mesa.itens) = 'array' THEN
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

        IF v_cmd_id = ANY(v_ids_autorizados) THEN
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
        END IF;
      END LOOP;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'estabelecimento', v_nome_estab,
    'mesa', jsonb_build_object(
      'numero', v_mesa.numero,
      'status', v_mesa.status,
      'exige_codigo_abertura', COALESCE(v_empresa.qr_modo_seguranca, 'aberto') = 'codigo_mesa'
    ),
    'categorias', v_categorias,
    'produtos', v_produtos,
    'comandas_mesa', v_comandas_mesa,
    'meus_itens', v_meus_itens,
    'codigo_mesa_compartilhavel',
      CASE
        WHEN array_length(v_ids_autorizados, 1) IS NOT NULL THEN v_mesa.codigo_mesa
        ELSE NULL
      END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.obter_cardapio_mesa_publico(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obter_cardapio_mesa_publico(uuid, text) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- PASSO 5: RPC PÚBLICA 2 — VINCULAR COMANDA EXISTENTE COM PIN DE 4 DÍGITOS
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.vincular_comanda_qrcode(
  p_qr_token uuid,
  p_comanda_id text,
  p_codigo_mesa text,
  p_chave_dispositivo text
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

  IF trim(COALESCE(p_codigo_mesa, '')) = '' OR trim(p_codigo_mesa) <> COALESCE(v_mesa.codigo_mesa, '') THEN
    RAISE EXCEPTION 'Código de 4 dígitos da mesa incorreto. Consulte o garçom ou o titular da comanda.';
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
-- PASSO 6: RPC PÚBLICA 3 — ENVIAR PEDIDO ATÔMICO VIA QR CODE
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
  v_empresa public.empresas%ROWTYPE;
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

  SELECT *
    INTO v_empresa
  FROM public.empresas
  WHERE id = v_mesa.empresa_id
  LIMIT 1;

  v_hash := md5(trim(p_chave_dispositivo) || ':' || v_mesa.id::text);
  v_tokens := CASE
    WHEN jsonb_typeof(v_mesa.comandas_tokens) = 'object' THEN v_mesa.comandas_tokens
    ELSE '{}'::jsonb
  END;

  v_codigo_mesa_atual := v_mesa.codigo_mesa;
  IF v_codigo_mesa_atual IS NULL OR v_codigo_mesa_atual !~ '^\d{4}$' THEN
    v_codigo_mesa_atual := lpad((floor(random() * 9000) + 1000)::int::text, 4, '0');
  END IF;

  -- Regra de segurança do estabelecimento
  IF COALESCE(v_empresa.qr_modo_seguranca, 'aberto') = 'codigo_mesa' THEN
    IF v_mesa.status <> 'ocupada' THEN
      RAISE EXCEPTION 'Solicite ao garçom a abertura da mesa e o código de 4 dígitos para fazer pedidos.';
    END IF;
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
      IF trim(COALESCE(p_codigo_mesa, '')) = '' OR trim(p_codigo_mesa) <> v_codigo_mesa_atual THEN
        RAISE EXCEPTION 'Informe o código de 4 dígitos da mesa para pedir em uma comanda já aberta.';
      END IF;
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
    IF COALESCE(v_empresa.qr_modo_seguranca, 'aberto') = 'codigo_mesa' THEN
      IF trim(COALESCE(p_codigo_mesa, '')) = '' OR trim(p_codigo_mesa) <> v_codigo_mesa_atual THEN
        RAISE EXCEPTION 'Código de 4 dígitos da mesa incorreto. Consulte o garçom para liberar sua comanda.';
      END IF;
    END IF;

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
              RAISE EXCEPTION 'A comanda #% já está aberta nesta mesa. Selecione-a em "Pedir em comanda aberta".', v_num_comanda;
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
            RAISE EXCEPTION 'Já existe uma comanda para % nesta mesa. Adicione seu sobrenome ou peça na comanda existente com o código de 4 dígitos.', v_nome_comanda;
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
    'numero_comanda', v_num_comanda,
    'codigo_mesa', v_codigo_mesa_atual
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_pedido_qrcode(uuid, text, text, text, text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_pedido_qrcode(uuid, text, text, text, text, text, text, jsonb) TO anon, authenticated;

-- ------------------------------------------------------------------------------
-- PASSO 7: RPCS ADMINISTRATIVAS AUTENTICADAS PARA GESTÃO DOS QR CODES
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.regenerar_qr_mesa(
  p_mesa_id bigint
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_empresa_id uuid := public.meu_empresa_id();
  v_novo_token uuid := gen_random_uuid();
BEGIN
  IF v_empresa_id IS NULL THEN
    RAISE EXCEPTION 'Sessão inválida.';
  END IF;

  IF NOT (
    public.is_admin_workspace()
    OR public.usuario_tem_permissao('mesas')
    OR public.usuario_tem_permissao('configuracoes')
  ) THEN
    RAISE EXCEPTION 'Sem permissão para regenerar QR Code das mesas.';
  END IF;

  IF NOT public.assinatura_empresa_ativa(v_empresa_id) THEN
    RAISE EXCEPTION 'Assinatura inativa.';
  END IF;

  UPDATE public.mesas
  SET
    qr_token = v_novo_token,
    codigo_mesa = CASE
      WHEN status = 'ocupada' THEN lpad((floor(random() * 9000) + 1000)::int::text, 4, '0')
      ELSE NULL
    END,
    comandas_tokens = '{}'::jsonb
  WHERE id = p_mesa_id
    AND empresa_id = v_empresa_id
    AND deletado_em IS NULL
    AND COALESCE(numero, 0) < 10000;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Mesa não encontrada.';
  END IF;

  RETURN v_novo_token;
END;
$$;

REVOKE ALL ON FUNCTION public.regenerar_qr_mesa(bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.regenerar_qr_mesa(bigint) TO authenticated;

CREATE OR REPLACE FUNCTION public.alternar_qr_ativo_mesa(
  p_mesa_id bigint DEFAULT NULL,
  p_ativo boolean DEFAULT true
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_empresa_id uuid := public.meu_empresa_id();
BEGIN
  IF v_empresa_id IS NULL THEN
    RAISE EXCEPTION 'Sessão inválida.';
  END IF;

  IF NOT (
    public.is_admin_workspace()
    OR public.usuario_tem_permissao('mesas')
    OR public.usuario_tem_permissao('configuracoes')
  ) THEN
    RAISE EXCEPTION 'Sem permissão para alterar status do QR Code.';
  END IF;

  IF NOT public.assinatura_empresa_ativa(v_empresa_id) THEN
    RAISE EXCEPTION 'Assinatura inativa.';
  END IF;

  IF p_mesa_id IS NULL THEN
    UPDATE public.mesas
    SET qr_ativo = COALESCE(p_ativo, true)
    WHERE empresa_id = v_empresa_id
      AND deletado_em IS NULL
      AND COALESCE(numero, 0) < 10000;
  ELSE
    UPDATE public.mesas
    SET qr_ativo = COALESCE(p_ativo, true)
    WHERE id = p_mesa_id
      AND empresa_id = v_empresa_id
      AND deletado_em IS NULL
      AND COALESCE(numero, 0) < 10000;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.alternar_qr_ativo_mesa(bigint, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.alternar_qr_ativo_mesa(bigint, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.atualizar_config_qr_empresa(
  p_modo_seguranca text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_empresa_id uuid := public.meu_empresa_id();
BEGIN
  IF v_empresa_id IS NULL THEN
    RAISE EXCEPTION 'Sessão inválida.';
  END IF;

  IF NOT (public.is_admin_workspace() OR public.usuario_tem_permissao('configuracoes')) THEN
    RAISE EXCEPTION 'Sem permissão para alterar a segurança do QR Code.';
  END IF;

  IF NOT public.assinatura_empresa_ativa(v_empresa_id) THEN
    RAISE EXCEPTION 'Assinatura inativa.';
  END IF;

  IF p_modo_seguranca NOT IN ('aberto', 'codigo_mesa') THEN
    RAISE EXCEPTION 'Modo de segurança inválido.';
  END IF;

  UPDATE public.empresas
  SET qr_modo_seguranca = p_modo_seguranca
  WHERE id = v_empresa_id;
END;
$$;

REVOKE ALL ON FUNCTION public.atualizar_config_qr_empresa(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.atualizar_config_qr_empresa(text) TO authenticated;

NOTIFY pgrst, 'reload schema';
