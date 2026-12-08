-- ==============================================================================
-- T-SYSTEM BEACH — MÓDULO QR CODES DAS MESAS + CONTRATAÇÃO AUTÔNOMA VIA PIX/MP
-- Data: 2026-12-07
-- Objetivos:
--   1. Registrar o módulo 'qrcodes' (cobrado_a_parte = true) em modulos_catalogo.
--   2. Permitir ao Super Admin atualizar preços sugeridos dos módulos via RPC.
--   3. Criar RPC segura e idempotente `confirmar_pagamento_modulo_mp` para
--      ativação/renovação automática de qualquer módulo após pagamento aprovado.
--   4. Blindar todas as RPCs públicas e administrativas de QR Code com
--      `empresa_tem_modulo(..., 'qrcodes')` no PostgreSQL.
-- Script 100% idempotente.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- PASSO 1: CATÁLOGO DE MÓDULOS ADICIONAIS
-- ------------------------------------------------------------------------------
INSERT INTO public.modulos_catalogo (id, nome, descricao, valor_mensal_sugerido, cobrado_a_parte, ordem)
VALUES (
  'qrcodes',
  'QR Codes das Mesas',
  'Autoatendimento na mesa com cardápio digital, fotos e envio direto para Bar e Cozinha',
  24.90,
  true,
  20
)
ON CONFLICT (id) DO UPDATE
SET nome = EXCLUDED.nome,
    descricao = EXCLUDED.descricao,
    cobrado_a_parte = true,
    ordem = EXCLUDED.ordem,
    atualizado_em = now();

UPDATE public.modulos_catalogo
SET valor_mensal_sugerido = 29.90,
    atualizado_em = now()
WHERE id = 'financeiro'
  AND valor_mensal_sugerido = 0;

-- ------------------------------------------------------------------------------
-- PASSO 2: RPC DO SUPER ADMIN PARA SINCRONIZAR PREÇOS DO CATÁLOGO DE MÓDULOS
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.super_admin_atualizar_precos_catalogo_modulos(
  p_precos jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_preco_fin numeric(10,2);
  v_preco_qr numeric(10,2);
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Acesso negado: apenas o Super Admin pode atualizar os preços do catálogo.'
      USING ERRCODE = '42501';
  END IF;

  IF p_precos IS NULL OR jsonb_typeof(p_precos) <> 'object' THEN
    RETURN;
  END IF;

  IF (p_precos ? 'financeiro') AND COALESCE(p_precos->>'financeiro', '') ~ '^\d+(\.\d+)?$' THEN
    v_preco_fin := round((p_precos->>'financeiro')::numeric, 2);
    IF v_preco_fin >= 0 AND v_preco_fin <= 100000 THEN
      UPDATE public.modulos_catalogo
      SET valor_mensal_sugerido = v_preco_fin,
          atualizado_em = now()
      WHERE id = 'financeiro';
    END IF;
  END IF;

  IF (p_precos ? 'qrcodes') AND COALESCE(p_precos->>'qrcodes', '') ~ '^\d+(\.\d+)?$' THEN
    v_preco_qr := round((p_precos->>'qrcodes')::numeric, 2);
    IF v_preco_qr >= 0 AND v_preco_qr <= 100000 THEN
      UPDATE public.modulos_catalogo
      SET valor_mensal_sugerido = v_preco_qr,
          atualizado_em = now()
      WHERE id = 'qrcodes';
    END IF;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.super_admin_atualizar_precos_catalogo_modulos(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_atualizar_precos_catalogo_modulos(jsonb) TO authenticated;

-- ------------------------------------------------------------------------------
-- PASSO 3: RPC SEGURA E IDEMPOTENTE DE ATIVAÇÃO DE MÓDULO APÓS PAGAMENTO MP
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirmar_pagamento_modulo_mp(
  p_empresa_id uuid,
  p_modulo_id text,
  p_ciclo_id text,
  p_dias_vigencia integer,
  p_valor_mensal numeric,
  p_valor_pago numeric,
  p_payment_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nome_modulo text;
  v_atual public.empresa_modulos;
  v_existia boolean;
  v_ciclo_mod text;
  v_ciclo_nome text;
  v_dias integer := GREATEST(1, COALESCE(p_dias_vigencia, 30));
  v_base_calc timestamptz;
  v_novo_venc timestamptz;
  v_valor_mensal numeric(10,2) := round(COALESCE(p_valor_mensal, 0), 2);
  v_valor_pago numeric(10,2) := round(COALESCE(p_valor_pago, 0), 2);
  v_agora timestamptz := now();
  v_mes_ano text;
  v_meses_nomes text[] := ARRAY[
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];
  v_competencia text;
  v_fatura_id text;
BEGIN
  IF NOT (
    COALESCE(auth.role(), '') = 'service_role'
    OR public.is_super_admin()
    OR (
      auth.uid() IS NOT NULL
      AND p_empresa_id = public.meu_empresa_id()
      AND public.is_admin_workspace()
    )
  ) THEN
    RAISE EXCEPTION 'Acesso negado para confirmar pagamento deste módulo.' USING ERRCODE = '42501';
  END IF;

  IF p_empresa_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.empresas WHERE id = p_empresa_id) THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  SELECT nome INTO v_nome_modulo
  FROM public.modulos_catalogo
  WHERE id = p_modulo_id;

  IF v_nome_modulo IS NULL THEN
    RAISE EXCEPTION 'Módulo inválido (%).', COALESCE(p_modulo_id, '');
  END IF;

  IF COALESCE(p_payment_id, '') !~ '^[0-9]{5,30}$' THEN
    RAISE EXCEPTION 'Identificador de pagamento inválido.';
  END IF;

  IF NOT (COALESCE(auth.role(), '') = 'service_role' OR public.is_super_admin()) THEN
    IF v_valor_mensal <= 0 OR v_valor_pago <= 0 THEN
      RAISE EXCEPTION 'Valor do pagamento inválido para ativação autônoma.';
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('mp_mod_' || p_payment_id));

  IF EXISTS (
    SELECT 1
    FROM public.faturas_assinatura
    WHERE payment_id_mp = p_payment_id
      AND empresa_id = p_empresa_id
      AND status = 'paga'
  ) THEN
    RETURN jsonb_build_object(
      'sucesso', true,
      'ja_processado', true,
      'modulo_id', p_modulo_id
    );
  END IF;

  v_ciclo_mod := CASE COALESCE(p_ciclo_id, 'mensal')
    WHEN 'trimestral' THEN 'trimestral'
    WHEN 'semestral' THEN 'semestral'
    WHEN 'anual' THEN 'anual'
    ELSE '30_dias'
  END;

  v_ciclo_nome := CASE COALESCE(p_ciclo_id, 'mensal')
    WHEN 'trimestral' THEN 'Trimestral'
    WHEN 'semestral' THEN 'Semestral'
    WHEN 'anual' THEN 'Anual'
    ELSE 'Mensal'
  END;

  SELECT * INTO v_atual
  FROM public.empresa_modulos
  WHERE empresa_id = p_empresa_id
    AND modulo_id = p_modulo_id
  FOR UPDATE;
  v_existia := FOUND;

  IF v_existia AND v_atual.ativo AND v_atual.data_vencimento IS NOT NULL AND v_atual.data_vencimento > v_agora THEN
    v_base_calc := v_atual.data_vencimento;
  ELSE
    v_base_calc := v_agora;
  END IF;
  v_novo_venc := v_base_calc + make_interval(days => v_dias);

  INSERT INTO public.empresa_modulos (
    empresa_id,
    modulo_id,
    ativo,
    valor_mensal,
    observacao,
    ciclo_modulo,
    data_vencimento,
    cancelar_ao_vencer,
    ativado_em,
    ativado_por,
    desativado_em,
    atualizado_em
  )
  VALUES (
    p_empresa_id,
    p_modulo_id,
    true,
    v_valor_mensal,
    'Contratação autônoma via Mercado Pago',
    v_ciclo_mod,
    v_novo_venc,
    false,
    v_agora,
    auth.uid(),
    NULL,
    v_agora
  )
  ON CONFLICT (empresa_id, modulo_id) DO UPDATE
  SET ativo = true,
      valor_mensal = v_valor_mensal,
      ciclo_modulo = v_ciclo_mod,
      data_vencimento = v_novo_venc,
      cancelar_ao_vencer = false,
      ativado_em = COALESCE(public.empresa_modulos.ativado_em, v_agora),
      ativado_por = COALESCE(auth.uid(), public.empresa_modulos.ativado_por),
      desativado_em = NULL,
      atualizado_em = v_agora;

  INSERT INTO public.empresa_modulos_historico (
    empresa_id, modulo_id, acao, valor_anterior, valor_novo, executado_por
  )
  VALUES (
    p_empresa_id,
    p_modulo_id,
    'ativado',
    CASE WHEN v_existia THEN v_atual.valor_mensal END,
    v_valor_mensal,
    auth.uid()
  );

  v_mes_ano := to_char(v_agora AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM');
  v_competencia :=
    v_meses_nomes[EXTRACT(MONTH FROM (v_agora AT TIME ZONE 'America/Sao_Paulo'))::int]
    || '/'
    || EXTRACT(YEAR FROM (v_agora AT TIME ZONE 'America/Sao_Paulo'))::int::text;
  v_fatura_id := 'FAT-MOD-' || p_payment_id;

  INSERT INTO public.faturas_assinatura (
    id,
    empresa_id,
    competencia,
    mes_ano_referencia,
    valor,
    data_emissao,
    data_vencimento,
    data_pagamento,
    status,
    forma_pagamento,
    payment_id_mp,
    plano_nome,
    ciclo_nome
  )
  VALUES (
    v_fatura_id,
    p_empresa_id,
    v_competencia || ' · ' || v_nome_modulo,
    v_mes_ano,
    GREATEST(v_valor_pago, v_valor_mensal),
    v_agora,
    v_novo_venc,
    v_agora,
    'paga',
    'PIX / Mercado Pago',
    p_payment_id,
    'Módulo ' || v_nome_modulo,
    v_ciclo_nome
  )
  ON CONFLICT (id) DO UPDATE
  SET status = 'paga',
      data_pagamento = v_agora,
      payment_id_mp = p_payment_id;

  RETURN jsonb_build_object(
    'sucesso', true,
    'modulo_id', p_modulo_id,
    'data_vencimento', v_novo_venc,
    'fatura_id', v_fatura_id
  );
END;
$$;

ALTER FUNCTION public.confirmar_pagamento_modulo_mp(uuid, text, text, integer, numeric, numeric, text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.confirmar_pagamento_modulo_mp(uuid, text, text, integer, numeric, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirmar_pagamento_modulo_mp(uuid, text, text, integer, numeric, numeric, text) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- PASSO 4: BLINDAGEM REAL NO BANCO PARA O MÓDULO QR CODES DAS MESAS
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

  IF NOT public.empresa_tem_modulo(v_mesa.empresa_id, 'qrcodes') THEN
    RETURN jsonb_build_object(
      'erro', 'MODULO_NAO_CONTRATADO',
      'estabelecimento', v_nome_estab,
      'numero_mesa', v_mesa.numero
    );
  END IF;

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
        'descricao', p.descricao,
        'imagens_extras', COALESCE(to_jsonb(p.imagens_extras), '[]'::jsonb),
        'preco_original', p.preco_original,
        'serve_pessoas', p.serve_pessoas,
        'destaque_tag', p.destaque_tag,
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

  IF NOT public.empresa_tem_modulo(v_mesa.empresa_id, 'qrcodes') THEN
    RAISE EXCEPTION 'O autoatendimento por QR Code não está ativo neste estabelecimento. Chame o garçom.';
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

  IF NOT public.empresa_tem_modulo(v_mesa.empresa_id, 'qrcodes') THEN
    RAISE EXCEPTION 'O autoatendimento por QR Code não está ativo neste estabelecimento. Chame o garçom.';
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

  IF NOT public.empresa_tem_modulo(v_empresa_id, 'qrcodes') THEN
    RAISE EXCEPTION 'Módulo QR Codes das Mesas não contratado para este estabelecimento.';
  END IF;

  IF NOT (
    public.is_admin_workspace()
    OR public.usuario_tem_permissao('qrcodes')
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

  IF NOT public.empresa_tem_modulo(v_empresa_id, 'qrcodes') THEN
    RAISE EXCEPTION 'Módulo QR Codes das Mesas não contratado para este estabelecimento.';
  END IF;

  IF NOT (
    public.is_admin_workspace()
    OR public.usuario_tem_permissao('qrcodes')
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

  IF NOT public.empresa_tem_modulo(v_empresa_id, 'qrcodes') THEN
    RAISE EXCEPTION 'Módulo QR Codes das Mesas não contratado para este estabelecimento.';
  END IF;

  IF NOT (
    public.is_admin_workspace()
    OR public.usuario_tem_permissao('qrcodes')
    OR public.usuario_tem_permissao('configuracoes')
  ) THEN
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
