-- ==============================================================================
-- T-SYSTEM BEACH — SUPORTE ATÔMICO A MÚLTIPLAS COMANDAS E KDS EM PREPARO
-- Data: 2026-11-24
-- Objetivo:
--   Atualizar a RPC atualizar_status_item_cozinha para aceitar também o estágio
--   'preparo' com bloqueio transacional (FOR UPDATE), garantindo consistência
--   concorrente entre múltiplos garçons, múltiplas sub-comandas na mesma mesa
--   e a tela de Bar e Cozinha.
-- Script 100% idempotente.
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.atualizar_status_item_cozinha(
  p_numero_mesa integer,
  p_item_id text,
  p_novo_status text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_empresa_id uuid := public.meu_empresa_id();
  v_itens jsonb;
  v_novos_itens jsonb;
BEGIN
  IF v_empresa_id IS NULL THEN
    RAISE EXCEPTION 'Sessão inválida.';
  END IF;

  IF p_novo_status NOT IN ('pendente', 'preparo', 'pronto', 'entregue') THEN
    RAISE EXCEPTION 'Status de cozinha inválido.';
  END IF;

  SELECT itens INTO v_itens
  FROM public.mesas
  WHERE empresa_id = v_empresa_id
    AND numero = p_numero_mesa
    AND deletado_em IS NULL
  FOR UPDATE;

  IF v_itens IS NULL OR jsonb_typeof(v_itens) <> 'array' THEN
    RETURN;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      CASE
        WHEN elem->>'id' = p_item_id THEN jsonb_set(elem, '{statusCozinha}', to_jsonb(p_novo_status))
        ELSE elem
      END
    ),
    '[]'::jsonb
  )
  INTO v_novos_itens
  FROM jsonb_array_elements(v_itens) AS elem;

  UPDATE public.mesas
  SET itens = v_novos_itens
  WHERE empresa_id = v_empresa_id
    AND numero = p_numero_mesa
    AND deletado_em IS NULL;
END;
$$;

GRANT EXECUTE ON FUNCTION public.atualizar_status_item_cozinha(integer, text, text) TO authenticated;
NOTIFY pgrst, 'reload schema';
