-- ==============================================================================
-- T-SYSTEM BEACH — REGISTRO DE ACEITE DAS POLÍTICAS DE CANCELAMENTO (CDC / LGPD)
-- Data: 2026-11-24
-- Objetivo:
--   1. Criar a tabela 'aceites_politicas_cancelamento' sempre vinculada a
--      public.empresas(id) via FOREIGN KEY com ON DELETE CASCADE.
--   2. Registrar empresa_id, versão da política, data/hora oficial do servidor
--      (aceito_em) e IP de origem capturado diretamente nos headers HTTP do servidor.
--   3. Blindar com RLS multi-tenant (leitura/inserção restrita à própria empresa
--      e Super Admin; trilha imutável sem UPDATE por usuários comuns).
--   4. Disponibilizar RPC SECURITY DEFINER idempotente para gravar e consultar
--      o último aceite válido do estabelecimento.
-- Script 100% idempotente: seguro para executar direto no Supabase SQL Editor.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- PASSO 1: TABELA DE ACEITES DAS POLÍTICAS DE CANCELAMENTO POR EMPRESA
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.aceites_politicas_cancelamento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  usuario_id uuid REFERENCES public.usuarios(id) ON DELETE SET NULL,
  versao_politica text NOT NULL,
  ciclo_selecionado text CHECK (
    ciclo_selecionado IS NULL
    OR ciclo_selecionado IN ('mensal', 'trimestral', 'semestral', 'anual')
  ),
  canal_origem text NOT NULL DEFAULT 'assinatura_pendente',
  ip_origem text NOT NULL DEFAULT 'nao-identificado',
  user_agent text,
  aceito_em timestamptz NOT NULL DEFAULT now(),
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_aceites_politicas_empresa_data
  ON public.aceites_politicas_cancelamento (empresa_id, aceito_em DESC);

CREATE INDEX IF NOT EXISTS idx_aceites_politicas_empresa_versao
  ON public.aceites_politicas_cancelamento (empresa_id, versao_politica);

-- ------------------------------------------------------------------------------
-- PASSO 2: EXTRAÇÃO SEGURA DO IP E TRIGGER DE INTEGRIDADE NA INSERÇÃO
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.resolver_ip_requisicao()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_headers_raw text;
  v_headers jsonb := '{}'::jsonb;
  v_ip text;
BEGIN
  v_headers_raw := current_setting('request.headers', true);
  IF v_headers_raw IS NOT NULL AND length(trim(v_headers_raw)) > 0 THEN
    BEGIN
      v_headers := v_headers_raw::jsonb;
    EXCEPTION WHEN OTHERS THEN
      v_headers := '{}'::jsonb;
    END;
  END IF;

  v_ip := COALESCE(
    NULLIF(trim(v_headers ->> 'cf-connecting-ip'), ''),
    NULLIF(trim(v_headers ->> 'true-client-ip'), ''),
    NULLIF(trim(v_headers ->> 'x-real-ip'), ''),
    NULLIF(trim(split_part(COALESCE(v_headers ->> 'x-forwarded-for', ''), ',', 1)), ''),
    NULLIF(host(inet_client_addr()), '')
  );

  RETURN COALESCE(LEFT(v_ip, 120), 'nao-identificado');
END;
$$;

ALTER FUNCTION public.resolver_ip_requisicao() OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.trg_preencher_metadados_aceite_politica()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_headers_raw text;
  v_headers jsonb := '{}'::jsonb;
BEGIN
  IF NEW.usuario_id IS NULL THEN
    NEW.usuario_id := auth.uid();
  END IF;

  IF NEW.ip_origem IS NULL OR trim(NEW.ip_origem) = '' OR NEW.ip_origem = 'nao-identificado' THEN
    NEW.ip_origem := public.resolver_ip_requisicao();
  END IF;

  IF NEW.user_agent IS NULL OR trim(NEW.user_agent) = '' THEN
    v_headers_raw := current_setting('request.headers', true);
    IF v_headers_raw IS NOT NULL AND length(trim(v_headers_raw)) > 0 THEN
      BEGIN
        v_headers := v_headers_raw::jsonb;
      EXCEPTION WHEN OTHERS THEN
        v_headers := '{}'::jsonb;
      END;
    END IF;
    NEW.user_agent := LEFT(NULLIF(trim(COALESCE(v_headers ->> 'user-agent', '')), ''), 500);
  END IF;

  NEW.aceito_em := COALESCE(NEW.aceito_em, now());
  NEW.criado_em := COALESCE(NEW.criado_em, now());

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_aceite_politica_metadados ON public.aceites_politicas_cancelamento;
CREATE TRIGGER trg_aceite_politica_metadados
  BEFORE INSERT ON public.aceites_politicas_cancelamento
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_preencher_metadados_aceite_politica();

-- ------------------------------------------------------------------------------
-- PASSO 3: ROW LEVEL SECURITY (RLS MULTI-TENANT)
-- ------------------------------------------------------------------------------

ALTER TABLE public.aceites_politicas_cancelamento ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "aceites_politicas_select" ON public.aceites_politicas_cancelamento;
CREATE POLICY "aceites_politicas_select" ON public.aceites_politicas_cancelamento
  FOR SELECT
  TO authenticated
  USING (
    public.is_super_admin()
    OR empresa_id = public.meu_empresa_id()
    OR EXISTS (
      SELECT 1
      FROM public.usuarios u
      WHERE u.id = auth.uid()
        AND u.empresa_id = aceites_politicas_cancelamento.empresa_id
        AND COALESCE(u.status, 'ativo') = 'ativo'
        AND u.deletado_em IS NULL
    )
  );

DROP POLICY IF EXISTS "aceites_politicas_insert" ON public.aceites_politicas_cancelamento;
CREATE POLICY "aceites_politicas_insert" ON public.aceites_politicas_cancelamento
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_super_admin()
    OR empresa_id = public.meu_empresa_id()
    OR EXISTS (
      SELECT 1
      FROM public.usuarios u
      WHERE u.id = auth.uid()
        AND u.empresa_id = aceites_politicas_cancelamento.empresa_id
        AND COALESCE(u.status, 'ativo') = 'ativo'
        AND u.deletado_em IS NULL
    )
  );

DROP POLICY IF EXISTS "aceites_politicas_delete_super_admin" ON public.aceites_politicas_cancelamento;
CREATE POLICY "aceites_politicas_delete_super_admin" ON public.aceites_politicas_cancelamento
  FOR DELETE
  TO authenticated
  USING (public.is_super_admin());

GRANT SELECT, INSERT ON public.aceites_politicas_cancelamento TO authenticated;
GRANT ALL ON public.aceites_politicas_cancelamento TO service_role;

-- ------------------------------------------------------------------------------
-- PASSO 4: RPCS PARA GRAVAÇÃO E CONSULTA COM IP E HORA OFICIAIS DO SERVIDOR
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.registrar_aceite_politica_cancelamento(
  p_empresa_id uuid,
  p_versao_politica text,
  p_ciclo_selecionado text DEFAULT NULL,
  p_canal_origem text DEFAULT 'assinatura_pendente'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_versao text := NULLIF(trim(COALESCE(p_versao_politica, '')), '');
  v_ciclo text := NULLIF(lower(trim(COALESCE(p_ciclo_selecionado, ''))), '');
  v_canal text := COALESCE(NULLIF(trim(COALESCE(p_canal_origem, '')), ''), 'assinatura_pendente');
  v_ip text;
  v_headers_raw text;
  v_headers jsonb := '{}'::jsonb;
  v_ua text;
  v_existente public.aceites_politicas_cancelamento%ROWTYPE;
  v_inserido public.aceites_politicas_cancelamento%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Sessão inválida ou não autenticada.';
  END IF;

  IF p_empresa_id IS NULL THEN
    RAISE EXCEPTION 'ID da empresa obrigatório.';
  END IF;

  IF v_versao IS NULL THEN
    RAISE EXCEPTION 'Versão da política obrigatória.';
  END IF;

  IF NOT (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1
      FROM public.usuarios u
      WHERE u.id = v_user_id
        AND u.empresa_id = p_empresa_id
        AND COALESCE(u.status, 'ativo') = 'ativo'
        AND u.deletado_em IS NULL
    )
  ) THEN
    RAISE EXCEPTION 'Acesso negado: usuário não pertence ao estabelecimento informado.';
  END IF;

  IF v_ciclo IS NOT NULL AND v_ciclo NOT IN ('mensal', 'trimestral', 'semestral', 'anual') THEN
    v_ciclo := NULL;
  END IF;

  v_ip := public.resolver_ip_requisicao();

  v_headers_raw := current_setting('request.headers', true);
  IF v_headers_raw IS NOT NULL AND length(trim(v_headers_raw)) > 0 THEN
    BEGIN
      v_headers := v_headers_raw::jsonb;
    EXCEPTION WHEN OTHERS THEN
      v_headers := '{}'::jsonb;
    END;
  END IF;
  v_ua := LEFT(NULLIF(trim(COALESCE(v_headers ->> 'user-agent', '')), ''), 500);

  -- Evita duplicar registros caso o usuário clique duas vezes em sequência no mesmo ciclo/IP
  SELECT *
  INTO v_existente
  FROM public.aceites_politicas_cancelamento
  WHERE empresa_id = p_empresa_id
    AND versao_politica = v_versao
    AND COALESCE(ciclo_selecionado, '') = COALESCE(v_ciclo, COALESCE(ciclo_selecionado, ''))
    AND ip_origem = v_ip
    AND aceito_em >= (now() - interval '15 minutes')
  ORDER BY aceito_em DESC
  LIMIT 1;

  IF v_existente.id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'id', v_existente.id,
      'empresa_id', v_existente.empresa_id,
      'versao_politica', v_existente.versao_politica,
      'ciclo_selecionado', v_existente.ciclo_selecionado,
      'ip_origem', v_existente.ip_origem,
      'aceito_em', v_existente.aceito_em,
      'reutilizado', true
    );
  END IF;

  INSERT INTO public.aceites_politicas_cancelamento (
    empresa_id,
    usuario_id,
    versao_politica,
    ciclo_selecionado,
    canal_origem,
    ip_origem,
    user_agent,
    aceito_em
  )
  VALUES (
    p_empresa_id,
    v_user_id,
    v_versao,
    v_ciclo,
    v_canal,
    v_ip,
    v_ua,
    now()
  )
  RETURNING *
  INTO v_inserido;

  RETURN jsonb_build_object(
    'id', v_inserido.id,
    'empresa_id', v_inserido.empresa_id,
    'versao_politica', v_inserido.versao_politica,
    'ciclo_selecionado', v_inserido.ciclo_selecionado,
    'ip_origem', v_inserido.ip_origem,
    'aceito_em', v_inserido.aceito_em,
    'reutilizado', false
  );
END;
$$;

ALTER FUNCTION public.registrar_aceite_politica_cancelamento(uuid, text, text, text) OWNER TO postgres;
GRANT EXECUTE ON FUNCTION public.registrar_aceite_politica_cancelamento(uuid, text, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.obter_ultimo_aceite_politica(
  p_empresa_id uuid,
  p_versao_politica text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_registro public.aceites_politicas_cancelamento%ROWTYPE;
BEGIN
  IF v_user_id IS NULL OR p_empresa_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF NOT (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1
      FROM public.usuarios u
      WHERE u.id = v_user_id
        AND u.empresa_id = p_empresa_id
        AND COALESCE(u.status, 'ativo') = 'ativo'
        AND u.deletado_em IS NULL
    )
  ) THEN
    RETURN NULL;
  END IF;

  SELECT *
  INTO v_registro
  FROM public.aceites_politicas_cancelamento
  WHERE empresa_id = p_empresa_id
    AND versao_politica = trim(COALESCE(p_versao_politica, ''))
  ORDER BY aceito_em DESC
  LIMIT 1;

  IF v_registro.id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'id', v_registro.id,
    'empresa_id', v_registro.empresa_id,
    'versao_politica', v_registro.versao_politica,
    'ciclo_selecionado', v_registro.ciclo_selecionado,
    'ip_origem', v_registro.ip_origem,
    'aceito_em', v_registro.aceito_em
  );
END;
$$;

ALTER FUNCTION public.obter_ultimo_aceite_politica(uuid, text) OWNER TO postgres;
GRANT EXECUTE ON FUNCTION public.obter_ultimo_aceite_politica(uuid, text) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
