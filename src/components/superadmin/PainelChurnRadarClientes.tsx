// src/components/superadmin/PainelChurnRadarClientes.tsx
import { useEffect, useMemo, useState } from 'react';
import * as LucideIcons from '../../utils/lucideIcons';
import { Card5D } from '../financeiro/Card5D';
import {
  carregarSaudeOperacionalClientes,
  type EmpresaResumoChurn,
  type NivelRiscoChurn,
  type SaudeOperacionalCliente
} from '../../utils/centralOperacoesSaaS';

interface PainelChurnRadarClientesProps {
  empresas: EmpresaResumoChurn[];
  empresaIdsComSuperAdmin: Set<string>;
  onAbrirEmpresaPorId: (empresaId: string) => void;
  onNotificar: (mensagem: string, tipo: 'sucesso' | 'erro') => void;
}

const OPCOES_DIAS_INATIVIDADE = [3, 7, 15, 30] as const;

const ESTILO_RISCO: Record<
  NivelRiscoChurn,
  { label: string; classeBadge: string; classeBorda: string }
> = {
  critico: {
    label: 'Risco Alto',
    classeBadge: 'bg-rose-50 text-rose-700 border-rose-200',
    classeBorda: 'border-rose-200/80'
  },
  atencao: {
    label: 'Atenção',
    classeBadge: 'bg-amber-50 text-amber-700 border-amber-200',
    classeBorda: 'border-amber-200/80'
  },
  onboarding: {
    label: 'Onboarding',
    classeBadge: 'bg-sky-50 text-sky-700 border-sky-200',
    classeBorda: 'border-slate-200/80'
  },
  saudavel: {
    label: 'Saudável',
    classeBadge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    classeBorda: 'border-slate-200/80'
  }
};

function formatarMoedaBR(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function PainelChurnRadarClientes({
  empresas,
  empresaIdsComSuperAdmin,
  onAbrirEmpresaPorId,
  onNotificar
}: PainelChurnRadarClientesProps) {
  const [diasLimite, setDiasLimite] = useState<number>(7);
  const [apenasReais, setApenasReais] = useState<boolean>(true);
  const [filtroRisco, setFiltroRisco] = useState<'todos' | NivelRiscoChurn>('todos');
  const [listaSaude, setListaSaude] = useState<SaudeOperacionalCliente[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);

  const empresasFiltradasBase = useMemo(() => {
    if (!apenasReais) return empresas;
    return empresas.filter((emp) => {
      if (empresaIdsComSuperAdmin.has(emp.id)) return false;
      const nomeLower = emp.nome_fantasia.toLowerCase();
      return !nomeLower.includes('teste') && !nomeLower.includes('demo');
    });
  }, [empresas, apenasReais, empresaIdsComSuperAdmin]);

  useEffect(() => {
    let ativo = true;
    void carregarSaudeOperacionalClientes(empresasFiltradasBase, diasLimite)
      .then((res) => {
        if (!ativo) return;
        setListaSaude(res);
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [empresasFiltradasBase, diasLimite]);

  const recarregarRadar = async () => {
    setAtualizando(true);
    try {
      const res = await carregarSaudeOperacionalClientes(empresasFiltradasBase, diasLimite);
      setListaSaude(res);
    } finally {
      setAtualizando(false);
    }
  };

  const kpis = useMemo(() => {
    const criticos = listaSaude.filter((c) => c.nivelRisco === 'critico').length;
    const atencao = listaSaude.filter((c) => c.nivelRisco === 'atencao').length;
    const onboarding = listaSaude.filter((c) => c.nivelRisco === 'onboarding').length;
    const saudaveis = listaSaude.filter((c) => c.nivelRisco === 'saudavel').length;
    const mesasAbertasTotal = listaSaude.reduce((acc, c) => acc + c.mesasOcupadasAgora, 0);
    return {
      emRisco: criticos + atencao,
      criticos,
      atencao,
      onboarding,
      saudaveis,
      mesasAbertasTotal
    };
  }, [listaSaude]);

  const listaVisivel = useMemo(() => {
    if (filtroRisco === 'todos') return listaSaude;
    return listaSaude.filter((item) => item.nivelRisco === filtroRisco);
  }, [listaSaude, filtroRisco]);

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-300">
      {/* Cabeçalho Churn Radar */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 tracking-tight">
            Suporte &amp; Saúde de Clientes (Churn Radar)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Detecta automaticamente barracas sem abrir comandas ou sem cardápio há mais de {diasLimite} dias para você agir antes do cancelamento.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Toggle Clientes Reais vs Todos */}
          <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200/70">
            <button
              type="button"
              onClick={() => setApenasReais(true)}
              className={`px-2.5 py-1 rounded-lg text-2xs sm:text-xs font-medium transition-all cursor-pointer ${
                apenasReais ? 'bg-slate-950 text-white shadow-2xs' : 'text-slate-600'
              }`}
            >
              Clientes reais
            </button>
            <button
              type="button"
              onClick={() => setApenasReais(false)}
              className={`px-2.5 py-1 rounded-lg text-2xs sm:text-xs font-medium transition-all cursor-pointer ${
                !apenasReais ? 'bg-slate-950 text-white shadow-2xs' : 'text-slate-600'
              }`}
            >
              Todos
            </button>
          </div>

          <button
            type="button"
            onClick={() => void recarregarRadar()}
            disabled={atualizando}
            className="px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-900 text-white text-xs font-medium shadow-xs transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <LucideIcons.RefreshCw
              size={14}
              strokeWidth={2}
              className={atualizando ? 'animate-spin' : ''}
            />
            Atualizar
          </button>
        </div>
      </div>

      {/* 4 Mini Cards de Saúde */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card5D innerClassName="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Em risco / Inativos</span>
            <LucideIcons.Flame size={15} className="text-rose-500" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold text-rose-600 tabular-nums mt-1.5">
            {kpis.emRisco}
          </p>
          <p className="text-2xs text-slate-400 mt-0.5">
            {kpis.criticos} crítico · {kpis.atencao} atenção
          </p>
        </Card5D>

        <Card5D innerClassName="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Onboarding</span>
            <LucideIcons.Sparkles size={15} className="text-sky-500" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold text-sky-600 tabular-nums mt-1.5">
            {kpis.onboarding}
          </p>
          <p className="text-2xs text-slate-400 mt-0.5">implantando cardápio</p>
        </Card5D>

        <Card5D innerClassName="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Saudáveis</span>
            <LucideIcons.BadgeCheck size={15} className="text-emerald-500" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold text-emerald-600 tabular-nums mt-1.5">
            {kpis.saudaveis}
          </p>
          <p className="text-2xs text-slate-400 mt-0.5">com comandas recentes</p>
        </Card5D>

        <Card5D innerClassName="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Mesas abertas agora</span>
            <LucideIcons.Umbrella size={15} className="text-amber-500" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold text-slate-950 tabular-nums mt-1.5">
            {kpis.mesasAbertasTotal}
          </p>
          <p className="text-2xs text-slate-400 mt-0.5">atendimento ao vivo na praia</p>
        </Card5D>
      </div>

      {/* Controles de Janela (X dias) e Filtro de Risco */}
      <div className="bg-white p-3.5 sm:p-4 rounded-3xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'todos', label: `Todos (${listaSaude.length})` },
              { id: 'critico', label: `Risco Alto (${kpis.criticos})` },
              { id: 'atencao', label: `Atenção (${kpis.atencao})` },
              { id: 'onboarding', label: `Onboarding (${kpis.onboarding})` },
              { id: 'saudavel', label: `Saudáveis (${kpis.saudaveis})` }
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFiltroRisco(f.id)}
              className={`px-3 py-1.5 rounded-xl text-2xs sm:text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                filtroRisco === f.id
                  ? 'bg-slate-950 text-white'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200/70'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-2xs text-slate-500 font-medium">Inatividade:</span>
          {OPCOES_DIAS_INATIVIDADE.map((dias) => (
            <button
              key={dias}
              type="button"
              onClick={() => setDiasLimite(dias)}
              className={`px-2.5 py-1 rounded-lg text-2xs font-medium border transition-all cursor-pointer ${
                diasLimite === dias
                  ? 'bg-amber-500 text-white border-amber-500'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {dias}d
            </button>
          ))}
        </div>
      </div>

      {/* Lista Priorizada de Saúde */}
      {carregando ? (
        <div className="bg-white rounded-3xl border border-slate-200/80 p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
          <LucideIcons.Loader2 size={16} className="animate-spin" />
          Analisando pulso operacional das barracas...
        </div>
      ) : listaVisivel.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200/80 p-8 sm:p-10 text-center space-y-2">
          <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <LucideIcons.LifeBuoy size={20} />
          </div>
          <p className="text-sm font-medium text-slate-800">
            Nenhum estabelecimento neste filtro
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {apenasReais
              ? 'Alterne para "Todos" no topo caso queira incluir workspaces de teste na análise.'
              : 'Cadastre ou selecione outra faixa de dias para inspecionar.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {listaVisivel.map((cliente) => {
            const estilo = ESTILO_RISCO[cliente.nivelRisco];

            return (
              <Card5D
                key={cliente.empresaId}
                interativo={false}
                className={estilo.classeBorda}
                innerClassName="p-4 sm:p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
                        {cliente.nomeFantasia}
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded-full text-2xs font-medium border ${estilo.classeBadge}`}
                      >
                        {estilo.label}
                      </span>
                    </div>
                    <p className="text-2xs text-slate-500 mt-0.5">
                      Status: <strong className="font-medium text-slate-700">{cliente.statusAssinatura}</strong> · Ciclo {cliente.cicloCobranca}
                    </p>
                  </div>

                  <span className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-800 text-2xs font-mono font-semibold shrink-0 tabular-nums">
                    {cliente.diasSemOperar === 0
                      ? 'Ativa hoje'
                      : `${cliente.diasSemOperar}d parada`}
                  </span>
                </div>

                {/* Diagnóstico */}
                <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200/70 rounded-2xl p-2.5 leading-relaxed">
                  {cliente.motivoAlerta}
                </p>

                {/* Métricas rápidas */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-xl bg-slate-50 border border-slate-200/60">
                    <p className="text-2xs text-slate-400">Vendas 30d</p>
                    <p className="text-xs sm:text-sm font-semibold text-slate-900 tabular-nums mt-0.5">
                      {cliente.totalVendas30d}
                    </p>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-50 border border-slate-200/60">
                    <p className="text-2xs text-slate-400">Girado 30d</p>
                    <p className="text-xs sm:text-sm font-semibold text-slate-900 tabular-nums mt-0.5 truncate">
                      {formatarMoedaBR(cliente.volumeVendas30d)}
                    </p>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-50 border border-slate-200/60">
                    <p className="text-2xs text-slate-400">Itens / Mesas</p>
                    <p className="text-xs sm:text-sm font-semibold text-slate-900 tabular-nums mt-0.5">
                      {cliente.totalProdutosAtivos} / {cliente.mesasOcupadasAgora}
                    </p>
                  </div>
                </div>

                {/* Ações diretas */}
                <div className="flex items-center gap-2 pt-0.5">
                  {cliente.urlWhatsappRetencao ? (
                    <a
                      href={cliente.urlWhatsappRetencao}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium shadow-2xs transition-all active:scale-95 flex items-center justify-center gap-1.5"
                    >
                      <LucideIcons.MessageCircle size={14} />
                      WhatsApp Suporte
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        onNotificar(
                          `"${cliente.nomeFantasia}" ainda não possui telefone cadastrado.`,
                          'erro'
                        )
                      }
                      className="flex-1 px-3 py-2 rounded-xl bg-slate-100 text-slate-500 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <LucideIcons.MessageCircle size={14} />
                      Sem WhatsApp
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onAbrirEmpresaPorId(cliente.empresaId)}
                    className="px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-900 text-white text-xs font-medium shadow-2xs transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <LucideIcons.ArrowUpRight size={14} />
                    Abrir Cliente
                  </button>
                </div>
              </Card5D>
            );
          })}
        </div>
      )}
    </div>
  );
}
