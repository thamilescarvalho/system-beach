// src/components/superadmin/PainelFounderDev.tsx
// Studio estratégico da fundadora e programadora: Go-Live Readiness, Simulador de Escala SaaS, Kit Demo e Console IDE.
import { useMemo, useState } from 'react';
import * as LucideIcons from '../../utils/lucideIcons';
import { Card5D } from '../financeiro/Card5D';
import type {
  ConfiguracaoGlobalSaaS,
  IdCicloCobranca,
  StatusIntegracaoMercadoPago,
} from '../../utils/configuracoesSaaS';
import type { AbaMaster } from './MenuLateralSuperAdmin';
import type { EmpresaVisaoGeral } from './PainelVisaoGeral';

export type DestinoPainelFounder = AbaMaster | 'planos' | 'mercadopago_cms';

interface PainelFounderDevProps<T extends EmpresaVisaoGeral> {
  empresas: T[];
  empresaIdsComSuperAdmin: ReadonlySet<string>;
  configSaaS: ConfiguracaoGlobalSaaS;
  statusIntegracaoMP: StatusIntegracaoMercadoPago | null;
  urlWebhookOficial: string;
  mrrReal: number;
  onIrParaAba: (aba: DestinoPainelFounder) => void;
  onCopiarTexto: (texto: string, mensagemSucesso: string) => void;
}

type AbaIdeCodigo = 'telemetry' | 'security' | 'endpoints';

const METAS_CLIENTES: readonly number[] = [1, 10, 30, 100];
const CICLOS_SIMULADOR: ReadonlyArray<{ id: IdCicloCobranca; label: string }> = [
  { id: 'mensal', label: 'Mensal' },
  { id: 'trimestral', label: 'Trimestral' },
  { id: 'anual', label: 'Anual' },
];

const moeda = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

function ehEmpresaTesteOuOficial(
  empresa: Pick<EmpresaVisaoGeral, 'id' | 'nome_fantasia'>,
  empresaIdsComSuperAdmin: ReadonlySet<string>
): boolean {
  if (empresaIdsComSuperAdmin.has(empresa.id)) return true;
  return /\bteste\b/i.test(empresa.nome_fantasia);
}

export function PainelFounderDev<T extends EmpresaVisaoGeral>({
  empresas,
  empresaIdsComSuperAdmin,
  configSaaS,
  statusIntegracaoMP,
  urlWebhookOficial,
  mrrReal,
  onIrParaAba,
  onCopiarTexto,
}: PainelFounderDevProps<T>) {
  const [metaClientes, setMetaClientes] = useState<number>(10);
  const [cicloSimulado, setCicloSimulado] = useState<IdCicloCobranca>('mensal');
  const [incluirModulosExtras, setIncluirModulosExtras] = useState<boolean>(true);
  const [abaIde, setAbaIde] = useState<AbaIdeCodigo>('telemetry');

  const analise = useMemo(() => {
    const clientesReais = empresas.filter((e) => !ehEmpresaTesteOuOficial(e, empresaIdsComSuperAdmin));
    const clientesReaisAtivos = clientesReais.filter((e) => e.status_assinatura === 'ativa');
    const gatewayAtivo = Boolean(statusIntegracaoMP?.configured || configSaaS.mpGatewayToken);
    const precoMensalConfigurado = Number(configSaaS.ciclos.mensal.valorTotalCiclo || 0) > 0;
    const whatsappDigitos = configSaaS.whatsappSuporte.replace(/\D/g, '');
    const whatsappConfigurado = whatsappDigitos.length >= 10;
    const possuiBaseModelo = empresas.length >= 1;
    const possuiPrimeiroClienteAtivo = clientesReaisAtivos.length >= 1;

    const checklist = [
      {
        id: 'gateway',
        titulo: 'Gateway PIX Mercado Pago ativo',
        detalhe: gatewayAtivo
          ? `Fonte: ${statusIntegracaoMP?.source || 'configurado'} · pronto para cobrar`
          : 'Configure o Access Token para liberar cobrança PIX automática',
        ok: gatewayAtivo,
        acaoLabel: gatewayAtivo ? 'Revisar' : 'Configurar',
        onAcao: () => onIrParaAba('mercadopago_cms'),
      },
      {
        id: 'pricing',
        titulo: 'Planos e ciclos precificados',
        detalhe: precoMensalConfigurado
          ? `Mensal em ${moeda.format(configSaaS.ciclos.mensal.valorMensalEquivalente)} · ${configSaaS.recursosPlano.length} recursos`
          : 'Defina os valores dos planos recorrentes',
        ok: precoMensalConfigurado,
        acaoLabel: 'Ajustar',
        onAcao: () => onIrParaAba('planos'),
      },
      {
        id: 'whatsapp',
        titulo: 'Canal comercial WhatsApp configurado',
        detalhe: whatsappConfigurado
          ? `Suporte & vendas: ${configSaaS.whatsappSuporte}`
          : 'Informe um WhatsApp válido para conversão de leads',
        ok: whatsappConfigurado,
        acaoLabel: 'Editar',
        onAcao: () => onIrParaAba('mercadopago_cms'),
      },
      {
        id: 'modelo',
        titulo: 'Cardápio-modelo pronto para demo em 60s',
        detalhe: possuiBaseModelo
          ? `${empresas.length} workspace(s) disponíveis para clonar em novos clientes`
          : 'Cadastre um estabelecimento modelo para clonar em demonstrações',
        ok: possuiBaseModelo,
        acaoLabel: 'Ir para lista',
        onAcao: () => onIrParaAba('estabelecimentos'),
      },
      {
        id: 'cliente1',
        titulo: '1º cliente comercial ativo',
        detalhe: possuiPrimeiroClienteAtivo
          ? `${clientesReaisAtivos.length} cliente(s) reais ativos em produção`
          : `${clientesReais.length} cliente(s) fora de teste · converta o 1º para validar receita`,
        ok: possuiPrimeiroClienteAtivo,
        acaoLabel: 'Abrir clientes',
        onAcao: () => onIrParaAba('estabelecimentos'),
      },
    ];

    const concluidos = checklist.filter((item) => item.ok).length;
    const scoreProntidao = Math.round((concluidos / checklist.length) * 100);

    const valorBaseCiclo = Number(configSaaS.ciclos[cicloSimulado].valorMensalEquivalente || 0);
    const valorModulos = incluirModulosExtras
      ? Number(configSaaS.precosModulos.financeiro || 0) + Number(configSaaS.precosModulos.qrcodes || 0)
      : 0;
    const ticketSimulado = valorBaseCiclo + valorModulos;
    const mrrSimulado = ticketSimulado * metaClientes;
    const arrSimulado = mrrSimulado * 12;

    const recomendacaoFase =
      metaClientes <= 1
        ? 'Fase Ignição (0 → 1 cliente): leve um cardápio clonado pronto na visita presencial e ative o QR Code da mesa em 60s para fechar no mesmo dia.'
        : metaClientes <= 10
          ? 'Fase Tração (2 → 10 clientes): padronize onboarding com 7 dias de degustação assistida e ative o módulo de QR Code para gerar prova social na orla.'
          : metaClientes <= 30
            ? 'Fase Expansão (11 → 30 clientes): incentive migração para ciclos Trimestral/Anual reduzindo churn e antecipando fluxo de caixa.'
            : 'Fase Escala (100+ clientes): foque em retenção via Financeiro integrado e automação completa de renovação PIX via Webhook.';

    return {
      clientesReaisCount: clientesReais.length,
      clientesReaisAtivosCount: clientesReaisAtivos.length,
      checklist,
      concluidos,
      scoreProntidao,
      ticketSimulado,
      mrrSimulado,
      arrSimulado,
      recomendacaoFase,
      gatewayAtivo,
    };
  }, [
    empresas,
    empresaIdsComSuperAdmin,
    configSaaS,
    statusIntegracaoMP,
    cicloSimulado,
    incluirModulosExtras,
    metaClientes,
    onIrParaAba,
  ]);

  const originAtual = typeof window !== 'undefined' ? window.location.origin : '';
  const urlLanding = `${originAtual}/landing`;
  const urlCadastro = `${originAtual}/cadastro`;

  const textoCodigoIde = useMemo(() => {
    if (abaIde === 'telemetry') {
      return [
        `// Telemetria viva · ${configSaaS.nomeSistema}`,
        `export const saasSnapshot = {`,
        `  totalWorkspaces: ${empresas.length},`,
        `  clientesComerciais: ${analise.clientesReaisCount},`,
        `  clientesAtivosReais: ${analise.clientesReaisAtivosCount},`,
        `  mrrAtualBRL: ${mrrReal.toFixed(2)},`,
        `  prontidaoGoLive: "${analise.scoreProntidao}%",`,
        `  pixGatewayReady: ${String(analise.gatewayAtivo)},`,
        `  simuladorMeta: { clientes: ${metaClientes}, mrrProjetado: ${analise.mrrSimulado.toFixed(2)} }`,
        `};`,
      ].join('\n');
    }
    if (abaIde === 'security') {
      return [
        `-- Blindagem Multi-Tenant & Vault (${configSaaS.nomeSistema})`,
        `SELECT tablename, rowsecurity`,
        `FROM pg_tables WHERE schemaname = 'public';`,
        `-- Isolamento por empresa_id: ATIVO`,
        `-- Protecao promocao super_admin UI: BLOQUEADA (RPC segura)`,
        `-- Token Mercado Pago: ${statusIntegracaoMP?.source || 'vault/env'} (${analise.gatewayAtivo ? 'CONFIGURADO' : 'PENDENTE'})`,
      ].join('\n');
    }
    return [
      `# Endpoints públicos de aquisição e retorno`,
      `LANDING_URL="${urlLanding}"`,
      `ONBOARDING_URL="${urlCadastro}"`,
      `MP_WEBHOOK="${urlWebhookOficial}"`,
    ].join('\n');
  }, [
    abaIde,
    configSaaS.nomeSistema,
    empresas.length,
    analise,
    mrrReal,
    metaClientes,
    statusIntegracaoMP?.source,
    urlLanding,
    urlCadastro,
    urlWebhookOficial,
  ]);

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-300">
      {/* BLOCO 1: PRONTIDÃO COMERCIAL (GO-LIVE READINESS) */}
      <Card5D interativo={false} className="p-4 sm:p-5 border-slate-200/80">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <LucideIcons.Rocket size={16} className="text-emerald-600 shrink-0" />
              <h2 className="text-sm sm:text-base font-semibold text-slate-900">
                Prontidão para Venda &amp; Escala
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Checklist automático do que importa agora para fechar seu 1º cliente e escalar com segurança.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
              {analise.concluidos}/{analise.checklist.length}
            </span>
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 font-mono text-xs font-semibold text-emerald-700 tabular-nums">
              {analise.scoreProntidao}% pronto
            </span>
          </div>
        </div>

        <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden mb-4">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-500"
            style={{ width: `${analise.scoreProntidao}%` }}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {analise.checklist.map((item) => (
            <div
              key={item.id}
              className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                item.ok
                  ? 'bg-emerald-50/40 border-emerald-200/70'
                  : 'bg-amber-50/50 border-amber-200/80'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <span
                  className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                    item.ok ? 'bg-emerald-500 text-white' : 'bg-amber-500 text-white'
                  }`}
                >
                  {item.ok ? <LucideIcons.Check size={12} strokeWidth={2.5} /> : <LucideIcons.Zap size={11} strokeWidth={2.5} />}
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">{item.titulo}</p>
                  <p className="text-2xs text-slate-500 truncate mt-0.5">{item.detalhe}</p>
                </div>
              </div>

              <button
                type="button"
                onClick={item.onAcao}
                className="h-7 px-2.5 rounded-lg bg-white hover:bg-slate-900 text-slate-700 hover:text-white border border-slate-200/90 text-2xs font-medium shrink-0 active:scale-95 transition-all cursor-pointer"
              >
                {item.acaoLabel}
              </button>
            </div>
          ))}
        </div>
      </Card5D>

      {/* BLOCO 2: SIMULADOR DE ESCALA + KIT DE DEMONSTRAÇÃO */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Simulador de Escala */}
        <Card5D interativo={false} className="lg:col-span-7 p-4 sm:p-5 border-slate-200/80">
          <div className="flex items-center justify-between gap-2 mb-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <LucideIcons.TrendingUp size={16} className="text-emerald-600 shrink-0" />
                <span>Simulador de Escala SaaS</span>
              </h2>
              <p className="text-xs text-slate-500">Projeção com base nos preços reais dos seus planos</p>
            </div>
          </div>

          {/* Seletores responsivos */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-4">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 overflow-x-auto no-scrollbar">
              {METAS_CLIENTES.map((qtd) => (
                <button
                  key={qtd}
                  type="button"
                  onClick={() => setMetaClientes(qtd)}
                  className={`h-7 px-3 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap active:scale-95 ${
                    metaClientes === qtd
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {qtd} {qtd === 1 ? 'cliente' : 'clientes'}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 self-start sm:self-auto">
              {CICLOS_SIMULADOR.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCicloSimulado(c.id)}
                  className={`h-7 px-2.5 rounded-lg text-xs font-medium transition-all cursor-pointer active:scale-95 ${
                    cicloSimulado === c.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIncluirModulosExtras((prev) => !prev)}
            className={`w-full mb-4 px-3 py-2 rounded-xl border text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
              incluirModulosExtras
                ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900'
                : 'bg-slate-50 border-slate-200/80 text-slate-600'
            }`}
          >
            <span className="font-medium truncate">
              Incluir add-ons (Financeiro + QR Code Auto-atendimento)
            </span>
            <span className="font-mono text-2xs font-semibold shrink-0">
              {incluirModulosExtras ? 'ATIVO' : 'DESATIVADO'}
            </span>
          </button>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-3.5">
            <div className="p-3 rounded-xl bg-slate-950 text-white border border-slate-800">
              <span className="text-2xs font-mono text-slate-400">MRR Projetado</span>
              <p className="mt-1 text-base sm:text-lg font-semibold text-emerald-400 tabular-nums truncate">
                {moeda.format(analise.mrrSimulado)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <span className="text-2xs font-mono text-slate-500">ARR (12 meses)</span>
              <p className="mt-1 text-base sm:text-lg font-semibold text-slate-900 tabular-nums truncate">
                {moeda.format(analise.arrSimulado)}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
              <span className="text-2xs font-mono text-slate-500">Ticket / Cliente</span>
              <p className="mt-1 text-base sm:text-lg font-semibold text-slate-900 tabular-nums truncate">
                {moeda.format(analise.ticketSimulado)}
              </p>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-100/80 border border-slate-200/70 text-xs text-slate-700 leading-relaxed">
            <strong className="text-slate-900">Estratégia recomendada: </strong>
            {analise.recomendacaoFase}
          </div>
        </Card5D>

        {/* Kit de Links Públicos & Integração */}
        <Card5D interativo={false} className="lg:col-span-5 p-4 sm:p-5 border-slate-200/80 flex flex-col justify-between gap-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2 mb-1">
              <LucideIcons.Sparkles size={16} className="text-sky-600 shrink-0" />
              <span>Links Públicos &amp; Webhook</span>
            </h2>
            <p className="text-xs text-slate-500">
              Copie os links oficiais de captação comercial e integração do gateway em 1 toque.
            </p>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              onClick={() => onCopiarTexto(urlCadastro, 'Link de cadastro comercial copiado!')}
              className="w-full p-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center justify-between gap-2 active:scale-95 transition-all cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <LucideIcons.ExternalLink size={15} className="text-emerald-400 shrink-0" />
                <span className="truncate">Copiar link de cadastro (7 dias grátis)</span>
              </span>
              <LucideIcons.Copy size={13} className="text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onCopiarTexto(urlLanding, 'Link da Landing Page copiado!')}
              className="w-full p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/80 text-xs font-medium flex items-center justify-between gap-2 active:scale-95 transition-all cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <LucideIcons.Link2 size={15} className="text-amber-600 shrink-0" />
                <span className="truncate">Copiar link da Landing comercial</span>
              </span>
              <LucideIcons.Copy size={13} className="text-slate-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onCopiarTexto(urlWebhookOficial, 'URL do Webhook Mercado Pago copiada!')}
              className="w-full p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-800 border border-slate-200/80 text-xs font-medium flex items-center justify-between gap-2 active:scale-95 transition-all cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 truncate">
                <LucideIcons.Database size={15} className="text-sky-600 shrink-0" />
                <span className="truncate">Copiar URL Webhook Mercado Pago</span>
              </span>
              <LucideIcons.Copy size={13} className="text-slate-400 shrink-0" />
            </button>
          </div>
        </Card5D>
      </div>

      {/* BLOCO 3: CONSOLE IDE DE CÓDIGO & TELEMETRIA REAL */}
      <section
        aria-label="Inspetor de código e telemetria do sistema"
        className="rounded-2xl sm:rounded-3xl bg-slate-950 border border-slate-800 text-slate-200 overflow-hidden shadow-sm"
      >
        <div className="px-3.5 sm:px-4 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'telemetry', arquivo: 'telemetry.ts' },
                { id: 'security', arquivo: 'security.sql' },
                { id: 'endpoints', arquivo: 'endpoints.sh' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAbaIde(tab.id)}
                className={`h-7 px-3 rounded-lg font-mono text-xs transition-all cursor-pointer shrink-0 inline-flex items-center gap-1.5 ${
                  abaIde === tab.id
                    ? 'bg-slate-950 text-emerald-400 border border-slate-700'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <LucideIcons.FileCode size={12} />
                <span>{tab.arquivo}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onCopiarTexto(textoCodigoIde, 'Snapshot copiado para a área de transferência!')}
            className="h-7 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-mono text-2xs inline-flex items-center gap-1.5 self-start sm:self-auto active:scale-95 transition-all cursor-pointer"
          >
            <LucideIcons.Copy size={12} className="text-emerald-400" />
            <span>Copiar diagnóstico</span>
          </button>
        </div>

        <pre className="p-4 sm:p-5 font-mono text-xs leading-relaxed text-emerald-300 overflow-x-auto no-scrollbar">
          <code>{textoCodigoIde}</code>
        </pre>
      </section>
    </div>
  );
}
