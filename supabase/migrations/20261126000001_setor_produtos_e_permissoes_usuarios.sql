-- ==============================================================================
-- T-SYSTEM BEACH — SETOR DE PRODUÇÃO EM PRODUTOS (BAR/COZINHA) E RBAC SAAS
-- Data: 2026-11-26
-- Objetivos:
--   1. Adicionar coluna `setor` ('bar' | 'cozinha') em `public.produtos`.
--   2. Adicionar coluna `permissoes` (jsonb) em `public.usuarios` para controle
--      granular de funcionalidades por usuário (RBAC SaaS moderno).
--   3. Criar função auxiliar `public.usuario_tem_permissao(p_modulo text)` e
--      blindar alterações indevidas de `permissoes` na trigger de integridade.
--   4. Atualizar RPCs `admin_criar_usuario_estabelecimento`,
--      `admin_atualizar_usuario_estabelecimento` e políticas RLS para respeitar
--      permissões granulares delegadas pelo Administrador / Super Admin.
-- Script 100% idempotente: seguro para executar no Supabase SQL Editor.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- PASSO 1: EXTENSÃO E EVOLUÇÃO DE SCHEMA (PRODUTOS.SETOR E USUARIOS.PERMISSOES)
-- ------------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

ALTER TABLE IF EXISTS public.produtos
  ADD COLUMN IF NOT EXISTS setor text DEFAULT 'bar';

DO $$
BEGIN
  IF to_regclass('public.produtos') IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'produtos_setor_check'
      AND conrelid = 'public.produtos'::regclass
  ) THEN
    ALTER TABLE public.produtos
      ADD CONSTRAINT produtos_setor_check CHECK (setor IN ('bar', 'cozinha'));
  END IF;
END $$;

ALTER TABLE IF EXISTS public.usuarios
  ADD COLUMN IF NOT EXISTS permissoes jsonb DEFAULT NULL;

-- ------------------------------------------------------------------------------
-- PASSO 2: FUNÇÕES AUXILIARES DE SEGURANÇA E PERMISSÃO GRANULAR (AUTOCONTIDAS)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.meu_empresa_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT empresa_id
  FROM public.usuarios
  WHERE id = auth.uid()
    AND COALESCE(status, 'ativo') = 'ativo'
    AND deletado_em IS NULL
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.meu_cargo()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT cargo
  FROM public.usuarios
  WHERE id = auth.uid()
    AND COALESCE(status, 'ativo') = 'ativo'
    AND deletado_em IS NULL
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (lower(COALESCE(auth.jwt() ->> 'email', '')) IN ('ancorazero85@gmail.com', 'thamiles.085@gmail.com'))
    OR (public.meu_cargo() = 'super_admin'),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin_workspace()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.meu_cargo() IN ('admin', 'super_admin'), false);
$$;

CREATE OR REPLACE FUNCTION public.assinatura_empresa_ativa(p_empresa_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
  v_vencimento timestamptz;
BEGIN
  IF public.is_super_admin() THEN
    RETURN true;
  END IF;

  IF p_empresa_id IS NULL THEN
    RETURN false;
  END IF;

  SELECT status_assinatura, data_vencimento
    INTO v_status, v_vencimento
  FROM public.empresas
  WHERE id = p_empresa_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_status NOT IN ('ativa', 'degustacao') THEN
    RETURN false;
  END IF;

  IF v_vencimento IS NOT NULL THEN
    RETURN (date_trunc('day', v_vencimento) + interval '23 hours 59 minutes 59 seconds') >= now();
  END IF;

  RETURN v_status = 'ativa';
END;
$$;

CREATE OR REPLACE FUNCTION public.auth_assinatura_ativa()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.assinatura_empresa_ativa(public.meu_empresa_id());
$$;

CREATE OR REPLACE FUNCTION public.usuario_tem_permissao(p_modulo text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cargo text;
  v_permissoes jsonb;
  v_valor jsonb;
BEGIN
  SELECT cargo, permissoes
    INTO v_cargo, v_permissoes
  FROM public.usuarios
  WHERE id = auth.uid()
    AND COALESCE(status, 'ativo') = 'ativo'
    AND deletado_em IS NULL
  LIMIT 1;

  IF v_cargo IS NULL THEN
    RETURN false;
  END IF;

  IF v_cargo = 'super_admin' THEN
    RETURN true;
  END IF;

  IF v_permissoes IS NOT NULL AND jsonb_typeof(v_permissoes) = 'object' THEN
    v_valor := v_permissoes -> p_modulo;
    IF jsonb_typeof(v_valor) = 'boolean' THEN
      RETURN (v_valor)::boolean;
    END IF;
  END IF;

  IF v_cargo = 'admin' THEN
    RETURN true;
  END IF;

  RETURN p_modulo IN ('mesas', 'cozinha', 'caixa');
END;
$$;

GRANT EXECUTE ON FUNCTION public.meu_empresa_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.meu_cargo() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin_workspace() TO authenticated;
GRANT EXECUTE ON FUNCTION public.assinatura_empresa_ativa(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.auth_assinatura_ativa() TO authenticated;
GRANT EXECUTE ON FUNCTION public.usuario_tem_permissao(text) TO authenticated;

-- ------------------------------------------------------------------------------
-- PASSO 3: TRIGGER ANTI-ESCALADA ATUALIZADA PARA PROTEGER `permissoes`
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.proteger_integridade_usuarios()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text := current_setting('request.jwt.claim.role', true);
BEGIN
  IF v_role = 'service_role' OR public.is_super_admin() THEN
    RETURN NEW;
  END IF;

  IF NEW.cargo = 'super_admin' THEN
    RAISE EXCEPTION 'Violação de Segurança: atribuição de cargo super_admin não autorizada.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF public.meu_cargo() = 'admin' OR public.usuario_tem_permissao('equipe') THEN
      IF NEW.empresa_id IS DISTINCT FROM public.meu_empresa_id() THEN
        RAISE EXCEPTION 'Violação Multi-Tenant: você só pode adicionar usuários na sua própria empresa.';
      END IF;
    ELSE
      RAISE EXCEPTION 'Acesso negado: use o fluxo oficial de Onboarding para criar sua conta.';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.empresa_id IS DISTINCT FROM OLD.empresa_id THEN
      RAISE EXCEPTION 'Violação Multi-Tenant: não é permitido alterar o empresa_id de um usuário.';
    END IF;

    IF public.meu_cargo() <> 'admin' AND NOT public.usuario_tem_permissao('equipe') THEN
      IF NEW.cargo IS DISTINCT FROM OLD.cargo
         OR NEW.status IS DISTINCT FROM OLD.status
         OR NEW.permissoes IS DISTINCT FROM OLD.permissoes THEN
        RAISE EXCEPTION 'Violação de Segurança: você não tem permissão para alterar cargos, status ou permissões.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- ------------------------------------------------------------------------------
-- PASSO 4: POLÍTICAS RLS COMPATÍVEIS COM PERMISSÕES GRANULARES DELEGADAS
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  -- Usuários (quem possui permissão 'equipe' pode cadastrar/gerenciar equipe da própria empresa)
  IF to_regclass('public.usuarios') IS NOT NULL THEN
    DROP POLICY IF EXISTS "rls_usuarios_insert" ON public.usuarios;
    CREATE POLICY "rls_usuarios_insert" ON public.usuarios
      FOR INSERT TO authenticated
      WITH CHECK (
        (empresa_id = public.meu_empresa_id() AND (public.is_admin_workspace() OR public.usuario_tem_permissao('equipe')))
        OR public.is_super_admin()
      );

    DROP POLICY IF EXISTS "rls_usuarios_update" ON public.usuarios;
    CREATE POLICY "rls_usuarios_update" ON public.usuarios
      FOR UPDATE TO authenticated
      USING (
        (empresa_id = public.meu_empresa_id() AND (public.is_admin_workspace() OR public.usuario_tem_permissao('equipe')))
        OR public.is_super_admin()
      )
      WITH CHECK (
        (empresa_id = public.meu_empresa_id() AND (public.is_admin_workspace() OR public.usuario_tem_permissao('equipe')))
        OR public.is_super_admin()
      );
  END IF;

  -- Categorias e Histórico de Estoque (quem possui permissão 'estoque')
  IF to_regclass('public.categorias') IS NOT NULL THEN
    DROP POLICY IF EXISTS "rls_categorias_write" ON public.categorias;
    CREATE POLICY "rls_categorias_write" ON public.categorias
      FOR ALL TO authenticated
      USING (
        (empresa_id = public.meu_empresa_id() AND (public.is_admin_workspace() OR public.usuario_tem_permissao('estoque')) AND public.assinatura_empresa_ativa(empresa_id))
        OR public.is_super_admin()
      )
      WITH CHECK (
        (empresa_id = public.meu_empresa_id() AND (public.is_admin_workspace() OR public.usuario_tem_permissao('estoque')) AND public.assinatura_empresa_ativa(empresa_id))
        OR public.is_super_admin()
      );
  END IF;

  IF to_regclass('public.historico_estoque') IS NOT NULL THEN
    DROP POLICY IF EXISTS "rls_hist_estoque_insert" ON public.historico_estoque;
    CREATE POLICY "rls_hist_estoque_insert" ON public.historico_estoque
      FOR INSERT TO authenticated
      WITH CHECK (
        (empresa_id = public.meu_empresa_id() AND (public.is_admin_workspace() OR public.usuario_tem_permissao('estoque')) AND public.assinatura_empresa_ativa(empresa_id))
        OR public.is_super_admin()
      );
  END IF;

  -- Financeiro (quem possui permissão 'financeiro')
  IF to_regclass('public.contas_financeiras') IS NOT NULL THEN
    DROP POLICY IF EXISTS "rls_contas_financeiras_select" ON public.contas_financeiras;
    CREATE POLICY "rls_contas_financeiras_select" ON public.contas_financeiras
      FOR SELECT TO authenticated
      USING (
        (empresa_id = public.meu_empresa_id() AND (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro')))
        OR public.is_super_admin()
      );

    DROP POLICY IF EXISTS "rls_contas_financeiras_write" ON public.contas_financeiras;
    CREATE POLICY "rls_contas_financeiras_write" ON public.contas_financeiras
      FOR ALL TO authenticated
      USING (
        (empresa_id = public.meu_empresa_id() AND (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro')) AND public.assinatura_empresa_ativa(empresa_id))
        OR public.is_super_admin()
      )
      WITH CHECK (
        (empresa_id = public.meu_empresa_id() AND (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro')) AND public.assinatura_empresa_ativa(empresa_id))
        OR public.is_super_admin()
      );
  END IF;

  IF to_regclass('public.movimentacoes_caixa') IS NOT NULL THEN
    DROP POLICY IF EXISTS "rls_movimentacoes_caixa_select" ON public.movimentacoes_caixa;
    CREATE POLICY "rls_movimentacoes_caixa_select" ON public.movimentacoes_caixa
      FOR SELECT TO authenticated
      USING (
        (empresa_id = public.meu_empresa_id() AND (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro')))
        OR public.is_super_admin()
      );

    DROP POLICY IF EXISTS "rls_movimentacoes_caixa_write" ON public.movimentacoes_caixa;
    CREATE POLICY "rls_movimentacoes_caixa_write" ON public.movimentacoes_caixa
      FOR ALL TO authenticated
      USING (
        (empresa_id = public.meu_empresa_id() AND (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro')) AND public.assinatura_empresa_ativa(empresa_id))
        OR public.is_super_admin()
      )
      WITH CHECK (
        (empresa_id = public.meu_empresa_id() AND (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro')) AND public.assinatura_empresa_ativa(empresa_id))
        OR public.is_super_admin()
      );
  END IF;

  IF to_regclass('public.pagamentos_garcons') IS NOT NULL THEN
    DROP POLICY IF EXISTS "rls_pagamentos_garcons_write" ON public.pagamentos_garcons;
    CREATE POLICY "rls_pagamentos_garcons_write" ON public.pagamentos_garcons
      FOR ALL TO authenticated
      USING (
        (empresa_id = public.meu_empresa_id() AND (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro')) AND public.assinatura_empresa_ativa(empresa_id))
        OR public.is_super_admin()
      )
      WITH CHECK (
        (empresa_id = public.meu_empresa_id() AND (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro')) AND public.assinatura_empresa_ativa(empresa_id))
        OR public.is_super_admin()
      );
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- PASSO 5: RPCS ATÔMICAS DE EQUIPE COM SUPORTE A `p_permissoes`
-- ------------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_criar_usuario_estabelecimento(text, text, text, text, text, uuid);
DROP FUNCTION IF EXISTS public.admin_criar_usuario_estabelecimento(text, text, text, text, text, uuid, jsonb);

CREATE OR REPLACE FUNCTION public.admin_criar_usuario_estabelecimento(
  p_email text,
  p_senha text,
  p_nome text,
  p_cargo text DEFAULT 'garcom',
  p_avatar text DEFAULT '👤',
  p_empresa_id uuid DEFAULT NULL,
  p_permissoes jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_email text := lower(COALESCE(auth.jwt() ->> 'email', ''));
  v_caller_cargo text;
  v_caller_empresa_id uuid;
  v_email text := lower(trim(p_email));
  v_target_empresa_id uuid;
  v_cargo_final text;
  v_avatar_final text;
  v_user_id uuid;
  v_is_super boolean;
  v_is_admin boolean;
  v_role_anterior text;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Sessão inválida ou não autenticada. Faça login novamente.';
  END IF;

  SELECT cargo, empresa_id INTO v_caller_cargo, v_caller_empresa_id
  FROM public.usuarios
  WHERE id = v_caller_id
    AND COALESCE(status, 'ativo') = 'ativo'
    AND deletado_em IS NULL
  LIMIT 1;

  v_is_super := (
    v_caller_email IN ('ancorazero85@gmail.com', 'thamiles.085@gmail.com')
    OR v_caller_cargo = 'super_admin'
    OR public.is_super_admin()
  );

  v_is_admin := (
    v_is_super
    OR ((v_caller_cargo = 'admin' OR public.usuario_tem_permissao('equipe')) AND v_caller_empresa_id IS NOT NULL)
  );

  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'Acesso negado: apenas Administradores ou Super Admin podem cadastrar colaboradores.';
  END IF;

  IF v_is_super THEN
    v_target_empresa_id := COALESCE(p_empresa_id, v_caller_empresa_id);
  ELSE
    v_target_empresa_id := v_caller_empresa_id;
  END IF;

  IF v_target_empresa_id IS NULL THEN
    RAISE EXCEPTION 'Identificador do estabelecimento (empresa_id) é obrigatório.';
  END IF;

  IF length(trim(COALESCE(p_nome, ''))) < 3 THEN
    RAISE EXCEPTION 'O nome deve ter no mínimo 3 caracteres.';
  END IF;

  IF v_email NOT LIKE '%@%.%' OR length(v_email) < 5 THEN
    RAISE EXCEPTION 'Informe um e-mail corporativo válido.';
  END IF;

  IF length(trim(COALESCE(p_senha, ''))) < 6 THEN
    RAISE EXCEPTION 'A senha deve conter no mínimo 6 caracteres.';
  END IF;

  IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = v_email) THEN
    RAISE EXCEPTION 'Este e-mail já está cadastrado no sistema.';
  END IF;

  v_cargo_final := CASE WHEN p_cargo = 'admin' THEN 'admin' ELSE 'garcom' END;
  v_avatar_final := COALESCE(NULLIF(trim(p_avatar), ''), CASE WHEN v_cargo_final = 'admin' THEN '👑' ELSE '👤' END);

  v_user_id := gen_random_uuid();

  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, email_change,
    email_change_token_new, recovery_token
  ) VALUES (
    '00000000-0000-0000-0000-000000000000', v_user_id, 'authenticated', 'authenticated',
    v_email, extensions.crypt(p_senha, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'empresa_id', v_target_empresa_id,
      'cargo', v_cargo_final,
      'nome', trim(p_nome),
      'permissoes', p_permissoes
    ),
    now(), now(), '', '', '', ''
  );

  INSERT INTO auth.identities (
    id, user_id, provider_id, identity_data, provider,
    last_sign_in_at, created_at, updated_at
  ) VALUES (
    gen_random_uuid(), v_user_id, v_user_id::text,
    jsonb_build_object('sub', v_user_id::text, 'email', v_email, 'email_verified', true),
    'email', now(), now(), now()
  );

  v_role_anterior := current_setting('request.jwt.claim.role', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);

  INSERT INTO public.usuarios (id, nome, email, cargo, status, avatar, empresa_id, permissoes)
  VALUES (v_user_id, trim(p_nome), v_email, v_cargo_final, 'ativo', v_avatar_final, v_target_empresa_id, p_permissoes);

  PERFORM set_config('request.jwt.claim.role', COALESCE(v_role_anterior, 'authenticated'), true);

  RETURN jsonb_build_object(
    'sucesso', true,
    'user_id', v_user_id,
    'email', v_email,
    'nome', trim(p_nome),
    'cargo', v_cargo_final,
    'permissoes', p_permissoes,
    'empresa_id', v_target_empresa_id
  );
END;
$$;

DROP FUNCTION IF EXISTS public.admin_atualizar_usuario_estabelecimento(uuid, text, text, text, text, text);
DROP FUNCTION IF EXISTS public.admin_atualizar_usuario_estabelecimento(uuid, text, text, text, text, text, text);
DROP FUNCTION IF EXISTS public.admin_atualizar_usuario_estabelecimento(uuid, text, text, text, text, text, text, jsonb);

CREATE OR REPLACE FUNCTION public.admin_atualizar_usuario_estabelecimento(
  p_usuario_id uuid,
  p_nome text DEFAULT NULL,
  p_email text DEFAULT NULL,
  p_cargo text DEFAULT NULL,
  p_avatar text DEFAULT NULL,
  p_status text DEFAULT NULL,
  p_senha text DEFAULT NULL,
  p_permissoes jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_caller_id uuid := auth.uid();
  v_caller_email text := lower(COALESCE(auth.jwt() ->> 'email', ''));
  v_caller_cargo text;
  v_caller_empresa_id uuid;
  v_alvo public.usuarios%ROWTYPE;
  v_is_super boolean;
  v_is_admin boolean;
  v_email_limpo text;
  v_cargo_final text;
  v_permissoes_finais jsonb;
  v_role_anterior text;
  v_auth_linhas integer := 0;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Sessão inválida ou não autenticada. Faça login novamente.';
  END IF;

  SELECT * INTO v_alvo
  FROM public.usuarios
  WHERE id = p_usuario_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Usuário não encontrado.';
  END IF;

  SELECT cargo, empresa_id INTO v_caller_cargo, v_caller_empresa_id
  FROM public.usuarios
  WHERE id = v_caller_id
    AND COALESCE(status, 'ativo') = 'ativo'
    AND deletado_em IS NULL
  LIMIT 1;

  v_is_super := (
    v_caller_email IN ('ancorazero85@gmail.com', 'thamiles.085@gmail.com')
    OR v_caller_cargo = 'super_admin'
    OR public.is_super_admin()
  );

  v_is_admin := (
    v_is_super
    OR ((v_caller_cargo = 'admin' OR public.usuario_tem_permissao('equipe')) AND v_caller_empresa_id IS NOT NULL AND v_caller_empresa_id = v_alvo.empresa_id)
  );

  IF NOT v_is_admin THEN
    RAISE EXCEPTION 'Acesso negado: você não tem permissão para gerenciar colaboradores deste estabelecimento.';
  END IF;

  IF v_alvo.cargo = 'super_admin' AND NOT v_is_super THEN
    RAISE EXCEPTION 'Acesso negado: contas Super Admin são protegidas contra alteração externa.';
  END IF;

  IF p_email IS NOT NULL AND trim(p_email) <> '' THEN
    v_email_limpo := lower(trim(p_email));

    IF v_email_limpo NOT LIKE '%@%.%' OR length(v_email_limpo) < 5 THEN
      RAISE EXCEPTION 'Informe um endereço de e-mail corporativo válido.';
    END IF;

    IF EXISTS (
      SELECT 1 FROM auth.users
      WHERE lower(email) = v_email_limpo AND id <> p_usuario_id
    ) THEN
      RAISE EXCEPTION 'Este endereço de e-mail já está em uso por outro usuário.';
    END IF;

    UPDATE auth.users
    SET
      email = v_email_limpo,
      email_change = '',
      email_change_token_new = '',
      email_change_token_current = '',
      email_change_confirm_status = 0,
      email_confirmed_at = COALESCE(email_confirmed_at, now()),
      raw_user_meta_data = jsonb_set(
        COALESCE(raw_user_meta_data, '{}'::jsonb),
        '{email}',
        to_jsonb(v_email_limpo)
      ),
      updated_at = now()
    WHERE id = p_usuario_id
       OR lower(email) = lower(trim(COALESCE(v_alvo.email, '')));

    GET DIAGNOSTICS v_auth_linhas = ROW_COUNT;

    IF v_auth_linhas = 0 THEN
      INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
        created_at, updated_at, confirmation_token, email_change,
        email_change_token_new, recovery_token
      ) VALUES (
        '00000000-0000-0000-0000-000000000000', p_usuario_id, 'authenticated', 'authenticated',
        v_email_limpo, extensions.crypt(COALESCE(NULLIF(trim(p_senha), ''), '123456'), extensions.gen_salt('bf')), now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object('empresa_id', v_alvo.empresa_id, 'cargo', COALESCE(p_cargo, v_alvo.cargo), 'nome', v_alvo.nome),
        now(), now(), '', '', '', ''
      );

      INSERT INTO auth.identities (
        id, user_id, provider_id, identity_data, provider,
        last_sign_in_at, created_at, updated_at
      ) VALUES (
        gen_random_uuid(), p_usuario_id, p_usuario_id::text,
        jsonb_build_object('sub', p_usuario_id::text, 'email', v_email_limpo, 'email_verified', true),
        'email', now(), now(), now()
      );
    ELSE
      UPDATE auth.identities
      SET
        identity_data = jsonb_set(
          jsonb_set(
            COALESCE(identity_data, '{}'::jsonb),
            '{email}',
            to_jsonb(v_email_limpo)
          ),
          '{email_verified}',
          'true'::jsonb
        ),
        updated_at = now()
      WHERE user_id = p_usuario_id;
    END IF;
  END IF;

  IF p_status IS NOT NULL THEN
    IF p_status = 'bloqueado' THEN
      UPDATE auth.users
      SET banned_until = '3000-01-01 00:00:00+00',
          updated_at = now()
      WHERE id = p_usuario_id;
    ELSIF p_status = 'ativo' THEN
      UPDATE auth.users
      SET banned_until = NULL,
          updated_at = now()
      WHERE id = p_usuario_id;
    END IF;
  END IF;

  IF p_senha IS NOT NULL AND length(trim(p_senha)) >= 6 THEN
    UPDATE auth.users
    SET
      encrypted_password = extensions.crypt(trim(p_senha), extensions.gen_salt('bf')),
      updated_at = now()
    WHERE id = p_usuario_id;
  END IF;

  IF p_cargo IS NOT NULL AND trim(p_cargo) <> '' THEN
    IF p_cargo = 'admin' THEN
      v_cargo_final := 'admin';
    ELSIF p_cargo = 'super_admin' AND v_is_super THEN
      v_cargo_final := 'super_admin';
    ELSE
      v_cargo_final := 'garcom';
    END IF;
  ELSE
    v_cargo_final := v_alvo.cargo;
  END IF;

  v_permissoes_finais := CASE
    WHEN v_cargo_final = 'super_admin' THEN NULL
    ELSE COALESCE(p_permissoes, v_alvo.permissoes)
  END;

  v_role_anterior := current_setting('request.jwt.claim.role', true);
  PERFORM set_config('request.jwt.claim.role', 'service_role', true);

  UPDATE public.usuarios
  SET
    nome = COALESCE(NULLIF(trim(p_nome), ''), nome),
    email = COALESCE(v_email_limpo, email),
    cargo = v_cargo_final,
    avatar = COALESCE(NULLIF(trim(p_avatar), ''), avatar),
    status = CASE
      WHEN p_status IN ('ativo', 'bloqueado') THEN p_status
      ELSE status
    END,
    permissoes = v_permissoes_finais
  WHERE id = p_usuario_id;

  PERFORM set_config('request.jwt.claim.role', COALESCE(v_role_anterior, 'authenticated'), true);

  RETURN jsonb_build_object(
    'sucesso', true,
    'usuario_id', p_usuario_id,
    'nome', COALESCE(NULLIF(trim(p_nome), ''), v_alvo.nome),
    'email', COALESCE(v_email_limpo, v_alvo.email),
    'cargo', v_cargo_final,
    'permissoes', v_permissoes_finais
  );
END;
$$;

ALTER FUNCTION public.admin_criar_usuario_estabelecimento(text, text, text, text, text, uuid, jsonb) OWNER TO postgres;
GRANT EXECUTE ON FUNCTION public.admin_criar_usuario_estabelecimento(text, text, text, text, text, uuid, jsonb) TO authenticated, anon, service_role;

ALTER FUNCTION public.admin_atualizar_usuario_estabelecimento(uuid, text, text, text, text, text, text, jsonb) OWNER TO postgres;
GRANT EXECUTE ON FUNCTION public.admin_atualizar_usuario_estabelecimento(uuid, text, text, text, text, text, text, jsonb) TO authenticated, anon, service_role;

NOTIFY pgrst, 'reload schema';
