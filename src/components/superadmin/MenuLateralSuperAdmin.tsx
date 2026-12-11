// src/components/superadmin/MenuLateralSuperAdmin.tsx
// Menu lateral único 5D com expansão contínua esquerda -> direita, zero poluição e microinteração espacial.
import { useState, type ElementType } from 'react';
import * as LucideIcons from '../../utils/lucideIcons';
import { AvatarUsuario } from '../AvatarUsuario';

export type AbaMaster =
  | 'estabelecimentos'
  | 'visao_geral'
  | 'monitoramento'
  | 'central'
  | 'comunicados'
  | 'financeiro'
  | 'meu_perfil';

interface ItemNavegacaoMaster {
  id: AbaMaster;
  label: string;
  icone: ElementType;
}

const ITENS_NAVEGACAO_MASTER: ReadonlyArray<ItemNavegacaoMaster> = [
  { id: 'estabelecimentos', label: 'Estabelecimentos', icone: LucideIcons.Building2 },
  { id: 'visao_geral', label: 'Visão Geral', icone: LucideIcons.BarChart3 },
  { id: 'monitoramento', label: 'Monitoramento', icone: LucideIcons.Activity },
  { id: 'central', label: 'Central', icone: LucideIcons.Layers },
  { id: 'comunicados', label: 'Comunicados', icone: LucideIcons.BellRing },
  { id: 'financeiro', label: 'Financeiro', icone: LucideIcons.Wallet },
  { id: 'meu_perfil', label: 'Meu Perfil', icone: LucideIcons.UserCog },
];

interface MenuLateralSuperAdminProps {
  abaAtiva: AbaMaster;
  menuExpandido: boolean;
  mrrEstimado: number;
  nomeUsuario?: string;
  avatarUsuario?: string;
  emailLogado?: string;
  onSelecionarAba: (aba: AbaMaster) => void;
  onToggleExpandido: () => void;
  onFecharExpandido: () => void;
  onSair: () => void;
}

function formatarMoedaBR(valor: number): string {
  return valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function MenuLateralSuperAdmin({
  abaAtiva,
  menuExpandido,
  mrrEstimado,
  nomeUsuario,
  avatarUsuario,
  emailLogado,
  onSelecionarAba,
  onToggleExpandido,
  onFecharExpandido,
  onSair,
}: MenuLateralSuperAdminProps) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const nomeExibido = nomeUsuario?.trim() || 'Super Admin';
  const avatarExibido = avatarUsuario?.trim() || '👑';

  return (
    <>
      {/* Backdrop suave ao expandir o menu */}
      <div
        onClick={onFecharExpandido}
        aria-hidden="true"
        className={`fixed inset-0 z-40 bg-slate-950/45 backdrop-blur-xs transition-opacity duration-300 ease-fluid ${
          menuExpandido ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* MENU LATERAL ÚNICO COM EXPANSÃO SUAVE DA ESQUERDA PARA A DIREITA */}
      <aside
        aria-label="Navegação principal do Super Admin"
        className={`dock-motion fixed left-0 top-0 bottom-0 z-50 bg-slate-950/95 backdrop-blur-xl border-r border-slate-800/90 text-slate-300 flex flex-col justify-between pt-safe pb-safe select-none shadow-2xl transition-all duration-300 ease-fluid ${
          menuExpandido ? 'w-68 sm:w-76 overflow-hidden' : 'w-13 sm:w-16 lg:w-18 overflow-visible'
        }`}
      >
        {/* Fundo vetorial 5D sutil alinhado à linguagem visual do sistema */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 bottom-14 w-36 h-36 text-emerald-400/10 animate-sync-anel-5d"
        >
          <svg viewBox="0 0 180 180" className="w-full h-full" fill="none">
            <circle cx="90" cy="90" r="72" stroke="currentColor" strokeWidth="1" strokeDasharray="5 5" />
            <ellipse cx="90" cy="90" rx="68" ry="24" transform="rotate(-24 90 90)" stroke="currentColor" strokeWidth="1.2" />
            <ellipse cx="90" cy="90" rx="68" ry="24" transform="rotate(32 90 90)" stroke="currentColor" strokeWidth="1" strokeDasharray="4 4" />
          </svg>
        </div>

        {/* Topo: Avatar real sincronizado (quando aberto) + Seta ">" perfeitamente alinhada */}
        <div
          className={`relative z-10 h-16 border-b border-slate-800/80 flex items-center shrink-0 transition-all duration-300 ${
            menuExpandido ? 'justify-between px-3.5 gap-2.5' : 'justify-center px-1.5'
          }`}
        >
          {menuExpandido && (
            <button
              type="button"
              onClick={() => onSelecionarAba('meu_perfil')}
              title="Editar meu perfil"
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-2xl p-1 -ml-1 hover:bg-slate-900/90 transition-colors cursor-pointer"
            >
              <AvatarUsuario
                avatar={avatarExibido}
                nome={nomeExibido}
                className="w-9 h-9 rounded-full bg-slate-900 text-white border border-slate-700/80 shadow-xs shrink-0"
                emojiClassName="text-lg"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-white truncate leading-tight">
                  {nomeExibido}
                </p>
                <p className="text-2xs text-slate-400 truncate leading-tight mt-0.5">
                  {emailLogado || 'Super Admin'}
                </p>
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleExpandido}
            aria-label={menuExpandido ? 'Recolher menu lateral' : 'Expandir menu lateral'}
            aria-expanded={menuExpandido}
            title={menuExpandido ? 'Recolher menu' : 'Expandir menu'}
            className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-slate-900/90 hover:bg-emerald-500/15 text-emerald-400 hover:text-emerald-300 border border-slate-800 hover:border-emerald-500/40 shadow-xs hover:scale-110 hover:translate-x-0.5 active:scale-95 transition-all duration-300 ease-fluid flex items-center justify-center cursor-pointer shrink-0"
          >
            <LucideIcons.ChevronRight
              size={18}
              strokeWidth={2.2}
              className={`transition-transform duration-300 ease-fluid ${
                menuExpandido ? 'rotate-180' : 'rotate-0'
              }`}
            />
          </button>
        </div>

        {/* Centro: Botões limpos com movimento espacial 5D no hover */}
        <nav
          aria-label="Módulos do Command Center"
          onMouseLeave={() => setHoverIndex(null)}
          className={`relative z-10 flex-1 flex flex-col justify-center gap-1.5 sm:gap-2 py-3 ${
            menuExpandido ? 'px-3 overflow-y-auto no-scrollbar' : 'items-center px-1.5'
          }`}
        >
          {ITENS_NAVEGACAO_MASTER.map((item, index) => {
            const Icone = item.icone;
            const ativo = abaAtiva === item.id;
            const emHover = hoverIndex === index;
            const vizinhoHover =
              hoverIndex !== null && Math.abs(hoverIndex - index) === 1 && !emHover;

            const escalaHover = emHover
              ? menuExpandido
                ? 'scale-105 translate-x-1.5 -translate-y-0.5 z-30 shadow-md'
                : 'scale-115 translate-x-1.5 -translate-y-0.5 z-30 shadow-md'
              : vizinhoHover
                ? 'scale-105 translate-x-0.5 z-20'
                : ativo
                  ? 'scale-105 z-20'
                  : 'scale-100 z-10';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelecionarAba(item.id)}
                onMouseEnter={() => setHoverIndex(index)}
                onFocus={() => setHoverIndex(index)}
                onBlur={() => setHoverIndex(null)}
                aria-label={item.label}
                aria-current={ativo ? 'page' : undefined}
                className={`group relative rounded-2xl flex items-center transition-all duration-300 ease-fluid cursor-pointer active:scale-95 shrink-0 ${escalaHover} ${
                  menuExpandido
                    ? 'w-full px-3 py-2.5 justify-between gap-2.5'
                    : 'w-9 h-9 sm:w-10 sm:h-10 justify-center'
                } ${
                  ativo
                    ? 'bg-emerald-500/18 text-emerald-300 border border-emerald-500/35 shadow-sm'
                    : emHover
                      ? 'bg-slate-800/90 text-white border border-slate-700/80'
                      : 'text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Icone
                    size={18}
                    strokeWidth={ativo || emHover ? 2.2 : 1.85}
                    className={`shrink-0 transition-transform duration-300 ease-fluid ${
                      emHover ? 'scale-110 text-emerald-400' : ativo ? 'text-emerald-400' : ''
                    }`}
                  />
                  {menuExpandido && (
                    <span className="text-sm font-medium truncate leading-none">
                      {item.label}
                    </span>
                  )}
                </div>

                {menuExpandido && item.id === 'financeiro' && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/25 text-2xs font-mono font-semibold text-emerald-300 tabular-nums shrink-0">
                    R$ {formatarMoedaBR(mrrEstimado)}
                  </span>
                )}

                {!menuExpandido && (
                  <span
                    role="tooltip"
                    className={`hidden md:flex pointer-events-none absolute left-full ml-3 px-2.5 py-1 rounded-xl bg-slate-900 text-slate-100 border border-slate-700/90 text-2xs font-medium whitespace-nowrap shadow-lg z-50 transition-all duration-200 ease-fluid ${
                      emHover ? 'opacity-100 translate-x-0 scale-100' : 'opacity-0 -translate-x-1.5 scale-95'
                    }`}
                  >
                    {item.label}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Base: Sair limpo */}
        <div
          className={`relative z-10 border-t border-slate-800/80 py-3 shrink-0 flex ${
            menuExpandido ? 'px-3' : 'justify-center px-1.5'
          }`}
        >
          <button
            type="button"
            onClick={onSair}
            aria-label="Encerrar Sessão"
            title="Encerrar Sessão"
            className={`group rounded-2xl text-slate-400 hover:text-rose-300 hover:bg-rose-950/60 border border-transparent hover:border-rose-500/30 hover:scale-105 hover:translate-x-0.5 active:scale-95 transition-all duration-300 ease-fluid flex items-center cursor-pointer ${
              menuExpandido ? 'w-full px-3 py-2.5 gap-3 justify-start' : 'w-9 h-9 sm:w-10 sm:h-10 justify-center'
            }`}
          >
            <LucideIcons.LogOut size={16} strokeWidth={2} className="shrink-0" />
            {menuExpandido && <span className="text-xs font-medium">Encerrar Sessão</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
