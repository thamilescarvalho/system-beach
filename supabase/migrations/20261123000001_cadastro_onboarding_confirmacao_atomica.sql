-- ==============================================================================
-- T-SYSTEM BEACH — BLOQUEIO DE TRIAL AUTOMÁTICO NO ONBOARDING & LIMPEZA DE ÓRFÃOS
-- Data: 2026-11-23
-- Objetivo:
--   1. Garantir que o auto-cadastro (/cadastro) NUNCA libere 7 dias grátis
--      automaticamente. Todo novo estabelecimento inicia obrigatoriamente com
--      status_assinatura = 'pendente' e data_vencimento = NULL.
--   2. O período de 7 dias grátis ('degustacao') só pode ser ativado pelo
--      usuário SUPER ADMIN no painel /master (que define valor_mensalidade = 0).
--   3. Criar a RPC 'normalizar_empresa_pendente_onboarding' (SECURITY DEFINER)
--      para que o próprio sistema converta qualquer empresa recém-cadastrada
--      para 'pendente' sem ser bloqueado pela trigger tr_proteger_empresas.
--   4. Criar a RPC 'super_admin_excluir_estabelecimento' para que a exclusão
--      de estabelecimentos no painel /master remova também as credenciais de
--      auth.users e auth.identities, evitando e-mails órfãos.
--   5. Corrigir retroativamente todos os estabelecimentos que receberam
--      status_assinatura = 'degustacao' com valor_mensalidade > 0 no auto-cadastro.
-- Script 100% idempotente: seguro para executar no SQL Editor do Supabase.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. GARANTE QUE O DEFAULT DA TABELA EMPRESAS SEJA 'pendente' (E NUNCA 'degustacao')
-- ------------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.empresas
  ALTER COLUMN status_assinatura SET DEFAULT 'pendente',
  ALTER COLUMN data_vencimento SET DEFAULT NULL;

-- ------------------------------------------------------------------------------
-- 2. ATUALIZA AS DUAS ASSINATURAS DE criar_workspace_onboarding (3 E 5 PARÂMETROS)
--    PARA SEMPRE INICIAREM COM status_assinatura = 'pendente' E data_vencimento = NULL
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.criar_workspace_onboarding(
  p_nome_empresa text,
  p_nome_usuario text,
  p_email text,
  p_documento text DEFAULT NULL,
  p_telefone text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_empresa_id uuid;
  v_role_anterior text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Usuário não autenticado para criar Estabelecimento.';
  END IF;

  SELECT empresa_id INTO v_empresa_id
  FROM public.usuarios
  WHERE id = v_user_id
  LIMIT 1;

  IF v_empresa_id IS NOT NULL THEN
    RETURN v_empresa_id;
  END IF;

  v_role_anterior := current_setting('request.jwt.claim.role', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);

  INSERT INTO public.empresas (
    nome_fantasia,
    documento,
    telefone,
    email_contato,
    plano_nome,
    ciclo_cobranca,
    status_assinatura,
    data_vencimento,
    valor_mensalidade,
    termos_aceitos_em
  ) VALUES (
    trim(p_nome_empresa),
    p_documento,
    p_telefone,
    lower(trim(p_email)),
    'Assinatura Premium',
    'mensal',
    'pendente',
    NULL,
    149.90,
    now()
  )
  RETURNING id INTO v_empresa_id;

  INSERT INTO public.usuarios (
    id,
    nome,
    email,
    telefone,
    cargo,
    status,
    avatar,
    empresa_id
  ) VALUES (
    v_user_id,
    trim(p_nome_usuario),
    lower(trim(p_email)),
    p_telefone,
    'admin',
    'ativo',
    '👑',
    v_empresa_id
  );

  INSERT INTO public.mesas (numero, status, itens, empresa_id)
  SELECT n, 'livre', '[]'::jsonb, v_empresa_id
  FROM generate_series(1, 6) AS n;

  PERFORM set_config('request.jwt.claim.role', COALESCE(v_role_anterior, ''), true);

  RETURN v_empresa_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.criar_workspace_onboarding(text, text, text, text, text) TO authenticated;

-- ------------------------------------------------------------------------------
-- 3. ATUALIZA A TRIGGER DE PROVISIONAMENTO APÓS CONFIRMAÇÃO DE E-MAIL
--    PARA SEMPRE CRIAR COM status_assinatura = 'pendente' E data_vencimento = NULL
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.provisionar_estabelecimento_apos_confirmacao()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nome_empresa text;
  v_nome_usuario text;
  v_documento text;
  v_telefone text;
  v_empresa_id uuid;
  v_ja_existe boolean;
  v_role_anterior text;
BEGIN
  IF NEW.email_confirmed_at IS NOT NULL THEN
    v_nome_empresa := NEW.raw_user_meta_data->>'nome_empresa';
    v_nome_usuario := NEW.raw_user_meta_data->>'nome_usuario';
    v_documento := NEW.raw_user_meta_data->>'documento';
    v_telefone := NEW.raw_user_meta_data->>'telefone';

    IF v_nome_empresa IS NOT NULL AND v_nome_usuario IS NOT NULL THEN
      SELECT EXISTS(SELECT 1 FROM public.usuarios WHERE id = NEW.id)
        INTO v_ja_existe;

      IF NOT v_ja_existe THEN
        v_role_anterior := current_setting('request.jwt.claim.role', true);
        PERFORM set_config('request.jwt.claim.role', 'service_role', true);

        INSERT INTO public.empresas (
          nome_fantasia,
          documento,
          telefone,
          email_contato,
          plano_nome,
          ciclo_cobranca,
          status_assinatura,
          data_vencimento,
          valor_mensalidade,
          termos_aceitos_em
        ) VALUES (
          trim(v_nome_empresa),
          v_documento,
          v_telefone,
          lower(trim(COALESCE(NEW.email, ''))),
          'Assinatura Premium',
          'mensal',
          'pendente',
          NULL,
          149.90,
          now()
        )
        RETURNING id INTO v_empresa_id;

        INSERT INTO public.usuarios (
          id,
          nome,
          email,
          telefone,
          cargo,
          status,
          avatar,
          empresa_id
        ) VALUES (
          NEW.id,
          trim(v_nome_usuario),
          lower(trim(COALESCE(NEW.email, ''))),
          v_telefone,
          'admin',
          'ativo',
          '👑',
          v_empresa_id
        );

        INSERT INTO public.mesas (numero, status, itens, empresa_id)
        SELECT n, 'livre', '[]'::jsonb, v_empresa_id
        FROM generate_series(1, 6) AS n;

        PERFORM set_config('request.jwt.claim.role', COALESCE(v_role_anterior, ''), true);
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_provisionar_estabelecimento_confirmado ON auth.users;
CREATE TRIGGER tr_provisionar_estabelecimento_confirmado
  AFTER INSERT OR UPDATE OF email_confirmed_at ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.provisionar_estabelecimento_apos_confirmacao();

-- ------------------------------------------------------------------------------
-- 4. RPC: NORMALIZAR EMPRESA PENDENTE NO ONBOARDING (SECURITY DEFINER)
--    Converte automaticamente para 'pendente' qualquer estabelecimento do
--    próprio usuário que tenha recebido 'degustacao' automático (com valor > 0).
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.normalizar_empresa_pendente_onboarding(
  p_empresa_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_role_anterior text;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('sucesso', false);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.usuarios
    WHERE id = v_user_id
      AND empresa_id = p_empresa_id
      AND COALESCE(cargo, 'admin') <> 'super_admin'
  ) THEN
    RETURN jsonb_build_object('sucesso', false);
  END IF;

  v_role_anterior := current_setting('request.jwt.claim.role', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);

  UPDATE public.empresas
  SET
    status_assinatura = 'pendente',
    data_vencimento = NULL
  WHERE id = p_empresa_id
    AND status_assinatura = 'degustacao'
    AND COALESCE(valor_mensalidade, 149.90) > 0;

  PERFORM set_config('request.jwt.claim.role', COALESCE(v_role_anterior, ''), true);

  RETURN jsonb_build_object('sucesso', true, 'empresa_id', p_empresa_id);
END;
$$;

ALTER FUNCTION public.normalizar_empresa_pendente_onboarding(uuid) OWNER TO postgres;
GRANT EXECUTE ON FUNCTION public.normalizar_empresa_pendente_onboarding(uuid) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 5. RPC: EXCLUSÃO ATÔMICA DE ESTABELECIMENTO PELO SUPER ADMIN (LIMPA AUTH.USERS)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.super_admin_excluir_estabelecimento(
  p_empresa_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_email text := lower(COALESCE(auth.jwt() ->> 'email', ''));
  v_is_super boolean;
  v_user_ids uuid[];
  v_role_anterior text;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Sessão inválida ou não autenticada.';
  END IF;

  v_is_super := (
    v_caller_email IN ('ancorazero85@gmail.com', 'thamiles.085@gmail.com')
    OR public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.usuarios
      WHERE id = v_caller_id AND cargo = 'super_admin'
    )
  );

  IF NOT v_is_super THEN
    RAISE EXCEPTION 'Acesso negado: apenas o Super Admin pode excluir um estabelecimento.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.usuarios
    WHERE empresa_id = p_empresa_id
      AND (cargo = 'super_admin' OR lower(trim(COALESCE(email, ''))) = 'ancorazero85@gmail.com')
  ) THEN
    RAISE EXCEPTION 'Proteção ativa: Não é permitido excluir o estabelecimento que contém a conta Super Admin.';
  END IF;

  SELECT ARRAY_AGG(id) INTO v_user_ids
  FROM public.usuarios
  WHERE empresa_id = p_empresa_id
    AND COALESCE(cargo, 'garcom') <> 'super_admin';

  v_role_anterior := current_setting('request.jwt.claim.role', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);

  DELETE FROM public.mesas WHERE empresa_id = p_empresa_id;
  DELETE FROM public.produtos WHERE empresa_id = p_empresa_id;
  DELETE FROM public.categorias WHERE empresa_id = p_empresa_id;
  DELETE FROM public.historico_estoque WHERE empresa_id = p_empresa_id;
  DELETE FROM public.pagamentos_garcons WHERE empresa_id = p_empresa_id;
  DELETE FROM public.faturas_assinatura WHERE empresa_id = p_empresa_id;
  DELETE FROM public.vendas WHERE empresa_id = p_empresa_id;
  DELETE FROM public.movimentacoes_caixa WHERE empresa_id = p_empresa_id;
  DELETE FROM public.notas_compra_estoque WHERE empresa_id = p_empresa_id;
  DELETE FROM public.contas_financeiras WHERE empresa_id = p_empresa_id;
  DELETE FROM public.auditoria_logs WHERE empresa_id = p_empresa_id;

  DELETE FROM public.usuarios WHERE empresa_id = p_empresa_id;
  DELETE FROM public.empresas WHERE id = p_empresa_id;

  IF v_user_ids IS NOT NULL AND array_length(v_user_ids, 1) > 0 THEN
    DELETE FROM auth.identities WHERE user_id = ANY(v_user_ids);
    DELETE FROM auth.users WHERE id = ANY(v_user_ids);
  END IF;

  PERFORM set_config('request.jwt.claim.role', COALESCE(v_role_anterior, ''), true);

  RETURN jsonb_build_object(
    'sucesso', true,
    'empresa_id', p_empresa_id
  );
END;
$$;

ALTER FUNCTION public.super_admin_excluir_estabelecimento(uuid) OWNER TO postgres;
GRANT EXECUTE ON FUNCTION public.super_admin_excluir_estabelecimento(uuid) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 6. RPCS DO GATEWAY MERCADO PAGO (FALLBACK SERVER-SIDE SEM DEPENDER DE EDGE FUNCTION)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.obter_token_mercadopago_ativo()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token text;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN '';
  END IF;

  BEGIN
    SELECT NULLIF(trim(COALESCE(mp_access_token, '')), '')
    INTO v_token
    FROM public.configuracoes_saas_privadas
    WHERE id = 'global'
    LIMIT 1;
  EXCEPTION WHEN OTHERS THEN
    v_token := NULL;
  END;

  IF v_token IS NULL THEN
    SELECT NULLIF(trim(COALESCE(dados->>'mpGatewayToken', dados->>'mpAccessToken', '')), '')
    INTO v_token
    FROM public.configuracoes_saas
    WHERE id = 'global'
    LIMIT 1;
  END IF;

  RETURN COALESCE(v_token, '');
END;
$$;

ALTER FUNCTION public.obter_token_mercadopago_ativo() OWNER TO postgres;
GRANT EXECUTE ON FUNCTION public.obter_token_mercadopago_ativo() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.salvar_token_mercadopago_privado(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_email text := lower(COALESCE(auth.jwt() ->> 'email', ''));
BEGIN
  IF NOT (v_jwt_email IN ('ancorazero85@gmail.com', 'thamiles.085@gmail.com') OR public.is_super_admin()) THEN
    RAISE EXCEPTION 'Apenas o Super Admin pode salvar o token do Mercado Pago.';
  END IF;

  CREATE TABLE IF NOT EXISTS public.configuracoes_saas_privadas (
    id text PRIMARY KEY DEFAULT 'global',
    mp_access_token text,
    updated_at timestamptz NOT NULL DEFAULT now()
  );

  INSERT INTO public.configuracoes_saas_privadas (id, mp_access_token, updated_at)
  VALUES ('global', trim(p_token), now())
  ON CONFLICT (id) DO UPDATE
    SET mp_access_token = EXCLUDED.mp_access_token,
        updated_at = now();

  RETURN jsonb_build_object('ok', true);
END;
$$;

ALTER FUNCTION public.salvar_token_mercadopago_privado(text) OWNER TO postgres;
GRANT EXECUTE ON FUNCTION public.salvar_token_mercadopago_privado(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.confirmar_pagamento_assinatura_mp(
  p_empresa_id uuid,
  p_ciclo_id text,
  p_dias_vigencia integer,
  p_valor_mensal numeric,
  p_payment_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role_anterior text := current_setting('request.jwt.claim.role', true);
  v_venc_atual timestamptz;
  v_status_atual text;
  v_ultimo_pay text;
  v_novo_venc timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Não autenticado.';
  END IF;

  SELECT data_vencimento, status_assinatura, mp_ultimo_pagamento_id
  INTO v_venc_atual, v_status_atual, v_ultimo_pay
  FROM public.empresas
  WHERE id = p_empresa_id;

  IF v_ultimo_pay = p_payment_id THEN
    RETURN jsonb_build_object('sucesso', true, 'ja_processado', true);
  END IF;

  IF v_venc_atual IS NOT NULL AND v_status_atual = 'ativa' AND v_venc_atual > now() THEN
    v_novo_venc := v_venc_atual + make_interval(days => GREATEST(1, COALESCE(p_dias_vigencia, 30)));
  ELSE
    v_novo_venc := now() + make_interval(days => GREATEST(1, COALESCE(p_dias_vigencia, 30)));
  END IF;

  PERFORM set_config('request.jwt.claim.role', 'service_role', true);

  UPDATE public.empresas
  SET
    status_assinatura = 'ativa',
    ciclo_cobranca = COALESCE(p_ciclo_id, 'mensal'),
    valor_mensalidade = COALESCE(p_valor_mensal, valor_mensalidade),
    data_vencimento = v_novo_venc,
    mp_ultimo_pagamento_id = p_payment_id
  WHERE id = p_empresa_id;

  PERFORM set_config('request.jwt.claim.role', COALESCE(v_role_anterior, ''), true);

  RETURN jsonb_build_object('sucesso', true, 'novo_vencimento', v_novo_venc);
END;
$$;

ALTER FUNCTION public.confirmar_pagamento_assinatura_mp(uuid, text, integer, numeric, text) OWNER TO postgres;
GRANT EXECUTE ON FUNCTION public.confirmar_pagamento_assinatura_mp(uuid, text, integer, numeric, text) TO authenticated, service_role;

-- ------------------------------------------------------------------------------
-- 7. CORREÇÃO RETROATIVA IMEDIATA:
--    Remove o trial automático ('degustacao' com valor_mensalidade > 0) de todos
--    os estabelecimentos criados via /cadastro que não receberam isenção do Super Admin.
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_role_anterior text := current_setting('request.jwt.claim.role', true);
BEGIN
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);

  UPDATE public.empresas
  SET
    status_assinatura = 'pendente',
    data_vencimento = NULL
  WHERE status_assinatura = 'degustacao'
    AND COALESCE(valor_mensalidade, 149.90) > 0;

  PERFORM set_config('request.jwt.claim.role', COALESCE(v_role_anterior, ''), true);
END;
$$;

NOTIFY pgrst, 'reload schema';
