// src/pages/AdminModulos.tsx
import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from 'react-router-dom';
import * as LucideIcons from '../utils/lucideIcons';
import { Header } from '../components/Header';
import { useAppContext, NOME_PADRAO_SISTEMA } from '../context/AppContext';
import { supabase } from '../lib/supabase';
import {
  obterConfiguracaoGlobalLocal,
  carregarConfiguracaoGlobalSaaS,
  obterResumoPrecoModulo,
  gerarPagamentoPixModuloMercadoPago,
  criarCheckoutModuloMercadoPago,
  consultarStatusPagamentoModuloMercadoPago,
  EVENTO_CONFIG_SAAS_ATUALIZADA,
  type ConfiguracaoGlobalSaaS,
  type IdCicloCobranca,
  type DadosPixMercadoPago
} from '../utils/configuracoesSaaS';
import {
  calcularDiasRestantesModulo,
  ehModuloVigente,
  formatarDataModuloBR,
  obterModulosAdicionaisCatalogo,
  obterRotuloPeriodoModulo,
  type DefinicaoModuloPermissao
} from '../utils/permissoes';

type ModuloAdicionalId = 'financeiro' | 'qrcodes';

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

interface ModuloVitrineItem {
  id: ModuloAdicionalId;
  titulo: string;
  tituloCurto: string;
  descricao: string;
  ganhoOperacional: string;
  rotaPrincipal: string;
  icone: DefinicaoModuloPermissao['icone'];
  beneficios: readonly string[];
  valorTabela: number;
  valorMensalSugerido: number;
  descontoCampanhaPercentual: number;
  campanhaNome: string;
  contratado: boolean;
  valorContratado: number;
  cicloModulo: string | null;
  dataVencimento: string | null;
  cancelarAoVencer: boolean;
}

const CICLOS_MODULO_CHECKOUT: ReadonlyArray<{
  id: IdCicloCobranca;
  nome: string;
  meses: number;
  dias: number;
  resumo: string;
}> = [
  { id: 'mensal', nome: 'Mensal', meses: 1, dias: 30, resumo: '30 dias' },
  { id: 'trimestral', nome: 'Trimestral', meses: 3, dias: 90, resumo: '90 dias' },
  { id: 'semestral', nome: 'Semestral', meses: 6, dias: 180, resumo: '180 dias' },
  { id: 'anual', nome: 'Anual', meses: 12, dias: 365, resumo: '365 dias' }
];

const GANHO_OPERACIONAL_MODULO: Record<ModuloAdicionalId, string> = {
  qrcodes: 'Cliente pede sozinho da areia ou mesa sem esperar garçom',
  financeiro: 'Saiba exatamente seu lucro real descontando compras e vales'
};

const ICONES_MODULO: Record<DefinicaoModuloPermissao['icone'], LucideIcons.LucideIcon> = {
  Umbrella: LucideIcons.Umbrella,
  UtensilsCrossed: LucideIcons.UtensilsCrossed,
  Wallet: LucideIcons.Wallet,
  Package: LucideIcons.Package,
  BarChart3: LucideIcons.BarChart3,
  QrCode: LucideIcons.QrCode,
  Users: LucideIcons.Users,
  Settings: LucideIcons.Settings
};

function IlustracaoVitrineQr5D({ ativo }: { ativo: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none relative w-full h-28 rounded-2xl border overflow-hidden flex items-center justify-center select-none ${
        ativo
          ? 'bg-emerald-50/45 border-emerald-200/70'
          : 'bg-slate-50/80 border-slate-200/70'
      }`}
    >
      <svg
        viewBox="0 0 320 112"
        className="w-full h-full"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* Base isométrica da mesa */}
        <path
          d="M 28 84 L 112 98 L 194 78 L 110 64 Z"
          className="text-slate-300"
          stroke="currentColor"
          strokeWidth="1.2"
        />
        <ellipse
          cx="110"
          cy="82"
          rx="52"
          ry="12"
          className="text-slate-200"
          stroke="currentColor"
          strokeWidth="1"
          strokeDasharray="4 4"
        />

        {/* Plaquinha QR em pé na mesa */}
        <path
          d="M 86 76 L 86 30 L 122 24 L 122 70 Z"
          className="fill-white stroke-slate-400"
          strokeWidth="1.4"
        />
        <rect x="94" y="36" width="8" height="8" rx="1.5" className="stroke-slate-600" strokeWidth="1.3" />
        <rect x="108" y="34" width="8" height="8" rx="1.5" className="stroke-slate-600" strokeWidth="1.3" />
        <rect x="94" y="50" width="8" height="8" rx="1.5" className="stroke-slate-600" strokeWidth="1.3" />
        <path d="M 108 49 h 7 M 108 54 h 4 M 114 52 v 5" className="stroke-emerald-600" strokeWidth="1.5" />

        {/* Ondas de conexão sem fio até o Bar/Cozinha */}
        <path
          d="M 136 46 Q 170 28 206 42"
          className="stroke-emerald-500/70"
          strokeWidth="1.4"
          strokeDasharray="4 4"
        />
        <circle cx="170" cy="36" r="2.6" className="fill-emerald-500" />

        {/* Ticket chegando direto no Bar / KDS */}
        <path
          d="M 214 26 L 282 18 L 282 72 L 214 80 Z"
          className="fill-white stroke-slate-400"
          strokeWidth="1.4"
        />
        <path d="M 225 38 L 266 33" className="stroke-slate-500" strokeWidth="1.6" />
        <path d="M 225 49 L 256 45" className="stroke-slate-300" strokeWidth="1.5" />
        <path d="M 225 60 L 248 57" className="stroke-slate-300" strokeWidth="1.5" />
        <circle cx="268" cy="56" r="6" className="fill-emerald-50 stroke-emerald-600" strokeWidth="1.4" />
        <path d="M 265 56 l 2 2 l 4 -4" className="stroke-emerald-600" strokeWidth="1.5" />
      </svg>
    </div>
  );
}

function IlustracaoVitrineFinanceiro5D({ ativo }: { ativo: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none relative w-full h-28 rounded-2xl border overflow-hidden flex items-center justify-center select-none ${
        ativo
          ? 'bg-emerald-50/45 border-emerald-200/70'
          : 'bg-slate-50/80 border-slate-200/70'
      }`}
    >
      <svg
        viewBox="0 0 320 112"
        className="w-full h-full"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* Base em perspectiva */}
        <path
          d="M 30 88 L 160 100 L 290 84"
          className="text-slate-200"
          stroke="currentColor"
          strokeWidth="1.1"
          strokeDasharray="4 4"
        />

        {/* Cartões de múltiplas contas à esquerda */}
        <rect x="42" y="26" width="70" height="44" rx="8" className="fill-white stroke-slate-400" strokeWidth="1.3" />
        <path d="M 52 40 h 24 M 52 50 h 40" className="stroke-slate-300" strokeWidth="1.5" />
        <circle cx="96" cy="56" r="6" className="fill-emerald-50 stroke-emerald-600" strokeWidth="1.4" />
        <path d="M 96 52 v 8" className="stroke-emerald-600" strokeWidth="1.4" />

        {/* Barras 5D isométricas de lucro líquido */}
        <path d="M 142 84 L 158 78 L 158 54 L 142 60 Z" className="fill-white stroke-slate-400" strokeWidth="1.3" />
        <path d="M 158 78 L 168 83 L 168 59 L 158 54" className="stroke-slate-300" strokeWidth="1.1" />

        <path d="M 178 86 L 194 80 L 194 42 L 178 48 Z" className="fill-white stroke-slate-400" strokeWidth="1.3" />
        <path d="M 194 80 L 204 85 L 204 47 L 194 42" className="stroke-slate-300" strokeWidth="1.1" />

        <path d="M 214 84 L 230 78 L 230 28 L 214 34 Z" className="fill-emerald-50 stroke-emerald-600" strokeWidth="1.4" />
        <path d="M 230 78 L 240 83 L 240 33 L 230 28" className="stroke-emerald-400" strokeWidth="1.1" />

        {/* Linha de tendência crescente */}
        <path d="M 138 50 L 176 38 L 214 22 L 266 18" className="stroke-emerald-600" strokeWidth="1.7" />
        <circle cx="138" cy="50" r="2.2" className="fill-emerald-600" />
        <circle cx="176" cy="38" r="2.2" className="fill-emerald-600" />
        <circle cx="266" cy="18" r="3" className="fill-emerald-600" />

        {/* Nota de compra vinculada ao estoque */}
        <path d="M 252 38 L 284 38 L 284 74 L 252 74 Z" className="fill-white stroke-slate-400" strokeWidth="1.3" />
        <path d="M 260 48 h 16 M 260 56 h 12 M 260 64 h 14" className="stroke-slate-400" strokeWidth="1.4" />
      </svg>
    </div>
  );
}

export function AdminModulos() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { dadosEmpresa, garcomLogado, moduloContratado, carregarDados } = useAppContext();

  const isAdmin = garcomLogado?.cargo === 'admin' || garcomLogado?.cargo === 'super_admin';

  const [configSaaS, setConfigSaaS] = useState<ConfiguracaoGlobalSaaS>(() =>
    obterConfiguracaoGlobalLocal()
  );
  const [catalogoRemoto, setCatalogoRemoto] = useState<ModuloCatalogoRemoto[]>([]);
  const [modulosEmpresa, setModulosEmpresa] = useState<Record<string, EmpresaModuloDetalhe>>({});
  const [carregandoDetalhes, setCarregandoDetalhes] = useState<boolean>(true);

  // Modal de Contratação / Renovação Autônoma
  const [moduloCheckoutId, setModuloCheckoutId] = useState<ModuloAdicionalId | null>(null);
  const [cicloCheckoutId, setCicloCheckoutId] = useState<IdCicloCobranca>('mensal');
  const [dadosPix, setDadosPix] = useState<DadosPixMercadoPago | null>(null);
  const [gerandoPix, setGerandoPix] = useState<boolean>(false);
  const [abrindoCheckout, setAbrindoCheckout] = useState<boolean>(false);
  const [verificandoPix, setVerificandoPix] = useState<boolean>(false);
  const [copiadoPix, setCopiadoPix] = useState<boolean>(false);
  const [moduloAtivadoSucesso, setModuloAtivadoSucesso] = useState<ModuloAdicionalId | null>(null);
  const [feedbackCheckout, setFeedbackCheckout] = useState<{
    tipo: 'sucesso' | 'erro' | 'info';
    texto: string;
  } | null>(null);

  const [toast, setToast] = useState<{ mensagem: string; tipo: 'sucesso' | 'erro' } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const jaTratouParamsRef = useRef<boolean>(false);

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
        if (ativo) setConfigSaaS(remoto);
      });
    };
    sincronizar();
    window.addEventListener(EVENTO_CONFIG_SAAS_ATUALIZADA, sincronizar);
    return () => {
      ativo = false;
      window.removeEventListener(EVENTO_CONFIG_SAAS_ATUALIZADA, sincronizar);
    };
  }, []);

  const carregarDetalhesModulos = useCallback(async () => {
    const empresaId = dadosEmpresa?.id;
    if (!empresaId) {
      setCarregandoDetalhes(false);
      return;
    }

    try {
      const [resCat, resEmp] = await Promise.all([
        supabase
          .from('modulos_catalogo')
          .select('id, nome, descricao, valor_mensal_sugerido, cobrado_a_parte, ordem')
          .eq('cobrado_a_parte', true)
          .order('ordem', { ascending: true }),
        supabase
          .from('empresa_modulos')
          .select('modulo_id, ativo, valor_mensal, observacao, ciclo_modulo, data_vencimento, cancelar_ao_vencer')
          .eq('empresa_id', empresaId)
      ]);

      if (!resCat.error && Array.isArray(resCat.data)) {
        setCatalogoRemoto(resCat.data as ModuloCatalogoRemoto[]);
      }

      if (!resEmp.error && Array.isArray(resEmp.data)) {
        const mapa: Record<string, EmpresaModuloDetalhe> = {};
        for (const row of resEmp.data as EmpresaModuloDetalhe[]) {
          mapa[row.modulo_id] = row;
        }
        setModulosEmpresa(mapa);
      }
    } catch {
      // Mantém fallback com dadosEmpresa.modulos_ativos e CATALOGO_PERMISSOES
    } finally {
      setCarregandoDetalhes(false);
    }
  }, [dadosEmpresa?.id]);

  useEffect(() => {
    let ativo = true;
    const timer = window.setTimeout(() => {
      if (ativo) void carregarDetalhesModulos();
    }, 0);
    return () => {
      ativo = false;
      window.clearTimeout(timer);
    };
  }, [carregarDetalhesModulos, dadosEmpresa?.modulos_ativos]);

  const modulosVitrine = useMemo<ModuloVitrineItem[]>(() => {
    const definicoesLocal = obterModulosAdicionaisCatalogo();
    const mapaRemoto = new Map(catalogoRemoto.map((item) => [item.id, item]));

    return definicoesLocal
      .filter((d): d is DefinicaoModuloPermissao & { id: ModuloAdicionalId } =>
        d.id === 'financeiro' || d.id === 'qrcodes'
      )
      .map((defLocal) => {
        const rem = mapaRemoto.get(defLocal.id);
        const detalhe = modulosEmpresa[defLocal.id];
        const ativoNoPlano = moduloContratado(defLocal.id);
        const contratado = detalhe
          ? ativoNoPlano || ehModuloVigente(detalhe.ativo, detalhe.data_vencimento)
          : ativoNoPlano;
        const resumoPreco = obterResumoPrecoModulo(
          configSaaS,
          defLocal.id,
          rem?.valor_mensal_sugerido
        );

        return {
          id: defLocal.id,
          titulo: rem?.nome || defLocal.titulo,
          tituloCurto: defLocal.tituloCurto,
          descricao: rem?.descricao || defLocal.descricao,
          ganhoOperacional: GANHO_OPERACIONAL_MODULO[defLocal.id],
          rotaPrincipal: defLocal.rotaPrincipal,
          icone: defLocal.icone,
          beneficios: defLocal.beneficios,
          valorTabela: resumoPreco.valorTabela,
          valorMensalSugerido: resumoPreco.valorFinal,
          descontoCampanhaPercentual: resumoPreco.descontoPercentual,
          campanhaNome: resumoPreco.campanhaNome,
          contratado,
          valorContratado: detalhe ? Number(detalhe.valor_mensal ?? 0) : 0,
          cicloModulo: detalhe?.ciclo_modulo ?? null,
          dataVencimento: detalhe?.data_vencimento ?? null,
          cancelarAoVencer: Boolean(detalhe?.cancelar_ao_vencer)
        };
      });
  }, [catalogoRemoto, modulosEmpresa, moduloContratado, configSaaS]);

  const moduloCheckout = useMemo(
    () => (moduloCheckoutId ? modulosVitrine.find((m) => m.id === moduloCheckoutId) ?? null : null),
    [moduloCheckoutId, modulosVitrine]
  );

  // Módulos já contratados mantêm seu valor mensal original congelado; novas contratações usam o catálogo + campanha vigente.
  const valorMensalCheckout = useMemo(() => {
    if (!moduloCheckout) return 0;
    return moduloCheckout.contratado && moduloCheckout.valorContratado > 0
      ? moduloCheckout.valorContratado
      : moduloCheckout.valorMensalSugerido;
  }, [moduloCheckout]);

  const cicloCheckout = useMemo(
    () => CICLOS_MODULO_CHECKOUT.find((c) => c.id === cicloCheckoutId) ?? CICLOS_MODULO_CHECKOUT[0],
    [cicloCheckoutId]
  );

  const abrirModalCheckout = useCallback(
    (moduloId: ModuloAdicionalId) => {
      if (!isAdmin) return;
      setModuloCheckoutId(moduloId);
      setCicloCheckoutId('mensal');
      setDadosPix(null);
      setModuloAtivadoSucesso(null);
      setFeedbackCheckout(null);
    },
    [isAdmin]
  );

  const fecharModalCheckout = useCallback(() => {
    if (gerandoPix || abrindoCheckout) return;
    setModuloCheckoutId(null);
    setDadosPix(null);
    setModuloAtivadoSucesso(null);
    setFeedbackCheckout(null);
  }, [gerandoPix, abrindoCheckout]);

  // Trata abertura direta (?contratar=qrcodes) e retorno do Checkout Pro (?retorno_mp=aprovado)
  useEffect(() => {
    if (jaTratouParamsRef.current) return;
    const contratarParam = searchParams.get('contratar');
    const retornoMp = searchParams.get('retorno_mp');
    const moduloParam = searchParams.get('modulo');
    const cicloParam = searchParams.get('ciclo') as IdCicloCobranca | null;
    const paymentIdParam =
      searchParams.get('payment_id') || searchParams.get('collection_id');

    if (!contratarParam && !retornoMp) return;
    jaTratouParamsRef.current = true;

    const moduloValido: ModuloAdicionalId | null =
      moduloParam === 'qrcodes' || moduloParam === 'financeiro'
        ? moduloParam
        : contratarParam === 'qrcodes' || contratarParam === 'financeiro'
          ? contratarParam
          : null;

    if (retornoMp === 'aprovado') {
      const finalizarRetorno = async () => {
        if (paymentIdParam) {
          await consultarStatusPagamentoModuloMercadoPago({
            paymentId: paymentIdParam,
            moduloIdFallback: moduloValido ?? undefined,
            cicloIdFallback: cicloParam ?? undefined
          });
        }
        await carregarDados(true);
        await carregarDetalhesModulos();
        mostrarToast('Pagamento confirmado! Módulo liberado automaticamente para sua equipe.', 'sucesso');
      };
      void finalizarRetorno();
    } else if (retornoMp === 'pendente') {
      window.setTimeout(() => {
        mostrarToast('Pagamento pendente de confirmação. Assim que compensar, o módulo será liberado.', 'sucesso');
      }, 0);
    } else if (retornoMp === 'falha') {
      window.setTimeout(() => {
        mostrarToast('O pagamento não foi concluído. Você pode tentar novamente via PIX ou Cartão.', 'erro');
      }, 0);
    } else if (moduloValido && isAdmin) {
      setTimeout(() => abrirModalCheckout(moduloValido), 0);
    }

    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', '/admin/modulos');
    }
  }, [searchParams, isAdmin, abrirModalCheckout, carregarDados, carregarDetalhesModulos, mostrarToast]);

  useEffect(() => {
    if (!moduloCheckoutId) return;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fecharModalCheckout();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [moduloCheckoutId, fecharModalCheckout]);

  const verificarStatusPix = useCallback(
    async (silencioso = false) => {
      if (!dadosPix?.paymentId || !moduloCheckout || moduloAtivadoSucesso) return;
      if (!silencioso) setVerificandoPix(true);

      try {
        const res = await consultarStatusPagamentoModuloMercadoPago({
          paymentId: dadosPix.paymentId,
          moduloIdFallback: moduloCheckout.id,
          cicloIdFallback: cicloCheckout.id,
          valorMensalFallback: valorMensalCheckout
        });

        if (res.approved) {
          await carregarDados(true);
          await carregarDetalhesModulos();
          setModuloAtivadoSucesso(moduloCheckout.id);
          setFeedbackCheckout({
            tipo: 'sucesso',
            texto: `Pagamento confirmado! O módulo ${moduloCheckout.titulo} já está liberado para sua equipe.`
          });
          mostrarToast(`Módulo ${moduloCheckout.titulo} ativado com sucesso!`, 'sucesso');
        } else if (!silencioso) {
          setFeedbackCheckout({
            tipo: 'info',
            texto:
              'Aguardando compensação do PIX no Mercado Pago. Assim que pagar no app do banco, a liberação acontece automaticamente.'
          });
        }
      } catch {
        if (!silencioso) {
          setFeedbackCheckout({
            tipo: 'erro',
            texto: 'Não foi possível verificar o status agora. Tente novamente em instantes.'
          });
        }
      } finally {
        if (!silencioso) setVerificandoPix(false);
      }
    },
      [
      dadosPix,
      moduloCheckout,
      valorMensalCheckout,
      moduloAtivadoSucesso,
      cicloCheckout.id,
      carregarDados,
      carregarDetalhesModulos,
      mostrarToast
    ]
  );

  // Polling automático a cada 5s enquanto o QR Code PIX estiver aberto
  useEffect(() => {
    if (!dadosPix || moduloAtivadoSucesso) return;
    const interval = setInterval(() => {
      void verificarStatusPix(true);
    }, 5000);
    return () => clearInterval(interval);
  }, [dadosPix, moduloAtivadoSucesso, verificarStatusPix]);

  const handleGerarPixModulo = async () => {
    if (!moduloCheckout || gerandoPix) return;
    setGerandoPix(true);
    setFeedbackCheckout(null);
    setModuloAtivadoSucesso(null);

    try {
      const pix = await gerarPagamentoPixModuloMercadoPago({
        moduloId: moduloCheckout.id,
        tituloModulo: moduloCheckout.titulo,
        cicloId: cicloCheckout.id,
        valorMensalModulo: valorMensalCheckout
      });
      setDadosPix(pix);
    } catch (err) {
      setFeedbackCheckout({
        tipo: 'erro',
        texto:
          err instanceof Error
            ? err.message
            : 'Não foi possível gerar o QR Code PIX deste módulo.'
      });
    } finally {
      setGerandoPix(false);
    }
  };

  const handleAbrirCheckoutCartaoModulo = async () => {
    if (!moduloCheckout || abrindoCheckout) return;
    setAbrindoCheckout(true);
    setFeedbackCheckout(null);

    try {
      const { init_point } = await criarCheckoutModuloMercadoPago({
        moduloId: moduloCheckout.id,
        tituloModulo: moduloCheckout.titulo,
        cicloId: cicloCheckout.id,
        valorMensalModulo: valorMensalCheckout
      });
      window.location.assign(init_point);
    } catch (err) {
      setFeedbackCheckout({
        tipo: 'erro',
        texto:
          err instanceof Error
            ? err.message
            : 'Não foi possível abrir o checkout por cartão do Mercado Pago.'
      });
    } finally {
      setAbrindoCheckout(false);
    }
  };

  const handleCopiarCodigoPix = async () => {
    if (!dadosPix?.qrCodeCopiaECola) return;
    try {
      await navigator.clipboard.writeText(dadosPix.qrCodeCopiaECola);
      setCopiadoPix(true);
      setTimeout(() => setCopiadoPix(false), 2500);
    } catch {
      // Ignora erro de clipboard
    }
  };

  const abrirWhatsappSuporte = (nomeModulo?: string) => {
    const digitos = String(configSaaS?.whatsappSuporte || '5585920008349').replace(/\D/g, '');
    const numeroFinal = digitos.startsWith('55') ? digitos : `55${digitos}`;
    const estab = dadosEmpresa?.nome_fantasia || NOME_PADRAO_SISTEMA;
    const msg = nomeModulo
      ? `Olá! Tenho dúvidas sobre a contratação do módulo *${nomeModulo}* para *${estab}*.`
      : `Olá! Gostaria de saber mais sobre pacotes e módulos adicionais para *${estab}*.`;
    window.open(
      `https://wa.me/${numeroFinal}?text=${encodeURIComponent(msg)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const formatarMoeda = (valor: unknown) => {
    const num = typeof valor === 'number' ? valor : Number(valor ?? 0);
    return (Number.isFinite(num) ? num : 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    });
  };

  const totalModulosAtivos = modulosVitrine.filter((m) => m.contratado).length;

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-slate-50/60 font-sans flex flex-col relative antialiased text-slate-800 md:pl-18">
      <Header />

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

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 md:px-8 lg:px-10 pt-22 pb-28 md:pt-24 md:pb-14 space-y-6 animate-in fade-in duration-300">
        {/* FAIXA SUPERIOR EXECUTIVA */}
        <section className="rounded-3xl bg-white border border-slate-200/80 shadow-xs p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-2xs font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span>{totalModulosAtivos} de {modulosVitrine.length} módulos ativos</span>
              </span>
              <span className="text-xs text-slate-400">
                Ativação imediata 24/7 via PIX ou Cartão
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-semibold text-slate-900 tracking-tight">
              Turbine o {dadosEmpresa?.plano_nome || configSaaS.planoNome} do seu estabelecimento
            </h2>
          </div>

          <button
            type="button"
            onClick={() => navigate('/admin/assinatura')}
            className="h-10 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-medium border border-slate-200/80 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 active:scale-95"
          >
            <LucideIcons.CreditCard size={14} />
            <span>Ver plano e faturas</span>
          </button>
        </section>

        {/* VITRINE 5D DOS MÓDULOS ADICIONAIS */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
          {modulosVitrine.map((mod) => {
            const Icone = ICONES_MODULO[mod.icone] || LucideIcons.Layers;
            const dataRef = mod.dataVencimento || dadosEmpresa?.data_vencimento || null;
            const dataFmt = formatarDataModuloBR(dataRef);
            const diasRestantes = calcularDiasRestantesModulo(dataRef);

            return (
              <article
                key={mod.id}
                className={`rounded-3xl border p-5 sm:p-6 shadow-xs transition-all flex flex-col justify-between gap-5 ${
                  mod.contratado
                    ? 'bg-white border-emerald-200/90'
                    : 'bg-white border-slate-200/80 hover:border-slate-300 hover:shadow-sm'
                }`}
              >
                <div className="space-y-4">
                  {/* Ilustração Vetorial 5D sob medida */}
                  {mod.id === 'qrcodes' ? (
                    <IlustracaoVitrineQr5D ativo={mod.contratado} />
                  ) : (
                    <IlustracaoVitrineFinanceiro5D ativo={mod.contratado} />
                  )}

                  {/* Cabeçalho do Módulo + Preço / Status */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${
                          mod.contratado
                            ? 'bg-emerald-700 border-emerald-700 text-white shadow-2xs'
                            : 'bg-slate-100 border-slate-200 text-slate-700'
                        }`}
                      >
                        <Icone size={20} strokeWidth={1.9} />
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <h3 className="text-base sm:text-lg font-semibold text-slate-900 tracking-tight">
                            {mod.titulo}
                          </h3>
                          {mod.contratado ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-2xs font-semibold">
                              Ativo
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-2xs font-medium">
                              Opcional
                            </span>
                          )}
                          {mod.contratado && mod.valorContratado === 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-2xs font-semibold">
                              Cortesia
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                          {mod.descricao}
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      {!mod.contratado && mod.descontoCampanhaPercentual > 0 && (
                        <div className="flex items-center justify-end gap-1 mb-0.5">
                          <span className="text-2xs text-slate-400 line-through tabular-nums">
                            {formatarMoeda(mod.valorTabela)}
                          </span>
                          <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 text-2xs font-semibold">
                            -{mod.descontoCampanhaPercentual}%
                          </span>
                        </div>
                      )}
                      <p className="text-base sm:text-lg font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {mod.contratado
                          ? mod.valorContratado === 0
                            ? 'Cortesia'
                            : formatarMoeda(mod.valorContratado)
                          : `+ ${formatarMoeda(mod.valorMensalSugerido)}`}
                      </p>
                      <span className="text-2xs text-slate-400">
                        {mod.contratado && mod.valorContratado === 0 ? 'liberado' : 'por mês'}
                      </span>
                    </div>
                  </div>

                  {/* Ganho Operacional em Destaque */}
                  <div className="rounded-2xl bg-slate-50 border border-slate-200/70 px-3.5 py-2.5 flex items-center gap-2 text-xs text-slate-700">
                    <LucideIcons.Sparkles size={14} className="text-emerald-600 shrink-0" />
                    <span className="font-medium leading-snug">{mod.ganhoOperacional}</span>
                  </div>

                  {/* Benefícios Objetivos */}
                  <ul className="space-y-2">
                    {mod.beneficios.map((item) => (
                      <li key={item} className="flex items-start gap-2.5 text-xs text-slate-600">
                        <span className="w-4 h-4 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                          <LucideIcons.Check size={10} strokeWidth={2.8} />
                        </span>
                        <span className="leading-snug">{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Rodapé com Ações de Conversão / Uso */}
                <div className="pt-4 border-t border-slate-100 space-y-2.5">
                  {mod.contratado ? (
                    <>
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="inline-flex items-center gap-1.5">
                          <LucideIcons.CalendarCheck2 size={14} className="text-emerald-600 shrink-0" />
                          <span>
                            {dataFmt
                              ? `Válido até ${dataFmt}`
                              : `Vigência: ${obterRotuloPeriodoModulo(mod.cicloModulo)}`}
                          </span>
                        </span>
                        {diasRestantes !== null && diasRestantes >= 0 && (
                          <span className="font-medium text-emerald-700 tabular-nums">
                            {diasRestantes} dia(s)
                          </span>
                        )}
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <button
                          type="button"
                          onClick={() => navigate(mod.rotaPrincipal)}
                          className="flex-1 h-11 px-4 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-2xs transition-all active:scale-95 cursor-pointer"
                        >
                          <span>Abrir módulo agora</span>
                          <LucideIcons.ArrowRight size={14} />
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => abrirModalCheckout(mod.id)}
                            className="h-11 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer active:scale-95"
                          >
                            <LucideIcons.RefreshCw size={13} />
                            <span>Estender prazo</span>
                          </button>
                        )}
                      </div>
                    </>
                  ) : isAdmin ? (
                    <button
                      type="button"
                      onClick={() => abrirModalCheckout(mod.id)}
                      className="w-full h-11 px-5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95 cursor-pointer"
                    >
                      <LucideIcons.Zap size={14} className="text-emerald-400" />
                      <span>Contratar e ativar agora</span>
                      <LucideIcons.ArrowRight size={14} />
                    </button>
                  ) : (
                    <p className="text-xs text-slate-400 text-center py-2">
                      Solicite ao administrador do estabelecimento para contratar este módulo.
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </section>

        {/* FAIXA COMO FUNCIONA EM 3 PASSOS */}
        <section className="rounded-3xl bg-white border border-slate-200/80 shadow-xs p-5 sm:p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="rounded-2xl bg-slate-50/80 border border-slate-200/70 p-3.5 flex items-center gap-3">
              <span className="w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                1
              </span>
              <div>
                <p className="text-xs font-semibold text-slate-900">Escolha o módulo e ciclo</p>
                <p className="text-2xs text-slate-500">Mensal, trimestral, semestral ou anual</p>
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50/80 border border-slate-200/70 p-3.5 flex items-center gap-3">
              <span className="w-7 h-7 rounded-full bg-slate-900 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                2
              </span>
              <div>
                <p className="text-xs font-semibold text-slate-900">Pague via PIX ou Cartão</p>
                <p className="text-2xs text-slate-500">Checkout oficial Mercado Pago sem burocracia</p>
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50/80 border border-slate-200/70 p-3.5 flex items-center gap-3">
              <span className="w-7 h-7 rounded-full bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center shrink-0">
                3
              </span>
              <div>
                <p className="text-xs font-semibold text-slate-900">Liberação automática em segundos</p>
                <p className="text-2xs text-slate-500">Acesso liberado na hora para toda a equipe</p>
              </div>
            </div>
          </div>

          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={() => abrirWhatsappSuporte()}
              className="text-xs font-medium text-slate-500 hover:text-emerald-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LucideIcons.MessageCircle size={14} />
              <span>Dúvidas ou pacote personalizado? Falar no WhatsApp</span>
            </button>
          </div>
        </section>

        {carregandoDetalhes && modulosVitrine.length === 0 && (
          <div className="py-6 text-center text-xs text-slate-400">
            Carregando catálogo de módulos...
          </div>
        )}
      </main>

      {/* MODAL DE CHECKOUT AUTÔNOMO DO MÓDULO (PIX + CARTÃO) */}
      {moduloCheckout &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-checkout-modulo-titulo"
            className="fixed inset-0 z-70 bg-slate-900/45 backdrop-blur-xs flex items-center justify-center p-3.5 sm:p-5 animate-in fade-in duration-150 font-sans"
            onClick={fecharModalCheckout}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-lg bg-white rounded-3xl border border-slate-100 ring-1 ring-slate-900/5 shadow-2xl modal-panel-base flex flex-col overflow-hidden animate-in zoom-in-95 fade-in duration-150"
            >
              {/* Cabeçalho */}
              <div className="px-5 pt-5 pb-3.5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                    {(() => {
                      const IconeModal = ICONES_MODULO[moduloCheckout.icone] || LucideIcons.Layers;
                      return <IconeModal size={18} strokeWidth={1.9} />;
                    })()}
                  </div>
                  <div className="min-w-0">
                    <h3
                      id="modal-checkout-modulo-titulo"
                      className="text-sm sm:text-base font-semibold text-slate-900 tracking-tight truncate"
                    >
                      {moduloCheckout.contratado ? 'Estender módulo' : 'Contratar'} · {moduloCheckout.titulo}
                    </h3>
                    <p className="text-2xs text-slate-400 truncate">
                      {formatarMoeda(valorMensalCheckout)}/mês · Liberação automática
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={fecharModalCheckout}
                  disabled={gerandoPix || abrindoCheckout}
                  aria-label="Fechar"
                  className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <LucideIcons.X size={15} />
                </button>
              </div>

              {/* Corpo */}
              <div className="p-5 overflow-y-auto flex-1 space-y-4">
                {moduloAtivadoSucesso ? (
                  <div className="py-4 text-center space-y-4">
                    <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                      <LucideIcons.CheckCircle2 size={28} strokeWidth={2} />
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-base font-semibold text-slate-900">
                        Módulo {moduloCheckout.titulo} liberado!
                      </h4>
                      <p className="text-xs text-slate-500 leading-relaxed">
                        O acesso já está ativo para sua conta e equipe em tempo real.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const destino = moduloCheckout.rotaPrincipal;
                        setModuloCheckoutId(null);
                        navigate(destino);
                      }}
                      className="w-full h-11 px-5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95 cursor-pointer"
                    >
                      <span>Acessar módulo agora</span>
                      <LucideIcons.ArrowRight size={15} />
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Seleção de Período */}
                    <div className="space-y-2">
                      <span className="text-xs font-medium text-slate-600 block">
                        Escolha o período do módulo
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {CICLOS_MODULO_CHECKOUT.map((ciclo) => {
                          const selecionado = ciclo.id === cicloCheckout.id;
                          const total = Number(
                            (valorMensalCheckout * ciclo.meses).toFixed(2)
                          );
                          return (
                            <button
                              key={ciclo.id}
                              type="button"
                              onClick={() => {
                                setCicloCheckoutId(ciclo.id);
                                setDadosPix(null);
                                setFeedbackCheckout(null);
                              }}
                              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                                selecionado
                                  ? 'bg-emerald-50/70 border-emerald-500 ring-2 ring-emerald-500/20'
                                  : 'bg-slate-50 hover:bg-white border-slate-200'
                              }`}
                            >
                              <p className="text-xs font-semibold text-slate-900">{ciclo.nome}</p>
                              <p className="text-2xs text-slate-400">{ciclo.resumo}</p>
                              <p className="text-xs font-semibold text-emerald-700 tabular-nums mt-1.5">
                                {formatarMoeda(total)}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Resumo Transparente */}
                    <div className="rounded-2xl bg-slate-50 border border-slate-200/80 px-4 py-3 flex items-center justify-between gap-3">
                      <div className="text-xs text-slate-600">
                        <span className="font-semibold text-slate-900">{moduloCheckout.titulo}</span>
                        <span className="text-slate-400"> · </span>
                        <span>
                          {cicloCheckout.nome} ({cicloCheckout.dias} dias)
                        </span>
                      </div>
                      <span className="text-sm font-semibold text-slate-900 tabular-nums shrink-0">
                        {formatarMoeda(
                          Number(
                            (valorMensalCheckout * cicloCheckout.meses).toFixed(2)
                          )
                        )}
                      </span>
                    </div>

                    {feedbackCheckout && (
                      <div
                        className={`flex items-start gap-2.5 p-3.5 rounded-2xl border text-xs ${
                          feedbackCheckout.tipo === 'sucesso'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : feedbackCheckout.tipo === 'erro'
                              ? 'bg-rose-50 border-rose-200 text-rose-700'
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                        }`}
                      >
                        {feedbackCheckout.tipo === 'sucesso' ? (
                          <LucideIcons.CheckCircle2 size={16} className="shrink-0 mt-0.5" />
                        ) : feedbackCheckout.tipo === 'erro' ? (
                          <LucideIcons.AlertCircle size={16} className="shrink-0 mt-0.5" />
                        ) : (
                          <LucideIcons.Clock size={16} className="shrink-0 mt-0.5" />
                        )}
                        <span className="leading-relaxed">{feedbackCheckout.texto}</span>
                      </div>
                    )}

                    {/* QR Code PIX Gerado ou Ações de Pagamento */}
                    {dadosPix ? (
                      <div className="rounded-2xl bg-slate-50 border border-slate-200/90 p-4 space-y-4">
                        <div className="flex items-center justify-between border-b border-slate-200/70 pb-3">
                          <div className="flex items-center gap-2">
                            <LucideIcons.QrCode size={16} className="text-emerald-600 shrink-0" />
                            <span className="text-xs font-semibold text-slate-900">
                              PIX · {moduloCheckout.titulo}
                            </span>
                          </div>
                          <span className="text-sm font-semibold text-slate-900 tabular-nums">
                            {formatarMoeda(dadosPix.valor)}
                          </span>
                        </div>

                        {dadosPix.qrCodeBase64 && (
                          <div className="flex flex-col items-center">
                            <div className="p-2.5 bg-white border border-slate-200 rounded-2xl shadow-2xs">
                              <img
                                src={`data:image/png;base64,${dadosPix.qrCodeBase64}`}
                                alt="QR Code PIX Mercado Pago"
                                className="w-40 h-40 object-contain"
                              />
                            </div>
                            <span className="text-2xs text-slate-400 mt-2 flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                              Aguardando pagamento automático
                            </span>
                          </div>
                        )}

                        <div className="space-y-1.5">
                          <label className="text-xs font-medium text-slate-600 block">
                            Código PIX Copia e Cola
                          </label>
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              readOnly
                              value={dadosPix.qrCodeCopiaECola}
                              className="flex-1 h-10 px-3 rounded-xl bg-white border border-slate-200 text-xs font-mono text-slate-700 select-all outline-none"
                            />
                            <button
                              type="button"
                              onClick={handleCopiarCodigoPix}
                              className={`h-10 px-3.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 ${
                                copiadoPix
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-900 hover:bg-slate-800 text-white'
                              }`}
                            >
                              {copiadoPix ? <LucideIcons.Check size={14} /> : <LucideIcons.Copy size={14} />}
                              <span>{copiadoPix ? 'Copiado' : 'Copiar'}</span>
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-2">
                          <button
                            type="button"
                            disabled={verificandoPix}
                            onClick={() => void verificarStatusPix(false)}
                            className="flex-1 h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                          >
                            {verificandoPix ? (
                              <>
                                <LucideIcons.Loader2 size={14} className="animate-spin" />
                                <span>Verificando...</span>
                              </>
                            ) : (
                              <>
                                <LucideIcons.RefreshCw size={14} />
                                <span>Já paguei, confirmar agora</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => setDadosPix(null)}
                            className="h-10 px-4 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-medium text-slate-600 transition-colors cursor-pointer"
                          >
                            Alterar forma
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                        <button
                          type="button"
                          disabled={gerandoPix || abrindoCheckout}
                          onClick={() => void handleGerarPixModulo()}
                          className="h-11 px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-sm transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                        >
                          {gerandoPix ? (
                            <>
                              <LucideIcons.Loader2 size={15} className="animate-spin" />
                              <span>Gerando PIX...</span>
                            </>
                          ) : (
                            <>
                              <LucideIcons.QrCode size={15} className="text-emerald-400" />
                              <span>Gerar QR Code PIX</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={abrindoCheckout || gerandoPix}
                          onClick={handleAbrirCheckoutCartaoModulo}
                          className="h-11 px-4 rounded-2xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-semibold flex items-center justify-center gap-2 shadow-2xs transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
                        >
                          {abrindoCheckout ? (
                            <LucideIcons.Loader2 size={15} className="animate-spin" />
                          ) : (
                            <LucideIcons.CreditCard size={15} className="text-slate-600" />
                          )}
                          <span>Pagar com Cartão</span>
                        </button>
                      </div>
                    )}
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
