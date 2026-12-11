// src/components/superadmin/PainelAuditoriaGlobal.tsx
import { useEffect, useMemo, useState } from 'react';
import * as LucideIcons from '../../utils/lucideIcons';
import { Card5D } from '../financeiro/Card5D';
import {
  listarAuditoriaSuperAdmin,
  type CategoriaAuditoriaSaaS,
  type RegistroAuditoriaSaaS
} from '../../utils/centralOperacoesSaaS';

interface PainelAuditoriaGlobalProps {
  onIrParaMonitoramento?: () => void;
}

const CATEGORIAS_FILTRO: Array<{ id: 'todas' | CategoriaAuditoriaSaaS; label: string }> = [
  { id: 'todas', label: 'Todas' },
  { id: 'licenca', label: 'Licenças' },
  { id: 'empresa', label: 'Empresas' },
  { id: 'usuario', label: 'Usuários' },
  { id: 'planos', label: 'Planos & Preços' },
  { id: 'fatura', label: 'Faturas' },
  { id: 'feature_flag', label: 'Feature Flags' },
  { id: 'webhook', label: 'Webhooks MP' },
  { id: 'cardapio', label: 'Cardápio' }
];

const ESTILO_CATEGORIA: Record<
  CategoriaAuditoriaSaaS,
  { label: string; classePill: string; classeIcone: string; Icone: LucideIcons.LucideIcon }
> = {
  licenca: {
    label: 'Licença',
    classePill: 'bg-amber-50 text-amber-700 border-amber-200/80',
    classeIcone: 'bg-amber-50 text-amber-600 border-amber-200/80',
    Icone: LucideIcons.ShieldCheck
  },
  empresa: {
    label: 'Empresa',
    classePill: 'bg-sky-50 text-sky-700 border-sky-200/80',
    classeIcone: 'bg-sky-50 text-sky-600 border-sky-200/80',
    Icone: LucideIcons.Building2
  },
  usuario: {
    label: 'Usuário',
    classePill: 'bg-indigo-50 text-indigo-700 border-indigo-200/80',
    classeIcone: 'bg-indigo-50 text-indigo-600 border-indigo-200/80',
    Icone: LucideIcons.UserCog
  },
  planos: {
    label: 'Planos',
    classePill: 'bg-emerald-50 text-emerald-700 border-emerald-200/80',
    classeIcone: 'bg-emerald-50 text-emerald-600 border-emerald-200/80',
    Icone: LucideIcons.Crown
  },
  fatura: {
    label: 'Fatura',
    classePill: 'bg-rose-50 text-rose-700 border-rose-200/80',
    classeIcone: 'bg-rose-50 text-rose-600 border-rose-200/80',
    Icone: LucideIcons.Trash2
  },
  feature_flag: {
    label: 'Flag',
    classePill: 'bg-violet-50 text-violet-700 border-violet-200/80',
    classeIcone: 'bg-violet-50 text-violet-600 border-violet-200/80',
    Icone: LucideIcons.SlidersHorizontal
  },
  webhook: {
    label: 'Webhook',
    classePill: 'bg-cyan-50 text-cyan-700 border-cyan-200/80',
    classeIcone: 'bg-cyan-50 text-cyan-600 border-cyan-200/80',
    Icone: LucideIcons.Repeat
  },
  cardapio: {
    label: 'Cardápio',
    classePill: 'bg-slate-100 text-slate-700 border-slate-200',
    classeIcone: 'bg-slate-100 text-slate-600 border-slate-200',
    Icone: LucideIcons.Copy
  }
};

function formatarDataHoraAuditoria(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Agora';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function formatarValorDetalhe(valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return '—';
  if (typeof valor === 'boolean') return valor ? 'Sim' : 'Não';
  if (Array.isArray(valor)) return valor.join(', ') || '—';
  return String(valor);
}

export function PainelAuditoriaGlobal({ onIrParaMonitoramento }: PainelAuditoriaGlobalProps) {
  const [registros, setRegistros] = useState<RegistroAuditoriaSaaS[]>([]);
  const [tabelaAtiva, setTabelaAtiva] = useState(true);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [categoriaFiltro, setCategoriaFiltro] = useState<'todas' | CategoriaAuditoriaSaaS>('todas');
  const [busca, setBusca] = useState('');
  const [expandidoId, setExpandidoId] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    void listarAuditoriaSuperAdmin(120)
      .then((res) => {
        if (!ativo) return;
        setRegistros(res.registros);
        setTabelaAtiva(res.tabelaAtiva);
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, []);

  const recarregar = async () => {
    setAtualizando(true);
    try {
      const res = await listarAuditoriaSuperAdmin(120);
      setRegistros(res.registros);
      setTabelaAtiva(res.tabelaAtiva);
    } finally {
      setAtualizando(false);
    }
  };

  const metricas = useMemo(() => {
    const hojeStr = new Date().toISOString().split('T')[0];
    const hojeQtd = registros.filter((r) => r.criadoEm.startsWith(hojeStr)).length;
    const criticasQtd = registros.filter(
      (r) => r.categoria === 'licenca' || r.categoria === 'empresa' || r.categoria === 'fatura'
    ).length;
    const planosWebhooksQtd = registros.filter(
      (r) => r.categoria === 'planos' || r.categoria === 'webhook' || r.categoria === 'feature_flag'
    ).length;
    return {
      total: registros.length,
      hojeQtd,
      criticasQtd,
      planosWebhooksQtd
    };
  }, [registros]);

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return registros.filter((r) => {
      if (categoriaFiltro !== 'todas' && r.categoria !== categoriaFiltro) return false;
      if (!termo) return true;
      return (
        r.acao.toLowerCase().includes(termo) ||
        (r.alvoNome || '').toLowerCase().includes(termo) ||
        (r.responsavelEmail || '').toLowerCase().includes(termo)
      );
    });
  }, [registros, categoriaFiltro, busca]);

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-300">
      {/* Cabeçalho da Trilha de Auditoria */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 tracking-tight">
              Audit Trail Global
            </h2>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-medium border ${
                tabelaAtiva
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  tabelaAtiva ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {tabelaAtiva ? 'Banco sincronizado' : 'Modo cache local'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Rastreabilidade completa de licenças, suspensões, usuários, preços, faturas e rollouts.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onIrParaMonitoramento && (
            <button
              type="button"
              onClick={onIrParaMonitoramento}
              className="px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200/80 text-xs font-medium transition-all active:scale-95 flex items-center gap-1.5 cursor-pointer"
            >
              <LucideIcons.ShieldAlert size={14} strokeWidth={2} />
              <span className="hidden sm:inline">Escudo de Segurança</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => void recarregar()}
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

      {/* Aviso amigável caso a migration ainda não tenha sido executada */}
      {!tabelaAtiva && (
        <div className="bg-amber-50 border border-amber-200/80 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
          <LucideIcons.Database size={16} className="shrink-0 mt-0.5 text-amber-600" />
          <p className="leading-relaxed">
            Exibindo auditoria armazenada localmente nesta sessão. Execute a migration{' '}
            <code className="font-mono font-semibold">
              20261211000002_central_auditoria_flags_webhooks_churn.sql
            </code>{' '}
            no Supabase para persistência permanente em nuvem.
          </p>
        </div>
      )}

      {/* 4 Mini KPIs 5D */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card5D innerClassName="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Eventos registrados</span>
            <LucideIcons.FileText size={15} className="text-slate-400" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold text-slate-950 tabular-nums mt-1.5">
            {metricas.total}
          </p>
          <p className="text-2xs text-slate-400 mt-0.5">últimos 120 logs</p>
        </Card5D>

        <Card5D innerClassName="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Ações hoje</span>
            <LucideIcons.Clock size={15} className="text-emerald-500" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold text-slate-950 tabular-nums mt-1.5">
            {metricas.hojeQtd}
          </p>
          <p className="text-2xs text-slate-400 mt-0.5">rastreio em tempo real</p>
        </Card5D>

        <Card5D innerClassName="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Licenças &amp; Contas</span>
            <LucideIcons.ShieldCheck size={15} className="text-amber-500" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold text-slate-950 tabular-nums mt-1.5">
            {metricas.criticasQtd}
          </p>
          <p className="text-2xs text-slate-400 mt-0.5">edições, bloqueios e faturas</p>
        </Card5D>

        <Card5D innerClassName="p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500">Preços, Flags &amp; MP</span>
            <LucideIcons.SlidersHorizontal size={15} className="text-violet-500" />
          </div>
          <p className="text-xl sm:text-2xl font-semibold text-slate-950 tabular-nums mt-1.5">
            {metricas.planosWebhooksQtd}
          </p>
          <p className="text-2xs text-slate-400 mt-0.5">configurações e retries</p>
        </Card5D>
      </div>

      {/* Barra de Busca e Filtros */}
      <div className="bg-white p-3.5 sm:p-4 rounded-3xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="relative">
          <LucideIcons.Search
            size={15}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
          />
          <input
            type="text"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por ação, estabelecimento ou responsável..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:bg-white transition-all"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          {CATEGORIAS_FILTRO.map((cat) => {
            const ativo = categoriaFiltro === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoriaFiltro(cat.id)}
                className={`px-3 py-1.5 rounded-xl text-2xs sm:text-xs font-medium whitespace-nowrap transition-all cursor-pointer active:scale-95 ${
                  ativo
                    ? 'bg-slate-950 text-white shadow-2xs'
                    : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200/70'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Timeline de Registros */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        {carregando ? (
          <div className="p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
            <LucideIcons.Loader2 size={16} className="animate-spin" />
            Carregando trilha de auditoria...
          </div>
        ) : filtrados.length === 0 ? (
          <div className="p-8 sm:p-10 text-center space-y-2">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <LucideIcons.FileText size={20} />
            </div>
            <p className="text-sm font-medium text-slate-800">Nenhum evento encontrado</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Qualquer alteração em licenças, estabelecimentos, preços, usuários, flags ou reprocessamento
              de pagamentos aparecerá automaticamente aqui.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtrados.map((item) => {
              const estilo = ESTILO_CATEGORIA[item.categoria] || ESTILO_CATEGORIA.licenca;
              const IconeCat = estilo.Icone;
              const detalhesEntries = Object.entries(item.detalhes || {});
              const temDetalhes = detalhesEntries.length > 0;
              const aberto = expandidoId === item.id;

              return (
                <div key={item.id} className="p-3.5 sm:p-4 hover:bg-slate-50/70 transition-colors">
                  <div className="flex items-start gap-3">
                    <span
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${estilo.classeIcone}`}
                    >
                      <IconeCat size={16} strokeWidth={2} />
                    </span>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                          <span
                            className={`px-2 py-0.5 rounded-md text-2xs font-medium border ${estilo.classePill}`}
                          >
                            {estilo.label}
                          </span>
                          {item.alvoNome && (
                            <span className="text-2xs font-medium text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md truncate max-w-44 sm:max-w-xs">
                              {item.alvoNome}
                            </span>
                          )}
                        </div>
                        <span className="text-2xs text-slate-400 font-mono tabular-nums shrink-0">
                          {formatarDataHoraAuditoria(item.criadoEm)}
                        </span>
                      </div>

                      <p className="text-xs sm:text-sm font-medium text-slate-900 leading-snug">
                        {item.acao}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <span className="text-2xs text-slate-500 truncate">
                          Responsável: {item.responsavelEmail || 'super_admin'}
                        </span>

                        {temDetalhes && (
                          <button
                            type="button"
                            onClick={() => setExpandidoId(aberto ? null : item.id)}
                            className="inline-flex items-center gap-1 text-2xs font-medium text-slate-600 hover:text-slate-950 cursor-pointer"
                          >
                            <span>{aberto ? 'Ocultar metadados' : 'Ver metadados'}</span>
                            <LucideIcons.ChevronDown
                              size={12}
                              className={`transition-transform duration-200 ${aberto ? 'rotate-180' : ''}`}
                            />
                          </button>
                        )}
                      </div>

                      {temDetalhes && (
                        <div className={`qr-collapse ${aberto ? 'qr-collapse-open' : ''}`}>
                          <div className="qr-collapse-inner">
                            <div className="mt-2 p-2.5 rounded-xl bg-slate-950 text-slate-200 text-2xs font-mono grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                              {detalhesEntries.map(([chave, val]) => (
                                <div key={chave} className="truncate">
                                  <span className="text-slate-400">{chave}:</span>{' '}
                                  <span className="text-emerald-300">{formatarValorDetalhe(val)}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
