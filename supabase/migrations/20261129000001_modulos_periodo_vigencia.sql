-- ==============================================================================
-- T-SYSTEM BEACH — PERÍODO E VIGÊNCIA INDIVIDUAL POR MÓDULO ADICIONAL
-- Data: 2026-11-29
-- Objetivo:
--   Migration incremental idempotente para quem já executou 20261126000002.
--   Adiciona `ciclo_modulo` e `data_vencimento` em `public.empresa_modulos`,
--   atualiza a verificação de vigência e evolui a RPC do Super Admin.
-- ==============================================================================

ALTER TABLE public.empresa_modulos
  ADD COLUMN IF NOT EXISTS ciclo_modulo text NOT NULL DEFAULT 'plano';
ALTER TABLE public.empresa_modulos
  ADD COLUMN IF NOT EXISTS data_vencimento timestamptz;
ALTER TABLE public.empresa_modulos
  ADD COLUMN IF NOT EXISTS cancelar_ao_vencer boolean NOT NULL DEFAULT false;

ALTER TABLE public.empresas
  ADD COLUMN IF NOT EXISTS cancelar_assinatura_ao_vencer boolean NOT NULL DEFAULT false;
ALTER TABLE public.empresas
  ADD COLUMN IF NOT EXISTS assinatura_cancelada_em timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'empresa_modulos_ciclo_modulo_check'
      AND conrelid = 'public.empresa_modulos'::regclass
  ) THEN
    ALTER TABLE public.empresa_modulos
      ADD CONSTRAINT empresa_modulos_ciclo_modulo_check
      CHECK (ciclo_modulo IN ('plano', '7_dias', '30_dias', 'trimestral', 'semestral', 'anual', 'personalizado'));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.modulo_empresa_vigente(
  p_ativo boolean,
  p_data_vencimento timestamptz
)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(p_ativo, false)
    AND (
      p_data_vencimento IS NULL
      OR (date_trunc('day', p_data_vencimento) + interval '23 hours 59 minutes 59 seconds') >= now()
    );
$$;

GRANT EXECUTE ON FUNCTION public.modulo_empresa_vigente(boolean, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.sincronizar_modulos_empresa(p_empresa_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.empresas e
  SET modulos_ativos = COALESCE(s.ids, '{}'),
      valor_modulos_mensal = COALESCE(s.total, 0)
  FROM (
    SELECT array_agg(m.modulo_id ORDER BY m.modulo_id) AS ids,
           sum(m.valor_mensal) AS total
    FROM public.empresa_modulos m
    WHERE m.empresa_id = p_empresa_id
      AND public.modulo_empresa_vigente(m.ativo, m.data_vencimento)
  ) s
  WHERE e.id = p_empresa_id;
END;
$$;

REVOKE ALL ON FUNCTION public.sincronizar_modulos_empresa(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.empresa_tem_modulo(p_empresa_id uuid, p_modulo text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_super_admin()
    OR NOT EXISTS (
      SELECT 1 FROM public.modulos_catalogo c
      WHERE c.id = p_modulo AND c.cobrado_a_parte
    )
    OR EXISTS (
      SELECT 1 FROM public.empresa_modulos m
      WHERE m.empresa_id = p_empresa_id
        AND m.modulo_id = p_modulo
        AND public.modulo_empresa_vigente(m.ativo, m.data_vencimento)
    );
$$;

GRANT EXECUTE ON FUNCTION public.empresa_tem_modulo(uuid, text) TO authenticated;

DROP FUNCTION IF EXISTS public.super_admin_definir_modulo_empresa(uuid, text, boolean, numeric, text);
DROP FUNCTION IF EXISTS public.super_admin_definir_modulo_empresa(uuid, text, boolean, numeric, text, text, timestamptz);

CREATE OR REPLACE FUNCTION public.super_admin_definir_modulo_empresa(
  p_empresa_id uuid,
  p_modulo_id text,
  p_ativo boolean,
  p_valor_mensal numeric DEFAULT 0,
  p_observacao text DEFAULT NULL,
  p_ciclo_modulo text DEFAULT 'plano',
  p_data_vencimento timestamptz DEFAULT NULL
)
RETURNS public.empresa_modulos
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_atual public.empresa_modulos;
  v_resultado public.empresa_modulos;
  v_valor numeric(10,2);
  v_obs text;
  v_ciclo text;
  v_vencimento timestamptz;
  v_efetivo_anterior numeric(10,2);
  v_efetivo_novo numeric(10,2);
  v_acao text;
  v_existia boolean;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Acesso negado: apenas o Super Admin pode gerenciar módulos.' USING ERRCODE = '42501';
  END IF;

  IF p_empresa_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.empresas WHERE id = p_empresa_id) THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  IF p_modulo_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.modulos_catalogo WHERE id = p_modulo_id) THEN
    RAISE EXCEPTION 'Módulo inválido.';
  END IF;

  IF p_ativo IS NULL THEN
    RAISE EXCEPTION 'Informe se o módulo deve ser ativado ou desativado.';
  END IF;

  v_valor := round(COALESCE(p_valor_mensal, 0), 2);
  IF v_valor < 0 OR v_valor > 100000 THEN
    RAISE EXCEPTION 'Valor mensal inválido.';
  END IF;

  v_obs := NULLIF(left(btrim(COALESCE(p_observacao, '')), 200), '');

  v_ciclo := CASE
    WHEN p_ciclo_modulo IN ('plano', '7_dias', '30_dias', 'trimestral', 'semestral', 'anual', 'personalizado')
      THEN p_ciclo_modulo
    ELSE 'plano'
  END;

  IF NOT p_ativo THEN
    v_vencimento := NULL;
  ELSIF v_ciclo = 'plano' THEN
    v_vencimento := NULL;
  ELSIF p_data_vencimento IS NOT NULL THEN
    v_vencimento := p_data_vencimento;
  ELSE
    v_vencimento := CASE v_ciclo
      WHEN '7_dias' THEN now() + interval '7 days'
      WHEN '30_dias' THEN now() + interval '30 days'
      WHEN 'trimestral' THEN now() + interval '90 days'
      WHEN 'semestral' THEN now() + interval '180 days'
      WHEN 'anual' THEN now() + interval '365 days'
      ELSE now() + interval '30 days'
    END;
  END IF;

  SELECT * INTO v_atual
  FROM public.empresa_modulos
  WHERE empresa_id = p_empresa_id AND modulo_id = p_modulo_id
  FOR UPDATE;
  v_existia := FOUND;

  IF v_existia THEN
    UPDATE public.empresa_modulos
    SET ativo = p_ativo,
        valor_mensal = v_valor,
        observacao = CASE WHEN p_observacao IS NULL THEN observacao ELSE v_obs END,
        ciclo_modulo = v_ciclo,
        data_vencimento = v_vencimento,
        cancelar_ao_vencer = CASE WHEN NOT p_ativo OR v_ciclo = 'plano' THEN false ELSE cancelar_ao_vencer END,
        ativado_em = CASE WHEN p_ativo AND NOT v_atual.ativo THEN now() ELSE ativado_em END,
        ativado_por = CASE WHEN p_ativo AND NOT v_atual.ativo THEN auth.uid() ELSE ativado_por END,
        desativado_em = CASE WHEN p_ativo THEN NULL WHEN v_atual.ativo THEN now() ELSE desativado_em END,
        atualizado_em = now()
    WHERE empresa_id = p_empresa_id AND modulo_id = p_modulo_id
    RETURNING * INTO v_resultado;

    v_efetivo_anterior := CASE
      WHEN public.modulo_empresa_vigente(v_atual.ativo, v_atual.data_vencimento) THEN v_atual.valor_mensal
      ELSE 0
    END;
  ELSE
    INSERT INTO public.empresa_modulos (
      empresa_id, modulo_id, ativo, valor_mensal, observacao, ciclo_modulo, data_vencimento, ativado_em, ativado_por
    )
    VALUES (
      p_empresa_id, p_modulo_id, p_ativo, v_valor, v_obs, v_ciclo, v_vencimento,
      CASE WHEN p_ativo THEN now() END,
      CASE WHEN p_ativo THEN auth.uid() END
    )
    RETURNING * INTO v_resultado;

    v_efetivo_anterior := 0;
  END IF;

  v_efetivo_novo := CASE
    WHEN public.modulo_empresa_vigente(p_ativo, v_vencimento) THEN v_valor
    ELSE 0
  END;

  IF v_efetivo_novo <> v_efetivo_anterior THEN
    UPDATE public.faturas_assinatura
    SET valor = GREATEST(round(valor + (v_efetivo_novo - v_efetivo_anterior), 2), 0),
        atualizado_em = now()
    WHERE empresa_id = p_empresa_id
      AND status = 'pendente'
      AND data_vencimento >= date_trunc('day', now());
  END IF;

  v_acao := CASE
    WHEN p_ativo AND NOT (v_existia AND v_atual.ativo) THEN 'ativado'
    WHEN NOT p_ativo AND v_existia AND v_atual.ativo THEN 'desativado'
    WHEN v_existia AND (
      v_atual.valor_mensal IS DISTINCT FROM v_valor
      OR v_atual.ciclo_modulo IS DISTINCT FROM v_ciclo
      OR v_atual.data_vencimento IS DISTINCT FROM v_vencimento
    ) THEN 'valor_alterado'
  END;

  IF v_acao IS NOT NULL THEN
    INSERT INTO public.empresa_modulos_historico (
      empresa_id, modulo_id, acao, valor_anterior, valor_novo, executado_por
    )
    VALUES (
      p_empresa_id, p_modulo_id, v_acao,
      CASE WHEN v_existia THEN v_atual.valor_mensal END,
      v_valor, auth.uid()
    );
  END IF;

  RETURN v_resultado;
END;
$$;

REVOKE ALL ON FUNCTION public.super_admin_definir_modulo_empresa(uuid, text, boolean, numeric, text, text, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_definir_modulo_empresa(uuid, text, boolean, numeric, text, text, timestamptz) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_alternar_renovacao_modulo(
  p_modulo_id text,
  p_cancelar_ao_vencer boolean DEFAULT true
)
RETURNS public.empresa_modulos
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_empresa_id uuid;
  v_atual public.empresa_modulos;
  v_resultado public.empresa_modulos;
  v_venc_empresa timestamptz;
  v_nova_data_venc timestamptz;
  v_novo_ciclo text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  v_empresa_id := public.meu_empresa_id();
  IF v_empresa_id IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não identificado.';
  END IF;

  IF NOT (public.is_admin_workspace() OR public.is_super_admin()) THEN
    RAISE EXCEPTION 'Apenas o administrador do estabelecimento pode alterar a renovação do módulo.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_atual
  FROM public.empresa_modulos
  WHERE empresa_id = v_empresa_id
    AND modulo_id = p_modulo_id
  FOR UPDATE;

  IF NOT FOUND OR NOT public.modulo_empresa_vigente(v_atual.ativo, v_atual.data_vencimento) THEN
    RAISE EXCEPTION 'Este módulo não está ativo no estabelecimento.';
  END IF;

  IF COALESCE(p_cancelar_ao_vencer, true) THEN
    IF v_atual.data_vencimento IS NULL THEN
      SELECT data_vencimento INTO v_venc_empresa
      FROM public.empresas
      WHERE id = v_empresa_id;

      v_nova_data_venc := COALESCE(
        CASE WHEN v_venc_empresa IS NOT NULL AND v_venc_empresa > now() THEN v_venc_empresa END,
        now() + interval '30 days'
      );
      v_novo_ciclo := 'personalizado';
    ELSE
      v_nova_data_venc := v_atual.data_vencimento;
      v_novo_ciclo := v_atual.ciclo_modulo;
    END IF;
  ELSE
    v_nova_data_venc := v_atual.data_vencimento;
    v_novo_ciclo := v_atual.ciclo_modulo;
  END IF;

  UPDATE public.empresa_modulos
  SET cancelar_ao_vencer = COALESCE(p_cancelar_ao_vencer, true),
      ciclo_modulo = v_novo_ciclo,
      data_vencimento = v_nova_data_venc,
      atualizado_em = now()
  WHERE empresa_id = v_empresa_id
    AND modulo_id = p_modulo_id
  RETURNING * INTO v_resultado;

  IF COALESCE(p_cancelar_ao_vencer, true)
     AND NOT COALESCE(v_atual.cancelar_ao_vencer, false)
     AND v_atual.valor_mensal > 0 THEN
    UPDATE public.faturas_assinatura
    SET valor = GREATEST(round(valor - v_atual.valor_mensal, 2), 0),
        atualizado_em = now()
    WHERE empresa_id = v_empresa_id
      AND status = 'pendente'
      AND data_vencimento > COALESCE(v_nova_data_venc, now());
  ELSIF NOT COALESCE(p_cancelar_ao_vencer, true)
        AND COALESCE(v_atual.cancelar_ao_vencer, false)
        AND v_atual.valor_mensal > 0 THEN
    UPDATE public.faturas_assinatura
    SET valor = round(valor + v_atual.valor_mensal, 2),
        atualizado_em = now()
    WHERE empresa_id = v_empresa_id
      AND status = 'pendente'
      AND data_vencimento > COALESCE(v_nova_data_venc, now());
  END IF;

  RETURN v_resultado;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_alternar_renovacao_modulo(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_alternar_renovacao_modulo(text, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_alternar_renovacao_assinatura(
  p_cancelar_ao_vencer boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_empresa_id uuid;
  v_empresa public.empresas;
  v_cancelar boolean := COALESCE(p_cancelar_ao_vencer, true);
  v_vigencia_ref timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  v_empresa_id := public.meu_empresa_id();
  IF v_empresa_id IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não identificado.';
  END IF;

  IF NOT (public.is_admin_workspace() OR public.is_super_admin()) THEN
    RAISE EXCEPTION 'Apenas o administrador do estabelecimento pode gerenciar a renovação da assinatura.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_empresa
  FROM public.empresas
  WHERE id = v_empresa_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  v_vigencia_ref := COALESCE(
    CASE WHEN v_empresa.data_vencimento IS NOT NULL AND v_empresa.data_vencimento > now() THEN v_empresa.data_vencimento END,
    now() + interval '30 days'
  );

  UPDATE public.empresas
  SET cancelar_assinatura_ao_vencer = v_cancelar,
      assinatura_cancelada_em = CASE WHEN v_cancelar THEN now() ELSE NULL END
  WHERE id = v_empresa_id;

  IF v_cancelar THEN
    UPDATE public.empresa_modulos
    SET cancelar_ao_vencer = true,
        ciclo_modulo = CASE WHEN data_vencimento IS NULL THEN 'personalizado' ELSE ciclo_modulo END,
        data_vencimento = COALESCE(data_vencimento, v_vigencia_ref),
        atualizado_em = now()
    WHERE empresa_id = v_empresa_id
      AND ativo = true;

    DELETE FROM public.faturas_assinatura
    WHERE empresa_id = v_empresa_id
      AND status = 'pendente'
      AND data_vencimento > COALESCE(v_empresa.data_vencimento, now());
  ELSE
    UPDATE public.empresa_modulos
    SET cancelar_ao_vencer = false,
        atualizado_em = now()
    WHERE empresa_id = v_empresa_id
      AND ativo = true;
  END IF;

  RETURN jsonb_build_object(
    'empresa_id', v_empresa_id,
    'cancelar_assinatura_ao_vencer', v_cancelar,
    'data_vencimento', v_empresa.data_vencimento
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_alternar_renovacao_assinatura(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_alternar_renovacao_assinatura(boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.super_admin_listar_estabelecimentos()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_jwt_email text := lower(COALESCE(auth.jwt() ->> 'email', ''));
  v_is_super boolean;
  v_estabelecimentos jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Não autenticado. Faça login no sistema para continuar.';
  END IF;

  v_is_super := (
    v_jwt_email = 'ancorazero85@gmail.com'
    OR public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.usuarios
      WHERE id = v_user_id AND cargo = 'super_admin'
    )
  );

  IF NOT v_is_super THEN
    RAISE EXCEPTION 'Acesso negado: apenas o Super Admin pode listar todos os estabelecimentos.';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', e.id,
        'nome_fantasia', e.nome_fantasia,
        'status_assinatura', COALESCE(e.status_assinatura, 'ativa'),
        'data_vencimento', e.data_vencimento,
        'created_at', e.created_at,
        'valor_mensalidade', COALESCE(e.valor_mensalidade, 149.90),
        'plano_nome', COALESCE(e.plano_nome, 'Assinatura Premium'),
        'ciclo_cobranca', COALESCE(e.ciclo_cobranca, 'mensal'),
        'documento', e.documento,
        'telefone', e.telefone,
        'nome_exibicao', e.nome_exibicao,
        'email_contato', e.email_contato,
        'modulos_ativos', COALESCE(e.modulos_ativos, '{}'::text[]),
        'valor_modulos_mensal', COALESCE(e.valor_modulos_mensal, 0),
        'cancelar_assinatura_ao_vencer', COALESCE(e.cancelar_assinatura_ao_vencer, false),
        'total_usuarios', (
          SELECT COUNT(*)
          FROM public.usuarios u
          WHERE u.empresa_id = e.id
            AND u.deletado_em IS NULL
        )
      ) ORDER BY e.nome_fantasia ASC
    ),
    '[]'::jsonb
  ) INTO v_estabelecimentos
  FROM public.empresas e;

  RETURN v_estabelecimentos;
END;
$$;

GRANT EXECUTE ON FUNCTION public.super_admin_listar_estabelecimentos() TO authenticated;

NOTIFY pgrst, 'reload schema';
