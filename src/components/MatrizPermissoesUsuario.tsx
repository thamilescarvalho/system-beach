// src/components/MatrizPermissoesUsuario.tsx
import * as LucideIcons from '../utils/lucideIcons';
import type { ModuloPermissao, PermissoesUsuario } from '../types';
import {
  CATALOGO_PERMISSOES,
  PRESETS_PERMISSOES,
  contarPermissoesAtivas,
  type DefinicaoModuloPermissao,
  type PresetPermissao
} from '../utils/permissoes';

interface MatrizPermissoesUsuarioProps {
  permissoes: PermissoesUsuario;
  onAlterarModulo: (modulo: ModuloPermissao, permitido: boolean) => void;
  onAplicarPreset: (preset: PresetPermissao) => void;
  somenteLeitura?: boolean;
  protegerPropriaEquipe?: boolean;
  ocultarCabecalho?: boolean;
  modulosNaoContratados?: ReadonlySet<ModuloPermissao>;
}

const MAPA_ICONES_MODULO: Record<DefinicaoModuloPermissao['icone'], LucideIcons.LucideIcon> = {
  Umbrella: LucideIcons.Umbrella,
  UtensilsCrossed: LucideIcons.UtensilsCrossed,
  Wallet: LucideIcons.Wallet,
  Package: LucideIcons.Package,
  BarChart3: LucideIcons.BarChart3,
  QrCode: LucideIcons.QrCode,
  Users: LucideIcons.Users,
  Settings: LucideIcons.Settings
};

function moduloBateComPreset(
  permissoes: PermissoesUsuario,
  preset: PresetPermissao,
  modulosNaoContratados?: ReadonlySet<ModuloPermissao>
): boolean {
  return CATALOGO_PERMISSOES.every(
    (mod) => modulosNaoContratados?.has(mod.id) || permissoes[mod.id] === preset.permissoes[mod.id]
  );
}

const GRUPOS_PERMISSOES: readonly DefinicaoModuloPermissao['grupo'][] = [
  'Operação',
  'Gestão & Administração'
];

export function MatrizPermissoesUsuario({
  permissoes,
  onAlterarModulo,
  onAplicarPreset,
  somenteLeitura = false,
  protegerPropriaEquipe = false,
  ocultarCabecalho = false,
  modulosNaoContratados
}: MatrizPermissoesUsuarioProps) {
  const totalModulos = CATALOGO_PERMISSOES.filter((m) => !modulosNaoContratados?.has(m.id)).length;
  const ativas = contarPermissoesAtivas(permissoes, modulosNaoContratados);

  return (
    <div className="space-y-4 font-sans">
      {!ocultarCabecalho && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div>
            <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider block">
              Permissões
            </span>
            <span className="text-xs text-slate-400">
              Defina exatamente o que este usuário pode acessar e fazer
            </span>
          </div>

          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200 tabular-nums shrink-0">
            {ativas} de {totalModulos} ativas
          </span>
        </div>
      )}

      {/* Perfis Rápidos (Presets SaaS) */}
      {!somenteLeitura && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 sm:flex-wrap">
          {PRESETS_PERMISSOES.map((preset) => {
            const ativo = moduloBateComPreset(permissoes, preset, modulosNaoContratados);
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onAplicarPreset(preset)}
                className={`h-8 px-3 rounded-full text-xs font-medium border transition-colors active:scale-95 cursor-pointer shrink-0 ${
                  ativo
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-white hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                {preset.nome}
              </button>
            );
          })}
        </div>
      )}

      {/* Módulos agrupados por categoria */}
      <div className="space-y-4">
        {GRUPOS_PERMISSOES.map((grupo) => {
          const modulosGrupo = CATALOGO_PERMISSOES.filter((m) => m.grupo === grupo);
          const disponiveisGrupo = modulosGrupo.filter((m) => !modulosNaoContratados?.has(m.id));
          const ativasGrupo = disponiveisGrupo.filter((m) => permissoes[m.id]).length;

          return (
            <div key={grupo} className="space-y-2">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {grupo}
                </h4>
                {disponiveisGrupo.length > 0 && (
                  <span className="text-xs font-medium text-slate-500 tabular-nums">
                    {ativasGrupo} de {disponiveisGrupo.length} ativas
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {modulosGrupo.map((mod) => {
                  const Icone = MAPA_ICONES_MODULO[mod.icone];
                  const naoContratado = Boolean(modulosNaoContratados?.has(mod.id));
                  const habilitado = Boolean(permissoes[mod.id]) && !naoContratado;
                  const bloqueadoPeloProprioAdmin = protegerPropriaEquipe && mod.id === 'equipe';
                  const desabilitado = somenteLeitura || bloqueadoPeloProprioAdmin || naoContratado;

                  return (
                    <button
                      key={mod.id}
                      type="button"
                      role="switch"
                      aria-checked={habilitado}
                      disabled={desabilitado}
                      onClick={() => onAlterarModulo(mod.id, !habilitado)}
                      className={`w-full p-3 rounded-2xl border text-left transition-colors flex items-center justify-between gap-3 ${
                        desabilitado ? 'cursor-not-allowed opacity-75' : 'cursor-pointer active:scale-95'
                      } ${
                        habilitado
                          ? 'bg-emerald-50/60 border-emerald-200 hover:border-emerald-300'
                          : 'bg-white hover:bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div
                          className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                            habilitado
                              ? 'bg-emerald-700 border-emerald-700 text-white shadow-xs'
                              : 'bg-slate-50 border-slate-200 text-slate-400'
                          }`}
                        >
                          <Icone size={15} strokeWidth={1.9} />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-xs font-semibold text-slate-800 leading-snug">
                              {mod.titulo}
                            </p>
                            {naoContratado ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-medium leading-none">
                                Plano adicional
                              </span>
                            ) : habilitado ? (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold leading-none">
                                Ativa
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-xs font-medium leading-none">
                                Disponível
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 leading-snug mt-1">
                            {naoContratado
                              ? 'Módulo adicional não incluído no plano'
                              : bloqueadoPeloProprioAdmin
                                ? 'Mantido ativo para sua própria conta'
                                : mod.descricao}
                          </p>
                        </div>
                      </div>

                      <span
                        aria-hidden="true"
                        className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                          habilitado ? 'bg-emerald-600' : 'bg-slate-300'
                        }`}
                      >
                        <span
                          className={`block bg-white w-4 h-4 rounded-full shadow-xs transform transition-transform ${
                            habilitado ? 'translate-x-4' : 'translate-x-0'
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
