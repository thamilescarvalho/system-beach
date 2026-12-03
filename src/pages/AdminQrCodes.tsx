// src/pages/AdminQrCodes.tsx
import { useEffect, useMemo, useRef, useState } from 'react';
import { Header } from '../components/Header';
import { GuardaSolOctogono } from '../components/GuardaSolOctogono';
import { ModalBase } from '../components/ModalBase';
import { ModalConfirmacao } from '../components/ModalConfirmacao';
import { NOME_PADRAO_SISTEMA, useAppContext } from '../context/AppContext';
import type { Mesa } from '../types';
import { ehComandaAvulsa } from '../utils/comandasUtils';
import {
  baixarPlaquinhaPngMesa,
  gerarDataUrlQrCode,
  imprimirPlaquinhasMesas,
  obterUrlCardapioMesa
} from '../utils/qrcodeMesa';
import * as LucideIcons from '../utils/lucideIcons';

type FiltroStatusQr = 'todas' | 'ativos' | 'pausados';
type ProcessandoGlobalTipo = 'lote-ativar' | 'lote-pausar' | 'lote-imprimir';
type AcaoCardState = { mesaId: number; tipo: 'status' | 'png' | 'imprimir' } | null;

export function AdminQrCodes() {
  const {
    mesas,
    dadosEmpresa,
    regenerarQrMesa,
    alternarQrAtivoMesa,
    atualizarModoSegurancaQr
  } = useAppContext();

  const [buscaMesa, setBuscaMesa] = useState<string>('');
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatusQr>('todas');
  const [mesaSelecionadaId, setMesaSelecionadaId] = useState<number | null>(null);
  const [imagensQr, setImagensQr] = useState<Record<string, string>>({});
  const [linkCopiadoId, setLinkCopiadoId] = useState<number | null>(null);
  const [acaoCard, setAcaoCard] = useState<AcaoCardState>(null);
  const [processandoGlobal, setProcessandoGlobal] = useState<ProcessandoGlobalTipo | null>(null);
  const [mesaParaRegenerar, setMesaParaRegenerar] = useState<Mesa | null>(null);
  const [toast, setToast] = useState<{ mensagem: string; tipo: 'sucesso' | 'erro' } | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const copiaTimerRef = useRef<number | null>(null);
  const jaNormalizouModoRef = useRef<boolean>(false);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (copiaTimerRef.current !== null) window.clearTimeout(copiaTimerRef.current);
    };
  }, []);

  // Garante modo aberto sem PIN para qualquer empresa legada
  useEffect(() => {
    if (jaNormalizouModoRef.current) return;
    if (dadosEmpresa?.qr_modo_seguranca === 'codigo_mesa') {
      jaNormalizouModoRef.current = true;
      void atualizarModoSegurancaQr('aberto').catch(() => undefined);
    }
  }, [dadosEmpresa?.qr_modo_seguranca, atualizarModoSegurancaQr]);

  const mostrarToast = (mensagem: string, tipo: 'sucesso' | 'erro' = 'sucesso') => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    setToast({ mensagem, tipo });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3500);
  };

  const nomeEstabelecimento =
    dadosEmpresa?.nome_exibicao?.trim() ||
    dadosEmpresa?.nome_fantasia?.trim() ||
    NOME_PADRAO_SISTEMA;

  const mesasFisicas = useMemo(
    () =>
      mesas
        .filter((m) => !ehComandaAvulsa(m.numero))
        .sort((a, b) => a.numero - b.numero),
    [mesas]
  );

  const mesasComToken = useMemo(
    () => mesasFisicas.filter((m) => Boolean(m.qrToken)),
    [mesasFisicas]
  );

  const migracaoPendente = mesasFisicas.length > 0 && mesasComToken.length === 0;

  const contagemAtivos = useMemo(
    () => mesasFisicas.filter((m) => m.qrAtivo ?? true).length,
    [mesasFisicas]
  );
  const contagemPausados = mesasFisicas.length - contagemAtivos;

  const mesasFiltradas = useMemo(() => {
    const termo = buscaMesa.replace(/\D/g, '');
    return mesasFisicas.filter((m) => {
      const ativo = m.qrAtivo ?? true;
      if (filtroStatus === 'ativos' && !ativo) return false;
      if (filtroStatus === 'pausados' && ativo) return false;
      if (!termo) return true;
      const numeroPad = String(m.numero).padStart(2, '0');
      return String(m.numero).includes(termo) || numeroPad.includes(termo);
    });
  }, [mesasFisicas, buscaMesa, filtroStatus]);

  const mesaSelecionada = useMemo(
    () => mesasFisicas.find((m) => m.id === mesaSelecionadaId) ?? null,
    [mesasFisicas, mesaSelecionadaId]
  );

  const indiceSelecionado = useMemo(
    () => mesasFiltradas.findIndex((m) => m.id === mesaSelecionadaId),
    [mesasFiltradas, mesaSelecionadaId]
  );

  // Gera QR Code sob demanda apenas para o guarda-sol selecionado
  useEffect(() => {
    let ativo = true;
    const tokenAtual = mesaSelecionada?.qrToken;
    if (!tokenAtual || imagensQr[tokenAtual]) return;

    void gerarDataUrlQrCode(obterUrlCardapioMesa(tokenAtual), 360)
      .then((dataUrl) => {
        if (!ativo) return;
        setImagensQr((prev) => (prev[tokenAtual] ? prev : { ...prev, [tokenAtual]: dataUrl }));
      })
      .catch(() => undefined);

    return () => {
      ativo = false;
    };
  }, [mesaSelecionada?.qrToken, imagensQr]);

  const ocupadoQualquer = processandoGlobal !== null || acaoCard !== null;

  const navegarMesaSelecionada = (direcao: -1 | 1) => {
    if (mesasFiltradas.length <= 1 || indiceSelecionado === -1) return;
    const proximoIndice =
      (indiceSelecionado + direcao + mesasFiltradas.length) % mesasFiltradas.length;
    setMesaSelecionadaId(mesasFiltradas[proximoIndice].id);
  };

  const handleCopiarLink = async (mesa: Mesa) => {
    if (!mesa.qrToken) return;
    try {
      await navigator.clipboard.writeText(obterUrlCardapioMesa(mesa.qrToken));
      if (copiaTimerRef.current !== null) window.clearTimeout(copiaTimerRef.current);
      setLinkCopiadoId(mesa.id);
      copiaTimerRef.current = window.setTimeout(() => {
        setLinkCopiadoId((atual) => (atual === mesa.id ? null : atual));
        copiaTimerRef.current = null;
      }, 2000);
      mostrarToast(`Link da Mesa ${String(mesa.numero).padStart(2, '0')} copiado.`);
    } catch {
      mostrarToast('Não foi possível copiar o link.', 'erro');
    }
  };

  const handleBaixarPlaquinha = async (mesa: Mesa) => {
    if (!mesa.qrToken || ocupadoQualquer) return;
    setAcaoCard({ mesaId: mesa.id, tipo: 'png' });
    try {
      await baixarPlaquinhaPngMesa({
        nomeEstabelecimento,
        numeroMesa: mesa.numero,
        qrToken: mesa.qrToken
      });
      mostrarToast(`Plaquinha da Mesa ${String(mesa.numero).padStart(2, '0')} baixada.`);
    } catch (err) {
      mostrarToast(
        err instanceof Error ? err.message : 'Erro ao gerar imagem da plaquinha.',
        'erro'
      );
    } finally {
      setAcaoCard(null);
    }
  };

  const handleImprimirSelecionadas = async (lista: Mesa[], mesaIndividualId?: number) => {
    if (ocupadoQualquer) return;

    const validas = lista
      .filter((m): m is Mesa & { qrToken: string } => Boolean(m.qrToken))
      .map((m) => ({ numero: m.numero, qrToken: m.qrToken }));

    if (validas.length === 0) {
      mostrarToast('Nenhuma mesa com QR Code disponível para imprimir.', 'erro');
      return;
    }

    if (mesaIndividualId !== undefined) {
      setAcaoCard({ mesaId: mesaIndividualId, tipo: 'imprimir' });
    } else {
      setProcessandoGlobal('lote-imprimir');
    }

    try {
      await imprimirPlaquinhasMesas({
        nomeEstabelecimento,
        mesas: validas
      });
    } catch (err) {
      mostrarToast(
        err instanceof Error ? err.message : 'Erro ao abrir impressão das plaquinhas.',
        'erro'
      );
    } finally {
      setAcaoCard(null);
      setProcessandoGlobal(null);
    }
  };

  const handleAlternarStatusMesa = async (mesa: Mesa) => {
    if (ocupadoQualquer) return;
    setAcaoCard({ mesaId: mesa.id, tipo: 'status' });
    try {
      const proximoAtivo = !(mesa.qrAtivo ?? true);
      await alternarQrAtivoMesa(mesa.id, proximoAtivo);
      mostrarToast(
        `QR Code da Mesa ${String(mesa.numero).padStart(2, '0')} ${
          proximoAtivo ? 'ativado' : 'pausado'
        }.`
      );
    } catch (err) {
      mostrarToast(
        err instanceof Error ? err.message : 'Erro ao alterar status do QR Code.',
        'erro'
      );
    } finally {
      setAcaoCard(null);
    }
  };

  const handleAlternarTodas = async (ativo: boolean) => {
    if (ocupadoQualquer) return;
    setProcessandoGlobal(ativo ? 'lote-ativar' : 'lote-pausar');
    try {
      await alternarQrAtivoMesa(null, ativo);
      mostrarToast(ativo ? 'Todos os QR Codes ativados.' : 'Todos os QR Codes pausados.');
    } catch (err) {
      mostrarToast(
        err instanceof Error ? err.message : 'Erro ao atualizar QR Codes em lote.',
        'erro'
      );
    } finally {
      setProcessandoGlobal(null);
    }
  };

  const confirmarRegeneracao = async () => {
    if (!mesaParaRegenerar || ocupadoQualquer) return;
    const alvo = mesaParaRegenerar;
    setAcaoCard({ mesaId: alvo.id, tipo: 'status' });
    try {
      await regenerarQrMesa(alvo.id);
      setMesaParaRegenerar(null);
      mostrarToast(
        `Novo QR Code gerado para a Mesa ${String(alvo.numero).padStart(2, '0')}.`
      );
    } catch (err) {
      mostrarToast(
        err instanceof Error ? err.message : 'Erro ao regenerar QR Code.',
        'erro'
      );
    } finally {
      setAcaoCard(null);
    }
  };

  const numeroSelecionadoFmt = mesaSelecionada
    ? String(mesaSelecionada.numero).padStart(2, '0')
    : '';
  const qrAtivoSelecionado = mesaSelecionada ? mesaSelecionada.qrAtivo ?? true : true;
  const urlSelecionada = mesaSelecionada?.qrToken
    ? obterUrlCardapioMesa(mesaSelecionada.qrToken)
    : '';
  const imgSelecionada = mesaSelecionada?.qrToken
    ? imagensQr[mesaSelecionada.qrToken]
    : undefined;
  const carregandoStatusModal = Boolean(
    mesaSelecionada && acaoCard?.mesaId === mesaSelecionada.id && acaoCard.tipo === 'status'
  );
  const carregandoPngModal = Boolean(
    mesaSelecionada && acaoCard?.mesaId === mesaSelecionada.id && acaoCard.tipo === 'png'
  );
  const carregandoImprimirModal = Boolean(
    mesaSelecionada && acaoCard?.mesaId === mesaSelecionada.id && acaoCard.tipo === 'imprimir'
  );

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-slate-50 font-sans text-slate-900">
      <Header />

      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 w-full max-w-md flex justify-center pointer-events-none animate-qr-pop">
          <div
            className={`px-4 py-2.5 rounded-2xl shadow-lg border text-xs font-medium flex items-center gap-2 ${
              toast.tipo === 'sucesso'
                ? 'bg-slate-900 text-emerald-300 border-slate-800'
                : 'bg-rose-600 text-white border-rose-500'
            }`}
          >
            {toast.tipo === 'sucesso' ? (
              <LucideIcons.CheckCircle2 size={15} className="shrink-0" />
            ) : (
              <LucideIcons.AlertCircle size={15} className="shrink-0" />
            )}
            <span>{toast.mensagem}</span>
          </div>
        </div>
      )}

      <div className="pt-safe-20 md:pt-22 pb-safe-28 md:pb-12 md:pl-18">
        <main className="max-w-6xl mx-auto px-4 sm:px-6 space-y-5">
          {migracaoPendente && (
            <div className="rounded-3xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3">
              <LucideIcons.ShieldAlert size={20} className="text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 space-y-1">
                <p className="font-semibold text-sm">Ativação pendente no banco de dados</p>
                <p>
                  Aplique a migração{' '}
                  <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono">
                    frontend/supabase/migrations/20261203000001_qrcode_sem_pin.sql
                  </code>{' '}
                  no seu projeto Supabase para liberar os QR Codes diretos sem PIN.
                </p>
              </div>
            </div>
          )}

          {/* Barra superior enxuta: Busca, filtros e ações em lote */}
          <section className="bg-slate-100/75 border border-slate-200/60 rounded-4xl p-1.5">
            <div className="bg-white rounded-3xl border border-slate-200/60 p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 min-w-0">
                <div className="relative w-full sm:max-w-56">
                  <LucideIcons.Search
                    size={15}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    type="search"
                    inputMode="numeric"
                    value={buscaMesa}
                    onChange={(e) => setBuscaMesa(e.target.value)}
                    placeholder="Buscar nº..."
                    className="w-full h-9 pl-9 pr-8 rounded-full bg-slate-50 border border-slate-200/80 text-sm sm:text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-slate-400 outline-none transition-colors"
                  />
                  {buscaMesa && (
                    <button
                      type="button"
                      onClick={() => setBuscaMesa('')}
                      aria-label="Limpar busca"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full text-slate-400 hover:text-slate-700 flex items-center justify-center cursor-pointer"
                    >
                      <LucideIcons.X size={13} />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  <button
                    type="button"
                    onClick={() => setFiltroStatus('todas')}
                    className={`h-8 px-3 rounded-full text-xs font-medium whitespace-nowrap border transition-all duration-150 active:scale-95 cursor-pointer ${
                      filtroStatus === 'todas'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200/80 hover:bg-slate-50'
                    }`}
                  >
                    Todas ({mesasFisicas.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => setFiltroStatus('ativos')}
                    className={`h-8 px-3 rounded-full text-xs font-medium whitespace-nowrap border transition-all duration-150 active:scale-95 cursor-pointer ${
                      filtroStatus === 'ativos'
                        ? 'bg-emerald-800 text-white border-emerald-800'
                        : 'bg-white text-slate-600 border-slate-200/80 hover:bg-slate-50'
                    }`}
                  >
                    Ativos ({contagemAtivos})
                  </button>

                  <button
                    type="button"
                    onClick={() => setFiltroStatus('pausados')}
                    className={`h-8 px-3 rounded-full text-xs font-medium whitespace-nowrap border transition-all duration-150 active:scale-95 cursor-pointer ${
                      filtroStatus === 'pausados'
                        ? 'bg-slate-700 text-white border-slate-700'
                        : 'bg-white text-slate-600 border-slate-200/80 hover:bg-slate-50'
                    }`}
                  >
                    Pausados ({contagemPausados})
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={mesasComToken.length === 0 || ocupadoQualquer}
                  aria-busy={processandoGlobal === 'lote-imprimir'}
                  onClick={() => void handleImprimirSelecionadas(mesasFiltradas)}
                  className="h-9 px-4 rounded-full bg-emerald-800 hover:bg-emerald-900 active:scale-95 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 shadow-2xs cursor-pointer transition-all duration-150"
                >
                  {processandoGlobal === 'lote-imprimir' ? (
                    <LucideIcons.Loader2 size={14} className="animate-spin shrink-0" />
                  ) : (
                    <LucideIcons.Printer size={14} className="shrink-0" />
                  )}
                  <span>Imprimir A4</span>
                </button>

                <button
                  type="button"
                  disabled={ocupadoQualquer || migracaoPendente}
                  aria-busy={processandoGlobal === 'lote-ativar'}
                  onClick={() => void handleAlternarTodas(true)}
                  className="h-9 px-3.5 rounded-full bg-slate-50 hover:bg-slate-100 active:scale-95 disabled:opacity-50 border border-slate-200/80 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer transition-all duration-150"
                >
                  {processandoGlobal === 'lote-ativar' && (
                    <LucideIcons.Loader2 size={13} className="animate-spin shrink-0" />
                  )}
                  <span>Ativar todos</span>
                </button>

                <button
                  type="button"
                  disabled={ocupadoQualquer || migracaoPendente}
                  aria-busy={processandoGlobal === 'lote-pausar'}
                  onClick={() => void handleAlternarTodas(false)}
                  className="h-9 px-3.5 rounded-full bg-slate-50 hover:bg-slate-100 active:scale-95 disabled:opacity-50 border border-slate-200/80 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer transition-all duration-150"
                >
                  {processandoGlobal === 'lote-pausar' && (
                    <LucideIcons.Loader2 size={13} className="animate-spin shrink-0" />
                  )}
                  <span>Pausar todos</span>
                </button>
              </div>
            </div>
          </section>

          {/* Mapa em Grade de Guarda-Sóis Octogonais */}
          {mesasFiltradas.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200/80 p-8 text-center space-y-3 shadow-2xs">
              <LucideIcons.Umbrella size={26} className="mx-auto text-slate-400" />
              <p className="text-sm font-medium text-slate-700">Nenhum guarda-sol encontrado</p>
              {(buscaMesa || filtroStatus !== 'todas') && (
                <button
                  type="button"
                  onClick={() => {
                    setBuscaMesa('');
                    setFiltroStatus('todas');
                  }}
                  className="h-8 px-3.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
                >
                  Limpar filtros
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
              {mesasFiltradas.map((mesa) => {
                const numeroFmt = String(mesa.numero).padStart(2, '0');
                const qrAtivo = mesa.qrAtivo ?? true;
                const ocupado = mesa.status === 'ocupada';
                const selecionado = mesaSelecionadaId === mesa.id;

                return (
                  <button
                    key={mesa.id}
                    type="button"
                    onClick={() => setMesaSelecionadaId(mesa.id)}
                    aria-label={`Gerenciar QR Code do Guarda-Sol ${numeroFmt}`}
                    className={`relative aspect-square rounded-3xl p-2 sm:p-2.5 flex flex-col items-center justify-between border umbrella-tile hover:-translate-y-1 active:scale-90 cursor-pointer group select-none overflow-hidden ${
                      selecionado
                        ? 'bg-white border-emerald-500 ring-2 ring-emerald-600 shadow-md'
                        : qrAtivo
                          ? 'bg-white border-slate-200/90 hover:border-emerald-300 hover:shadow-md shadow-xs'
                          : 'bg-slate-50/90 border-slate-200/70 opacity-75 hover:opacity-100 hover:border-slate-300 shadow-2xs'
                    }`}
                  >
                    {/* Indicadores superiores discretos */}
                    <div className="w-full flex items-center justify-between px-0.5 relative z-10">
                      {ocupado ? (
                        <span
                          title="Mesa ocupada no momento"
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-xs font-medium leading-none"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                          <span className="hidden sm:inline">Em uso</span>
                        </span>
                      ) : (
                        <span />
                      )}

                      <span
                        title={qrAtivo ? 'QR Code ativo' : 'QR Code pausado'}
                        className={`w-2 h-2 rounded-full ${
                          qrAtivo ? 'bg-emerald-500' : 'bg-slate-300'
                        }`}
                      />
                    </div>

                    {/* Cúpula octogonal com número central */}
                    <div className="relative flex-1 w-full flex items-center justify-center">
                      <GuardaSolOctogono
                        variante={qrAtivo ? 'ativo' : 'pausado'}
                        selecionado={selecionado}
                      />
                      <div
                        className={`absolute w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-white/95 border shadow-2xs flex items-center justify-center transition-transform duration-200 group-hover:scale-105 ${
                          qrAtivo ? 'border-emerald-200/90' : 'border-slate-200'
                        }`}
                      >
                        <span
                          className={`text-base sm:text-lg font-bold tracking-tight tabular-nums leading-none ${
                            qrAtivo ? 'text-slate-900' : 'text-slate-400'
                          }`}
                        >
                          {numeroFmt}
                        </span>
                      </div>
                    </div>

                    {/* Rótulo de status inferior */}
                    <span
                      className={`text-xs font-semibold leading-none relative z-10 ${
                        qrAtivo ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {qrAtivo ? 'Ativo' : 'Pausado'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </main>
      </div>

      {/* Modal padronizado de gerenciamento do guarda-sol clicado */}
      <ModalBase
        aberto={Boolean(mesaSelecionada)}
        onFechar={() => setMesaSelecionadaId(null)}
        bloqueado={ocupadoQualquer || Boolean(mesaParaRegenerar)}
        tamanho="xs"
        zIndexClass="z-60"
        titulo={`Guarda-Sol ${numeroSelecionadoFmt}`}
        subtitulo={
          mesaSelecionada?.status === 'ocupada'
            ? 'Mesa ocupada no salão'
            : 'Mesa livre'
        }
        tomIcone="none"
        icone={
          <GuardaSolOctogono
            variante={qrAtivoSelecionado ? 'ativo' : 'pausado'}
            selecionado
            tamanho="mini"
          />
        }
        headerActions={
          mesasFiltradas.length > 1 && indiceSelecionado !== -1 ? (
            <>
              <button
                type="button"
                onClick={() => navegarMesaSelecionada(-1)}
                aria-label="Guarda-sol anterior"
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors active:scale-90 cursor-pointer"
              >
                <LucideIcons.ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={() => navegarMesaSelecionada(1)}
                aria-label="Próximo guarda-sol"
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors active:scale-90 cursor-pointer"
              >
                <LucideIcons.ChevronRight size={16} />
              </button>
            </>
          ) : undefined
        }
      >
        {mesaSelecionada && (
          <div className="space-y-3.5">
            {/* Controle direto de Ativar / Pausar */}
            <div
              className={`p-3 rounded-2xl border flex items-center justify-between gap-3 transition-colors ${
                qrAtivoSelecionado
                  ? 'bg-emerald-50/70 border-emerald-200/80'
                  : 'bg-slate-50 border-slate-200/80'
              }`}
            >
              <div className="min-w-0">
                <p
                  className={`text-xs font-bold ${
                    qrAtivoSelecionado ? 'text-emerald-900' : 'text-slate-700'
                  }`}
                >
                  {qrAtivoSelecionado ? 'QR Code Ativo' : 'QR Code Pausado'}
                </p>
                <p className="text-xs text-slate-500 truncate">
                  {qrAtivoSelecionado
                    ? 'Recebendo pedidos na mesa'
                    : 'Pedidos pelo QR bloqueados'}
                </p>
              </div>

              <button
                type="button"
                disabled={!mesaSelecionada.qrToken || ocupadoQualquer}
                aria-busy={carregandoStatusModal}
                onClick={() => void handleAlternarStatusMesa(mesaSelecionada)}
                className={`h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border cursor-pointer transition-all duration-150 active:scale-95 disabled:opacity-40 shrink-0 ${
                  qrAtivoSelecionado
                    ? 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700'
                    : 'bg-emerald-700 hover:bg-emerald-800 border-emerald-700 text-white shadow-xs'
                }`}
              >
                {carregandoStatusModal ? (
                  <LucideIcons.Loader2 size={13} className="animate-spin shrink-0" />
                ) : qrAtivoSelecionado ? (
                  <LucideIcons.Power size={13} className="shrink-0" />
                ) : (
                  <LucideIcons.Play size={13} className="shrink-0" />
                )}
                <span>{qrAtivoSelecionado ? 'Pausar' : 'Ativar'}</span>
              </button>
            </div>

            {/* Palco do QR Code com moldura de leitura */}
            <div className="relative flex items-center justify-center py-4 px-4 rounded-2xl bg-slate-50 border border-slate-200/70">
              <div className="relative p-2.5">
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-0 w-3.5 h-3.5 border-t-2 border-l-2 border-emerald-500 rounded-tl-md"
                />
                <span
                  aria-hidden="true"
                  className="absolute top-0 right-0 w-3.5 h-3.5 border-t-2 border-r-2 border-emerald-500 rounded-tr-md"
                />
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 w-3.5 h-3.5 border-b-2 border-l-2 border-emerald-500 rounded-bl-md"
                />
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 right-0 w-3.5 h-3.5 border-b-2 border-r-2 border-emerald-500 rounded-br-md"
                />

                {imgSelecionada ? (
                  <img
                    src={imgSelecionada}
                    alt={`QR Code Guarda-Sol ${numeroSelecionadoFmt}`}
                    className={`w-40 h-40 rounded-xl bg-white p-1.5 border border-slate-200/80 shadow-2xs transition-all duration-200 animate-qr-pop ${
                      qrAtivoSelecionado ? '' : 'opacity-45 grayscale'
                    }`}
                  />
                ) : (
                  <div className="w-40 h-40 rounded-xl bg-white border border-slate-200/80 flex items-center justify-center text-slate-400">
                    {mesaSelecionada.qrToken ? (
                      <LucideIcons.Loader2 size={26} className="animate-spin" />
                    ) : (
                      <LucideIcons.QrCode size={34} className="text-slate-300" />
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Ações de plaquinha e teste */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!mesaSelecionada.qrToken || ocupadoQualquer}
                aria-busy={carregandoPngModal}
                onClick={() => void handleBaixarPlaquinha(mesaSelecionada)}
                className="h-10 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 active:scale-95 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-150"
              >
                {carregandoPngModal ? (
                  <LucideIcons.Loader2 size={14} className="animate-spin shrink-0" />
                ) : (
                  <LucideIcons.Download size={14} className="shrink-0" />
                )}
                <span>Baixar PNG</span>
              </button>

              <button
                type="button"
                disabled={!mesaSelecionada.qrToken || ocupadoQualquer}
                aria-busy={carregandoImprimirModal}
                onClick={() =>
                  void handleImprimirSelecionadas([mesaSelecionada], mesaSelecionada.id)
                }
                className="h-10 px-3 rounded-xl bg-white hover:bg-slate-50 active:scale-95 disabled:opacity-40 border border-slate-200 text-slate-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-150"
              >
                {carregandoImprimirModal ? (
                  <LucideIcons.Loader2 size={14} className="animate-spin shrink-0" />
                ) : (
                  <LucideIcons.Printer size={14} className="shrink-0" />
                )}
                <span>Imprimir</span>
              </button>

              <button
                type="button"
                disabled={!mesaSelecionada.qrToken}
                onClick={() => void handleCopiarLink(mesaSelecionada)}
                className={`h-10 px-3 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all duration-150 active:scale-95 disabled:opacity-40 ${
                  linkCopiadoId === mesaSelecionada.id
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-slate-50 hover:bg-slate-100 border-slate-200/80 text-slate-700'
                }`}
              >
                {linkCopiadoId === mesaSelecionada.id ? (
                  <LucideIcons.CopyCheck size={14} className="text-emerald-700 shrink-0" />
                ) : (
                  <LucideIcons.Copy size={14} className="shrink-0" />
                )}
                <span>{linkCopiadoId === mesaSelecionada.id ? 'Copiado!' : 'Copiar link'}</span>
              </button>

              <a
                href={urlSelecionada || '#'}
                target="_blank"
                rel="noopener noreferrer"
                aria-disabled={!urlSelecionada}
                onClick={(e) => {
                  if (!urlSelecionada) e.preventDefault();
                }}
                className={`h-10 px-3 rounded-xl border border-slate-200/80 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-all duration-150 active:scale-95 ${
                  urlSelecionada
                    ? 'bg-slate-50 hover:bg-slate-100 text-slate-700'
                    : 'bg-slate-50 text-slate-300 pointer-events-none'
                }`}
              >
                <LucideIcons.ExternalLink size={14} className="shrink-0" />
                <span>Testar cardápio</span>
              </a>
            </div>

            <button
              type="button"
              disabled={!mesaSelecionada.qrToken || ocupadoQualquer}
              onClick={() => setMesaParaRegenerar(mesaSelecionada)}
              className="w-full py-2 rounded-xl text-xs font-medium text-slate-400 hover:text-rose-600 hover:bg-rose-50/70 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-40"
            >
              <LucideIcons.RefreshCw size={13} />
              <span>Gerar novo código QR (invalidar antigo)</span>
            </button>
          </div>
        )}
      </ModalBase>

      <ModalConfirmacao
        aberto={Boolean(mesaParaRegenerar)}
        titulo={`Regenerar QR do Guarda-Sol ${String(mesaParaRegenerar?.numero ?? '').padStart(2, '0')}?`}
        descricao="A plaquinha física antiga deixará de funcionar imediatamente e qualquer comanda vinculada por QR nesta mesa precisará escanear o novo código."
        textoConfirmar="Gerar novo QR Code"
        textoCancelar="Cancelar"
        tipo="aviso"
        carregando={Boolean(
          mesaParaRegenerar &&
            acaoCard?.mesaId === mesaParaRegenerar.id &&
            acaoCard.tipo === 'status'
        )}
        onConfirmar={confirmarRegeneracao}
        onCancelar={() => setMesaParaRegenerar(null)}
      />
    </div>
  );
}
