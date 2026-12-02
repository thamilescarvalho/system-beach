// src/pages/MesasGarcom.tsx
import { useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { AppContext } from '../context/AppContext';
import { useLocation, useNavigate } from 'react-router-dom';
import { Header } from '../components/Header';
import type { Mesa } from '../types';
import * as LucideIcons from '../utils/lucideIcons';
import { ModalConfirmacao } from '../components/ModalConfirmacao';
import { podeAcessarMesa } from '../utils/permissoes';
import {
  OFFSET_COMANDA_AVULSA,
  ehComandaAvulsa,
  extrairSubcomandasDaMesa
} from '../utils/comandasUtils';

type FiltroMapaMesas = 'todas' | 'livres' | 'minhas' | 'prontas';

export function MesasGarcom() {
  const contexto = useContext(AppContext);
  const navigate = useNavigate();
  const location = useLocation();

  const todasMesas = useMemo<Mesa[]>(() => contexto?.mesas || [], [contexto?.mesas]);
  const garcomLogado = contexto?.garcomLogado;
  const isAdmin = garcomLogado?.cargo === 'admin' || garcomLogado?.cargo === 'super_admin';

  const mesasGuardaSois = useMemo(
    () => todasMesas.filter((m) => !ehComandaAvulsa(m.numero)),
    [todasMesas]
  );

  const [filtroStatus, setFiltroStatus] = useState<FiltroMapaMesas>('todas');
  const [alerta, setAlerta] = useState<string | null>(null);
  const [toast, setToast] = useState<{ mensagem: string; tipo: 'sucesso' | 'erro' } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mostrarToast = useCallback((mensagem: string, tipo: 'sucesso' | 'erro' = 'sucesso') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ mensagem, tipo });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Modal de abertura da mesa (apenas Nome do Cliente)
  const [modalAberturaMesa, setModalAberturaMesa] = useState<{
    aberto: boolean;
    numeroMesaAlvo?: number;
  }>({ aberto: false });
  const [clienteInput, setClienteInput] = useState('');
  const [erroAbertura, setErroAbertura] = useState<string | null>(null);
  const [abrindoMesa, setAbrindoMesa] = useState(false);

  const contadoresMesas = useMemo(() => {
    let livres = 0;
    let minhas = 0;
    let prontas = 0;

    mesasGuardaSois.forEach((m) => {
      if (m.status === 'livre') {
        livres += 1;
      } else {
        if (podeAcessarMesa(garcomLogado, m)) {
          minhas += 1;
        }
        if (m.itens.some((i) => i.statusCozinha === 'pronto')) {
          prontas += 1;
        }
      }
    });

    return {
      todas: mesasGuardaSois.length,
      livres,
      minhas,
      prontas
    };
  }, [mesasGuardaSois, garcomLogado]);

  const mesasFiltradas = useMemo(() => {
    if (filtroStatus === 'livres') {
      return mesasGuardaSois.filter((m) => m.status === 'livre');
    }
    if (filtroStatus === 'minhas') {
      return mesasGuardaSois.filter(
        (m) => m.status === 'ocupada' && podeAcessarMesa(garcomLogado, m)
      );
    }
    if (filtroStatus === 'prontas') {
      return mesasGuardaSois.filter(
        (m) =>
          m.status === 'ocupada' &&
          m.itens.some((i) => i.statusCozinha === 'pronto')
      );
    }
    return mesasGuardaSois;
  }, [mesasGuardaSois, filtroStatus, garcomLogado]);

  const [modalAdminAberto, setModalAdminAberto] = useState(false);
  const [mesaEditando, setMesaEditando] = useState<Mesa | null>(null);
  const [numeroMesaInput, setNumeroMesaInput] = useState('');
  const [modalConfirmacao, setModalConfirmacao] = useState<{
    aberto: boolean;
    titulo: string;
    descricao: string;
    textoConfirmar?: string;
    textoCancelar?: string;
    tipo?: 'perigo' | 'aviso' | 'primario';
    onConfirmar: () => void | Promise<void>;
  }>({
    aberto: false,
    titulo: '',
    descricao: '',
    onConfirmar: () => {}
  });

  const fecharConfirmacao = () => {
    setModalConfirmacao((prev) => ({ ...prev, aberto: false }));
  };

  const dispararAlerta = (mensagem: string) => {
    if (navigator.vibrate) navigator.vibrate([50, 50, 50]);
    setAlerta(mensagem);
  };

  useEffect(() => {
    if (alerta) {
      const timer = setTimeout(() => setAlerta(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [alerta]);

  const alertaRedirect = (location.state as { alertaAcesso?: string } | null)?.alertaAcesso;
  useEffect(() => {
    if (!alertaRedirect) return;
    const timer = setTimeout(() => {
      if (navigator.vibrate) navigator.vibrate([50, 50, 50]);
      setAlerta(alertaRedirect);
      navigate('/mesas', { replace: true, state: null });
    }, 0);
    return () => clearTimeout(timer);
  }, [alertaRedirect, navigate]);

  const handleMesaClick = (mesa: Mesa) => {
    if (mesa.status === 'ocupada') {
      if (podeAcessarMesa(garcomLogado, mesa)) {
        navigate(`/comanda/${mesa.numero}`);
        return;
      }
      dispararAlerta('Este guarda-sol está sendo atendido por outro garçom.');
      return;
    }

    // Guarda-sol livre: solicita apenas o Nome do Cliente (comanda única inicial)
    setClienteInput('');
    setErroAbertura(null);
    setModalAberturaMesa({
      aberto: true,
      numeroMesaAlvo: mesa.numero
    });
  };

  const handleConfirmarAberturaMesa = async () => {
    if (!contexto || abrindoMesa || modalAberturaMesa.numeroMesaAlvo === undefined) return;

    const clienteLimpo = clienteInput.replace(/\|/g, ' ').trim().toUpperCase();

    if (!clienteLimpo) {
      setErroAbertura('Informe o nome do cliente para abrir a mesa.');
      return;
    }

    setAbrindoMesa(true);
    setErroAbertura(null);
    try {
      const numMesa = modalAberturaMesa.numeroMesaAlvo;
      await contexto.salvarComanda(numMesa, [], clienteLimpo);
      setModalAberturaMesa({ aberto: false });
      navigate(`/comanda/${numMesa}`);
    } catch (err) {
      setErroAbertura(
        err instanceof Error ? err.message : 'Não foi possível abrir a mesa agora.'
      );
    } finally {
      setAbrindoMesa(false);
    }
  };

  const abrirModalCriar = () => {
    setMesaEditando(null);
    setNumeroMesaInput('');
    setModalAdminAberto(true);
  };

  const abrirModalEditar = (mesa: Mesa, e: React.MouseEvent) => {
    e.stopPropagation();
    setMesaEditando(mesa);
    setNumeroMesaInput(mesa.numero.toString());
    setModalAdminAberto(true);
  };

  const salvarMesa = async () => {
    const numero = parseInt(numeroMesaInput, 10);
    if (isNaN(numero) || numero <= 0 || numero >= OFFSET_COMANDA_AVULSA) {
      dispararAlerta('Digite um número de guarda-sol válido entre 1 e 9999.');
      return;
    }

    if (!contexto) return;

    try {
      if (mesaEditando) {
        const idMesa = Number(mesaEditando.id);
        if (!Number.isFinite(idMesa)) {
          dispararAlerta('Mesa inválida para edição.');
          return;
        }
        await contexto.editarMesa(idMesa, { numero });
        setModalAdminAberto(false);
        mostrarToast(`Guarda-sol ${numero} atualizado com sucesso!`);
      } else {
        await contexto.adicionarMesa(numero);
        setModalAdminAberto(false);
        mostrarToast(`Guarda-sol ${numero} adicionado ao mapa!`);
      }
    } catch (error) {
      console.error('Erro ao salvar a mesa:', error);
      dispararAlerta('Ocorreu um erro ao salvar o guarda-sol.');
    }
  };

  const excluirMesa = () => {
    if (!mesaEditando) return;
    const num = mesaEditando.numero;

    setModalConfirmacao({
      aberto: true,
      titulo: 'Excluir Guarda-Sol?',
      descricao: `Tem certeza que deseja excluir o guarda-sol ${num}? Esta ação removerá a mesa do mapa.`,
      textoConfirmar: 'Excluir Guarda-Sol',
      tipo: 'perigo',
      onConfirmar: async () => {
        fecharConfirmacao();
        if (!contexto) return;
        try {
          await contexto.removerMesa(num);
          setModalAdminAberto(false);
          mostrarToast(`Guarda-sol ${num} removido.`);
        } catch (error) {
          console.error('Erro ao excluir a mesa:', error);
          dispararAlerta('Ocorreu um erro ao excluir o guarda-sol.');
        }
      }
    });
  };

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-slate-200/50 font-sans text-slate-900 relative">
      <Header />

      {/* Toast flutuante sempre visível */}
      {toast && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-100 pointer-events-none animate-in fade-in slide-in-from-top-4 duration-300 px-4 w-full max-w-md flex justify-center">
          <div
            className={`px-5 py-3 rounded-2xl shadow-xl border backdrop-blur-md flex items-center gap-2.5 text-xs sm:text-sm font-medium ${
              toast.tipo === 'sucesso'
                ? 'bg-slate-900 text-emerald-400 border-emerald-500/30'
                : 'bg-rose-600 text-white border-rose-500'
            }`}
          >
            {toast.tipo === 'sucesso' ? (
              <LucideIcons.CheckCircle2 size={17} className="shrink-0" />
            ) : (
              <LucideIcons.AlertCircle size={17} className="shrink-0" />
            )}
            <span>{toast.mensagem}</span>
          </div>
        </div>
      )}

      {/* Modal de Alerta / Acesso Negado */}
      {alerta && (
        <div className="fixed inset-0 z-100 flex items-center justify-center p-3.5 sm:p-5 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200 font-sans">
          <div className="absolute inset-0" onClick={() => setAlerta(null)} />
          <div className="bg-white p-5 sm:p-6 rounded-3xl shadow-2xl border border-slate-100 w-full max-w-[90vw] sm:max-w-sm max-h-[85dvh] overflow-y-auto relative z-10 flex flex-col items-center text-center animate-in zoom-in-95 duration-200">
            <div className="w-12 h-12 rounded-full bg-rose-50 flex items-center justify-center mb-4 text-rose-500 shadow-inner">
              <LucideIcons.Lock size={24} strokeWidth={2.5} />
            </div>
            <h4 className="text-base font-black text-slate-900 mb-1.5 uppercase tracking-tight">
              Atenção
            </h4>
            <p className="text-sm font-medium text-slate-500 mb-6">{alerta}</p>
            <button
              type="button"
              onClick={() => setAlerta(null)}
              className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold tracking-widest uppercase py-3.5 rounded-4xl text-xs transition-all active:scale-95 shadow-lg shadow-slate-900/20 cursor-pointer"
            >
              Entendi
            </button>
          </div>
        </div>
      )}

      {/* Modal: Abrir Mesa / Guarda-Sol Livre (apenas Nome do Cliente) */}
      {modalAberturaMesa.aberto && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3.5 sm:p-5 bg-slate-900/45 backdrop-blur-xs animate-in fade-in duration-200 font-sans">
          <div
            className="absolute inset-0"
            onClick={() => !abrindoMesa && setModalAberturaMesa({ aberto: false })}
          />
          <div className="relative z-10 w-full max-w-[92vw] sm:max-w-md max-h-[85dvh] overflow-y-auto rounded-3xl bg-white/95 backdrop-blur-md border border-slate-200/90 ring-1 ring-white/80 shadow-2xl p-4 sm:p-6 space-y-4 animate-in zoom-in-95 duration-200">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-6 top-0 h-px bg-linear-to-r from-transparent via-white to-transparent"
            />
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-linear-to-b from-emerald-50 to-emerald-100/80 border border-emerald-200/80 text-emerald-700 shadow-xs flex items-center justify-center shrink-0">
                  <LucideIcons.Umbrella size={20} strokeWidth={2} />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-700 block">
                    Mesa / Guarda-Sol {String(modalAberturaMesa.numeroMesaAlvo ?? '').padStart(2, '0')}
                  </span>
                  <h3 className="text-sm font-bold text-slate-900 tracking-tight truncate">
                    Identificar Cliente
                  </h3>
                </div>
              </div>

              <button
                type="button"
                disabled={abrindoMesa}
                onClick={() => setModalAberturaMesa({ aberto: false })}
                aria-label="Fechar"
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <LucideIcons.X size={15} />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider block mb-1.5">
                  Nome do Cliente <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={clienteInput}
                  onChange={(e) => {
                    setClienteInput(e.target.value);
                    setErroAbertura(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleConfirmarAberturaMesa();
                    }
                  }}
                  placeholder="Ex: João Silva"
                  autoFocus
                  className="w-full h-11 px-4 rounded-2xl bg-slate-50 focus:bg-white border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 text-sm font-medium text-slate-900 uppercase outline-none transition-all"
                />
              </div>

              {erroAbertura && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 flex items-start gap-2">
                  <LucideIcons.AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <span>{erroAbertura}</span>
                </div>
              )}
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                disabled={abrindoMesa}
                onClick={() => setModalAberturaMesa({ aberto: false })}
                className="flex-1 h-11 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={abrindoMesa}
                onClick={() => void handleConfirmarAberturaMesa()}
                className="flex-[1.5] h-11 rounded-full bg-linear-to-b from-slate-800 to-slate-950 hover:from-slate-700 hover:to-slate-900 text-white text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 shadow-md shadow-slate-900/20 hover:-translate-y-0.5 active:translate-y-0 active:scale-95 transition-all duration-200 disabled:opacity-60 cursor-pointer"
              >
                {abrindoMesa ? (
                  <>
                    <LucideIcons.Loader2 size={14} className="animate-spin" />
                    <span>Abrindo...</span>
                  </>
                ) : (
                  <>
                    <LucideIcons.Check size={14} strokeWidth={2.5} />
                    <span>Abrir Mesa</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Admin */}
      {modalAdminAberto && isAdmin && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3.5 sm:p-5 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200 font-sans">
          <div className="absolute inset-0" onClick={() => setModalAdminAberto(false)} />
          <div className="bg-white p-5 sm:p-6 rounded-3xl shadow-2xl border border-slate-200 w-full max-w-[90vw] sm:max-w-sm max-h-[85dvh] overflow-y-auto relative z-10 flex flex-col animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-2">
              <h4 className="text-xs font-bold uppercase text-slate-900 tracking-wider">
                {mesaEditando ? 'Editar Guarda-Sol' : 'Novo Guarda-Sol'}
              </h4>
              <button
                type="button"
                onClick={() => setModalAdminAberto(false)}
                className="w-8 h-8 bg-slate-50 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 transition-colors active:scale-90 cursor-pointer"
              >
                <LucideIcons.X size={18} strokeWidth={2.5} />
              </button>
            </div>

            <label className="text-xs scale-90 origin-center font-bold text-slate-400 uppercase tracking-widest mb-2 block text-center">
              Número da Mesa / Guarda-Sol
            </label>
            <input
              type="number"
              inputMode="numeric"
              value={numeroMesaInput}
              onChange={(e) => setNumeroMesaInput(e.target.value)}
              className="w-full bg-slate-100 h-12 rounded-3xl outline-none focus:border-slate-500 focus:bg-white focus:ring-4 focus:ring-slate-100 font-bold text-xl text-center text-slate-800 border border-slate-200 transition-all placeholder:text-slate-400 mb-4"
              autoFocus
            />

            {mesaEditando && (
              <div className="mb-4 rounded-2xl bg-slate-50 border border-slate-200/80 p-3 flex items-center justify-between gap-2">
                <div className="text-xs text-slate-600">
                  <p className="font-semibold text-slate-800">QR Code desta mesa</p>
                  {mesaEditando.status === 'ocupada' && mesaEditando.codigoMesa ? (
                    <p className="tabular-nums text-emerald-700 font-medium">
                      PIN atual: {mesaEditando.codigoMesa}
                    </p>
                  ) : (
                    <p className="text-slate-400">Baixar ou imprimir plaquinha</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setModalAdminAberto(false);
                    navigate('/admin/qrcodes');
                  }}
                  className="h-8 px-3 rounded-full bg-white hover:bg-slate-100 border border-slate-200 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <LucideIcons.QrCode size={13} />
                  <span>Gerenciar</span>
                </button>
              </div>
            )}

            <div className="flex gap-3">
              {mesaEditando && (
                <button
                  type="button"
                  onClick={excluirMesa}
                  className="w-12 h-11 bg-white border border-rose-200 text-rose-500 rounded-4xl flex items-center justify-center hover:bg-rose-50 hover:text-rose-600 transition-colors active:scale-95 shrink-0 cursor-pointer"
                  title="Excluir"
                >
                  <LucideIcons.Trash2 size={18} strokeWidth={2.5} />
                </button>
              )}
              <button
                type="button"
                onClick={salvarMesa}
                className="flex-1 h-11 bg-linear-to-r from-slate-700 to-slate-800 hover:from-slate-800 hover:to-slate-900 shadow-lg shadow-slate-500/20 text-white font-bold rounded-4xl text-xs uppercase tracking-widest transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
              >
                <LucideIcons.Check size={16} strokeWidth={3} /> Salvar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Conteúdo Principal */}
      <div className="pt-20 md:pt-22 pb-24 md:pb-10 md:pl-18 flex flex-col items-center w-full">
        <main className="w-full max-w-5xl mx-auto px-3 sm:px-6 space-y-4">
          {/* Barra Superior: Filtros das Mesas */}
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-0.5">
            {(
              [
                { id: 'todas', label: 'Todas', qtd: contadoresMesas.todas },
                { id: 'livres', label: 'Livres', qtd: contadoresMesas.livres },
                {
                  id: 'minhas',
                  label: isAdmin ? 'Ocupadas' : 'Minhas',
                  qtd: contadoresMesas.minhas
                },
                { id: 'prontas', label: 'Prontas', qtd: contadoresMesas.prontas }
              ] as const
            ).map((f) => {
              const ativo = filtroStatus === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFiltroStatus(f.id)}
                  className={`h-8 px-3 rounded-full text-xs font-medium border inline-flex items-center gap-1.5 shrink-0 transition-all cursor-pointer ${
                    ativo
                      ? 'bg-emerald-800 border-emerald-800 text-white shadow-2xs'
                      : 'bg-white hover:bg-slate-50 border-slate-200/90 text-slate-600 shadow-2xs'
                  }`}
                >
                  <span>{f.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold tabular-nums leading-none ${
                      ativo
                        ? 'bg-white/20 text-white'
                        : f.id === 'prontas' && f.qtd > 0
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {f.qtd}
                  </span>
                </button>
              );
            })}
          </div>

          {/* GRADE DE GUARDA-SÓIS / MESAS */}
          <section className="space-y-2.5">
            {mesasFiltradas.length === 0 ? (
                <div className="w-full bg-white/85 border border-dashed border-slate-300 rounded-3xl py-12 px-4 text-center flex flex-col items-center gap-2">
                  <LucideIcons.Umbrella size={22} className="text-slate-400" />
                  <p className="text-xs font-medium text-slate-500">
                    Nenhum guarda-sol encontrado para este filtro.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-2 sm:gap-3 md:gap-3.5 w-full">
                  {mesasFiltradas.map((mesa) => {
                    const isOcupada = mesa.status === 'ocupada';
                    const isBloqueada = isOcupada && !podeAcessarMesa(garcomLogado, mesa);
                    const temAlerta =
                      !isBloqueada && mesa.itens.some((item) => item.statusCozinha === 'pronto');
                    const qtdComandas = isOcupada ? extrairSubcomandasDaMesa(mesa).length : 0;

                    const baseBtnClass =
                      'relative aspect-square rounded-2xl p-1.5 sm:p-2 flex flex-col items-center justify-between transition-all duration-300 ease-out hover:-translate-y-1 active:scale-95 active:translate-y-0 overflow-hidden border w-full shadow-xs cursor-pointer';

                    let corBtn =
                      'bg-white border-slate-300 hover:border-slate-400 hover:shadow-md hover:shadow-slate-200/60';
                    let corTextoNum = 'text-slate-800';
                    let corTextoStatus = 'text-slate-400';

                    if (temAlerta) {
                      corBtn =
                        'bg-linear-to-br from-yellow-400 to-amber-500 border-yellow-500 shadow-md shadow-yellow-500/30 hover:shadow-xl hover:shadow-yellow-500/40 animate-pulse';
                      corTextoNum = 'text-white';
                      corTextoStatus = 'text-yellow-50';
                    } else if (isBloqueada) {
                      corBtn =
                        'bg-slate-100 border-slate-300 opacity-60 cursor-not-allowed hover:translate-y-0 active:scale-100';
                      corTextoNum = 'text-slate-400';
                      corTextoStatus = 'text-slate-400';
                    } else if (isOcupada) {
                      corBtn =
                        'bg-linear-to-br from-green-500 to-green-700 border-green-600 shadow-md shadow-green-600/25 hover:shadow-xl hover:shadow-green-600/40';
                      corTextoNum = 'text-white';
                      corTextoStatus = 'text-green-50';
                    }

                    return (
                      <div key={mesa.id} className="relative group">
                        <button
                          type="button"
                          onClick={() => handleMesaClick(mesa)}
                          className={`${baseBtnClass} ${corBtn}`}
                        >
                          <div className="absolute inset-x-0 top-0 h-1/2 bg-linear-to-b from-white/15 to-transparent pointer-events-none" />

                          {/* Topo do Card */}
                          <div className="w-full flex justify-between items-center h-3.5 px-0.5 relative z-10">
                            {temAlerta ? (
                              <span className="w-2 h-2 bg-white rounded-full shadow-xs animate-ping" />
                            ) : isBloqueada ? (
                              <LucideIcons.Lock size={11} className="opacity-40" />
                            ) : qtdComandas > 1 ? (
                              <span className="px-1.5 py-0.5 rounded-full bg-black/25 text-white text-[9px] font-bold leading-none">
                                {qtdComandas}x
                              </span>
                            ) : (
                              <span />
                            )}
                          </div>

                          {/* Número Central */}
                          <div className="flex-1 flex items-center justify-center w-full relative z-10">
                            <span
                              className={`text-lg sm:text-2xl font-bold tracking-tight drop-shadow-xs leading-none tabular-nums ${corTextoNum}`}
                            >
                              {mesa.numero}
                            </span>
                          </div>

                          {/* Rodapé */}
                          <div className="h-4 w-full flex items-center justify-center min-w-0 relative z-10">
                            {isOcupada ? (
                              <span
                                className={`text-xs scale-75 origin-center font-bold uppercase w-full flex items-center justify-center gap-1 min-w-0 whitespace-nowrap ${corTextoStatus}`}
                              >
                                <LucideIcons.User size={11} strokeWidth={2.5} className="shrink-0" />
                                <span className="truncate">
                                  {qtdComandas > 1
                                    ? `${qtdComandas} COMANDAS`
                                    : mesa.nomeCliente || 'S/N'}
                                </span>
                              </span>
                            ) : (
                              <span className="text-xs scale-75 origin-center font-bold uppercase tracking-wider opacity-60 text-center truncate whitespace-nowrap">
                                Livre
                              </span>
                            )}
                          </div>
                        </button>

                        {/* Editar Guarda-Sol (Admin) */}
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => abrirModalEditar(mesa, e)}
                            aria-label={`Editar mesa ${mesa.numero}`}
                            className={`absolute top-1.5 right-1.5 w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center transition-all duration-200 z-20 hover:scale-110 active:scale-90 cursor-pointer ${
                              isOcupada
                                ? 'bg-black/20 hover:bg-black/30 text-white'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-500'
                            }`}
                          >
                            <LucideIcons.Pencil size={10} strokeWidth={2.5} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
          </section>
        </main>
      </div>

      {/* Quick Action Flutuante 3D: + Novo Guarda-Sol */}
      {isAdmin && (
        <button
          type="button"
          onClick={abrirModalCriar}
          className="fixed bottom-safe-20 md:bottom-6 right-4 md:right-8 w-12 h-12 bg-linear-to-br from-slate-700 to-slate-900 rounded-full flex items-center justify-center text-white shadow-xl shadow-slate-900/25 transition-all duration-300 ease-out hover:-translate-y-1 hover:shadow-2xl active:scale-90 z-40 border border-white/20 cursor-pointer"
          title="Novo Guarda-Sol"
          aria-label="Novo Guarda-Sol"
        >
          <LucideIcons.Plus size={22} strokeWidth={2.5} />
        </button>
      )}
      <ModalConfirmacao {...modalConfirmacao} onCancelar={fecharConfirmacao} />
    </div>
  );
}
