// src/components/superadmin/PainelMonitoramentoSistema.tsx
// Central NOC em tempo real: saúde de serviços (Banco, Auth, Mercado Pago, Webhook, QR), funil e anti-invasão.
import { useCallback, useEffect, useMemo, useState } from 'react';
import * as LucideIcons from '../../utils/lucideIcons';
import { supabase } from '../../lib/supabase';
import {
  obterStatusIntegracaoMercadoPago,
  testarConexaoMercadoPagoServidor,
  type ConfiguracaoGlobalSaaS,
  type StatusIntegracaoMercadoPago,
} from '../../utils/configuracoesSaaS';
import {
  carregarEventosSegurancaSuperAdmin,
  carregarResumoFunilSuperAdmin,
  limparEventosSegurancaResolvidos,
  marcarEventoSegurancaResolvido,
  type EventoSegurancaSaaS,
  type ResumoFunilSaaS,
  type SeveridadeSegurancaSaaS,
} from '../../utils/telemetriaSaaS';
import { Card5D } from '../financeiro/Card5D';

type StatusSonda = 'online' | 'fora';

interface SondaSaude {
  id: 'banco' | 'auth' | 'mercadopago' | 'webhook' | 'qrcode' | 'rls';
  nome: string;
  categoria: string;
  status: StatusSonda;
  latenciaMs: number | null;
  resumo: string;
  acaoDestino?: 'planos' | 'mercadopago_cms';
  acaoLabel?: string;
}

interface EmpresaResumoMonitor {
  id: string;
  status_assinatura: string;
}

interface PainelMonitoramentoSistemaProps {
  empresas: EmpresaResumoMonitor[];
  configSaaS: ConfiguracaoGlobalSaaS;
  statusIntegracaoMP: StatusIntegracaoMercadoPago | null;
  urlWebhookOficial: string;
  onAbrirCentral: (subAba: 'planos' | 'mercadopago_cms' | 'founder_dev') => void;
}

const FUNIL_VAZIO: ResumoFunilSaaS = {
  visita_landing: { hoje: 0, total: 0 },
  visita_login: { hoje: 0, total: 0 },
  visita_cadastro: { hoje: 0, total: 0 },
  visita_pagamento: { hoje: 0, total: 0 },
  clique_contato: { hoje: 0, total: 0 },
  clique_criar_conta: { hoje: 0, total: 0 },
  fonte: 'local',
};

function formatarHoraCurta(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return '--:--';
  return data.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function obterEstiloSeveridade(sev: SeveridadeSegurancaSaaS): { label: string; classe: string } {
  if (sev === 'critica') return { label: 'Crítica', classe: 'bg-rose-100 text-rose-800 border-rose-200' };
  if (sev === 'alta') return { label: 'Alta', classe: 'bg-amber-100 text-amber-800 border-amber-200' };
  if (sev === 'media') return { label: 'Média', classe: 'bg-sky-100 text-sky-800 border-sky-200' };
  return { label: 'Baixa', classe: 'bg-slate-100 text-slate-700 border-slate-200' };
}

export function PainelMonitoramentoSistema({
  empresas,
  configSaaS,
  statusIntegracaoMP,
  urlWebhookOficial,
  onAbrirCentral,
}: PainelMonitoramentoSistemaProps) {
  const [sondas, setSondas] = useState<SondaSaude[]>([]);
  const [historicoLatenciaDb, setHistoricoLatenciaDb] = useState<number[]>([]);
  const [funil, setFunil] = useState<ResumoFunilSaaS>(FUNIL_VAZIO);
  const [eventosSeguranca, setEventosSeguranca] = useState<EventoSegurancaSaaS[]>([]);
  const [verificando, setVerificando] = useState<boolean>(true);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [ultimaChecagem, setUltimaChecagem] = useState<string>('');

  const executarSondas = useCallback(async () => {
    const inicioDb = performance.now();
    const resDbPromise = supabase
      .from('configuracoes_saas')
      .select('id, dados')
      .eq('id', 'global')
      .maybeSingle();

    const inicioAuth = performance.now();
    const resAuthPromise = supabase.auth.getSession();

    const inicioQr = performance.now();
    const resQrPromise = supabase
      .from('modulos_catalogo')
      .select('id, valor_mensal_sugerido')
      .limit(5);

    const inicioMp = performance.now();
    const resMpStatusPromise = obterStatusIntegracaoMercadoPago().catch(() => statusIntegracaoMP);
    const resMpTestePromise = testarConexaoMercadoPagoServidor().catch((err: unknown) => ({
      ok: false,
      error: err instanceof Error ? err.message : 'Falha ao consultar gateway Mercado Pago.',
    }));

    const inicioWebhook = performance.now();
    const resWebhookPromise = (async () => {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 6000);
      try {
        const resp = await fetch(urlWebhookOficial, {
          method: 'OPTIONS',
          signal: controller.signal,
        });
        return { ok: resp.status < 500, status: resp.status };
      } catch {
        return { ok: false, status: 0 };
      } finally {
        window.clearTimeout(timer);
      }
    })();

    const [
      resDb,
      resAuth,
      resQr,
      resMpStatus,
      resMpTeste,
      resWebhook,
      resFunil,
      resSeguranca,
    ] = await Promise.all([
      resDbPromise,
      resAuthPromise,
      resQrPromise,
      resMpStatusPromise,
      resMpTestePromise,
      resWebhookPromise,
      carregarResumoFunilSuperAdmin(),
      carregarEventosSegurancaSuperAdmin(),
    ]);

    const latDb = Math.max(1, Math.round(performance.now() - inicioDb));
    const latAuth = Math.max(1, Math.round(performance.now() - inicioAuth));
    const latQr = Math.max(1, Math.round(performance.now() - inicioQr));
    const latMp = Math.max(1, Math.round(performance.now() - inicioMp));
    const latWebhook = Math.max(1, Math.round(performance.now() - inicioWebhook));

    const dbOk = !resDb.error;
    const authOk = !resAuth.error && Boolean(resAuth.data?.session?.user);
    const qrOk = !resQr.error;
    const planosValidos = Number(configSaaS.ciclos.mensal.valorTotalCiclo || 0) > 0;
    const mpConfigurado = Boolean(resMpStatus?.configured || configSaaS.mpGatewayToken);
    const mpOk = mpConfigurado && Boolean(resMpTeste.ok) && planosValidos;

    const dadosPublicos = (resDb.data?.dados || {}) as Record<string, unknown>;
    const tokenVazadoPublico = Boolean(
      typeof dadosPublicos.mpAccessToken === 'string' && dadosPublicos.mpAccessToken.trim()
    );
    const rlsOk = dbOk && !tokenVazadoPublico;

    const novasSondas: SondaSaude[] = [
      {
        id: 'banco',
        nome: 'Banco de Dados (PostgreSQL)',
        categoria: 'Infraestrutura',
        status: dbOk ? 'online' : 'fora',
        latenciaMs: latDb,
        resumo: !dbOk
          ? 'Falha na leitura do banco de dados'
          : latDb < 350
            ? `Resposta rápida (${latDb} ms)`
            : latDb < 900
              ? `Estável (${latDb} ms)`
              : `Latência elevada (${latDb} ms)`,
      },
      {
        id: 'mercadopago',
        nome: 'Mercado Pago · PIX, QR Code & Link',
        categoria: 'Pagamentos',
        status: mpOk ? 'online' : 'fora',
        latenciaMs: latMp,
        resumo: mpOk
          ? `Checkout e PIX operacionais (${latMp} ms)`
          : !mpConfigurado
            ? 'Access Token não configurado no cofre'
            : !planosValidos
              ? 'Valor de plano inválido para checkout'
              : resMpTeste.error || 'Falha de comunicação com Mercado Pago',
        acaoDestino: 'mercadopago_cms',
        acaoLabel: mpOk ? 'Gerenciar' : 'Corrigir token',
      },
      {
        id: 'webhook',
        nome: 'Webhook Retorno Automático',
        categoria: 'Edge Function',
        status: resWebhook.ok ? 'online' : 'fora',
        latenciaMs: latWebhook,
        resumo: resWebhook.ok
          ? `Endpoint acessível (HTTP ${resWebhook.status})`
          : 'Endpoint de webhook inacessível no momento',
      },
      {
        id: 'auth',
        nome: 'Autenticação & Sessão JWT',
        categoria: 'Acesso',
        status: authOk ? 'online' : 'fora',
        latenciaMs: latAuth,
        resumo: authOk ? `Sessão validada (${latAuth} ms)` : 'Falha ao validar sessão ativa',
      },
      {
        id: 'qrcode',
        nome: 'Cardápio Digital & Módulos QR',
        categoria: 'Operação Clientes',
        status: qrOk ? 'online' : 'fora',
        latenciaMs: latQr,
        resumo: qrOk
          ? `Catálogo e autoatendimento ativos (${latQr} ms)`
          : 'Falha ao consultar catálogo de módulos',
        acaoDestino: 'planos',
        acaoLabel: 'Ver catálogo',
      },
      {
        id: 'rls',
        nome: 'Cofre de Segredos & Escudo RLS',
        categoria: 'Segurança',
        status: rlsOk ? 'online' : 'fora',
        latenciaMs: null,
        resumo: rlsOk
          ? 'Credenciais isoladas no cofre privado · RLS ativa'
          : 'Token exposto na camada pública — salve no cofre',
        acaoDestino: 'mercadopago_cms',
        acaoLabel: rlsOk ? undefined : 'Proteger agora',
      },
    ];

    setSondas(novasSondas);
    if (dbOk) {
      setHistoricoLatenciaDb((prev) => [...prev.slice(-7), latDb]);
    }
    setFunil(resFunil);
    setEventosSeguranca(resSeguranca);
    setUltimaChecagem(formatarHoraCurta(new Date().toISOString()));
    setVerificando(false);
  }, [configSaaS, statusIntegracaoMP, urlWebhookOficial]);

  useEffect(() => {
    let ativo = true;
    const timerInicial = window.setTimeout(() => {
      if (ativo) void executarSondas();
    }, 0);

    if (!autoRefresh) {
      return () => {
        ativo = false;
        window.clearTimeout(timerInicial);
      };
    }

    const intervalo = window.setInterval(() => {
      if (ativo) void executarSondas();
    }, 30_000);

    return () => {
      ativo = false;
      window.clearTimeout(timerInicial);
      window.clearInterval(intervalo);
    };
  }, [autoRefresh, executarSondas]);

  const handleVerificarAgora = () => {
    setVerificando(true);
    void executarSondas();
  };

  const handleResolverAlerta = async (id: string) => {
    setEventosSeguranca((prev) =>
      prev.map((ev) => (ev.id === id ? { ...ev, resolvido: true } : ev))
    );
    await marcarEventoSegurancaResolvido(id);
  };

  const handleLimparResolvidos = async () => {
    setEventosSeguranca((prev) => prev.filter((ev) => !ev.resolvido));
    await limparEventosSegurancaResolvidos();
  };

  const resumoGeral = useMemo(() => {
    const total = sondas.length;
    const onlineCount = sondas.filter((s) => s.status === 'online').length;
    const foraCount = total - onlineCount;
    const alertasAbertos = eventosSeguranca.filter((ev) => !ev.resolvido).length;
    const criticosAbertos = eventosSeguranca.filter(
      (ev) => !ev.resolvido && (ev.severidade === 'critica' || ev.severidade === 'alta')
    ).length;
    const pendentesCheckout = empresas.filter((e) => e.status_assinatura === 'pendente').length;

    const taxaCriarConta =
      funil.visita_landing.total > 0
        ? Math.min(100, Math.round((funil.clique_criar_conta.total / funil.visita_landing.total) * 100))
        : 0;

    return {
      total,
      onlineCount,
      foraCount,
      alertasAbertos,
      criticosAbertos,
      pendentesCheckout,
      taxaCriarConta,
    };
  }, [sondas, eventosSeguranca, empresas, funil]);

  const maxLatencia = Math.max(300, ...historicoLatenciaDb);

  const cardsFunil = [
    {
      label: 'Visitas Landing Page',
      hoje: funil.visita_landing.hoje,
      total: funil.visita_landing.total,
      Icone: LucideIcons.Home,
      cor: 'text-emerald-600 bg-emerald-50 border-emerald-200/70',
    },
    {
      label: 'Visitas Tela Login',
      hoje: funil.visita_login.hoje,
      total: funil.visita_login.total,
      Icone: LucideIcons.LogIn,
      cor: 'text-sky-600 bg-sky-50 border-sky-200/70',
    },
    {
      label: 'Cliques em Criar Conta',
      hoje: funil.clique_criar_conta.hoje,
      total: funil.clique_criar_conta.total,
      Icone: LucideIcons.UserPlus,
      cor: 'text-indigo-600 bg-indigo-50 border-indigo-200/70',
    },
    {
      label: 'Cliques Entrar em Contato',
      hoje: funil.clique_contato.hoje,
      total: funil.clique_contato.total,
      Icone: LucideIcons.MessageCircle,
      cor: 'text-amber-600 bg-amber-50 border-amber-200/70',
    },
    {
      label: 'Chegaram ao Pagamento',
      hoje: funil.visita_pagamento.hoje,
      total: funil.visita_pagamento.total,
      Icone: LucideIcons.CreditCard,
      cor: 'text-slate-700 bg-slate-100 border-slate-200/80',
    },
  ];

  const resumoAmeacas = useMemo(() => {
    const abertos = eventosSeguranca.filter((e) => !e.resolvido);
    return {
      forcaBruta: abertos.filter((e) => e.tipo === 'forca_bruta').length,
      payloads: abertos.filter((e) => e.tipo === 'payload_suspeito').length,
      acessoMaster: abertos.filter((e) => e.tipo === 'acesso_negado_master').length,
      falhasLogin: abertos.filter((e) => e.tipo === 'falha_login').length,
    };
  }, [eventosSeguranca]);

  const sistemaSaudavel = resumoGeral.total > 0 && resumoGeral.foraCount === 0;

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-300">
      {/* STATUS GLOBAL DO SISTEMA EM TEMPO REAL */}
      <section
        aria-label="Status geral do sistema"
        className={`rounded-2xl sm:rounded-3xl border p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3.5 shadow-2xs ${
          verificando && sondas.length === 0
            ? 'bg-white border-slate-200/80'
            : sistemaSaudavel
              ? 'bg-emerald-950 text-white border-emerald-800'
              : 'bg-rose-950 text-white border-rose-800'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <span
            className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border ${
              verificando && sondas.length === 0
                ? 'bg-slate-100 text-slate-500 border-slate-200'
                : sistemaSaudavel
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
            }`}
          >
            {verificando && sondas.length === 0 ? (
              <LucideIcons.Loader2 size={18} className="animate-spin" />
            ) : sistemaSaudavel ? (
              <LucideIcons.ShieldCheck size={20} />
            ) : (
              <LucideIcons.ShieldAlert size={20} />
            )}
          </span>

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-semibold tracking-tight">
                {verificando && sondas.length === 0
                  ? 'Executando diagnóstico em tempo real...'
                  : sistemaSaudavel
                    ? 'Todos os serviços operando normalmente'
                    : `${resumoGeral.foraCount} serviço(s) com alerta ou fora do ar`}
              </h2>
              {ultimaChecagem && (
                <span className="px-2 py-0.5 rounded-full bg-white/10 font-mono text-2xs">
                  {ultimaChecagem}
                </span>
              )}
            </div>
            <p
              className={`text-xs mt-0.5 ${
                verificando && sondas.length === 0
                  ? 'text-slate-500'
                  : sistemaSaudavel
                    ? 'text-emerald-200/80'
                    : 'text-rose-200/80'
              }`}
            >
              {resumoGeral.onlineCount}/{resumoGeral.total || 6} sondas online ·{' '}
              {resumoGeral.alertasAbertos} alerta(s) de segurança em aberto
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            className={`h-8 px-3 rounded-xl text-xs font-medium border inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all ${
              verificando && sondas.length === 0
                ? 'bg-slate-100 text-slate-700 border-slate-200'
                : autoRefresh
                  ? 'bg-white/15 text-white border-white/25'
                  : 'bg-transparent text-white/70 border-white/15'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                autoRefresh ? 'bg-emerald-400 animate-pulse' : 'bg-slate-400'
              }`}
            />
            <span>Auto 30s</span>
          </button>

          <button
            type="button"
            onClick={handleVerificarAgora}
            disabled={verificando}
            className="h-8 px-3.5 rounded-xl bg-white text-slate-900 hover:bg-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs active:scale-95 transition-all cursor-pointer disabled:opacity-60"
          >
            <LucideIcons.RefreshCw size={13} className={verificando ? 'animate-spin' : ''} />
            <span>Testar tudo</span>
          </button>
        </div>
      </section>

      {/* SONDAS DE SAÚDE DOS SERVIÇOS (VERDE ONLINE / VERMELHO FORA) */}
      <section aria-label="Sondas de disponibilidade e latência" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {sondas.map((sonda) => {
          const online = sonda.status === 'online';
          return (
            <Card5D
              key={sonda.id}
              interativo={false}
              className={`p-4 border transition-colors ${
                online ? 'border-slate-200/80' : 'border-rose-300 bg-rose-50/40'
              }`}
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0">
                  <span className="text-2xs font-mono uppercase tracking-wider text-slate-400 block">
                    {sonda.categoria}
                  </span>
                  <h3 className="text-sm font-semibold text-slate-900 truncate mt-0.5">
                    {sonda.nome}
                  </h3>
                </div>

                <span
                  className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-2xs font-semibold border ${
                    online
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80'
                      : 'bg-rose-100 text-rose-700 border-rose-200'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      online ? 'bg-emerald-500 animate-pulse' : 'bg-rose-600'
                    }`}
                  />
                  <span>{online ? 'ONLINE' : 'FORA'}</span>
                </span>
              </div>

              <p className={`text-xs mt-2.5 ${online ? 'text-slate-600' : 'text-rose-700 font-medium'}`}>
                {sonda.resumo}
              </p>

              {/* Gráfico de velocidade do banco em tempo real */}
              {sonda.id === 'banco' && historicoLatenciaDb.length > 0 && (
                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-end justify-between gap-2">
                  <span className="text-2xs font-mono text-slate-400">Histórico ping</span>
                  <div className="flex items-end gap-1 h-5">
                    {historicoLatenciaDb.map((ms, idx) => {
                      const altura = Math.max(20, Math.min(100, Math.round((ms / maxLatencia) * 100)));
                      return (
                        <span
                          key={`${idx}-${ms}`}
                          title={`${ms} ms`}
                          className={`w-2 rounded-t-sm transition-all ${
                            ms < 350 ? 'bg-emerald-500' : ms < 900 ? 'bg-amber-500' : 'bg-rose-500'
                          }`}
                          style={{ height: `${altura}%` }}
                        />
                      );
                    })}
                  </div>
                </div>
              )}

              {sonda.acaoDestino && sonda.acaoLabel && (
                <div className="mt-3 pt-2.5 border-t border-slate-100 flex justify-end">
                  <button
                    type="button"
                    onClick={() => onAbrirCentral(sonda.acaoDestino!)}
                    className="text-xs font-medium text-slate-700 hover:text-slate-950 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>{sonda.acaoLabel}</span>
                    <LucideIcons.ChevronRight size={13} />
                  </button>
                </div>
              )}
            </Card5D>
          );
        })}
      </section>

      {/* FUNIL DE VISITAS E CLIQUES COMERCIAIS */}
      <Card5D interativo={false} className="p-4 sm:p-5 border-slate-200/80">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm sm:text-base font-semibold text-slate-900 flex items-center gap-2">
              <LucideIcons.TrendingUp size={16} className="text-emerald-600 shrink-0" />
              <span>Funil Público &amp; Intenção de Compra</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Acompanhe visitas na Landing, Login, cliques em Criar Conta / Contato e chegadas no Pagamento.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-1 rounded-full bg-slate-100 text-2xs font-mono text-slate-600 tabular-nums">
              Conv. Landing → Criar Conta: {resumoGeral.taxaCriarConta}%
            </span>
            <span className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-2xs font-medium text-amber-800 tabular-nums">
              {resumoGeral.pendentesCheckout} aguardando pagamento
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3">
          {cardsFunil.map(({ label, hoje, total, Icone, cor }) => (
            <div
              key={label}
              className="p-3 sm:p-3.5 rounded-2xl bg-slate-50/80 border border-slate-200/70 flex flex-col justify-between min-w-0"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-2xs sm:text-xs font-medium text-slate-600 truncate">
                  {label}
                </span>
                <span className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${cor}`}>
                  <Icone size={13} />
                </span>
              </div>
              <p className="mt-2 text-lg sm:text-2xl font-semibold text-slate-900 tabular-nums">
                {total}
              </p>
              <span className="text-2xs text-slate-400 tabular-nums mt-0.5">
                +{hoje} hoje
              </span>
            </div>
          ))}
        </div>
      </Card5D>

      {/* MONITOR ANTI-INVASÃO E AUDITORIA DE SEGURANÇA */}
      <Card5D interativo={false} className="p-4 sm:p-5 border-slate-200/80">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-sm sm:text-base font-semibold text-slate-900 flex items-center gap-2">
              <LucideIcons.Lock size={16} className="text-rose-600 shrink-0" />
              <span>Escudo Anti-Invasão &amp; Segurança</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Detecta força bruta no login, payloads SQLi/XSS suspeitos e tentativas de acesso indevido ao /master.
            </p>
          </div>

          {eventosSeguranca.some((e) => e.resolvido) && (
            <button
              type="button"
              onClick={() => void handleLimparResolvidos()}
              className="h-8 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium self-start sm:self-auto cursor-pointer"
            >
              Limpar resolvidos
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 mb-4">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="text-2xs text-slate-500 block">Força bruta bloqueada</span>
            <strong className="text-base sm:text-lg font-semibold text-slate-900 tabular-nums">
              {resumoAmeacas.forcaBruta}
            </strong>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="text-2xs text-slate-500 block">Payloads SQLi / XSS</span>
            <strong className="text-base sm:text-lg font-semibold text-rose-700 tabular-nums">
              {resumoAmeacas.payloads}
            </strong>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="text-2xs text-slate-500 block">Acesso negado /master</span>
            <strong className="text-base sm:text-lg font-semibold text-amber-700 tabular-nums">
              {resumoAmeacas.acessoMaster}
            </strong>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
            <span className="text-2xs text-slate-500 block">Falhas de login</span>
            <strong className="text-base sm:text-lg font-semibold text-slate-900 tabular-nums">
              {resumoAmeacas.falhasLogin}
            </strong>
          </div>
        </div>

        {eventosSeguranca.length === 0 ? (
          <div className="py-8 text-center rounded-2xl bg-emerald-50/40 border border-emerald-200/70">
            <LucideIcons.ShieldCheck size={22} className="text-emerald-600 mx-auto mb-1.5" />
            <p className="text-xs font-semibold text-emerald-900">
              Nenhuma tentativa de invasão ou anomalia registrada
            </p>
            <p className="text-2xs text-emerald-700/80 mt-0.5">
              Todas as rotas administrativas e formulários públicos estão sendo monitorados em tempo real.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 max-h-72 overflow-y-auto pr-1">
            {eventosSeguranca.slice(0, 20).map((ev) => {
              const sev = obterEstiloSeveridade(ev.severidade);
              return (
                <li
                  key={ev.id}
                  className={`py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    ev.resolvido ? 'opacity-55' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`px-2 py-0.5 rounded-full border text-2xs font-semibold ${sev.classe}`}>
                        {sev.label}
                      </span>
                      <code className="text-2xs font-mono text-slate-500">{ev.origemRota}</code>
                      {ev.identificadorMascarado && (
                        <span className="text-2xs font-mono text-slate-400">
                          · {ev.identificadorMascarado}
                        </span>
                      )}
                      <span className="text-2xs text-slate-400 tabular-nums">
                        · {formatarHoraCurta(ev.criadoEm)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700">{ev.detalhe}</p>
                  </div>

                  {!ev.resolvido ? (
                    <button
                      type="button"
                      onClick={() => void handleResolverAlerta(ev.id)}
                      className="h-7 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-2xs font-medium shrink-0 self-start sm:self-auto cursor-pointer"
                    >
                      Marcar resolvido
                    </button>
                  ) : (
                    <span className="text-2xs font-medium text-emerald-600 shrink-0">Resolvido</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card5D>
    </div>
  );
}
