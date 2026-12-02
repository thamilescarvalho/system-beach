// src/pages/Cozinha.tsx
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AppContext } from '../context/AppContext';
import { Header } from '../components/Header';
import {
  COMANDA_ID_PADRAO,
  criarIdComandaPorCartao,
  extrairSubcomandasDaMesa,
  formatarIdentificacaoLocal
} from '../utils/comandasUtils';
import type { Categoria, ItemComanda, Mesa, Produto, SetorProducao } from '../types';
import { resolverSetorProduto } from '../utils/setorProducao';
import { podeAcessarMesa, temPermissaoModulo } from '../utils/permissoes';
import * as LucideIcons from '../utils/lucideIcons';

type FiltroSetorKDS = 'todos' | 'bar' | 'cozinha';
type FiltroEtapaKDS = 'todos' | 'pendente' | 'preparo' | 'pronto';

function normalizarTexto(valor?: string): string {
  return (valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function resolverSetorItem(
  item: ItemComanda,
  categorias: Categoria[],
  produtosCatalogo: Produto[]
): SetorProducao {
  const produtoAtual = produtosCatalogo.find((p) => p.id === item.produto.id);
  const produtoParaResolver = produtoAtual
    ? {
        ...item.produto,
        categoria: produtoAtual.categoria || item.produto.categoria,
        subcategoria: produtoAtual.subcategoria ?? item.produto.subcategoria,
        setor: produtoAtual.setor ?? item.produto.setor
      }
    : item.produto;

  return resolverSetorProduto(produtoParaResolver, categorias);
}

function calcularMinutosEspera(isoHoraPedido: string | undefined, agoraMs: number): number | null {
  if (!isoHoraPedido) return null;
  const pedidoMs = new Date(isoHoraPedido).getTime();
  if (Number.isNaN(pedidoMs)) return null;
  const diffMin = Math.floor((agoraMs - pedidoMs) / 60000);
  return diffMin >= 0 ? diffMin : 0;
}

function formatarTempoEspera(minutos: number): string {
  if (minutos <= 0) return 'agora';
  if (minutos < 60) return `${minutos} min`;
  if (minutos < 1440) {
    const horas = Math.floor(minutos / 60);
    const resto = minutos % 60;
    return resto > 0 ? `${horas}h ${resto}m` : `${horas}h`;
  }
  return `${Math.floor(minutos / 1440)}d`;
}

function formatarHoraPedido(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

function tocarAlertaNovoPedido(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const agora = ctx.currentTime;

    [587.33, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, agora + idx * 0.14);
      gain.gain.setValueAtTime(0.001, agora + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.12, agora + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, agora + idx * 0.14 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(agora + idx * 0.14);
      osc.stop(agora + idx * 0.14 + 0.24);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 800);
  } catch {
    // Dispositivo bloqueou áudio automático ou não suporta Web Audio API
  }
}

export function Cozinha() {
  const contexto = useContext(AppContext);
  const garcomLogado = contexto?.garcomLogado;
  const podeAbrirMesas = temPermissaoModulo(garcomLogado, 'mesas');
  const [agoraMs, setAgoraMs] = useState<number>(() => Date.now());
  const [filtroSetor, setFiltroSetor] = useState<FiltroSetorKDS>('todos');
  const [filtroEtapa, setFiltroEtapa] = useState<FiltroEtapaKDS>('todos');
  const [menuAberto, setMenuAberto] = useState<'setor' | 'etapa' | null>(null);
  const [busca, setBusca] = useState<string>('');
  const [buscaAberta, setBuscaAberta] = useState<boolean>(false);
  const [somAtivo, setSomAtivo] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('tsb_kds_som_ativo') === '1';
    } catch {
      return false;
    }
  });

  const idsPendentesConhecidosRef = useRef<Set<string> | null>(null);
  const barraControlesRef = useRef<HTMLElement | null>(null);

  // Atualiza cronômetros SLA a cada 30s
  useEffect(() => {
    const intervalo = window.setInterval(() => {
      setAgoraMs(Date.now());
    }, 30000);
    return () => window.clearInterval(intervalo);
  }, []);

  // Fecha dropdowns ao clicar fora ou pressionar Escape
  useEffect(() => {
    if (!menuAberto) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (barraControlesRef.current && !barraControlesRef.current.contains(e.target as Node)) {
        setMenuAberto(null);
      }
    };

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuAberto(null);
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [menuAberto]);

  const mesas: Mesa[] = useMemo(() => contexto?.mesas || [], [contexto?.mesas]);
  const categorias: Categoria[] = useMemo(
    () => contexto?.categorias || [],
    [contexto?.categorias]
  );
  const produtos: Produto[] = useMemo(
    () => contexto?.produtos || [],
    [contexto?.produtos]
  );

  // Detecta entrada de novos itens pendentes para alerta sonoro opcional
  useEffect(() => {
    const idsPendentesAtuais = new Set<string>();
    mesas.forEach((m) => {
      if (m.status !== 'ocupada') return;
      m.itens.forEach((item) => {
        if (!item.statusCozinha || item.statusCozinha === 'pendente') {
          idsPendentesAtuais.add(`${m.numero}_${item.id}`);
        }
      });
    });

    if (idsPendentesConhecidosRef.current === null) {
      idsPendentesConhecidosRef.current = idsPendentesAtuais;
      return;
    }

    let chegouNovo = false;
    idsPendentesAtuais.forEach((chave) => {
      if (!idsPendentesConhecidosRef.current?.has(chave)) {
        chegouNovo = true;
      }
    });

    idsPendentesConhecidosRef.current = idsPendentesAtuais;
    if (chegouNovo && somAtivo) {
      tocarAlertaNovoPedido();
    }
  }, [mesas, somAtivo]);

  const alternarSom = () => {
    const proximo = !somAtivo;
    setSomAtivo(proximo);
    try {
      localStorage.setItem('tsb_kds_som_ativo', proximo ? '1' : '0');
    } catch {
      // Ignora erro de armazenamento local
    }
    if (proximo) {
      tocarAlertaNovoPedido();
    }
  };

  // Prepara os cards com contadores por setor/status e ordenação por urgência (maior espera primeiro)
  const { ticketsExibidos, contadoresKDS } = useMemo(() => {
    const termoBusca = normalizarTexto(busca);

    let totalSetorTodos = 0;
    let totalBar = 0;
    let totalCozinha = 0;
    let totalStatusTodos = 0;
    let totalPendente = 0;
    let totalPreparo = 0;
    let totalPronto = 0;

    interface TicketKdsComanda {
      ticketKey: string;
      mesa: Mesa;
      comandaId: string;
      numeroComanda: string;
      tituloTicket: string;
      contextoTicket: string;
      pendentes: ItemComanda[];
      emPreparo: ItemComanda[];
      prontos: ItemComanda[];
      tudoPronto: boolean;
      temPreparo: boolean;
      esperaMaxima: number | null;
      pesoOrdenacao: number;
    }

    const ticketsComPrioridade: TicketKdsComanda[] = [];

    mesas
      .filter((m) => m.status === 'ocupada' && Array.isArray(m.itens) && m.itens.length > 0)
      .forEach((mesa) => {
        const subsDaMesa = extrairSubcomandasDaMesa(mesa);
        const infoLocalTicket = formatarIdentificacaoLocal(mesa.numero);
        const itensKdsMesa = mesa.itens.filter((i) => i.statusCozinha !== 'entregue');
        const mapaPorComanda = new Map<string, ItemComanda[]>();

        // Atualiza contadores globais de setor, contadores de status do setor ativo e agrupa por comanda
        itensKdsMesa.forEach((item) => {
          const st = item.statusCozinha || 'pendente';
          const setor = resolverSetorItem(item, categorias, produtos);
          const cmdId =
            item.comandaId ||
            (item.numeroComanda
              ? criarIdComandaPorCartao(item.numeroComanda)
              : subsDaMesa[0]?.id || COMANDA_ID_PADRAO);

          const grupoAtual = mapaPorComanda.get(cmdId);
          if (grupoAtual) {
            grupoAtual.push(item);
          } else {
            mapaPorComanda.set(cmdId, [item]);
          }

          totalSetorTodos += 1;
          if (setor === 'bar') totalBar += 1;
          else totalCozinha += 1;

          if (filtroSetor === 'todos' || filtroSetor === setor) {
            totalStatusTodos += 1;
            if (st === 'pendente') totalPendente += 1;
            else if (st === 'preparo') totalPreparo += 1;
            else if (st === 'pronto') totalPronto += 1;
          }
        });

        mapaPorComanda.forEach((itensDaComanda, cmdId) => {
          const subEncontrada = subsDaMesa.find((s) => s.id === cmdId);
          const numeroComanda =
            itensDaComanda.find((i) => i.numeroComanda)?.numeroComanda ||
            subEncontrada?.numeroComanda ||
            '';
          const nomeClienteComanda = (
            itensDaComanda.find((i) => i.nomeClienteComanda)?.nomeClienteComanda ||
            subEncontrada?.nomeCliente ||
            (!mesa.nomeCliente?.includes('|') ? mesa.nomeCliente : '') ||
            ''
          ).trim();

          const itensFiltrados = itensDaComanda.filter((item) => {
            const setor = resolverSetorItem(item, categorias, produtos);
            if (filtroSetor !== 'todos' && setor !== filtroSetor) return false;

            const st = item.statusCozinha || 'pendente';
            if (filtroEtapa !== 'todos' && st !== filtroEtapa) return false;

            if (termoBusca) {
              const bateMesa =
                String(mesa.numero).padStart(2, '0').includes(termoBusca) ||
                String(mesa.numero).includes(termoBusca);
              const bateComanda = normalizarTexto(numeroComanda).includes(termoBusca);
              const bateCliente = normalizarTexto(nomeClienteComanda).includes(termoBusca);
              const bateGarcom = normalizarTexto(mesa.garcomNome).includes(termoBusca);
              const bateProduto = normalizarTexto(item.produto.nome).includes(termoBusca);
              const bateObs = normalizarTexto(item.observacao).includes(termoBusca);
              if (
                !bateMesa &&
                !bateComanda &&
                !bateCliente &&
                !bateGarcom &&
                !bateProduto &&
                !bateObs
              ) {
                return false;
              }
            }

            return true;
          });

          if (itensFiltrados.length === 0) return;

          const pendentes = itensFiltrados.filter(
            (i) => !i.statusCozinha || i.statusCozinha === 'pendente'
          );
          const emPreparo = itensFiltrados.filter((i) => i.statusCozinha === 'preparo');
          const prontos = itensFiltrados.filter((i) => i.statusCozinha === 'pronto');

          const esperaMaxima = itensFiltrados.reduce<number | null>((max, item) => {
            if (item.statusCozinha === 'pronto') return max;
            const m = calcularMinutosEspera(item.horaPedido, agoraMs);
            if (m === null) return max;
            return max === null || m > max ? m : max;
          }, null);

          const tudoPronto = pendentes.length === 0 && emPreparo.length === 0 && prontos.length > 0;
          const temPreparo = emPreparo.length > 0;
          const pesoOrdenacao = tudoPronto ? -1 : esperaMaxima ?? 0;

          const tituloTicket =
            nomeClienteComanda ||
            (numeroComanda ? `Comanda #${numeroComanda}` : infoLocalTicket.rotulo);

          const contextoTicket = infoLocalTicket.isAvulsa
            ? 'Avulsa'
            : numeroComanda
              ? `Mesa ${infoLocalTicket.sigla} • #${numeroComanda}`
              : `Mesa ${infoLocalTicket.sigla}`;

          ticketsComPrioridade.push({
            ticketKey: `${mesa.id}__${cmdId}`,
            mesa,
            comandaId: cmdId,
            numeroComanda,
            tituloTicket,
            contextoTicket,
            pendentes,
            emPreparo,
            prontos,
            tudoPronto,
            temPreparo,
            esperaMaxima,
            pesoOrdenacao
          });
        });
      });

    ticketsComPrioridade.sort((a, b) => {
      if (a.tudoPronto !== b.tudoPronto) return a.tudoPronto ? 1 : -1;
      return b.pesoOrdenacao - a.pesoOrdenacao;
    });

    return {
      ticketsExibidos: ticketsComPrioridade,
      contadoresKDS: {
        setorTodos: totalSetorTodos,
        bar: totalBar,
        cozinha: totalCozinha,
        statusTodos: totalStatusTodos,
        pendente: totalPendente,
        preparo: totalPreparo,
        pronto: totalPronto
      }
    };
  }, [agoraMs, busca, categorias, filtroEtapa, filtroSetor, mesas, produtos]);

  const avancarStatusItem = (numeroMesa: number, item: ItemComanda) => {
    if (!contexto?.atualizarStatusCozinha) return;
    const statusAtual = item.statusCozinha || 'pendente';

    if (statusAtual === 'pendente') {
      void contexto.atualizarStatusCozinha(numeroMesa, item.id, 'preparo');
    } else if (statusAtual === 'preparo') {
      void contexto.atualizarStatusCozinha(numeroMesa, item.id, 'pronto');
    } else if (statusAtual === 'pronto') {
      void contexto.atualizarStatusCozinha(numeroMesa, item.id, 'entregue');
    }
  };

  const reverterStatusItem = (numeroMesa: number, item: ItemComanda) => {
    if (!contexto?.atualizarStatusCozinha) return;
    if (item.statusCozinha === 'pronto') {
      void contexto.atualizarStatusCozinha(numeroMesa, item.id, 'preparo');
    } else if (item.statusCozinha === 'preparo') {
      void contexto.atualizarStatusCozinha(numeroMesa, item.id, 'pendente');
    }
  };

  const executarAcaoLoteMesa = (
    numeroMesa: number,
    itensAlvo: ItemComanda[],
    proximoStatus: 'preparo' | 'pronto' | 'entregue'
  ) => {
    if (!contexto?.atualizarStatusLoteCozinha || itensAlvo.length === 0) return;
    void contexto.atualizarStatusLoteCozinha(
      numeroMesa,
      itensAlvo.map((i) => i.id),
      proximoStatus
    );
  };

  const opcoesSetor = [
    { id: 'todos' as const, label: 'Todos', qtd: contadoresKDS.setorTodos, Icone: LucideIcons.Layers },
    { id: 'bar' as const, label: 'Bar', qtd: contadoresKDS.bar, Icone: LucideIcons.Beer },
    { id: 'cozinha' as const, label: 'Cozinha', qtd: contadoresKDS.cozinha, Icone: LucideIcons.Utensils }
  ];

  const opcoesStatus = [
    { id: 'todos' as const, labelCurto: 'Status', labelMenu: 'Todos os status', qtd: contadoresKDS.statusTodos, dot: 'bg-slate-400' },
    { id: 'pendente' as const, labelCurto: 'Na fila', labelMenu: 'Na fila', qtd: contadoresKDS.pendente, dot: 'bg-slate-900' },
    { id: 'preparo' as const, labelCurto: 'Preparo', labelMenu: 'Em preparo', qtd: contadoresKDS.preparo, dot: 'bg-amber-500' },
    { id: 'pronto' as const, labelCurto: 'Prontos', labelMenu: 'Prontos', qtd: contadoresKDS.pronto, dot: 'bg-emerald-500' }
  ];

  const setorAtivo = opcoesSetor.find((o) => o.id === filtroSetor) || opcoesSetor[0];
  const statusAtivo = opcoesStatus.find((o) => o.id === filtroEtapa) || opcoesStatus[0];
  const IconeSetorAtivo = setorAtivo.Icone;

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-slate-100 font-sans text-slate-800 antialiased selection:bg-emerald-600 selection:text-white">
      <Header />

      <div className="pt-20 md:pt-24 pb-28 md:pb-16 md:pl-20 w-full">
        <main className="w-full max-w-7xl mx-auto px-3 sm:px-6 space-y-3 sm:space-y-4">
          {/* BARRA ÚNICA DE CONTROLES (SETOR + STATUS + BUSCA + SOM) */}
          <section
            ref={barraControlesRef}
            aria-label="Controles da fila de pedidos"
            className="space-y-2"
          >
            <div className="flex items-center justify-between gap-1.5 sm:gap-2">
              {/* Dropdowns de Filtro: Setor e Status */}
              <div className="grid grid-cols-2 gap-1.5 flex-1 sm:flex sm:flex-initial sm:items-center sm:gap-2 min-w-0">
                {/* Dropdown de Setor */}
                <div className="relative min-w-0">
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={menuAberto === 'setor'}
                    onClick={() => setMenuAberto((prev) => (prev === 'setor' ? null : 'setor'))}
                    className={`w-full sm:w-auto h-10 px-2.5 sm:px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-between gap-1.5 shadow-xs cursor-pointer transition-colors ${
                      filtroSetor === 'bar'
                        ? 'bg-emerald-700 hover:bg-emerald-800 border-emerald-700 text-white'
                        : filtroSetor === 'cozinha'
                          ? 'bg-amber-600 hover:bg-amber-700 border-amber-600 text-white'
                          : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <IconeSetorAtivo size={14} className="shrink-0" />
                      <span className="truncate">
                        {setorAtivo.label} ({setorAtivo.qtd})
                      </span>
                    </span>
                    <LucideIcons.ChevronDown
                      size={14}
                      className={`shrink-0 transition-transform duration-150 ${
                        menuAberto === 'setor' ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {menuAberto === 'setor' && (
                    <div
                      role="menu"
                      aria-label="Selecionar setor"
                      className="absolute left-0 top-full mt-1.5 w-48 rounded-2xl bg-white border border-slate-200 shadow-lg p-1.5 z-40 space-y-0.5"
                    >
                      {opcoesSetor.map(({ id, label, qtd, Icone }) => {
                        const ativo = filtroSetor === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={ativo}
                            onClick={() => {
                              setFiltroSetor(id);
                              setMenuAberto(null);
                            }}
                            className={`w-full px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              ativo
                                ? 'bg-slate-100 text-slate-900'
                                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              <Icone size={14} className="shrink-0 text-slate-500" />
                              <span className="truncate">{label}</span>
                            </span>
                            <span className="inline-flex items-center gap-1.5 shrink-0">
                              <span className="px-1.5 py-0.5 rounded-md bg-slate-200/70 text-slate-700 text-xs tabular-nums leading-none">
                                {qtd}
                              </span>
                              {ativo && <LucideIcons.Check size={14} className="text-emerald-600" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Dropdown de Status */}
                <div className="relative min-w-0">
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={menuAberto === 'etapa'}
                    onClick={() => setMenuAberto((prev) => (prev === 'etapa' ? null : 'etapa'))}
                    className={`w-full sm:w-auto h-10 px-2.5 sm:px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-between gap-1.5 shadow-xs cursor-pointer transition-colors ${
                      filtroEtapa === 'todos'
                        ? 'bg-white hover:bg-slate-50 border-slate-200 text-slate-800'
                        : 'bg-slate-900 hover:bg-slate-800 border-slate-900 text-white'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <LucideIcons.SlidersHorizontal size={14} className="shrink-0" />
                      <span className="truncate">
                        {statusAtivo.labelCurto} ({statusAtivo.qtd})
                      </span>
                    </span>
                    <LucideIcons.ChevronDown
                      size={14}
                      className={`shrink-0 transition-transform duration-150 ${
                        menuAberto === 'etapa' ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {menuAberto === 'etapa' && (
                    <div
                      role="menu"
                      aria-label="Selecionar status"
                      className="absolute right-0 sm:left-0 sm:right-auto top-full mt-1.5 w-52 rounded-2xl bg-white border border-slate-200 shadow-lg p-1.5 z-40 space-y-0.5"
                    >
                      {opcoesStatus.map(({ id, labelMenu, qtd, dot }) => {
                        const ativo = filtroEtapa === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={ativo}
                            onClick={() => {
                              setFiltroEtapa(id);
                              setMenuAberto(null);
                            }}
                            className={`w-full px-2.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              ativo
                                ? 'bg-slate-100 text-slate-900'
                                : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2 min-w-0">
                              <span className={`w-2 h-2 rounded-full shrink-0 ${dot}`} />
                              <span className="truncate">{labelMenu}</span>
                            </span>
                            <span className="inline-flex items-center gap-1.5 shrink-0">
                              <span className="px-1.5 py-0.5 rounded-md bg-slate-200/70 text-slate-700 text-xs tabular-nums leading-none">
                                {qtd}
                              </span>
                              {ativo && <LucideIcons.Check size={14} className="text-emerald-600" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* Ações rápidas: Busca (desktop inline / mobile retrátil) + Som */}
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="relative hidden md:block w-60 lg:w-72">
                  <LucideIcons.Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Mesa, cliente ou item..."
                    className="w-full h-10 pl-8 pr-8 rounded-xl bg-white border border-slate-200 focus:border-emerald-500 text-xs text-slate-800 placeholder:text-slate-400 outline-none shadow-xs transition-colors"
                  />
                  {busca && (
                    <button
                      type="button"
                      onClick={() => setBusca('')}
                      aria-label="Limpar busca"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <LucideIcons.X size={14} />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setMenuAberto(null);
                    setBuscaAberta((prev) => !prev);
                  }}
                  aria-label={buscaAberta || busca ? 'Fechar busca' : 'Buscar pedido'}
                  aria-expanded={buscaAberta || Boolean(busca)}
                  className={`md:hidden w-10 h-10 rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 shadow-xs ${
                    buscaAberta || busca
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                      : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  <LucideIcons.Search size={16} />
                </button>

                <button
                  type="button"
                  onClick={alternarSom}
                  title={somAtivo ? 'Desativar alerta sonoro' : 'Ativar som de novo pedido'}
                  aria-label={somAtivo ? 'Desativar alerta sonoro' : 'Ativar som de novo pedido'}
                  aria-pressed={somAtivo}
                  className={`w-10 h-10 lg:w-auto lg:px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-xs ${
                    somAtivo
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  {somAtivo ? (
                    <LucideIcons.Volume2 size={16} className="text-emerald-400 shrink-0" />
                  ) : (
                    <LucideIcons.VolumeX size={16} className="shrink-0" />
                  )}
                  <span className="hidden lg:inline">{somAtivo ? 'Som ativo' : 'Silencioso'}</span>
                </button>
              </div>
            </div>

            {/* Busca expansível no mobile */}
            {(buscaAberta || Boolean(busca)) && (
              <div className="md:hidden relative">
                <LucideIcons.Search
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  placeholder="Buscar mesa, cliente ou item..."
                  autoFocus={buscaAberta}
                  className="w-full h-10 pl-9 pr-9 rounded-xl bg-white border border-slate-200 focus:border-emerald-500 text-xs text-slate-800 placeholder:text-slate-400 outline-none shadow-xs transition-colors"
                />
                <button
                  type="button"
                  onClick={() => {
                    setBusca('');
                    setBuscaAberta(false);
                  }}
                  aria-label="Limpar e fechar busca"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                >
                  <LucideIcons.X size={14} />
                </button>
              </div>
            )}
          </section>

          {/* GRADE DE TICKETS DAS MESAS */}
          {ticketsExibidos.length === 0 ? (
            <div className="w-full bg-white border border-slate-200 rounded-2xl py-16 sm:py-24 flex flex-col items-center justify-center text-center px-4 animate-in fade-in duration-300 shadow-xs">
              <div className="w-16 h-16 bg-slate-100 border border-slate-200 text-slate-400 rounded-full flex items-center justify-center mb-4">
                <LucideIcons.ChefHat size={30} strokeWidth={1.6} />
              </div>
              <h2 className="text-base sm:text-lg font-semibold text-slate-800 tracking-tight mb-1">
                {contadoresKDS.setorTodos === 0 ? 'Bar e Cozinha Livres' : 'Nenhum pedido neste filtro'}
              </h2>
              <p className="text-xs text-slate-500 max-w-xs">
                {contadoresKDS.setorTodos === 0
                  ? 'Nenhum pedido pendente na fila no momento.'
                  : 'Limpe a busca ou troque o filtro de setor/status para visualizar os demais pedidos.'}
              </p>
              {contadoresKDS.setorTodos > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFiltroSetor('todos');
                    setFiltroEtapa('todos');
                    setBusca('');
                    setBuscaAberta(false);
                    setMenuAberto(null);
                  }}
                  className="mt-4 h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer transition-colors"
                >
                  Mostrar todos os pedidos
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-4 items-start">
              {ticketsExibidos.map(
                ({
                  ticketKey,
                  mesa,
                  comandaId,
                  tituloTicket,
                  contextoTicket,
                  pendentes,
                  emPreparo,
                  prontos,
                  tudoPronto,
                  temPreparo,
                  esperaMaxima
                }) => {
                  const infoLocalTicket = formatarIdentificacaoLocal(mesa.numero);
                  const nomeAtendente = mesa.garcomNome?.trim() || 'Equipe';
                  const esperaCritica = esperaMaxima !== null && esperaMaxima >= 15;
                  const itensAbertos = [...pendentes, ...emPreparo];
                  const totalItensTicket = pendentes.length + emPreparo.length + prontos.length;
                  const podeAbrirTicketComanda = podeAbrirMesas && podeAcessarMesa(garcomLogado, mesa);
                  const classeBadgeMesa = `min-w-9 h-9 px-2 rounded-xl flex items-center justify-center shrink-0 text-sm font-bold tabular-nums border ${
                    tudoPronto
                      ? 'bg-emerald-500 border-emerald-400 text-white'
                      : temPreparo
                        ? 'bg-amber-400 border-amber-300 text-slate-950'
                        : 'bg-white/15 border-white/20 text-white'
                  }`;

                  const estiloCabecalho = tudoPronto
                    ? 'bg-emerald-900 text-white border-b border-emerald-800'
                    : temPreparo
                      ? 'bg-amber-950 text-white border-b border-amber-900'
                      : 'bg-slate-900 text-white border-b border-slate-800';

                  const estiloBordaTicket = tudoPronto
                    ? 'border-emerald-300'
                    : esperaCritica
                      ? 'border-rose-300 ring-2 ring-rose-200'
                      : temPreparo
                        ? 'border-amber-300'
                        : 'border-slate-200';

                  return (
                    <article
                      key={ticketKey}
                      className={`rounded-2xl overflow-hidden bg-white border shadow-xs transition-colors flex flex-col ${estiloBordaTicket}`}
                    >
                      {/* CABEÇALHO DO TICKET EM 2 LINHAS LIMPAS */}
                      <header className={`px-3.5 py-3 ${estiloCabecalho}`}>
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {podeAbrirTicketComanda ? (
                              <Link
                                to={`/comanda/${mesa.numero}?comanda=${encodeURIComponent(comandaId)}`}
                                title={`Abrir ${infoLocalTicket.rotulo}`}
                                className={`${classeBadgeMesa} transition-transform hover:scale-105`}
                              >
                                {infoLocalTicket.sigla}
                              </Link>
                            ) : (
                              <span
                                title={
                                  podeAbrirMesas
                                    ? 'Este guarda-sol está sendo atendido por outro garçom.'
                                    : undefined
                                }
                                className={classeBadgeMesa}
                              >
                                {infoLocalTicket.sigla}
                              </span>
                            )}

                            <div className="min-w-0">
                              <h2 className="text-sm font-bold text-white uppercase tracking-tight truncate">
                                {tituloTicket}
                              </h2>
                              <p className="text-xs text-white/75 truncate">
                                {contextoTicket} • {nomeAtendente}
                              </p>
                            </div>
                          </div>

                          {/* Status Geral + Tempo de Espera */}
                          <div className="flex flex-col items-end gap-1 shrink-0">
                            {tudoPronto ? (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1">
                                <LucideIcons.Check size={11} strokeWidth={3} />
                                Pronto
                              </span>
                            ) : temPreparo ? (
                              <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1">
                                <LucideIcons.Flame size={11} strokeWidth={2.5} />
                                Preparo
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-white/15 border border-white/20 text-white text-xs font-bold">
                                Na fila
                              </span>
                            )}

                            {esperaMaxima !== null && (
                              <span
                                className={`text-xs font-semibold tabular-nums inline-flex items-center gap-1 ${
                                  esperaCritica
                                    ? 'bg-rose-500 text-white px-2 py-0.5 rounded-full'
                                    : esperaMaxima >= 8
                                      ? 'text-amber-300'
                                      : 'text-emerald-300'
                                }`}
                              >
                                <LucideIcons.Clock size={11} />
                                {formatarTempoEspera(esperaMaxima)}
                              </span>
                            )}
                          </div>
                        </div>
                      </header>

                      {/* SUB-BARRA DE PROGRESSO E AÇÃO EM LOTE (APENAS PARA 2+ ITENS) */}
                      {totalItensTicket > 1 && (
                        <div className="bg-slate-50 border-b border-slate-200 px-3.5 py-2 flex items-center justify-between gap-2">
                          <div className="flex items-center flex-wrap gap-1.5 text-xs font-medium text-slate-500">
                            {pendentes.length > 0 && (
                              <span className="text-slate-700 font-semibold">
                                {pendentes.length} na fila
                              </span>
                            )}
                            {pendentes.length > 0 && (emPreparo.length > 0 || prontos.length > 0) && (
                              <span className="text-slate-300">•</span>
                            )}
                            {emPreparo.length > 0 && (
                              <span className="text-amber-700 font-semibold">
                                {emPreparo.length} preparo
                              </span>
                            )}
                            {emPreparo.length > 0 && prontos.length > 0 && (
                              <span className="text-slate-300">•</span>
                            )}
                            {prontos.length > 0 && (
                              <span className="text-emerald-700 font-semibold">
                                {prontos.length} pronto{prontos.length > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>

                          {pendentes.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => executarAcaoLoteMesa(mesa.numero, pendentes, 'preparo')}
                              className="h-7 px-2.5 rounded-lg bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-900 text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                            >
                              <LucideIcons.Flame size={12} />
                              <span>Iniciar fila</span>
                            </button>
                          ) : emPreparo.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => executarAcaoLoteMesa(mesa.numero, emPreparo, 'pronto')}
                              className="h-7 px-2.5 rounded-lg bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 text-emerald-900 text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                            >
                              <LucideIcons.CheckCheck size={13} />
                              <span>Tudo pronto</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => executarAcaoLoteMesa(mesa.numero, prontos, 'entregue')}
                              className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                            >
                              <LucideIcons.CheckCheck size={13} />
                              <span>Entregar tudo</span>
                            </button>
                          )}
                        </div>
                      )}

                      {/* ITENS DO PEDIDO */}
                      <div className="p-2.5 sm:p-3 space-y-2 bg-white">
                        {itensAbertos.map((item) => {
                          const emPrep = item.statusCozinha === 'preparo';
                          const multiplo = item.quantidade > 1;
                          const minEspera = calcularMinutosEspera(item.horaPedido, agoraMs);
                          const itemCritico = minEspera !== null && minEspera >= 15;
                          const setorItem = resolverSetorItem(item, categorias, produtos);

                          return (
                            <div
                              key={item.id}
                              onClick={() => avancarStatusItem(mesa.numero, item)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  avancarStatusItem(mesa.numero, item);
                                }
                              }}
                              className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors flex items-center justify-between gap-2.5 cursor-pointer select-none active:scale-95 ${
                                emPrep
                                  ? 'bg-amber-50 hover:bg-amber-100/80 border-amber-300'
                                  : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                              }`}
                            >
                              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                {/* Quantidade destacada quando maior que 1x */}
                                <span
                                  className={`text-xs font-bold w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border tabular-nums ${
                                    emPrep
                                      ? multiplo
                                        ? 'bg-amber-500 border-amber-600 text-white'
                                        : 'bg-amber-200 border-amber-300 text-amber-950'
                                      : multiplo
                                        ? 'bg-slate-900 border-slate-900 text-white'
                                        : 'bg-white border-slate-200 text-slate-900 shadow-xs'
                                  }`}
                                >
                                  {item.quantidade}x
                                </span>

                                {/* Nome completo + setor/tempo + observação em destaque */}
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm font-bold text-slate-900 uppercase leading-snug wrap-break-word flex items-center gap-1.5">
                                    <span>{item.produto.nome}</span>
                                    {item.origemPedido === 'qrcode' && (
                                      <span className="px-1.5 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-700 text-xs font-semibold shrink-0">
                                        QR
                                      </span>
                                    )}
                                  </p>

                                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 mt-1">
                                    {filtroSetor === 'todos' && (
                                      <span
                                        className={`px-1.5 py-0.5 rounded-md font-bold uppercase leading-none ${
                                          setorItem === 'bar'
                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                            : 'bg-slate-200 text-slate-700'
                                        }`}
                                      >
                                        {setorItem === 'bar' ? 'Bar' : 'Cozinha'}
                                      </span>
                                    )}

                                    {minEspera !== null && (
                                      <span
                                        title={
                                          item.horaPedido
                                            ? `Pedido às ${formatarHoraPedido(item.horaPedido)}`
                                            : undefined
                                        }
                                        className={`px-2 py-0.5 rounded-full font-semibold tabular-nums leading-none inline-flex items-center gap-1 ${
                                          itemCritico
                                            ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                            : minEspera >= 8
                                              ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                        }`}
                                      >
                                        <LucideIcons.Clock size={10} />
                                        {formatarTempoEspera(minEspera)}
                                      </span>
                                    )}

                                    {emPrep && (
                                      <span className="font-semibold text-amber-700 inline-flex items-center gap-1">
                                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                                        Em preparo
                                      </span>
                                    )}
                                  </div>

                                  {item.observacao && (
                                    <div className="mt-1.5 bg-amber-50 border border-amber-300 px-2.5 py-1.5 rounded-lg flex gap-1.5 items-start">
                                      <LucideIcons.MessageSquare
                                        size={12}
                                        className="text-amber-700 shrink-0 mt-0.5"
                                      />
                                      <p className="text-xs font-semibold text-amber-950 leading-snug wrap-break-word">
                                        {item.observacao}
                                      </p>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Ações do Item */}
                              <div className="flex items-center gap-1.5 shrink-0">
                                {emPrep && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      reverterStatusItem(mesa.numero, item);
                                    }}
                                    title="Voltar para Aguardando"
                                    aria-label="Voltar item para aguardando"
                                    className="w-8 h-8 rounded-full bg-white hover:bg-slate-100 border border-slate-200 text-slate-500 hover:text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <LucideIcons.RotateCcw size={13} />
                                  </button>
                                )}

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    avancarStatusItem(mesa.numero, item);
                                  }}
                                  title={
                                    emPrep
                                      ? 'Toque para marcar como Pronto'
                                      : 'Toque para iniciar preparo'
                                  }
                                  aria-label={
                                    emPrep ? 'Marcar item como pronto' : 'Colocar item em preparo'
                                  }
                                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors active:scale-90 cursor-pointer border-2 ${
                                    emPrep
                                      ? 'bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                      : 'bg-white hover:bg-amber-50 text-slate-500 hover:text-amber-600 border-slate-300 hover:border-amber-400'
                                  }`}
                                >
                                  {emPrep ? (
                                    <LucideIcons.Check size={16} strokeWidth={2.5} />
                                  ) : (
                                    <LucideIcons.Play size={14} strokeWidth={2.4} className="ml-0.5" />
                                  )}
                                </button>
                              </div>
                            </div>
                          );
                        })}

                        {/* ITENS PRONTOS AGUARDANDO ENTREGA */}
                        {prontos.map((item) => (
                          <div
                            key={item.id}
                            onClick={() => avancarStatusItem(mesa.numero, item)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                avancarStatusItem(mesa.numero, item);
                              }
                            }}
                            title="Toque para marcar como Entregue e limpar da fila"
                            className="w-full text-left bg-emerald-50 hover:bg-emerald-100/70 px-3 py-2 rounded-xl border border-emerald-200 flex justify-between items-center gap-2 transition-colors active:scale-95 cursor-pointer"
                          >
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <span className="text-emerald-700 font-bold text-xs bg-white border border-emerald-200 w-8 h-8 rounded-xl flex items-center justify-center shrink-0 tabular-nums">
                                {item.quantidade}x
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold text-emerald-950 line-through text-sm uppercase leading-snug wrap-break-word flex items-center gap-1.5">
                                  <span>{item.produto.nome}</span>
                                  {item.origemPedido === 'qrcode' && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-white border border-emerald-200 text-emerald-700 text-xs font-semibold no-underline shrink-0">
                                      QR
                                    </span>
                                  )}
                                </p>
                                {item.observacao && (
                                  <p className="text-xs text-emerald-800 leading-snug wrap-break-word mt-0.5">
                                    Obs: {item.observacao}
                                  </p>
                                )}
                                <span className="text-xs text-emerald-700 font-semibold block mt-0.5">
                                  Pronto • Toque p/ entregar
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  reverterStatusItem(mesa.numero, item);
                                }}
                                title="Voltar item para Em Preparo"
                                aria-label="Voltar item para preparo"
                                className="w-8 h-8 rounded-full bg-white hover:bg-amber-50 border border-emerald-200 text-slate-500 hover:text-amber-700 flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <LucideIcons.RotateCcw size={13} />
                              </button>

                              <span className="w-9 h-9 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shadow-xs transition-colors">
                                <LucideIcons.CheckCheck size={16} strokeWidth={2.5} />
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </article>
                  );
                }
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
