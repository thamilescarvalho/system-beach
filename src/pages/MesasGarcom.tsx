// src/pages/MesasGarcom.tsx
import { useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { AppContext } from '../context/AppContext';
import { useLocation, useNavigate } from 'react-router-dom';
import { Header } from '../components/Header';
import { GuardaSolOctogono } from '../components/GuardaSolOctogono';
import { ModalBase } from '../components/ModalBase';
import { ModalConfirmacao } from '../components/ModalConfirmacao';
import type { Mesa } from '../types';
import * as LucideIcons from '../utils/lucideIcons';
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
      <ModalBase
        aberto={Boolean(alerta)}
        onFechar={() => setAlerta(null)}
        titulo="Acesso Restrito"
        subtitulo="Guarda-sol em atendimento"
        icone={<LucideIcons.Lock size={18} />}
        tomIcone="rose"
        tamanho="xs"
        zIndexClass="z-80"
        footer={
          <button
            type="button"
            onClick={() => setAlerta(null)}
            className="w-full h-11 rounded-full bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs uppercase tracking-wider transition-all active:scale-95 cursor-pointer"
          >
            Entendi
          </button>
        }
      >
        <p className="text-sm text-slate-600 leading-relaxed text-center py-1">{alerta}</p>
      </ModalBase>

      {/* Modal: Abrir Mesa / Guarda-Sol Livre (apenas Nome do Cliente) */}
      <ModalBase
        aberto={modalAberturaMesa.aberto}
        onFechar={() => setModalAberturaMesa({ aberto: false })}
        bloqueado={abrindoMesa}
        titulo="Identificar Cliente"
        subtitulo={`Guarda-Sol ${String(modalAberturaMesa.numeroMesaAlvo ?? '').padStart(2, '0')}`}
        icone={<LucideIcons.Umbrella size={18} />}
        tomIcone="emerald"
        tamanho="sm"
        zIndexClass="z-60"
        footer={
          <div className="flex gap-2.5">
            <button
              type="button"
              disabled={abrindoMesa}
              onClick={() => setModalAberturaMesa({ aberto: false })}
              className="flex-1 h-11 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={abrindoMesa}
              onClick={() => void handleConfirmarAberturaMesa()}
              className="flex-1 h-11 rounded-full bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold uppercase tracking-wider inline-flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-all duration-200 disabled:opacity-60 cursor-pointer"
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
        }
      >
        <div className="space-y-3">
          <div>
            <label
              htmlFor="abertura-cliente-input"
              className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1.5"
            >
              Nome do Cliente <span className="text-rose-500">*</span>
            </label>
            <input
              id="abertura-cliente-input"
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
      </ModalBase>

      {/* Modal Admin: Criar / Editar Guarda-Sol */}
      <ModalBase
        aberto={modalAdminAberto && isAdmin}
        onFechar={() => setModalAdminAberto(false)}
        titulo={mesaEditando ? 'Editar Guarda-Sol' : 'Novo Guarda-Sol'}
        subtitulo="Número identificador no mapa"
        icone={
          <GuardaSolOctogono
            variante={mesaEditando?.status === 'ocupada' ? 'ocupada' : 'livre'}
            tamanho="mini"
          />
        }
        tomIcone="none"
        tamanho="xs"
        zIndexClass="z-60"
        footer={
          <div className="flex gap-2.5">
            {mesaEditando && (
              <button
                type="button"
                onClick={excluirMesa}
                className="w-11 h-11 bg-white border border-rose-200 text-rose-500 rounded-full flex items-center justify-center hover:bg-rose-50 hover:text-rose-600 transition-colors active:scale-95 shrink-0 cursor-pointer"
                title="Excluir"
                aria-label="Excluir guarda-sol"
              >
                <LucideIcons.Trash2 size={17} strokeWidth={2.3} />
              </button>
            )}
            <button
              type="button"
              onClick={salvarMesa}
              className="flex-1 h-11 bg-slate-900 hover:bg-slate-800 shadow-sm text-white font-bold rounded-full text-xs uppercase tracking-widest transition-all active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
            >
              <LucideIcons.Check size={15} strokeWidth={2.5} />
              <span>Salvar</span>
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <div>
            <label
              htmlFor="admin-numero-guardasol"
              className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2 block text-center"
            >
              Número da Mesa / Guarda-Sol
            </label>
            <input
              id="admin-numero-guardasol"
              type="number"
              inputMode="numeric"
              value={numeroMesaInput}
              onChange={(e) => setNumeroMesaInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void salvarMesa();
                }
              }}
              className="w-full bg-slate-50 h-12 rounded-2xl outline-none focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100 font-bold text-xl text-center text-slate-900 border border-slate-200 transition-all tabular-nums"
              autoFocus
            />
          </div>

          {mesaEditando && (
            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 flex items-center justify-between gap-2">
              <div className="text-xs text-slate-600">
                <p className="font-semibold text-slate-800">QR Code desta mesa</p>
                {contexto?.moduloContratado('qrcodes') ? (
                  <p
                    className={
                      mesaEditando.qrAtivo === false
                        ? 'text-slate-400'
                        : 'text-emerald-700 font-medium'
                    }
                  >
                    {mesaEditando.qrAtivo === false
                      ? 'QR Code pausado'
                      : 'QR Code ativo · Plaquinha pronta'}
                  </p>
                ) : (
                  <p className="text-emerald-700 font-medium">
                    Autoatendimento na mesa · Módulo adicional
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalAdminAberto(false);
                  navigate(
                    contexto?.moduloContratado('qrcodes')
                      ? '/admin/qrcodes'
                      : '/admin/modulos?contratar=qrcodes'
                  );
                }}
                className="h-8 px-3 rounded-full bg-white hover:bg-slate-100 border border-slate-200 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <LucideIcons.QrCode size={13} />
                <span>
                  {contexto?.moduloContratado('qrcodes') ? 'Gerenciar' : 'Ativar módulo'}
                </span>
              </button>
            </div>
          )}
        </div>
      </ModalBase>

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
                    className={`px-1.5 py-0.5 rounded-full text-xs font-semibold tabular-nums leading-none ${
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

          {/* GRADE DE GUARDA-SÓIS OCTOGONAIS */}
          <section className="space-y-2.5">
            {mesasFiltradas.length === 0 ? (
                <div className="w-full bg-white/85 border border-dashed border-slate-300 rounded-3xl py-12 px-4 text-center flex flex-col items-center gap-2">
                  <LucideIcons.Umbrella size={22} className="text-slate-400" />
                  <p className="text-xs font-medium text-slate-500">
                    Nenhum guarda-sol encontrado para este filtro.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5 w-full">
                  {mesasFiltradas.map((mesa) => {
                    const isOcupada = mesa.status === 'ocupada';
                    const isBloqueada = isOcupada && !podeAcessarMesa(garcomLogado, mesa);
                    const temAlerta =
                      !isBloqueada && mesa.itens.some((item) => item.statusCozinha === 'pronto');
                    const subcomandas = isOcupada ? extrairSubcomandasDaMesa(mesa) : [];
                    const qtdComandas = subcomandas.length;
                    const numeroFmt = String(mesa.numero).padStart(2, '0');

                    const rotuloUnica = (() => {
                      if (qtdComandas !== 1) return '';
                      const unica = subcomandas[0];
                      const numCmd = (unica?.numeroComanda || '').trim();
                      const nomeCmd = (unica?.nomeCliente || '').trim();
                      if (numCmd && nomeCmd) return `#${numCmd} ${nomeCmd}`;
                      if (nomeCmd) return nomeCmd;
                      if (numCmd) return `#${numCmd}`;
                      return mesa.nomeCliente || 'OCUPADA';
                    })();

                    const rotuloRodape = (!isOcupada
                      ? 'LIVRE'
                      : qtdComandas > 1
                        ? `${qtdComandas} COMANDAS`
                        : qtdComandas === 1
                          ? rotuloUnica
                          : mesa.nomeCliente || 'OCUPADA'
                    )
                      .trim()
                      .toUpperCase();

                    const variante = temAlerta
                      ? 'pronta'
                      : isBloqueada
                        ? 'bloqueada'
                        : isOcupada
                          ? 'ocupada'
                          : 'livre';

                    const estiloCard = temAlerta
                      ? 'bg-amber-50/60 border-amber-400 ring-2 ring-amber-400/25 shadow-sm hover:-translate-y-1 hover:shadow-md active:scale-90 cursor-pointer group'
                      : isBloqueada
                        ? 'bg-slate-50/90 border-slate-200/80 opacity-65 cursor-not-allowed'
                        : isOcupada
                          ? 'bg-white border-emerald-300/90 hover:border-emerald-500 shadow-xs hover:-translate-y-1 hover:shadow-md active:scale-90 cursor-pointer group'
                          : 'bg-white border-slate-200/90 hover:border-emerald-300 shadow-xs hover:-translate-y-1 hover:shadow-md active:scale-90 cursor-pointer group';

                    const estiloMedalhao = temAlerta
                      ? 'border-amber-300 text-amber-950'
                      : isBloqueada
                        ? 'border-slate-200 text-slate-400'
                        : isOcupada
                          ? 'border-emerald-300 text-emerald-950'
                          : 'border-slate-200/90 text-slate-900';

                    const estiloRodape = temAlerta
                      ? 'font-semibold text-amber-900'
                      : isBloqueada
                        ? 'font-medium text-slate-400'
                        : isOcupada
                          ? 'font-semibold text-emerald-900'
                          : 'font-medium text-slate-400';

                    return (
                      <div key={mesa.id} className="relative">
                        <button
                          type="button"
                          onClick={() => handleMesaClick(mesa)}
                          aria-label={`Guarda-Sol ${numeroFmt}`}
                          className={`relative min-h-32 sm:min-h-0 sm:aspect-square rounded-3xl px-1.5 py-2.5 sm:p-3 flex flex-col items-center justify-between gap-1 border umbrella-tile select-none overflow-hidden w-full ${estiloCard}`}
                        >
                          {/* Indicadores superiores */}
                          <div className="w-full flex items-center justify-between px-0.5 h-4 shrink-0 relative z-10">
                            {temAlerta ? (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-xs font-semibold leading-none">
                                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />
                                <span className="hidden sm:inline">Pronto</span>
                              </span>
                            ) : isBloqueada ? (
                              <LucideIcons.Lock size={12} className="text-slate-400" />
                            ) : qtdComandas > 1 ? (
                              <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 border border-emerald-200 text-emerald-900 text-xs font-bold leading-none tabular-nums">
                                {qtdComandas}x
                              </span>
                            ) : isOcupada ? (
                              <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            ) : (
                              <span />
                            )}

                            {isAdmin && <span className="w-5 shrink-0" />}
                          </div>

                          {/* Cúpula octogonal com medalhão central */}
                          <div className="relative flex-1 w-full flex items-center justify-center min-h-0">
                            <GuardaSolOctogono variante={variante} tamanho="mapa" />
                            <div
                              className={`absolute w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-white/95 border shadow-2xs flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${estiloMedalhao}`}
                            >
                              <span className="text-sm sm:text-lg font-bold tracking-tight tabular-nums leading-none">
                                {numeroFmt}
                              </span>
                            </div>
                          </div>

                          {/* Identificação do cliente / status */}
                          <div className="w-full min-w-0 px-1 shrink-0 relative z-10">
                            <span
                              className={`block w-full text-center text-xs uppercase whitespace-nowrap truncate tracking-tight leading-tight ${estiloRodape}`}
                            >
                              {rotuloRodape}
                            </span>
                          </div>
                        </button>

                        {/* Editar Guarda-Sol (Admin) */}
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={(e) => abrirModalEditar(mesa, e)}
                            aria-label={`Editar guarda-sol ${numeroFmt}`}
                            className="absolute top-2 right-2 w-6 h-6 rounded-full bg-white/90 hover:bg-slate-100 border border-slate-200/80 text-slate-500 hover:text-slate-800 shadow-2xs flex items-center justify-center transition-all duration-200 z-20 hover:scale-110 active:scale-90 cursor-pointer"
                          >
                            <LucideIcons.Pencil size={11} strokeWidth={2.2} />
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
