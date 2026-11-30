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
type FiltroEtapaKDS = 'ativos' | 'pendente' | 'preparo' | 'pronto';

interface ItemProducaoConsolidado {
  chave: string;
  nomeProduto: string;
  observacao?: string;
  setor: SetorProducao;
  quantidadeTotal: number;
  emPreparoQtd: number;
  mesas: {
    chave: string;
    numero: number;
    numeroComanda?: string;
    nomeCliente?: string;
    quantidade: number;
  }[];
}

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
  const [filtroEtapa, setFiltroEtapa] = useState<FiltroEtapaKDS>('ativos');
  const [busca, setBusca] = useState<string>('');
  const [resumoAberto, setResumoAberto] = useState<boolean>(false);
  const [somAtivo, setSomAtivo] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return localStorage.getItem('tsb_kds_som_ativo') === '1';
    } catch {
      return false;
    }
  });

  const idsPendentesConhecidosRef = useRef<Set<string> | null>(null);

  // Atualiza cronômetros SLA a cada 30s
  useEffect(() => {
    const intervalo = window.setInterval(() => {
      setAgoraMs(Date.now());
    }, 30000);
    return () => window.clearInterval(intervalo);
  }, []);

  // Fecha o modal de produção simultânea com Escape
  useEffect(() => {
    if (!resumoAberto) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setResumoAberto(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [resumoAberto]);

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

  // Prepara os cards com contadores por setor/etapa e ordenação por urgência (maior espera primeiro)
  const { ticketsExibidos, contadoresKDS, itensConsolidados } = useMemo(() => {
    const termoBusca = normalizarTexto(busca);

    let totalBar = 0;
    let totalCozinha = 0;
    let totalAtivos = 0;
    let totalPendente = 0;
    let totalPreparo = 0;
    let totalPronto = 0;

    const mapaConsolidado = new Map<string, ItemProducaoConsolidado>();

    interface TicketKdsComanda {
      ticketKey: string;
      mesa: Mesa;
      comandaId: string;
      numeroComanda: string;
      nomeClienteExibicao: string;
      rotuloTopoTicket: string;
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

        // Atualiza contadores globais, consolidação de produção e agrupa itens por comanda individual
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

          totalAtivos += 1;
          if (setor === 'bar') totalBar += 1;
          else totalCozinha += 1;

          if (st === 'pendente') totalPendente += 1;
          else if (st === 'preparo') totalPreparo += 1;
          else if (st === 'pronto') totalPronto += 1;

          if (
            (st === 'pendente' || st === 'preparo') &&
            (filtroSetor === 'todos' || filtroSetor === setor)
          ) {
            const subItem = subsDaMesa.find((s) => s.id === cmdId);
            const numComandaOrigem = item.numeroComanda || subItem?.numeroComanda || '';
            const nomeClienteOrigem = item.nomeClienteComanda || subItem?.nomeCliente || '';
            const obsLimpa = (item.observacao || '').trim();
            const chave = `${normalizarTexto(item.produto.nome)}__${normalizarTexto(obsLimpa)}`;
            const chaveOrigem = `${mesa.numero}__${cmdId}`;
            const atual = mapaConsolidado.get(chave);

            if (atual) {
              atual.quantidadeTotal += item.quantidade;
              if (st === 'preparo') atual.emPreparoQtd += item.quantidade;
              const entradaOrigem = atual.mesas.find((m) => m.chave === chaveOrigem);
              if (entradaOrigem) {
                entradaOrigem.quantidade += item.quantidade;
              } else {
                atual.mesas.push({
                  chave: chaveOrigem,
                  numero: mesa.numero,
                  numeroComanda: numComandaOrigem || undefined,
                  nomeCliente: nomeClienteOrigem || undefined,
                  quantidade: item.quantidade
                });
              }
            } else {
              mapaConsolidado.set(chave, {
                chave,
                nomeProduto: item.produto.nome,
                observacao: obsLimpa || undefined,
                setor,
                quantidadeTotal: item.quantidade,
                emPreparoQtd: st === 'preparo' ? item.quantidade : 0,
                mesas: [
                  {
                    chave: chaveOrigem,
                    numero: mesa.numero,
                    numeroComanda: numComandaOrigem || undefined,
                    nomeCliente: nomeClienteOrigem || undefined,
                    quantidade: item.quantidade
                  }
                ]
              });
            }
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
            if (filtroEtapa !== 'ativos' && st !== filtroEtapa) return false;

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

          const nomeClienteExibicao = numeroComanda
            ? `#${numeroComanda}${nomeClienteComanda ? ` ${nomeClienteComanda}` : ''}`
            : nomeClienteComanda || infoLocalTicket.rotulo;

          const rotuloTopoTicket = infoLocalTicket.isAvulsa
            ? 'Comanda Avulsa'
            : numeroComanda
              ? `Mesa ${infoLocalTicket.sigla} • Comanda #${numeroComanda}`
              : `Mesa ${infoLocalTicket.sigla} • Cliente`;

          ticketsComPrioridade.push({
            ticketKey: `${mesa.id}__${cmdId}`,
            mesa,
            comandaId: cmdId,
            numeroComanda,
            nomeClienteExibicao,
            rotuloTopoTicket,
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

    const listaConsolidada = Array.from(mapaConsolidado.values()).sort(
      (a, b) => b.quantidadeTotal - a.quantidadeTotal
    );

    return {
      ticketsExibidos: ticketsComPrioridade,
      contadoresKDS: {
        todos: totalAtivos,
        bar: totalBar,
        cozinha: totalCozinha,
        pendente: totalPendente,
        preparo: totalPreparo,
        pronto: totalPronto
      },
      itensConsolidados: listaConsolidada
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

  const totalPendenteOuPreparoConsolidado = itensConsolidados.reduce(
    (acc, it) => acc + it.quantidadeTotal,
    0
  );

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-slate-100 font-sans text-slate-800 antialiased selection:bg-emerald-600 selection:text-white">
      <Header />

      <div className="pt-20 md:pt-24 pb-28 md:pb-16 md:pl-20 w-full">
        <main className="w-full max-w-7xl mx-auto px-4 sm:px-6 space-y-5">
          {/* BARRA OPERACIONAL KDS COMPACTA (SETOR + ETAPA + BUSCA + RESUMO + SOM) */}
          <section
            aria-label="Controles da fila de pedidos"
            className="bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-3xl p-3 sm:p-4 shadow-xs space-y-3"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              {/* Filtro por Praça: Todos / Bar / Cozinha */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => setFiltroSetor('todos')}
                  className={`h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                    filtroSetor === 'todos'
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200/80 text-slate-600'
                  }`}
                >
                  <LucideIcons.Layers size={13} />
                  <span>Todos ({contadoresKDS.todos})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFiltroSetor('bar')}
                  className={`h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                    filtroSetor === 'bar'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200/80 text-slate-600'
                  }`}
                >
                  <LucideIcons.Beer size={13} />
                  <span>Bar ({contadoresKDS.bar})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFiltroSetor('cozinha')}
                  className={`h-9 px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                    filtroSetor === 'cozinha'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-200/80 text-slate-600'
                  }`}
                >
                  <LucideIcons.Utensils size={13} />
                  <span>Cozinha ({contadoresKDS.cozinha})</span>
                </button>
              </div>

              {/* Ações rápidas: Busca + Agrupar Produção + Alerta Sonoro */}
              <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                <div className="relative flex-1 sm:w-52">
                  <LucideIcons.Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Mesa, cliente ou item..."
                    className="w-full h-9 pl-8 pr-7 rounded-full bg-slate-100 focus:bg-white border border-slate-200/80 focus:border-emerald-500 text-xs text-slate-800 placeholder:text-slate-400 outline-none transition-colors"
                  />
                  {busca && (
                    <button
                      type="button"
                      onClick={() => setBusca('')}
                      aria-label="Limpar busca"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <LucideIcons.X size={13} />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setResumoAberto(true)}
                  disabled={itensConsolidados.length === 0}
                  title="Ver itens agrupados para preparo simultâneo"
                  className="h-9 px-3.5 rounded-full bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 border border-emerald-200 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
                >
                  <LucideIcons.ChefHat size={14} className="shrink-0" />
                  <span>Resumo ({totalPendenteOuPreparoConsolidado})</span>
                </button>

                <button
                  type="button"
                  onClick={alternarSom}
                  title={somAtivo ? 'Desativar alerta sonoro' : 'Ativar som de novo pedido'}
                  aria-pressed={somAtivo}
                  className={`h-9 px-3 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                    somAtivo
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-slate-100 hover:bg-slate-200/80 border-slate-200 text-slate-600'
                  }`}
                >
                  {somAtivo ? (
                    <LucideIcons.Volume2 size={14} className="text-emerald-400" />
                  ) : (
                    <LucideIcons.VolumeX size={14} />
                  )}
                  <span className="hidden sm:inline">{somAtivo ? 'Som ativo' : 'Silencioso'}</span>
                </button>
              </div>
            </div>

            {/* Sub-barra de Etapas */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 border-t border-slate-100">
              {(
                [
                  { id: 'ativos', label: 'Na fila', qtd: contadoresKDS.todos },
                  { id: 'pendente', label: 'Recebidos', qtd: contadoresKDS.pendente },
                  { id: 'preparo', label: 'Em preparo', qtd: contadoresKDS.preparo },
                  { id: 'pronto', label: 'Prontos', qtd: contadoresKDS.pronto }
                ] as const
              ).map((etapa) => (
                <button
                  key={etapa.id}
                  type="button"
                  onClick={() => setFiltroEtapa(etapa.id)}
                  className={`h-7 px-3 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                    filtroEtapa === etapa.id
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'text-slate-500 hover:bg-slate-100 border border-transparent'
                  }`}
                >
                  <span>{etapa.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none tabular-nums ${
                      filtroEtapa === etapa.id
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-200/80 text-slate-600'
                    }`}
                  >
                    {etapa.qtd}
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* GRADE DE TICKETS DAS MESAS */}
          {ticketsExibidos.length === 0 ? (
            <div className="w-full bg-white border border-slate-200/80 rounded-3xl py-16 sm:py-24 flex flex-col items-center justify-center text-center px-4 animate-in fade-in duration-300 shadow-xs">
              <div className="w-16 h-16 bg-slate-100 border border-slate-200/70 text-slate-400 rounded-full flex items-center justify-center mb-4">
                <LucideIcons.ChefHat size={30} strokeWidth={1.6} />
              </div>
              <h2 className="text-base sm:text-lg font-semibold text-slate-800 tracking-tight mb-1">
                {contadoresKDS.todos === 0 ? 'Bar e Cozinha Livres' : 'Nenhum pedido neste filtro'}
              </h2>
              <p className="text-xs text-slate-400 max-w-xs">
                {contadoresKDS.todos === 0
                  ? 'Nenhum pedido pendente na fila no momento.'
                  : 'Limpe a busca ou troque o filtro de setor/etapa para visualizar os demais pedidos.'}
              </p>
              {contadoresKDS.todos > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFiltroSetor('todos');
                    setFiltroEtapa('ativos');
                    setBusca('');
                  }}
                  className="mt-4 h-9 px-4 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer transition-colors"
                >
                  Mostrar todos os pedidos
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5 items-start">
              {ticketsExibidos.map(
                ({
                  ticketKey,
                  mesa,
                  comandaId,
                  nomeClienteExibicao,
                  rotuloTopoTicket,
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
                  const podeAbrirTicketComanda = podeAbrirMesas && podeAcessarMesa(garcomLogado, mesa);
                  const classeBadgeMesa = `min-w-10 h-10 px-2 rounded-2xl flex items-center justify-center shrink-0 text-sm font-bold tabular-nums border ${
                    tudoPronto
                      ? 'bg-emerald-500 border-emerald-400 text-white'
                      : temPreparo
                        ? 'bg-amber-400 border-amber-300 text-slate-950'
                        : 'bg-white/15 border-white/20 text-white'
                  }`;

                  // Cabeçalho de alto contraste para distinguir imediatamente mesa/cliente dos itens abaixo
                  const estiloCabecalho = tudoPronto
                    ? 'bg-emerald-900 text-white border-b border-emerald-800'
                    : temPreparo
                      ? 'bg-amber-950 text-white border-b border-amber-900'
                      : 'bg-slate-900 text-white border-b border-slate-800';

                  const estiloBordaTicket = tudoPronto
                    ? 'border-emerald-300'
                    : esperaCritica
                      ? 'border-rose-300 ring-2 ring-rose-200/70'
                      : temPreparo
                        ? 'border-amber-300/90'
                        : 'border-slate-200/90';

                  return (
                    <article
                      key={ticketKey}
                      className={`rounded-3xl overflow-hidden bg-white border shadow-sm transition-all duration-200 flex flex-col ${estiloBordaTicket}`}
                    >
                      {/* ZONA 1: CABEÇALHO ESCURO DA MESA, COMANDA, CLIENTE E ATENDENTE */}
                      <header className={`px-4 py-3.5 ${estiloCabecalho}`}>
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-center gap-3 min-w-0">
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
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-semibold uppercase tracking-widest text-white/60 truncate">
                                  {rotuloTopoTicket}
                                </span>
                                {esperaCritica && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[9px] font-bold uppercase tracking-wider leading-none animate-pulse shrink-0">
                                    Atraso
                                  </span>
                                )}
                              </div>
                              <h2 className="text-sm font-bold text-white uppercase tracking-tight truncate">
                                {nomeClienteExibicao}
                              </h2>
                              <p className="text-[11px] text-white/75 truncate flex items-center gap-1 mt-0.5">
                                <LucideIcons.User size={11} className="text-white/55 shrink-0" />
                                <span className="truncate">
                                  Atendente: <strong className="font-semibold text-white">{nomeAtendente}</strong>
                                </span>
                              </p>
                            </div>
                          </div>

                          {/* Status Geral + Maior Tempo de Espera da Mesa */}
                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            {tudoPronto ? (
                              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500 text-white text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1">
                                <LucideIcons.Check size={11} strokeWidth={3} />
                                Pronto
                              </span>
                            ) : temPreparo ? (
                              <span className="px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1">
                                <LucideIcons.Flame size={11} strokeWidth={2.5} />
                                Preparo
                              </span>
                            ) : (
                              <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 text-white text-[10px] font-bold uppercase tracking-wider">
                                Recebido
                              </span>
                            )}

                            {esperaMaxima !== null && (
                              <span
                                className={`text-[11px] font-semibold tabular-nums inline-flex items-center gap-1 ${
                                  esperaCritica
                                    ? 'text-rose-300'
                                    : esperaMaxima >= 8
                                      ? 'text-amber-300'
                                      : 'text-emerald-300'
                                }`}
                              >
                                <LucideIcons.Clock size={11} />
                                {esperaMaxima === 0 ? 'agora' : `${esperaMaxima} min`}
                              </span>
                            )}
                          </div>
                        </div>
                      </header>

                      {/* SUB-BARRA DE PROGRESSO E AÇÃO EM LOTE DA MESA */}
                      <div className="bg-slate-50 border-b border-slate-200/80 px-4 py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center flex-wrap gap-1.5 text-[11px] font-medium text-slate-500">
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
                            className="h-7 px-2.5 rounded-full bg-amber-100 hover:bg-amber-200 border border-amber-300/80 text-amber-900 text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                          >
                            <LucideIcons.Flame size={11} />
                            <span>Iniciar tudo</span>
                          </button>
                        ) : emPreparo.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => executarAcaoLoteMesa(mesa.numero, emPreparo, 'pronto')}
                            className="h-7 px-2.5 rounded-full bg-emerald-100 hover:bg-emerald-200 border border-emerald-300/80 text-emerald-900 text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                          >
                            <LucideIcons.CheckCheck size={12} />
                            <span>Tudo pronto</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => executarAcaoLoteMesa(mesa.numero, prontos, 'entregue')}
                            className="h-7 px-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                          >
                            <LucideIcons.CheckCheck size={12} />
                            <span>Entregar tudo</span>
                          </button>
                        )}
                      </div>

                      {/* ZONA 2: ITENS DO PEDIDO EM SUPERFÍCIE CLARA (LEITURA RÁPIDA NA CORRERIA) */}
                      <div className="p-3 space-y-2 bg-white">
                        {itensAbertos.map((item) => {
                          const emPrep = item.statusCozinha === 'preparo';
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
                              className={`w-full text-left px-3 py-2.5 rounded-2xl border transition-all duration-150 flex items-center justify-between gap-2.5 cursor-pointer select-none active:scale-[0.99] ${
                                emPrep
                                  ? 'bg-amber-50/75 hover:bg-amber-50 border-amber-300/90'
                                  : 'bg-slate-50/80 hover:bg-slate-100/90 border-slate-200/80'
                              }`}
                            >
                              <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                {/* Quantidade */}
                                <span
                                  className={`text-xs font-bold w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border tabular-nums ${
                                    emPrep
                                      ? 'bg-amber-200/90 border-amber-300 text-amber-950'
                                      : 'bg-white border-slate-200 text-slate-900 shadow-2xs'
                                  }`}
                                >
                                  {item.quantidade}x
                                </span>

                                {/* Descrição + Horário + Setor + Observação */}
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <p className="text-xs sm:text-[13px] font-semibold text-slate-900 uppercase tracking-tight leading-snug">
                                      {item.produto.nome}
                                    </p>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 mt-1">
                                    {filtroSetor === 'todos' && (
                                      <span
                                        className={`px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wider leading-none ${
                                          setorItem === 'bar'
                                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                                            : 'bg-slate-200/70 text-slate-700'
                                        }`}
                                      >
                                        {setorItem === 'bar' ? 'Bar' : 'Cozinha'}
                                      </span>
                                    )}

                                    <span className="inline-flex items-center gap-0.5 tabular-nums text-slate-400">
                                      <LucideIcons.Clock size={10} />
                                      {item.horaPedido ? formatarHoraPedido(item.horaPedido) : 'Agora'}
                                    </span>

                                    {minEspera !== null && (
                                      <span
                                        className={`px-1.5 py-0.5 rounded-full font-semibold tabular-nums leading-none ${
                                          itemCritico
                                            ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                            : minEspera >= 8
                                              ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                                        }`}
                                      >
                                        {minEspera === 0 ? 'agora' : `há ${minEspera} min`}
                                      </span>
                                    )}

                                    {emPrep ? (
                                      <span className="font-semibold text-amber-700 inline-flex items-center gap-1">
                                        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                                        Preparando
                                      </span>
                                    ) : (
                                      <span className="text-slate-400">Aguardando</span>
                                    )}
                                  </div>

                                  {item.observacao && (
                                    <div className="mt-1.5 bg-amber-50 border border-amber-200/90 px-2.5 py-1 rounded-xl flex gap-1.5 items-start">
                                      <LucideIcons.MessageSquare
                                        size={11}
                                        className="text-amber-600 shrink-0 mt-0.5"
                                      />
                                      <p className="text-[11px] font-medium text-amber-950 leading-snug">
                                        {item.observacao}
                                      </p>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Ações do Item: Reverter opcional + Botão de Próxima Etapa */}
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
                                    className="w-7 h-7 rounded-full bg-white hover:bg-slate-100 border border-slate-200 text-slate-400 hover:text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
                                  >
                                    <LucideIcons.RotateCcw size={12} />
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
                                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-all duration-150 active:scale-90 cursor-pointer border-2 ${
                                    emPrep
                                      ? 'bg-amber-400 hover:bg-emerald-500 text-slate-900 hover:text-white border-amber-500 hover:border-emerald-500 shadow-xs'
                                      : 'bg-white hover:bg-amber-50 text-slate-400 hover:text-amber-600 border-slate-300 hover:border-amber-400'
                                  }`}
                                >
                                  {emPrep ? (
                                    <LucideIcons.Flame size={15} strokeWidth={2.3} />
                                  ) : (
                                    <LucideIcons.Play size={13} strokeWidth={2.4} className="ml-0.5" />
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
                            className="w-full text-left bg-emerald-50/70 hover:bg-emerald-50 px-3 py-2 rounded-2xl border border-emerald-200/80 flex justify-between items-center gap-2 transition-colors active:scale-[0.99] cursor-pointer"
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              <span className="text-emerald-700 font-bold text-xs bg-white border border-emerald-200 w-8 h-8 rounded-xl flex items-center justify-center shrink-0 tabular-nums">
                                {item.quantidade}x
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="font-semibold text-emerald-950/75 text-xs sm:text-[13px] line-through truncate uppercase">
                                  {item.produto.nome}
                                </p>
                                <span className="text-[10px] text-emerald-700 font-semibold">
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
                                className="w-7 h-7 rounded-full bg-white hover:bg-amber-50 border border-emerald-200 text-slate-400 hover:text-amber-700 flex items-center justify-center transition-colors cursor-pointer"
                              >
                                <LucideIcons.RotateCcw size={12} />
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

      {/* MODAL DE PRODUÇÃO SIMULTÂNEA (AGRUPAMENTO DE ITENS IGUAIS ENTRE MESAS) */}
      {resumoAberto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-resumo-producao"
          onClick={() => setResumoAberto(false)}
          className="fixed inset-0 z-70 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 animate-in fade-in duration-200 font-sans"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[92vw] sm:max-w-lg md:max-w-2xl max-h-[84dvh] flex flex-col rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
          >
            <div className="flex items-start justify-between gap-3 px-4 sm:px-6 pt-4 pb-3 border-b border-slate-100 shrink-0">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">
                  Preparo em Lote • {filtroSetor === 'todos' ? 'Bar & Cozinha' : filtroSetor}
                </span>
                <h3
                  id="titulo-resumo-producao"
                  className="text-sm sm:text-base font-bold text-slate-900 mt-0.5"
                >
                  Resumo de Produção Simultânea
                </h3>
              </div>
              <button
                type="button"
                aria-label="Fechar resumo"
                onClick={() => setResumoAberto(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <LucideIcons.X size={15} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 grid grid-cols-1 md:grid-cols-2 gap-2.5 items-start">
              {itensConsolidados.map((grupo) => (
                <div
                  key={grupo.chave}
                  className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="px-2.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold tabular-nums shrink-0">
                      {grupo.quantidadeTotal}x
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-slate-900 uppercase tracking-tight">
                        {grupo.nomeProduto}
                      </p>
                      {grupo.observacao && (
                        <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200/80 rounded-lg px-2 py-0.5 mt-1 inline-block">
                          Obs: {grupo.observacao}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        {grupo.mesas.map((m) => {
                          const infoM = formatarIdentificacaoLocal(m.numero);
                          return (
                            <span
                              key={m.chave}
                              className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-semibold text-slate-700"
                            >
                              {infoM.isAvulsa
                                ? `Comanda ${infoM.sigla}`
                                : `${infoM.rotulo}${m.numeroComanda ? ` • #${m.numeroComanda}` : ''}`}{' '}
                              ({m.quantidade}x)
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                      grupo.setor === 'bar'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {grupo.setor}
                  </span>
                </div>
              ))}
            </div>

            <div className="px-4 sm:px-6 py-3 sm:py-3.5 border-t border-slate-100 flex justify-end shrink-0 bg-slate-50/60">
              <button
                type="button"
                onClick={() => setResumoAberto(false)}
                className="h-9 px-5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
