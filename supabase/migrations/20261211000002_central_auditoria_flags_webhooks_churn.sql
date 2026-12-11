-- ==============================================================================
-- CENTRAL DE OPERACOES SUPER ADMIN (FOUNDERS & BIG TECH OPS)
-- 1. public.auditoria_super_admin        -> Audit Trail Global de acoes sensiveis
-- 2. public.feature_flags_saas           -> Chaves de rollout global/beta por barraca
-- 3. public.webhooks_mercadopago_log     -> Historico e retry de eventos Mercado Pago
-- 4. public.super_admin_radar_saude_clientes() -> Churn Radar operacional rapido
-- ==============================================================================

-- 1. AUDIT TRAIL GLOBAL
CREATE TABLE IF NOT EXISTS public.auditoria_super_admin (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  acao text NOT NULL,
  categoria text NOT NULL CHECK (
    categoria IN (
      'licenca',
      'empresa',
      'usuario',
      'planos',
      'fatura',
      'feature_flag',
      'webhook',
      'cardapio'
    )
  ),
  alvo_nome text,
  alvo_empresa_id uuid,
  responsavel_email text,
  detalhes jsonb NOT NULL DEFAULT '{}'::jsonb,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_auditoria_super_admin_criado_em
  ON public.auditoria_super_admin (criado_em DESC);

CREATE INDEX IF NOT EXISTS idx_auditoria_super_admin_categoria_criado_em
  ON public.auditoria_super_admin (categoria, criado_em DESC);

ALTER TABLE public.auditoria_super_admin ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super Admin gerencia auditoria global" ON public.auditoria_super_admin;
CREATE POLICY "Super Admin gerencia auditoria global"
  ON public.auditoria_super_admin
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- 2. FEATURE FLAGS & CONTROLE DE ROLLOUT
CREATE TABLE IF NOT EXISTS public.feature_flags_saas (
  key text PRIMARY KEY,
  nome text NOT NULL,
  descricao text NOT NULL,
  escopo text NOT NULL DEFAULT 'desativado' CHECK (
    escopo IN ('desativado', 'beta_selecionados', 'global')
  ),
  empresa_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  atualizado_por text,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.feature_flags_saas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Leitura de feature flags para operacao" ON public.feature_flags_saas;
CREATE POLICY "Leitura de feature flags para operacao"
  ON public.feature_flags_saas
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Super Admin gerencia feature flags" ON public.feature_flags_saas;
CREATE POLICY "Super Admin gerencia feature flags"
  ON public.feature_flags_saas
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

INSERT INTO public.feature_flags_saas (key, nome, descricao, escopo, empresa_ids)
VALUES
  (
    'checkout_pix_express',
    'Checkout PIX Express 1-Clique',
    'Exibe geracao instantanea de QR Code PIX nativo sem redirecionar o dono para fora do sistema.',
    'global',
    '{}'::uuid[]
  ),
  (
    'alerta_sonoro_pedidos_qr',
    'Alerta Sonoro em Pedidos via QR Code',
    'Dispara aviso sonoro reforçado na tela de garcons assim que um cliente da praia envia pedido pelo cardapio digital.',
    'beta_selecionados',
    '{}'::uuid[]
  ),
  (
    'cardapio_destaque_sugestao_chef',
    'Selo Sugestao da Casa no Cardapio',
    'Destaca itens estrategicos de maior margem com selo especial no topo do cardapio digital das mesas.',
    'desativado',
    '{}'::uuid[]
  ),
  (
    'fechamento_caixa_resumo_whatsapp',
    'Resumo de Caixa para WhatsApp',
    'Gera resumo diario formatado com vendas por forma de pagamento pronto para enviar ao proprietario.',
    'beta_selecionados',
    '{}'::uuid[]
  ),
  (
    'modo_alta_temporada_cache',
    'Modo Turbo Alta Temporada (3G/4G)',
    'Prioriza cache local instantaneo de cardapio e mesas em quiosques com sinal de internet instavel na praia.',
    'global',
    '{}'::uuid[]
  )
ON CONFLICT (key) DO NOTHING;

-- 3. CENTRAL DE WEBHOOKS & PAGAMENTOS MERCADO PAGO
CREATE TABLE IF NOT EXISTS public.webhooks_mercadopago_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id text NOT NULL,
  topico text NOT NULL DEFAULT 'payment',
  status_mp text NOT NULL,
  empresa_id uuid,
  referencia_externa text,
  valor numeric(10, 2),
  origem text NOT NULL DEFAULT 'webhook',
  mensagem text,
  reprocessado_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_webhooks_mercadopago_log_criado_em
  ON public.webhooks_mercadopago_log (criado_em DESC);

CREATE INDEX IF NOT EXISTS idx_webhooks_mercadopago_log_payment_id
  ON public.webhooks_mercadopago_log (payment_id);

ALTER TABLE public.webhooks_mercadopago_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Super Admin visualiza e gerencia logs webhook" ON public.webhooks_mercadopago_log;
CREATE POLICY "Super Admin visualiza e gerencia logs webhook"
  ON public.webhooks_mercadopago_log
  FOR ALL
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- 4. RPC RADAR DE SAUDE E INATIVIDADE DE CLIENTES (CHURN RADAR)
CREATE OR REPLACE FUNCTION public.super_admin_radar_saude_clientes()
RETURNS TABLE (
  empresa_id uuid,
  ultima_venda_em timestamptz,
  total_vendas_30d bigint,
  volume_vendas_30d numeric,
  mesas_ocupadas_agora bigint,
  total_produtos_ativos bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Acesso restrito ao Super Admin.';
  END IF;

  RETURN QUERY
  SELECT
    e.id AS empresa_id,
    v_stats.ultima_venda_em,
    COALESCE(v_stats.total_vendas_30d, 0)::bigint AS total_vendas_30d,
    COALESCE(v_stats.volume_vendas_30d, 0)::numeric AS volume_vendas_30d,
    COALESCE(m_stats.mesas_ocupadas_agora, 0)::bigint AS mesas_ocupadas_agora,
    COALESCE(p_stats.total_produtos_ativos, 0)::bigint AS total_produtos_ativos
  FROM public.empresas e
  LEFT JOIN LATERAL (
    SELECT
      MAX(v.data_fechamento) AS ultima_venda_em,
      COUNT(*) FILTER (WHERE v.data_fechamento >= now() - interval '30 days') AS total_vendas_30d,
      COALESCE(SUM(v.total) FILTER (WHERE v.data_fechamento >= now() - interval '30 days'), 0) AS volume_vendas_30d
    FROM public.vendas v
    WHERE v.empresa_id = e.id
      AND COALESCE(v.status, 'fechada') <> 'cancelada'
  ) v_stats ON true
  LEFT JOIN LATERAL (
    SELECT COUNT(*) AS mesas_ocupadas_agora
    FROM public.mesas m
    WHERE m.empresa_id = e.id
      AND m.deletado_em IS NULL
      AND m.status = 'ocupada'
  ) m_stats ON true
  LEFT JOIN LATERAL (
    SELECT COUNT(*) AS total_produtos_ativos
    FROM public.produtos p
    WHERE p.empresa_id = e.id
      AND COALESCE(p.ativo, true) = true
  ) p_stats ON true;
END;
$$;

REVOKE ALL ON FUNCTION public.super_admin_radar_saude_clientes() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.super_admin_radar_saude_clientes() TO authenticated;
