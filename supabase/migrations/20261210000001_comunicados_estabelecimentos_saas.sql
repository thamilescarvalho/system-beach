-- ==============================================================================
-- T-SYSTEM BEACH — CENTRAL DE COMUNICADOS & NOTIFICAÇÕES DO SUPER ADMIN
-- Data: 2026-12-10
-- Objetivos:
--   1. Criar a tabela `public.comunicados_saas` para envio segmentado de
--      alertas, avisos, campanhas e manutenções do Super Admin aos estabelecimentos.
--   2. Proteger com RLS estrita: somente Super Admin cria/edita/exclui e cada
--      estabelecimento lê apenas comunicados ativos direcionados a ele (ou a todos).
-- ==============================================================================

CREATE TABLE IF NOT EXISTS public.comunicados_saas (
  id text PRIMARY KEY,
  titulo text NOT NULL,
  mensagem text NOT NULL,
  categoria text NOT NULL DEFAULT 'info' CHECK (categoria IN ('info', 'novidade', 'manutencao', 'importante')),
  destino_todos boolean NOT NULL DEFAULT true,
  empresa_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  link_acao text,
  texto_botao_acao text,
  expira_em date,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_comunicados_saas_ativos
  ON public.comunicados_saas (ativo, criado_em DESC);

ALTER TABLE public.comunicados_saas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super Admin gerencia comunicados_saas" ON public.comunicados_saas;
CREATE POLICY "Super Admin gerencia comunicados_saas"
  ON public.comunicados_saas
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS "Estabelecimentos leem seus comunicados ativos" ON public.comunicados_saas;
CREATE POLICY "Estabelecimentos leem seus comunicados ativos"
  ON public.comunicados_saas
  FOR SELECT
  TO authenticated
  USING (
    ativo = true
    AND (expira_em IS NULL OR expira_em >= CURRENT_DATE)
    AND (
      destino_todos = true
      OR public.meu_empresa_id() = ANY(empresa_ids)
    )
  );
