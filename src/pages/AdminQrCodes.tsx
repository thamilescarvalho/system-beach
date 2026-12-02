// src/pages/AdminQrCodes.tsx
import { useEffect, useMemo, useState } from 'react';
import { Header } from '../components/Header';
import { ModalConfirmacao } from '../components/ModalConfirmacao';
import { NOME_PADRAO_SISTEMA, useAppContext } from '../context/AppContext';
import type { Mesa, ModoSegurancaQr } from '../types';
import { ehComandaAvulsa } from '../utils/comandasUtils';
import {
  baixarPlaquinhaPngMesa,
  gerarDataUrlQrCode,
  imprimirPlaquinhasMesas,
  obterUrlCardapioMesa
} from '../utils/qrcodeMesa';
import * as LucideIcons from '../utils/lucideIcons';

export function AdminQrCodes() {
  const {
    mesas,
    dadosEmpresa,
    regenerarQrMesa,
    alternarQrAtivoMesa,
    atualizarModoSegurancaQr
  } = useAppContext();

  const [buscaMesa, setBuscaMesa] = useState<string>('');
  const [imagensQr, setImagensQr] = useState<Record<string, string>>({});
  const [linkCopiadoId, setLinkCopiadoId] = useState<number | null>(null);
  const [processandoId, setProcessandoId] = useState<number | 'lote' | 'seguranca' | null>(null);
  const [mesaParaRegenerar, setMesaParaRegenerar] = useState<Mesa | null>(null);
  const [toast, setToast] = useState<{ mensagem: string; tipo: 'sucesso' | 'erro' } | null>(null);

  const mostrarToast = (mensagem: string, tipo: 'sucesso' | 'erro' = 'sucesso') => {
    setToast({ mensagem, tipo });
    window.setTimeout(() => setToast(null), 3500);
  };

  const nomeEstabelecimento =
    dadosEmpresa?.nome_exibicao?.trim() ||
    dadosEmpresa?.nome_fantasia?.trim() ||
    NOME_PADRAO_SISTEMA;

  const modoSegurancaAtual: ModoSegurancaQr =
    dadosEmpresa?.qr_modo_seguranca === 'codigo_mesa' ? 'codigo_mesa' : 'aberto';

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

  const mesasFiltradas = useMemo(() => {
    const termo = buscaMesa.replace(/\D/g, '');
    if (!termo) return mesasFisicas;
    return mesasFisicas.filter((m) => String(m.numero).includes(termo));
  }, [mesasFisicas, buscaMesa]);

  useEffect(() => {
    let ativo = true;
    const pendentes = mesasComToken.filter((m) => m.qrToken && !imagensQr[m.qrToken]);
    if (pendentes.length === 0) return;

    void Promise.all(
      pendentes.map(async (mesa) => {
        if (!mesa.qrToken) return null;
        const url = obterUrlCardapioMesa(mesa.qrToken);
        const dataUrl = await gerarDataUrlQrCode(url, 320);
        return [mesa.qrToken, dataUrl] as const;
      })
    ).then((pares) => {
      if (!ativo) return;
      setImagensQr((prev) => {
        const proximo = { ...prev };
        pares.forEach((par) => {
          if (par) proximo[par[0]] = par[1];
        });
        return proximo;
      });
    });

    return () => {
      ativo = false;
    };
  }, [mesasComToken, imagensQr]);

  const handleAlterarModoSeguranca = async (modo: ModoSegurancaQr) => {
    if (modo === modoSegurancaAtual || processandoId) return;
    setProcessandoId('seguranca');
    try {
      await atualizarModoSegurancaQr(modo);
      mostrarToast(
        modo === 'codigo_mesa'
          ? 'Modo seguro ativado: código de 4 dígitos exigido na mesa.'
          : 'Abertura livre ativada para o cardápio por QR Code.'
      );
    } catch (err) {
      mostrarToast(
        err instanceof Error ? err.message : 'Erro ao salvar modo de segurança.',
        'erro'
      );
    } finally {
      setProcessandoId(null);
    }
  };

  const handleCopiarLink = async (mesa: Mesa) => {
    if (!mesa.qrToken) return;
    try {
      await navigator.clipboard.writeText(obterUrlCardapioMesa(mesa.qrToken));
      setLinkCopiadoId(mesa.id);
      window.setTimeout(() => setLinkCopiadoId((atual) => (atual === mesa.id ? null : atual)), 2000);
      mostrarToast(`Link da Mesa ${String(mesa.numero).padStart(2, '0')} copiado.`);
    } catch {
      mostrarToast('Não foi possível copiar o link.', 'erro');
    }
  };

  const handleBaixarPlaquinha = async (mesa: Mesa) => {
    if (!mesa.qrToken) return;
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
    }
  };

  const handleImprimirSelecionadas = async (lista: Mesa[]) => {
    const validas = lista
      .filter((m): m is Mesa & { qrToken: string } => Boolean(m.qrToken))
      .map((m) => ({ numero: m.numero, qrToken: m.qrToken }));

    if (validas.length === 0) {
      mostrarToast('Nenhuma mesa com QR Code disponível para imprimir.', 'erro');
      return;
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
    }
  };

  const handleAlternarStatusMesa = async (mesa: Mesa) => {
    if (processandoId) return;
    setProcessandoId(mesa.id);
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
      setProcessandoId(null);
    }
  };

  const handleAlternarTodas = async (ativo: boolean) => {
    if (processandoId) return;
    setProcessandoId('lote');
    try {
      await alternarQrAtivoMesa(null, ativo);
      mostrarToast(ativo ? 'Todos os QR Codes ativados.' : 'Todos os QR Codes pausados.');
    } catch (err) {
      mostrarToast(
        err instanceof Error ? err.message : 'Erro ao atualizar QR Codes em lote.',
        'erro'
      );
    } finally {
      setProcessandoId(null);
    }
  };

  const confirmarRegeneracao = async () => {
    if (!mesaParaRegenerar) return;
    const alvo = mesaParaRegenerar;
    setProcessandoId(alvo.id);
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
      setProcessandoId(null);
    }
  };

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-slate-100/70 font-sans text-slate-900">
      <Header />

      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 w-full max-w-md flex justify-center pointer-events-none">
          <div
            className={`px-4 py-2.5 rounded-full shadow-lg border text-xs font-medium flex items-center gap-2 ${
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

      <div className="pt-20 md:pt-22 pb-24 md:pb-12 md:pl-18">
        <main className="max-w-6xl mx-auto px-4 sm:px-6 space-y-4">
          {migracaoPendente && (
            <div className="rounded-3xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3">
              <LucideIcons.ShieldAlert size={20} className="text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 space-y-1">
                <p className="font-semibold text-sm">Ativação pendente no banco de dados</p>
                <p>
                  Aplique a migração{' '}
                  <code className="px-1.5 py-0.5 rounded bg-amber-100 font-mono">
                    frontend/supabase/migrations/20261202000001_qrcode_autoatendimento.sql
                  </code>{' '}
                  no seu projeto Supabase para gerar os tokens exclusivos de cada mesa e liberar o cardápio público.
                </p>
              </div>
            </div>
          )}

          {/* Barra superior de segurança e ações em lote */}
          <section className="bg-white rounded-3xl border border-slate-200/80 shadow-2xs p-4 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Política de abertura por QR Code
                </p>
                <div className="inline-flex flex-wrap gap-1.5 p-1 rounded-2xl bg-slate-100 border border-slate-200/70">
                  <button
                    type="button"
                    disabled={processandoId === 'seguranca' || migracaoPendente}
                    onClick={() => void handleAlterarModoSeguranca('aberto')}
                    className={`h-9 px-3.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                      modoSegurancaAtual === 'aberto'
                        ? 'bg-white text-emerald-800 shadow-2xs border border-emerald-200/70'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LucideIcons.Unlock size={13} />
                    <span>Abertura livre</span>
                  </button>
                  <button
                    type="button"
                    disabled={processandoId === 'seguranca' || migracaoPendente}
                    onClick={() => void handleAlterarModoSeguranca('codigo_mesa')}
                    className={`h-9 px-3.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                      modoSegurancaAtual === 'codigo_mesa'
                        ? 'bg-white text-emerald-800 shadow-2xs border border-emerald-200/70'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LucideIcons.Lock size={13} />
                    <span>Exigir código de 4 dígitos</span>
                  </button>
                </div>
                <p className="text-xs text-slate-500">
                  {modoSegurancaAtual === 'aberto'
                    ? 'Clientes podem abrir sua comanda individual direto pelo QR. Entrar em comanda já aberta de terceiros continua exigindo o PIN de 4 dígitos.'
                    : 'Somente após o garçom abrir a mesa e informar o PIN de 4 dígitos o cliente consegue enviar pedidos.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={mesasComToken.length === 0}
                  onClick={() => void handleImprimirSelecionadas(mesasFiltradas)}
                  className="h-10 px-4 rounded-full bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 shadow-2xs cursor-pointer transition-colors"
                >
                  <LucideIcons.Printer size={14} />
                  <span>Imprimir todas (A4)</span>
                </button>
                <button
                  type="button"
                  disabled={processandoId === 'lote' || migracaoPendente}
                  onClick={() => void handleAlternarTodas(true)}
                  className="h-10 px-3.5 rounded-full bg-white hover:bg-slate-50 disabled:opacity-50 border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer transition-colors"
                >
                  Ativar todos
                </button>
                <button
                  type="button"
                  disabled={processandoId === 'lote' || migracaoPendente}
                  onClick={() => void handleAlternarTodas(false)}
                  className="h-10 px-3.5 rounded-full bg-white hover:bg-slate-50 disabled:opacity-50 border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer transition-colors"
                >
                  Pausar todos
                </button>
              </div>
            </div>

            <div className="relative max-w-xs">
              <LucideIcons.Search
                size={15}
                className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
              />
              <input
                type="search"
                inputMode="numeric"
                value={buscaMesa}
                onChange={(e) => setBuscaMesa(e.target.value)}
                placeholder="Filtrar por nº da mesa..."
                className="w-full h-9 pl-9 pr-3 rounded-full bg-slate-50 border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:bg-white focus:border-slate-400 outline-none"
              />
            </div>
          </section>

          {/* Grade de plaquinhas por mesa */}
          {mesasFiltradas.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200/80 p-8 text-center space-y-2">
              <LucideIcons.Umbrella size={26} className="mx-auto text-slate-400" />
              <p className="text-sm font-medium text-slate-700">Nenhuma mesa encontrada</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {mesasFiltradas.map((mesa) => {
                const numeroFmt = String(mesa.numero).padStart(2, '0');
                const qrAtivo = mesa.qrAtivo ?? true;
                const urlMesa = mesa.qrToken ? obterUrlCardapioMesa(mesa.qrToken) : '';
                const imgQr = mesa.qrToken ? imagensQr[mesa.qrToken] : undefined;
                const ocupado = mesa.status === 'ocupada';

                return (
                  <article
                    key={mesa.id}
                    className="bg-white rounded-3xl border border-slate-200/80 shadow-2xs p-4 flex flex-col justify-between gap-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="text-sm font-semibold text-slate-900">
                          Mesa / Guarda-Sol {numeroFmt}
                        </h2>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-medium border ${
                              qrAtivo
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-500 border-slate-200'
                            }`}
                          >
                            {qrAtivo ? 'QR Ativo' : 'QR Pausado'}
                          </span>
                          {ocupado && mesa.codigoMesa && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold tabular-nums">
                              PIN {mesa.codigoMesa}
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!mesa.qrToken || processandoId === mesa.id}
                        onClick={() => void handleAlternarStatusMesa(mesa)}
                        title={qrAtivo ? 'Pausar pedidos via QR' : 'Reativar pedidos via QR'}
                        className={`h-8 px-2.5 rounded-full text-xs font-medium border cursor-pointer transition-colors disabled:opacity-40 ${
                          qrAtivo
                            ? 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                            : 'bg-emerald-700 border-emerald-700 text-white hover:bg-emerald-800'
                        }`}
                      >
                        {qrAtivo ? 'Pausar' : 'Ativar'}
                      </button>
                    </div>

                    <div className="flex items-center justify-center p-3 rounded-2xl bg-slate-50 border border-slate-200/70">
                      {imgQr ? (
                        <img
                          src={imgQr}
                          alt={`QR Code Mesa ${numeroFmt}`}
                          className={`w-40 h-40 rounded-xl bg-white p-1.5 border border-slate-200/80 ${
                            qrAtivo ? '' : 'opacity-45 grayscale'
                          }`}
                        />
                      ) : (
                        <div className="w-40 h-40 rounded-xl bg-white border border-slate-200/80 flex items-center justify-center text-slate-300">
                          <LucideIcons.QrCode size={42} />
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={!mesa.qrToken}
                        onClick={() => void handleBaixarPlaquinha(mesa)}
                        className="h-9 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <LucideIcons.Download size={13} />
                        <span>Baixar PNG</span>
                      </button>

                      <button
                        type="button"
                        disabled={!mesa.qrToken}
                        onClick={() => void handleImprimirSelecionadas([mesa])}
                        className="h-9 px-3 rounded-xl bg-white hover:bg-slate-50 disabled:opacity-40 border border-slate-200 text-slate-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <LucideIcons.Printer size={13} />
                        <span>Imprimir</span>
                      </button>

                      <button
                        type="button"
                        disabled={!mesa.qrToken}
                        onClick={() => void handleCopiarLink(mesa)}
                        className="h-9 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 disabled:opacity-40 border border-slate-200/80 text-slate-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        {linkCopiadoId === mesa.id ? (
                          <LucideIcons.CopyCheck size={13} className="text-emerald-700" />
                        ) : (
                          <LucideIcons.Copy size={13} />
                        )}
                        <span>{linkCopiadoId === mesa.id ? 'Copiado' : 'Copiar link'}</span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        <a
                          href={urlMesa || '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-disabled={!urlMesa}
                          onClick={(e) => {
                            if (!urlMesa) e.preventDefault();
                          }}
                          title="Abrir cardápio da mesa em nova aba"
                          className={`flex-1 h-9 px-2.5 rounded-xl border border-slate-200/80 text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors ${
                            urlMesa
                              ? 'bg-slate-50 hover:bg-slate-100 text-slate-700'
                              : 'bg-slate-50 text-slate-300 pointer-events-none'
                          }`}
                        >
                          <LucideIcons.ExternalLink size={13} />
                          <span>Testar</span>
                        </a>

                        <button
                          type="button"
                          disabled={!mesa.qrToken || processandoId === mesa.id}
                          onClick={() => setMesaParaRegenerar(mesa)}
                          title="Gerar novo QR Code e invalidar a plaquinha antiga"
                          aria-label={`Regenerar QR Code Mesa ${numeroFmt}`}
                          className="w-9 h-9 rounded-xl bg-white hover:bg-rose-50 disabled:opacity-40 border border-slate-200/80 hover:border-rose-200 text-slate-500 hover:text-rose-600 flex items-center justify-center cursor-pointer transition-colors shrink-0"
                        >
                          <LucideIcons.RefreshCw size={13} />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </main>
      </div>

      <ModalConfirmacao
        aberto={Boolean(mesaParaRegenerar)}
        titulo={`Regenerar QR da Mesa ${String(mesaParaRegenerar?.numero ?? '').padStart(2, '0')}?`}
        descricao="A plaquinha física antiga deixará de funcionar imediatamente e qualquer comanda vinculada por QR nesta mesa precisará escanear o novo código."
        textoConfirmar="Gerar novo QR Code"
        textoCancelar="Cancelar"
        tipo="aviso"
        carregando={Boolean(mesaParaRegenerar && processandoId === mesaParaRegenerar.id)}
        onConfirmar={confirmarRegeneracao}
        onCancelar={() => setMesaParaRegenerar(null)}
      />
    </div>
  );
}
