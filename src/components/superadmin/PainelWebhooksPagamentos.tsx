// src/components/superadmin/PainelWebhooksPagamentos.tsx
import { useCallback, useEffect, useMemo, useState } from 'react';
import * as LucideIcons from '../../utils/lucideIcons';
import { Card5D } from '../financeiro/Card5D';
import {
  listarEventosWebhookEPagamentos,
  reprocessarPagamentoMercadoPagoSuperAdmin,
  type EventoWebhookPagamentoSaaS
} from '../../utils/centralOperacoesSaaS';

export interface EmpresaMapaWebhook {
  id: string;
  nome_fantasia: string;
}

interface PainelWebhooksPagamentosProps {
  empresas: EmpresaMapaWebhook[];
  onNotificar: (mensagem: string, tipo: 'sucesso' | 'erro') => void;
  onPagamentoConfirmado?: () => Promise<void>;
}

type FiltroStatusEventoMP = 'todos' | 'approved' | 'pending' | 'rejected';

function formatarMoedaSimples(valor?: number): string {
  if (typeof valor !== 'number' || !Number.isFinite(valor)) return '—';
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatarDataHoraCurta(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function obterEstiloStatusMP(status: string): { label: string; classe: string } {
  const s = status.toLowerCase();
  if (s === 'approved' || s === 'paga') {
    return { label: 'approved', classe: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  if (s === 'pending' || s === 'in_process') {
    return { label: s, classe: 'bg-amber-50 text-amber-700 border-amber-200' };
  }
  return { label: s || 'error', classe: 'bg-rose-50 text-rose-700 border-rose-200' };
}

function rotuloOrigem(origem: EventoWebhookPagamentoSaaS['origem']): string {
  if (origem === 'super_admin_retry') return 'Retry Master';
  if (origem === 'checkout_verify') return 'Checkout Verify';
  if (origem === 'fatura_banco') return 'Fatura Registrada';
  return 'Webhook MP';
}

export function PainelWebhooksPagamentos({
  empresas,
  onNotificar,
  onPagamentoConfirmado
}: PainelWebhooksPagamentosProps) {
  const [eventos, setEventos] = useState<EventoWebhookPagamentoSaaS[]>([]);
  const [tabelaLogsAtiva, setTabelaLogsAtiva] = useState(true);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatusEventoMP>('todos');
  const [paymentIdManual, setPaymentIdManual] = useState('');
  const [reprocessandoId, setReprocessandoId] = useState<string | null>(null);
  const [ultimoRetorno, setUltimoRetorno] = useState<{
    ok: boolean;
    titulo: string;
    detalhe: string;
  } | null>(null);

  const mapaEmpresas = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const emp of empresas) {
      mapa.set(emp.id, emp.nome_fantasia);
    }
    return mapa;
  }, [empresas]);

  useEffect(() => {
    let ativo = true;
    void listarEventosWebhookEPagamentos(mapaEmpresas)
      .then((res) => {
        if (!ativo) return;
        setEventos(res.eventos);
        setTabelaLogsAtiva(res.tabelaLogsAtiva);
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, [mapaEmpresas]);

  const recarregarLista = useCallback(async () => {
    setAtualizando(true);
    try {
      const res = await listarEventosWebhookEPagamentos(mapaEmpresas);
      setEventos(res.eventos);
      setTabelaLogsAtiva(res.tabelaLogsAtiva);
    } finally {
      setAtualizando(false);
    }
  }, [mapaEmpresas]);

  const executarReprocessamento = async (paymentId: string) => {
    const limpo = paymentId.trim();
    if (!limpo) {
      onNotificar('Cole um Payment ID numérico do Mercado Pago.', 'erro');
      return;
    }

    setReprocessandoId(limpo);
    try {
      const res = await reprocessarPagamentoMercadoPagoSuperAdmin(limpo);
      setUltimoRetorno({
        ok: res.ok && res.approved,
        titulo: `Payment #${res.paymentId || limpo} · ${res.status.toUpperCase()}`,
        detalhe: res.mensagem
      });

      if (!res.ok) {
        onNotificar(res.mensagem, 'erro');
        return;
      }

      onNotificar(res.mensagem, res.approved ? 'sucesso' : 'erro');
      if (res.approved && onPagamentoConfirmado) {
        await onPagamentoConfirmado();
      }
      await recarregarLista();
    } finally {
      setReprocessandoId(null);
    }
  };

  const metricas = useMemo(() => {
    const aprovados = eventos.filter((e) => e.statusMp === 'approved').length;
    const pendentes = eventos.filter(
      (e) => e.statusMp === 'pending' || e.statusMp === 'in_process'
    ).length;
    const falhas = eventos.filter(
      (e) => e.statusMp !== 'approved' && e.statusMp !== 'pending' && e.statusMp !== 'in_process'
    ).length;
    return { total: eventos.length, aprovados, pendentes, falhas };
  }, [eventos]);

  const filtrados = useMemo(() => {
    return eventos.filter((ev) => {
      if (filtroStatus === 'todos') return true;
      if (filtroStatus === 'approved') return ev.statusMp === 'approved';
      if (filtroStatus === 'pending') {
        return ev.statusMp === 'pending' || ev.statusMp === 'in_process';
      }
      return ev.statusMp !== 'approved' && ev.statusMp !== 'pending' && ev.statusMp !== 'in_process';
    });
  }, [eventos, filtroStatus]);

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-300">
      {/* Cabeçalho Central de Webhooks */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 tracking-tight">
              Central de Webhooks &amp; Pagamentos MP
            </h2>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-medium border ${
                tabelaLogsAtiva
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {tabelaLogsAtiva ? 'Logs webhook ativos' : 'Modo faturas + retry'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Inspecione notificações do Mercado Pago e execute reprocessamento (Retry) com 1 clique caso haja oscilação externa.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void recarregarLista()}
          disabled={atualizando}
          className="px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-900 text-white text-xs font-medium shadow-xs transition-all active:scale-95 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
        >
          <LucideIcons.RefreshCw
            size={14}
            strokeWidth={2}
            className={atualizando ? 'animate-spin' : ''}
          />
          Atualizar Eventos
        </button>
      </div>

      {/* Reprocessador Manual de Payment ID */}
      <div className="bg-slate-950 text-white p-4 sm:p-5 rounded-3xl border border-slate-800 shadow-sm space-y-3">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
            <LucideIcons.Repeat size={16} />
          </span>
          <div>
            <h3 className="text-xs sm:text-sm font-semibold">
              Reprocessador Manual por Payment ID (Mercado Pago)
            </h3>
            <p className="text-2xs text-slate-400">
              Cliente mandou comprovante PIX ou webhook atrasou? Cole o ID do pagamento para consultar e liberar a licença na hora.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executarReprocessamento(paymentIdManual);
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={paymentIdManual}
            onChange={(e) => setPaymentIdManual(e.target.value)}
            placeholder="Ex: 102938475610"
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs sm:text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
          />
          <button
            type="submit"
            disabled={Boolean(reprocessandoId)}
            className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs sm:text-sm font-semibold transition-all active:scale-95 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
          >
            {reprocessandoId === paymentIdManual.trim() && paymentIdManual.trim() ? (
              <LucideIcons.Loader2 size={15} className="animate-spin" />
            ) : (
              <LucideIcons.Play size={14} />
            )}
            Consultar &amp; Reprocessar
          </button>
        </form>

        {ultimoRetorno && (
          <div
            className={`p-3 rounded-2xl border text-xs flex items-start gap-2 ${
              ultimoRetorno.ok
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
            }`}
          >
            {ultimoRetorno.ok ? (
              <LucideIcons.CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-400" />
            ) : (
              <LucideIcons.AlertTriangle size={15} className="shrink-0 mt-0.5 text-amber-400" />
            )}
            <div className="min-w-0">
              <p className="font-semibold">{ultimoRetorno.titulo}</p>
              <p className="text-2xs opacity-90 mt-0.5">{ultimoRetorno.detalhe}</p>
            </div>
          </div>
        )}
      </div>

      {/* 4 Mini Cards de Métrica */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Card5D innerClassName="p-4">
          <span className="text-xs font-medium text-slate-500">Total rastreado</span>
          <p className="text-xl sm:text-2xl font-semibold text-slate-950 tabular-nums mt-1">
            {metricas.total}
          </p>
        </Card5D>
        <Card5D innerClassName="p-4">
          <span className="text-xs font-medium text-slate-500">Approved</span>
          <p className="text-xl sm:text-2xl font-semibold text-emerald-600 tabular-nums mt-1">
            {metricas.aprovados}
          </p>
        </Card5D>
        <Card5D innerClassName="p-4">
          <span className="text-xs font-medium text-slate-500">Pending</span>
          <p className="text-xl sm:text-2xl font-semibold text-amber-600 tabular-nums mt-1">
            {metricas.pendentes}
          </p>
        </Card5D>
        <Card5D innerClassName="p-4">
          <span className="text-xs font-medium text-slate-500">Rejected / Erro</span>
          <p className="text-xl sm:text-2xl font-semibold text-rose-600 tabular-nums mt-1">
            {metricas.falhas}
          </p>
        </Card5D>
      </div>

      {/* Filtros + Lista de Eventos */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-3.5 sm:p-4 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'todos', label: `Todos (${metricas.total})` },
              { id: 'approved', label: `Approved (${metricas.aprovados})` },
              { id: 'pending', label: `Pending (${metricas.pendentes})` },
              { id: 'rejected', label: `Rejected / Erro (${metricas.falhas})` }
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFiltroStatus(f.id)}
              className={`px-3 py-1.5 rounded-xl text-2xs sm:text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                filtroStatus === f.id
                  ? 'bg-slate-950 text-white'
                  : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200/70'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {carregando ? (
          <div className="p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
            <LucideIcons.Loader2 size={16} className="animate-spin" />
            Consultando logs e faturas do Mercado Pago...
          </div>
        ) : filtrados.length === 0 ? (
          <div className="p-8 sm:p-10 text-center space-y-2">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
              <LucideIcons.CreditCard size={20} />
            </div>
            <p className="text-sm font-medium text-slate-800">Nenhum evento neste filtro</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Assim que clientes gerarem cobranças PIX ou Checkout Pro no Mercado Pago, os webhooks e IDs aparecerão aqui.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filtrados.map((ev) => {
              const badge = obterEstiloStatusMP(ev.statusMp);
              const emRetry = reprocessandoId === ev.paymentId;

              return (
                <div
                  key={ev.id}
                  className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className={`px-2 py-0.5 rounded-md text-2xs font-mono font-semibold border ${badge.classe}`}
                      >
                        {badge.label}
                      </span>
                      <span className="text-xs font-mono font-semibold text-slate-900">
                        #{ev.paymentId}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-2xs bg-slate-100 text-slate-600 font-medium">
                        {rotuloOrigem(ev.origem)}
                      </span>
                      <span className="text-2xs text-slate-400 font-mono tabular-nums">
                        {formatarDataHoraCurta(ev.criadoEm)}
                      </span>
                    </div>

                    <p className="text-xs sm:text-sm font-medium text-slate-800 truncate">
                      {ev.empresaNome || ev.empresaId || 'Estabelecimento não identificado'}
                      {typeof ev.valor === 'number' ? ` · ${formatarMoedaSimples(ev.valor)}` : ''}
                    </p>

                    {ev.mensagem && (
                      <p className="text-2xs text-slate-500 leading-relaxed">{ev.mensagem}</p>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={Boolean(reprocessandoId)}
                    onClick={() => void executarReprocessamento(ev.paymentId)}
                    className="px-3 py-2 rounded-xl bg-white hover:bg-slate-950 text-slate-800 hover:text-white border border-slate-200 hover:border-slate-950 text-xs font-medium shadow-2xs transition-all active:scale-95 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    <LucideIcons.RotateCcw
                      size={13}
                      className={emRetry ? 'animate-spin' : ''}
                    />
                    {emRetry ? 'Reprocessando...' : 'Reprocessar'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
