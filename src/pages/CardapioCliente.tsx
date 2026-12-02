// src/pages/CardapioCliente.tsx
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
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
  mesa?: {
    numero: number;
    status: 'livre' | 'ocupada';
    exige_codigo_abertura: boolean;
  };
  categorias?: Categoria[];
  produtos?: Produto[];
  comandas_mesa?: ComandaMesaPublica[];
  meus_itens?: ItemComanda[];
  codigo_mesa_compartilhavel?: string | null;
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
  codigoMesa: string;
}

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

function CenaHeroPraia5D() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden select-none">
      {/* Grade arquitetônica sutil */}
      <svg
        viewBox="0 0 480 220"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full text-slate-300/45"
        fill="none"
      >
        <defs>
          <pattern id="qr-hero-grid" width="32" height="32" patternUnits="userSpaceOnUse">
            <path d="M 32 0 L 0 0 0 32" stroke="currentColor" strokeWidth="0.6" />
          </pattern>
        </defs>
        <rect width="480" height="220" fill="url(#qr-hero-grid)" />
        {/* Ondas topográficas na base do hero */}
        <path
          d="M 0 184 Q 120 164 240 184 T 480 184"
          stroke="currentColor"
          strokeWidth="1"
          className="text-emerald-600/20"
        />
        <path
          d="M 0 198 Q 120 178 240 198 T 480 198"
          stroke="currentColor"
          strokeWidth="0.9"
          strokeDasharray="4 4"
          className="text-emerald-600/20"
        />
      </svg>

      {/* Guarda-Sol 5D Wireframe à Esquerda */}
      <div className="absolute -left-6 -top-2 w-36 h-36 text-slate-600/25 animate-wireframe-guardasol-5d">
        <svg viewBox="0 0 180 180" className="w-full h-full" fill="none" strokeLinecap="round">
          <ellipse
            cx="90"
            cy="84"
            rx="66"
            ry="16"
            stroke="currentColor"
            strokeWidth="0.9"
            strokeDasharray="4 4"
          />
          <path d="M 30 84 C 44 40, 136 40, 150 84" stroke="currentColor" strokeWidth="1.6" />
          <path
            d="M 30 84 Q 60 74 90 84 Q 120 74 150 84"
            stroke="currentColor"
            strokeWidth="1.3"
          />
          <path d="M 90 46 L 90 84" stroke="currentColor" strokeWidth="1.2" />
          <path d="M 90 46 Q 66 58 62 82" stroke="currentColor" strokeWidth="1" />
          <path d="M 90 46 Q 114 58 118 82" stroke="currentColor" strokeWidth="1" />
          <line x1="90" y1="84" x2="90" y2="148" stroke="currentColor" strokeWidth="1.6" />
          <ellipse cx="90" cy="150" rx="22" ry="6" stroke="currentColor" strokeWidth="1" />
        </svg>
      </div>

      {/* Coco Verde Geodésico 5D com Canudo à Direita */}
      <div className="absolute -right-6 bottom-0 w-36 h-36 text-emerald-700/25 animate-wireframe-coco-5d">
        <svg viewBox="0 0 180 180" className="w-full h-full" fill="none" strokeLinecap="round">
          <ellipse
            cx="92"
            cy="108"
            rx="64"
            ry="18"
            transform="rotate(-14 92 108)"
            stroke="currentColor"
            strokeWidth="0.9"
            strokeDasharray="4 4"
          />
          <path
            d="M 98 72 L 114 38 C 116 32, 121 30, 127 31 L 148 35"
            stroke="currentColor"
            strokeWidth="2"
          />
          <ellipse
            cx="90"
            cy="74"
            rx="24"
            ry="8"
            transform="rotate(-7 90 74)"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <path
            d="M 66 78 C 52 98, 56 130, 78 142 C 95 151, 114 144, 124 126 C 132 109, 127 86, 113 72"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <path d="M 78 82 C 70 102, 72 128, 86 144" stroke="currentColor" strokeWidth="0.9" />
          <path d="M 102 80 C 108 100, 108 126, 98 144" stroke="currentColor" strokeWidth="0.9" />
          <path
            d="M 60 104 Q 92 118 124 100"
            stroke="currentColor"
            strokeWidth="0.9"
            strokeDasharray="3 3"
          />
          <circle cx="92" cy="108" r="2.2" fill="currentColor" />
          <circle cx="113" cy="72" r="2" fill="currentColor" />
        </svg>
      </div>
    </div>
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
} {
  if (status === 'pronto') {
    return {
      texto: 'Pronto',
      classe: 'bg-emerald-50 text-emerald-700 border-emerald-200'
    };
  }
  if (status === 'preparo') {
    return {
      texto: 'Preparando',
      classe: 'bg-amber-50 text-amber-700 border-amber-200'
    };
  }
  if (status === 'entregue') {
    return {
      texto: 'Entregue',
      classe: 'bg-slate-100 text-slate-600 border-slate-200'
    };
  }
  return {
    texto: 'Na fila',
    classe: 'bg-sky-50 text-sky-700 border-sky-200'
  };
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
  const [qtdModal, setQtdModal] = useState<number>(1);
  const [obsModal, setObsModal] = useState<string>('');

  const [drawerSacolaAberto, setDrawerSacolaAberto] = useState<boolean>(false);
  const [drawerPedidosAberto, setDrawerPedidosAberto] = useState<boolean>(false);
  const [mostrarVinculoManual, setMostrarVinculoManual] = useState<boolean>(false);

  const [comandaAtivaId, setComandaAtivaId] = useState<string | null>(null);
  const [modoComanda, setModoComanda] = useState<'autorizada' | 'nova' | null>(null);
  const [comandaRascunho, setComandaRascunho] = useState<ComandaRascunho | null>(null);
  const [expandirNovaComanda, setExpandirNovaComanda] = useState<boolean>(false);
  const [comandaSelecionandoPinId, setComandaSelecionandoPinId] = useState<string | null>(null);
  const [pinVinculoInput, setPinVinculoInput] = useState<string>('');
  const [comandaExistenteAlvo, setComandaExistenteAlvo] = useState<string>('');

  const [nomeClienteInput, setNomeClienteInput] = useState<string>('');
  const [numeroComandaInput, setNumeroComandaInput] = useState<string>('');
  const [codigoMesaInput, setCodigoMesaInput] = useState<string>('');

  const [enviandoPedido, setEnviandoPedido] = useState<boolean>(false);
  const [vinculandoComanda, setVinculandoComanda] = useState<boolean>(false);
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

  const comandasAutorizadas = useMemo(
    () => comandasMesa.filter((c) => c.autorizadaNesteAparelho),
    [comandasMesa]
  );

  const comandasNaoAutorizadas = useMemo(
    () => comandasMesa.filter((c) => !c.autorizadaNesteAparelho),
    [comandasMesa]
  );

  const comandaSelecionadaAtual = useMemo(
    () => comandasAutorizadas.find((c) => c.id === comandaAtivaId) || comandasAutorizadas[0] || null,
    [comandasAutorizadas, comandaAtivaId]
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
    const comMidia = produtos.filter((p) => {
      const disponivel = p.estoque === undefined || p.estoque === null || p.estoque > 0;
      return Boolean(p.imagem_url) && disponivel;
    });
    if (comMidia.length === 0) return [];

    const jaUsados = new Set<number>();
    const selecionados: SlideCampanhaCardapio[] = [];

    const tentarAdicionar = (
      match: (cat: string) => boolean,
      selo: string,
      subtitulo: string
    ) => {
      const prod = comMidia.find(
        (p) => !jaUsados.has(p.id) && match(normalizarTexto(p.categoria))
      );
      if (!prod || !prod.imagem_url) return;
      jaUsados.add(prod.id);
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
    setQtdModal(1);
    setObsModal('');
  };

  const confirmarModalProduto = () => {
    if (!produtoModal) return;
    adicionarNaSacola(produtoModal, qtdModal, obsModal);
    setProdutoModal(null);
  };

  const handleVincularComandaExistente = async (
    comandaId: string,
    codigo: string,
    abrirCardapioAoConcluir = false
  ) => {
    if (!token || vinculandoComanda) return;
    setErroAcao(null);
    setErroEtapaInicial(null);
    setVinculandoComanda(true);
    try {
      const { error } = await supabase.rpc('vincular_comanda_qrcode', {
        p_qr_token: token,
        p_comanda_id: comandaId,
        p_codigo_mesa: codigo.trim(),
        p_chave_dispositivo: chaveDispositivo
      });

      if (error) {
        throw new Error(error.message || 'Não foi possível vincular a comanda.');
      }

      setComandaAtivaId(comandaId);
      setModoComanda('autorizada');
      setComandaRascunho(null);
      setComandaSelecionandoPinId(null);
      setPinVinculoInput('');
      setCodigoMesaInput('');
      setMostrarVinculoManual(false);
      await carregarCardapio(true);
      if (abrirCardapioAoConcluir) {
        setEtapaCardapioAberta(true);
      }
      mostrarToast('Comanda vinculada neste celular!');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Código incorreto.';
      setErroAcao(msg);
      setErroEtapaInicial(msg);
    } finally {
      setVinculandoComanda(false);
    }
  };

  const handleConfirmarNovaComandaInicial = () => {
    setErroEtapaInicial(null);
    const nomeLimpo = nomeClienteInput.replace(/[|#\r\n\t]+/g, ' ').trim().toUpperCase();
    const numLimpo = numeroComandaInput.replace(/\D/g, '');
    const codigoLimpo = codigoMesaInput.replace(/\D/g, '');
    const exigeCodigo = Boolean(dados?.mesa?.exige_codigo_abertura);

    if (nomeLimpo.length < 2 || nomeLimpo.length > 40) {
      setErroEtapaInicial('Informe seu nome ou apelido (entre 2 e 40 caracteres).');
      return;
    }

    if (numLimpo) {
      const numInt = parseInt(numLimpo, 10);
      if (!Number.isFinite(numInt) || numInt < 1 || numInt > 99999) {
        setErroEtapaInicial('Informe um número de cartão válido (1 a 99999) ou deixe em branco.');
        return;
      }
      const conflitoNum = comandasMesa.find(
        (c) => c.numeroComanda && parseInt(c.numeroComanda, 10) === numInt
      );
      if (conflitoNum) {
        setErroEtapaInicial(
          `A comanda #${numInt} já está aberta nesta mesa. Selecione-a na lista acima.`
        );
        return;
      }
    } else {
      const conflitoNome = comandasMesa.find(
        (c) => !c.numeroComanda && normalizarTexto(c.nomeCliente) === normalizarTexto(nomeLimpo)
      );
      if (conflitoNome) {
        setErroEtapaInicial(
          `Já existe uma comanda aberta para ${nomeLimpo} nesta mesa. Adicione seu sobrenome ou entre na comanda acima.`
        );
        return;
      }
    }

    if (exigeCodigo && codigoLimpo.length !== 4) {
      setErroEtapaInicial('Digite o código de 4 dígitos fornecido pelo garçom da mesa.');
      return;
    }

    setComandaRascunho({
      nomeCliente: nomeLimpo,
      numeroComanda: numLimpo ? String(parseInt(numLimpo, 10)) : '',
      codigoMesa: codigoLimpo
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
        p_codigo_mesa: !usandoAutorizada ? comandaRascunho?.codigoMesa || null : null,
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
      setCodigoMesaInput('');
      setDrawerSacolaAberto(false);
      if (resultado.comanda_id) {
        setComandaAtivaId(resultado.comanda_id);
        setModoComanda('autorizada');
      }
      await carregarCardapio(true);
      setMostrarVinculoManual(false);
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
            <h3 className="text-sm font-semibold text-slate-900 leading-snug line-clamp-2">
              {produto.nome}
            </h3>
            {mostrarSubcategoria && (
              <p className="text-xs text-slate-500 leading-snug line-clamp-2">
                {produto.subcategoria}
              </p>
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

          <p className="text-base font-bold text-emerald-950 tabular-nums pt-2">
            {formatarMoeda(Number(produto.preco || 0))}
          </p>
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
        : tipoErro === 'ESTABELECIMENTO_INDISPONIVEL'
          ? 'Cardápio temporariamente indisponível'
          : 'QR Code não encontrado';

    const descricao =
      tipoErro === 'QR_PAUSADO'
        ? `O autoatendimento da Mesa ${String(dados?.numero_mesa ?? '').padStart(2, '0')} foi pausado. Solicite atendimento ao garçom.`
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
  const exigeCodigoAbertura = Boolean(dados.mesa?.exige_codigo_abertura);
  const mesaAguardandoAberturaGarcom = exigeCodigoAbertura && dados.mesa?.status !== 'ocupada';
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
  // ETAPA 1 — ENTRADA 5D WIREFRAME E SELEÇÃO / ABERTURA DE COMANDA DA MESA
  // ============================================================================
  if (!etapaCardapioAberta) {
    return (
      <div className="min-h-dvh bg-slate-100/80 text-slate-900 flex flex-col justify-center py-6 px-4 pt-safe pb-safe relative overflow-hidden">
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
          <div className="bg-white/95 backdrop-blur-md rounded-3xl border border-slate-200/80 ring-1 ring-white shadow-sm overflow-hidden">
            {/* Hero 5D Wireframe Praia da Barraca */}
            <header className="relative overflow-hidden bg-linear-to-b from-slate-50 via-white to-slate-50/70 border-b border-slate-100 px-5 pt-6 pb-5 text-center">
              <CenaHeroPraia5D />

              <div className="relative z-10 flex flex-col items-center">
                <EmblemaMarca5D tamanho="lg" />

                <span className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 border border-slate-200/90 shadow-2xs text-xs font-bold tracking-wider text-slate-700 uppercase">
                  <LucideIcons.Umbrella size={12} className="text-emerald-700" />
                  <span>Mesa {numeroMesaFmt}</span>
                </span>

                <h1 className="mt-2.5 text-lg sm:text-xl font-semibold tracking-tight text-slate-900 leading-snug">
                  {dados.estabelecimento}
                </h1>
                <p className="mt-1 text-xs text-slate-500">
                  Selecione sua comanda ou abra uma individual
                </p>
              </div>
            </header>

            {/* Corpo unificado de seleção/abertura */}
            <div className="p-4 space-y-3">
              {/* Comandas já conectadas a este celular */}
              {comandasAutorizadas.length > 0 && (
                <div className="space-y-2">
                  {comandasAutorizadas.map((cmd) => (
                    <button
                      key={cmd.id}
                      type="button"
                      onClick={() => {
                        setComandaAtivaId(cmd.id);
                        setModoComanda('autorizada');
                        setComandaRascunho(null);
                        setEtapaCardapioAberta(true);
                      }}
                      className="w-full p-3.5 rounded-2xl bg-emerald-50/70 hover:bg-emerald-50 border border-emerald-200/90 flex items-center justify-between gap-3 text-left transition-all active:scale-95 cursor-pointer group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-10 h-10 rounded-xl bg-white border border-emerald-200/80 text-emerald-700 shadow-2xs flex items-center justify-center shrink-0">
                          <LucideIcons.UserCheck size={17} />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">
                            {cmd.numeroComanda ? `#${cmd.numeroComanda} ` : ''}
                            {cmd.nomeCliente || 'Comanda da Mesa'}
                          </p>
                          <p className="text-xs text-emerald-700 font-medium">
                            Conectada a este celular
                          </p>
                        </div>
                      </div>

                      <span className="px-3.5 py-2 rounded-full bg-emerald-800 group-hover:bg-emerald-900 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors">
                        <span>Entrar</span>
                        <LucideIcons.ArrowRight size={14} />
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {/* Outras comandas abertas na mesa */}
              {comandasNaoAutorizadas.length > 0 && (
                <div className="rounded-2xl bg-slate-50/80 border border-slate-200/70 divide-y divide-slate-200/60 overflow-hidden">
                  <div className="px-3.5 py-2 flex items-center justify-between text-xs font-medium text-slate-500">
                    <span>Outras comandas na mesa</span>
                    <span className="tabular-nums text-slate-400">
                      {comandasNaoAutorizadas.length}
                    </span>
                  </div>

                  {comandasNaoAutorizadas.map((cmd) => {
                    const selecionada = comandaSelecionandoPinId === cmd.id;
                    return (
                      <div key={cmd.id} className="px-3.5 py-3 hover:bg-white/70 transition-colors">
                        <button
                          type="button"
                          onClick={() => {
                            setErroEtapaInicial(null);
                            setPinVinculoInput('');
                            setComandaSelecionandoPinId(selecionada ? null : cmd.id);
                          }}
                          className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-xl bg-white border border-slate-200/80 text-slate-600 shadow-2xs flex items-center justify-center shrink-0">
                              <LucideIcons.User size={14} />
                            </span>
                            <p className="text-sm font-semibold text-slate-800 truncate">
                              {cmd.numeroComanda ? `#${cmd.numeroComanda} ` : ''}
                              {cmd.nomeCliente || 'Comanda da Mesa'}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200/80 text-xs font-medium text-slate-500">
                              PIN
                            </span>
                            <LucideIcons.ChevronRight
                              size={15}
                              className={`text-slate-400 transition-transform ${
                                selecionada ? 'rotate-90 text-emerald-700' : ''
                              }`}
                            />
                          </div>
                        </button>

                        {selecionada && (
                          <div className="animate-qr-stage pt-3 space-y-2">
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                inputMode="numeric"
                                maxLength={4}
                                value={pinVinculoInput}
                                onChange={(e) =>
                                  setPinVinculoInput(e.target.value.replace(/\D/g, ''))
                                }
                                placeholder="Código 4 dígitos"
                                className="flex-1 h-10 px-3 rounded-xl bg-white border border-slate-200/90 text-sm text-center font-semibold tracking-widest text-slate-900 tabular-nums focus:border-emerald-500 outline-none"
                              />
                              <button
                                type="button"
                                disabled={vinculandoComanda || pinVinculoInput.trim().length !== 4}
                                onClick={() =>
                                  void handleVincularComandaExistente(cmd.id, pinVinculoInput, true)
                                }
                                className="h-10 px-4 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer active:scale-95 transition-all shrink-0"
                              >
                                {vinculandoComanda ? 'Validando...' : 'Acessar'}
                              </button>
                            </div>
                            <p className="text-xs text-slate-500">
                              Solicite o código de 4 dígitos ao titular ou ao garçom.
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Abertura de nova comanda individual */}
              {comandasMesa.length > 0 && !mostrarFormNovaComanda ? (
                <button
                  type="button"
                  onClick={() => {
                    setErroEtapaInicial(null);
                    setExpandirNovaComanda(true);
                  }}
                  className="w-full h-11 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer active:scale-95 transition-all"
                >
                  <LucideIcons.UserPlus size={15} />
                  <span>Nova comanda individual</span>
                </button>
              ) : (
                <div className="rounded-2xl bg-slate-50/90 border border-slate-200/80 p-3.5 space-y-3 animate-qr-stage">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-lg bg-white border border-slate-200/80 text-emerald-700 flex items-center justify-center shrink-0">
                        <LucideIcons.UserPlus size={14} />
                      </span>
                      <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                        {comandasMesa.length === 0
                          ? 'Abrir minha comanda'
                          : 'Nova comanda individual'}
                      </h2>
                    </div>
                    {comandasMesa.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExpandirNovaComanda(false)}
                        className="text-xs font-medium text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        Fechar
                      </button>
                    )}
                  </div>

                  {mesaAguardandoAberturaGarcom ? (
                    <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-3 space-y-2.5 text-xs text-amber-900">
                      <div className="flex items-start gap-2">
                        <LucideIcons.Lock size={15} className="text-amber-700 shrink-0 mt-0.5" />
                        <p>
                          Peça ao garçom a abertura da mesa e o código de 4 dígitos para iniciar sua comanda.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setModoComanda(null);
                          setComandaRascunho(null);
                          setEtapaCardapioAberta(true);
                        }}
                        className="w-full h-9 rounded-xl bg-white hover:bg-amber-100/70 border border-amber-300 text-amber-900 font-semibold cursor-pointer transition-colors"
                      >
                        Apenas consultar cardápio
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="space-y-1">
                        <label
                          htmlFor="etapa1-nome"
                          className="text-xs font-medium text-slate-600 block"
                        >
                          Seu nome ou apelido *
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
                          placeholder="Ex.: THAMIRES SILVA"
                          className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200/90 text-sm text-slate-900 uppercase placeholder:normal-case focus:border-emerald-500 outline-none"
                        />
                      </div>

                      <div
                        className={`grid gap-2.5 ${
                          exigeCodigoAbertura ? 'grid-cols-2' : 'grid-cols-1'
                        }`}
                      >
                        <div className="space-y-1">
                          <label
                            htmlFor="etapa1-cartao"
                            className="text-xs font-medium text-slate-600 block"
                          >
                            Nº cartão/ficha (opcional)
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
                            placeholder="Se tiver ficha"
                            className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200/90 text-sm text-slate-900 tabular-nums focus:border-emerald-500 outline-none"
                          />
                        </div>

                        {exigeCodigoAbertura && (
                          <div className="space-y-1">
                            <label
                              htmlFor="etapa1-pin"
                              className="text-xs font-medium text-slate-600 block"
                            >
                              Código da mesa *
                            </label>
                            <input
                              id="etapa1-pin"
                              type="text"
                              inputMode="numeric"
                              maxLength={4}
                              value={codigoMesaInput}
                              onChange={(e) => {
                                setCodigoMesaInput(e.target.value.replace(/\D/g, ''));
                                setErroEtapaInicial(null);
                              }}
                              placeholder="4 dígitos"
                              className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200/90 text-sm text-slate-900 tabular-nums focus:border-emerald-500 outline-none"
                            />
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={handleConfirmarNovaComandaInicial}
                        className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold uppercase tracking-wider inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer active:scale-95 transition-all"
                      >
                        <span>Abrir comanda e ver cardápio</span>
                        <LucideIcons.ArrowRight size={15} />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {erroEtapaInicial && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 flex items-start gap-2 text-xs text-rose-700">
                  <LucideIcons.AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>{erroEtapaInicial}</span>
                </div>
              )}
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
                setMostrarVinculoManual(false);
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

      {/* Modal Centralizado: Detalhes do Produto & Observação */}
      {produtoModal && (
        <div
          className="animate-qr-backdrop fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setProdutoModal(null)}
        >
          <div
            className="animate-qr-modal w-full max-w-md max-h-full bg-white rounded-3xl border border-slate-200/80 ring-1 ring-slate-900/5 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-emerald-700 uppercase">
                  {produtoModal.categoria}
                </p>
                <h3 className="text-base font-bold text-slate-900 leading-snug">
                  {produtoModal.nome}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setProdutoModal(null)}
                aria-label="Fechar"
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer shrink-0"
              >
                <LucideIcons.X size={16} />
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto">
              {produtoModal.imagem_url && (
                <div className="w-full h-44 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-center overflow-hidden p-2">
                  <img
                    src={produtoModal.imagem_url}
                    alt={produtoModal.nome}
                    className="max-h-full max-w-full object-contain rounded-xl"
                  />
                </div>
              )}

              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xl font-bold text-emerald-950 tabular-nums">
                    {formatarMoeda(Number(produtoModal.preco || 0))}
                  </span>
                  {!subcategoriaEhRedundante(produtoModal.nome, produtoModal.subcategoria) && (
                    <p className="text-xs text-slate-500 mt-0.5">{produtoModal.subcategoria}</p>
                  )}
                </div>

                <div className="flex items-center gap-2 bg-slate-100 rounded-full p-1">
                  <button
                    type="button"
                    onClick={() => setQtdModal((q) => Math.max(1, q - 1))}
                    aria-label="Diminuir"
                    className="w-8 h-8 rounded-full bg-white text-slate-700 flex items-center justify-center shadow-2xs cursor-pointer active:scale-90 transition-transform"
                  >
                    <LucideIcons.Minus size={14} />
                  </button>
                  <span className="w-7 text-center text-sm font-bold tabular-nums">
                    {qtdModal}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const disp = obterDisponivelParaAdicionar(produtoModal);
                      if (disp !== null && qtdModal >= disp) {
                        mostrarToast(`Restam ${disp} un. disponíveis.`, 'erro');
                        return;
                      }
                      setQtdModal((q) => Math.min(50, q + 1));
                    }}
                    aria-label="Aumentar"
                    className="w-8 h-8 rounded-full bg-white text-slate-700 flex items-center justify-center shadow-2xs cursor-pointer active:scale-90 transition-transform"
                  >
                    <LucideIcons.Plus size={14} />
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="obs-item-qr" className="text-xs font-medium text-slate-700 block">
                  Observação para a cozinha / bar (opcional)
                </label>
                <textarea
                  id="obs-item-qr"
                  rows={2}
                  maxLength={140}
                  value={obsModal}
                  onChange={(e) => setObsModal(e.target.value)}
                  placeholder="Ex.: Sem cebola, bem gelada, com limão e sal..."
                  className="w-full p-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-500 outline-none resize-none"
                />
              </div>

              <button
                type="button"
                onClick={confirmarModalProduto}
                className="w-full h-12 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all"
              >
                <span>Adicionar à sacola</span>
                <span>·</span>
                <span className="tabular-nums">
                  {formatarMoeda(Number(produtoModal.preco || 0) * qtdModal)}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Centralizado: Sacola */}
      {drawerSacolaAberto && (
        <div
          className="animate-qr-backdrop fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !enviandoPedido && setDrawerSacolaAberto(false)}
        >
          <div
            className="animate-qr-modal w-full max-w-md max-h-full bg-white rounded-3xl border border-slate-200/80 ring-1 ring-slate-900/5 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0">
                  <LucideIcons.ShoppingBag size={17} />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Sua Sacola</h3>
                  <p className="text-xs text-slate-500">Mesa {numeroMesaFmt}</p>
                </div>
              </div>
              <button
                type="button"
                disabled={enviandoPedido}
                onClick={() => setDrawerSacolaAberto(false)}
                aria-label="Fechar sacola"
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <LucideIcons.X size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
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

            <div className="px-4 py-3.5 border-t border-slate-100 bg-slate-50/50 space-y-2.5">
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
                className="w-full h-12 rounded-full bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all"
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
          </div>
        </div>
      )}

      {/* Modal Centralizado e Limpo: Meus Pedidos */}
      {drawerPedidosAberto && (
        <div
          className="animate-qr-backdrop fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDrawerPedidosAberto(false)}
        >
          <div
            className="animate-qr-modal w-full max-w-md max-h-full bg-white rounded-3xl border border-slate-200/80 ring-1 ring-slate-900/5 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Cabeçalho limpo */}
            <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-2xl bg-slate-50 border border-slate-200/80 text-slate-700 flex items-center justify-center shrink-0">
                  <LucideIcons.ReceiptText size={17} />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Meus Pedidos</h3>
                  <p className="text-xs text-slate-500">Mesa {numeroMesaFmt}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerPedidosAberto(false)}
                aria-label="Fechar pedidos"
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <LucideIcons.X size={16} />
              </button>
            </div>

            {/* Barra de comanda ativa + PIN compacto */}
            <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide min-w-0">
                {comandasAutorizadas.length > 0 ? (
                  comandasAutorizadas.map((cmd) => {
                    const ativa = cmd.id === comandaSelecionadaAtual?.id;
                    return (
                      <button
                        key={cmd.id}
                        type="button"
                        onClick={() => setComandaAtivaId(cmd.id)}
                        className={`h-7 px-3 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer ${
                          ativa
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {cmd.numeroComanda ? `#${cmd.numeroComanda} ` : ''}
                        {cmd.nomeCliente || 'Comanda'}
                      </button>
                    );
                  })
                ) : (
                  <span className="text-xs font-medium text-slate-600 truncate">
                    {rotuloComandaAtiva}
                  </span>
                )}
              </div>

              {dados.codigo_mesa_compartilhavel && (
                <span
                  title="PIN de 4 dígitos para compartilhar com acompanhantes na mesma mesa"
                  className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-xs font-semibold tabular-nums shrink-0"
                >
                  PIN {dados.codigo_mesa_compartilhavel}
                </span>
              )}
            </div>

            {/* Lista de itens pedidos */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {itensComandaExibicao.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <div className="w-11 h-11 rounded-2xl bg-slate-50 border border-slate-200/80 text-slate-400 flex items-center justify-center mx-auto">
                    <LucideIcons.UtensilsCrossed size={20} />
                  </div>
                  <p className="text-sm font-semibold text-slate-800">Nenhum pedido enviado</p>
                  <p className="text-xs text-slate-400">
                    Escolha itens do cardápio para acompanhar o preparo aqui.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {itensComandaExibicao.map((item) => {
                    const statusBadge = rotuloStatusPreparo(item.statusCozinha);
                    return (
                      <div
                        key={item.id}
                        className="p-3 rounded-2xl bg-slate-50/80 border border-slate-200/60 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-8 h-8 rounded-xl bg-white border border-slate-200/80 text-xs font-bold text-slate-800 flex items-center justify-center shrink-0 tabular-nums">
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
                          className={`px-2.5 py-1 rounded-full text-xs font-semibold border shrink-0 ${statusBadge.classe}`}
                        >
                          {statusBadge.texto}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Ação discreta sob demanda para vincular/trocar comanda */}
              {comandasNaoAutorizadas.length > 0 && (
                <div className="pt-1">
                  {!mostrarVinculoManual ? (
                    <button
                      type="button"
                      onClick={() => {
                        setErroAcao(null);
                        setMostrarVinculoManual(true);
                      }}
                      className="w-full py-2 text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <LucideIcons.Plus size={13} />
                      <span>Vincular ou trocar comanda</span>
                    </button>
                  ) : (
                    <div className="animate-qr-stage rounded-2xl bg-slate-50 border border-slate-200/80 p-3 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-semibold text-slate-700">
                          Vincular comanda da mesa
                        </p>
                        <button
                          type="button"
                          onClick={() => setMostrarVinculoManual(false)}
                          className="text-xs text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                      <select
                        value={comandaExistenteAlvo || comandasNaoAutorizadas[0].id}
                        onChange={(e) => setComandaExistenteAlvo(e.target.value)}
                        className="w-full h-9 px-3 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-800 outline-none"
                      >
                        {comandasNaoAutorizadas.map((cmd) => (
                          <option key={cmd.id} value={cmd.id}>
                            {cmd.numeroComanda ? `#${cmd.numeroComanda} ` : ''}
                            {cmd.nomeCliente || 'Comanda da Mesa'}
                          </option>
                        ))}
                      </select>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={codigoMesaInput}
                          onChange={(e) => setCodigoMesaInput(e.target.value.replace(/\D/g, ''))}
                          placeholder="PIN 4 dígitos"
                          className="flex-1 h-9 px-3 rounded-xl bg-white border border-slate-200 text-sm text-center font-semibold tracking-widest text-slate-900 tabular-nums outline-none"
                        />
                        <button
                          type="button"
                          disabled={vinculandoComanda || codigoMesaInput.trim().length !== 4}
                          onClick={() =>
                            void handleVincularComandaExistente(
                              comandaExistenteAlvo || comandasNaoAutorizadas[0].id,
                              codigoMesaInput
                            )
                          }
                          className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                        >
                          {vinculandoComanda ? 'Validando...' : 'Vincular'}
                        </button>
                      </div>
                      {erroAcao && <p className="text-xs text-rose-600">{erroAcao}</p>}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Rodapé de Subtotal */}
            <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-3.5 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-slate-600">Subtotal da comanda</span>
                <span className="text-base font-bold text-slate-900 tabular-nums">
                  {formatarMoeda(subtotalMeusPedidos)}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Fechamento realizado com o garçom ou no caixa.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
