// src/components/PainelModulosEmpresa.tsx
import { useState, useEffect, useCallback } from 'react';
import * as LucideIcons from '../utils/lucideIcons';
import { supabase } from '../lib/supabase';
import type { IdCicloCobranca } from '../utils/configuracoesSaaS';
import { CATALOGO_PERMISSOES } from '../utils/permissoes';

interface ModuloCatalogoRow {
  id: string;
  nome: string;
  descricao: string;
  valor_mensal_sugerido: number;
  cobrado_a_parte: boolean;
  ordem: number;
}

interface EmpresaModuloRow {
  modulo_id: string;
  ativo: boolean;
  valor_mensal: number;
  observacao: string | null;
}

interface RascunhoModulo {
  valor: number;
  observacao: string;
}

interface PainelModulosEmpresaProps {
  empresaId: string;
  cicloCobranca: IdCicloCobranca;
  valorPlanoMensal: number;
  onAtualizado: (resumo: { modulosAtivos: string[]; valorModulosMensal: number }) => void;
  onNotificar: (mensagem: string, tipo: 'sucesso' | 'erro') => void;
}

const CICLOS_RESUMO: Record<IdCicloCobranca, { nome: string; meses: number }> = {
  mensal: { nome: 'Mensal', meses: 1 },
  trimestral: { nome: 'Trimestral', meses: 3 },
  semestral: { nome: 'Semestral', meses: 6 },
  anual: { nome: 'Anual', meses: 12 }
};

const ICONES_MODULO: Record<string, LucideIcons.LucideIcon> = {
  Umbrella: LucideIcons.Umbrella,
  UtensilsCrossed: LucideIcons.UtensilsCrossed,
  Wallet: LucideIcons.Wallet,
  Package: LucideIcons.Package,
  BarChart3: LucideIcons.BarChart3,
  Users: LucideIcons.Users,
  Settings: LucideIcons.Settings
};

function formatarMoedaBR(valor: number): string {
  return valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function converterDigitacaoEmMoeda(texto: string): number {
  const apenasNumeros = texto.replace(/\D/g, '');
  if (!apenasNumeros) return 0;
  return parseInt(apenasNumeros, 10) / 100;
}

function obterIconeModulo(moduloId: string): LucideIcons.LucideIcon {
  const def = CATALOGO_PERMISSOES.find((m) => m.id === moduloId);
  return (def && ICONES_MODULO[def.icone]) || LucideIcons.Layers;
}

function ehErroTabelaAusente(erro: { code?: string; message?: string } | null): boolean {
  if (!erro) return false;
  const msg = (erro.message || '').toLowerCase();
  return (
    erro.code === '42P01' ||
    erro.code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

/**
 * Gestão de módulos adicionais (add-ons) contratados para um estabelecimento no Super Admin.
 * Ativa/desativa em tempo real e sincroniza o valor mensal editável (ou cortesia) nas faturas.
 */
export function PainelModulosEmpresa({
  empresaId,
  cicloCobranca,
  valorPlanoMensal,
  onAtualizado,
  onNotificar
}: PainelModulosEmpresaProps) {
  const [catalogo, setCatalogo] = useState<ModuloCatalogoRow[]>([]);
  const [contratados, setContratados] = useState<Record<string, EmpresaModuloRow>>({});
  const [rascunhos, setRascunhos] = useState<Record<string, RascunhoModulo>>({});
  const [carregando, setCarregando] = useState<boolean>(true);
  const [tabelaAusente, setTabelaAusente] = useState<boolean>(false);
  const [salvandoId, setSalvandoId] = useState<string | null>(null);

  const carregarModulos = useCallback(async (isCancelado?: () => boolean) => {
    setCarregando(true);
    setTabelaAusente(false);
    try {
      const [resCat, resEmp] = await Promise.all([
        supabase
          .from('modulos_catalogo')
          .select('id, nome, descricao, valor_mensal_sugerido, cobrado_a_parte, ordem')
          .eq('cobrado_a_parte', true)
          .order('ordem', { ascending: true }),
        supabase
          .from('empresa_modulos')
          .select('modulo_id, ativo, valor_mensal, observacao')
          .eq('empresa_id', empresaId)
      ]);

      if (isCancelado?.()) return;

      if (ehErroTabelaAusente(resCat.error) || ehErroTabelaAusente(resEmp.error)) {
        setTabelaAusente(true);
        return;
      }

      if (resCat.error) throw resCat.error;
      if (resEmp.error) throw resEmp.error;

      const listaCat = (resCat.data as ModuloCatalogoRow[] | null) || [];
      const listaEmp = (resEmp.data as EmpresaModuloRow[] | null) || [];

      const mapaContratados: Record<string, EmpresaModuloRow> = {};
      for (const item of listaEmp) {
        mapaContratados[item.modulo_id] = {
          modulo_id: item.modulo_id,
          ativo: Boolean(item.ativo),
          valor_mensal: Number(item.valor_mensal ?? 0),
          observacao: item.observacao ?? null
        };
      }

      const mapaRascunhos: Record<string, RascunhoModulo> = {};
      for (const mod of listaCat) {
        const salvo = mapaContratados[mod.id];
        mapaRascunhos[mod.id] = {
          valor: salvo ? Number(salvo.valor_mensal ?? 0) : Number(mod.valor_mensal_sugerido ?? 0),
          observacao: salvo?.observacao || ''
        };
      }

      setCatalogo(listaCat);
      setContratados(mapaContratados);
      setRascunhos(mapaRascunhos);
    } catch (err) {
      if (isCancelado?.()) return;
      const msg = err instanceof Error ? err.message : 'Erro ao carregar módulos disponíveis.';
      onNotificar(msg, 'erro');
    } finally {
      if (!isCancelado?.()) {
        setCarregando(false);
      }
    }
  }, [empresaId, onNotificar]);

  useEffect(() => {
    let cancelado = false;
    const timer = setTimeout(() => {
      if (!cancelado) {
        void carregarModulos(() => cancelado);
      }
    }, 0);
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
  }, [carregarModulos]);

  const calcularResumo = (mapa: Record<string, EmpresaModuloRow>) => {
    const ativos = Object.values(mapa).filter((item) => item.ativo);
    const modulosAtivos = ativos.map((item) => item.modulo_id).sort();
    const valorModulosMensal = Number(
      ativos.reduce((acc, item) => acc + Number(item.valor_mensal || 0), 0).toFixed(2)
    );
    return { modulosAtivos, valorModulosMensal };
  };

  const salvarModulo = async (
    mod: ModuloCatalogoRow,
    ativo: boolean,
    valorMensal: number,
    observacao: string
  ) => {
    setSalvandoId(mod.id);
    try {
      const valorLimpo = Number(Math.max(0, valorMensal).toFixed(2));
      const obsLimpa = observacao.trim() || null;

      const { data, error } = await supabase.rpc('super_admin_definir_modulo_empresa', {
        p_empresa_id: empresaId,
        p_modulo_id: mod.id,
        p_ativo: ativo,
        p_valor_mensal: valorLimpo,
        p_observacao: obsLimpa
      });

      if (error) throw error;

      const registroRetornado = data as EmpresaModuloRow | null;
      const registroAtualizado: EmpresaModuloRow = {
        modulo_id: mod.id,
        ativo: registroRetornado ? Boolean(registroRetornado.ativo) : ativo,
        valor_mensal: registroRetornado ? Number(registroRetornado.valor_mensal ?? valorLimpo) : valorLimpo,
        observacao: registroRetornado ? registroRetornado.observacao : obsLimpa
      };

      const proximoMapa = { ...contratados, [mod.id]: registroAtualizado };
      setContratados(proximoMapa);
      setRascunhos((prev) => ({
        ...prev,
        [mod.id]: {
          valor: registroAtualizado.valor_mensal,
          observacao: registroAtualizado.observacao || ''
        }
      }));

      onAtualizado(calcularResumo(proximoMapa));

      const estavaAtivo = Boolean(contratados[mod.id]?.ativo);
      if (ativo && !estavaAtivo) {
        onNotificar(
          valorLimpo === 0
            ? `Módulo "${mod.nome}" liberado gratuitamente (cortesia).`
            : `Módulo "${mod.nome}" ativado (+R$ ${formatarMoedaBR(valorLimpo)}/mês).`,
          'sucesso'
        );
      } else if (!ativo && estavaAtivo) {
        onNotificar(`Módulo "${mod.nome}" desativado.`, 'sucesso');
      } else {
        onNotificar(`Valor do módulo "${mod.nome}" atualizado.`, 'sucesso');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível atualizar o módulo.';
      onNotificar(msg, 'erro');
    } finally {
      setSalvandoId(null);
    }
  };

  if (carregando) {
    return (
      <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-400">
        <LucideIcons.Loader2 size={16} className="animate-spin" />
        <span>Carregando módulos...</span>
      </div>
    );
  }

  if (tabelaAusente) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-800 space-y-1.5">
        <div className="flex items-center gap-2 font-semibold">
          <LucideIcons.AlertTriangle size={15} className="shrink-0" />
          <span>Estrutura de módulos ainda não aplicada no banco</span>
        </div>
        <p className="text-amber-700/90 leading-relaxed">
          Execute a migration{' '}
          <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono text-[11px]">
            20261126000002_modulos_adicionais_saas.sql
          </code>{' '}
          no Supabase SQL Editor para habilitar a gestão de módulos pagos e cortesias.
        </p>
      </div>
    );
  }

  const cicloInfo = CICLOS_RESUMO[cicloCobranca] ?? CICLOS_RESUMO.mensal;
  const valorModulosTotal = calcularResumo(contratados).valorModulosMensal;
  const totalMensalEfetivo = Number((Math.max(0, valorPlanoMensal) + valorModulosTotal).toFixed(2));
  const totalCicloEfetivo = Number((totalMensalEfetivo * cicloInfo.meses).toFixed(2));

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {catalogo.length === 0 ? (
        <div className="py-8 text-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 text-xs text-slate-500">
          Nenhum módulo adicional cadastrado no catálogo.
        </div>
      ) : (
        <div className="space-y-3">
          {catalogo.map((mod) => {
            const Icone = obterIconeModulo(mod.id);
            const salvo = contratados[mod.id];
            const ativo = Boolean(salvo?.ativo);
            const rascunho = rascunhos[mod.id] ?? {
              valor: Number(mod.valor_mensal_sugerido ?? 0),
              observacao: ''
            };
            const emProcessamento = salvandoId === mod.id;
            const ehCortesia = rascunho.valor === 0;
            const possuiAlteracaoValor =
              ativo &&
              (Math.abs(rascunho.valor - Number(salvo?.valor_mensal ?? 0)) > 0.009 ||
                rascunho.observacao.trim() !== (salvo?.observacao || '').trim());

            return (
              <div
                key={mod.id}
                className={`rounded-2xl border p-4 transition-all space-y-3 ${
                  ativo
                    ? 'bg-emerald-50/45 border-emerald-200/90'
                    : 'bg-slate-50/70 border-slate-200/80'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                        ativo
                          ? 'bg-emerald-700 border-emerald-700 text-white shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-400'
                      }`}
                    >
                      <Icone size={17} strokeWidth={1.9} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-medium text-slate-900">{mod.nome}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            ativo
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200/80 text-slate-600'
                          }`}
                        >
                          {ativo ? 'Ativo' : 'Inativo'}
                        </span>
                        {ativo && ehCortesia && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
                            Cortesia
                          </span>
                        )}
                      </div>
                      {mod.descricao && (
                        <p className="text-xs text-slate-500 mt-0.5 leading-snug">{mod.descricao}</p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={ativo}
                    disabled={emProcessamento}
                    onClick={() => void salvarModulo(mod, !ativo, rascunho.valor, rascunho.observacao)}
                    className={`w-10 h-6 rounded-full p-0.5 transition-colors duration-200 shrink-0 cursor-pointer disabled:opacity-50 ${
                      ativo ? 'bg-emerald-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`block bg-white w-5 h-5 rounded-full shadow-xs transform transition-transform duration-200 ${
                        ativo ? 'translate-x-4' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Valor mensal editável e observação opcional */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1">
                  <div className="sm:col-span-5 space-y-1">
                    <label className="text-[11px] font-medium text-slate-500 pl-0.5">
                      Valor mensal (0,00 = cortesia)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                        R$
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        disabled={emProcessamento}
                        value={formatarMoedaBR(rascunho.valor)}
                        onChange={(e) => {
                          const novoValor = converterDigitacaoEmMoeda(e.target.value);
                          setRascunhos((prev) => ({
                            ...prev,
                            [mod.id]: { ...rascunho, valor: novoValor }
                          }));
                        }}
                        className="w-full h-9 pl-8 pr-3 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-900 tabular-nums text-right focus:border-slate-400 focus:ring-4 focus:ring-slate-100 outline-none transition-all"
                      />
                    </div>
                  </div>

                  <div className={possuiAlteracaoValor ? 'sm:col-span-4 space-y-1' : 'sm:col-span-7 space-y-1'}>
                    <label className="text-[11px] font-medium text-slate-500 pl-0.5">
                      Observação (opcional)
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      disabled={emProcessamento}
                      placeholder="Ex: Cortesia parceiro"
                      value={rascunho.observacao}
                      onChange={(e) => {
                        const novaObs = e.target.value;
                        setRascunhos((prev) => ({
                          ...prev,
                          [mod.id]: { ...rascunho, observacao: novaObs }
                        }));
                      }}
                      className="w-full h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:border-slate-400 focus:ring-4 focus:ring-slate-100 outline-none transition-all"
                    />
                  </div>

                  {possuiAlteracaoValor && (
                    <div className="sm:col-span-3 flex items-end">
                      <button
                        type="button"
                        disabled={emProcessamento}
                        onClick={() =>
                          void salvarModulo(mod, ativo, rascunho.valor, rascunho.observacao)
                        }
                        className="w-full h-9 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
                      >
                        {emProcessamento ? (
                          <LucideIcons.Loader2 size={13} className="animate-spin" />
                        ) : (
                          <LucideIcons.Check size={13} />
                        )}
                        <span>Salvar valor</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Resumo compacto de cobrança */}
      <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-2">
        <div className="grid grid-cols-3 gap-2 text-xs">
          <div>
            <p className="text-[11px] text-slate-400">Plano base/mês</p>
            <p className="font-medium text-slate-700 tabular-nums">
              R$ {formatarMoedaBR(Math.max(0, valorPlanoMensal))}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-400">Módulos/mês</p>
            <p className="font-medium text-emerald-700 tabular-nums">
              + R$ {formatarMoedaBR(valorModulosTotal)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-slate-400">Total mensal</p>
            <p className="font-semibold text-slate-900 tabular-nums">
              R$ {formatarMoedaBR(totalMensalEfetivo)}
            </p>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>
            Ciclo {cicloInfo.nome} ({cicloInfo.meses}x)
          </span>
          <span className="font-semibold text-slate-800 tabular-nums">
            R$ {formatarMoedaBR(totalCicloEfetivo)} / ciclo
          </span>
        </div>

        <p className="text-[11px] text-slate-400 leading-snug">
          Liberação imediata em tempo real para toda a equipe. Faturas pendentes futuras são sincronizadas automaticamente.
        </p>
      </div>
    </div>
  );
}
