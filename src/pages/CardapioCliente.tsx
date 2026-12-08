// src/pages/CardapioCliente.tsx
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { ModalBase } from '../components/ModalBase';
import { ModalDetalheProduto } from '../components/ModalDetalheProduto';
import { supabase } from '../lib/supabase';
import type { Categoria, ItemComanda, Produto } from '../types';
import {
  MAPA_ICONES_CATEGORIA,
  temIconeCategoriaRegistrado
} from '../utils/iconesCategoria';
import { obterOuCriarChaveDispositivoQr } from '../utils/qrcodeMesa';
import * as LucideIcons from '../utils/lucideIcons';

interface ComandaMesaPublica {
  id: string;
  numeroComanda: string;
  nomeCliente: string;
  autorizadaNesteAparelho: boolean;
}

interface DadosCardapioPublico {
  erro?: string;
  estabelecimento?: string;
  numero_mesa?: number;
  qr_sem_pin?: boolean;
  mesa?: {
    numero: number;
    status: 'livre' | 'ocupada';
    exige_codigo_abertura?: boolean;
  };
  categorias?: Categoria[];
  produtos?: Produto[];
  comandas_mesa?: ComandaMesaPublica[];
  meus_itens?: ItemComanda[];
}

interface ItemSacola {
  chave: string;
  produto: Produto;
  quantidade: number;
  observacao: string;
}

interface ComandaRascunho {
  nomeCliente: string;
  numeroComanda: string;
}

type FiltroStatusPedido = 'todos' | 'pronto' | 'preparo' | 'pendente' | 'entregue';

interface SlideCampanhaCardapio {
  id: string;
  midiaTipo: 'imagem' | 'video';
  midiaUrl: string;
  selo: string;
  titulo: string;
  subtitulo: string;
  acaoCategoria?: string;
  acaoProduto?: Produto;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function FundoAtmosferico5D() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-0 select-none"
    >
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full text-slate-400/15"
        fill="none"
      >
        <defs>
          <pattern
            id="qr-grid-5d"
            width="56"
            height="56"
            patternUnits="userSpaceOnUse"
          >
            <path d="M 56 0 L 0 0 0 56" stroke="currentColor" strokeWidth="0.7" />
            <circle cx="0" cy="0" r="1.2" fill="currentColor" />
          </pattern>
        </defs>
        <rect width="1440" height="900" fill="url(#qr-grid-5d)" />
      </svg>

      <div className="absolute inset-x-0 bottom-0 h-44 text-emerald-600/15 animate-wireframe-onda-5d">
        <svg viewBox="0 0 1440 220" preserveAspectRatio="none" className="w-full h-full" fill="none">
          <path
            d="M0 120 C 260 55, 520 175, 780 110 C 1040 45, 1240 165, 1440 100"
            stroke="currentColor"
            strokeWidth="1.2"
          />
          <path
            d="M0 155 C 280 95, 540 205, 800 145 C 1060 85, 1260 195, 1440 135"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="6 6"
          />
        </svg>
      </div>
    </div>
  );
}

function obterIniciaisCliente(nome: string): string {
  const partes = (nome || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (partes.length === 0) return 'CM';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return `${partes[0][0]}${partes[partes.length - 1][0]}`.toUpperCase();
}

function IlustracaoBoasVindasPraia() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden select-none">
      {/* Brilho solar suave */}
      <svg
        viewBox="0 0 480 240"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full"
        fill="none"
      >
        <circle cx="378" cy="48" r="46" className="fill-amber-200/40" />
        <circle cx="378" cy="48" r="68" className="stroke-amber-300/35" strokeWidth="1" strokeDasharray="4 5" />

        {/* Ondas suaves de areia e mar */}
        <path
          d="M 0 182 C 110 152, 220 202, 340 172 C 410 154, 455 168, 480 176 L 480 240 L 0 240 Z"
          className="fill-emerald-50/75"
        />
        <path
          d="M 0 202 C 130 180, 250 218, 375 192 C 425 182, 460 190, 480 196 L 480 240 L 0 240 Z"
          className="fill-amber-100/50"
        />
        <path
          d="M 0 182 C 110 152, 220 202, 340 172 C 410 154, 455 168, 480 176"
          className="stroke-emerald-500/20"
          strokeWidth="1.4"
        />
      </svg>

      {/* Guarda-sol octogonal decorativo moderno */}
      <div className="absolute -left-5 -top-4 w-32 h-32 text-emerald-700/20 animate-float-slow">
        <svg viewBox="0 0 120 120" className="w-full h-full" fill="none">
          <polygon
            points="41,12 79,12 108,41 108,79 79,108 41,108 12,79 12,41"
            className="fill-emerald-100/55 stroke-emerald-600/30"
            strokeWidth="1.6"
          />
          <line x1="60" y1="60" x2="41" y2="12" stroke="currentColor" strokeWidth="1.1" />
          <line x1="60" y1="60" x2="79" y2="12" stroke="currentColor" strokeWidth="1.1" />
          <line x1="60" y1="60" x2="108" y2="41" stroke="currentColor" strokeWidth="1.1" />
          <line x1="60" y1="60" x2="108" y2="79" stroke="currentColor" strokeWidth="1.1" />
          <line x1="60" y1="60" x2="79" y2="108" stroke="currentColor" strokeWidth="1.1" />
          <line x1="60" y1="60" x2="41" y2="108" stroke="currentColor" strokeWidth="1.1" />
          <line x1="60" y1="60" x2="12" y2="79" stroke="currentColor" strokeWidth="1.1" />
          <line x1="60" y1="60" x2="12" y2="41" stroke="currentColor" strokeWidth="1.1" />
          <circle cx="60" cy="60" r="5" className="fill-white stroke-emerald-600/35" strokeWidth="1.5" />
        </svg>
      </div>

      {/* Coco tropical minimalista */}
      <div className="absolute -right-4 bottom-1 w-28 h-28 text-emerald-800/25 animate-wireframe-coco-5d">
        <svg viewBox="0 0 120 120" className="w-full h-full" fill="none" strokeLinecap="round">
          <path d="M 62 44 L 74 20 C 76 16, 80 15, 85 16 L 98 19" stroke="currentColor" strokeWidth="2.2" />
          <ellipse cx="58" cy="48" rx="18" ry="6" transform="rotate(-8 58 48)" className="fill-white/80" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M 40 50 C 31 66, 35 88, 51 96 C 64 102, 78 96, 84 82 C 89 70, 84 54, 75 46"
            className="fill-emerald-100/50"
            stroke="currentColor"
            strokeWidth="1.7"
          />
          <path d="M 42 70 Q 60 79 81 67" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" />
        </svg>
      </div>
    </div>
  );
}

function IlustracaoPedidosVazios() {
  return (
    <svg
      viewBox="0 0 120 96"
      aria-hidden="true"
      className="w-28 h-24 mx-auto text-emerald-700"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <ellipse cx="60" cy="76" rx="42" ry="8" className="fill-slate-100" />
      <rect x="34" y="24" width="52" height="50" rx="14" className="fill-white stroke-slate-200" strokeWidth="2" />
      <path d="M 44 40 H 76" className="stroke-slate-300" strokeWidth="2.5" />
      <path d="M 44 50 H 68" className="stroke-slate-200" strokeWidth="2.5" />
      <path d="M 44 60 H 62" className="stroke-slate-200" strokeWidth="2.5" />
      <circle cx="84" cy="24" r="13" className="fill-emerald-50 stroke-emerald-300" strokeWidth="1.8" />
      <path d="M 79 24 L 83 28 L 90 20" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

function EmblemaMarca5D({ tamanho = 'sm' }: { tamanho?: 'sm' | 'lg' }) {
  const isGrande = tamanho === 'lg';
  return (
    <div
      aria-hidden="true"
      className={`relative rounded-2xl bg-white border border-slate-200/90 shadow-2xs flex items-center justify-center shrink-0 select-none ${
        isGrande ? 'w-14 h-14' : 'w-11 h-11'
      }`}
    >
      <svg
        viewBox="0 0 64 64"
        className="absolute inset-0 w-full h-full text-emerald-500/45 animate-sync-anel-5d"
        fill="none"
      >
        <circle
          cx="32"
          cy="32"
          r="27"
          stroke="currentColor"
          strokeWidth="1.1"
          strokeDasharray="10 6 3 6"
        />
      </svg>

      <svg
        viewBox="0 0 64 64"
        className={isGrande ? 'w-8 h-8 text-slate-800' : 'w-6 h-6 text-slate-800'}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          d="M 33 25 L 39 12 C 40 9.5, 43 8.5, 46 9 L 54 11"
          className="text-emerald-700"
          stroke="currentColor"
          strokeWidth="2.4"
        />
        <ellipse
          cx="31"
          cy="26"
          rx="12.5"
          ry="4.5"
          transform="rotate(-7 31 26)"
          className="fill-slate-100/90 text-slate-800"
          stroke="currentColor"
          strokeWidth="1.9"
        />
        <path
          d="M 18.5 27.5 C 14 38, 17 51.5, 28 54.5 C 37 56.5, 44 51, 46 42 C 47.5 34.5, 45 28.5, 43 24.5"
          className="fill-slate-50 text-slate-800"
          stroke="currentColor"
          strokeWidth="2"
        />
        <path
          d="M 25 30.5 C 22 40, 23.5 49, 29.5 54.5"
          className="text-slate-400"
          stroke="currentColor"
          strokeWidth="1.1"
        />
        <path
          d="M 36.5 29.5 C 39 39, 38 48, 34 54"
          className="text-slate-400"
          stroke="currentColor"
          strokeWidth="1.1"
        />
        <path
          d="M 17 39 Q 31.5 44, 45.5 38"
          className="text-emerald-600/60"
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="2.5 2.5"
        />
      </svg>
    </div>
  );
}

function obterNomeIconeCategoriaInteligente(nomeCategoria?: string, nomeIcone?: string): string {
  if (temIconeCategoriaRegistrado(nomeIcone)) {
    return nomeIcone!;
  }

  const nome = normalizarTexto(nomeCategoria).toUpperCase();
  if (nome.includes('CAIPIRINHA') || nome.includes('DRINK') || nome.includes('COQUET')) return 'Martini';
  if (nome.includes('CERVEJA') || nome.includes('CHOPP')) return 'Beer';
  if (nome.includes('VINHO')) return 'Wine';
  if (
    nome.includes('DESTILAD') ||
    nome.includes('WHISKY') ||
    nome.includes('VODKA') ||
    nome.includes('DOSE') ||
    nome.includes('CACHACA') ||
    nome.includes('GIN')
  ) {
    return 'GlassWater';
  }
  if (nome.includes('BEBIDA') || nome.includes('REFRI') || nome.includes('SUCO') || nome.includes('AGUA')) {
    return 'CupSoda';
  }
  if (nome.includes('CAFE')) return 'Coffee';
  if (
    nome.includes('CAMARAO') ||
    nome.includes('PEIXE') ||
    nome.includes('PORC') ||
    nome.includes('PETISC') ||
    nome.includes('FRIT')
  ) {
    return 'Fish';
  }
  if (nome.includes('PIZZA')) return 'Pizza';
  if (nome.includes('LANCHE') || nome.includes('HAMBURG') || nome.includes('SANDUICH')) return 'Sandwich';
  if (nome.includes('CARNE') || nome.includes('CHURRASC') || nome.includes('ESPET')) return 'Beef';
  if (nome.includes('SALAD')) return 'Salad';
  if (nome.includes('SOPA') || nome.includes('CALDO')) return 'Soup';
  if (nome.includes('REFEI') || nome.includes('ALMOC') || nome.includes('PRATO') || nome.includes('JANT')) {
    return 'UtensilsCrossed';
  }
  if (nome.includes('BOLO') || nome.includes('TORTA')) return 'CakeSlice';
  if (nome.includes('SOBREMES') || nome.includes('DOCE') || nome.includes('SORVET') || nome.includes('ACAI')) {
    return 'IceCreamCone';
  }
  if (nome.includes('GUARDA') || nome.includes('PRAIA') || nome.includes('ALUGUEL') || nome.includes('CADEIRA')) {
    return 'Umbrella';
  }
  if (nome.includes('GELO')) return 'Snowflake';

  return nomeIcone || 'Package';
}

function IconeCategoriaCardapio({
  nomeCategoria,
  iconeBanco,
  size = 22,
  className = ''
}: {
  nomeCategoria?: string;
  iconeBanco?: string;
  size?: number;
  className?: string;
}) {
  const chave = obterNomeIconeCategoriaInteligente(nomeCategoria, iconeBanco);
  const Icone = MAPA_ICONES_CATEGORIA[chave] || LucideIcons.Package;
  return <Icone size={size} strokeWidth={1.75} className={className} />;
}

function formatarMoeda(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function normalizarTexto(valor?: string): string {
  return (valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function subcategoriaEhRedundante(nome: string, subcategoria?: string): boolean {
  const subLimpa = normalizarTexto(subcategoria);
  if (!subLimpa) return true;
  return normalizarTexto(nome).includes(subLimpa);
}

function ehUrlVideo(url: string): boolean {
  return /\.(mp4|webm|ogg)(\?|$)/i.test(url);
}

function rotuloStatusPreparo(status?: ItemComanda['statusCozinha']): {
  texto: string;
  classe: string;
  ponto: string;
} {
  if (status === 'pronto') {
    return {
      texto: 'Pronto',
      classe: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      ponto: 'bg-emerald-500'
    };
  }
  if (status === 'preparo') {
    return {
      texto: 'Preparando',
      classe: 'bg-amber-50 text-amber-700 border-amber-200',
      ponto: 'bg-amber-500'
    };
  }
  if (status === 'entregue') {
    return {
      texto: 'Entregue',
      classe: 'bg-slate-100 text-slate-600 border-slate-200',
      ponto: 'bg-slate-400'
    };
  }
  return {
    texto: 'Na fila',
    classe: 'bg-sky-50 text-sky-700 border-sky-200',
    ponto: 'bg-sky-500'
  };
}

function statusCorrespondeFiltro(
  status: ItemComanda['statusCozinha'],
  filtro: FiltroStatusPedido
): boolean {
  if (filtro === 'todos') return true;
  if (filtro === 'pendente') return !status || status === 'pendente';
  return status === filtro;
}

function sincronizarSacolaComProdutos(
  prev: ItemSacola[],
  produtosAtualizados: Produto[]
): ItemSacola[] {
  if (prev.length === 0 || produtosAtualizados.length === 0) return prev;
  let alterou = false;
  const mapaProdutos = new Map(produtosAtualizados.map((p) => [p.id, p]));
  const acumuladosPorId = new Map<number, number>();
  const atualizada: ItemSacola[] = [];

  for (const item of prev) {
    const atual = mapaProdutos.get(item.produto.id);
    if (!atual || !atual.ativo) {
      alterou = true;
      continue;
    }

    let qtdPermitida = item.quantidade;
    if (atual.estoque !== undefined && atual.estoque !== null) {
      const jaAlocado = acumuladosPorId.get(atual.id) || 0;
      const restante = Math.max(0, atual.estoque - jaAlocado);
      qtdPermitida = Math.min(item.quantidade, restante);
      acumuladosPorId.set(atual.id, jaAlocado + qtdPermitida);
    }

    if (qtdPermitida <= 0) {
      alterou = true;
      continue;
    }

    if (
      qtdPermitida !== item.quantidade ||
      atual.preco !== item.produto.preco ||
      atual.estoque !== item.produto.estoque
    ) {
      alterou = true;
    }

    atualizada.push({
      ...item,
      produto: atual,
      quantidade: qtdPermitida
    });
  }

  return alterou ? atualizada : prev;
}

export function CardapioCliente() {
  const { token } = useParams<{ token: string }>();
  const tokenValido = Boolean(token && UUID_REGEX.test(token));
  const [chaveDispositivo] = useState<string>(() => obterOuCriarChaveDispositivoQr());

  const [carregando, setCarregando] = useState<boolean>(true);
  const [dados, setDados] = useState<DadosCardapioPublico | null>(null);
  const [erroCarga, setErroCarga] = useState<string | null>(null);

  // Fluxo em 3 etapas: Comandas (Etapa 1) -> Categorias + Banner (Etapa 2) -> Produtos (Etapa 3)
  const [etapaCardapioAberta, setEtapaCardapioAberta] = useState<boolean>(false);
  const [categoriaAtiva, setCategoriaAtiva] = useState<string | null>(null);
  const [subcategoriaFiltro, setSubcategoriaFiltro] = useState<string | null>(null);
  const [busca, setBusca] = useState<string>('');
  const [indiceBanner, setIndiceBanner] = useState<number>(0);

  const [sacola, setSacola] = useState<ItemSacola[]>([]);
  const [produtoModal, setProdutoModal] = useState<Produto | null>(null);

  const [drawerSacolaAberto, setDrawerSacolaAberto] = useState<boolean>(false);
  const [drawerPedidosAberto, setDrawerPedidosAberto] = useState<boolean>(false);
  const [escopoPedidos, setEscopoPedidos] = useState<'minha' | 'todas' | string>('minha');
  const [filtroStatusPedido, setFiltroStatusPedido] = useState<FiltroStatusPedido>('todos');
  const [painelFiltroPedidosAberto, setPainelFiltroPedidosAberto] = useState<boolean>(false);
  const [buscaComandaPedidos, setBuscaComandaPedidos] = useState<string>('');
  const [comandasRecolhidasPedidos, setComandasRecolhidasPedidos] = useState<string[]>([]);

  const [comandaAtivaId, setComandaAtivaId] = useState<string | null>(null);
  const [modoComanda, setModoComanda] = useState<'autorizada' | 'nova' | null>(null);
  const [comandaRascunho, setComandaRascunho] = useState<ComandaRascunho | null>(null);
  const [expandirNovaComanda, setExpandirNovaComanda] = useState<boolean>(false);
  const [mostrarNumeroFicha, setMostrarNumeroFicha] = useState<boolean>(false);

  const [nomeClienteInput, setNomeClienteInput] = useState<string>('');
  const [numeroComandaInput, setNumeroComandaInput] = useState<string>('');

  const [enviandoPedido, setEnviandoPedido] = useState<boolean>(false);
  const [vinculandoComandaId, setVinculandoComandaId] = useState<string | null>(null);
  const [erroEtapaInicial, setErroEtapaInicial] = useState<string | null>(null);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [toast, setToast] = useState<{ mensagem: string; tipo: 'sucesso' | 'erro' } | null>(null);

  const mostrarToast = useCallback((mensagem: string, tipo: 'sucesso' | 'erro' = 'sucesso') => {
    setToast({ mensagem, tipo });
    window.setTimeout(() => setToast(null), 3200);
  }, []);

  const carregarCardapio = useCallback(
    async (silencioso = false) => {
      if (!tokenValido || !token) {
        setCarregando(false);
        setErroCarga('QR Code inválido ou expirado.');
        return;
      }

      if (!silencioso) setCarregando(true);
      try {
        const { data, error } = await supabase.rpc('obter_cardapio_mesa_publico', {
          p_qr_token: token,
          p_chave_dispositivo: chaveDispositivo || null
        });

        if (error) {
          throw new Error(error.message || 'Falha ao carregar cardápio da mesa.');
        }

        const payload = (data || {}) as DadosCardapioPublico;
        setDados(payload);
        setErroCarga(null);
        setSacola((prev) => sincronizarSacolaComProdutos(prev, payload.produtos || []));

        if (payload.estabelecimento) {
          document.title = payload.mesa?.numero
            ? `Mesa ${String(payload.mesa.numero).padStart(2, '0')} · ${payload.estabelecimento}`
            : payload.estabelecimento;
        }
      } catch (err) {
        if (!silencioso) {
          setErroCarga(err instanceof Error ? err.message : 'Não foi possível carregar o cardápio.');
        }
      } finally {
        if (!silencioso) setCarregando(false);
      }
    },
    [token, tokenValido, chaveDispositivo]
  );

  useEffect(() => {
    const timerInicial = window.setTimeout(() => {
      void carregarCardapio(false);
    }, 0);
    return () => window.clearTimeout(timerInicial);
  }, [carregarCardapio]);

  // Atualização silenciosa em segundo plano enquanto a aba está visível
  useEffect(() => {
    if (!tokenValido) return;

    const intervalo = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void carregarCardapio(true);
      }
    }, 10000);

    const aoFocar = () => {
      if (document.visibilityState === 'visible') {
        void carregarCardapio(true);
      }
    };

    const aoVoltarOnline = () => {
      void carregarCardapio(true);
    };

    document.addEventListener('visibilitychange', aoFocar);
    window.addEventListener('online', aoVoltarOnline);
    return () => {
      window.clearInterval(intervalo);
      document.removeEventListener('visibilitychange', aoFocar);
      window.removeEventListener('online', aoVoltarOnline);
    };
  }, [carregarCardapio, tokenValido]);

  const categorias = useMemo(() => dados?.categorias || [], [dados?.categorias]);
  const produtos = useMemo(() => dados?.produtos || [], [dados?.produtos]);
  const comandasMesa = useMemo(() => dados?.comandas_mesa || [], [dados?.comandas_mesa]);
  const meusItens = useMemo(() => dados?.meus_itens || [], [dados?.meus_itens]);

  const comandasOrdenadas = useMemo(
    () =>
      [...comandasMesa].sort(
        (a, b) => Number(b.autorizadaNesteAparelho) - Number(a.autorizadaNesteAparelho)
      ),
    [comandasMesa]
  );

  const comandaSelecionadaAtual = useMemo(
    () =>
      comandasMesa.find((c) => c.id === comandaAtivaId) ||
      comandasOrdenadas[0] ||
      null,
    [comandasMesa, comandasOrdenadas, comandaAtivaId]
  );

  const modoComandaEfetivo: 'autorizada' | 'nova' | 'consulta' =
    modoComanda === 'nova' && comandaRascunho
      ? 'nova'
      : comandaSelecionadaAtual && modoComanda !== 'nova'
        ? 'autorizada'
        : comandaRascunho
          ? 'nova'
          : 'consulta';

  const categoriasDisponiveis = useMemo(() => {
    const mapa = new Map<string, Categoria>();
    categorias.forEach((c) => mapa.set(c.nome, c));
    produtos.forEach((p) => {
      if (p.categoria && !mapa.has(p.categoria)) {
        mapa.set(p.categoria, {
          id: mapa.size + 1000,
          nome: p.categoria,
          icone: 'Package',
          ativo: true
        });
      }
    });
    return Array.from(mapa.values());
  }, [categorias, produtos]);

  // Vitrine dinâmica de campanhas/destaques para a tela de Categorias
  const slidesCampanha = useMemo<SlideCampanhaCardapio[]>(() => {
    const comMidia = produtos
      .filter((p) => {
        const disponivel = p.estoque === undefined || p.estoque === null || p.estoque > 0;
        return Boolean(p.imagem_url) && disponivel;
      })
      .sort((a, b) => {
        const promoA =
          typeof a.preco_original === 'number' && a.preco_original > a.preco ? 1 : 0;
        const promoB =
          typeof b.preco_original === 'number' && b.preco_original > b.preco ? 1 : 0;
        if (promoA !== promoB) return promoB - promoA;
        const tagA = a.destaque_tag ? 1 : 0;
        const tagB = b.destaque_tag ? 1 : 0;
        return tagB - tagA;
      });
    if (comMidia.length === 0) return [];

    const jaUsados = new Set<number>();
    const selecionados: SlideCampanhaCardapio[] = [];

    const tentarAdicionar = (
      match: (cat: string) => boolean,
      seloPadrao: string,
      subtitulo: string
    ) => {
      const prod = comMidia.find(
        (p) => !jaUsados.has(p.id) && match(normalizarTexto(p.categoria))
      );
      if (!prod || !prod.imagem_url) return;
      jaUsados.add(prod.id);
      const emPromo =
        typeof prod.preco_original === 'number' && prod.preco_original > prod.preco;
      const selo = prod.destaque_tag || (emPromo ? 'Em Promoção' : seloPadrao);
      selecionados.push({
        id: `destaque_${prod.id}`,
        midiaTipo: ehUrlVideo(prod.imagem_url) ? 'video' : 'imagem',
        midiaUrl: prod.imagem_url,
        selo,
        titulo: prod.nome,
        subtitulo: `${formatarMoeda(Number(prod.preco || 0))} · ${subtitulo}`,
        acaoProduto: prod,
        acaoCategoria: prod.categoria
      });
    };

    tentarAdicionar(
      (c) => c.includes('drink') || c.includes('caipir') || c.includes('coquet'),
      'Drinks da Casa',
      'Preparado na hora no bar'
    );
    tentarAdicionar(
      (c) => c.includes('cervej') || c.includes('chopp') || c.includes('bebid'),
      'Bem Gelada',
      'Peça direto para sua mesa'
    );
    tentarAdicionar(
      (c) =>
        c.includes('porc') ||
        c.includes('petisc') ||
        c.includes('camar') ||
        c.includes('peix') ||
        c.includes('prato') ||
        c.includes('lanch'),
      'Sugestão da Cozinha',
      'Ideal para compartilhar'
    );

    if (selecionados.length === 0 && comMidia[0]?.imagem_url) {
      const primeiro = comMidia[0];
      selecionados.push({
        id: `destaque_${primeiro.id}`,
        midiaTipo: ehUrlVideo(primeiro.imagem_url!) ? 'video' : 'imagem',
        midiaUrl: primeiro.imagem_url!,
        selo: 'Destaque',
        titulo: primeiro.nome,
        subtitulo: `${formatarMoeda(Number(primeiro.preco || 0))} · ${primeiro.categoria}`,
        acaoProduto: primeiro,
        acaoCategoria: primeiro.categoria
      });
    }

    return selecionados;
  }, [produtos]);

  useEffect(() => {
    if (!etapaCardapioAberta || categoriaAtiva || busca.trim() || slidesCampanha.length <= 1) {
      return;
    }
    const timer = window.setInterval(() => {
      setIndiceBanner((atual) => (atual + 1) % slidesCampanha.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [etapaCardapioAberta, categoriaAtiva, busca, slidesCampanha.length]);

  const produtosNaCategoriaAtiva = useMemo(() => {
    if (!categoriaAtiva) return [];
    const chaveCat = normalizarTexto(categoriaAtiva);
    return produtos
      .filter((p) => normalizarTexto(p.categoria) === chaveCat)
      .sort((a, b) => {
        const esgotadoA = a.estoque !== undefined && a.estoque !== null && a.estoque <= 0;
        const esgotadoB = b.estoque !== undefined && b.estoque !== null && b.estoque <= 0;
        if (esgotadoA !== esgotadoB) return esgotadoA ? 1 : -1;
        return a.nome.localeCompare(b.nome, 'pt-BR');
      });
  }, [produtos, categoriaAtiva]);

  const subcategoriasDaCategoria = useMemo(() => {
    const mapa = new Map<string, string>();
    produtosNaCategoriaAtiva.forEach((p) => {
      const sub = (p.subcategoria || '').trim();
      if (!sub || subcategoriaEhRedundante(p.nome, sub)) return;
      const chave = normalizarTexto(sub);
      if (!mapa.has(chave)) mapa.set(chave, sub);
    });
    return Array.from(mapa.values());
  }, [produtosNaCategoriaAtiva]);

  const produtosExibidosEtapa3 = useMemo(() => {
    const termo = normalizarTexto(busca);
    if (termo) {
      return produtos
        .filter(
          (p) =>
            normalizarTexto(p.nome).includes(termo) ||
            normalizarTexto(p.subcategoria).includes(termo) ||
            normalizarTexto(p.categoria).includes(termo)
        )
        .sort((a, b) => {
          const esgotadoA = a.estoque !== undefined && a.estoque !== null && a.estoque <= 0;
          const esgotadoB = b.estoque !== undefined && b.estoque !== null && b.estoque <= 0;
          if (esgotadoA !== esgotadoB) return esgotadoA ? 1 : -1;
          return a.nome.localeCompare(b.nome, 'pt-BR');
        });
    }

    if (!subcategoriaFiltro) return produtosNaCategoriaAtiva;
    const alvo = normalizarTexto(subcategoriaFiltro);
    return produtosNaCategoriaAtiva.filter((p) => normalizarTexto(p.subcategoria) === alvo);
  }, [busca, produtos, produtosNaCategoriaAtiva, subcategoriaFiltro]);

  const quantidadeNaSacolaPorProduto = useMemo(() => {
    const mapa = new Map<number, number>();
    sacola.forEach((item) => {
      mapa.set(item.produto.id, (mapa.get(item.produto.id) || 0) + item.quantidade);
    });
    return mapa;
  }, [sacola]);

  const quantidadeNaSacolaPorCategoria = useMemo(() => {
    const mapa = new Map<string, number>();
    sacola.forEach((item) => {
      const chave = normalizarTexto(item.produto.categoria);
      mapa.set(chave, (mapa.get(chave) || 0) + item.quantidade);
    });
    return mapa;
  }, [sacola]);

  const totalItensSacola = useMemo(
    () => sacola.reduce((acc, item) => acc + item.quantidade, 0),
    [sacola]
  );

  const subtotalSacola = useMemo(
    () => sacola.reduce((acc, item) => acc + item.produto.preco * item.quantidade, 0),
    [sacola]
  );

  const itensComandaExibicao = useMemo(() => {
    if (!comandaSelecionadaAtual) return meusItens;
    return meusItens.filter((i) => (i.comandaId || 'cmd_padrao') === comandaSelecionadaAtual.id);
  }, [meusItens, comandaSelecionadaAtual]);

  const temPedidoPronto = useMemo(
    () => itensComandaExibicao.some((i) => i.statusCozinha === 'pronto'),
    [itensComandaExibicao]
  );

  const subtotalMeusPedidos = useMemo(
    () =>
      itensComandaExibicao.reduce(
        (acc, item) => acc + Number(item.produto.preco || 0) * item.quantidade,
        0
      ),
    [itensComandaExibicao]
  );

  const escopoPedidosEfetivo =
    escopoPedidos === 'minha' && !comandaSelecionadaAtual && comandasOrdenadas.length > 0
      ? 'todas'
      : escopoPedidos;

  const gruposPedidosMesa = useMemo(() => {
    const itensPorComanda = new Map<string, ItemComanda[]>();
    meusItens.forEach((item) => {
      const id = item.comandaId || 'cmd_padrao';
      const lista = itensPorComanda.get(id);
      if (lista) {
        lista.push(item);
      } else {
        itensPorComanda.set(id, [item]);
      }
    });

    const grupos: Array<{
      id: string;
      rotulo: string;
      iniciais: string;
      ehMinha: boolean;
      itens: ItemComanda[];
      itensFiltrados: ItemComanda[];
      subtotal: number;
    }> = [];
    const vistos = new Set<string>();

    comandasOrdenadas.forEach((cmd) => {
      vistos.add(cmd.id);
      const itensGrupo = itensPorComanda.get(cmd.id) || [];
      const rotulo = `${cmd.numeroComanda ? `#${cmd.numeroComanda} ` : ''}${
        cmd.nomeCliente || 'Comanda da Mesa'
      }`;
      grupos.push({
        id: cmd.id,
        rotulo,
        iniciais: obterIniciaisCliente(cmd.nomeCliente || 'CM'),
        ehMinha: comandaSelecionadaAtual?.id === cmd.id,
        itens: itensGrupo,
        itensFiltrados: itensGrupo.filter((i) =>
          statusCorrespondeFiltro(i.statusCozinha, filtroStatusPedido)
        ),
        subtotal: itensGrupo.reduce(
          (acc, i) => acc + Number(i.produto.preco || 0) * i.quantidade,
          0
        )
      });
    });

    itensPorComanda.forEach((itensGrupo, id) => {
      if (vistos.has(id)) return;
      const primeiro = itensGrupo[0];
      const nome = primeiro?.nomeClienteComanda || 'Comanda';
      const num = primeiro?.numeroComanda ? `#${primeiro.numeroComanda} ` : '';
      grupos.push({
        id,
        rotulo: `${num}${nome}`,
        iniciais: obterIniciaisCliente(nome),
        ehMinha: comandaSelecionadaAtual?.id === id,
        itens: itensGrupo,
        itensFiltrados: itensGrupo.filter((i) =>
          statusCorrespondeFiltro(i.statusCozinha, filtroStatusPedido)
        ),
        subtotal: itensGrupo.reduce(
          (acc, i) => acc + Number(i.produto.preco || 0) * i.quantidade,
          0
        )
      });
    });

    return grupos;
  }, [meusItens, comandasOrdenadas, comandaSelecionadaAtual?.id, filtroStatusPedido]);

  const gruposPedidosExibidos = useMemo(() => {
    const termo = normalizarTexto(buscaComandaPedidos);
    return gruposPedidosMesa.filter((g) => {
      if (escopoPedidosEfetivo === 'minha') {
        return comandaSelecionadaAtual ? g.id === comandaSelecionadaAtual.id : false;
      }
      if (escopoPedidosEfetivo !== 'todas') {
        return g.id === escopoPedidosEfetivo;
      }
      if (termo && !normalizarTexto(g.rotulo).includes(termo)) {
        return false;
      }
      return true;
    });
  }, [gruposPedidosMesa, escopoPedidosEfetivo, buscaComandaPedidos, comandaSelecionadaAtual]);

  const contadoresStatusPedidos = useMemo(() => {
    const baseItens = gruposPedidosExibidos.flatMap((g) => g.itens);
    return {
      todos: baseItens.length,
      pronto: baseItens.filter((i) => i.statusCozinha === 'pronto').length,
      preparo: baseItens.filter((i) => i.statusCozinha === 'preparo').length,
      pendente: baseItens.filter((i) => !i.statusCozinha || i.statusCozinha === 'pendente').length,
      entregue: baseItens.filter((i) => i.statusCozinha === 'entregue').length
    };
  }, [gruposPedidosExibidos]);

  const temFiltroPedidosAtivo =
    filtroStatusPedido !== 'todos' ||
    buscaComandaPedidos.trim() !== '' ||
    (escopoPedidosEfetivo !== 'minha' && escopoPedidosEfetivo !== 'todas');

  const subtotalPedidosExibicao = useMemo(() => {
    if (escopoPedidosEfetivo === 'todas' && gruposPedidosExibidos.length > 0) {
      return gruposPedidosExibidos.reduce((acc, g) => acc + g.subtotal, 0);
    }
    if (gruposPedidosExibidos[0]) {
      return gruposPedidosExibidos[0].subtotal;
    }
    return subtotalMeusPedidos;
  }, [escopoPedidosEfetivo, gruposPedidosExibidos, subtotalMeusPedidos]);

  const alternarComandaRecolhida = (comandaId: string) => {
    setComandasRecolhidasPedidos((prev) =>
      prev.includes(comandaId) ? prev.filter((id) => id !== comandaId) : [...prev, comandaId]
    );
  };

  const obterDisponivelParaAdicionar = (produto: Produto): number | null => {
    if (produto.estoque === undefined || produto.estoque === null) return null;
    const jaNaSacola = quantidadeNaSacolaPorProduto.get(produto.id) || 0;
    return Math.max(0, produto.estoque - jaNaSacola);
  };

  const adicionarNaSacola = (produto: Produto, quantidade: number, observacao = '') => {
    const estoque = produto.estoque;
    const jaNaSacola = quantidadeNaSacolaPorProduto.get(produto.id) || 0;

    if (estoque !== undefined && estoque !== null) {
      if (estoque <= 0) {
        mostrarToast(`${produto.nome} está esgotado no momento.`, 'erro');
        return;
      }
      if (jaNaSacola + quantidade > estoque) {
        const restante = Math.max(0, estoque - jaNaSacola);
        mostrarToast(
          restante > 0
            ? `Restam apenas ${restante} un. disponíveis de ${produto.nome}.`
            : `Limite de estoque atingido para ${produto.nome}.`,
          'erro'
        );
        return;
      }
    }

    const obsLimpa = observacao.replace(/[\r\n\t]+/g, ' ').trim().slice(0, 140);
    const chave = `${produto.id}__${obsLimpa.toLowerCase()}`;

    setSacola((prev) => {
      const existente = prev.find((i) => i.chave === chave);
      if (existente) {
        return prev.map((i) =>
          i.chave === chave ? { ...i, quantidade: i.quantidade + quantidade } : i
        );
      }
      return [...prev, { chave, produto, quantidade, observacao: obsLimpa }];
    });

    mostrarToast(`${quantidade}x ${produto.nome} na sacola`);
  };

  const decrementarUltimoPorProduto = (produtoId: number) => {
    setSacola((prev) => {
      let indiceAlvo = -1;
      for (let i = prev.length - 1; i >= 0; i -= 1) {
        if (prev[i].produto.id === produtoId) {
          indiceAlvo = i;
          break;
        }
      }
      if (indiceAlvo === -1) return prev;
      const itemAlvo = prev[indiceAlvo];
      if (itemAlvo.quantidade <= 1) {
        return prev.filter((_, idx) => idx !== indiceAlvo);
      }
      return prev.map((item, idx) =>
        idx === indiceAlvo ? { ...item, quantidade: item.quantidade - 1 } : item
      );
    });
  };

  const alterarQtdSacola = (chave: string, delta: number) => {
    setSacola((prev) => {
      const alvo = prev.find((i) => i.chave === chave);
      if (!alvo) return prev;

      if (delta > 0 && alvo.produto.estoque !== undefined && alvo.produto.estoque !== null) {
        const totalProduto = prev
          .filter((i) => i.produto.id === alvo.produto.id)
          .reduce((acc, i) => acc + i.quantidade, 0);
        if (totalProduto + delta > alvo.produto.estoque) {
          mostrarToast(`Estoque máximo atingido para ${alvo.produto.nome}.`, 'erro');
          return prev;
        }
      }

      const novaQtd = alvo.quantidade + delta;
      if (novaQtd <= 0) {
        return prev.filter((i) => i.chave !== chave);
      }
      return prev.map((i) => (i.chave === chave ? { ...i, quantidade: novaQtd } : i));
    });
  };

  const abrirDetalhesProduto = (produto: Produto) => {
    setProdutoModal(produto);
  };

  const handleSelecionarComandaAberta = async (cmd: ComandaMesaPublica) => {
    if (!token || vinculandoComandaId) return;
    setErroAcao(null);
    setErroEtapaInicial(null);

    if (cmd.autorizadaNesteAparelho) {
      setComandaAtivaId(cmd.id);
      setModoComanda('autorizada');
      setComandaRascunho(null);
      setEtapaCardapioAberta(true);
      return;
    }

    setVinculandoComandaId(cmd.id);
    try {
      const { error } = await supabase.rpc('vincular_comanda_qrcode', {
        p_qr_token: token,
        p_comanda_id: cmd.id,
        p_codigo_mesa: '',
        p_chave_dispositivo: chaveDispositivo
      });

      if (error) {
        if (error.message?.includes('4 dígitos')) {
          throw new Error(
            'Para entrar sem código PIN, aplique a migração 20261203000001_qrcode_sem_pin.sql no Supabase.'
          );
        }
        throw new Error(error.message || 'Não foi possível selecionar a comanda.');
      }

      setComandaAtivaId(cmd.id);
      setModoComanda('autorizada');
      setComandaRascunho(null);
      await carregarCardapio(true);
      setEtapaCardapioAberta(true);
      mostrarToast('Comanda selecionada!');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível abrir a comanda.';
      setErroAcao(msg);
      setErroEtapaInicial(msg);
    } finally {
      setVinculandoComandaId(null);
    }
  };

  const handleConfirmarNovaComandaInicial = () => {
    setErroEtapaInicial(null);
    const nomeLimpo = nomeClienteInput.replace(/[|#\r\n\t]+/g, ' ').trim().toUpperCase();
    const numLimpo = numeroComandaInput.replace(/\D/g, '');

    if (nomeLimpo.length < 2 || nomeLimpo.length > 40) {
      setErroEtapaInicial('Informe seu nome ou apelido (entre 2 e 40 caracteres).');
      return;
    }

    if (numLimpo) {
      const numInt = parseInt(numLimpo, 10);
      if (!Number.isFinite(numInt) || numInt < 1 || numInt > 99999) {
        setErroEtapaInicial('Informe um número de ficha válido (1 a 99999) ou deixe em branco.');
        return;
      }
      const conflitoNum = comandasMesa.find(
        (c) => c.numeroComanda && parseInt(c.numeroComanda, 10) === numInt
      );
      if (conflitoNum) {
        setErroEtapaInicial(
          `A comanda #${numInt} já está aberta nesta mesa. Toque nela na lista acima.`
        );
        return;
      }
    } else {
      const conflitoNome = comandasMesa.find(
        (c) => !c.numeroComanda && normalizarTexto(c.nomeCliente) === normalizarTexto(nomeLimpo)
      );
      if (conflitoNome) {
        setErroEtapaInicial(
          `Já existe uma comanda aberta para ${nomeLimpo} nesta mesa. Toque nela acima ou adicione seu sobrenome.`
        );
        return;
      }
    }

    setComandaRascunho({
      nomeCliente: nomeLimpo,
      numeroComanda: numLimpo ? String(parseInt(numLimpo, 10)) : ''
    });
    setModoComanda('nova');
    setEtapaCardapioAberta(true);
  };

  const handleEnviarPedido = async () => {
    if (!token || sacola.length === 0 || enviandoPedido) return;
    setErroAcao(null);

    if (modoComandaEfetivo === 'consulta') {
      setDrawerSacolaAberto(false);
      setEtapaCardapioAberta(false);
      return;
    }

    const usandoAutorizada =
      modoComandaEfetivo === 'autorizada' && Boolean(comandaSelecionadaAtual);

    setEnviandoPedido(true);
    try {
      const payloadItens = sacola.map((item) => ({
        produto_id: item.produto.id,
        quantidade: item.quantidade,
        observacao: item.observacao || undefined
      }));

      const { data, error } = await supabase.rpc('registrar_pedido_qrcode', {
        p_qr_token: token,
        p_chave_dispositivo: chaveDispositivo,
        p_modo_comanda: usandoAutorizada ? 'existente' : 'nova',
        p_comanda_id: usandoAutorizada ? comandaSelecionadaAtual?.id : null,
        p_nome_cliente: !usandoAutorizada ? comandaRascunho?.nomeCliente || null : null,
        p_numero_comanda:
          !usandoAutorizada && comandaRascunho?.numeroComanda
            ? comandaRascunho.numeroComanda
            : null,
        p_codigo_mesa: null,
        p_itens: payloadItens
      });

      if (error) {
        throw new Error(error.message || 'Não foi possível enviar seu pedido.');
      }

      const resultado = (data || {}) as { comanda_id?: string };
      setSacola([]);
      setComandaRascunho(null);
      setNomeClienteInput('');
      setNumeroComandaInput('');
      setMostrarNumeroFicha(false);
      setDrawerSacolaAberto(false);
      if (resultado.comanda_id) {
        setComandaAtivaId(resultado.comanda_id);
        setModoComanda('autorizada');
      }
      await carregarCardapio(true);
      setDrawerPedidosAberto(true);
      mostrarToast('Pedido enviado para preparo!');
    } catch (err) {
      const mensagem = err instanceof Error ? err.message : 'Erro ao enviar pedido.';
      setErroAcao(mensagem);
      void carregarCardapio(true);
    } finally {
      setEnviandoPedido(false);
    }
  };

  const renderCardProduto = (produto: Produto) => {
    const temControleEstoque = produto.estoque !== undefined && produto.estoque !== null;
    const esgotado = temControleEstoque && (produto.estoque ?? 0) <= 0;
    const poucasUnidades =
      temControleEstoque && (produto.estoque ?? 0) > 0 && (produto.estoque ?? 0) <= 5;
    const qtdSacola = quantidadeNaSacolaPorProduto.get(produto.id) || 0;
    const restanteParaAdicionar = obterDisponivelParaAdicionar(produto);
    const mostrarSubcategoria = !subcategoriaEhRedundante(produto.nome, produto.subcategoria);
    const catInfo = categoriasDisponiveis.find(
      (c) => normalizarTexto(c.nome) === normalizarTexto(produto.categoria)
    );
    const precoAtual = Number(produto.preco || 0);
    const precoOriginal =
      typeof produto.preco_original === 'number' && produto.preco_original > precoAtual
        ? produto.preco_original
        : null;
    const temPromocao = precoOriginal !== null;
    const descontoPct =
      precoOriginal && precoOriginal > 0
        ? Math.max(1, Math.round(((precoOriginal - precoAtual) / precoOriginal) * 100))
        : 0;
    const qtdFotosExtras = (produto.imagens_extras || []).filter((u) => Boolean(u && u.trim())).length;

    return (
      <article
        key={produto.id}
        onClick={() => !esgotado && abrirDetalhesProduto(produto)}
        className={`p-3.5 sm:p-4 flex items-center justify-between gap-3.5 bg-white md:rounded-3xl md:border md:border-slate-200/80 md:shadow-2xs transition-all duration-200 ${
          esgotado
            ? 'opacity-60 cursor-not-allowed'
            : 'hover:bg-slate-50/70 md:hover:border-emerald-300 md:hover:shadow-xs cursor-pointer'
        }`}
      >
        <div className="flex-1 min-w-0 flex flex-col justify-between min-h-24 py-0.5">
          <div className="space-y-1">
            {(produto.destaque_tag || temPromocao) && (
              <div className="flex flex-wrap items-center gap-1">
                {temPromocao && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
                    -{descontoPct}% OFF
                  </span>
                )}
                {produto.destaque_tag && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200/80 text-xs font-medium text-amber-800">
                    <LucideIcons.Sparkles size={10} />
                    <span>{produto.destaque_tag}</span>
                  </span>
                )}
              </div>
            )}

            <h3 className="text-sm font-semibold text-slate-900 leading-snug line-clamp-2">
              {produto.nome}
            </h3>

            {produto.descricao && produto.descricao.trim() !== '' ? (
              <p className="text-xs text-slate-500 leading-snug line-clamp-2">
                {produto.descricao}
              </p>
            ) : (
              mostrarSubcategoria && (
                <p className="text-xs text-slate-500 leading-snug line-clamp-2">
                  {produto.subcategoria}
                </p>
              )
            )}

            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {produto.descricao && mostrarSubcategoria && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-slate-100 text-xs font-medium text-slate-600 uppercase">
                  {produto.subcategoria}
                </span>
              )}
              {produto.serve_pessoas && produto.serve_pessoas >= 2 && (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                  <LucideIcons.Users size={11} />
                  <span>Serve {produto.serve_pessoas}</span>
                </span>
              )}
              {esgotado ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-600">
                  Esgotado
                </span>
              ) : poucasUnidades ? (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-xs font-medium text-amber-700">
                  Últimas {produto.estoque} un.
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex items-baseline gap-2 pt-2">
            <p className="text-base font-bold text-emerald-950 tabular-nums">
              {formatarMoeda(precoAtual)}
            </p>
            {temPromocao && precoOriginal !== null && (
              <span className="text-xs text-slate-400 line-through tabular-nums">
                {formatarMoeda(precoOriginal)}
              </span>
            )}
          </div>
        </div>

        <div className="relative w-24 h-24 shrink-0">
          <div className="w-24 h-24 rounded-2xl bg-slate-50 border border-slate-100 overflow-hidden flex items-center justify-center">
            {produto.imagem_url ? (
              <img
                src={produto.imagem_url}
                alt={produto.nome}
                loading="lazy"
                className={`w-full h-full object-cover ${esgotado ? 'grayscale' : ''}`}
              />
            ) : (
              <IconeCategoriaCardapio
                nomeCategoria={produto.categoria}
                iconeBanco={catInfo?.icone}
                size={28}
                className="text-slate-300"
              />
            )}
          </div>

          {qtdFotosExtras > 0 && (
            <span
              title={`${qtdFotosExtras + 1} fotos`}
              className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-full bg-slate-900/75 text-white text-xs font-medium inline-flex items-center gap-1 leading-none"
            >
              <LucideIcons.Camera size={10} />
              <span>{qtdFotosExtras + 1}</span>
            </span>
          )}

          {!esgotado && (
            <div className="absolute -bottom-1.5 -right-1">
              {qtdSacola === 0 ? (
                <button
                  type="button"
                  disabled={restanteParaAdicionar === 0}
                  onClick={(e) => {
                    e.stopPropagation();
                    adicionarNaSacola(produto, 1);
                  }}
                  aria-label={`Adicionar ${produto.nome}`}
                  className="w-9 h-9 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white shadow-md ring-2 ring-white flex items-center justify-center active:scale-90 transition-all cursor-pointer"
                >
                  <LucideIcons.Plus size={17} strokeWidth={2.5} />
                </button>
              ) : (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="animate-qr-pop h-9 px-1.5 rounded-full bg-emerald-800 text-white shadow-md ring-2 ring-white flex items-center gap-1.5"
                >
                  <button
                    type="button"
                    onClick={() => decrementarUltimoPorProduto(produto.id)}
                    aria-label={`Diminuir ${produto.nome}`}
                    className="w-6 h-6 rounded-full hover:bg-white/15 flex items-center justify-center active:scale-90 transition-colors cursor-pointer"
                  >
                    <LucideIcons.Minus size={13} strokeWidth={2.5} />
                  </button>
                  <span className="min-w-4 text-center text-xs font-bold tabular-nums">
                    {qtdSacola}
                  </span>
                  <button
                    type="button"
                    disabled={restanteParaAdicionar === 0}
                    onClick={() => adicionarNaSacola(produto, 1)}
                    aria-label={`Aumentar ${produto.nome}`}
                    className="w-6 h-6 rounded-full hover:bg-white/15 disabled:opacity-40 flex items-center justify-center active:scale-90 transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <LucideIcons.Plus size={13} strokeWidth={2.5} />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </article>
    );
  };

  if (carregando) {
    return (
      <div className="min-h-dvh bg-slate-100/80 flex flex-col items-center justify-center p-6 text-center relative overflow-hidden">
        <FundoAtmosferico5D />
        <div className="relative z-10 flex flex-col items-center gap-3">
          <EmblemaMarca5D tamanho="lg" />
          <p className="text-sm font-medium text-slate-600">Abrindo mesa...</p>
        </div>
      </div>
    );
  }

  if (erroCarga || !dados || dados.erro) {
    const tipoErro = dados?.erro;
    const titulo =
      tipoErro === 'QR_PAUSADO'
        ? 'Pedidos por QR pausados nesta mesa'
        : tipoErro === 'MODULO_NAO_CONTRATADO'
          ? 'Cardápio digital indisponível'
          : tipoErro === 'ESTABELECIMENTO_INDISPONIVEL'
            ? 'Cardápio temporariamente indisponível'
            : 'QR Code não encontrado';

    const descricao =
      tipoErro === 'QR_PAUSADO'
        ? `O autoatendimento da Mesa ${String(dados?.numero_mesa ?? '').padStart(2, '0')} foi pausado. Solicite atendimento ao garçom.`
        : tipoErro === 'MODULO_NAO_CONTRATADO'
          ? 'O autoatendimento por QR Code não está habilitado neste estabelecimento. Solicite atendimento ao garçom.'
          : tipoErro === 'ESTABELECIMENTO_INDISPONIVEL'
            ? 'Este estabelecimento não está aceitando pedidos pelo cardápio digital no momento.'
            : erroCarga || 'Verifique se apontou a câmera para a plaquinha atual da mesa.';

    return (
      <div className="min-h-dvh bg-slate-100/80 flex items-center justify-center p-4 relative overflow-hidden">
        <FundoAtmosferico5D />
        <div className="relative z-10 w-full max-w-md bg-white/95 backdrop-blur-md rounded-3xl border border-slate-200/80 shadow-sm p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 border border-slate-200 text-slate-600 flex items-center justify-center mx-auto">
            <LucideIcons.QrCode size={22} />
          </div>
          <div className="space-y-1.5">
            {dados?.estabelecimento && (
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                {dados.estabelecimento}
              </p>
            )}
            <h1 className="text-base font-semibold text-slate-900">{titulo}</h1>
            <p className="text-sm text-slate-500 leading-relaxed">{descricao}</p>
          </div>
          <button
            type="button"
            onClick={() => void carregarCardapio(false)}
            className="h-10 px-5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <LucideIcons.RefreshCw size={14} />
            <span>Tentar novamente</span>
          </button>
        </div>
      </div>
    );
  }

  const numeroMesaFmt = String(dados.mesa?.numero ?? '').padStart(2, '0');
  const mostrarFormNovaComanda = expandirNovaComanda || comandasMesa.length === 0;
  const rotuloComandaAtiva =
    modoComandaEfetivo === 'autorizada' && comandaSelecionadaAtual
      ? `${
          comandaSelecionadaAtual.numeroComanda ? `#${comandaSelecionadaAtual.numeroComanda} ` : ''
        }${comandaSelecionadaAtual.nomeCliente || 'Comanda da Mesa'}`
      : modoComandaEfetivo === 'nova' && comandaRascunho
        ? `${
            comandaRascunho.numeroComanda ? `#${comandaRascunho.numeroComanda} ` : ''
          }${comandaRascunho.nomeCliente}`
        : 'Modo consulta';

  const slideAtual =
    slidesCampanha.length > 0 ? slidesCampanha[indiceBanner % slidesCampanha.length] : null;

  // ============================================================================
  // ETAPA 1 — BOAS-VINDAS PRAIA E SELEÇÃO / ABERTURA DIRETA DE COMANDA (SEM PIN)
  // ============================================================================
  if (!etapaCardapioAberta) {
    return (
      <div className="min-h-dvh bg-slate-100/80 text-slate-900 flex flex-col justify-center py-5 px-4 pt-safe pb-safe relative overflow-hidden">
        <FundoAtmosferico5D />

        {toast && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 w-full max-w-md flex justify-center pointer-events-none">
            <div
              className={`animate-qr-pop px-4 py-2.5 rounded-full shadow-lg border text-xs font-medium flex items-center gap-2 ${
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

        <main className="relative z-10 w-full max-w-md mx-auto animate-qr-stage">
          <div className="bg-white/95 backdrop-blur-md rounded-4xl border border-slate-200/80 ring-1 ring-white shadow-sm overflow-hidden">
            {/* Hero praiano moderno da barraca */}
            <header className="relative overflow-hidden bg-linear-to-b from-emerald-50/75 via-white to-white border-b border-slate-100 px-5 pt-7 pb-5 text-center">
              <IlustracaoBoasVindasPraia />

              <div className="relative z-10 flex flex-col items-center">
                <EmblemaMarca5D tamanho="lg" />

                <span className="mt-3.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/95 border border-emerald-200/80 shadow-2xs text-xs font-bold tracking-wider text-emerald-900 uppercase">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <LucideIcons.Umbrella size={12} className="text-emerald-700" />
                  <span>Guarda-Sol {numeroMesaFmt}</span>
                </span>

                <h1 className="mt-2.5 text-xl font-bold tracking-tight text-slate-900 leading-snug">
                  {dados.estabelecimento}
                </h1>
                <p className="mt-1 text-xs text-slate-500 max-w-xs">
                  {comandasOrdenadas.length > 0
                    ? 'Toque no seu nome para pedir ou abra uma comanda separada'
                    : 'Informe seu nome para abrir sua comanda e pedir direto na mesa'}
                </p>
              </div>
            </header>

            {/* Seleção unificada de comandas abertas ou abertura imediata */}
            <div className="p-4 space-y-3.5">
              {comandasOrdenadas.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      Comandas abertas nesta mesa
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-slate-100 text-xs font-bold text-slate-600 tabular-nums">
                      {comandasOrdenadas.length}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {comandasOrdenadas.map((cmd) => {
                      const conectada = cmd.autorizadaNesteAparelho;
                      const carregandoEsta = vinculandoComandaId === cmd.id;
                      return (
                        <button
                          key={cmd.id}
                          type="button"
                          disabled={Boolean(vinculandoComandaId)}
                          aria-busy={carregandoEsta}
                          onClick={() => void handleSelecionarComandaAberta(cmd)}
                          className={`w-full p-3 rounded-2xl border flex items-center justify-between gap-3 text-left transition-all duration-200 active:scale-95 cursor-pointer group disabled:opacity-70 ${
                            conectada
                              ? 'bg-emerald-50/75 hover:bg-emerald-50 border-emerald-200/90 hover:shadow-xs'
                              : 'bg-white hover:bg-slate-50/80 border-slate-200/90 hover:border-emerald-300 hover:shadow-xs'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-10 h-10 rounded-2xl border shadow-2xs flex items-center justify-center text-xs font-bold shrink-0 ${
                                conectada
                                  ? 'bg-white border-emerald-200 text-emerald-700'
                                  : 'bg-slate-50 border-slate-200/80 text-slate-700'
                              }`}
                            >
                              {conectada ? (
                                <LucideIcons.UserCheck size={17} />
                              ) : (
                                obterIniciaisCliente(cmd.nomeCliente)
                              )}
                            </span>

                            <div className="min-w-0">
                              <p className="text-sm font-bold text-slate-900 truncate">
                                {cmd.numeroComanda ? `#${cmd.numeroComanda} ` : ''}
                                {cmd.nomeCliente || 'Comanda da Mesa'}
                              </p>
                              <p
                                className={`text-xs font-medium ${
                                  conectada ? 'text-emerald-700' : 'text-slate-400'
                                }`}
                              >
                                {conectada ? 'Neste celular' : 'Comanda aberta na mesa'}
                              </p>
                            </div>
                          </div>

                          <span
                            className={`px-3.5 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors ${
                              conectada
                                ? 'bg-emerald-800 group-hover:bg-emerald-900 text-white'
                                : 'bg-slate-900 group-hover:bg-emerald-800 text-white'
                            }`}
                          >
                            {carregandoEsta ? (
                              <>
                                <LucideIcons.Loader2 size={13} className="animate-spin" />
                                <span>Abrindo</span>
                              </>
                            ) : (
                              <>
                                <span>Entrar</span>
                                <LucideIcons.ArrowRight size={13} />
                              </>
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {comandasOrdenadas.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setErroEtapaInicial(null);
                    setExpandirNovaComanda((prev) => !prev);
                  }}
                  aria-expanded={mostrarFormNovaComanda}
                  className={`w-full h-11 px-4 rounded-2xl border text-xs font-semibold inline-flex items-center justify-between gap-2 transition-all active:scale-95 cursor-pointer ${
                    mostrarFormNovaComanda
                      ? 'bg-slate-100 border-slate-200 text-slate-800'
                      : 'bg-slate-900 hover:bg-slate-800 border-slate-900 text-white shadow-xs'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <LucideIcons.UserPlus size={15} />
                    <span>Abrir minha comanda separada</span>
                  </span>
                  <LucideIcons.ChevronDown
                    size={15}
                    className={`transition-transform duration-200 ${
                      mostrarFormNovaComanda ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              )}

              <div className={`qr-collapse ${mostrarFormNovaComanda ? 'qr-collapse-open' : ''}`}>
                <div className="qr-collapse-inner">
                  {mostrarFormNovaComanda && (
                    <div className="rounded-2xl bg-slate-50/90 border border-slate-200/80 p-3.5 space-y-3">
                      {comandasOrdenadas.length === 0 && (
                        <div className="flex items-center gap-2">
                          <span className="w-7 h-7 rounded-xl bg-white border border-slate-200/80 text-emerald-700 flex items-center justify-center shrink-0">
                            <LucideIcons.UserPlus size={14} />
                          </span>
                          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                            Abrir minha comanda
                          </h2>
                        </div>
                      )}

                      <div className="space-y-2.5">
                        <div className="space-y-1">
                          <label
                            htmlFor="etapa1-nome"
                            className="text-xs font-medium text-slate-600 block"
                          >
                            Como podemos te chamar? *
                          </label>
                          <input
                            id="etapa1-nome"
                            type="text"
                            maxLength={40}
                            value={nomeClienteInput}
                            onChange={(e) => {
                              setNomeClienteInput(e.target.value);
                              setErroEtapaInicial(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleConfirmarNovaComandaInicial();
                            }}
                            placeholder="Ex.: Thamires"
                            className="w-full h-11 px-3.5 rounded-xl bg-white border border-slate-200/90 text-sm text-slate-900 uppercase placeholder:normal-case focus:border-emerald-500 outline-none transition-colors"
                          />
                        </div>

                        {!mostrarNumeroFicha && !numeroComandaInput ? (
                          <button
                            type="button"
                            onClick={() => setMostrarNumeroFicha(true)}
                            className="text-xs font-medium text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <LucideIcons.Plus size={12} />
                            <span>Tenho cartão ou ficha numerada (opcional)</span>
                          </button>
                        ) : (
                          <div className="space-y-1 animate-qr-stage">
                            <label
                              htmlFor="etapa1-cartao"
                              className="text-xs font-medium text-slate-600 block"
                            >
                              Nº cartão / ficha (opcional)
                            </label>
                            <input
                              id="etapa1-cartao"
                              type="text"
                              inputMode="numeric"
                              maxLength={5}
                              value={numeroComandaInput}
                              onChange={(e) => {
                                setNumeroComandaInput(e.target.value.replace(/\D/g, ''));
                                setErroEtapaInicial(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleConfirmarNovaComandaInicial();
                              }}
                              placeholder="Ex.: 80 (deixe vazio se não tiver)"
                              className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200/90 text-sm text-slate-900 tabular-nums focus:border-emerald-500 outline-none"
                            />
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={handleConfirmarNovaComandaInicial}
                          className="w-full h-11 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-semibold uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer active:scale-95 transition-all"
                        >
                          <span>Entrar no cardápio</span>
                          <LucideIcons.ArrowRight size={15} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {erroEtapaInicial && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 flex items-start gap-2 text-xs text-rose-700">
                  <LucideIcons.AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{erroEtapaInicial}</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setModoComanda(null);
                  setComandaRascunho(null);
                  setEtapaCardapioAberta(true);
                }}
                className="w-full py-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <LucideIcons.Eye size={13} />
                <span>Apenas olhar o cardápio sem abrir comanda</span>
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ============================================================================
  // ETAPAS 2 e 3 — CATEGORIAS (+ BANNER SPLIT 5D) -> PRODUTOS DA CATEGORIA
  // ============================================================================
  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 pb-28">
      {/* Toast flutuante */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 px-4 w-full max-w-md flex justify-center pointer-events-none">
          <div
            className={`animate-qr-pop px-4 py-2.5 rounded-full shadow-lg border text-xs font-medium flex items-center gap-2 ${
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

      {/* Cabeçalho enxuto com emblema 5D */}
      <section className="pt-safe bg-linear-to-b from-emerald-50/60 via-white to-white border-b border-slate-100">
        <div className="max-w-5xl mx-auto px-4 pt-3.5 pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <EmblemaMarca5D />
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                  {dados.estabelecimento}
                </h1>
                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-xs font-semibold text-emerald-800">
                    <LucideIcons.Umbrella size={11} className="text-emerald-700" />
                    <span>Mesa {numeroMesaFmt}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setErroEtapaInicial(null);
                      setEtapaCardapioAberta(false);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 hover:bg-slate-200/80 border border-slate-200/80 text-xs font-medium text-slate-700 cursor-pointer transition-colors"
                  >
                    <LucideIcons.User size={11} className="text-slate-500" />
                    <span className="truncate max-w-44">{rotuloComandaAtiva}</span>
                    <span className="text-emerald-700 font-semibold">· Trocar</span>
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setErroAcao(null);
                setDrawerPedidosAberto(true);
              }}
              className="relative h-9 px-3 rounded-full bg-white hover:bg-slate-50 border border-slate-200/90 shadow-2xs text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95 transition-all"
            >
              <LucideIcons.ReceiptText size={14} className="text-emerald-700" />
              <span>Pedidos</span>
              {itensComandaExibicao.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-700 text-white text-xs font-bold tabular-nums">
                  {itensComandaExibicao.length}
                </span>
              )}
              {temPedidoPronto && (
                <span
                  aria-label="Pedido pronto"
                  className="w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white animate-pulse"
                />
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Barra sticky de busca rápida */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-2xs">
        <div className="max-w-5xl mx-auto px-4 py-2.5">
          <div className="relative flex items-center">
            <LucideIcons.Search
              size={16}
              className="absolute left-3.5 text-slate-400 pointer-events-none"
            />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar bebida, drink, porção ou prato..."
              className="w-full h-10 pl-10 pr-9 rounded-2xl bg-slate-100/90 border border-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none transition-all"
            />
            {busca && (
              <button
                type="button"
                onClick={() => setBusca('')}
                aria-label="Limpar busca"
                className="absolute right-2.5 w-6 h-6 rounded-full bg-slate-200/80 hover:bg-slate-300 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <LucideIcons.X size={13} />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Conteúdo Principal: Busca | Categorias (+ Banner Split) | Produtos da Categoria */}
      <main className="max-w-5xl mx-auto px-4 pt-4 space-y-5">
        {busca.trim() !== '' ? (
          <section className="space-y-3 animate-qr-stage">
            <div className="flex items-center justify-between px-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Resultados da busca ({produtosExibidosEtapa3.length})
              </p>
            </div>
            {produtosExibidosEtapa3.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200/80 p-8 text-center space-y-2 shadow-2xs">
                <LucideIcons.PackageSearch size={28} className="mx-auto text-slate-400" />
                <p className="text-sm font-semibold text-slate-800">Nenhum item encontrado</p>
                <p className="text-xs text-slate-500">
                  Tente outro termo ou limpe a busca para navegar pelas categorias.
                </p>
              </div>
            ) : (
              <div className="bg-white rounded-3xl border border-slate-200/80 shadow-2xs divide-y divide-slate-100 overflow-hidden md:overflow-visible md:bg-transparent md:border-0 md:shadow-none md:divide-y-0 md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-3">
                {produtosExibidosEtapa3.map(renderCardProduto)}
              </div>
            )}
          </section>
        ) : !categoriaAtiva ? (
          <div className="space-y-5 animate-qr-stage">
            {/* Banner Vitrine Split Editorial 5D (sem corte de garrafas verticais) */}
            {slideAtual && (
              slideAtual.midiaTipo === 'video' ? (
                <section
                  onClick={() => {
                    if (slideAtual.acaoProduto) {
                      abrirDetalhesProduto(slideAtual.acaoProduto);
                    } else if (slideAtual.acaoCategoria) {
                      setCategoriaAtiva(slideAtual.acaoCategoria);
                      setSubcategoriaFiltro(null);
                    }
                  }}
                  className="relative h-40 sm:h-44 rounded-3xl overflow-hidden shadow-xs border border-slate-200/80 bg-slate-900 cursor-pointer group"
                >
                  <video
                    key={slideAtual.midiaUrl}
                    src={slideAtual.midiaUrl}
                    autoPlay
                    loop
                    muted
                    playsInline
                    preload="metadata"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-linear-to-t from-slate-950/80 via-slate-900/30 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-4 flex items-end justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-600/90 text-white text-xs font-semibold">
                        <LucideIcons.Sparkles size={11} />
                        <span>{slideAtual.selo}</span>
                      </span>
                      <h2 className="text-sm sm:text-base font-bold text-white truncate">
                        {slideAtual.titulo}
                      </h2>
                      <p className="text-xs text-slate-200 truncate">{slideAtual.subtitulo}</p>
                    </div>
                  </div>
                </section>
              ) : (
                <section
                  onClick={() => {
                    if (slideAtual.acaoProduto) {
                      abrirDetalhesProduto(slideAtual.acaoProduto);
                    } else if (slideAtual.acaoCategoria) {
                      setCategoriaAtiva(slideAtual.acaoCategoria);
                      setSubcategoriaFiltro(null);
                    }
                  }}
                  className="relative rounded-3xl overflow-hidden bg-linear-to-br from-slate-900 via-slate-800 to-emerald-950 p-4 flex items-center justify-between gap-4 shadow-xs cursor-pointer group"
                >
                  {/* Malha 5D wireframe sutil ao fundo */}
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 360 140"
                    className="pointer-events-none absolute inset-0 w-full h-full text-emerald-400/15"
                    fill="none"
                  >
                    <path
                      d="M0 105 C 90 60, 180 135, 360 80"
                      stroke="currentColor"
                      strokeWidth="1.2"
                    />
                    <path
                      d="M0 125 C 100 85, 210 140, 360 105"
                      stroke="currentColor"
                      strokeWidth="0.9"
                      strokeDasharray="4 4"
                    />
                  </svg>

                  <div className="relative z-10 min-w-0 flex-1 space-y-2">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-xs font-semibold">
                      <LucideIcons.Sparkles size={11} />
                      <span>{slideAtual.selo}</span>
                    </span>
                    <div>
                      <h2 className="text-sm sm:text-base font-bold text-white leading-snug line-clamp-2">
                        {slideAtual.titulo}
                      </h2>
                      <p className="text-xs text-emerald-200/90 mt-0.5 truncate">
                        {slideAtual.subtitulo}
                      </p>
                    </div>

                    {slidesCampanha.length > 1 && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="flex items-center gap-1.5 pt-1"
                      >
                        {slidesCampanha.map((slide, idx) => (
                          <button
                            key={slide.id}
                            type="button"
                            onClick={() => setIndiceBanner(idx)}
                            aria-label={`Ver destaque ${idx + 1}`}
                            className={`h-1.5 rounded-full transition-all cursor-pointer ${
                              idx === indiceBanner % slidesCampanha.length
                                ? 'w-5 bg-white'
                                : 'w-1.5 bg-white/40 hover:bg-white/75'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="relative z-10 w-24 h-24 sm:w-28 sm:h-28 rounded-2xl bg-white p-1.5 shadow-md shrink-0 flex items-center justify-center overflow-hidden">
                    <img
                      key={slideAtual.midiaUrl}
                      src={slideAtual.midiaUrl}
                      alt={slideAtual.titulo}
                      loading="lazy"
                      className="max-w-full max-h-full object-contain group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                </section>
              )
            )}

            {/* ETAPA 2 — Grade de Categorias estilo garçom */}
            <section className="space-y-4">
              <h2 className="flex items-center justify-center gap-3 text-xs font-semibold text-slate-400 uppercase tracking-widest select-none">
                <span className="w-10 h-px bg-slate-200" />
                <span>Categorias</span>
                <span className="w-10 h-px bg-slate-200" />
              </h2>

              {categoriasDisponiveis.length === 0 ? (
                <div className="bg-white p-8 rounded-3xl border border-dashed border-slate-300 text-center shadow-2xs">
                  <p className="text-sm font-medium text-slate-500">
                    Nenhum produto disponível no cardápio no momento.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 sm:gap-3.5">
                  {categoriasDisponiveis.map((cat) => {
                    const qtdNaSacolaCat =
                      quantidadeNaSacolaPorCategoria.get(normalizarTexto(cat.nome)) || 0;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setCategoriaAtiva(cat.nome);
                          setSubcategoriaFiltro(null);
                        }}
                        className="relative flex flex-col items-center justify-center p-3.5 sm:p-4 rounded-3xl bg-white border border-slate-200/80 shadow-2xs hover:shadow-md hover:border-emerald-300 hover:-translate-y-0.5 active:scale-95 transition-all group cursor-pointer"
                      >
                        {qtdNaSacolaCat > 0 && (
                          <span className="animate-qr-pop absolute top-2 right-2 min-w-5 h-5 px-1.5 rounded-full bg-emerald-700 text-white text-xs font-bold flex items-center justify-center tabular-nums">
                            {qtdNaSacolaCat}
                          </span>
                        )}
                        <div className="w-11 h-11 sm:w-12 sm:h-12 bg-slate-50 group-hover:bg-emerald-50 rounded-2xl border border-slate-200/80 group-hover:border-emerald-200 shadow-2xs flex items-center justify-center mb-2.5 text-slate-600 group-hover:text-emerald-700 group-hover:scale-105 transition-all duration-200">
                          <IconeCategoriaCardapio
                            nomeCategoria={cat.nome}
                            iconeBanco={cat.icone}
                            size={22}
                          />
                        </div>
                        <span className="text-xs font-semibold text-slate-700 uppercase tracking-tight text-center leading-tight line-clamp-2 select-none">
                          {cat.nome}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        ) : (
          /* ETAPA 3 — Produtos da Categoria Selecionada */
          <section className="space-y-4 animate-qr-stage">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-white border border-slate-200/80 shadow-2xs flex items-center justify-center text-emerald-700 shrink-0">
                  <IconeCategoriaCardapio
                    nomeCategoria={categoriaAtiva}
                    iconeBanco={
                      categoriasDisponiveis.find(
                        (c) => normalizarTexto(c.nome) === normalizarTexto(categoriaAtiva)
                      )?.icone
                    }
                    size={18}
                  />
                </span>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 uppercase tracking-tight truncate">
                  {categoriaAtiva}
                </h2>
              </div>

              <button
                type="button"
                onClick={() => {
                  setCategoriaAtiva(null);
                  setSubcategoriaFiltro(null);
                }}
                className="h-9 px-3.5 rounded-full bg-white border border-slate-200/90 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 shadow-2xs active:scale-95 transition-all cursor-pointer shrink-0"
              >
                <LucideIcons.ArrowLeft size={14} strokeWidth={2} />
                <span>Categorias</span>
              </button>
            </div>

            {subcategoriasDaCategoria.length >= 2 && (
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide pb-0.5">
                <button
                  type="button"
                  onClick={() => setSubcategoriaFiltro(null)}
                  className={`h-8 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-all active:scale-95 cursor-pointer shrink-0 ${
                    !subcategoriaFiltro
                      ? 'bg-emerald-800 text-white border-emerald-800 shadow-2xs'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  Todos
                </button>
                {subcategoriasDaCategoria.map((sub) => {
                  const ativa = normalizarTexto(subcategoriaFiltro || '') === normalizarTexto(sub);
                  return (
                    <button
                      key={sub}
                      type="button"
                      onClick={() => setSubcategoriaFiltro(sub)}
                      className={`h-8 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-all active:scale-95 cursor-pointer shrink-0 ${
                        ativa
                          ? 'bg-emerald-800 text-white border-emerald-800 shadow-2xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {sub}
                    </button>
                  );
                })}
              </div>
            )}

            {produtosExibidosEtapa3.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200/80 p-8 text-center space-y-2 shadow-2xs">
                <LucideIcons.PackageSearch size={28} className="mx-auto text-slate-400" />
                <p className="text-sm font-semibold text-slate-800">
                  Nenhum item disponível nesta categoria
                </p>
              </div>
            ) : (
              <div className="bg-white rounded-3xl border border-slate-200/80 shadow-2xs divide-y divide-slate-100 overflow-hidden md:overflow-visible md:bg-transparent md:border-0 md:shadow-none md:divide-y-0 md:grid md:grid-cols-2 lg:grid-cols-3 md:gap-3">
                {produtosExibidosEtapa3.map(renderCardProduto)}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Barra inferior flutuante da sacola */}
      {totalItensSacola > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-30 px-4 pb-safe pointer-events-none">
          <div className="max-w-lg mx-auto pb-4 pointer-events-auto">
            <button
              type="button"
              onClick={() => {
                setErroAcao(null);
                setDrawerSacolaAberto(true);
              }}
              className="animate-qr-pop w-full h-14 px-5 rounded-full bg-emerald-800 hover:bg-emerald-900 text-white shadow-xl flex items-center justify-between gap-3 cursor-pointer active:scale-95 transition-all"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center relative">
                  <LucideIcons.ShoppingBag size={16} />
                  <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-white text-emerald-900 text-xs font-bold flex items-center justify-center tabular-nums">
                    {totalItensSacola}
                  </span>
                </span>
                <span className="text-sm font-semibold">Ver sacola</span>
              </div>
              <span className="text-sm font-bold tabular-nums">
                {formatarMoeda(subtotalSacola)}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Modal Padronizado estilo iFood: Detalhes do Produto */}
      <ModalDetalheProduto
        modo="cliente"
        produto={produtoModal}
        aberto={Boolean(produtoModal)}
        onFechar={() => setProdutoModal(null)}
        subtituloContexto={`Guarda-Sol ${numeroMesaFmt}`}
        disponivelParaAdicionar={
          produtoModal ? obterDisponivelParaAdicionar(produtoModal) : null
        }
        categorias={categoriasDisponiveis}
        onConfirmar={(prod, qtd, obs) => {
          adicionarNaSacola(prod, qtd, obs);
          setProdutoModal(null);
        }}
      />

      {/* Modal Padronizado: Sacola */}
      <ModalBase
        aberto={drawerSacolaAberto}
        onFechar={() => setDrawerSacolaAberto(false)}
        bloqueado={enviandoPedido}
        titulo="Sua Sacola"
        subtitulo={`Guarda-Sol ${numeroMesaFmt} · ${rotuloComandaAtiva}`}
        icone={<LucideIcons.ShoppingBag size={18} />}
        tomIcone="emerald"
        tamanho="sm"
        zIndexClass="z-60"
        footer={
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600">Total do pedido</span>
              <span className="font-bold text-slate-900 tabular-nums">
                {formatarMoeda(subtotalSacola)}
              </span>
            </div>

            <button
              type="button"
              disabled={enviandoPedido}
              onClick={() => void handleEnviarPedido()}
              className="w-full h-11 rounded-full bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all"
            >
              {enviandoPedido ? (
                <>
                  <LucideIcons.Loader2 size={16} className="animate-spin" />
                  <span>Enviando pedido...</span>
                </>
              ) : modoComandaEfetivo === 'consulta' ? (
                <>
                  <LucideIcons.UserPlus size={15} />
                  <span>Selecionar comanda para enviar</span>
                </>
              ) : (
                <>
                  <LucideIcons.Send size={15} />
                  <span>Enviar pedido para preparo</span>
                </>
              )}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="space-y-2">
            {sacola.map((item) => (
              <div
                key={item.chave}
                className="p-3 rounded-2xl bg-slate-50/80 border border-slate-200/60 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {item.produto.nome}
                  </p>
                  {item.observacao && (
                    <p className="text-xs text-sky-700 mt-0.5 truncate">
                      Obs.: {item.observacao}
                    </p>
                  )}
                  <p className="text-xs font-medium text-slate-500 tabular-nums mt-0.5">
                    {formatarMoeda(item.produto.preco * item.quantidade)}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => alterarQtdSacola(item.chave, -1)}
                    aria-label="Remover uma unidade"
                    className="w-8 h-8 rounded-full bg-white border border-slate-200 text-slate-700 flex items-center justify-center cursor-pointer active:scale-90 transition-transform"
                  >
                    <LucideIcons.Minus size={13} />
                  </button>
                  <span className="w-6 text-center text-xs font-bold tabular-nums">
                    {item.quantidade}
                  </span>
                  <button
                    type="button"
                    onClick={() => alterarQtdSacola(item.chave, 1)}
                    aria-label="Adicionar uma unidade"
                    className="w-8 h-8 rounded-full bg-white border border-slate-200 text-slate-700 flex items-center justify-center cursor-pointer active:scale-90 transition-transform"
                  >
                    <LucideIcons.Plus size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {modoComandaEfetivo === 'consulta' ? (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 flex items-center justify-between gap-3">
              <div className="text-xs text-amber-900">
                <p className="font-semibold">Selecione ou abra uma comanda</p>
                <p className="text-amber-800 mt-0.5">
                  Informe sua comanda para enviar o pedido.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDrawerSacolaAberto(false);
                  setEtapaCardapioAberta(false);
                }}
                className="h-9 px-3.5 rounded-full bg-amber-900 text-white text-xs font-semibold shrink-0 cursor-pointer"
              >
                Selecionar
              </button>
            </div>
          ) : (
            <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200/80 p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-emerald-700">
                  {modoComandaEfetivo === 'autorizada'
                    ? 'Enviando para sua comanda'
                    : 'Abrindo comanda individual'}
                </p>
                <p className="text-sm font-bold text-slate-900 truncate mt-0.5">
                  {rotuloComandaAtiva}
                </p>
              </div>
              <button
                type="button"
                disabled={enviandoPedido}
                onClick={() => {
                  setDrawerSacolaAberto(false);
                  setEtapaCardapioAberta(false);
                }}
                className="h-8 px-3 rounded-full bg-white hover:bg-slate-50 border border-emerald-200 text-xs font-semibold text-emerald-800 shrink-0 cursor-pointer"
              >
                Trocar
              </button>
            </div>
          )}

          {erroAcao && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 flex items-start gap-2 text-xs text-rose-700">
              <LucideIcons.AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{erroAcao}</span>
            </div>
          )}
        </div>
      </ModalBase>

      {/* Modal Padronizado & Organizado: Pedidos da Mesa */}
      <ModalBase
        aberto={drawerPedidosAberto}
        onFechar={() => setDrawerPedidosAberto(false)}
        titulo="Pedidos da Mesa"
        subtitulo={`Guarda-Sol ${numeroMesaFmt} · ${dados.estabelecimento}`}
        icone={<LucideIcons.ReceiptText size={18} />}
        tomIcone="emerald"
        tamanho="sm"
        zIndexClass="z-60"
        bodyClassName="bg-slate-50/60"
        headerActions={
          <button
            type="button"
            onClick={() => setPainelFiltroPedidosAberto((prev) => !prev)}
            aria-expanded={painelFiltroPedidosAberto}
            className={`h-8 px-2.5 rounded-full border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 ${
              painelFiltroPedidosAberto || temFiltroPedidosAtivo
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-600'
            }`}
          >
            <LucideIcons.SlidersHorizontal size={13} />
            <span>Filtro</span>
            {temFiltroPedidosAtivo && (
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
            )}
          </button>
        }
        headerExtra={
          (comandasOrdenadas.length > 1 || painelFiltroPedidosAberto) && (
            <div className="space-y-2.5">
              {comandasOrdenadas.length > 1 && (
                <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-100 border border-slate-200/70">
                  <button
                    type="button"
                    onClick={() => {
                      setEscopoPedidos('minha');
                      setBuscaComandaPedidos('');
                    }}
                    className={`h-8 px-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      escopoPedidosEfetivo === 'minha'
                        ? 'bg-white text-emerald-800 shadow-2xs border border-emerald-200/70'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LucideIcons.UserCheck size={13} className="shrink-0" />
                    <span className="truncate">Minha comanda</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setEscopoPedidos('todas')}
                    className={`h-8 px-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      escopoPedidosEfetivo !== 'minha'
                        ? 'bg-white text-emerald-800 shadow-2xs border border-emerald-200/70'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LucideIcons.Users size={13} className="shrink-0" />
                    <span className="truncate">Por comanda ({comandasOrdenadas.length})</span>
                  </button>
                </div>
              )}

              <div className={`qr-collapse ${painelFiltroPedidosAberto ? 'qr-collapse-open' : ''}`}>
                <div className="qr-collapse-inner">
                  {painelFiltroPedidosAberto && (
                    <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-600">
                          Status do preparo
                        </span>
                        {temFiltroPedidosAtivo && (
                          <button
                            type="button"
                            onClick={() => {
                              setFiltroStatusPedido('todos');
                              setBuscaComandaPedidos('');
                              if (
                                escopoPedidosEfetivo !== 'minha' &&
                                escopoPedidosEfetivo !== 'todas'
                              ) {
                                setEscopoPedidos('todas');
                              }
                            }}
                            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                          >
                            Limpar filtros
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                        {(
                          [
                            { id: 'todos', label: 'Todos', qtd: contadoresStatusPedidos.todos },
                            { id: 'pronto', label: 'Prontos', qtd: contadoresStatusPedidos.pronto },
                            {
                              id: 'preparo',
                              label: 'Preparando',
                              qtd: contadoresStatusPedidos.preparo
                            },
                            { id: 'pendente', label: 'Na fila', qtd: contadoresStatusPedidos.pendente },
                            {
                              id: 'entregue',
                              label: 'Entregues',
                              qtd: contadoresStatusPedidos.entregue
                            }
                          ] as const
                        ).map((st) => {
                          const ativo = filtroStatusPedido === st.id;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => setFiltroStatusPedido(st.id)}
                              className={`h-7 px-2.5 rounded-full text-xs font-medium whitespace-nowrap border inline-flex items-center gap-1 transition-all active:scale-95 cursor-pointer shrink-0 ${
                                ativo
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              <span>{st.label}</span>
                              <span
                                className={`tabular-nums text-xs ${
                                  ativo ? 'text-slate-300' : 'text-slate-400'
                                }`}
                              >
                                {st.qtd}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {comandasOrdenadas.length > 1 && (
                        <div className="space-y-2 pt-2 border-t border-slate-200/70">
                          {comandasOrdenadas.length > 4 && (
                            <div className="relative">
                              <LucideIcons.Search
                                size={14}
                                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                              />
                              <input
                                type="search"
                                value={buscaComandaPedidos}
                                onChange={(e) => setBuscaComandaPedidos(e.target.value)}
                                placeholder="Filtrar comanda por nome ou ficha..."
                                className="w-full h-8 pl-8 pr-7 rounded-xl bg-white border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:border-emerald-500 outline-none"
                              />
                              {buscaComandaPedidos && (
                                <button
                                  type="button"
                                  onClick={() => setBuscaComandaPedidos('')}
                                  aria-label="Limpar busca de comanda"
                                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                                >
                                  <LucideIcons.X size={13} />
                                </button>
                              )}
                            </div>
                          )}

                          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                            <button
                              type="button"
                              onClick={() => setEscopoPedidos('todas')}
                              className={`h-7 px-2.5 rounded-full text-xs font-medium whitespace-nowrap border transition-colors cursor-pointer shrink-0 ${
                                escopoPedidosEfetivo === 'todas'
                                  ? 'bg-emerald-800 text-white border-emerald-800'
                                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              Todas as comandas
                            </button>
                            {comandasOrdenadas.map((cmd) => {
                              const ativa = escopoPedidosEfetivo === cmd.id;
                              return (
                                <button
                                  key={cmd.id}
                                  type="button"
                                  onClick={() => setEscopoPedidos(cmd.id)}
                                  className={`h-7 px-2.5 rounded-full text-xs font-medium whitespace-nowrap border transition-colors cursor-pointer shrink-0 ${
                                    ativa
                                      ? 'bg-emerald-800 text-white border-emerald-800'
                                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                  }`}
                                >
                                  {cmd.numeroComanda ? `#${cmd.numeroComanda} ` : ''}
                                  {cmd.nomeCliente || 'Comanda'}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )
        }
        footer={
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-600">
                {escopoPedidosEfetivo === 'todas' && gruposPedidosExibidos.length > 1
                  ? 'Total parcial da mesa'
                  : 'Subtotal da comanda'}
              </span>
              <span className="text-base font-bold text-slate-900 tabular-nums">
                {formatarMoeda(subtotalPedidosExibicao)}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Fechamento realizado com o garçom ou no caixa.
            </p>
          </div>
        }
      >
        {(() => {
          const modoAgrupado =
            escopoPedidosEfetivo === 'todas' && gruposPedidosExibidos.length > 1;
          const totalItensFiltradosVisiveis = gruposPedidosExibidos.reduce(
            (acc, g) => acc + g.itensFiltrados.length,
            0
          );

          if (!modoAgrupado) {
            const grupoAtual = gruposPedidosExibidos[0];
            const itensLista = grupoAtual ? grupoAtual.itensFiltrados : [];
            const totalItensGrupo = grupoAtual ? grupoAtual.itens.length : 0;

            return (
              <div className="space-y-3">
                {/* Cabeçalho compacto da comanda selecionada */}
                <div className="bg-white rounded-2xl border border-slate-200/80 p-3 flex items-center justify-between gap-2.5 shadow-2xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-xs font-bold flex items-center justify-center shrink-0">
                      {grupoAtual ? grupoAtual.iniciais : 'CM'}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {grupoAtual ? grupoAtual.rotulo : rotuloComandaAtiva}
                      </p>
                      <p className="text-xs text-slate-500">
                        {totalItensGrupo === 1 ? '1 item pedido' : `${totalItensGrupo} itens pedidos`}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setDrawerPedidosAberto(false);
                      setEtapaCardapioAberta(false);
                    }}
                    className="h-8 px-3 rounded-full bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-emerald-700 shrink-0 cursor-pointer transition-colors"
                  >
                    Trocar
                  </button>
                </div>

                {itensLista.length === 0 ? (
                  <div className="bg-white rounded-2xl border border-slate-200/80 py-7 px-4 text-center space-y-2 shadow-2xs">
                    <IlustracaoPedidosVazios />
                    <p className="text-sm font-semibold text-slate-800">
                      {totalItensGrupo > 0 && temFiltroPedidosAtivo
                        ? 'Nenhum pedido neste filtro'
                        : 'Nenhum pedido enviado'}
                    </p>
                    <p className="text-xs text-slate-400">
                      {totalItensGrupo > 0 && temFiltroPedidosAtivo
                        ? 'Altere ou limpe o filtro acima para visualizar os itens.'
                        : 'Escolha itens do cardápio para acompanhar o preparo aqui.'}
                    </p>
                    {totalItensGrupo > 0 && temFiltroPedidosAtivo && (
                      <button
                        type="button"
                        onClick={() => {
                          setFiltroStatusPedido('todos');
                          setBuscaComandaPedidos('');
                        }}
                        className="h-8 px-3.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        Limpar filtro
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl border border-slate-200/80 divide-y divide-slate-100 overflow-hidden shadow-2xs">
                    {itensLista.map((item) => {
                      const statusBadge = rotuloStatusPreparo(item.statusCozinha);
                      return (
                        <div
                          key={item.id}
                          className="p-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-8 h-8 rounded-xl bg-slate-50 border border-slate-200/80 text-xs font-bold text-slate-800 flex items-center justify-center shrink-0 tabular-nums">
                              {item.quantidade}x
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {item.produto.nome}
                              </p>
                              {item.observacao && (
                                <p className="text-xs text-sky-700 mt-0.5 truncate">
                                  Obs.: {item.observacao}
                                </p>
                              )}
                              <p className="text-xs text-slate-500 tabular-nums mt-0.5">
                                {formatarMoeda(Number(item.produto.preco || 0) * item.quantidade)}
                              </p>
                            </div>
                          </div>

                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border shrink-0 ${statusBadge.classe}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${statusBadge.ponto}`} />
                            <span>{statusBadge.texto}</span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          }

          if (gruposPedidosExibidos.length === 0 || (temFiltroPedidosAtivo && totalItensFiltradosVisiveis === 0)) {
            return (
              <div className="bg-white rounded-2xl border border-slate-200/80 py-7 px-4 text-center space-y-2 shadow-2xs">
                <IlustracaoPedidosVazios />
                <p className="text-sm font-semibold text-slate-800">
                  Nenhum pedido neste filtro
                </p>
                <p className="text-xs text-slate-400">
                  Ajuste a busca ou o filtro de status para visualizar outras comandas.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setFiltroStatusPedido('todos');
                    setBuscaComandaPedidos('');
                    setEscopoPedidos('todas');
                  }}
                  className="h-8 px-3.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  Limpar filtros
                </button>
              </div>
            );
          }

          return (
            <div className="space-y-2.5">
              {gruposPedidosExibidos.map((grupo) => {
                if (filtroStatusPedido !== 'todos' && grupo.itensFiltrados.length === 0) {
                  return null;
                }
                const recolhida = comandasRecolhidasPedidos.includes(grupo.id);

                return (
                  <section
                    key={grupo.id}
                    className={`bg-white rounded-2xl border overflow-hidden shadow-2xs transition-colors ${
                      grupo.ehMinha ? 'border-emerald-200/90' : 'border-slate-200/80'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => alternarComandaRecolhida(grupo.id)}
                      aria-expanded={!recolhida}
                      className="w-full px-3.5 py-3 flex items-center justify-between gap-2.5 hover:bg-slate-50/70 transition-colors cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-8 h-8 rounded-xl border text-xs font-bold flex items-center justify-center shrink-0 ${
                            grupo.ehMinha
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : 'bg-slate-50 border-slate-200/80 text-slate-700'
                          }`}
                        >
                          {grupo.iniciais}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                              {grupo.rotulo}
                            </p>
                            {grupo.ehMinha && (
                              <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold leading-none shrink-0">
                                Sua
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-400">
                            {grupo.itensFiltrados.length}{' '}
                            {grupo.itensFiltrados.length === 1 ? 'item' : 'itens'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs sm:text-sm font-bold text-slate-900 tabular-nums">
                          {formatarMoeda(grupo.subtotal)}
                        </span>
                        <LucideIcons.ChevronDown
                          size={15}
                          className={`text-slate-400 transition-transform duration-200 ${
                            recolhida ? '' : 'rotate-180'
                          }`}
                        />
                      </div>
                    </button>

                    <div className={`qr-collapse ${!recolhida ? 'qr-collapse-open' : ''}`}>
                      <div className="qr-collapse-inner">
                        {grupo.itensFiltrados.length === 0 ? (
                          <div className="px-3.5 py-3 border-t border-slate-100 text-xs text-slate-400">
                            Nenhum item enviado nesta comanda ainda.
                          </div>
                        ) : (
                          <div className="border-t border-slate-100 divide-y divide-slate-100">
                            {grupo.itensFiltrados.map((item) => {
                              const statusBadge = rotuloStatusPreparo(item.statusCozinha);
                              return (
                                <div
                                  key={item.id}
                                  className="px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span className="w-7 h-7 rounded-lg bg-slate-50 border border-slate-200/80 text-xs font-bold text-slate-800 flex items-center justify-center shrink-0 tabular-nums">
                                      {item.quantidade}x
                                    </span>
                                    <div className="min-w-0">
                                      <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                                        {item.produto.nome}
                                      </p>
                                      {item.observacao && (
                                        <p className="text-xs text-sky-700 truncate">
                                          Obs.: {item.observacao}
                                        </p>
                                      )}
                                      <p className="text-xs text-slate-500 tabular-nums">
                                        {formatarMoeda(
                                          Number(item.produto.preco || 0) * item.quantidade
                                        )}
                                      </p>
                                    </div>
                                  </div>

                                  <span
                                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold border shrink-0 ${statusBadge.classe}`}
                                  >
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full ${statusBadge.ponto}`}
                                    />
                                    <span>{statusBadge.texto}</span>
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          );
        })()}
      </ModalBase>
    </div>
  );
}
