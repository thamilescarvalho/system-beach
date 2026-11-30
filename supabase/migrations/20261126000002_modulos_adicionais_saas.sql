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
  'Financeiro',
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
  ciclo_modulo text NOT NULL DEFAULT 'plano'
    CHECK (ciclo_modulo IN ('plano', '7_dias', '30_dias', 'trimestral', 'semestral', 'anual', 'personalizado')),
  data_vencimento timestamptz,
  cancelar_ao_vencer boolean NOT NULL DEFAULT false,
  ativado_em timestamptz,
  ativado_por uuid,
  desativado_em timestamptz,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (empresa_id, modulo_id)
);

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
        AND public.modulo_empresa_vigente(m.ativo, m.data_vencimento)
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
-- PASSO 5: RLS DO FINANCEIRO E RPCS EXIGINDO O MÓDULO CONTRATADO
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

  IF to_regclass('public.notas_compra_estoque') IS NOT NULL THEN
    DROP POLICY IF EXISTS "rls_notas_compra_select" ON public.notas_compra_estoque;
    CREATE POLICY "rls_notas_compra_select" ON public.notas_compra_estoque
      FOR SELECT TO authenticated
      USING (
        (empresa_id = public.meu_empresa_id()
          AND (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro'))
          AND public.empresa_tem_modulo(empresa_id, 'financeiro'))
        OR public.is_super_admin()
      );

    DROP POLICY IF EXISTS "rls_notas_compra_write" ON public.notas_compra_estoque;
    CREATE POLICY "rls_notas_compra_write" ON public.notas_compra_estoque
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

  IF to_regclass('public.itens_nota_compra') IS NOT NULL THEN
    DROP POLICY IF EXISTS "rls_itens_nota_compra_select" ON public.itens_nota_compra;
    CREATE POLICY "rls_itens_nota_compra_select" ON public.itens_nota_compra
      FOR SELECT TO authenticated
      USING (
        (empresa_id = public.meu_empresa_id()
          AND (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro'))
          AND public.empresa_tem_modulo(empresa_id, 'financeiro'))
        OR public.is_super_admin()
      );

    DROP POLICY IF EXISTS "rls_itens_nota_compra_write" ON public.itens_nota_compra;
    CREATE POLICY "rls_itens_nota_compra_write" ON public.itens_nota_compra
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

CREATE OR REPLACE FUNCTION public.garantir_contas_financeiras_padrao(
  p_empresa_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_empresa_id uuid;
  v_qtd integer;
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  v_empresa_id := COALESCE(p_empresa_id, public.meu_empresa_id());
  IF v_empresa_id IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não identificado.';
  END IF;

  IF NOT public.is_super_admin() THEN
    IF v_empresa_id IS DISTINCT FROM public.meu_empresa_id()
       OR NOT (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro')) THEN
      RAISE EXCEPTION 'Acesso negado ao financeiro deste estabelecimento.';
    END IF;
    IF NOT public.empresa_tem_modulo(v_empresa_id, 'financeiro') THEN
      RAISE EXCEPTION 'Módulo Financeiro não contratado para este estabelecimento.';
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('contas_padrao_' || v_empresa_id::text));

  SELECT count(*)
  INTO v_qtd
  FROM public.contas_financeiras
  WHERE empresa_id = v_empresa_id
    AND deletado_em IS NULL;

  IF v_qtd = 0 THEN
    INSERT INTO public.contas_financeiras (
      empresa_id, nome, tipo, saldo_inicial, cor, icone,
      recebe_dinheiro_pdv, recebe_digital_pdv, ativo, padrao
    )
    VALUES
      (
        v_empresa_id, 'Caixa Gaveta (Dinheiro)', 'dinheiro', 0, 'emerald', 'banknote',
        true, false, true, true
      ),
      (
        v_empresa_id, 'Conta Bancária / PIX', 'banco', 0, 'sky', 'landmark',
        false, true, true, false
      );
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(c) ORDER BY c.padrao DESC, c.created_at ASC), '[]'::jsonb)
  INTO v_result
  FROM public.contas_financeiras c
  WHERE c.empresa_id = v_empresa_id
    AND c.deletado_em IS NULL;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.definir_conta_financeira_padrao(
  p_conta_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conta public.contas_financeiras%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  SELECT * INTO v_conta
  FROM public.contas_financeiras
  WHERE id = p_conta_id
    AND deletado_em IS NULL
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conta financeira não encontrada.';
  END IF;

  IF NOT public.is_super_admin() THEN
    IF v_conta.empresa_id IS DISTINCT FROM public.meu_empresa_id()
       OR NOT (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro')) THEN
      RAISE EXCEPTION 'Acesso negado à configuração de contas deste estabelecimento.';
    END IF;
    IF NOT public.empresa_tem_modulo(v_conta.empresa_id, 'financeiro') THEN
      RAISE EXCEPTION 'Módulo Financeiro não contratado para este estabelecimento.';
    END IF;
    IF NOT public.assinatura_empresa_ativa(v_conta.empresa_id) THEN
      RAISE EXCEPTION 'Assinatura inativa para alterar a conta padrão.';
    END IF;
  END IF;

  PERFORM id
  FROM public.contas_financeiras
  WHERE empresa_id = v_conta.empresa_id
    AND deletado_em IS NULL
  FOR UPDATE;

  UPDATE public.contas_financeiras
  SET padrao = false
  WHERE empresa_id = v_conta.empresa_id
    AND deletado_em IS NULL
    AND padrao = true
    AND id <> p_conta_id;

  UPDATE public.contas_financeiras
  SET padrao = true,
      ativo = true
  WHERE id = p_conta_id;

  RETURN jsonb_build_object(
    'conta_id', p_conta_id,
    'nome', v_conta.nome,
    'empresa_id', v_conta.empresa_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.registrar_nota_compra_estoque(
  p_empresa_id uuid,
  p_fornecedor text,
  p_numero_nota text DEFAULT NULL,
  p_data_compra date DEFAULT CURRENT_DATE,
  p_itens jsonb DEFAULT '[]'::jsonb,
  p_valor_extras numeric DEFAULT 0,
  p_forma_pagamento text DEFAULT 'PIX',
  p_conta_id uuid DEFAULT NULL,
  p_lancar_no_caixa boolean DEFAULT true,
  p_observacoes text DEFAULT NULL,
  p_usuario_nome text DEFAULT 'Administrador'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_empresa_id uuid;
  v_nota_id uuid;
  v_mov_id uuid := NULL;
  v_data_compra date;
  v_data_mov timestamptz;
  v_item jsonb;
  v_prod_id integer;
  v_prod_nome text;
  v_qtd integer;
  v_unit numeric(12,2);
  v_sub numeric(12,2);
  v_valor_itens numeric(12,2) := 0;
  v_valor_extras numeric(12,2) := COALESCE(p_valor_extras, 0);
  v_valor_total numeric(12,2) := 0;
  v_fornecedor text := NULLIF(TRIM(p_fornecedor), '');
  v_numero_nota text := NULLIF(TRIM(p_numero_nota), '');
  v_usuario text := COALESCE(NULLIF(TRIM(p_usuario_nome), ''), 'Administrador');
  v_conta_valida uuid;
  v_descricao text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  v_empresa_id := COALESCE(p_empresa_id, public.meu_empresa_id());
  IF v_empresa_id IS NULL THEN
    RAISE EXCEPTION 'Estabelecimento não encontrado.';
  END IF;

  IF NOT public.is_super_admin() THEN
    IF v_empresa_id IS DISTINCT FROM public.meu_empresa_id()
       OR NOT (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro')) THEN
      RAISE EXCEPTION 'Apenas usuários com acesso ao Financeiro podem lançar notas de compra.';
    END IF;
    IF NOT public.empresa_tem_modulo(v_empresa_id, 'financeiro') THEN
      RAISE EXCEPTION 'Módulo Financeiro não contratado para este estabelecimento.';
    END IF;
    IF NOT public.assinatura_empresa_ativa(v_empresa_id) THEN
      RAISE EXCEPTION 'Assinatura inativa para registrar movimentações.';
    END IF;
  END IF;

  IF v_fornecedor IS NULL THEN
    RAISE EXCEPTION 'Informe o fornecedor ou descrição da compra.';
  END IF;

  IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'Adicione pelo menos 1 produto na nota de compra.';
  END IF;

  v_data_compra := COALESCE(p_data_compra, CURRENT_DATE);
  IF v_data_compra = (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN
    v_data_mov := now();
  ELSE
    v_data_mov := ((v_data_compra::text || ' 12:00:00')::timestamp AT TIME ZONE 'America/Sao_Paulo');
  END IF;

  IF COALESCE(p_lancar_no_caixa, true) THEN
    IF p_conta_id IS NULL THEN
      RAISE EXCEPTION 'Selecione a conta de onde o pagamento da nota será debitado.';
    END IF;
    SELECT id INTO v_conta_valida
    FROM public.contas_financeiras
    WHERE id = p_conta_id
      AND empresa_id = v_empresa_id
      AND deletado_em IS NULL
      AND ativo = true;
    IF v_conta_valida IS NULL THEN
      RAISE EXCEPTION 'Conta financeira selecionada inválida ou inativa.';
    END IF;
  END IF;

  INSERT INTO public.notas_compra_estoque (
    empresa_id, fornecedor, numero_nota, data_compra,
    valor_itens, valor_extras, valor_total, forma_pagamento,
    conta_id, lancar_no_caixa, status, observacoes, usuario_nome
  )
  VALUES (
    v_empresa_id, v_fornecedor, v_numero_nota, v_data_compra,
    0, ROUND(v_valor_extras, 2), 0, COALESCE(NULLIF(TRIM(p_forma_pagamento), ''), 'PIX'),
    CASE WHEN COALESCE(p_lancar_no_caixa, true) THEN p_conta_id ELSE NULL END,
    COALESCE(p_lancar_no_caixa, true), 'ativa', NULLIF(TRIM(p_observacoes), ''), v_usuario
  )
  RETURNING id INTO v_nota_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens)
  LOOP
    v_prod_id := (v_item->>'produto_id')::integer;
    v_qtd := (v_item->>'quantidade')::integer;
    v_unit := ROUND(COALESCE((v_item->>'valor_unitario')::numeric, 0), 2);

    IF v_prod_id IS NULL OR v_qtd IS NULL OR v_qtd <= 0 OR v_unit < 0 THEN
      RAISE EXCEPTION 'Item da nota inválido (verifique produto, quantidade e custo unitário).';
    END IF;

    SELECT nome INTO v_prod_nome
    FROM public.produtos
    WHERE id = v_prod_id
      AND empresa_id = v_empresa_id
      AND deletado_em IS NULL
    FOR UPDATE;

    IF v_prod_nome IS NULL THEN
      RAISE EXCEPTION 'Produto ID % não encontrado neste estabelecimento.', v_prod_id;
    END IF;

    v_sub := ROUND(v_qtd * v_unit, 2);
    v_valor_itens := v_valor_itens + v_sub;

    UPDATE public.produtos
    SET estoque = COALESCE(estoque, 0) + v_qtd,
        preco_custo = v_unit
    WHERE id = v_prod_id
      AND empresa_id = v_empresa_id;

    INSERT INTO public.itens_nota_compra (
      nota_id, empresa_id, produto_id, produto_nome, quantidade, valor_unitario, valor_total_item
    )
    VALUES (
      v_nota_id, v_empresa_id, v_prod_id, v_prod_nome, v_qtd, v_unit, v_sub
    );

    INSERT INTO public.historico_estoque (
      empresa_id, produto_id, produto_nome, tipo, quantidade, preco_custo, usuario_nome, data, nota_compra_id
    )
    VALUES (
      v_empresa_id, v_prod_id, v_prod_nome, 'entrada', v_qtd, v_unit, v_usuario, v_data_mov, v_nota_id
    );
  END LOOP;

  v_valor_total := GREATEST(0, ROUND(v_valor_itens + v_valor_extras, 2));

  IF COALESCE(p_lancar_no_caixa, true) AND v_valor_total > 0 THEN
    v_descricao := 'Compra Estoque: ' || v_fornecedor;
    IF v_numero_nota IS NOT NULL THEN
      v_descricao := v_descricao || ' (NF ' || v_numero_nota || ')';
    END IF;

    INSERT INTO public.movimentacoes_caixa (
      empresa_id, conta_id, nota_compra_id, tipo, categoria, metodo_pagamento,
      valor, data_movimentacao, descricao, usuario_nome
    )
    VALUES (
      v_empresa_id, p_conta_id, v_nota_id, 'saida', 'Compras / Estoque',
      COALESCE(NULLIF(TRIM(p_forma_pagamento), ''), 'PIX'),
      v_valor_total, v_data_mov, v_descricao, v_usuario
    )
    RETURNING id INTO v_mov_id;
  END IF;

  UPDATE public.notas_compra_estoque
  SET valor_itens = ROUND(v_valor_itens, 2),
      valor_total = v_valor_total,
      movimentacao_caixa_id = v_mov_id
  WHERE id = v_nota_id;

  RETURN jsonb_build_object(
    'nota_id', v_nota_id,
    'movimentacao_caixa_id', v_mov_id,
    'valor_itens', ROUND(v_valor_itens, 2),
    'valor_total', v_valor_total
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.estornar_nota_compra_estoque(
  p_nota_id uuid,
  p_usuario_nome text DEFAULT 'Administrador'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_nota public.notas_compra_estoque%ROWTYPE;
  v_item public.itens_nota_compra%ROWTYPE;
  v_usuario text := COALESCE(NULLIF(TRIM(p_usuario_nome), ''), 'Administrador');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;

  SELECT * INTO v_nota
  FROM public.notas_compra_estoque
  WHERE id = p_nota_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nota de compra não encontrada.';
  END IF;

  IF NOT public.is_super_admin() THEN
    IF v_nota.empresa_id IS DISTINCT FROM public.meu_empresa_id()
       OR NOT (public.is_admin_workspace() OR public.usuario_tem_permissao('financeiro')) THEN
      RAISE EXCEPTION 'Acesso negado ao estorno desta nota.';
    END IF;
    IF NOT public.empresa_tem_modulo(v_nota.empresa_id, 'financeiro') THEN
      RAISE EXCEPTION 'Módulo Financeiro não contratado para este estabelecimento.';
    END IF;
    IF NOT public.assinatura_empresa_ativa(v_nota.empresa_id) THEN
      RAISE EXCEPTION 'Assinatura inativa para estornar notas.';
    END IF;
  END IF;

  IF v_nota.status = 'estornada' THEN
    RAISE EXCEPTION 'Esta nota de compra já foi estornada anteriormente.';
  END IF;

  FOR v_item IN
    SELECT * FROM public.itens_nota_compra WHERE nota_id = p_nota_id
  LOOP
    PERFORM id
    FROM public.produtos
    WHERE id = v_item.produto_id
      AND empresa_id = v_nota.empresa_id
    FOR UPDATE;

    UPDATE public.produtos
    SET estoque = GREATEST(0, COALESCE(estoque, 0) - v_item.quantidade)
    WHERE id = v_item.produto_id
      AND empresa_id = v_nota.empresa_id;
  END LOOP;

  DELETE FROM public.historico_estoque
  WHERE nota_compra_id = p_nota_id
    AND empresa_id = v_nota.empresa_id;

  UPDATE public.movimentacoes_caixa
  SET deletado_em = now()
  WHERE nota_compra_id = p_nota_id
    AND empresa_id = v_nota.empresa_id
    AND deletado_em IS NULL;

  UPDATE public.notas_compra_estoque
  SET status = 'estornada',
      cancelado_por = v_usuario,
      data_cancelamento = now()
  WHERE id = p_nota_id;

  RETURN jsonb_build_object('status', 'estornada', 'nota_id', p_nota_id);
END;
$$;

GRANT EXECUTE ON FUNCTION public.garantir_contas_financeiras_padrao(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.definir_conta_financeira_padrao(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_nota_compra_estoque(uuid, text, text, date, jsonb, numeric, text, uuid, boolean, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.estornar_nota_compra_estoque(uuid, text) TO authenticated;

-- ------------------------------------------------------------------------------
-- PASSO 6: RPC DO SUPER ADMIN (ATIVAR / DESATIVAR / ALTERAR VALOR E PERÍODO)
--   - Ativação imediata (cache em `empresas` -> realtime para todos os usuários).
--   - Suporta período vinculado ao plano (`plano`) ou vigência própria (`7_dias`,
--     `30_dias`, `trimestral`, `semestral`, `anual`, `personalizado`).
--   - Faturas PENDENTES e ainda não vencidas recebem o ajuste do valor mensal.
-- ------------------------------------------------------------------------------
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

-- ------------------------------------------------------------------------------
-- PASSO 8 (OPCIONAL): MANTER O FINANCEIRO PARA CLIENTES ATUAIS COMO CORTESIA
-- Descomente para que estabelecimentos já existentes não percam o acesso.
-- ------------------------------------------------------------------------------
-- INSERT INTO public.empresa_modulos (empresa_id, modulo_id, ativo, valor_mensal, observacao, ativado_em)
-- SELECT e.id, 'financeiro', true, 0, 'Cortesia: cliente anterior ao módulo', now()
-- FROM public.empresas e
-- ON CONFLICT (empresa_id, modulo_id) DO NOTHING;
