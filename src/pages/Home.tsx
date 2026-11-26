// src/pages/Home.tsx
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as LucideIcons from '../utils/lucideIcons';
import { Header } from '../components/Header';
import { AvatarUsuario } from '../components/AvatarUsuario';
import { BannerCookies } from '../components/BannerCookies';
import { formatarIdentificacaoLocal } from '../utils/comandasUtils';
import { useAppContext } from '../context/AppContext';
import { solicitarAberturaPreferenciasCookies } from '../utils/consentimentoCookies';
import { podeAcessarMesa, temPermissaoModulo } from '../utils/permissoes';
import { obterDataLocalYYYYMMDD } from '../components/financeiro/financeiroUtils';

interface PedidoProntoResumo {
  numeroMesa: number;
  nomeCliente: string;
  quantidadeItensProntos: number;
  descricaoCurta: string;
}

export function Home() {
  const navigate = useNavigate();
  const { garcomLogado, mesas, historicoVendas, moduloContratado } = useAppContext();
  const podeMesas = temPermissaoModulo(garcomLogado, 'mesas');
  const podeCozinha = temPermissaoModulo(garcomLogado, 'cozinha');
  const podeCaixa = temPermissaoModulo(garcomLogado, 'caixa');
  const podeVerTodasVendas =
    garcomLogado?.cargo === 'admin' ||
    garcomLogado?.cargo === 'super_admin' ||
    (moduloContratado('financeiro') && temPermissaoModulo(garcomLogado, 'financeiro'));
  const [alertaMesaBloqueada, setAlertaMesaBloqueada] = useState<string | null>(null);

  useEffect(() => {
    if (!alertaMesaBloqueada) return;
    const timer = setTimeout(() => setAlertaMesaBloqueada(null), 4000);
    return () => clearTimeout(timer);
  }, [alertaMesaBloqueada]);

  const primeiroNome = useMemo(() => {
    const raw = garcomLogado?.nome ? garcomLogado.nome.trim().split(/\s+/)[0] : '';
    if (!raw) return 'Colaborador';
    return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
  }, [garcomLogado]);

  // Métricas de Guarda-sóis (exibe o total real da operação)
  const mesasOcupadas = useMemo(
    () => mesas.filter((m) => m.status === 'ocupada'),
    [mesas]
  );

  // Métricas
  const {
    totalPedidosProntos,
    listaMesasComPedidosProntos
  } = useMemo(() => {
    let emPreparo = 0;
    let prontos = 0;
    const resumoProntos: PedidoProntoResumo[] = [];

    mesasOcupadas.forEach((mesa) => {
      if (!Array.isArray(mesa.itens)) return;

      const itensPendentes = mesa.itens.filter(
        (i) => i.statusCozinha === 'pendente' || i.statusCozinha === 'preparo'
      );
      const itensProntos = mesa.itens.filter((i) => i.statusCozinha === 'pronto');

      if (itensPendentes.length > 0) {
        emPreparo += itensPendentes.reduce((acc, item) => acc + item.quantidade, 0);
      }

      if (itensProntos.length > 0) {
        const qtdProntaMesa = itensProntos.reduce((acc, item) => acc + item.quantidade, 0);
        prontos += qtdProntaMesa;
        const primeiroItem = itensProntos[0];
        resumoProntos.push({
          numeroMesa: mesa.numero,
          nomeCliente: mesa.nomeCliente || '',
          quantidadeItensProntos: qtdProntaMesa,
          descricaoCurta: `${primeiroItem.quantidade}x ${primeiroItem.produto.nome.toUpperCase()}${
            itensProntos.length > 1 ? ` e +${itensProntos.length - 1}` : ''
          }`
        });
      }
    });

    return {
      totalPedidosEmPreparo: emPreparo,
      totalPedidosProntos: prontos,
      listaMesasComPedidosProntos: resumoProntos
    };
  }, [mesasOcupadas]);

  // Vendas concluídas hoje (Caixa)
  const resumoCaixaHoje = useMemo(() => {
    const dataHoje = obterDataLocalYYYYMMDD();
    const vendasHoje = historicoVendas.filter((v) => {
      if (v.status === 'cancelada') return false;
      if (obterDataLocalYYYYMMDD(v.dataFechamento) !== dataHoje) return false;
      if (!podeVerTodasVendas && v.garcomNome !== garcomLogado?.nome) return false;
      return true;
    });
    const totalFaturado = vendasHoje.reduce((acc, v) => acc + v.total, 0);
    return {
      quantidade: vendasHoje.length,
      total: totalFaturado
    };
  }, [historicoVendas, podeVerTodasVendas, garcomLogado?.nome]);

  const formatarMoeda = (valor: number) =>
    valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  const handleClickPedidosProntos = () => {
    if (podeMesas && listaMesasComPedidosProntos.length === 1) {
      const mesaAlvo = mesasOcupadas.find(
        (m) => m.numero === listaMesasComPedidosProntos[0].numeroMesa
      );
      if (mesaAlvo && podeAcessarMesa(garcomLogado, mesaAlvo)) {
        navigate(`/comanda/${mesaAlvo.numero}`);
        return;
      }
    }
    if (podeCozinha) {
      navigate('/cozinha');
    } else if (podeMesas) {
      navigate('/mesas');
    }
  };

  return (
    <div className="min-h-dvh bg-slate-200/40 font-sans flex flex-col justify-between relative antialiased text-slate-800 overflow-x-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-1/2 -translate-x-1/2 w-full max-w-4xl h-64 bg-radial from-slate-200/55 to-transparent blur-2xl"
      />

      {/* HEADER */}
      <Header />

      {/* CONTEÚDO PRINCIPAL */}
      <div className="flex-1 w-full pt-22 pb-8 md:pt-24 md:pl-18 relative z-10">
        <main className="w-full max-w-6xl mx-auto px-4 sm:px-6 md:px-8 lg:px-10">
          {/* CARD DE BOAS-VINDAS  */}
          <section className="w-full max-w-4xl mx-auto bg-white border border-slate-200/90 rounded-4xl p-3 sm:p-5 mb-6 shadow-xs">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="relative shrink-0">
                  <AvatarUsuario
                    avatar={garcomLogado?.avatar || '👋'}
                    nome={garcomLogado?.nome}
                    className="w-11 h-11 rounded-full bg-slate-100 border border-slate-200/90 shadow-inner"
                    emojiClassName="text-xl"
                    fallbackEmoji="👋"
                  />
                  <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-green-500 border-2 border-white" />
                </div>

                <div className="min-w-0">
                  <h1 className="text-base uppercase sm:text-lg font-medium text-slate-600 tracking-tight truncate">
                    Olá, {primeiroNome}!
                  </h1>
                  <p className="text-xs text-slate-400 truncate">
                    {mesasOcupadas.length === 0
                      ? 'Todas as mesas estão livres agora'
                      : mesasOcupadas.length === 1
                        ? '1 em atendimento'
                        : `${mesasOcupadas.length} em atendimento`}
                  </p>
                </div>
              </div>

              {podeMesas ? (
                <button
                  type="button"
                  onClick={() => navigate('/mesas')}
                  className="h-7 px-3 rounded-full bg-yellow-600 uppercase hover:bg-yellow-800 tracking-wider text-xs font-medium text-white shadow-xs hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 active:scale-95 transition-all duration-200 flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <LucideIcons.Umbrella size={14} strokeWidth={2} className="text-amber-100" />
                  <span>Mesas</span>
                </button>
              ) : podeCozinha ? (
                <button
                  type="button"
                  onClick={() => navigate('/cozinha')}
                  className="h-7 px-3 rounded-full bg-emerald-700 uppercase hover:bg-emerald-800 tracking-wider text-xs font-medium text-white shadow-xs hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 active:scale-95 transition-all duration-200 flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <LucideIcons.UtensilsCrossed size={14} strokeWidth={2} className="text-emerald-100" />
                  <span>Bar/Cozinha</span>
                </button>
              ) : null}
            </div>
          </section>

          {/* GRID LADO A LADO NO DESKTOP: RESUMO DA OPERAÇÃO AGORA + ÀS COMANDAS ABERTAS */}
          <div className="w-full max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
            {/* COLUNA ESQUERDA: RESUMO DA OPERAÇÃO AGORA */}
            <div className="w-full">
              <div className="flex items-center justify-between px-2 mb-2.5">
                <h2 className="text-xs font-medium uppercase tracking-wider text-slate-400">
                  Resumo da operação agora
                </h2>
              </div>

              <section className="bg-slate-200/90 border border-slate-200/90 rounded-3xl p-4 space-y-2 shadow-inner">
                {/* 1. Mesas Ocupadas */}
                {podeMesas && (
                  <button
                    type="button"
                    onClick={() => navigate('/mesas')}
                    className="group w-full flex items-center justify-between px-3.5 py-2 rounded-4xl bg-white hover:bg-white border border-slate-200/60 hover:border-slate-300/80 shadow-2xs hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99] transition-all duration-200 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-slate-50 border border-slate-200/80 text-slate-600 shadow-2xs flex items-center justify-center shrink-0">
                        <LucideIcons.Umbrella size={17} strokeWidth={1.9} />
                      </div>
                      <p className="text-[14px] tracking-wider font-sans text-slate-800 truncate uppercase">
                        {mesasOcupadas.length === 1
                          ? '1 mesa ocupada'
                          : `${mesasOcupadas.length} mesas ocupadas`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 pl-2">
                      <span className="text-xs text-slate-400 hidden sm:inline">Ver mapa</span>
                      <LucideIcons.ChevronRight
                        size={16}
                        strokeWidth={1.8}
                        className="text-slate-400 group-hover:text-slate-700 group-hover:translate-x-0.5 transition-all"
                      />
                    </div>
                  </button>
                )}

                {/* 3. Pedidos Prontos */}
                {(podeCozinha || podeMesas) && (
                  <button
                    type="button"
                    onClick={handleClickPedidosProntos}
                    className={`group w-full flex items-center justify-between px-3.5 py-2.5 rounded-4xl border shadow-2xs hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99] transition-all duration-200 text-left cursor-pointer ${
                      totalPedidosProntos > 0
                        ? 'bg-white hover:bg-green-100 border-green-300/90'
                        : 'bg-white hover:bg-white border-slate-200/60 hover:border-slate-300/80'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 shadow-2xs ${
                          totalPedidosProntos > 0
                            ? 'bg-green-50 text-green-400 border border-green-400'
                            : 'bg-slate-50 border border-slate-200/70 text-slate-600'
                        }`}
                      >
                        <LucideIcons.BellRing
                          size={17}
                          strokeWidth={1.9}
                          className={totalPedidosProntos > 0 ? 'animate-bounce' : ''}
                        />
                      </div>
                      <p className="text-[14px] tracking-wider font-sans text-slate-800 truncate uppercase">
                        {totalPedidosProntos === 1
                          ? '1 pedido pronto'
                          : `${totalPedidosProntos} pedidos prontos`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 pl-2">
                      {totalPedidosProntos > 0 ? (
                        <span className="px-2.5 py-0.5 uppercase tracking-wider rounded-full bg-green-500 text-white text-[10px] font-sans">
                          Servir
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400 hidden sm:inline">Retirar</span>
                      )}
                      <LucideIcons.ChevronRight
                        size={16}
                        strokeWidth={1.8}
                        className="text-slate-400 group-hover:text-slate-700 group-hover:translate-x-0.5 transition-all"
                      />
                    </div>
                  </button>
                )}

                {/* 5. Resumo do Caixa do Dia */}
                {podeCaixa && (
                  <button
                    type="button"
                    onClick={() => navigate('/painel')}
                    className="group w-full flex items-center justify-between px-3.5 py-2.5 rounded-4xl bg-white hover:bg-white border border-slate-200/60 hover:border-slate-300/80 shadow-2xs hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99] transition-all duration-200 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-slate-50 border border-slate-200/80 text-slate-700 shadow-2xs flex items-center justify-center shrink-0">
                        <LucideIcons.Wallet size={17} strokeWidth={1.9} />
                      </div>
                      <p className="text-[14px] tracking-wider font-sans text-slate-800 truncate uppercase">
                        {resumoCaixaHoje.quantidade === 1
                          ? '1  fechada hoje'
                          : `${resumoCaixaHoje.quantidade} fechadas hoje`}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 pl-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-50 border border-slate-200/70 text-slate-700 text-xs font-sans tabular-nums">
                        {formatarMoeda(resumoCaixaHoje.total)}
                      </span>
                      <LucideIcons.ChevronRight
                        size={16}
                        strokeWidth={1.8}
                        className="text-slate-400 group-hover:text-slate-700 group-hover:translate-x-0.5 transition-all"
                      />
                    </div>
                  </button>
                )}
              </section>
            </div>

            {/* COMANDAS ABERTAS */}
            {podeMesas && (
              <div className="w-full">
                <div className="flex items-center justify-between px-2 mb-2.5">
                  <h3 className="text-xs font-medium uppercase tracking-wider text-slate-400">
                    Comandas abertas ({mesasOcupadas.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => navigate('/mesas')}
                    className="text-xs font-medium text-slate-500 hover:text-slate-800 inline-flex items-center gap-0.5 transition-colors cursor-pointer"
                  >
                    <span>Ver todas</span>
                    <LucideIcons.ChevronRight size={13} strokeWidth={1.8} />
                  </button>
                </div>

                <section className="bg-slate-200/80 border border-slate-200/90 rounded-3xl p-3 shadow-inner">
                  {mesasOcupadas.length === 0 ? (
                    <div className="px-4 py-8 rounded-3xl bg-white/85 border border-dashed border-slate-200 flex flex-col items-center justify-center text-center gap-2">
                      <div className="w-9 h-9 rounded-full bg-slate-100 border border-slate-200/80 text-slate-400 flex items-center justify-center">
                        <LucideIcons.Umbrella size={17} strokeWidth={1.8} />
                      </div>
                      <p className="text-xs text-slate-400">Nenhuma comanda aberta agora</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                      {mesasOcupadas.map((mesa) => {
                        const bloqueada = !podeAcessarMesa(garcomLogado, mesa);
                        const totalParcial = (mesa.itens || []).reduce(
                          (acc, item) => acc + item.produto.preco * item.quantidade,
                          0
                        );
                        const qtdProntos = (mesa.itens || []).filter(
                          (i) => i.statusCozinha === 'pronto'
                        ).length;

                        return (
                          <button
                            key={mesa.id}
                            type="button"
                            title={
                              bloqueada
                                ? mesa.garcomNome
                                  ? `Em atendimento por ${mesa.garcomNome}`
                                  : 'Atendido por outro garçom'
                                : undefined
                            }
                            onClick={() => {
                              if (bloqueada) {
                                if (navigator.vibrate) navigator.vibrate([50, 50, 50]);
                                setAlertaMesaBloqueada(
                                  mesa.garcomNome
                                    ? `Este guarda-sol está sendo atendido por ${mesa.garcomNome}.`
                                    : 'Este guarda-sol está sendo atendido por outro garçom.'
                                );
                                return;
                              }
                              navigate(`/comanda/${mesa.numero}`);
                            }}
                            className={`group relative aspect-square rounded-3xl p-2.5 sm:p-3 flex flex-col justify-between text-left overflow-hidden border transition-all duration-300 ease-out active:scale-95 cursor-pointer ${
                              bloqueada
                                ? 'bg-slate-50/90 border-slate-200/80 opacity-80 hover:border-slate-300 shadow-2xs'
                                : qtdProntos > 0
                                  ? 'bg-linear-to-b from-white via-amber-50/30 to-amber-50/70 border-amber-300/90 ring-1 ring-white/90 shadow-xs hover:shadow-md hover:-translate-y-1 active:translate-y-0 hover:border-amber-400'
                                  : 'bg-linear-to-b from-white via-white to-slate-50/90 border-slate-200/90 ring-1 ring-white/80 shadow-xs hover:shadow-md hover:-translate-y-1 active:translate-y-0 hover:border-slate-300'
                            }`}
                          >
                            {/* Brilho especular 3D superior */}
                            <div
                              aria-hidden="true"
                              className="pointer-events-none absolute inset-x-3 top-0 h-px bg-linear-to-r from-transparent via-white to-transparent"
                            />

                            {/* Topo do quadrado: Número da mesa/comanda + indicador */}
                            <div className="flex items-center justify-between gap-1 w-full">
                              <span
                                className={`min-w-7 h-7 sm:min-w-8 sm:h-8 px-1.5 rounded-2xl border shadow-2xs flex items-center justify-center text-[11px] sm:text-xs font-semibold tabular-nums transition-colors duration-200 shrink-0 ${
                                  bloqueada
                                    ? 'bg-slate-200/70 border-slate-200 text-slate-500'
                                    : 'bg-slate-100 border-slate-200/80 text-slate-700 group-hover:bg-emerald-900 group-hover:text-white group-hover:border-emerald-800'
                                }`}
                              >
                                {formatarIdentificacaoLocal(mesa.numero).sigla}
                              </span>

                              {bloqueada ? (
                                <span
                                  aria-label="Atendido por outro garçom"
                                  className="w-6 h-6 rounded-full bg-slate-100 border border-slate-200/80 text-slate-400 flex items-center justify-center shrink-0"
                                >
                                  <LucideIcons.Lock size={11} strokeWidth={2} />
                                </span>
                              ) : qtdProntos > 0 ? (
                                <span
                                  title="Pedido pronto para servir"
                                  className="w-6 h-6 rounded-full bg-amber-100 border border-amber-200/90 text-amber-700 flex items-center justify-center shrink-0 shadow-2xs"
                                >
                                  <LucideIcons.BellRing size={11} strokeWidth={2} className="animate-bounce" />
                                </span>
                              ) : (
                                <span className="w-6 h-6 rounded-full bg-slate-50 border border-slate-200/60 text-slate-400 group-hover:text-slate-700 group-hover:translate-x-0.5 flex items-center justify-center transition-all shrink-0">
                                  <LucideIcons.ArrowUpRight size={12} strokeWidth={1.8} />
                                </span>
                              )}
                            </div>

                            {/* Base do quadrado: Nome do cliente + Valor em slate-400 */}
                            <div className="w-full min-w-0">
                              <p
                                className={`text-[10px] sm:text-[11px] font-medium uppercase tracking-tight truncate leading-tight ${
                                  bloqueada ? 'text-slate-500' : 'text-slate-700'
                                }`}
                              >
                                {mesa.nomeCliente?.trim() || 'Sem Nome'}
                              </p>
                              <div className="mt-1 pt-1 border-t border-slate-100/90 flex items-center justify-between gap-1">
                                <span className="text-[10px] sm:text-[11px] font-medium text-slate-400 tabular-nums truncate leading-none">
                                  {formatarMoeda(totalParcial)}
                                </span>
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    qtdProntos > 0
                                      ? 'bg-amber-500 animate-pulse'
                                      : bloqueada
                                        ? 'bg-slate-300'
                                        : 'bg-emerald-500'
                                  }`}
                                />
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* RODAPÉ */}
      <footer className="w-full pb-24 md:pb-6 pt-2 md:pl-18 flex flex-col items-center justify-center relative z-10 shrink-0">
        <div className="flex flex-col items-center gap-1.5 opacity-60 hover:opacity-100 transition-opacity duration-300">
          <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-widest text-slate-600">
            <LucideIcons.ShieldCheck size={13} className="text-emerald-500" strokeWidth={2.2} />
            <span>Ambiente Seguro</span>
            <span aria-hidden="true" className="text-slate-300">•</span>
            <button
              type="button"
              onClick={solicitarAberturaPreferenciasCookies}
              className="hover:text-emerald-700 underline underline-offset-2 decoration-slate-300 transition-colors cursor-pointer"
            >
              Cookies
            </button>
          </div>
          <div className="flex flex-col items-center text-[9px] font-normal uppercase tracking-widest text-slate-400 text-center gap-0.5">
            <span className="flex items-center gap-1">
              <LucideIcons.Code size={10} strokeWidth={2.5} />
              Desenvolvido pela Empresa{' '}
              <strong className="font-medium text-slate-500">Âncora Dev.</strong>
            </span>
            <span>Eng. de Software Thamiles</span>
          </div>
        </div>
      </footer>

      <BannerCookies origem="home" />

      {/* MODAL DE AVISO: MESA ATENDIDA POR OUTRO GARÇOM */}
      {alertaMesaBloqueada && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-60 flex items-center justify-center p-3.5 sm:p-5 bg-slate-900/40 backdrop-blur-xs animate-in fade-in duration-200 font-sans"
          onClick={() => setAlertaMesaBloqueada(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white p-5 sm:p-6 rounded-3xl shadow-2xl border border-slate-100 w-full max-w-[90vw] sm:max-w-sm max-h-[85dvh] overflow-y-auto relative z-10 flex flex-col items-center text-center animate-in zoom-in-95 duration-200"
          >
            <div className="w-12 h-12 rounded-full bg-rose-50 border border-rose-100 flex items-center justify-center mb-3.5 text-rose-500">
              <LucideIcons.Lock size={22} strokeWidth={2.2} />
            </div>
            <h4 className="text-base font-bold text-slate-900 mb-1.5 uppercase tracking-tight">
              Acesso Restrito
            </h4>
            <p className="text-xs sm:text-sm font-medium text-slate-500 mb-5 leading-relaxed">
              {alertaMesaBloqueada}
            </p>
            <button
              type="button"
              onClick={() => setAlertaMesaBloqueada(null)}
              className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white font-semibold uppercase tracking-wider rounded-full text-xs transition-all active:scale-95 shadow-md cursor-pointer"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
