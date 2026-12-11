// src/pages/AssinaturaPendente.tsx
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import * as LucideIcons from '../utils/lucideIcons';
import { supabase } from '../lib/supabase';
import { useAppContext } from '../context/AppContext';
import { BotaoWhatsappFlutuante } from '../components/BotaoWhatsappFlutuante';
import { FundoPraiaWireframe5D } from '../components/FundoPraiaWireframe5D';
import {
  VERSAO_POLITICA_CANCELAMENTO,
  carregarUltimoAceitePolitica,
  registrarAceitePoliticaBanco,
  type RegistroAceitePolitica
} from '../utils/politicasCancelamento';
import {
  obterConfiguracaoGlobalLocal,
  carregarConfiguracaoGlobalSaaS,
  calcularCiclosAssinaturaParaEmpresa,
  gerarPagamentoPixMercadoPago,
  consultarStatusPagamentoMercadoPago,
  criarCheckoutMercadoPago,
  EVENTO_CONFIG_SAAS_ATUALIZADA,
  ORDEM_CICLOS_ASSINATURA,
  type ConfiguracaoGlobalSaaS,
  type IdCicloCobranca,
  type CicloAssinaturaConfig,
  type DadosPixMercadoPago
} from '../utils/configuracoesSaaS';

interface RespostaCheckoutMP {
  init_point?: string;
  sandbox_init_point?: string;
  approved?: boolean;
  status?: string;
  error?: string;
}

interface CicloCard3DProps {
  ciclo: CicloAssinaturaConfig;
  ativo: boolean;
  exibirDestaque: boolean;
  formatarMoeda: (v: number) => string;
  onSelect: () => void;
}

/**
 * Card compacto de ciclo com inclinação 3D sutil ao passar o mouse
 * e leve elevação ao toque em telas touchscreen.
 */
function CicloCard3D({
  ciclo,
  ativo,
  exibirDestaque,
  formatarMoeda,
  onSelect
}: CicloCard3DProps) {
  const [tilt, setTilt] = useState<{ rx: number; ry: number; interagindo: boolean }>({
    rx: 0,
    ry: 0,
    interagindo: false
  });

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== 'mouse') return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const relX = (e.clientX - rect.left) / rect.width;
    const relY = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: Number(((0.5 - relY) * 6).toFixed(2)),
      ry: Number(((relX - 0.5) * 6).toFixed(2)),
      interagindo: true
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'touch') {
      setTilt({ rx: 3, ry: -1.5, interagindo: true });
    }
  };

  const handlePointerReset = () => {
    if (!tilt.interagindo) return;
    setTilt({ rx: 0, ry: 0, interagindo: false });
  };

  const estilo3D = {
    transform: tilt.interagindo
      ? `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateY(-2px)`
      : 'perspective(900px) rotateX(0deg) rotateY(0deg) translateY(0px)',
    transition: tilt.interagindo
      ? 'transform 120ms ease-out'
      : 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)'
  };

  const temDestaque = exibirDestaque && Boolean(ciclo.destaqueBadge);

  return (
    <button
      type="button"
      role="radio"
      aria-checked={ativo}
      onClick={onSelect}
      onPointerMove={handlePointerMove}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerReset}
      onPointerLeave={handlePointerReset}
      onPointerCancel={handlePointerReset}
      style={estilo3D}
      className={`group relative w-full text-left p-3.5 sm:p-4 rounded-2xl border cursor-pointer select-none transition-colors duration-200 ${
        ativo
          ? 'bg-slate-900 text-white border-slate-900 shadow-lg shadow-slate-900/15'
          : 'bg-white/90 hover:bg-white text-slate-900 border-slate-200 hover:border-emerald-300 shadow-xs hover:shadow-md hover:shadow-emerald-950/5'
      }`}
    >
      {/* Nome do ciclo + indicador de seleção */}
      <div className="flex items-center justify-between gap-2">
        <span
          className={`text-xs font-bold uppercase tracking-wider ${
            ativo ? 'text-white' : 'text-slate-800'
          }`}
        >
          {ciclo.nome}
        </span>
        <span
          className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors duration-200 ${
            ativo
              ? 'border-emerald-400 bg-emerald-500 text-white'
              : 'border-slate-300 group-hover:border-emerald-500'
          }`}
        >
          {ativo && <LucideIcons.Check size={10} strokeWidth={3} />}
        </span>
      </div>

      {/* Destaque ou vigência */}
      <span
        className={`block mt-0.5 text-[10px] font-semibold truncate ${
          temDestaque
            ? ativo
              ? 'text-amber-300'
              : 'text-amber-600'
            : 'text-slate-400'
        }`}
      >
        {temDestaque ? `★ ${ciclo.destaqueBadge}` : `${ciclo.diasVigencia} dias`}
      </span>

      {/* Valor mensal equivalente */}
      <div className="mt-3">
        {typeof ciclo.valorMensalOriginal === 'number' && ciclo.valorMensalOriginal > ciclo.valorMensalEquivalente && (
          <div className="flex items-center gap-1.5 mb-0.5">
            <span className="text-2xs text-slate-400 line-through tabular-nums">
              R$ {formatarMoeda(ciclo.valorMensalOriginal)}
            </span>
            {ciclo.descontoCampanhaAplicado ? (
              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 text-2xs font-semibold">
                -{ciclo.descontoCampanhaAplicado}% {ciclo.campanhaNomeAtiva || 'Promo'}
              </span>
            ) : null}
          </div>
        )}
        <div className="flex items-baseline gap-1">
          <span className="text-2xs font-semibold text-slate-400">R$</span>
          <span className="text-lg sm:text-xl font-bold tracking-tight tabular-nums">
            {formatarMoeda(ciclo.valorMensalEquivalente)}
          </span>
          <span className="text-2xs text-slate-400">/mês</span>
        </div>
      </div>

      {/* Total do ciclo + desconto */}
      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
        <span className={`tabular-nums truncate ${ativo ? 'text-slate-400' : 'text-slate-500'}`}>
          Total R$ {formatarMoeda(ciclo.valorTotalCiclo)}
        </span>
        {ciclo.descontoPercentual > 0 && (
          <span
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
              ativo ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-50 text-emerald-700'
            }`}
          >
            -{ciclo.descontoPercentual}%
          </span>
        )}
      </div>
    </button>
  );
}

export function AssinaturaPendente() {
  const contexto = useAppContext();
  const navigate = useNavigate();
  const empresa = contexto?.dadosEmpresa;
  const loading = contexto?.carregandoContexto;

  const [configSaaS, setConfigSaaS] = useState<ConfiguracaoGlobalSaaS>(() =>
    obterConfiguracaoGlobalLocal()
  );

  const [cicloSelecionadoId, setCicloSelecionadoId] = useState<IdCicloCobranca>(() => {
    const cicloEmpresa = empresa?.ciclo_cobranca as IdCicloCobranca | undefined;
    if (cicloEmpresa && ORDEM_CICLOS_ASSINATURA.includes(cicloEmpresa)) {
      return cicloEmpresa;
    }
    return 'semestral';
  });

  const [menuRecursosAberto, setMenuRecursosAberto] = useState<boolean>(false);
  const [modalPoliticaAberto, setModalPoliticaAberto] = useState<boolean>(false);
  const [aceitePolitica, setAceitePolitica] = useState<boolean>(false);
  const [alertaAceite, setAlertaAceite] = useState<boolean>(false);
  const [registroAceite, setRegistroAceite] = useState<RegistroAceitePolitica | null>(null);
  const [salvandoAceite, setSalvandoAceite] = useState<boolean>(false);
  const [gerandoCheckout, setGerandoCheckout] = useState<boolean>(false);
  const [gerandoPix, setGerandoPix] = useState<boolean>(false);
  const [dadosPix, setDadosPix] = useState<DadosPixMercadoPago | null>(null);
  const [copiadoPix, setCopiadoPix] = useState<boolean>(false);
  const [sincronizandoAcesso, setSincronizandoAcesso] = useState<boolean>(false);
  const [avisoCheckout, setAvisoCheckout] = useState<{
    tipo: 'sucesso' | 'info' | 'erro';
    texto: string;
  } | null>(null);

  const painelPixRef = useRef<HTMLDivElement>(null);
  const dropdownRecursosRef = useRef<HTMLDivElement>(null);

  // Fecha o menu dropdown leve ao clicar fora
  useEffect(() => {
    if (!menuRecursosAberto) return;
    const handleClickFora = (e: MouseEvent) => {
      if (
        dropdownRecursosRef.current &&
        !dropdownRecursosRef.current.contains(e.target as Node)
      ) {
        setMenuRecursosAberto(false);
      }
    };
    document.addEventListener('mousedown', handleClickFora);
    return () => document.removeEventListener('mousedown', handleClickFora);
  }, [menuRecursosAberto]);

  // Fecha o modal de políticas ao pressionar Escape
  useEffect(() => {
    if (!modalPoliticaAberto) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalPoliticaAberto(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [modalPoliticaAberto]);

  // Sincroniza configurações globais de preços e planos salvas pelo Super Admin
  useEffect(() => {
    let ativo = true;
    const sincronizarConfig = () => {
      carregarConfiguracaoGlobalSaaS().then((remoto) => {
        if (ativo) setConfigSaaS(remoto);
      });
    };

    sincronizarConfig();

    window.addEventListener(EVENTO_CONFIG_SAAS_ATUALIZADA, sincronizarConfig);
    window.addEventListener('focus', sincronizarConfig);
    window.addEventListener('storage', sincronizarConfig);

    return () => {
      ativo = false;
      window.removeEventListener(EVENTO_CONFIG_SAAS_ATUALIZADA, sincronizarConfig);
      window.removeEventListener('focus', sincronizarConfig);
      window.removeEventListener('storage', sincronizarConfig);
    };
  }, []);

  const { listaCiclos: listaCiclosCalculados } = useMemo(
    () => calcularCiclosAssinaturaParaEmpresa(configSaaS, empresa),
    [configSaaS, empresa]
  );

  const cicloAtual =
    listaCiclosCalculados.find((c) => c.id === cicloSelecionadoId) || listaCiclosCalculados[0];

  // Evita repetição visual do mesmo selo "Mais Escolhido" em múltiplos cards simultaneamente
  const idCicloMaisEscolhidoUnico = useMemo(() => {
    const comDestaque = listaCiclosCalculados.filter(
      (c) => c.destaqueBadge.trim().toLowerCase() === 'mais escolhido'
    );
    if (comDestaque.length <= 1) return comDestaque[0]?.id;
    const preferido = comDestaque.find((c) => c.id === 'semestral') || comDestaque[comDestaque.length - 1];
    return preferido.id;
  }, [listaCiclosCalculados]);

  // Carrega o último aceite das políticas registrado no banco para este estabelecimento
  useEffect(() => {
    const empresaId = empresa?.id;
    if (!empresaId) return;
    let ativo = true;

    carregarUltimoAceitePolitica(empresaId).then((existente) => {
      if (!ativo) return;
      if (existente) {
        setRegistroAceite(existente);
        setAceitePolitica(true);
      } else {
        setRegistroAceite(null);
        setAceitePolitica(false);
      }
    });

    return () => {
      ativo = false;
    };
  }, [empresa?.id]);

  // Redireciona automaticamente para o painel assim que a assinatura estiver ativa
  useEffect(() => {
    if (contexto && !loading && empresa) {
      if (contexto.verificarAcessoLiberado()) {
        const destino = contexto.garcomLogado?.cargo === 'admin' ? '/admin' : '/';
        navigate(destino, { replace: true });
      }
    }
  }, [contexto, empresa, loading, navigate]);

  // Verifica automaticamente o retorno do Mercado Pago quando o cliente volta do checkout
  const verificarRetornoMercadoPago = useCallback(async () => {
    if (typeof window === 'undefined' || !contexto || !empresa?.id) return;
    const params = new URLSearchParams(window.location.search);
    const paymentId = params.get('payment_id') || params.get('collection_id');
    const statusUrl =
      params.get('status') || params.get('collection_status') || params.get('retorno_mp');

    if (!paymentId && !statusUrl) return;

    setSincronizandoAcesso(true);
    try {
      let aprovadoConfirmado = false;

      if (paymentId) {
        const res = await consultarStatusPagamentoMercadoPago(paymentId);
        if (res.approved) {
          aprovadoConfirmado = true;
        } else {
          const { data } = await supabase.functions.invoke<RespostaCheckoutMP>(
            'mercadopago-checkout',
            {
              body: {
                action: 'verifyPayment',
                paymentId
              }
            }
          );
          if (data?.approved) {
            aprovadoConfirmado = true;
          }
        }
      }

      if (aprovadoConfirmado) {
        setAvisoCheckout({
          tipo: 'sucesso',
          texto: 'Pagamento aprovado! Liberando o acesso do seu estabelecimento...'
        });
      } else if (statusUrl === 'pending' || statusUrl === 'pendente') {
        setAvisoCheckout({
          tipo: 'info',
          texto: 'Pagamento em processamento. Assim que compensado, seu acesso será liberado.'
        });
      }

      await contexto.carregarDados(false);
      window.history.replaceState({}, '', '/assinatura-pendente');
    } catch {
      await contexto.carregarDados(false);
    } finally {
      setSincronizandoAcesso(false);
    }
  }, [contexto, empresa]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void verificarRetornoMercadoPago();
    }, 0);
    return () => clearTimeout(timer);
  }, [verificarRetornoMercadoPago]);

  const handleSair = () => {
    contexto?.setGarcomLogado(null);
    navigate('/login', { replace: true });
  };

  const handleVerificarLiberacao = useCallback(
    async (silencioso = false) => {
      if (!contexto || sincronizandoAcesso) return;
      if (!silencioso) {
        setSincronizandoAcesso(true);
        setAvisoCheckout(null);
      }
      try {
        if (dadosPix?.paymentId && empresa?.id) {
          const resPix = await consultarStatusPagamentoMercadoPago(dadosPix.paymentId);
          if (resPix.approved) {
            setAvisoCheckout({
              tipo: 'sucesso',
              texto: 'Pagamento PIX confirmado! Liberando seu acesso...'
            });
          }
        }

        await contexto.carregarDados(silencioso);
        if (!silencioso && !contexto.verificarAcessoLiberado()) {
          setAvisoCheckout({
            tipo: 'info',
            texto:
              'Ainda não identificamos a compensação. Assim que concluir o PIX no app do seu banco, aguarde alguns segundos.'
          });
        }
      } finally {
        if (!silencioso) setSincronizandoAcesso(false);
      }
    },
    [contexto, dadosPix, empresa, sincronizandoAcesso]
  );

  // Polling automático a cada 5s quando o QR Code PIX está visível na tela
  useEffect(() => {
    if (!dadosPix) return;
    const interval = setInterval(() => {
      void handleVerificarLiberacao(true);
    }, 5000);
    return () => clearInterval(interval);
  }, [dadosPix, handleVerificarLiberacao]);

  const formatarMoeda = (valor: number): string => {
    return valor.toLocaleString('pt-BR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  };

  const whatsappSuporte = (configSaaS.whatsappSuporte || '5585920008349').replace(/\D/g, '');
  const nomeEstabelecimento = empresa?.nome_fantasia || 'Meu Estabelecimento';
  const emailResponsavel = contexto?.garcomLogado?.email || empresa?.email_contato || '';

  const obterLinkDiretoConfigurado = (ciclo: CicloAssinaturaConfig): string => {
    if (ciclo.linkCheckoutDireto && ciclo.linkCheckoutDireto.trim().startsWith('http')) {
      return ciclo.linkCheckoutDireto.trim();
    }
    const envMap: Record<IdCicloCobranca, string | undefined> = {
      mensal: import.meta.env.VITE_MP_LINK_MENSAL as string | undefined,
      trimestral: import.meta.env.VITE_MP_LINK_TRIMESTRAL as string | undefined,
      semestral: import.meta.env.VITE_MP_LINK_SEMESTRAL as string | undefined,
      anual: import.meta.env.VITE_MP_LINK_ANUAL as string | undefined
    };
    return (
      envMap[ciclo.id] ||
      (import.meta.env.VITE_MERCADOPAGO_CHECKOUT_URL as string | undefined) ||
      ''
    ).trim();
  };

  // Garante a gravação do aceite no banco de dados (empresa, versão, data/hora e IP)
  const garantirAceitePersistidoNoBanco = async (): Promise<void> => {
    if (!empresa?.id) return;
    if (
      registroAceite &&
      registroAceite.persistidoBanco &&
      registroAceite.empresa_id === empresa.id &&
      registroAceite.versao_politica === VERSAO_POLITICA_CANCELAMENTO &&
      registroAceite.ciclo_selecionado === cicloAtual.id
    ) {
      return;
    }

    setSalvandoAceite(true);
    try {
      const gravado = await registrarAceitePoliticaBanco({
        empresaId: empresa.id,
        versaoPolitica: VERSAO_POLITICA_CANCELAMENTO,
        cicloId: cicloAtual.id,
        canalOrigem: 'assinatura_pendente'
      });
      setRegistroAceite(gravado);
    } finally {
      setSalvandoAceite(false);
    }
  };

  // Registra a ciência do cliente no estado e persiste no banco ao marcar o aceite
  const handleAlterarAceite = (aceito: boolean) => {
    setAceitePolitica(aceito);
    if (!aceito) return;
    setAlertaAceite(false);
    void garantirAceitePersistidoNoBanco();
  };

  // Garante o aceite das políticas antes de qualquer contratação
  const exigirAceitePolitica = (): boolean => {
    if (aceitePolitica) return true;
    setAlertaAceite(true);
    return false;
  };

  const handleGerarPixDireto = async () => {
    if (gerandoPix) return;
    setGerandoPix(true);
    setAvisoCheckout(null);

    try {
      await garantirAceitePersistidoNoBanco();
      const pix = await gerarPagamentoPixMercadoPago({
        cicloId: cicloAtual.id
      });
      setDadosPix(pix);
      setTimeout(() => {
        painelPixRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 100);
    } catch (err: unknown) {
      setAvisoCheckout({
        tipo: 'erro',
        texto:
          err instanceof Error
            ? err.message
            : 'Não foi possível gerar o QR Code PIX no momento.'
      });
    } finally {
      setGerandoPix(false);
    }
  };

  const handleCopiarCodigoPix = async () => {
    if (!dadosPix?.qrCodeCopiaECola) return;
    try {
      await navigator.clipboard.writeText(dadosPix.qrCodeCopiaECola);
      setCopiadoPix(true);
      setTimeout(() => setCopiadoPix(false), 2500);
    } catch {
      // Ignora
    }
  };

  const handleIrParaCheckoutMercadoPago = async () => {
    if (gerandoCheckout) return;
    setGerandoCheckout(true);
    setAvisoCheckout(null);

    try {
      await garantirAceitePersistidoNoBanco();
      const { init_point } = await criarCheckoutMercadoPago({
        cicloId: cicloAtual.id,
        redirectPath: '/assinatura-pendente'
      });
      window.location.assign(init_point);
    } catch (err: unknown) {
      const linkDiretoMP = obterLinkDiretoConfigurado(cicloAtual);
      if (linkDiretoMP) {
        const ref = `${empresa?.id || 'estabelecimento'}|${cicloAtual.id}`;
        const separador = linkDiretoMP.includes('?') ? '&' : '?';
        window.location.assign(
          `${linkDiretoMP}${separador}external_reference=${encodeURIComponent(ref)}`
        );
        return;
      }

      setAvisoCheckout({
        tipo: 'erro',
        texto:
          err instanceof Error
            ? err.message
            : 'Não foi possível conectar ao servidor do Mercado Pago.'
      });
    } finally {
      setGerandoCheckout(false);
    }
  };

  const linkSolicitarPeriodoTeste = `https://wa.me/${whatsappSuporte}?text=${encodeURIComponent(
    `Olá! Concluí o cadastro do estabelecimento *${nomeEstabelecimento}*${emailResponsavel ? ` (${emailResponsavel})` : ''} no ${configSaaS.nomeSistema} e gostaria de solicitar um *período de teste* para conhecer o sistema.`
  )}`;

  if (loading) {
    return (
      <div className="min-h-dvh bg-slate-50 flex flex-col items-center justify-center gap-3 font-sans p-4 pt-safe pb-safe">
        <div className="w-10 h-10 border-4 border-slate-200 border-t-emerald-600 rounded-full animate-spin" />
        <p className="text-xs font-medium text-slate-500 uppercase tracking-widest animate-pulse">
          Sincronizando...
        </p>
      </div>
    );
  }

  const cicloMensalReferencia =
    listaCiclosCalculados.find((c) => c.id === 'mensal')?.valorMensalEquivalente ??
    cicloAtual.valorMensalEquivalente;
  const valorCheioSemDesconto = cicloMensalReferencia * cicloAtual.meses;
  const economiaCicloAtual =
    cicloAtual.meses > 1
      ? Math.max(0, valorCheioSemDesconto - cicloAtual.valorTotalCiclo)
      : 0;

  return (
    <div className="min-h-dvh w-full bg-slate-50 font-sans text-slate-900 antialiased selection:bg-slate-900 selection:text-white flex flex-col relative overflow-x-hidden">
      {/* Fundo vetorial 5D Wireframe verde com coco, guarda-sol e ondas */}
      <FundoPraiaWireframe5D />

      {/* BARRA SUPERIOR */}
      <header className="w-full sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-slate-200/70 pt-safe">
        <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500 border border-amber-600 text-amber-100 flex items-center justify-center shadow-xs shrink-0">
              <LucideIcons.Umbrella size={18} strokeWidth={2.3} />
            </div>
            <div className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-widest text-slate-400 truncate">
                {configSaaS.nomeSistema}
              </span>
              <h1 className="text-xs sm:text-sm font-bold text-slate-900 uppercase tracking-tight truncate">
                {nomeEstabelecimento}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Dropdown leve: recursos incluídos no plano */}
            <div ref={dropdownRecursosRef} className="relative">
              <button
                type="button"
                aria-expanded={menuRecursosAberto}
                onClick={() => setMenuRecursosAberto((prev) => !prev)}
                className={`h-9 px-3 sm:px-3.5 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-all duration-200 active:scale-95 cursor-pointer ${
                  menuRecursosAberto
                    ? 'bg-emerald-950 text-white border-emerald-950 shadow-sm'
                    : 'bg-slate-100/90 hover:bg-white text-slate-700 border-slate-200/90 hover:border-emerald-300'
                }`}
              >
                <LucideIcons.Sparkles
                  size={13}
                  className={menuRecursosAberto ? 'text-emerald-300' : 'text-emerald-600'}
                />
                <span className="hidden sm:inline">Recursos inclusos</span>
                <span className="sm:hidden">Incluso</span>
                <LucideIcons.ChevronDown
                  size={13}
                  className={`transition-transform duration-200 ${
                    menuRecursosAberto ? 'rotate-180' : 'rotate-0'
                  }`}
                />
              </button>

              <div
                className={`absolute right-0 mt-2 w-72 sm:w-80 rounded-2xl bg-white/95 backdrop-blur-xl border border-slate-200/90 shadow-xl shadow-slate-900/10 p-4 z-30 origin-top-right transition-all duration-200 ${
                  menuRecursosAberto
                    ? 'opacity-100 scale-100 translate-y-0 pointer-events-auto'
                    : 'opacity-0 scale-95 -translate-y-1.5 pointer-events-none'
                }`}
              >
                <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-slate-100">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                    Tudo liberado no plano
                  </span>
                  <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                    100% Completo
                  </span>
                </div>
                <ul className="space-y-2">
                  {configSaaS.recursosPlano.map((recurso, idx) => (
                    <li
                      key={`${idx}-${recurso}`}
                      className="flex items-start gap-2 text-xs text-slate-700"
                    >
                      <span className="w-4 h-4 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0 mt-0.5">
                        <LucideIcons.Check size={10} strokeWidth={3} />
                      </span>
                      <span className="leading-snug">{recurso}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSair}
              title="Encerrar sessão"
              className="h-9 px-3 rounded-full bg-slate-100/90 hover:bg-rose-50 border border-slate-200/80 hover:border-rose-200 text-slate-600 hover:text-rose-700 text-xs font-medium inline-flex items-center gap-1.5 transition-all duration-200 active:scale-95 cursor-pointer"
            >
              <LucideIcons.LogOut size={14} strokeWidth={2.2} />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>
      </header>

      {/* CONTEÚDO EM COLUNA ÚNICA ALINHADA (MOBILE & DESKTOP) */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10 relative z-10 space-y-4 sm:space-y-5 animate-in fade-in duration-300">
        {/* Título */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50/90 border border-emerald-200/80 text-[11px] font-semibold text-emerald-800">
              <LucideIcons.Zap size={12} className="text-emerald-600" />
              PIX sem taxa • Liberação imediata
            </span>
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              {configSaaS.planoNome}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Escolha o ciclo e ative seu estabelecimento na hora.
            </p>
          </div>

          {configSaaS.promocaoAtiva && (
            <span className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium">
              <LucideIcons.Sparkles size={13} className="text-amber-600 shrink-0" />
              <span>{configSaaS.promocaoTextoBanner}</span>
            </span>
          )}
        </div>

        {/* Alerta de retorno ou erro do checkout */}
        {avisoCheckout && (
          <div
            className={`flex items-start gap-2.5 p-3.5 rounded-2xl border text-xs font-medium animate-in fade-in duration-200 ${
              avisoCheckout.tipo === 'sucesso'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : avisoCheckout.tipo === 'erro'
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            {avisoCheckout.tipo === 'sucesso' ? (
              <LucideIcons.CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
            ) : avisoCheckout.tipo === 'erro' ? (
              <LucideIcons.AlertCircle size={16} className="text-rose-600 shrink-0 mt-0.5" />
            ) : (
              <LucideIcons.Clock size={16} className="text-amber-600 shrink-0 mt-0.5" />
            )}
            <span className="leading-relaxed">{avisoCheckout.texto}</span>
          </div>
        )}

        {/* Ciclos: 2x2 no celular, 4 colunas no computador */}
        <div
          role="radiogroup"
          aria-label="Ciclos de assinatura"
          className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3"
        >
          {listaCiclosCalculados.map((ciclo) => {
            const isMaisEscolhido =
              ciclo.destaqueBadge.trim().toLowerCase() === 'mais escolhido';
            const exibirDestaque = isMaisEscolhido
              ? ciclo.id === idCicloMaisEscolhidoUnico
              : Boolean(ciclo.destaqueBadge);

            return (
              <CicloCard3D
                key={ciclo.id}
                ciclo={ciclo}
                ativo={ciclo.id === cicloAtual.id}
                exibirDestaque={exibirDestaque}
                formatarMoeda={formatarMoeda}
                onSelect={() => {
                  setCicloSelecionadoId(ciclo.id);
                  setDadosPix(null);
                  setAvisoCheckout(null);
                }}
              />
            );
          })}
        </div>

        {/* Aceite das políticas de cancelamento (CDC) */}
        <div
          className={`w-full rounded-2xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors duration-200 ${
            alertaAceite
              ? 'bg-rose-50/95 border-rose-300 ring-2 ring-rose-200'
              : 'bg-white/85 backdrop-blur-md border-slate-200'
          }`}
        >
          <label className="flex items-start gap-2.5 cursor-pointer min-w-0">
            <input
              type="checkbox"
              checked={aceitePolitica}
              onChange={(e) => handleAlterarAceite(e.target.checked)}
              className="mt-0.5 w-4 h-4 shrink-0 accent-emerald-600 cursor-pointer"
            />
            <span className="text-xs text-slate-600 leading-relaxed">
              Li e concordo com as{' '}
              <strong className="font-semibold text-slate-800">Políticas de Cancelamento</strong>,
              em conformidade com o Código de Defesa do Consumidor, incluindo o direito de
              arrependimento em 7 dias.
              {alertaAceite && (
                <span className="block mt-1 font-semibold text-rose-700">
                  Confirme o aceite para prosseguir com a assinatura.
                </span>
              )}
              {aceitePolitica && salvandoAceite && (
                <span className="block mt-1 text-[11px] text-slate-500">
                  Registrando aceite para este estabelecimento...
                </span>
              )}
              {aceitePolitica && !salvandoAceite && registroAceite?.persistidoBanco && (
                <span className="block mt-1 text-[11px] font-medium text-emerald-700">
                  Aceite registrado (v{registroAceite.versao_politica}) em{' '}
                  {new Date(registroAceite.aceito_em).toLocaleString('pt-BR', {
                    dateStyle: 'short',
                    timeStyle: 'short'
                  })}
                  {registroAceite.ip_origem &&
                  registroAceite.ip_origem !== 'nao-identificado'
                    ? ` • IP ${registroAceite.ip_origem}`
                    : ''}
                </span>
              )}
            </span>
          </label>

          <button
            type="button"
            onClick={() => setModalPoliticaAberto(true)}
            className="self-start sm:self-auto h-8 px-3.5 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors duration-200 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <LucideIcons.FileText size={13} className="shrink-0" />
            Políticas de cancelamento
          </button>
        </div>

        {/* Ciclo selecionado + pagamento (mesma largura dos cards) */}
        <div className="w-full bg-white/90 backdrop-blur-xl border border-slate-200 rounded-2xl shadow-lg shadow-slate-900/5 p-4 sm:p-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start justify-between lg:justify-start gap-4 lg:gap-6 min-w-0">
              <div className="min-w-0">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Ciclo selecionado
                </span>
                <div className="flex items-center gap-2 mt-0.5">
                  <strong className="text-sm font-bold text-slate-900 whitespace-nowrap">
                    Plano {cicloAtual.nome}
                  </strong>
                  <span className="px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200/80 text-[11px] font-medium text-slate-600 whitespace-nowrap">
                    {cicloAtual.diasVigencia} dias
                  </span>
                </div>
              </div>

              <div className="text-right lg:text-left lg:pl-6 lg:border-l lg:border-slate-200 shrink-0">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Total a pagar
                </span>
                <strong className="block text-lg sm:text-xl font-bold text-slate-900 tabular-nums leading-tight">
                  R$ {formatarMoeda(cicloAtual.valorTotalCiclo)}
                </strong>
                {economiaCicloAtual > 0.01 && (
                  <span className="block text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
                    Economia de R$ {formatarMoeda(economiaCicloAtual)}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 lg:shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (exigirAceitePolitica()) void handleGerarPixDireto();
                }}
                disabled={gerandoPix}
                className="h-11 px-5 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs uppercase tracking-wider rounded-full shadow-md shadow-slate-900/10 active:scale-95 transition-all duration-200 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                {gerandoPix ? (
                  <>
                    <LucideIcons.Loader2 size={15} className="animate-spin shrink-0" />
                    <span>Gerando PIX...</span>
                  </>
                ) : (
                  <>
                    <LucideIcons.QrCode size={15} className="text-emerald-400 shrink-0" />
                    <span>Gerar QR Code PIX</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (exigirAceitePolitica()) void handleIrParaCheckoutMercadoPago();
                }}
                disabled={gerandoCheckout}
                className="h-11 px-5 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 font-semibold text-xs uppercase tracking-wider rounded-full active:scale-95 transition-all duration-200 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
              >
                {gerandoCheckout ? (
                  <>
                    <LucideIcons.Loader2 size={15} className="animate-spin shrink-0" />
                    <span>Abrindo...</span>
                  </>
                ) : (
                  <>
                    <LucideIcons.CreditCard size={15} className="text-slate-500 shrink-0" />
                    <span>Pagar com Cartão</span>
                    <LucideIcons.ArrowRight size={13} className="shrink-0" />
                  </>
                )}
              </button>
            </div>
          </div>

          {/* QR Code PIX + Copia e Cola */}
          {dadosPix && (
            <div
              ref={painelPixRef}
              className="mt-4 pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-center gap-5 animate-in fade-in zoom-in-95 duration-200"
            >
              {dadosPix.qrCodeBase64 && (
                <div className="bg-white p-2.5 rounded-xl border border-emerald-200 shadow-xs shrink-0">
                  <img
                    src={`data:image/png;base64,${dadosPix.qrCodeBase64}`}
                    alt="QR Code PIX Mercado Pago"
                    className="w-40 h-40 object-contain"
                  />
                </div>
              )}

              <div className="flex-1 w-full space-y-3 text-center sm:text-left min-w-0">
                <div className="flex items-center justify-center sm:justify-start gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping shrink-0" />
                  <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                    PIX pronto • R$ {formatarMoeda(dadosPix.valor)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Escaneie no app do seu banco ou copie o código. A liberação ocorre automaticamente
                  após a confirmação.
                </p>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={dadosPix.qrCodeCopiaECola}
                    className="flex-1 min-w-0 h-10 px-3.5 rounded-full bg-slate-50 border border-slate-200 text-xs font-mono text-slate-700 select-all outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCopiarCodigoPix}
                    className={`h-10 px-4 rounded-full text-xs font-semibold uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0 active:scale-95 ${
                      copiadoPix
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    {copiadoPix ? (
                      <>
                        <LucideIcons.Check size={14} />
                        <span>Copiado!</span>
                      </>
                    ) : (
                      <>
                        <LucideIcons.Copy size={14} />
                        <span>Copiar PIX</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Ações auxiliares */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <a
            href={linkSolicitarPeriodoTeste}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full sm:w-auto h-9 px-4 rounded-full bg-white/80 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-200 text-slate-600 hover:text-emerald-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors duration-200 whitespace-nowrap"
          >
            <LucideIcons.Sparkles size={13} className="text-emerald-600 shrink-0" />
            Solicite período de teste
          </a>

          <div className="w-full sm:w-auto flex items-center justify-center gap-3">
            <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] text-slate-400">
              <LucideIcons.ShieldCheck size={13} className="text-emerald-600" />
              Pagamento seguro • Mercado Pago
            </span>
            <button
              type="button"
              onClick={() => void handleVerificarLiberacao(false)}
              disabled={sincronizandoAcesso}
              className="h-9 px-4 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors duration-200 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {sincronizandoAcesso ? (
                <LucideIcons.Loader2 size={13} className="animate-spin" />
              ) : (
                <LucideIcons.RefreshCw size={13} />
              )}
              Já efetuei o pagamento
            </button>
          </div>
        </div>
      </main>

      {/* MODAL: POLÍTICAS DE CANCELAMENTO (CDC + LGPD) */}
      {modalPoliticaAberto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-politica-cancelamento"
          onClick={() => setModalPoliticaAberto(false)}
          className="fixed inset-0 z-70 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[85dvh] overflow-hidden flex flex-col rounded-3xl bg-white border border-slate-200 shadow-2xl animate-in zoom-in-95 duration-200"
          >
            <div className="flex items-start justify-between gap-3 px-5 sm:px-6 pt-5 pb-4 border-b border-slate-100">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-emerald-700">
                  Código de Defesa do Consumidor
                </span>
                <h3
                  id="titulo-politica-cancelamento"
                  className="text-base sm:text-lg font-bold text-slate-900 mt-0.5"
                >
                  Políticas de Cancelamento
                </h3>
              </div>
              <button
                type="button"
                aria-label="Fechar políticas de cancelamento"
                onClick={() => setModalPoliticaAberto(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <LucideIcons.X size={15} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 space-y-3 text-xs text-slate-600 leading-relaxed">
              <section className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/70 space-y-1">
                <strong className="block text-emerald-900 font-semibold">
                  1. Direito de arrependimento em 7 dias
                </strong>
                <p>
                  Por se tratar de contratação on-line, você pode desistir sem precisar justificar em
                  até <strong>7 dias corridos</strong> a partir da contratação ou do primeiro
                  pagamento, com <strong>reembolso integral</strong> pelo mesmo meio utilizado (PIX
                  ou estorno no cartão).
                </p>
                <p className="text-[11px] text-emerald-800/80">
                  Art. 49 do CDC (Lei nº 8.078/1990) e Decreto nº 7.962/2013.
                </p>
              </section>

              <section className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
                <strong className="block text-slate-900 font-semibold">
                  2. Cancelamento a qualquer momento, sem multa
                </strong>
                <p>
                  Não há fidelidade nem multa. O cancelamento pode ser solicitado pelo mesmo canal
                  da contratação (painel ou suporte via WhatsApp), com efeito imediato sobre as
                  próximas cobranças e envio de comprovante. O acesso continua liberado até o último
                  dia do período já pago.
                </p>
                <p className="text-[11px] text-slate-500">
                  Arts. 39 e 51 do CDC e Decreto nº 11.034/2022.
                </p>
              </section>

              <section className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
                <strong className="block text-slate-900 font-semibold">
                  3. Planos trimestral, semestral e anual
                </strong>
                <p>
                  Após os 7 dias, você pode cancelar quando quiser. Se optar pelo reembolso do
                  período não utilizado, os meses já iniciados são calculados pelo valor do plano
                  mensal vigente (sem o desconto do ciclo longo) e o saldo restante é devolvido pelo
                  mesmo meio de pagamento.
                </p>
              </section>

              <section className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
                <strong className="block text-slate-900 font-semibold">
                  4. Transparência nas cobranças
                </strong>
                <p>
                  O valor contratado é garantido durante todo o ciclo pago. Renovações e eventuais
                  reajustes são sempre informados com antecedência, e nenhuma cobrança é feita sem
                  sua autorização.
                </p>
                <p className="text-[11px] text-slate-500">Art. 6º, III, do CDC.</p>
              </section>

              <section className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-1">
                <strong className="block text-slate-900 font-semibold">
                  5. Seus dados após o cancelamento
                </strong>
                <p>
                  Cardápio, histórico e cadastros ficam guardados com segurança por{' '}
                  <strong>30 dias</strong> para exportação ou reativação. Depois desse prazo são
                  excluídos, exceto o que a lei obriga manter (como registros fiscais).
                </p>
                <p className="text-[11px] text-slate-500">LGPD (Lei nº 13.709/2018).</p>
              </section>
            </div>

            <div className="px-5 sm:px-6 py-4 border-t border-slate-100 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalPoliticaAberto(false)}
                className="h-10 px-5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                onClick={() => {
                  handleAlterarAceite(true);
                  setModalPoliticaAberto(false);
                }}
                className="h-10 px-5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <LucideIcons.Check size={14} />
                Li e concordo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Botão flutuante do WhatsApp */}
      <BotaoWhatsappFlutuante
        mensagem={`Olá! Estou na página da ${configSaaS.planoNome} do estabelecimento ${nomeEstabelecimento} e gostaria de atendimento.`}
      />
    </div>
  );
}
