-- ==============================================================================
-- T-SYSTEM BEACH — MÓDULOS ADICIONAIS (ADD-ONS) CONTRATADOS À PARTE DO PLANO
-- Data: 2026-11-26
-- Objetivos:
--   1. Catálogo de módulos comercializáveis (`modulos_catalogo`).
--   2. Contratação por estabelecimento com valor mensal editável / cortesia
--      (`empresa_modulos`) + trilha de auditoria (`empresa_modulos_historico`).
--   3. Cache desnormalizado em `empresas` (modulos_ativos / valor_modulos_mensal)
--      sincronizado por trigger: o realtime já existente de `empresas` libera ou
--      bloqueia o acesso de todos os usuários vinculados imediatamente.
--   4. `empresa_tem_modulo()` aplicada em `usuario_tem_permissao()` e nas RLS do
--      Financeiro (bloqueio real no banco, não apenas na interface).
--   5. RPC única e auditada para o Super Admin: `super_admin_definir_modulo_empresa`.
-- Script 100% idempotente: seguro para executar no Supabase SQL Editor.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- PASSO 1: CATÁLOGO DE MÓDULOS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.modulos_catalogo (
  id text PRIMARY KEY CHECK (id ~ '^[a-z_]{2,40}$'),
  nome text NOT NULL,
  descricao text NOT NULL DEFAULT '',
  valor_mensal_sugerido numeric(10,2) NOT NULL DEFAULT 0 CHECK (valor_mensal_sugerido >= 0),
  -- true = vendido à parte (exige contratação). false = incluso para todos.
  cobrado_a_parte boolean NOT NULL DEFAULT true,
  ordem integer NOT NULL DEFAULT 0,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.modulos_catalogo (id, nome, descricao, valor_mensal_sugerido, ordem)
VALUES (
  'financeiro',
  'Financeiro e Fluxo',
  'Contas financeiras, entradas, saídas, notas de compra e métricas',
  0,
  10
)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.modulos_catalogo ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "rls_modulos_catalogo_select" ON public.modulos_catalogo;
CREATE POLICY "rls_modulos_catalogo_select" ON public.modulos_catalogo
  FOR SELECT TO authenticated
  USING (true);

REVOKE ALL ON public.modulos_catalogo FROM anon, authenticated;
GRANT SELECT ON public.modulos_catalogo TO authenticated;
GRANT ALL ON public.modulos_catalogo TO service_role;

-- ------------------------------------------------------------------------------
-- PASSO 2: CONTRATAÇÃO POR ESTABELECIMENTO + AUDITORIA
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.empresa_modulos (
  empresa_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  modulo_id text NOT NULL REFERENCES public.modulos_catalogo(id) ON DELETE RESTRICT,
  ativo boolean NOT NULL DEFAULT true,
  valor_mensal numeric(10,2) NOT NULL DEFAULT 0 CHECK (valor_mensal >= 0 AND valor_mensal <= 100000),
  observacao text CHECK (observacao IS NULL OR char_length(observacao) <= 200),
  ativado_em timestamptz,
  ativado_por uuid,
  desativado_em timestamptz,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (empresa_id, modulo_id)
);

CREATE INDEX IF NOT EXISTS idx_empresa_modulos_ativos
  ON public.empresa_modulos(empresa_id) WHERE ativo;

CREATE TABLE IF NOT EXISTS public.empresa_modulos_historico (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  empresa_id uuid NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  modulo_id text NOT NULL,
  acao text NOT NULL CHECK (acao IN ('ativado', 'desativado', 'valor_alterado')),
  valor_anterior numeric(10,2),
  valor_novo numeric(10,2),
  executado_por uuid,
  executado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_empresa_modulos_hist_empresa
  ON public.empresa_modulos_historico(empresa_id, executado_em DESC);

ALTER TABLE public.empresa_modulos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.empresa_modulos_historico ENABLE ROW LEVEL SECURITY;

-- Leitura: membros da própria empresa ou Super Admin. Escrita: somente via RPC.
DROP POLICY IF EXISTS "rls_empresa_modulos_select" ON public.empresa_modulos;
CREATE POLICY "rls_empresa_modulos_select" ON public.empresa_modulos
  FOR SELECT TO authenticated
  USING (empresa_id = public.meu_empresa_id() OR public.is_super_admin());

DROP POLICY IF EXISTS "rls_empresa_modulos_hist_select" ON public.empresa_modulos_historico;
CREATE POLICY "rls_empresa_modulos_hist_select" ON public.empresa_modulos_historico
  FOR SELECT TO authenticated
  USING (public.is_super_admin());

REVOKE ALL ON public.empresa_modulos FROM anon, authenticated;
REVOKE ALL ON public.empresa_modulos_historico FROM anon, authenticated;
GRANT SELECT ON public.empresa_modulos TO authenticated;
GRANT SELECT ON public.empresa_modulos_historico TO authenticated;
GRANT ALL ON public.empresa_modulos TO service_role;
GRANT ALL ON public.empresa_modulos_historico TO service_role;

-- ------------------------------------------------------------------------------
-- PASSO 3: CACHE DESNORMALIZADO EM EMPRESAS (SINCRONIZADO POR TRIGGER)
-- ------------------------------------------------------------------------------
ALTER TABLE public.empresas
  ADD COLUMN IF NOT EXISTS modulos_ativos text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.empresas
  ADD COLUMN IF NOT EXISTS valor_modulos_mensal numeric(10,2) NOT NULL DEFAULT 0;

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
      AND m.ativo
  ) s
  WHERE e.id = p_empresa_id;
END;
$$;

REVOKE ALL ON FUNCTION public.sincronizar_modulos_empresa(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.trg_empresa_modulos_sincronizar()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.sincronizar_modulos_empresa(OLD.empresa_id);
    RETURN OLD;
  END IF;
  PERFORM public.sincronizar_modulos_empresa(NEW.empresa_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_empresa_modulos_sincronizar ON public.empresa_modulos;
CREATE TRIGGER tr_empresa_modulos_sincronizar
  AFTER INSERT OR UPDATE OR DELETE ON public.empresa_modulos
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_empresa_modulos_sincronizar();

-- Blindagem: o cache só pode mudar via trigger de sincronização (nível > 1).
CREATE OR REPLACE FUNCTION public.proteger_modulos_empresas()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (NEW.modulos_ativos IS DISTINCT FROM OLD.modulos_ativos
      OR NEW.valor_modulos_mensal IS DISTINCT FROM OLD.valor_modulos_mensal)
     AND pg_trigger_depth() <= 1
     AND COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Violação de Segurança: módulos contratados só podem ser alterados pelo Super Admin.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tr_proteger_modulos_empresas ON public.empresas;
CREATE TRIGGER tr_proteger_modulos_empresas
  BEFORE UPDATE ON public.empresas
  FOR EACH ROW
  EXECUTE FUNCTION public.proteger_modulos_empresas();

-- ------------------------------------------------------------------------------
-- PASSO 4: VERIFICAÇÃO DE MÓDULO + PERMISSÃO GRANULAR CIENTE DE MÓDULOS
-- ------------------------------------------------------------------------------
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
        AND m.ativo
    );
$$;

GRANT EXECUTE ON FUNCTION public.empresa_tem_modulo(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.usuario_tem_permissao(p_modulo text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cargo text;
  v_empresa_id uuid;
  v_permissoes jsonb;
  v_valor jsonb;
  v_permitido boolean;
BEGIN
  SELECT cargo, empresa_id, permissoes
    INTO v_cargo, v_empresa_id, v_permissoes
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

  IF v_permissoes IS NOT NULL AND jsonb_typeof(v_permissoes) = 'object'
     AND jsonb_typeof(v_permissoes -> p_modulo) = 'boolean' THEN
    v_valor := v_permissoes -> p_modulo;
    v_permitido := (v_valor)::boolean;
  ELSIF v_cargo = 'admin' THEN
    v_permitido := true;
  ELSE
    v_permitido := p_modulo IN ('mesas', 'cozinha', 'caixa');
  END IF;

  RETURN v_permitido AND public.empresa_tem_modulo(v_empresa_id, p_modulo);
END;
$$;

GRANT EXECUTE ON FUNCTION public.usuario_tem_permissao(text) TO authenticated;

-- ------------------------------------------------------------------------------
-- PASSO 5: RLS DO FINANCEIRO EXIGINDO O MÓDULO CONTRATADO
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.contas_financeiras') IS NOT NULL THEN
    DROP POLICY IF EXISTS "rls_contas_financeiras_select" ON public.contas_financeiras;
    CREATE POLICY "rls_contas_financeiras_select" ON public.contas_financeiras
      FOR SELECT TO authenticated
      USING (
        (empresa_id = public.meu_empresa_id()
          AND (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro'))
          AND public.empresa_tem_modulo(empresa_id, 'financeiro'))
        OR public.is_super_admin()
      );

    DROP POLICY IF EXISTS "rls_contas_financeiras_write" ON public.contas_financeiras;
    CREATE POLICY "rls_contas_financeiras_write" ON public.contas_financeiras
      FOR ALL TO authenticated
      USING (
        (empresa_id = public.meu_empresa_id()
          AND (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro'))
          AND public.empresa_tem_modulo(empresa_id, 'financeiro')
          AND public.assinatura_empresa_ativa(empresa_id))
        OR public.is_super_admin()
      )
      WITH CHECK (
        (empresa_id = public.meu_empresa_id()
          AND (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro'))
          AND public.empresa_tem_modulo(empresa_id, 'financeiro')
          AND public.assinatura_empresa_ativa(empresa_id))
        OR public.is_super_admin()
      );
  END IF;

  IF to_regclass('public.movimentacoes_caixa') IS NOT NULL THEN
    DROP POLICY IF EXISTS "rls_movimentacoes_caixa_select" ON public.movimentacoes_caixa;
    CREATE POLICY "rls_movimentacoes_caixa_select" ON public.movimentacoes_caixa
      FOR SELECT TO authenticated
      USING (
        (empresa_id = public.meu_empresa_id()
          AND (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro'))
          AND public.empresa_tem_modulo(empresa_id, 'financeiro'))
        OR public.is_super_admin()
      );

    DROP POLICY IF EXISTS "rls_movimentacoes_caixa_write" ON public.movimentacoes_caixa;
    CREATE POLICY "rls_movimentacoes_caixa_write" ON public.movimentacoes_caixa
      FOR ALL TO authenticated
      USING (
        (empresa_id = public.meu_empresa_id()
          AND (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro'))
          AND public.empresa_tem_modulo(empresa_id, 'financeiro')
          AND public.assinatura_empresa_ativa(empresa_id))
        OR public.is_super_admin()
      )
      WITH CHECK (
        (empresa_id = public.meu_empresa_id()
          AND (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro'))
          AND public.empresa_tem_modulo(empresa_id, 'financeiro')
          AND public.assinatura_empresa_ativa(empresa_id))
        OR public.is_super_admin()
      );
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- PASSO 6: RPC DO SUPER ADMIN (ATIVAR / DESATIVAR / ALTERAR VALOR)
--   - Ativação imediata (cache em `empresas` -> realtime para todos os usuários).
--   - Faturas PENDENTES e ainda não vencidas recebem o ajuste do valor mensal.
--     Ciclos já pagos (trimestral/semestral/anual) passam a cobrar o módulo na
--     próxima renovação, sem cobrança retroativa.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.super_admin_definir_modulo_empresa(
  p_empresa_id uuid,
  p_modulo_id text,
  p_ativo boolean,
  p_valor_mensal numeric DEFAULT 0,
  p_observacao text DEFAULT NULL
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

  SELECT * INTO v_atual
  FROM public.empresa_modulos
  WHERE empresa_id = p_empresa_id AND modulo_id = p_modulo_id
  FOR UPDATE;
  v_existia := FOUND;

  IF v_existia THEN
    UPDATE public.empresa_modulos
    SET ativo = p_ativo,
        valor_mensal = v_valor,
        observacao = COALESCE(v_obs, observacao),
        ativado_em = CASE WHEN p_ativo AND NOT v_atual.ativo THEN now() ELSE ativado_em END,
        ativado_por = CASE WHEN p_ativo AND NOT v_atual.ativo THEN auth.uid() ELSE ativado_por END,
        desativado_em = CASE WHEN p_ativo THEN NULL WHEN v_atual.ativo THEN now() ELSE desativado_em END,
        atualizado_em = now()
    WHERE empresa_id = p_empresa_id AND modulo_id = p_modulo_id
    RETURNING * INTO v_resultado;

    v_efetivo_anterior := CASE WHEN v_atual.ativo THEN v_atual.valor_mensal ELSE 0 END;
  ELSE
    INSERT INTO public.empresa_modulos (
      empresa_id, modulo_id, ativo, valor_mensal, observacao, ativado_em, ativado_por
    )
    VALUES (
      p_empresa_id, p_modulo_id, p_ativo, v_valor, v_obs,
      CASE WHEN p_ativo THEN now() END,
      CASE WHEN p_ativo THEN auth.uid() END
    )
    RETURNING * INTO v_resultado;

    v_efetivo_anterior := 0;
  END IF;

  v_efetivo_novo := CASE WHEN p_ativo THEN v_valor ELSE 0 END;

  -- Ajusta faturas pendentes futuras pela diferença do valor mensal efetivo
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
    WHEN v_existia AND v_atual.valor_mensal IS DISTINCT FROM v_valor THEN 'valor_alterado'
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

REVOKE ALL ON FUNCTION public.super_admin_definir_modulo_empresa(uuid, text, boolean, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_definir_modulo_empresa(uuid, text, boolean, numeric, text) TO authenticated;

-- ------------------------------------------------------------------------------
-- PASSO 7: REALTIME DE EMPRESAS E LISTAGEM NO SUPER ADMIN
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.empresas;
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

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

-- ------------------------------------------------------------------------------
-- PASSO 8 (OPCIONAL): MANTER O FINANCEIRO PARA CLIENTES ATUAIS COMO CORTESIA
-- Descomente para que estabelecimentos já existentes não percam o acesso.
-- ------------------------------------------------------------------------------
-- INSERT INTO public.empresa_modulos (empresa_id, modulo_id, ativo, valor_mensal, observacao, ativado_em)
-- SELECT e.id, 'financeiro', true, 0, 'Cortesia: cliente anterior ao módulo', now()
-- FROM public.empresas e
-- ON CONFLICT (empresa_id, modulo_id) DO NOTHING;
