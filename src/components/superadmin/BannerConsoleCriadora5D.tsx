// src/components/superadmin/BannerConsoleCriadora5D.tsx
// Cabeçalho compacto e elegante estilo console com ilustração orbital 5D e botão único de sincronização.
import * as LucideIcons from '../../utils/lucideIcons';
import type { AbaMaster } from './MenuLateralSuperAdmin';

interface BannerConsoleCriadora5DProps {
  abaAtiva: AbaMaster;
  nomeSistema: string;
  totalEmpresas: number;
  mrrEstimado: number;
  mpConfigurado: boolean;
  sincronizando: boolean;
  onSincronizar: () => void;
}

const META_ABAS: Record<
  AbaMaster,
  { arquivo: string; titulo: string; descricao: string }
> = {
  estabelecimentos: {
    arquivo: 'tenants.tsx',
    titulo: 'Estabelecimentos',
    descricao: 'Operação multi-tenant, acessos e licenças',
  },
  visao_geral: {
    arquivo: 'analytics.ts',
    titulo: 'Visão Geral Executiva',
    descricao: 'Indicadores estratégicos, saúde da base e radar',
  },
  monitoramento: {
    arquivo: 'system-health.ts',
    titulo: 'Monitoramento & Segurança',
    descricao: 'Status ao vivo de serviços, funil de acesso e proteção anti-invasão',
  },
  central: {
    arquivo: 'control-hub.ts',
    titulo: 'Central de Controle SaaS',
    descricao: 'Planos, campanhas, Mercado Pago, textos e estúdio da fundadora',
  },
  comunicados: {
    arquivo: 'broadcasts.ts',
    titulo: 'Comunicados aos Clientes',
    descricao: 'Envie avisos leves, campanhas e alertas segmentados',
  },
  financeiro: {
    arquivo: 'billing-mrr.ts',
    titulo: 'Financeiro SaaS',
    descricao: 'Receita recorrente, ciclos de contrato e inadimplência',
  },
  meu_perfil: {
    arquivo: 'profile-security.ts',
    titulo: 'Meu Perfil Master',
    descricao: 'Foto, dados cadastrais, e-mail e senha da conta Super Admin',
  },
};

export function BannerConsoleCriadora5D({
  abaAtiva,
  nomeSistema,
  totalEmpresas,
  mrrEstimado,
  mpConfigurado,
  sincronizando,
  onSincronizar,
}: BannerConsoleCriadora5DProps) {
  const meta = META_ABAS[abaAtiva];
  const mrrTexto = mrrEstimado.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  return (
    <section
      aria-label="Cabeçalho da seção ativa"
      className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-slate-950 text-slate-100 border border-slate-800/90 p-3.5 sm:p-5 shadow-sm"
    >
      {/* Brilho radial + ilustração orbital geodésica 5D (GPU-only) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 -right-12 w-56 h-56 rounded-full bg-radial from-emerald-500/20 to-transparent blur-2xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-4 -top-4 w-36 h-36 sm:w-44 sm:h-44 text-emerald-400/15 animate-sync-anel-5d"
      >
        <svg viewBox="0 0 200 200" className="w-full h-full" fill="none">
          <circle cx="100" cy="100" r="82" stroke="currentColor" strokeWidth="1" strokeDasharray="5 5" />
          <ellipse cx="100" cy="100" rx="76" ry="28" transform="rotate(-24 100 100)" stroke="currentColor" strokeWidth="1.2" />
          <ellipse cx="100" cy="100" rx="76" ry="28" transform="rotate(32 100 100)" stroke="currentColor" strokeWidth="1" strokeDasharray="4 4" />
          <polygon points="100,42 150,72 150,128 100,158 50,128 50,72" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      </div>

      {/* Barra estilo janela de código */}
      <div className="relative z-10 flex items-center justify-between gap-2 mb-3 pb-2.5 border-b border-slate-800/80">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
            <span className="w-2 h-2 rounded-full bg-rose-500/90" />
            <span className="w-2 h-2 rounded-full bg-amber-400/90" />
            <span className="w-2 h-2 rounded-full bg-emerald-500/90" />
          </div>
          <code className="font-mono text-2xs sm:text-xs text-slate-400 truncate">
            ~/master/<span className="text-emerald-400">{meta.arquivo}</span>
          </code>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-mono text-2xs border ${
              mpConfigurado
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
            }`}
          >
            {mpConfigurado ? 'PIX: READY' : 'PIX: PENDENTE'}
          </span>

          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-slate-900 border border-slate-800 font-mono text-2xs text-slate-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
            <span>ONLINE</span>
          </span>

          <button
            type="button"
            onClick={onSincronizar}
            disabled={sincronizando}
            title="Sincronizar dados com o banco"
            aria-label="Sincronizar dados"
            className="w-7 h-7 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 flex items-center justify-center active:scale-95 transition-all cursor-pointer disabled:opacity-50"
          >
            <LucideIcons.RefreshCw
              size={13}
              className={sincronizando ? 'animate-spin text-emerald-400' : ''}
            />
          </button>
        </div>
      </div>

      {/* Título contextual + Telemetria */}
      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-base sm:text-xl font-semibold tracking-tight text-white">
              {meta.titulo}
            </h1>
            <span className="px-2 py-0.5 rounded-md bg-slate-900 border border-slate-800 font-mono text-2xs text-slate-400 truncate">
              {nomeSistema}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">{meta.descricao}</p>
        </div>

        <div className="flex items-center gap-2 font-mono text-2xs sm:text-xs text-slate-300 flex-wrap">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-900/90 border border-slate-800 tabular-nums">
            <span className="text-slate-500">tenants:</span>
            <strong className="text-white">{totalEmpresas}</strong>
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-slate-900/90 border border-slate-800 tabular-nums">
            <span className="text-slate-500">mrr:</span>
            <strong className="text-emerald-400">R$ {mrrTexto}</strong>
          </span>
        </div>
      </div>
    </section>
  );
}
