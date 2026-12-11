// src/components/superadmin/PainelVisaoGeral.tsx
// Dashboard executivo interativo do Super Admin: filtro Real vs Teste, KPIs 5D, saúde da base, ciclos e radar.
import { useMemo, useState } from 'react';
import * as LucideIcons from '../../utils/lucideIcons';
import { Card5D } from '../financeiro/Card5D';

export type FiltroStatusVisaoGeral = 'todas' | 'ativas' | 'degustacao' | 'pendentes' | 'bloqueadas';
type FiltroSegmento = Exclude<FiltroStatusVisaoGeral, 'todas'>;
type JanelaRadarDias = 7 | 30 | 90;
type EscopoVisao = 'todos' | 'reais';

export interface EmpresaVisaoGeral {
  id: string;
  nome_fantasia: string;
  status_assinatura: string;
  data_vencimento: string | null;
  created_at?: string;
  valor_mensalidade?: number;
  valor_modulos_mensal?: number;
  ciclo_cobranca?: string;
  cancelar_assinatura_ao_vencer?: boolean;
}

interface PainelVisaoGeralProps<T extends EmpresaVisaoGeral> {
  empresas: T[];
  empresaIdsComSuperAdmin?: ReadonlySet<string>;
  totalUsuarios?: number;
  valorMensalPadraoPorCiclo?: Record<string, number>;
  onFiltrarStatus: (filtro: FiltroStatusVisaoGeral) => void;
  onEditarEmpresa: (empresa: T) => void;
  onAbrirEquipeEmpresa: (empresa: T) => void;
}

const DIA_MS = 86_400_000;
const JANELAS_RADAR: readonly JanelaRadarDias[] = [7, 30, 90];

const SEGMENTOS: ReadonlyArray<{
  id: FiltroSegmento;
  label: string;
  corBarra: string;
  status: readonly string[];
}> = [
  { id: 'ativas', label: 'Ativas', corBarra: 'bg-emerald-500', status: ['ativa'] },
  { id: 'degustacao', label: 'Teste grátis', corBarra: 'bg-sky-500', status: ['degustacao'] },
  { id: 'pendentes', label: 'Pendentes', corBarra: 'bg-amber-500', status: ['pendente'] },
  { id: 'bloqueadas', label: 'Suspensas', corBarra: 'bg-rose-500', status: ['bloqueada', 'inadimplente'] },
];

const CICLOS_CONFIG: ReadonlyArray<{ id: string; label: string; cor: string }> = [
  { id: 'mensal', label: 'Mensal', cor: 'bg-slate-800' },
  { id: 'trimestral', label: 'Trimestral', cor: 'bg-sky-600' },
  { id: 'semestral', label: 'Semestral', cor: 'bg-indigo-600' },
  { id: 'anual', label: 'Anual', cor: 'bg-emerald-600' },
];

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dataCurta = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' });

function paraData(valor: string | null | undefined): Date | null {
  if (!valor) return null;
  const data = new Date(valor.length === 10 ? `${valor}T00:00:00` : valor);
  return Number.isNaN(data.getTime()) ? null : data;
}

function diasAte(data: Date): number {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const alvo = new Date(data);
  alvo.setHours(0, 0, 0, 0);
  return Math.round((alvo.getTime() - hoje.getTime()) / DIA_MS);
}

function rotuloPrazo(dias: number): string {
  if (dias < 0) return `Venceu há ${Math.abs(dias)}d`;
  if (dias === 0) return 'Vence hoje';
  if (dias === 1) return 'Vence amanhã';
  return `Em ${dias} dias`;
}

function rotuloStatusCurto(status: string): { texto: string; classe: string } {
  if (status === 'ativa') return { texto: 'Ativo', classe: 'bg-emerald-50 text-emerald-700 border-emerald-200/70' };
  if (status === 'degustacao') return { texto: 'Teste', classe: 'bg-sky-50 text-sky-700 border-sky-200/70' };
  if (status === 'bloqueada' || status === 'inadimplente') return { texto: 'Suspenso', classe: 'bg-rose-50 text-rose-700 border-rose-200/70' };
  return { texto: 'Pendente', classe: 'bg-amber-50 text-amber-700 border-amber-200/70' };
}

function formatarCiclo(ciclo?: string): string {
  if (!ciclo) return 'Mensal';
  return `${ciclo.charAt(0).toUpperCase()}${ciclo.slice(1)}`;
}

function calcularValorMensalEmpresa(
  empresa: EmpresaVisaoGeral,
  valorMensalPadraoPorCiclo?: Record<string, number>
): number {
  const ciclo = empresa.ciclo_cobranca || 'mensal';
  const padrao = valorMensalPadraoPorCiclo?.[ciclo] ?? valorMensalPadraoPorCiclo?.mensal ?? 0;
  const base = typeof empresa.valor_mensalidade === 'number' ? empresa.valor_mensalidade : padrao;
  const modulos = Math.max(0, Number(empresa.valor_modulos_mensal ?? 0));
  return Number(base || 0) + modulos;
}

export function PainelVisaoGeral<T extends EmpresaVisaoGeral>({
  empresas,
  empresaIdsComSuperAdmin,
  totalUsuarios = 0,
  valorMensalPadraoPorCiclo,
  onFiltrarStatus,
  onEditarEmpresa,
  onAbrirEquipeEmpresa,
}: PainelVisaoGeralProps<T>) {
  const [janelaRadar, setJanelaRadar] = useState<JanelaRadarDias>(30);
  const [escopo, setEscopo] = useState<EscopoVisao>('todos');
  const [segmentoSelecionado, setSegmentoSelecionado] = useState<FiltroSegmento | null>(null);

  const resumo = useMemo(() => {
    const isTesteOuOficial = (emp: T): boolean =>
      Boolean(empresaIdsComSuperAdmin?.has(emp.id)) || /\bteste\b/i.test(emp.nome_fantasia);

    const qtdReais = empresas.filter((e) => !isTesteOuOficial(e)).length;
    const qtdTestes = empresas.length - qtdReais;
    const base = escopo === 'reais' ? empresas.filter((e) => !isTesteOuOficial(e)) : empresas;

    const total = base.length;
    const segmentos = SEGMENTOS.map((seg) => {
      const lista = base.filter((e) => seg.status.includes(e.status_assinatura));
      const percentual = total > 0 ? Math.round((lista.length / total) * 100) : 0;
      return { ...seg, lista, quantidade: lista.length, percentual };
    });

    const ativas = segmentos[0].quantidade;
    const emTrial = segmentos[1].quantidade;
    const pendentes = segmentos[2].quantidade;
    const suspensas = segmentos[3].quantidade;

    const mrr = base
      .filter((e) => e.status_assinatura === 'ativa')
      .reduce((acc, emp) => acc + calcularValorMensalEmpresa(emp, valorMensalPadraoPorCiclo), 0);

    const receitaEmRisco = base
      .filter((e) => e.status_assinatura === 'pendente' || e.status_assinatura === 'bloqueada' || e.status_assinatura === 'inadimplente')
      .reduce((acc, emp) => acc + calcularValorMensalEmpresa(emp, valorMensalPadraoPorCiclo), 0);

    const vencimentos = base
      .filter((e) => e.status_assinatura !== 'degustacao')
      .map((empresa) => ({ empresa, data: paraData(empresa.data_vencimento) }))
      .filter((item): item is { empresa: T; data: Date } => item.data !== null)
      .map((item) => ({ ...item, dias: diasAte(item.data) }))
      .filter((item) => item.dias >= -15 && item.dias <= janelaRadar)
      .sort((a, b) => a.dias - b.dias)
      .slice(0, 6);

    const recentes = base
      .map((empresa) => ({ empresa, data: paraData(empresa.created_at) }))
      .filter((item): item is { empresa: T; data: Date } => item.data !== null)
      .sort((a, b) => b.data.getTime() - a.data.getTime())
      .slice(0, 5);

    const ciclos = CICLOS_CONFIG.map((cfg) => {
      const doCiclo = base.filter((e) => (e.ciclo_cobranca || 'mensal') === cfg.id);
      const receita = doCiclo
        .filter((e) => e.status_assinatura === 'ativa')
        .reduce((acc, emp) => acc + calcularValorMensalEmpresa(emp, valorMensalPadraoPorCiclo), 0);
      return { ...cfg, quantidade: doCiclo.length, receita };
    });

    const maiorReceitaCiclo = Math.max(1, ...ciclos.map((c) => c.receita));

    return {
      total,
      qtdReais,
      qtdTestes,
      ativas,
      emTrial,
      pendentes,
      suspensas,
      mrr,
      receitaEmRisco,
      segmentos,
      vencimentos,
      recentes,
      ciclos,
      maiorReceitaCiclo,
      taxaAtivacao: total > 0 ? Math.round((ativas / total) * 100) : 0,
      ticketMedio: ativas > 0 ? mrr / ativas : 0,
    };
  }, [empresas, empresaIdsComSuperAdmin, escopo, janelaRadar, valorMensalPadraoPorCiclo]);

  const segmentoAtivo = useMemo(
    () => (segmentoSelecionado ? resumo.segmentos.find((s) => s.id === segmentoSelecionado) ?? null : null),
    [resumo.segmentos, segmentoSelecionado]
  );

  const destinoAtencao: FiltroStatusVisaoGeral =
    resumo.pendentes > 0 ? 'pendentes' : resumo.suspensas > 0 ? 'bloqueadas' : 'degustacao';

  const kpis: ReadonlyArray<{
    label: string;
    valor: string;
    detalhe: string;
    Icone: React.ElementType;
    corIcone: string;
    corBadge: string;
    filtro: FiltroStatusVisaoGeral;
  }> = [
    {
      label: 'Receita MRR',
      valor: moeda.format(resumo.mrr),
      detalhe: `ARR ${moeda.format(resumo.mrr * 12)}`,
      Icone: LucideIcons.TrendingUp,
      corIcone: 'text-emerald-600',
      corBadge: 'bg-emerald-50 border-emerald-200/70',
      filtro: 'ativas',
    },
    {
      label: 'Base de clientes',
      valor: `${resumo.total} ${resumo.total === 1 ? 'cliente' : 'clientes'}`,
      detalhe: `${resumo.taxaAtivacao}% ativos · ${totalUsuarios} usuários`,
      Icone: LucideIcons.Building2,
      corIcone: 'text-slate-700',
      corBadge: 'bg-slate-100 border-slate-200/70',
      filtro: 'todas',
    },
    {
      label: 'Assinaturas ativas',
      valor: `${resumo.ativas} em dia`,
      detalhe: `Ticket ${moeda.format(resumo.ticketMedio)}`,
      Icone: LucideIcons.CheckCircle2,
      corIcone: 'text-sky-600',
      corBadge: 'bg-sky-50 border-sky-200/70',
      filtro: 'ativas',
    },
    {
      label: 'Atenção & Risco',
      valor: `${resumo.emTrial} trial · ${resumo.pendentes + resumo.suspensas} pend.`,
      detalhe: `${moeda.format(resumo.receitaEmRisco)} em risco`,
      Icone: LucideIcons.AlertTriangle,
      corIcone: 'text-amber-600',
      corBadge: 'bg-amber-50 border-amber-200/70',
      filtro: destinoAtencao,
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-300">
      {/* Barra de controles: separação Real vs Teste + janela do radar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div
          role="group"
          aria-label="Filtrar visão entre todos os ambientes ou apenas clientes reais"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-slate-200/80 shadow-2xs self-start overflow-x-auto max-w-full no-scrollbar"
        >
          <button
            type="button"
            onClick={() => setEscopo('todos')}
            className={`h-7 px-2.5 sm:px-3 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap active:scale-95 ${
              escopo === 'todos' ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Todos ({empresas.length})
          </button>
          <button
            type="button"
            onClick={() => setEscopo('reais')}
            className={`h-7 px-2.5 sm:px-3 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap active:scale-95 inline-flex items-center gap-1.5 ${
              escopo === 'reais' ? 'bg-emerald-600 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>Clientes reais ({resumo.qtdReais})</span>
          </button>
          <span className="px-2 text-2xs font-mono text-slate-400 whitespace-nowrap hidden sm:inline">
            {resumo.qtdTestes} teste/oficial
          </span>
        </div>

        <div
          role="group"
          aria-label="Janela de vencimentos"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-slate-200/80 shadow-2xs self-start md:self-auto"
        >
          <span className="px-2 text-2xs font-medium text-slate-400 hidden sm:inline">Radar:</span>
          {JANELAS_RADAR.map((dias) => {
            const ativo = janelaRadar === dias;
            return (
              <button
                key={dias}
                type="button"
                onClick={() => setJanelaRadar(dias)}
                className={`h-7 px-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer active:scale-95 ${
                  ativo ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {dias} dias
              </button>
            );
          })}
        </div>
      </div>

      {/* KPIs executivos em Card5D com inclinação suave */}
      <section aria-label="Indicadores principais" className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
        {kpis.map(({ label, valor, detalhe, Icone, corIcone, corBadge, filtro }) => (
          <Card5D
            key={label}
            onClick={() => onFiltrarStatus(filtro)}
            className="border-slate-200/80 p-3 sm:p-4"
            innerClassName="flex flex-col justify-between"
          >
            <div className="flex items-center justify-between gap-1.5 w-full">
              <span className="text-2xs sm:text-xs font-medium text-slate-500 truncate">{label}</span>
              <span className={`w-6 h-6 sm:w-7 sm:h-7 rounded-lg sm:rounded-xl border flex items-center justify-center shrink-0 ${corBadge}`}>
                <Icone size={13} className={corIcone} />
              </span>
            </div>

            <p className="mt-2 text-sm sm:text-xl font-semibold tracking-tight text-slate-900 tabular-nums truncate">
              {valor}
            </p>

            <div className="mt-1 flex items-center justify-between gap-1.5 w-full">
              <span className="text-2xs sm:text-xs text-slate-500 tabular-nums truncate">{detalhe}</span>
              <LucideIcons.ArrowUpRight size={13} className="text-slate-300 shrink-0" />
            </div>
          </Card5D>
        ))}
      </section>

      {/* Bloco Analítico: Saúde da base + Receita por ciclo */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-4">
        <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900">Saúde da base</h2>
                <p className="text-xs text-slate-500 truncate">Toque em um status para inspecionar</p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-slate-100 text-xs font-medium text-slate-700 tabular-nums shrink-0">
                {resumo.total} total
              </span>
            </div>

            <div
              className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 gap-0.5"
              role="img"
              aria-label="Distribuição de clientes por status"
            >
              {resumo.segmentos
                .filter((seg) => seg.quantidade > 0)
                .map((seg) => (
                  <div
                    key={seg.id}
                    className={`${seg.corBarra} h-full transition-all duration-500 first:rounded-l-full last:rounded-r-full`}
                    style={{ flexGrow: seg.quantidade }}
                    title={`${seg.label}: ${seg.quantidade} (${seg.percentual}%)`}
                  />
                ))}
            </div>

            <div className="mt-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {resumo.segmentos.map((seg) => {
                const selecionado = segmentoSelecionado === seg.id;
                return (
                  <button
                    key={seg.id}
                    type="button"
                    onClick={() => setSegmentoSelecionado(selecionado ? null : seg.id)}
                    className={`flex items-center gap-2 rounded-xl px-3 py-2.5 text-left border transition-all cursor-pointer active:scale-95 ${
                      selecionado
                        ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                        : 'bg-slate-50/70 hover:bg-slate-100/80 text-slate-700 border-slate-200/60'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${seg.corBarra}`} />
                    <div className="min-w-0 flex-1">
                      <span className="block text-xs font-medium truncate">{seg.label}</span>
                      <span className={`block text-2xs tabular-nums ${selecionado ? 'text-slate-300' : 'text-slate-400'}`}>
                        {seg.percentual}% da base
                      </span>
                    </div>
                    <span className="text-sm font-semibold tabular-nums shrink-0">{seg.quantidade}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {segmentoAtivo && (
            <div className="mt-4 pt-3.5 border-t border-slate-100 animate-in fade-in duration-200">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-medium text-slate-700">
                  {segmentoAtivo.label} ({segmentoAtivo.quantidade})
                </span>
                <button
                  type="button"
                  onClick={() => onFiltrarStatus(segmentoAtivo.id)}
                  className="text-xs font-medium text-slate-900 hover:underline inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <span>Ver lista</span>
                  <LucideIcons.ChevronRight size={13} />
                </button>
              </div>

              {segmentoAtivo.lista.length === 0 ? (
                <p className="text-xs text-slate-400 py-2">Nenhum estabelecimento neste status.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {segmentoAtivo.lista.slice(0, 6).map((emp) => (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => onEditarEmpresa(emp)}
                      className="h-7 px-2.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200/80 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer max-w-full"
                    >
                      <span className="truncate max-w-44">{emp.nome_fantasia}</span>
                      <LucideIcons.PencilLine size={11} className="text-slate-400 shrink-0" />
                    </button>
                  ))}
                  {segmentoAtivo.lista.length > 6 && (
                    <button
                      type="button"
                      onClick={() => onFiltrarStatus(segmentoAtivo.id)}
                      className="h-7 px-2.5 rounded-lg bg-slate-100 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      +{segmentoAtivo.lista.length - 6} mais
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-900">Receita por ciclo</h2>
              <p className="text-xs text-slate-500">Distribuição do MRR ativo</p>
            </div>
            <LucideIcons.Layers size={16} className="text-slate-400 shrink-0" />
          </div>

          <div className="space-y-3">
            {resumo.ciclos.map((ciclo) => {
              const largura = ciclo.receita > 0 ? Math.max(6, Math.round((ciclo.receita / resumo.maiorReceitaCiclo) * 100)) : 0;
              return (
                <div key={ciclo.id} className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-medium text-slate-800">{ciclo.label}</span>
                      <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-2xs font-medium text-slate-500 tabular-nums">
                        {ciclo.quantidade}
                      </span>
                    </div>
                    <span className="font-semibold text-slate-900 tabular-nums shrink-0">
                      {moeda.format(ciclo.receita)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${ciclo.cor}`}
                      style={{ width: `${largura}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Bloco Operacional: Radar de vencimentos + Últimos cadastros */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-4">
        <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 min-w-0">
              <LucideIcons.CalendarClock size={16} className="text-slate-500 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900 truncate">Radar de vencimentos</h2>
            </div>
            <span className="text-xs text-slate-500 tabular-nums shrink-0">{janelaRadar} dias</span>
          </div>

          {resumo.vencimentos.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-500">Nenhum vencimento nos próximos {janelaRadar} dias.</p>
              <p className="text-xs text-slate-400 mt-0.5">Altere a janela acima para ampliar o radar.</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {resumo.vencimentos.map(({ empresa, data, dias }) => (
                <li key={empresa.id} className="flex items-center gap-2 py-2 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() => onEditarEmpresa(empresa)}
                    className="min-w-0 flex-1 flex items-center justify-between gap-2 px-2 py-1.5 text-left rounded-xl hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <span className="block text-sm font-medium text-slate-800 truncate">{empresa.nome_fantasia}</span>
                      <span className="block text-xs text-slate-400 truncate">
                        {dataCurta.format(data)} · {formatarCiclo(empresa.ciclo_cobranca)}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-2xs sm:text-xs font-medium border ${
                        dias < 0
                          ? 'bg-rose-50 text-rose-700 border-rose-200/70'
                          : dias <= 7
                            ? 'bg-amber-50 text-amber-800 border-amber-200/70'
                            : 'bg-slate-50 text-slate-600 border-slate-200/70'
                      }`}
                    >
                      {rotuloPrazo(dias)}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onAbrirEquipeEmpresa(empresa)}
                    className="w-8 h-8 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-500 hover:text-slate-900 border border-slate-200/70 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                    title="Abrir equipe do estabelecimento"
                    aria-label={`Abrir equipe de ${empresa.nome_fantasia}`}
                  >
                    <LucideIcons.Users size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 min-w-0">
              <LucideIcons.UserPlus size={16} className="text-slate-500 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-900 truncate">Últimos cadastros</h2>
            </div>
            <button
              type="button"
              onClick={() => onFiltrarStatus('todas')}
              className="text-xs font-medium text-slate-500 hover:text-slate-900 transition-colors cursor-pointer shrink-0"
            >
              Ver todos
            </button>
          </div>

          {resumo.recentes.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">Sem cadastros recentes.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {resumo.recentes.map(({ empresa, data }) => {
                const badge = rotuloStatusCurto(empresa.status_assinatura);
                return (
                  <li key={empresa.id} className="py-1.5 first:pt-0 last:pb-0">
                    <button
                      type="button"
                      onClick={() => onEditarEmpresa(empresa)}
                      className="w-full flex items-center justify-between gap-2.5 px-2 py-1.5 text-left rounded-xl hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-slate-800 truncate">{empresa.nome_fantasia}</span>
                        <span className="block text-xs text-slate-400 tabular-nums">{dataCurta.format(data)}</span>
                      </div>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-2xs font-medium border ${badge.classe}`}>
                        {badge.texto}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
