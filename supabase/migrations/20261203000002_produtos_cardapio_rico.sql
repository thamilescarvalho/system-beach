-- ==============================================================================
-- T-SYSTEM BEACH — PRODUTOS RICOS PARA CARDÁPIO DIGITAL E GARÇOM
-- Data: 2026-12-03
-- Objetivo:
--   1. Adicionar colunas de descrição, fotos extras (até 2), preço original
--      promocional, rendimento (serve_pessoas) e selo de destaque em `produtos`.
--   2. Atualizar a RPC pública `obter_cardapio_mesa_publico` para expor estes
--      campos no cardápio digital mantendo segurança (sem preco_custo).
-- Script 100% idempotente.
-- ==============================================================================

ALTER TABLE IF EXISTS public.produtos
  ADD COLUMN IF NOT EXISTS descricao text,
  ADD COLUMN IF NOT EXISTS imagens_extras text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS preco_original numeric(10,2),
  ADD COLUMN IF NOT EXISTS serve_pessoas integer,
  ADD COLUMN IF NOT EXISTS destaque_tag text;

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

NOTIFY pgrst, 'reload schema';
