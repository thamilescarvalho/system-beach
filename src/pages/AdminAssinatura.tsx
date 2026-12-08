// src/pages/AdminAssinatura.tsx
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import * as LucideIcons from '../utils/lucideIcons';
import { Header } from '../components/Header';
import { useAppContext, NOME_PADRAO_SISTEMA } from '../context/AppContext';
import { supabase } from '../lib/supabase';
import {
  obterConfiguracaoGlobalLocal,
  carregarConfiguracaoGlobalSaaS,
  calcularCiclosAssinaturaParaEmpresa,
  obterPrecoMensalModulo,
  EVENTO_CONFIG_SAAS_ATUALIZADA,
  type ConfiguracaoGlobalSaaS
} from '../utils/configuracoesSaaS';
import {
  calcularDiasRestantesModulo,
  ehModuloVigente,
  formatarDataModuloBR,
  obterModulosAdicionaisCatalogo,
  obterModulosPlanoBase,
  obterRotuloPeriodoModulo,
  type DefinicaoModuloPermissao
} from '../utils/permissoes';
import type { ModuloPermissao } from '../types';

interface ModuloCatalogoRemoto {
  id: string;
  nome: string;
  descricao: string;
  valor_mensal_sugerido: number;
  cobrado_a_parte: boolean;
  ordem: number;
}

interface EmpresaModuloDetalhe {
  modulo_id: string;
  ativo: boolean;
  valor_mensal: number;
  observacao?: string | null;
  ciclo_modulo?: string | null;
  data_vencimento?: string | null;
  cancelar_ao_vencer?: boolean;
}

interface ModuloAddOnVitrine {
  id: ModuloPermissao;
  titulo: string;
  tituloCurto: string;
  descricao: string;
  rotaPrincipal: string;
  icone: DefinicaoModuloPermissao['icone'];
  tags: readonly string[];
  beneficios: readonly string[];
  valorMensalSugerido: number;
  contratado: boolean;
  valorContratado: number;
  cicloModulo: string | null;
  dataVencimento: string | null;
  cancelarAoVencer: boolean;
}

type MotivoCancelamentoPlanoId =
  | 'temporada'
  | 'custo'
  | 'pouco_uso'
  | 'reestruturacao'
  | 'outro';

type DestinoDadosCancelamento = 'manter_dados' | 'excluir_tudo';

interface RegistroCancelamentoPlano {
  motivoId: MotivoCancelamentoPlanoId;
  motivoLabel: string;
  detalhe?: string;
  destinoDados: DestinoDadosCancelamento;
  dataSolicitacao: string;
}

const MOTIVOS_CANCELAMENTO_PLANO: ReadonlyArray<{
  id: MotivoCancelamentoPlanoId;
  label: string;
}> = [
  { id: 'temporada', label: 'Baixa temporada / fechamento temporário' },
  { id: 'custo', label: 'Redução de custos no momento' },
  { id: 'pouco_uso', label: 'Estou utilizando pouco o sistema' },
  { id: 'reestruturacao', label: 'Encerramento ou troca de operação' },
  { id: 'outro', label: 'Outro motivo' }
];

const CHAVE_CANCELAMENTO_PREFIXO = 'tsystem_cancelamento_plano_';

function lerRegistroCancelamentoLocal(empresaId?: string): RegistroCancelamentoPlano | null {
  if (!empresaId || typeof window === 'undefined') return null;
  try {
    const bruto = localStorage.getItem(`${CHAVE_CANCELAMENTO_PREFIXO}${empresaId}`);
    if (!bruto) return null;
    const parsed = JSON.parse(bruto) as Partial<RegistroCancelamentoPlano>;
    if (!parsed.motivoId || !parsed.motivoLabel || !parsed.destinoDados) return null;
    return {
      motivoId: parsed.motivoId,
      motivoLabel: parsed.motivoLabel,
      detalhe: parsed.detalhe,
      destinoDados: parsed.destinoDados,
      dataSolicitacao: parsed.dataSolicitacao || new Date().toISOString()
    };
  } catch {
    return null;
  }
}

function salvarRegistroCancelamentoLocal(
  empresaId: string,
  registro: RegistroCancelamentoPlano | null
) {
  if (typeof window === 'undefined') return;
  try {
    const chave = `${CHAVE_CANCELAMENTO_PREFIXO}${empresaId}`;
    if (!registro) {
      localStorage.removeItem(chave);
      return;
    }
    localStorage.setItem(chave, JSON.stringify(registro));
  } catch {
    // Ignora falha de storage em navegação privada
  }
}

const TAGS_CURTAS_MODULO: Partial<Record<ModuloPermissao, readonly string[]>> = {
  financeiro: ['Fluxo de Caixa', 'Contas & PIX', 'Notas de Estoque', 'Lucro & BI'],
  qrcodes: ['Cardápio na Mesa', 'Sem Baixar App', 'Direto no Bar/KDS', 'Plaquinhas Prontas']
};

const ICONES_MODULO: Record<DefinicaoModuloPermissao['icone'], LucideIcons.LucideIcon> = {
  Umbrella: LucideIcons.Umbrella,
  UtensilsCrossed: LucideIcons.UtensilsCrossed,
  Wallet: LucideIcons.Wallet,
  Package: LucideIcons.Package,
  BarChart3: LucideIcons.BarChart3,
  Users: LucideIcons.Users,
  QrCode: LucideIcons.QrCode,
  Settings: LucideIcons.Settings
};


function IlustracaoAssinaturaCocoPraia5D() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-2 -right-3 w-44 h-40 sm:w-56 sm:h-48 text-slate-300/65 select-none"
    >
      <svg viewBox="0 0 240 200" className="w-full h-full" fill="none" strokeLinecap="round" strokeLinejoin="round">
        {/* Malha isométrica financeira sutil ao fundo */}
        <path d="M 18 158 L 88 186 L 222 142" stroke="currentColor" strokeWidth="0.7" strokeDasharray="3 4" />
        <path d="M 32 132 L 98 158 L 214 118" stroke="currentColor" strokeWidth="0.7" strokeDasharray="3 4" />

        {/* Barras isométricas 5D de evolução da assinatura/receita */}
        <g className="text-emerald-600/20">
          <path d="M 38 144 L 50 139 L 50 112 L 38 117 Z" stroke="currentColor" strokeWidth="1" />
          <path d="M 50 139 L 60 144 L 60 117 L 50 112" stroke="currentColor" strokeWidth="0.9" />
          <path d="M 66 154 L 78 149 L 78 96 L 66 101 Z" stroke="currentColor" strokeWidth="1.1" />
          <path d="M 78 149 L 88 154 L 88 101 L 78 96" stroke="currentColor" strokeWidth="0.9" />
          {/* Linha de tendência crescente com vértices luminosos */}
          <path d="M 34 106 L 68 88 L 96 94 L 128 66" stroke="currentColor" strokeWidth="1.2" />
          <circle cx="34" cy="106" r="2" fill="currentColor" />
          <circle cx="68" cy="88" r="2" fill="currentColor" />
          <circle cx="128" cy="66" r="2.2" fill="currentColor" />
        </g>

        {/* Guarda-sol de praia*/}
        <g className="text-slate-400/55">
          <ellipse cx="182" cy="58" rx="44" ry="12" stroke="currentColor" strokeWidth="0.8" strokeDasharray="4 4" />
          <path d="M 142 62 C 150 28, 214 28, 222 62 Z" stroke="currentColor" strokeWidth="1.3" />
          <path d="M 182 36 L 182 62" stroke="currentColor" strokeWidth="1" />
          <path d="M 182 36 Q 164 46 162 62" stroke="currentColor" strokeWidth="0.9" />
          <path d="M 182 36 Q 200 46 202 62" stroke="currentColor" strokeWidth="0.9" />
          <line x1="182" y1="62" x2="182" y2="112" stroke="currentColor" strokeWidth="1.3" />
          <ellipse cx="182" cy="114" rx="16" ry="4.5" stroke="currentColor" strokeWidth="0.9" strokeDasharray="3 3" />
        </g>

        {/* Coco Verde com Canudo */}
        <g className="text-emerald-700/25">
          <ellipse cx="144" cy="138" rx="52" ry="15" transform="rotate(-12 144 138)" stroke="currentColor" strokeWidth="0.8" strokeDasharray="4 4" />
          {/* Canudo dobrado */}
          <path d="M 146 92 L 160 52 C 162 46, 167 44, 174 45 L 194 49" stroke="currentColor" strokeWidth="2.1" />
          <path d="M 150 92 L 162 56 L 192 52" stroke="currentColor" strokeWidth="0.9" strokeDasharray="3 3" />
          {/* Abertura e polpa concêntrica */}
          <ellipse cx="142" cy="94" rx="24" ry="8.5" transform="rotate(-8 142 94)" stroke="currentColor" strokeWidth="1.4" />
          <ellipse cx="142" cy="94" rx="16" ry="5.2" transform="rotate(-8 142 94)" stroke="currentColor" strokeWidth="0.9" />
          {/* Corpo geodésico do coco */}
          <path d="M 118 97 C 107 122, 114 156, 138 166 C 156 173, 172 162, 177 142 C 181 122, 173 102, 164 91" stroke="currentColor" strokeWidth="1.6" />
          <path d="M 131 102 C 125 126, 128 152, 141 166" stroke="currentColor" strokeWidth="0.9" />
          <path d="M 155 101 C 160 126, 159 150, 150 165" stroke="currentColor" strokeWidth="0.9" />
          <path d="M 115 130 Q 144 140, 176 127" stroke="currentColor" strokeWidth="0.8" strokeDasharray="3 3" />
        </g>
      </svg>
    </div>
  );
}


function IlustracaoFinanceiroCoco5D({ ativo }: { ativo: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute -right-1 -bottom-1 w-32 h-24 sm:w-40 sm:h-28 select-none ${
        ativo ? 'text-emerald-700/25' : 'text-slate-300/75'
      }`}
    >
      <svg viewBox="0 0 180 125" className="w-full h-full" fill="none" strokeLinecap="round" strokeLinejoin="round">

        {/* Gráfico 5D isométrico de barras ascendentes */}
        <path d="M 22 96 L 34 91 L 34 68 L 22 73 Z" stroke="currentColor" strokeWidth="1.1" />
        <path d="M 34 91 L 42 95 L 42 72 L 34 68" stroke="currentColor" strokeWidth="0.9" />

        <path d="M 48 98 L 60 93 L 60 54 L 48 59 Z" stroke="currentColor" strokeWidth="1.2" />
        <path d="M 60 93 L 68 97 L 68 58 L 60 54" stroke="currentColor" strokeWidth="0.9" />

        <path d="M 74 96 L 86 91 L 86 38 L 74 43 Z" stroke="currentColor" strokeWidth="1.3" />
        <path d="M 86 91 L 94 95 L 94 42 L 86 38" stroke="currentColor" strokeWidth="1" />

        {/* Linha de tendência crescente com nós  */}
        <path d="M 18 66 L 48 50 L 72 54 L 100 28" stroke="currentColor" strokeWidth="1.4" />
        <path d="M 93 28 L 100 28 L 100 35" stroke="currentColor" strokeWidth="1.3" />
        <circle cx="18" cy="66" r="2" fill="currentColor" />
        <circle cx="48" cy="50" r="2" fill="currentColor" />
        <circle cx="72" cy="54" r="1.8" fill="currentColor" />
        <circle cx="100" cy="28" r="2.2" fill="currentColor" />

        {/* Emblema de moeda */}
        <ellipse cx="44" cy="30" rx="13" ry="13" stroke="currentColor" strokeWidth="1.1" />
        <path d="M 44 23 V 37 M 48 26 C 48 24.5, 40 24.5, 40 27.5 C 40 30, 48 29.5, 48 32.5 C 48 35, 40 35, 40 33" stroke="currentColor" strokeWidth="1" />
      </svg>
    </div>
  );
}

function IlustracaoQrCode5D({ ativo }: { ativo: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute -right-1 -bottom-1 w-32 h-24 sm:w-40 sm:h-28 select-none ${
        ativo ? 'text-emerald-700/25' : 'text-slate-300/75'
      }`}
    >
      <svg viewBox="0 0 180 125" className="w-full h-full" fill="none" strokeLinecap="round" strokeLinejoin="round">
        {/* Base isométrica da plaquinha de mesa */}
        <path d="M 38 104 L 96 86 L 148 102 L 90 118 Z" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" />
        {/* Corpo frontal 5D da placa QR */}
        <path d="M 62 24 L 114 14 L 114 88 L 62 98 Z" stroke="currentColor" strokeWidth="1.4" />
        <path d="M 114 14 L 122 19 L 122 92 L 114 88" stroke="currentColor" strokeWidth="1" />
        {/* Cantoneiras da matriz QR */}
        <rect x="70" y="34" width="11" height="11" rx="2" stroke="currentColor" strokeWidth="1.3" />
        <rect x="95" y="29" width="11" height="11" rx="2" stroke="currentColor" strokeWidth="1.3" />
        <rect x="70" y="60" width="11" height="11" rx="2" stroke="currentColor" strokeWidth="1.3" />
        <path d="M 86 35 V 43 M 86 49 H 104 M 93 55 V 68 M 87 64 H 105" stroke="currentColor" strokeWidth="1.4" />
        {/* Sinal wireless / onda de pedido */}
        <path d="M 36 52 A 14 14 0 0 1 50 38" stroke="currentColor" strokeWidth="1.2" />
        <path d="M 28 52 A 22 22 0 0 1 50 30" stroke="currentColor" strokeWidth="1" strokeDasharray="3 3" />
      </svg>
    </div>
  );
}

export function AdminAssinatura() {
  const navigate = useNavigate();
  const { dadosEmpresa, moduloContratado, carregarDados, setGarcomLogado } = useAppContext();

  const [configSaaS, setConfigSaaS] = useState<ConfiguracaoGlobalSaaS>(() =>
    obterConfiguracaoGlobalLocal()
  );
  const [catalogoRemoto, setCatalogoRemoto] = useState<ModuloCatalogoRemoto[]>([]);
  const [modulosEmpresa, setModulosEmpresa] = useState<Record<string, EmpresaModuloDetalhe>>({});

  // Modal padrão do sistema para detalhes, vigência e solicitação de cancelamento do módulo
  const [moduloModalId, setModuloModalId] = useState<ModuloPermissao | null>(null);
  const [confirmandoCancelamento, setConfirmandoCancelamento] = useState<boolean>(false);
  const [processandoRenovacao, setProcessandoRenovacao] = useState<boolean>(false);
  const [feedbackModal, setFeedbackModal] = useState<{ tipo: 'sucesso' | 'erro'; texto: string } | null>(null);

  // Modal padrão do sistema para cancelamento / reativação do plano do estabelecimento
  const [modalPlanoAberto, setModalPlanoAberto] = useState<boolean>(false);
  const [confirmandoCancelamentoPlano, setConfirmandoCancelamentoPlano] = useState<boolean>(false);
  const [processandoPlano, setProcessandoPlano] = useState<boolean>(false);
  const [motivoCancelamentoPlano, setMotivoCancelamentoPlano] =
    useState<MotivoCancelamentoPlanoId | ''>('');
  const [detalheMotivoPlano, setDetalheMotivoPlano] = useState<string>('');
  const [destinoDadosPlano, setDestinoDadosPlano] =
    useState<DestinoDadosCancelamento>('manter_dados');
  const [confirmacaoTextoExclusao, setConfirmacaoTextoExclusao] = useState<string>('');
  const [erroModalPlano, setErroModalPlano] = useState<string | null>(null);
  const [registroCancelamentoState, setRegistroCancelamentoState] = useState<{
    empresaId: string;
    registro: RegistroCancelamentoPlano | null;
  } | null>(null);
  const [overridePlanoCancelado, setOverridePlanoCancelado] = useState<{
    empresaId: string;
    valor: boolean;
  } | null>(null);

  const [toast, setToast] = useState<{ mensagem: string; tipo: 'sucesso' | 'erro' } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mostrarToast = useCallback((mensagem: string, tipo: 'sucesso' | 'erro' = 'sucesso') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ mensagem, tipo });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let ativo = true;
    const sincronizar = () => {
      carregarConfiguracaoGlobalSaaS().then((remoto) => {
        if (ativo) {
          setConfigSaaS(remoto);
        }
      });
    };

    sincronizar();
    window.addEventListener(EVENTO_CONFIG_SAAS_ATUALIZADA, sincronizar);

    return () => {
      ativo = false;
      window.removeEventListener(EVENTO_CONFIG_SAAS_ATUALIZADA, sincronizar);
    };
  }, []);

  useEffect(() => {
    const empresaId = dadosEmpresa?.id;
    let cancelado = false;

    const carregarDetalhesModulos = async () => {
      try {
        const resCatPromise = supabase
          .from('modulos_catalogo')
          .select('id, nome, descricao, valor_mensal_sugerido, cobrado_a_parte, ordem')
          .eq('cobrado_a_parte', true)
          .order('ordem', { ascending: true });

        let empData: EmpresaModuloDetalhe[] | null = null;
        let empError: { message?: string } | null = null;

        if (empresaId) {
          const resEmpPrincipal = await supabase
            .from('empresa_modulos')
            .select('modulo_id, ativo, valor_mensal, observacao, ciclo_modulo, data_vencimento, cancelar_ao_vencer')
            .eq('empresa_id', empresaId);

          empData = resEmpPrincipal.data as EmpresaModuloDetalhe[] | null;
          empError = resEmpPrincipal.error;

          if (empError) {
            const resEmpFallback = await supabase
              .from('empresa_modulos')
              .select('modulo_id, ativo, valor_mensal, observacao')
              .eq('empresa_id', empresaId);
            empData = resEmpFallback.data as EmpresaModuloDetalhe[] | null;
            empError = resEmpFallback.error;
          }
        }

        const resCat = await resCatPromise;
        if (cancelado) return;

        if (!resCat.error && Array.isArray(resCat.data)) {
          setCatalogoRemoto(resCat.data as ModuloCatalogoRemoto[]);
        }

        if (empresaId && !empError && Array.isArray(empData)) {
          const mapa: Record<string, EmpresaModuloDetalhe> = {};
          for (const row of empData) {
            if (row && typeof row.modulo_id === 'string') {
              mapa[row.modulo_id] = row;
            }
          }
          setModulosEmpresa(mapa);
        }
      } catch {
        // Fallback automático usa dadosEmpresa.modulos_ativos e CATALOGO_PERMISSOES
      }
    };

    void carregarDetalhesModulos();
    return () => {
      cancelado = true;
    };
  }, [dadosEmpresa?.id, dadosEmpresa?.modulos_ativos]);

  useEffect(() => {
    if (!moduloModalId && !modalPlanoAberto) return;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (moduloModalId && !processandoRenovacao) {
        setModuloModalId(null);
        setConfirmandoCancelamento(false);
        setFeedbackModal(null);
      }
      if (modalPlanoAberto && !processandoPlano) {
        setModalPlanoAberto(false);
        setConfirmandoCancelamentoPlano(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [moduloModalId, processandoRenovacao, modalPlanoAberto, processandoPlano]);

  const { valorMensalReferencia } = useMemo(
    () => calcularCiclosAssinaturaParaEmpresa(configSaaS, dadosEmpresa),
    [configSaaS, dadosEmpresa]
  );

  const infoVencimento = useMemo(() => {
    const status = dadosEmpresa?.status_assinatura || 'pendente';
    const dataStr = dadosEmpresa?.data_vencimento;
    const padraoSemData = {
      status,
      dataFormatada: '—',
      diasRestantes: null as number | null,
      vencida: status !== 'ativa',
      progressoPct: 0
    };

    if (typeof dataStr !== 'string' || !dataStr.trim()) {
      return padraoSemData;
    }

    const apenasData = dataStr.split('T')[0];
    const [ano, mes, dia] = apenasData.split('-').map(Number);
    if (!ano || !mes || !dia) {
      return padraoSemData;
    }

    const dataLimite = new Date(ano, mes - 1, dia, 23, 59, 59, 999);
    if (Number.isNaN(dataLimite.getTime())) {
      return padraoSemData;
    }

    const agora = new Date();
    const diffDias = Math.ceil((dataLimite.getTime() - agora.getTime()) / (1000 * 60 * 60 * 24));
    const progressoPct = Math.max(0, Math.min(100, Math.round((diffDias / 30) * 100)));

    return {
      status,
      dataFormatada: dataLimite.toLocaleDateString('pt-BR'),
      diasRestantes: diffDias,
      vencida: diffDias < 0,
      progressoPct
    };
  }, [dadosEmpresa?.data_vencimento, dadosEmpresa?.status_assinatura]);

  const modulosAddOnVitrine = useMemo<ModuloAddOnVitrine[]>(() => {
    const definicoesLocal = obterModulosAdicionaisCatalogo();
    const remotosValidos = Array.isArray(catalogoRemoto)
      ? catalogoRemoto.filter(
          (item): item is ModuloCatalogoRemoto => Boolean(item && typeof item.id === 'string')
        )
      : [];
    const mapaRemoto = new Map(remotosValidos.map((item) => [item.id, item]));
    const idsOrdenados = new Set<string>([
      ...remotosValidos.map((c) => c.id),
      ...definicoesLocal.map((d) => d.id)
    ]);

    const resultado: ModuloAddOnVitrine[] = [];
    for (const idStr of idsOrdenados) {
      const defLocal = definicoesLocal.find((d) => d.id === idStr);
      const rem = mapaRemoto.get(idStr);
      if (!defLocal && !rem) continue;

      const modId = (defLocal?.id || rem!.id) as ModuloPermissao;
      const detalhe = modulosEmpresa[modId];
      const ativoNoPlano = moduloContratado(modId);
      const contratado = detalhe
        ? ativoNoPlano || ehModuloVigente(detalhe.ativo, detalhe.data_vencimento)
        : ativoNoPlano;

      const beneficiosBase = Array.isArray(defLocal?.beneficios) ? defLocal.beneficios : [];
      const tagsBase = TAGS_CURTAS_MODULO[modId] || beneficiosBase.slice(0, 3);
      const valorDetalhe = Number(detalhe?.valor_mensal ?? 0);
      const unicoModuloAtivo =
        Array.isArray(dadosEmpresa?.modulos_ativos) &&
        dadosEmpresa.modulos_ativos.length === 1 &&
        dadosEmpresa.modulos_ativos[0] === modId;
      const valorContratado = detalhe
        ? Number.isFinite(valorDetalhe) && valorDetalhe >= 0
          ? valorDetalhe
          : 0
        : unicoModuloAtivo
          ? Math.max(0, Number(dadosEmpresa?.valor_modulos_mensal ?? 0) || 0)
          : 0;

      resultado.push({
        id: modId,
        titulo: rem?.nome || defLocal?.titulo || modId,
        tituloCurto: defLocal?.tituloCurto || rem?.nome || modId,
        descricao: rem?.descricao || defLocal?.descricao || '',
        rotaPrincipal: defLocal?.rotaPrincipal || `/admin/${modId}`,
        icone: defLocal?.icone || 'BarChart3',
        tags: Array.isArray(tagsBase) ? tagsBase : [],
        beneficios: beneficiosBase,
        valorMensalSugerido: obterPrecoMensalModulo(configSaaS, modId, rem?.valor_mensal_sugerido),
        contratado,
        valorContratado,
        cicloModulo: detalhe?.ciclo_modulo ?? null,
        dataVencimento: detalhe?.data_vencimento ?? null,
        cancelarAoVencer: Boolean(detalhe?.cancelar_ao_vencer)
      });
    }
    return resultado;
  }, [
    catalogoRemoto,
    configSaaS,
    modulosEmpresa,
    moduloContratado,
    dadosEmpresa
  ]);

  const moduloModalSelecionado = useMemo(
    () => (moduloModalId ? modulosAddOnVitrine.find((m) => m.id === moduloModalId) || null : null),
    [moduloModalId, modulosAddOnVitrine]
  );

  const modulosBase = useMemo(() => obterModulosPlanoBase(), []);

  const formatarMoeda = (valor: unknown) => {
    const num = typeof valor === 'number' ? valor : Number(valor ?? 0);
    return (Number.isFinite(num) ? num : 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    });
  };

  const assinaturaOk = infoVencimento.status === 'ativa' && !infoVencimento.vencida;
  const emTeste = infoVencimento.status === 'degustacao' && !infoVencimento.vencida;
  const empresaIdAtual = dadosEmpresa?.id;
  const cancelarAssinaturaAoVencer =
    overridePlanoCancelado && empresaIdAtual && overridePlanoCancelado.empresaId === empresaIdAtual
      ? overridePlanoCancelado.valor
      : Boolean(dadosEmpresa?.cancelar_assinatura_ao_vencer);
  const infoCancelamentoSalvo = useMemo(() => {
    if (!empresaIdAtual || !cancelarAssinaturaAoVencer) return null;
    if (registroCancelamentoState?.empresaId === empresaIdAtual) {
      return registroCancelamentoState.registro;
    }
    return lerRegistroCancelamentoLocal(empresaIdAtual);
  }, [empresaIdAtual, cancelarAssinaturaAoVencer, registroCancelamentoState]);
  const valorModulosMensal = Math.max(0, Number(dadosEmpresa?.valor_modulos_mensal ?? 0) || 0);
  const valorPlanoBaseMensal = Math.max(
    0,
    Number((valorMensalReferencia - valorModulosMensal).toFixed(2))
  );
  const nomeEstabelecimento = dadosEmpresa?.nome_fantasia || NOME_PADRAO_SISTEMA;

  const solicitarModuloWhatsapp = (nomeModulo: string) => {
    const digitos = String(configSaaS?.whatsappSuporte || '5585920008349').replace(/\D/g, '');
    const numeroFinal = digitos.startsWith('55') ? digitos : `55${digitos}`;
    const msg = `Olá! Gostaria de ativar o módulo *${nomeModulo}* para *${nomeEstabelecimento}*.`;
    window.open(
      `https://wa.me/${numeroFinal}?text=${encodeURIComponent(msg)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const abrirModalModulo = (mod: ModuloAddOnVitrine) => {
    setModuloModalId(mod.id);
    setConfirmandoCancelamento(false);
    setFeedbackModal(null);
  };

  const fecharModalModulo = () => {
    if (processandoRenovacao) return;
    setModuloModalId(null);
    setConfirmandoCancelamento(false);
    setFeedbackModal(null);
  };

  const resetarFormularioCancelamentoPlano = () => {
    setMotivoCancelamentoPlano('');
    setDetalheMotivoPlano('');
    setDestinoDadosPlano('manter_dados');
    setConfirmacaoTextoExclusao('');
    setErroModalPlano(null);
  };

  const abrirModalPlano = () => {
    resetarFormularioCancelamentoPlano();
    setConfirmandoCancelamentoPlano(false);
    setModalPlanoAberto(true);
  };

  const fecharModalPlano = () => {
    if (processandoPlano) return;
    setModalPlanoAberto(false);
    setConfirmandoCancelamentoPlano(false);
    resetarFormularioCancelamentoPlano();
  };

  const aplicarCancelamentoAssinaturaNoBanco = async (
    empresaId: string,
    cancelarAoVencer: boolean
  ) => {
    const { error: rpcError } = await supabase.rpc('admin_alternar_renovacao_assinatura', {
      p_cancelar_ao_vencer: cancelarAoVencer
    });

    if (!rpcError) return;

    const msgRpc = rpcError.message || '';
    const funcaoAusente =
      rpcError.code === 'PGRST202' ||
      msgRpc.includes('Could not find') ||
      msgRpc.includes('admin_alternar_renovacao_assinatura');

    if (!funcaoAusente) {
      throw new Error(msgRpc || 'Não foi possível atualizar a renovação do plano.');
    }

    const { error: updateError } = await supabase
      .from('empresas')
      .update({
        cancelar_assinatura_ao_vencer: cancelarAoVencer,
        assinatura_cancelada_em: cancelarAoVencer ? new Date().toISOString() : null
      })
      .eq('id', empresaId);

    if (updateError) {
      throw new Error(
        updateError.message.includes('cancelar_assinatura_ao_vencer')
          ? 'Execute a migration SQL mais recente no Supabase para habilitar o cancelamento autônomo.'
          : updateError.message
      );
    }
  };

  const registrarAuditoriaCancelamentoPlano = async (
    empresaId: string,
    versaoPolitica: string
  ) => {
    try {
      await supabase.rpc('registrar_aceite_politica_cancelamento', {
        p_empresa_id: empresaId,
        p_versao_politica: versaoPolitica,
        p_ciclo_selecionado: dadosEmpresa?.ciclo_cobranca || 'mensal',
        p_canal_origem: 'admin_assinatura'
      });
    } catch {
      // Trilha de auditoria complementar não deve bloquear o cancelamento do cliente
    }
  };

  const excluirDadosOperacionaisEstabelecimento = async (empresaId: string) => {
    const agoraIso = new Date().toISOString();

    const tentarExcluirOuSoftDelete = async (
      tabela: string,
      usarSoftDeleteFallback: boolean
    ) => {
      try {
        const { error: deleteError } = await supabase
          .from(tabela)
          .delete()
          .eq('empresa_id', empresaId);

        if (deleteError && usarSoftDeleteFallback) {
          await supabase
            .from(tabela)
            .update({ deletado_em: agoraIso })
            .eq('empresa_id', empresaId)
            .is('deletado_em', null);
        }
      } catch {
        // Segue a limpeza das demais tabelas sem interromper o encerramento
      }
    };

    // Ordem respeitando dependências de chave estrangeira
    await tentarExcluirOuSoftDelete('itens_nota_compra', false);
    await tentarExcluirOuSoftDelete('notas_compra_estoque', false);
    await tentarExcluirOuSoftDelete('movimentacoes_caixa', true);
    await tentarExcluirOuSoftDelete('contas_financeiras', true);
    await tentarExcluirOuSoftDelete('pagamentos_garcons', true);
    await tentarExcluirOuSoftDelete('historico_estoque', false);
    await tentarExcluirOuSoftDelete('vendas', false);
    await tentarExcluirOuSoftDelete('mesas', true);
    await tentarExcluirOuSoftDelete('produtos', true);
    await tentarExcluirOuSoftDelete('categorias', true);
    await tentarExcluirOuSoftDelete('empresa_modulos', false);

    try {
      await supabase.rpc('atualizar_dados_minha_empresa', {
        p_empresa_id: empresaId,
        p_nome_fantasia: 'Estabelecimento Encerrado',
        p_nome_exibicao: null,
        p_documento: null,
        p_telefone: null,
        p_email_contato: null
      });
    } catch {
      // Fallback silencioso se RPC cadastral não estiver disponível
    }

    try {
      await supabase
        .from('empresas')
        .update({ status_assinatura: 'suspensa' })
        .eq('id', empresaId);
    } catch {
      // Protegido por trigger em alguns ambientes; o cancelamento via RPC já impede cobranças
    }
  };

  const limparCachesLocaisEstabelecimento = (empresaId: string) => {
    if (typeof window === 'undefined') return;
    try {
      salvarRegistroCancelamentoLocal(empresaId, null);
      localStorage.removeItem('tsystem_alertas_lidos');
    } catch {
      // Ignora erro de storage
    }
  };

  const handleAlternarRenovacaoPlano = async (cancelarAoVencer: boolean) => {
    if (processandoPlano || !dadosEmpresa?.id) return;
    setProcessandoPlano(true);
    setErroModalPlano(null);

    try {
      await aplicarCancelamentoAssinaturaNoBanco(dadosEmpresa.id, cancelarAoVencer);

      if (!cancelarAoVencer) {
        salvarRegistroCancelamentoLocal(dadosEmpresa.id, null);
        setRegistroCancelamentoState({ empresaId: dadosEmpresa.id, registro: null });
      }

      setOverridePlanoCancelado({ empresaId: dadosEmpresa.id, valor: cancelarAoVencer });
      setModulosEmpresa((prev) => {
        const proximo: Record<string, EmpresaModuloDetalhe> = {};
        for (const [key, item] of Object.entries(prev)) {
          proximo[key] = item.ativo ? { ...item, cancelar_ao_vencer: cancelarAoVencer } : item;
        }
        return proximo;
      });

      setConfirmandoCancelamentoPlano(false);
      setModalPlanoAberto(false);
      resetarFormularioCancelamentoPlano();
      mostrarToast(
        cancelarAoVencer
          ? `Cancelamento agendado! Seu plano seguirá ativo até ${infoVencimento.dataFormatada}.`
          : 'Assinatura reativada com sucesso!',
        'sucesso'
      );
      void carregarDados(true);
    } catch (err) {
      const msgErro =
        err instanceof Error ? err.message : 'Erro ao atualizar a renovação da assinatura.';
      setErroModalPlano(msgErro);
      mostrarToast(msgErro, 'erro');
    } finally {
      setProcessandoPlano(false);
    }
  };

  const handleConfirmarCancelamentoPlano = async () => {
    if (processandoPlano || !dadosEmpresa?.id) return;

    if (!motivoCancelamentoPlano) {
      setErroModalPlano('Selecione o motivo do cancelamento para continuar.');
      return;
    }

    const detalheLimpo = detalheMotivoPlano.trim();
    if (motivoCancelamentoPlano === 'outro' && detalheLimpo.length < 5) {
      setErroModalPlano('Descreva o motivo do cancelamento (mínimo de 5 caracteres).');
      return;
    }

    if (
      destinoDadosPlano === 'excluir_tudo' &&
      confirmacaoTextoExclusao.trim().toUpperCase() !== 'EXCLUIR'
    ) {
      setErroModalPlano('Digite EXCLUIR para confirmar a remoção definitiva da conta e dos dados.');
      return;
    }

    const motivoObj = MOTIVOS_CANCELAMENTO_PLANO.find((m) => m.id === motivoCancelamentoPlano);
    const motivoLabel = motivoObj?.label || 'Outro motivo';
    const motivoResumo = detalheLimpo ? `${motivoLabel}: ${detalheLimpo}` : motivoLabel;

    setProcessandoPlano(true);
    setErroModalPlano(null);

    try {
      if (destinoDadosPlano === 'manter_dados') {
        await aplicarCancelamentoAssinaturaNoBanco(dadosEmpresa.id, true);
        await registrarAuditoriaCancelamentoPlano(dadosEmpresa.id, 'cancelamento_manter_dados_v1');

        const registro: RegistroCancelamentoPlano = {
          motivoId: motivoCancelamentoPlano,
          motivoLabel,
          detalhe: detalheLimpo || undefined,
          destinoDados: 'manter_dados',
          dataSolicitacao: new Date().toISOString()
        };
        salvarRegistroCancelamentoLocal(dadosEmpresa.id, registro);
        setRegistroCancelamentoState({ empresaId: dadosEmpresa.id, registro });
        setOverridePlanoCancelado({ empresaId: dadosEmpresa.id, valor: true });
        setModulosEmpresa((prev) => {
          const proximo: Record<string, EmpresaModuloDetalhe> = {};
          for (const [key, item] of Object.entries(prev)) {
            proximo[key] = item.ativo ? { ...item, cancelar_ao_vencer: true } : item;
          }
          return proximo;
        });

        setConfirmandoCancelamentoPlano(false);
        setModalPlanoAberto(false);
        resetarFormularioCancelamentoPlano();
        mostrarToast(
          `Plano cancelado! Seus dados estão preservados e o acesso segue ativo até ${infoVencimento.dataFormatada}.`,
          'sucesso'
        );
        void carregarDados(true);
        return;
      }

      // Destino: excluir definitivamente conta e todos os dados
      await registrarAuditoriaCancelamentoPlano(dadosEmpresa.id, 'cancelamento_excluir_tudo_v1');

      const { error: rpcExclusaoError } = await supabase.rpc('admin_excluir_conta_e_dados_empresa', {
        p_motivo: motivoResumo
      });

      if (rpcExclusaoError) {
        const msgRpc = rpcExclusaoError.message || '';
        const funcaoAusente =
          rpcExclusaoError.code === 'PGRST202' ||
          msgRpc.includes('Could not find') ||
          msgRpc.includes('admin_excluir_conta_e_dados_empresa');

        if (!funcaoAusente) {
          throw new Error(msgRpc || 'Não foi possível concluir a exclusão da conta e dos dados.');
        }

        await aplicarCancelamentoAssinaturaNoBanco(dadosEmpresa.id, true);
        await excluirDadosOperacionaisEstabelecimento(dadosEmpresa.id);
      }

      limparCachesLocaisEstabelecimento(dadosEmpresa.id);
      setModalPlanoAberto(false);
      setConfirmandoCancelamentoPlano(false);
      resetarFormularioCancelamentoPlano();
      setGarcomLogado(null);
      navigate('/login');
    } catch (err) {
      const msgErro =
        err instanceof Error ? err.message : 'Erro ao processar o cancelamento do plano.';
      setErroModalPlano(msgErro);
      mostrarToast(msgErro, 'erro');
    } finally {
      setProcessandoPlano(false);
    }
  };

  const handleAlternarRenovacaoModulo = async (mod: ModuloAddOnVitrine, cancelarAoVencer: boolean) => {
    if (processandoRenovacao) return;
    setProcessandoRenovacao(true);
    setFeedbackModal(null);

    try {
      const { data, error } = await supabase.rpc('admin_alternar_renovacao_modulo', {
        p_modulo_id: mod.id,
        p_cancelar_ao_vencer: cancelarAoVencer
      });

      if (error) {
        throw new Error(error.message || 'Não foi possível atualizar a renovação do módulo.');
      }

      const retorno = data as EmpresaModuloDetalhe | null;
      setModulosEmpresa((prev) => ({
        ...prev,
        [mod.id]: {
          modulo_id: mod.id,
          ativo: true,
          valor_mensal: retorno?.valor_mensal ?? mod.valorContratado,
          ciclo_modulo: retorno?.ciclo_modulo ?? mod.cicloModulo,
          data_vencimento: retorno?.data_vencimento ?? mod.dataVencimento,
          cancelar_ao_vencer: retorno?.cancelar_ao_vencer ?? cancelarAoVencer
        }
      }));

      setConfirmandoCancelamento(false);
      setFeedbackModal(null);
      setModuloModalId(null);
      mostrarToast(
        cancelarAoVencer
          ? 'Cancelamento agendado! O módulo continuará ativo até o término do período vigente.'
          : 'Renovação automática reativada com sucesso.',
        'sucesso'
      );
      void carregarDados(true);
    } catch (err) {
      const msgErro = err instanceof Error ? err.message : 'Erro ao atualizar a renovação.';
      setFeedbackModal({
        tipo: 'erro',
        texto: msgErro
      });
      mostrarToast(msgErro, 'erro');
    } finally {
      setProcessandoRenovacao(false);
    }
  };

  const resolverVigenciaModulo = (mod: ModuloAddOnVitrine) => {
    const dataRef = mod.dataVencimento || dadosEmpresa?.data_vencimento || null;
    const dataFmt = formatarDataModuloBR(dataRef);
    const dias = calcularDiasRestantesModulo(dataRef);
    return {
      dataFmt: dataFmt || 'Fim do ciclo atual',
      dias,
      textoCurto:
        !mod.dataVencimento || mod.cicloModulo === 'plano'
          ? dataFmt
            ? `Até ${dataFmt} (${obterRotuloPeriodoModulo(mod.cicloModulo)})`
            : `Vigência: ${obterRotuloPeriodoModulo(mod.cicloModulo)}`
          : dias !== null && dias >= 0
            ? `Ativo até ${dataFmt}`
            : `Vencimento ${dataFmt}`
    };
  };

  const IconeModal = moduloModalSelecionado
    ? ICONES_MODULO[moduloModalSelecionado.icone] || LucideIcons.BarChart3
    : LucideIcons.BarChart3;
  const vigenciaModal = moduloModalSelecionado
    ? resolverVigenciaModulo(moduloModalSelecionado)
    : null;

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-slate-50/60 font-sans flex flex-col relative antialiased text-slate-800 md:pl-18">
      <Header />

      {/* TOAST SEMPRE VISÍVEL ACIMA DE MODAIS */}
      {toast && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-100 animate-in fade-in slide-in-from-top-4 duration-300 px-4 w-full max-w-md flex justify-center pointer-events-none">
          <div
            className={`px-5 py-3.5 rounded-2xl shadow-xl border backdrop-blur-md flex items-center gap-3 text-xs sm:text-sm font-medium ${
              toast.tipo === 'sucesso'
                ? 'bg-slate-900 text-emerald-400 border-emerald-500/30'
                : 'bg-rose-600 text-white border-rose-500'
            }`}
          >
            {toast.tipo === 'sucesso' ? (
              <LucideIcons.CheckCircle2 size={18} className="shrink-0" />
            ) : (
              <LucideIcons.AlertCircle size={18} className="shrink-0" />
            )}
            <span>{toast.mensagem}</span>
          </div>
        </div>
      )}

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 md:px-8 lg:px-10 pt-22 pb-28 md:pt-24 md:pb-12 animate-in fade-in duration-300">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
          {/* COLUNA ESQUERDA: HERO CARD DO PLANO + RENOVAÇÃO SEGURA */}
          <section className="lg:col-span-6 relative overflow-hidden rounded-3xl bg-white border border-slate-200/80 shadow-sm p-5 sm:p-6 space-y-5">
            <IlustracaoAssinaturaCocoPraia5D />

            {/* Topo: Identidade do plano + Status + Valor fiel ao Super Admin */}
            <div className="relative z-10 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-2 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                      assinaturaOk
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : emTeste
                          ? 'bg-amber-50 border-amber-200 text-amber-800'
                          : 'bg-rose-50 border-rose-200 text-rose-700'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        assinaturaOk
                          ? 'bg-emerald-500 animate-pulse'
                          : emTeste
                            ? 'bg-amber-500 animate-pulse'
                            : 'bg-rose-500'
                      }`}
                    />
                    {assinaturaOk
                      ? 'Ativa'
                      : emTeste
                        ? 'Período de Teste'
                        : 'Pagamento Pendente'}
                  </span>

                  {cancelarAssinaturaAoVencer && (
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                      Encerra no vencimento
                    </span>
                  )}

                  <span className="text-xs font-medium text-slate-400 truncate">
                    {nomeEstabelecimento}
                  </span>
                </div>

                <h2 className="text-xl sm:text-2xl font-semibold text-slate-900 tracking-tight truncate">
                  {dadosEmpresa?.plano_nome || configSaaS.planoNome}
                </h2>
              </div>

              <div className="sm:text-right shrink-0">
                <div className="flex items-baseline sm:justify-end gap-1 flex-wrap">
                  <span className="text-2xl sm:text-3xl font-semibold text-slate-900 tracking-tight tabular-nums">
                    {formatarMoeda(valorMensalReferencia)}
                  </span>
                  <span className="text-xs text-slate-400">/mês</span>
                </div>

                {valorMensalReferencia === 0 ? (
                  <span className="inline-block mt-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-medium">
                    {emTeste ? 'Período gratuito' : 'Cortesia'}
                  </span>
                ) : valorModulosMensal > 0 ? (
                  <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                    Base {formatarMoeda(valorPlanoBaseMensal)} + Módulos {formatarMoeda(valorModulosMensal)}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="relative z-10 grid grid-cols-3 gap-2 sm:gap-3">
              <div className="rounded-2xl bg-slate-50/90 border border-slate-200/70 px-2.5 py-2.5 sm:px-3.5 sm:py-3 min-w-0">
                <span className="text-[11px] text-slate-400 block truncate">Ciclo</span>
                <span className="text-xs sm:text-sm font-medium text-slate-900 capitalize truncate block mt-0.5">
                  {dadosEmpresa?.ciclo_cobranca || 'Mensal'}
                </span>
              </div>

              <div className="rounded-2xl bg-slate-50/90 border border-slate-200/70 px-2.5 py-2.5 sm:px-3.5 sm:py-3 min-w-0">
                <span className="text-[11px] text-slate-400 block truncate">Vencimento</span>
                <span className="text-[11px] sm:text-sm font-medium text-slate-900 tabular-nums tracking-tight whitespace-nowrap block mt-0.5">
                  {infoVencimento.dataFormatada}
                </span>
              </div>

              <div className="rounded-2xl bg-slate-50/90 border border-slate-200/70 px-2.5 py-2.5 sm:px-3.5 sm:py-3 min-w-0">
                <span className="text-[11px] text-slate-400 block truncate">Prazo</span>
                <span
                  className={`text-xs sm:text-sm font-medium tabular-nums whitespace-nowrap block mt-0.5 ${
                    infoVencimento.diasRestantes !== null && infoVencimento.diasRestantes >= 5
                      ? 'text-emerald-700'
                      : 'text-amber-700'
                  }`}
                >
                  {infoVencimento.diasRestantes === null
                    ? '—'
                    : infoVencimento.diasRestantes === 0
                      ? 'Hoje'
                      : infoVencimento.diasRestantes > 0
                        ? `${infoVencimento.diasRestantes} dias`
                        : 'Vencida'}
                </span>
              </div>
            </div>

            {/* Barra sutil de vigência */}
            {infoVencimento.diasRestantes !== null && infoVencimento.diasRestantes >= 0 && (
              <div className="relative z-10 w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    infoVencimento.diasRestantes >= 5 ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                  style={{ width: `${infoVencimento.progressoPct}%` }}
                />
              </div>
            )}

            {/* CTA principal + Selo de Pagamento Seguro */}
            <div className="relative z-10 pt-1 space-y-2.5">
              <button
                type="button"
                onClick={() => navigate('/admin/assinatura/renovar')}
                className="w-full h-12 px-5 rounded-4xl bg-slate-700/80 hover:bg-slate-700 text-white text-[12px] font-medium flex items-center justify-center gap-2 shadow-sm hover:-translate-y-0.5 transition-all duration-200 active:scale-95 cursor-pointer"
              >
                <LucideIcons.QrCode size={17} className="text-emerald-400 shrink-0" />
                <span>Renovação e Faturas</span>
                <LucideIcons.ArrowRight size={16} className="shrink-0" />
              </button>

              {cancelarAssinaturaAoVencer ? (
                <div className="rounded-2xl bg-amber-50/90 border border-amber-200/80 p-3.5 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-medium text-amber-950 leading-snug">
                        Cancelamento agendado até{' '}
                        <strong className="whitespace-nowrap">{infoVencimento.dataFormatada}</strong>.
                      </p>
                      <p className="text-[11px] text-amber-800/90 leading-snug">
                        Seus dados cadastrais, catálogo e histórico seguem preservados para retorno futuro.
                        {infoCancelamentoSalvo?.motivoLabel
                          ? ` Motivo: ${infoCancelamentoSalvo.motivoLabel}.`
                          : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={processandoPlano}
                      onClick={() => void handleAlternarRenovacaoPlano(false)}
                      className="h-8 px-3 rounded-xl bg-white hover:bg-amber-100/60 border border-amber-300 text-amber-900 text-[11px] font-semibold transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      {processandoPlano ? 'Processando...' : 'Reativar plano'}
                    </button>
                  </div>
                </div>
              ) : (assinaturaOk || emTeste) ? (
                <div className="pt-0.5 flex justify-center">
                  <button
                    type="button"
                    onClick={abrirModalPlano}
                    className="text-[11px] font-medium text-slate-500 hover:text-rose-600 transition-colors cursor-pointer py-1 px-2 rounded-lg"
                  >
                    Cancelar assinatura
                  </button>
                </div>
              ) : null}
            </div>
          </section>

          {/* COLUNA DIREITA: MÓDULOS CLICÁVEIS + CHIPS INCLUSOS */}
          <section className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between gap-3 px-1">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Módulos adicionais
                </h2>
                <p className="text-xs text-slate-400">
                  Contrate recursos extras e ative em segundos
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('/admin/modulos')}
                className="h-8 px-3 rounded-full bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 shadow-2xs transition-colors shrink-0 cursor-pointer"
              >
                <LucideIcons.Layers size={13} className="text-emerald-600" />
                <span>Vitrine de Módulos</span>
              </button>
            </div>

            {/* Cards Clicáveis de Módulos Adicionais */}
            {modulosAddOnVitrine.map((mod) => {
              const Icone = ICONES_MODULO[mod.icone] || LucideIcons.BarChart3;
              const vigencia = resolverVigenciaModulo(mod);

              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => abrirModalModulo(mod)}
                  className={`group w-full text-left relative overflow-hidden rounded-3xl border p-5 shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99] cursor-pointer ${
                    mod.contratado
                      ? 'bg-emerald-50/45 border-emerald-200/90 hover:border-emerald-300'
                      : 'bg-white border-slate-200/80 hover:border-emerald-300'
                  }`}
                >
                  {mod.id === 'qrcodes' ? (
                    <IlustracaoQrCode5D ativo={mod.contratado} />
                  ) : (
                    <IlustracaoFinanceiroCoco5D ativo={mod.contratado} />
                  )}

                  <div className="relative z-10 flex items-center justify-between gap-3">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${
                          mod.contratado
                            ? 'bg-emerald-700 border-emerald-700 text-white shadow-xs'
                            : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <Icone size={20} strokeWidth={1.8} />
                      </div>

                      <div className="min-w-0 space-y-1.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="text-base font-semibold text-slate-900 tracking-tight">
                            {mod.titulo}
                          </h3>

                          {mod.contratado ? (
                            <>
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                                Ativo
                              </span>
                              {mod.valorContratado === 0 ? (
                                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-semibold">
                                  Cortesia
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-white border border-emerald-200 text-emerald-800 text-[10px] font-semibold tabular-nums">
                                  {formatarMoeda(mod.valorContratado)}/mês
                                </span>
                              )}
                              {mod.cancelarAoVencer && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                                  Encerra no vencimento
                                </span>
                              )}
                            </>
                          ) : (
                            <>
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                Disponível
                              </span>
                              {mod.valorMensalSugerido > 0 && (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-[10px] font-semibold tabular-nums">
                                  + {formatarMoeda(mod.valorMensalSugerido)}/mês
                                </span>
                              )}
                            </>
                          )}
                        </div>

                        {mod.contratado ? (
                          <p className="text-xs text-emerald-800 flex items-center gap-1.5">
                            <LucideIcons.CalendarCheck2 size={13} className="shrink-0" />
                            <span>{vigencia.textoCurto}</span>
                          </p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {mod.tags.map((tag) => (
                              <span
                                key={tag}
                                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-50 border border-slate-200/80 text-[11px] font-medium text-slate-600"
                              >
                                <LucideIcons.Check size={10} className="text-emerald-600 shrink-0" />
                                <span>{tag}</span>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="w-8 h-8 rounded-full bg-white/80 border border-slate-200/70 text-slate-400 group-hover:text-slate-900 group-hover:translate-x-0.5 flex items-center justify-center transition-all shrink-0">
                      <LucideIcons.ChevronRight size={16} />
                    </div>
                  </div>
                </button>
              );
            })}

            {/* Módulos Inclusos no Plano Base */}
            <div className="rounded-3xl bg-white border border-slate-200/80 p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Inclusos no plano base
                </span>
                <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-full tabular-nums">
                  {modulosBase.length} liberados
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-2">
                {modulosBase.map((mod) => {
                  const Icone = ICONES_MODULO[mod.icone] || LucideIcons.Layers;
                  return (
                    <div
                      key={mod.id}
                      className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl bg-slate-50/80 border border-slate-200/60"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Icone size={14} className="text-slate-600 shrink-0" />
                        <span className="text-xs font-medium text-slate-700 truncate sm:hidden">
                          {mod.tituloCurto}
                        </span>
                        <span className="text-xs font-medium text-slate-700 truncate hidden sm:inline">
                          {mod.titulo}
                        </span>
                      </div>
                      <LucideIcons.Check
                        size={13}
                        strokeWidth={2.5}
                        className="text-emerald-600 shrink-0"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      </main>

      {/* MODAL PADRÃO DO SISTEMA: DETALHES, VIGÊNCIA E CANCELAMENTO DO MÓDULO */}
      {moduloModalSelecionado &&
        vigenciaModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-modulo-titulo"
            className="fixed inset-0 z-70 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-3.5 sm:p-5 animate-in fade-in duration-150 font-sans"
            onClick={fecharModalModulo}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md bg-white rounded-3xl border border-slate-100 ring-1 ring-slate-900/5 shadow-2xl max-h-[85dvh] flex flex-col overflow-hidden animate-in zoom-in-95 fade-in duration-150"
            >
            {/* Cabeçalho padrão do sistema */}
            <div className="px-5 pt-5 pb-3.5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${
                    moduloModalSelecionado.contratado
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  <IconeModal size={18} strokeWidth={1.9} />
                </div>
                <div className="min-w-0">
                  <h3
                    id="modal-modulo-titulo"
                    className="text-sm sm:text-base font-semibold text-slate-900 tracking-tight truncate"
                  >
                    {moduloModalSelecionado.titulo}
                  </h3>
                  <p className="text-[11px] text-slate-400 truncate">
                    {moduloModalSelecionado.contratado ? 'Módulo contratado' : 'Módulo adicional disponível'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={fecharModalModulo}
                disabled={processandoRenovacao}
                aria-label="Fechar"
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              >
                <LucideIcons.X size={15} />
              </button>
            </div>

            {/* Corpo rolável */}
            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              {feedbackModal && (
                <div
                  className={`flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 text-xs ${
                    feedbackModal.tipo === 'sucesso'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  {feedbackModal.tipo === 'sucesso' ? (
                    <LucideIcons.CheckCircle2 size={15} className="shrink-0 mt-0.5" />
                  ) : (
                    <LucideIcons.AlertCircle size={15} className="shrink-0 mt-0.5" />
                  )}
                  <span className="leading-snug">{feedbackModal.texto}</span>
                </div>
              )}

              {/* Grade compacta de Status, Valor e Vigência */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3">
                  <span className="text-[11px] text-slate-400 block">Status</span>
                  <span
                    className={`text-xs font-semibold block mt-0.5 ${
                      moduloModalSelecionado.contratado
                        ? moduloModalSelecionado.cancelarAoVencer
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                        : 'text-slate-700'
                    }`}
                  >
                    {moduloModalSelecionado.contratado
                      ? moduloModalSelecionado.cancelarAoVencer
                        ? 'Ativo (encerra no fim)'
                        : 'Ativo'
                      : 'Não contratado'}
                  </span>
                </div>

                <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3">
                  <span className="text-[11px] text-slate-400 block">Valor mensal</span>
                  <span className="text-xs font-semibold text-slate-900 tabular-nums block mt-0.5">
                    {moduloModalSelecionado.contratado
                      ? moduloModalSelecionado.valorContratado === 0
                        ? 'Cortesia (R$ 0,00)'
                        : `${formatarMoeda(moduloModalSelecionado.valorContratado)}/mês`
                      : moduloModalSelecionado.valorMensalSugerido > 0
                        ? `${formatarMoeda(moduloModalSelecionado.valorMensalSugerido)}/mês`
                        : 'Consulte condições'}
                  </span>
                </div>

                {moduloModalSelecionado.contratado && (
                  <div className="col-span-2 rounded-2xl bg-slate-50 border border-slate-200/70 p-3 flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[11px] text-slate-400 block">Vigência atual</span>
                      <span className="text-xs font-semibold text-slate-900 block mt-0.5">
                        {vigenciaModal.dataFmt}
                      </span>
                    </div>
                    {vigenciaModal.dias !== null && vigenciaModal.dias >= 0 && (
                      <span className="px-2.5 py-1 rounded-full bg-white border border-slate-200 text-[11px] font-semibold text-emerald-700 tabular-nums">
                        {vigenciaModal.dias} dia(s) restantes
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Recursos do Módulo */}
              {moduloModalSelecionado.beneficios.length > 0 && (
                <div className="space-y-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                    Recursos incluídos
                  </span>
                  <ul className="space-y-1.5">
                    {moduloModalSelecionado.beneficios.map((item) => (
                      <li key={item} className="flex items-center gap-2 text-xs text-slate-600">
                        <span className="w-4 h-4 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
                          <LucideIcons.Check size={10} strokeWidth={2.6} />
                        </span>
                        <span className="leading-snug">{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Opção de Cancelar Renovação Automática / Reativar */}
              {moduloModalSelecionado.contratado && (
                <div className="pt-2 border-t border-slate-100">
                  {moduloModalSelecionado.cancelarAoVencer ? (
                    <div className="rounded-2xl bg-amber-50 border border-amber-200/80 p-3.5 space-y-2.5">
                      <p className="text-xs text-amber-900 leading-relaxed">
                        Renovação cancelada. O módulo permanecerá ativo até{' '}
                        <strong>{vigenciaModal.dataFmt}</strong> e será desativado automaticamente ao término do período.
                      </p>
                      <button
                        type="button"
                        disabled={processandoRenovacao}
                        onClick={() => void handleAlternarRenovacaoModulo(moduloModalSelecionado, false)}
                        className="w-full h-9 px-3 rounded-xl bg-white hover:bg-amber-100/60 border border-amber-300 text-amber-900 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {processandoRenovacao ? 'Processando...' : 'Reativar renovação automática'}
                      </button>
                    </div>
                  ) : confirmandoCancelamento ? (
                    <div className="rounded-2xl bg-rose-50/70 border border-rose-200 p-3.5 space-y-3">
                      <p className="text-xs text-rose-900 leading-relaxed">
                        Ao cancelar a renovação, você continuará utilizando o módulo normalmente até{' '}
                        <strong>{vigenciaModal.dataFmt}</strong>, sendo desativado no fim do período já contratado.
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={processandoRenovacao}
                          onClick={() => setConfirmandoCancelamento(false)}
                          className="flex-1 h-9 rounded-xl bg-white border border-slate-200 text-slate-600 text-xs font-medium hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                        >
                          Voltar
                        </button>
                        <button
                          type="button"
                          disabled={processandoRenovacao}
                          onClick={() => void handleAlternarRenovacaoModulo(moduloModalSelecionado, true)}
                          className="flex-1 h-9 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {processandoRenovacao ? 'Cancelando...' : 'Confirmar cancelamento'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmandoCancelamento(true)}
                      className="w-full h-9 px-3 rounded-xl border border-slate-200 hover:border-rose-200 hover:bg-rose-50/60 text-slate-500 hover:text-rose-700 text-xs font-medium transition-colors cursor-pointer"
                    >
                      Solicitar cancelamento no fim do período
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Rodapé com ação principal */}
            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={fecharModalModulo}
                disabled={processandoRenovacao}
                className="h-10 px-4 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
              >
                Fechar
              </button>

              {moduloModalSelecionado.contratado ? (
                <button
                  type="button"
                  onClick={() => {
                    setModuloModalId(null);
                    navigate(moduloModalSelecionado.rotaPrincipal);
                  }}
                  className="flex-1 h-10 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95 cursor-pointer"
                >
                  <span>Ir para {moduloModalSelecionado.tituloCurto}</span>
                  <LucideIcons.ArrowRight size={14} />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => solicitarModuloWhatsapp(moduloModalSelecionado.titulo)}
                    title="Falar com suporte no WhatsApp"
                    aria-label="Falar com suporte no WhatsApp"
                    className="h-10 w-10 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  >
                    <LucideIcons.MessageCircle size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const modId = moduloModalSelecionado.id;
                      setModuloModalId(null);
                      navigate(`/admin/modulos?contratar=${modId}`);
                    }}
                    className="flex-1 h-10 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95 cursor-pointer"
                  >
                    <LucideIcons.Zap size={14} />
                    <span>Contratar e ativar agora</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* MODAL PADRÃO DO SISTEMA: CANCELAMENTO COMPLETO DO PLANO (MOTIVO + DESTINO DOS DADOS) */}
      {modalPlanoAberto &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-plano-titulo"
            className="fixed inset-0 z-70 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-3.5 sm:p-5 animate-in fade-in duration-150 font-sans"
            onClick={fecharModalPlano}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md sm:max-w-lg bg-white rounded-3xl border border-slate-100 ring-1 ring-slate-900/5 shadow-2xl max-h-[88dvh] flex flex-col overflow-hidden animate-in zoom-in-95 fade-in duration-150"
            >
              {/* Cabeçalho */}
              <div className="px-5 pt-5 pb-3.5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${
                      confirmandoCancelamentoPlano && destinoDadosPlano === 'excluir_tudo'
                        ? 'bg-rose-50 border-rose-200 text-rose-600'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    {confirmandoCancelamentoPlano && destinoDadosPlano === 'excluir_tudo' ? (
                      <LucideIcons.AlertTriangle size={18} strokeWidth={1.9} />
                    ) : (
                      <LucideIcons.ShieldCheck size={18} strokeWidth={1.9} />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3
                      id="modal-plano-titulo"
                      className="text-sm sm:text-base font-semibold text-slate-900 tracking-tight truncate"
                    >
                      {confirmandoCancelamentoPlano ? 'Cancelar Plano' : 'Gerenciar Plano'}
                    </h3>
                    <p className="text-[11px] text-slate-400 truncate">
                      {dadosEmpresa?.plano_nome || configSaaS.planoNome} · {nomeEstabelecimento}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={fecharModalPlano}
                  disabled={processandoPlano}
                  aria-label="Fechar"
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <LucideIcons.X size={15} />
                </button>
              </div>

              {/* Corpo rolável */}
              <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
                {!confirmandoCancelamentoPlano && (
                  <>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3">
                        <span className="text-[11px] text-slate-400 block">Status atual</span>
                        <span
                          className={`text-xs font-semibold block mt-0.5 ${
                            cancelarAssinaturaAoVencer ? 'text-amber-700' : 'text-emerald-700'
                          }`}
                        >
                          {cancelarAssinaturaAoVencer
                            ? 'Cancelamento agendado'
                            : emTeste
                              ? 'Período de Teste'
                              : 'Ativo'}
                        </span>
                      </div>

                      <div className="rounded-2xl bg-slate-50 border border-slate-200/70 p-3">
                        <span className="text-[11px] text-slate-400 block">Valor mensal</span>
                        <span className="text-xs font-semibold text-slate-900 tabular-nums block mt-0.5">
                          {valorMensalReferencia === 0
                            ? emTeste
                              ? 'Período gratuito'
                              : 'Cortesia (R$ 0,00)'
                            : `${formatarMoeda(valorMensalReferencia)}/mês`}
                        </span>
                      </div>

                      <div className="col-span-2 rounded-2xl bg-slate-50 border border-slate-200/70 p-3 flex items-center justify-between gap-2">
                        <div>
                          <span className="text-[11px] text-slate-400 block">Vigência garantida até</span>
                          <span className="text-xs font-semibold text-slate-900 block mt-0.5">
                            {infoVencimento.dataFormatada}
                          </span>
                        </div>
                        {infoVencimento.diasRestantes !== null && infoVencimento.diasRestantes >= 0 && (
                          <span className="px-2.5 py-1 rounded-full bg-white border border-slate-200 text-[11px] font-semibold text-emerald-700 tabular-nums">
                            {infoVencimento.diasRestantes} dia(s) restantes
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Opção granular: cancelar apenas um módulo mantendo o plano */}
                    {modulosAddOnVitrine.some((m) => m.contratado) && (
                      <div className="space-y-2 pt-1">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 block">
                          Ou ajustar apenas um módulo adicional
                        </span>
                        <div className="space-y-1.5">
                          {modulosAddOnVitrine
                            .filter((m) => m.contratado)
                            .map((m) => (
                              <button
                                key={m.id}
                                type="button"
                                onClick={() => {
                                  setModalPlanoAberto(false);
                                  setConfirmandoCancelamentoPlano(false);
                                  abrirModalModulo(m);
                                }}
                                className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-slate-800 truncate">{m.titulo}</p>
                                  <p className="text-[11px] text-slate-400">
                                    {m.valorContratado === 0
                                      ? 'Cortesia · Gerenciar cancelamento individual'
                                      : `${formatarMoeda(m.valorContratado)}/mês · Manter plano e cancelar só este módulo`}
                                  </p>
                                </div>
                                <LucideIcons.ChevronRight size={15} className="text-slate-400 shrink-0" />
                              </button>
                            ))}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* Ação / Status do Cancelamento do Plano */}
                <div className={confirmandoCancelamentoPlano ? 'space-y-4' : 'pt-2 border-t border-slate-100 space-y-3'}>
                  {cancelarAssinaturaAoVencer ? (
                    <div className="rounded-2xl bg-amber-50 border border-amber-200/80 p-3.5 space-y-2.5">
                      <p className="text-xs text-amber-900 leading-relaxed">
                        Seu plano está com cancelamento agendado para{' '}
                        <strong>{infoVencimento.dataFormatada}</strong>. Todos os seus dados, catálogo e histórico permanecem salvos para quando você decidir retornar.
                      </p>
                      {infoCancelamentoSalvo && (
                        <div className="rounded-xl bg-white/80 border border-amber-200/70 px-3 py-2 text-[11px] text-amber-950 space-y-0.5">
                          <p>
                            <span className="text-amber-700 font-medium">Motivo:</span>{' '}
                            {infoCancelamentoSalvo.motivoLabel}
                          </p>
                          {infoCancelamentoSalvo.detalhe && (
                            <p className="text-amber-800">{infoCancelamentoSalvo.detalhe}</p>
                          )}
                        </div>
                      )}
                      <button
                        type="button"
                        disabled={processandoPlano}
                        onClick={() => void handleAlternarRenovacaoPlano(false)}
                        className="w-full h-9 px-3 rounded-xl bg-white hover:bg-amber-100/60 border border-amber-300 text-amber-900 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {processandoPlano ? 'Processando...' : 'Reativar assinatura do plano'}
                      </button>
                    </div>
                  ) : confirmandoCancelamentoPlano ? (
                    <div className="space-y-4">
                      {/* PASSO 1: MOTIVO DO CANCELAMENTO */}
                      <div className="space-y-2">
                        <label className="text-xs font-semibold text-slate-800 block">
                          1. Qual o motivo do cancelamento?
                        </label>
                        <div className="grid grid-cols-1 gap-1.5">
                          {MOTIVOS_CANCELAMENTO_PLANO.map((motivo) => {
                            const selecionado = motivoCancelamentoPlano === motivo.id;
                            return (
                              <button
                                key={motivo.id}
                                type="button"
                                disabled={processandoPlano}
                                onClick={() => {
                                  setMotivoCancelamentoPlano(motivo.id);
                                  setErroModalPlano(null);
                                }}
                                className={`w-full px-3.5 py-2.5 rounded-2xl border text-left text-xs flex items-center justify-between gap-2 transition-all cursor-pointer disabled:opacity-60 ${
                                  selecionado
                                    ? 'bg-slate-900 border-slate-900 text-white font-semibold shadow-xs'
                                    : 'bg-slate-50/80 hover:bg-slate-100 border-slate-200/80 text-slate-700 font-medium'
                                }`}
                              >
                                <span className="leading-snug">{motivo.label}</span>
                                <span
                                  className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                    selecionado
                                      ? 'border-emerald-400 bg-emerald-500 text-white'
                                      : 'border-slate-300 bg-white'
                                  }`}
                                >
                                  {selecionado && <LucideIcons.Check size={10} strokeWidth={3} />}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        <textarea
                          rows={2}
                          maxLength={240}
                          disabled={processandoPlano}
                          value={detalheMotivoPlano}
                          onChange={(e) => {
                            setDetalheMotivoPlano(e.target.value);
                            if (erroModalPlano) setErroModalPlano(null);
                          }}
                          placeholder={
                            motivoCancelamentoPlano === 'outro'
                              ? 'Conte brevemente o motivo do cancelamento (obrigatório)...'
                              : 'Observação adicional (opcional)...'
                          }
                          className="w-full rounded-2xl bg-slate-50 focus:bg-white border border-slate-200 focus:border-slate-400 px-3.5 py-2.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none resize-none transition-colors disabled:opacity-60"
                        />
                      </div>

                      {/* PASSO 2: DESTINO DA CONTA E DOS DADOS */}
                      <div className="space-y-2">
                        <span className="text-xs font-semibold text-slate-800 block">
                          2. O que deseja fazer com sua conta e seus dados?
                        </span>

                        <div role="radiogroup" aria-label="Destino dos dados após cancelamento" className="space-y-2">
                          {/* OPÇÃO A: MANTER CONTA E DADOS */}
                          <button
                            type="button"
                            role="radio"
                            aria-checked={destinoDadosPlano === 'manter_dados'}
                            disabled={processandoPlano}
                            onClick={() => {
                              setDestinoDadosPlano('manter_dados');
                              setConfirmacaoTextoExclusao('');
                              setErroModalPlano(null);
                            }}
                            className={`w-full p-3.5 rounded-2xl border text-left transition-all cursor-pointer disabled:opacity-60 ${
                              destinoDadosPlano === 'manter_dados'
                                ? 'bg-emerald-50/70 border-emerald-400 ring-1 ring-emerald-400/40'
                                : 'bg-white hover:bg-slate-50 border-slate-200/90'
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              <div
                                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                                  destinoDadosPlano === 'manter_dados'
                                    ? 'bg-emerald-600 border-emerald-600 text-white'
                                    : 'bg-slate-50 border-slate-200 text-slate-500'
                                }`}
                              >
                                <LucideIcons.Database size={16} strokeWidth={1.9} />
                              </div>

                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <span className="text-xs font-semibold text-slate-900">
                                    Manter conta e dados salvos
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                                    Recomendado
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-600 leading-relaxed">
                                  Encerra novas cobranças após{' '}
                                  <strong className="text-slate-800">{infoVencimento.dataFormatada}</strong>,
                                  preservando cadastro, catálogo, produtos, estoque e histórico para você voltar e reativar quando quiser.
                                </p>
                              </div>
                            </div>
                          </button>

                          {/* OPÇÃO B: EXCLUIR DEFINITIVAMENTE CONTA E DADOS */}
                          <button
                            type="button"
                            role="radio"
                            aria-checked={destinoDadosPlano === 'excluir_tudo'}
                            disabled={processandoPlano}
                            onClick={() => {
                              setDestinoDadosPlano('excluir_tudo');
                              setErroModalPlano(null);
                            }}
                            className={`w-full p-3.5 rounded-2xl border text-left transition-all cursor-pointer disabled:opacity-60 ${
                              destinoDadosPlano === 'excluir_tudo'
                                ? 'bg-rose-50/80 border-rose-400 ring-1 ring-rose-400/40'
                                : 'bg-white hover:bg-rose-50/30 border-slate-200/90'
                            }`}
                          >
                            <div className="flex items-start gap-3">
                              <div
                                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${
                                  destinoDadosPlano === 'excluir_tudo'
                                    ? 'bg-rose-600 border-rose-600 text-white'
                                    : 'bg-rose-50 border-rose-200/80 text-rose-500'
                                }`}
                              >
                                <LucideIcons.Trash2 size={16} strokeWidth={1.9} />
                              </div>

                              <div className="min-w-0 flex-1 space-y-1">
                                <span className="text-xs font-semibold text-slate-900 block">
                                  Excluir definitivamente conta e dados
                                </span>
                                <p className="text-[11px] text-slate-600 leading-relaxed">
                                  Apaga permanentemente dados cadastrais, catálogo de produtos, categorias, mesas e histórico financeiro, encerrando o acesso imediatamente sem possibilidade de recuperação.
                                </p>
                              </div>
                            </div>
                          </button>
                        </div>

                        {destinoDadosPlano === 'excluir_tudo' && (
                          <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 space-y-2 animate-in fade-in duration-150">
                            <p className="text-[11px] font-medium text-rose-900 leading-snug">
                              Ação irreversível. Digite <strong>EXCLUIR</strong> abaixo para confirmar a exclusão definitiva de todos os dados:
                            </p>
                            <input
                              type="text"
                              disabled={processandoPlano}
                              value={confirmacaoTextoExclusao}
                              onChange={(e) => {
                                setConfirmacaoTextoExclusao(e.target.value);
                                if (erroModalPlano) setErroModalPlano(null);
                              }}
                              placeholder="Digite EXCLUIR"
                              className="w-full h-10 px-3.5 rounded-xl bg-white border border-rose-300 focus:border-rose-500 text-xs font-semibold text-rose-900 uppercase outline-none transition-colors disabled:opacity-60"
                            />
                          </div>
                        )}
                      </div>

                      {erroModalPlano && (
                        <div className="flex items-start gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                          <LucideIcons.AlertCircle size={15} className="shrink-0 mt-0.5" />
                          <span className="leading-snug">{erroModalPlano}</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <p className="text-xs text-slate-500 leading-relaxed">
                        Caso deseje encerrar sua assinatura, você pode informar o motivo e escolher entre manter seus dados salvos para retornar depois ou excluir tudo definitivamente.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          resetarFormularioCancelamentoPlano();
                          setConfirmandoCancelamentoPlano(true);
                        }}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 hover:border-rose-200 hover:bg-rose-50/60 text-slate-600 hover:text-rose-700 text-xs font-medium transition-colors cursor-pointer"
                      >
                        Cancelar meu plano
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Rodapé */}
              <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center gap-2.5 shrink-0">
                {confirmandoCancelamentoPlano && !cancelarAssinaturaAoVencer ? (
                  <>
                    <button
                      type="button"
                      disabled={processandoPlano}
                      onClick={() => {
                        setConfirmandoCancelamentoPlano(false);
                        resetarFormularioCancelamentoPlano();
                      }}
                      className="h-10 px-4 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Voltar
                    </button>

                    <button
                      type="button"
                      disabled={processandoPlano}
                      onClick={() => void handleConfirmarCancelamentoPlano()}
                      className={`flex-1 h-10 px-4 rounded-xl text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5 ${
                        destinoDadosPlano === 'excluir_tudo'
                          ? 'bg-rose-600 hover:bg-rose-700'
                          : 'bg-slate-900 hover:bg-slate-800'
                      }`}
                    >
                      {processandoPlano ? (
                        <>
                          <LucideIcons.Loader2 size={14} className="animate-spin" />
                          <span>Processando...</span>
                        </>
                      ) : destinoDadosPlano === 'excluir_tudo' ? (
                        <span>Excluir tudo e cancelar</span>
                      ) : (
                        <span>Confirmar cancelamento</span>
                      )}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={fecharModalPlano}
                      disabled={processandoPlano}
                      className="h-10 px-4 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Fechar
                    </button>

                    <button
                      type="button"
                      disabled={processandoPlano}
                      onClick={() => {
                        setModalPlanoAberto(false);
                        navigate('/admin/assinatura/renovar');
                      }}
                      className="flex-1 h-10 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-xs transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                    >
                      <span>Renovar agora</span>
                      <LucideIcons.ArrowRight size={14} />
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
