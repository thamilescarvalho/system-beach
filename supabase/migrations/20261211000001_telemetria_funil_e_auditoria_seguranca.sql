-- ==============================================================================
-- T-SYSTEM BEACH — TELEMETRIA REAL DE FUNIL & AUDITORIA DE SEGURANÇA SAAS
-- Data: 2026-12-11
-- Objetivos:
--   1. Registrar visitas públicas (Landing, Login, Cadastro, Pagamento) e
--      cliques comerciais (Criar Conta, Entrar em Contato) de forma agregada.
--   2. Registrar eventos de segurança (força bruta, payloads SQLi/XSS suspeitos,
--      tentativas negadas de acesso ao /master e falhas de login) com RLS estrita.
--   3. Permitir gravação controlada via RPC SECURITY DEFINER sem expor leitura
--      para usuários comuns ou anônimos (leitura exclusiva do Super Admin).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.telemetria_funil_diaria (
  data_ref date NOT NULL DEFAULT CURRENT_DATE,
  evento text NOT NULL CHECK (
    evento IN (
      'visita_landing',
      'visita_login',
      'visita_cadastro',
      'visita_pagamento',
      'clique_contato',
      'clique_criar_conta'
    )
  ),
  quantidade bigint NOT NULL DEFAULT 0,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (data_ref, evento)
);

ALTER TABLE public.telemetria_funil_diaria ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super Admin gerencia telemetria funil" ON public.telemetria_funil_diaria;
CREATE POLICY "Super Admin gerencia telemetria funil"
  ON public.telemetria_funil_diaria
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.eventos_seguranca_saas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (
    tipo IN ('forca_bruta', 'payload_suspeito', 'acesso_negado_master', 'falha_login')
  ),
  severidade text NOT NULL DEFAULT 'media' CHECK (
    severidade IN ('baixa', 'media', 'alta', 'critica')
  ),
  origem_rota text NOT NULL DEFAULT '/',
  identificador_mascarado text,
  detalhe text NOT NULL,
  user_agent_curto text,
  resolvido boolean NOT NULL DEFAULT false,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_eventos_seguranca_saas_criado_em
  ON public.eventos_seguranca_saas (criado_em DESC);

ALTER TABLE public.eventos_seguranca_saas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super Admin gerencia eventos seguranca" ON public.eventos_seguranca_saas;
CREATE POLICY "Super Admin gerencia eventos seguranca"
  ON public.eventos_seguranca_saas
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.registrar_evento_telemetria_publica(p_evento text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_evento NOT IN (
    'visita_landing',
    'visita_login',
    'visita_cadastro',
    'visita_pagamento',
    'clique_contato',
    'clique_criar_conta'
  ) THEN
    RETURN;
  END IF;

  INSERT INTO public.telemetria_funil_diaria (data_ref, evento, quantidade, atualizado_em)
  VALUES (CURRENT_DATE, p_evento, 1, now())
  ON CONFLICT (data_ref, evento) DO UPDATE
  SET quantidade = public.telemetria_funil_diaria.quantidade + 1,
      atualizado_em = now();
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_evento_telemetria_publica(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_evento_telemetria_publica(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.registrar_alerta_seguranca_saas(
  p_tipo text,
  p_severidade text,
  p_rota text,
  p_identificador text DEFAULT NULL,
  p_detalhe text DEFAULT 'Evento detectado',
  p_ua text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_recentes integer := 0;
  v_tipo text;
  v_severidade text;
BEGIN
  v_tipo := CASE
    WHEN p_tipo IN ('forca_bruta', 'payload_suspeito', 'acesso_negado_master', 'falha_login')
      THEN p_tipo
    ELSE 'falha_login'
  END;

  v_severidade := CASE
    WHEN p_severidade IN ('baixa', 'media', 'alta', 'critica')
      THEN p_severidade
    ELSE 'media'
  END;

  SELECT COUNT(*) INTO v_recentes
  FROM public.eventos_seguranca_saas
  WHERE criado_em >= (now() - interval '1 minute');

  IF v_recentes >= 30 THEN
    RETURN;
  END IF;

  INSERT INTO public.eventos_seguranca_saas (
    tipo,
    severidade,
    origem_rota,
    identificador_mascarado,
    detalhe,
    user_agent_curto
  )
  VALUES (
    v_tipo,
    v_severidade,
    left(COALESCE(NULLIF(trim(p_rota), ''), '/'), 120),
    left(NULLIF(trim(COALESCE(p_identificador, '')), ''), 100),
    left(COALESCE(NULLIF(trim(p_detalhe), ''), 'Evento de segurança detectado'), 180),
    left(NULLIF(trim(COALESCE(p_ua, '')), ''), 120)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_alerta_seguranca_saas(text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_alerta_seguranca_saas(text, text, text, text, text, text) TO anon, authenticated;
