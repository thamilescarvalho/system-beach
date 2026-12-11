// src/utils/configuracoesSaaS.ts
import { supabase } from '../lib/supabase';
import { registrarFaturaPaga } from './faturasSaaS';

export type IdCicloCobranca = 'mensal' | 'trimestral' | 'semestral' | 'anual';

export interface CicloAssinaturaConfig {
  id: IdCicloCobranca;
  nome: string;
  periodicidadeLabel: string;
  meses: number;
  diasVigencia: number;
  valorMensalEquivalente: number;
  valorTotalCiclo: number;
  descontoPercentual: number;
  destaqueBadge: string;
  linkCheckoutDireto: string;
  ativo: boolean;
  valorMensalOriginal?: number;
  valorTotalOriginal?: number;
  campanhaNomeAtiva?: string;
  descontoCampanhaAplicado?: number;
}

export interface CampanhaPromocionalSaaS {
  ativa: boolean;
  nome: string;
  dataFim: string;
  descontoPlanoAtivo: boolean;
  descontoPlanoPercentual: number;
  descontoModulosAtivo: boolean;
  descontoModulosPercentual: number;
}

export interface ConfiguracaoGlobalSaaS {
  nomeSistema: string;
  subtituloLogin: string;
  textoRodapeLogin: string;
  textoBotaoCadastroLogin: string;
  whatsappSuporte: string;
  mensagemWhatsappPadrao: string;
  planoNome: string;
  planoBadgeTopo: string;
  planoSubtitulo: string;
  promocaoAtiva: boolean;
  promocaoTextoBanner: string;
  textoBotaoTesteGratis: string;
  recursosPlano: string[];
  mpGatewayToken?: string;
  precosModulos: {
    financeiro: number;
    qrcodes: number;
  };
  campanha: CampanhaPromocionalSaaS;
  ciclos: Record<IdCicloCobranca, CicloAssinaturaConfig>;
}

export interface DadosPixMercadoPago {
  paymentId: string;
  status: string;
  qrCodeCopiaECola: string;
  qrCodeBase64: string;
  ticketUrl: string;
  valor: number;
  cicloId: IdCicloCobranca;
  criadoEm: string;
}

export interface StatusIntegracaoMercadoPago {
  configured: boolean;
  source: 'env' | 'vault' | 'legacy' | 'none';
  maskedPreview: string;
}

export interface EmpresaPrecificacaoInput {
  id?: string;
  status_assinatura?: string | null;
  data_vencimento?: string | null;
  valor_mensalidade?: number | null;
  valor_modulos_mensal?: number | null;
  ciclo_cobranca?: string | null;
}

interface RespostaCriacaoPixMP {
  id?: number | string;
  status?: string;
  status_detail?: string;
  message?: string;
  cause?: Array<{ code?: number | string; description?: string }>;
  point_of_interaction?: {
    transaction_data?: {
      qr_code?: string;
      qr_code_base64?: string;
      ticket_url?: string;
    };
  };
}

interface RespostaPreferenceMP {
  id?: string;
  init_point?: string;
  sandbox_init_point?: string;
  message?: string;
}

interface RespostaUsuarioMP {
  id?: number;
  nickname?: string;
  email?: string;
}

const STORAGE_CONFIG_KEY = 'tsystem_saas_global_config_v1';
const STORAGE_MP_TOKEN_KEY = 'tsystem_mp_gateway_token_v1';
export const EVENTO_CONFIG_SAAS_ATUALIZADA = 'tsystem_config_saas_updated';
export const ORDEM_CICLOS_ASSINATURA: IdCicloCobranca[] = ['mensal', 'trimestral', 'semestral', 'anual'];

/**
 * Domínio oficial de produção do T-System Beach.
 */
export const URL_DOMINIO_PRODUCAO = 'https://www.t-systembeach.com.br';

/**
 * Retorna a URL base pública e segura (HTTPS) do sistema para redirecionamentos de e-mail
 * do Supabase e callbacks (back_urls / auto_return) do Mercado Pago.
 */
export function obterUrlBaseSistema(): string {
  const envUrl = ((import.meta.env.VITE_SITE_URL as string | undefined) || '').trim().replace(/\/$/, '');
  if (envUrl && envUrl.startsWith('https://')) {
    return envUrl;
  }

  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin.replace(/\/$/, '');
    const isLocal =
      origin.includes('localhost') ||
      origin.includes('127.0.0.1') ||
      origin.startsWith('http://');
    if (!isLocal && origin.startsWith('https://')) {
      return origin;
    }
  }

  return URL_DOMINIO_PRODUCAO;
}

/**
 * Retorna a URL base para links de redirecionamento de autenticação (confirmação de e-mail
 * e recuperação de senha). Respeita o ambiente atual (localhost durante testes locais ou
 * domínio HTTPS oficial em produção) para que o link do e-mail retorne ao ambiente ativo.
 */
export function obterUrlRedirecionamentoAuth(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin.replace(/\/$/, '');
    if (origin.startsWith('https://') || origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1')) {
      return origin;
    }
  }
  return obterUrlBaseSistema();
}

export const CONFIGURACAO_SAAS_PADRAO: ConfiguracaoGlobalSaaS = {
  nomeSistema: 'T-System Beach',
  subtituloLogin: 'Acessar Estabelecimento',
  textoRodapeLogin: 'Ainda não possui cadastro?',
  textoBotaoCadastroLogin: 'Contrate aqui uma assinatura',
  whatsappSuporte: (import.meta.env.VITE_WHATSAPP_SUPORTE as string | undefined) || '5585920008349',
  mensagemWhatsappPadrao: 'Olá! Preciso de atendimento sobre o T-System Beach.',
  planoNome: 'Assinatura Premium',
  planoBadgeTopo: 'Plano Oficial',
  planoSubtitulo: 'Escolha a periodicidade do seu ciclo para liberação imediata via PIX ou Cartão.',
  promocaoAtiva: false,
  promocaoTextoBanner: 'Economize até 33% nos ciclos com desconto progressivo!',
  textoBotaoTesteGratis: 'Solicite período de teste',
  recursosPlano: [
    'Mapa de Guarda-sóis e Mesas ilimitados em tempo real',
    'Comandas mobile ágeis sincronizadas com Bar e Cozinha',
    'Gestão de Caixa, Estoque, Equipe e Métricas Financeiras',
    'Impressão térmica Bluetooth/USB e Suporte dedicado'
  ],
  precosModulos: {
    financeiro: 29.90,
    qrcodes: 24.90
  },
  campanha: {
    ativa: false,
    nome: 'Black Friday',
    dataFim: '',
    descontoPlanoAtivo: true,
    descontoPlanoPercentual: 20,
    descontoModulosAtivo: false,
    descontoModulosPercentual: 15
  },
  ciclos: {
    mensal: {
      id: 'mensal',
      nome: 'Mensal',
      periodicidadeLabel: 'Cobrança mensal sem fidelidade',
      meses: 1,
      diasVigencia: 30,
      valorMensalEquivalente: 40.00,
      valorTotalCiclo: 40.00,
      descontoPercentual: 0,
      destaqueBadge: '',
      linkCheckoutDireto: (import.meta.env.VITE_MP_LINK_MENSAL as string | undefined) || '',
      ativo: true
    },
    trimestral: {
      id: 'trimestral',
      nome: 'Trimestral',
      periodicidadeLabel: 'Cobrado a cada 3 meses',
      meses: 3,
      diasVigencia: 90,
      valorMensalEquivalente: 35.00,
      valorTotalCiclo: 105.00,
      descontoPercentual: 10,
      destaqueBadge: '',
      linkCheckoutDireto: (import.meta.env.VITE_MP_LINK_TRIMESTRAL as string | undefined) || '',
      ativo: true
    },
    semestral: {
      id: 'semestral',
      nome: 'Semestral',
      periodicidadeLabel: 'Cobrado a cada 6 meses',
      meses: 6,
      diasVigencia: 180,
      valorMensalEquivalente: 30.00,
      valorTotalCiclo: 180.00,
      descontoPercentual: 20,
      destaqueBadge: 'Mais Escolhido',
      linkCheckoutDireto: (import.meta.env.VITE_MP_LINK_SEMESTRAL as string | undefined) || '',
      ativo: true
    },
    anual: {
      id: 'anual',
      nome: 'Anual',
      periodicidadeLabel: 'Cobrado anualmente',
      meses: 12,
      diasVigencia: 365,
      valorMensalEquivalente: 25.00,
      valorTotalCiclo: 300.00,
      descontoPercentual: 33,
      destaqueBadge: 'Maior Economia',
      linkCheckoutDireto: (import.meta.env.VITE_MP_LINK_ANUAL as string | undefined) || '',
      ativo: true
    }
  }
};

function normalizarCicloConfig(
  base: CicloAssinaturaConfig,
  parcial?: Partial<CicloAssinaturaConfig>
): CicloAssinaturaConfig {
  const mesclado = { ...base, ...(parcial || {}) };
  const mesesBruto = Number(mesclado.meses);
  const meses = Math.max(1, Number.isFinite(mesesBruto) && mesesBruto > 0 ? mesesBruto : base.meses);
  const diasBruto = Number(mesclado.diasVigencia);
  const diasVigencia = Math.max(
    1,
    Number.isFinite(diasBruto) && diasBruto > 0 ? Math.round(diasBruto) : base.diasVigencia
  );
  const valorMensalBruto = Number(mesclado.valorMensalEquivalente ?? base.valorMensalEquivalente);
  const valorMensal = Number(
    (Number.isFinite(valorMensalBruto) && valorMensalBruto >= 0
      ? valorMensalBruto
      : base.valorMensalEquivalente
    ).toFixed(2)
  );
  const valorTotalRaw = Number(mesclado.valorTotalCiclo ?? valorMensal * meses);
  const valorTotal = Number(
    (Number.isFinite(valorTotalRaw) && valorTotalRaw > 0
      ? valorTotalRaw
      : valorMensal * meses
    ).toFixed(2)
  );
  const descontoBruto = Number(mesclado.descontoPercentual ?? base.descontoPercentual);
  const descontoPercentual = Math.max(
    0,
    Math.min(95, Number.isFinite(descontoBruto) ? descontoBruto : base.descontoPercentual)
  );

  return {
    ...mesclado,
    meses,
    diasVigencia,
    valorMensalEquivalente: valorMensal,
    valorTotalCiclo: valorTotal,
    descontoPercentual
  };
}

function mesclarConfiguracao(
  parcial?: (Partial<ConfiguracaoGlobalSaaS> & { mpAccessToken?: unknown }) | null
): ConfiguracaoGlobalSaaS {
  if (!parcial || typeof parcial !== 'object') {
    return CONFIGURACAO_SAAS_PADRAO;
  }

  const restante = { ...parcial };
  if (typeof restante.mpAccessToken === 'string' && restante.mpAccessToken.trim() && !restante.mpGatewayToken) {
    restante.mpGatewayToken = restante.mpAccessToken.trim();
  }
  delete restante.mpAccessToken;

  const ciclosParciais = restante.ciclos || ({} as Partial<Record<IdCicloCobranca, CicloAssinaturaConfig>>);
  const precosParciais = (restante.precosModulos || {}) as Partial<Record<'financeiro' | 'qrcodes', unknown>>;
  const precoFinanceiro = Number(precosParciais.financeiro);
  const precoQrcodes = Number(precosParciais.qrcodes);
  const campanhaParcial = (restante.campanha || {}) as Partial<CampanhaPromocionalSaaS>;
  const descPlanoBruto = Number(
    campanhaParcial.descontoPlanoPercentual ?? CONFIGURACAO_SAAS_PADRAO.campanha.descontoPlanoPercentual
  );
  const descModulosBruto = Number(
    campanhaParcial.descontoModulosPercentual ?? CONFIGURACAO_SAAS_PADRAO.campanha.descontoModulosPercentual
  );

  return {
    ...CONFIGURACAO_SAAS_PADRAO,
    ...restante,
    nomeSistema:
      typeof restante.nomeSistema === 'string' && restante.nomeSistema.trim()
        ? restante.nomeSistema
        : CONFIGURACAO_SAAS_PADRAO.nomeSistema,
    planoNome:
      typeof restante.planoNome === 'string' && restante.planoNome.trim()
        ? restante.planoNome
        : CONFIGURACAO_SAAS_PADRAO.planoNome,
    whatsappSuporte:
      typeof restante.whatsappSuporte === 'string' && restante.whatsappSuporte.trim()
        ? restante.whatsappSuporte
        : CONFIGURACAO_SAAS_PADRAO.whatsappSuporte,
    recursosPlano:
      Array.isArray(restante.recursosPlano) && restante.recursosPlano.length > 0
        ? restante.recursosPlano
        : CONFIGURACAO_SAAS_PADRAO.recursosPlano,
    precosModulos: {
      financeiro:
        Number.isFinite(precoFinanceiro) && precoFinanceiro >= 0
          ? Number(precoFinanceiro.toFixed(2))
          : CONFIGURACAO_SAAS_PADRAO.precosModulos.financeiro,
      qrcodes:
        Number.isFinite(precoQrcodes) && precoQrcodes >= 0
          ? Number(precoQrcodes.toFixed(2))
          : CONFIGURACAO_SAAS_PADRAO.precosModulos.qrcodes
    },
    campanha: {
      ativa: Boolean(campanhaParcial.ativa),
      nome:
        typeof campanhaParcial.nome === 'string' && campanhaParcial.nome.trim()
          ? campanhaParcial.nome.trim()
          : CONFIGURACAO_SAAS_PADRAO.campanha.nome,
      dataFim: typeof campanhaParcial.dataFim === 'string' ? campanhaParcial.dataFim.trim() : '',
      descontoPlanoAtivo:
        typeof campanhaParcial.descontoPlanoAtivo === 'boolean'
          ? campanhaParcial.descontoPlanoAtivo
          : CONFIGURACAO_SAAS_PADRAO.campanha.descontoPlanoAtivo,
      descontoPlanoPercentual: Math.max(
        0,
        Math.min(
          90,
          Number.isFinite(descPlanoBruto)
            ? Number(descPlanoBruto.toFixed(0))
            : CONFIGURACAO_SAAS_PADRAO.campanha.descontoPlanoPercentual
        )
      ),
      descontoModulosAtivo:
        typeof campanhaParcial.descontoModulosAtivo === 'boolean'
          ? campanhaParcial.descontoModulosAtivo
          : CONFIGURACAO_SAAS_PADRAO.campanha.descontoModulosAtivo,
      descontoModulosPercentual: Math.max(
        0,
        Math.min(
          90,
          Number.isFinite(descModulosBruto)
            ? Number(descModulosBruto.toFixed(0))
            : CONFIGURACAO_SAAS_PADRAO.campanha.descontoModulosPercentual
        )
      )
    },
    ciclos: {
      mensal: normalizarCicloConfig(CONFIGURACAO_SAAS_PADRAO.ciclos.mensal, ciclosParciais.mensal),
      trimestral: normalizarCicloConfig(CONFIGURACAO_SAAS_PADRAO.ciclos.trimestral, ciclosParciais.trimestral),
      semestral: normalizarCicloConfig(CONFIGURACAO_SAAS_PADRAO.ciclos.semestral, ciclosParciais.semestral),
      anual: normalizarCicloConfig(CONFIGURACAO_SAAS_PADRAO.ciclos.anual, ciclosParciais.anual)
    }
  };
}

export function ehCampanhaPromocionalVigente(
  campanha?: CampanhaPromocionalSaaS | null
): boolean {
  if (!campanha?.ativa) return false;
  if (!campanha.dataFim) return true;
  const limite = new Date(`${campanha.dataFim.trim()}T23:59:59`);
  if (Number.isNaN(limite.getTime())) return true;
  return limite.getTime() >= Date.now();
}

export function obterDescontoCampanhaPlano(
  config?: ConfiguracaoGlobalSaaS | null
): number {
  if (!config?.campanha) return 0;
  if (!ehCampanhaPromocionalVigente(config.campanha)) return 0;
  if (!config.campanha.descontoPlanoAtivo) return 0;
  const pct = Number(config.campanha.descontoPlanoPercentual || 0);
  return pct > 0 ? Math.min(90, pct) : 0;
}

export function obterDescontoCampanhaModulos(
  config?: ConfiguracaoGlobalSaaS | null
): number {
  if (!config?.campanha) return 0;
  if (!ehCampanhaPromocionalVigente(config.campanha)) return 0;
  if (!config.campanha.descontoModulosAtivo) return 0;
  const pct = Number(config.campanha.descontoModulosPercentual || 0);
  return pct > 0 ? Math.min(90, pct) : 0;
}

/**
 * Motor único e determinístico de precificação de ciclos:
 * - Para quem AINDA NÃO CONTRATOU (status_assinatura === 'pendente' ou sem data_vencimento):
 *   exibe SEMPRE os valores globais atualizados salvos pelo Super Admin, aplicando a campanha do plano quando vigente.
 */
function calcularCiclosPlanoBase(
  configSaaS: ConfiguracaoGlobalSaaS,
  empresa?: EmpresaPrecificacaoInput | null
): {
  listaCiclos: CicloAssinaturaConfig[];
  possuiValorPersonalizadoCliente: boolean;
  valorMensalReferencia: number;
} {
  const ciclosAtivos = ORDEM_CICLOS_ASSINATURA.map((id) => configSaaS.ciclos[id]).filter((c) => c.ativo);
  const listaBaseSemCampanha = ciclosAtivos.length > 0 ? ciclosAtivos : [configSaaS.ciclos.mensal];
  const descontoCampanhaPlano = obterDescontoCampanhaPlano(configSaaS);

  const valorMensalGlobal = Number(configSaaS.ciclos.mensal.valorMensalEquivalente || 40);
  const statusEmpresa = String(empresa?.status_assinatura || 'pendente');
  const isAindaNaoContratou = statusEmpresa === 'pendente' || !empresa?.data_vencimento;

  const listaBase =
    isAindaNaoContratou && descontoCampanhaPlano > 0
      ? listaBaseSemCampanha.map((ciclo) => {
          const fator = 1 - descontoCampanhaPlano / 100;
          const mensalPromo = Number((ciclo.valorMensalEquivalente * fator).toFixed(2));
          const totalPromo = Number((ciclo.valorTotalCiclo * fator).toFixed(2));
          return {
            ...ciclo,
            valorMensalOriginal: ciclo.valorMensalEquivalente,
            valorTotalOriginal: ciclo.valorTotalCiclo,
            valorMensalEquivalente: mensalPromo,
            valorTotalCiclo: totalPromo,
            campanhaNomeAtiva: configSaaS.campanha.nome,
            descontoCampanhaAplicado: descontoCampanhaPlano
          };
        })
      : listaBaseSemCampanha;

  const valorMensalReferenciaGlobal =
    isAindaNaoContratou && descontoCampanhaPlano > 0
      ? Number((valorMensalGlobal * (1 - descontoCampanhaPlano / 100)).toFixed(2))
      : valorMensalGlobal;

  const valorMensalBanco = typeof empresa?.valor_mensalidade === 'number' ? Number(empresa.valor_mensalidade) : null;

  const isDefaultLegadoBanco =
    valorMensalBanco !== null &&
    Math.abs(valorMensalBanco - 149.9) < 0.05 &&
    Math.abs(valorMensalGlobal - 149.9) > 0.05;

  const correspondeACicloGlobal =
    valorMensalBanco !== null &&
    ORDEM_CICLOS_ASSINATURA.some(
      (id) => Math.abs(valorMensalBanco - configSaaS.ciclos[id].valorMensalEquivalente) < 0.05
    );

  const cicloPreferencialCliente = (empresa?.ciclo_cobranca as IdCicloCobranca | undefined) || 'mensal';
  const valorReferenciaCicloGlobal =
    configSaaS.ciclos[cicloPreferencialCliente]?.valorMensalEquivalente ?? valorMensalGlobal;

  const isCortesiaOuIsento =
    statusEmpresa === 'degustacao' ||
    ((!isAindaNaoContratou || statusEmpresa === 'ativa') &&
      valorMensalBanco !== null &&
      valorMensalBanco === 0);

  if (isCortesiaOuIsento) {
    return {
      listaCiclos: listaBase,
      possuiValorPersonalizadoCliente: false,
      valorMensalReferencia: 0
    };
  }

  const possuiValorPersonalizadoCliente =
    !isAindaNaoContratou &&
    statusEmpresa === 'ativa' &&
    valorMensalBanco !== null &&
    valorMensalBanco > 0 &&
    !isDefaultLegadoBanco &&
    !correspondeACicloGlobal &&
    Math.abs(valorMensalBanco - valorMensalGlobal) > 0.05;

  if (!possuiValorPersonalizadoCliente || !valorMensalBanco) {
    const valorReferenciaFiel =
      !isAindaNaoContratou &&
      valorMensalBanco !== null &&
      valorMensalBanco > 0 &&
      !isDefaultLegadoBanco
        ? valorMensalBanco
        : !isAindaNaoContratou
          ? valorReferenciaCicloGlobal
          : valorMensalReferenciaGlobal;

    return {
      listaCiclos: listaBase,
      possuiValorPersonalizadoCliente: false,
      valorMensalReferencia: Number(valorReferenciaFiel.toFixed(2))
    };
  }

  const listaPersonalizada = listaBase.map((ciclo) => {
    if (ciclo.id === cicloPreferencialCliente) {
      const totalPersonalizado = Number((valorMensalBanco * ciclo.meses).toFixed(2));
      return {
        ...ciclo,
        valorMensalEquivalente: Number(valorMensalBanco.toFixed(2)),
        valorTotalCiclo: totalPersonalizado
      };
    }

    const fatorDesconto = 1 - (ciclo.descontoPercentual || 0) / 100;
    const mensalProp = Number((valorMensalBanco * fatorDesconto).toFixed(2));
    const totalProp = Number((mensalProp * ciclo.meses).toFixed(2));
    return {
      ...ciclo,
      valorMensalEquivalente: mensalProp,
      valorTotalCiclo: totalProp
    };
  });

  return {
    listaCiclos: listaPersonalizada,
    possuiValorPersonalizadoCliente: true,
    valorMensalReferencia: valorMensalBanco
  };
}

/**
 * Preço final exibido ao cliente: plano base + módulos adicionais contratados.
 * Módulos são cobrados integralmente em cada mês do ciclo (sem desconto de ciclo),
 * espelhando exatamente o cálculo da Edge Function `mercadopago-checkout`.
 */
export function calcularCiclosAssinaturaParaEmpresa(
  configSaaS: ConfiguracaoGlobalSaaS,
  empresa?: EmpresaPrecificacaoInput | null
): ReturnType<typeof calcularCiclosPlanoBase> {
  const base = calcularCiclosPlanoBase(configSaaS, empresa);
  const valorModulos = Math.max(0, Number(empresa?.valor_modulos_mensal ?? 0) || 0);
  if (valorModulos <= 0) return base;

  return {
    ...base,
    valorMensalReferencia: Number((base.valorMensalReferencia + valorModulos).toFixed(2)),
    listaCiclos: base.listaCiclos.map((ciclo) => ({
      ...ciclo,
      valorMensalEquivalente: Number((ciclo.valorMensalEquivalente + valorModulos).toFixed(2)),
      valorTotalCiclo: Number((ciclo.valorTotalCiclo + valorModulos * ciclo.meses).toFixed(2))
    }))
  };
}

export function obterConfiguracaoGlobalLocal(): ConfiguracaoGlobalSaaS {
  if (typeof window === 'undefined') return CONFIGURACAO_SAAS_PADRAO;
  try {
    const salvo = localStorage.getItem(STORAGE_CONFIG_KEY);
    if (!salvo) return CONFIGURACAO_SAAS_PADRAO;
    const parsed = JSON.parse(salvo) as Partial<ConfiguracaoGlobalSaaS> & { mpAccessToken?: unknown };
    const limpo = mesclarConfiguracao(parsed);
    if ('mpAccessToken' in parsed) {
      localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(limpo));
    }
    return limpo;
  } catch {
    return CONFIGURACAO_SAAS_PADRAO;
  }
}

export async function carregarConfiguracaoGlobalSaaS(): Promise<ConfiguracaoGlobalSaaS> {
  const local = obterConfiguracaoGlobalLocal();
  try {
    const { data, error } = await supabase
      .from('configuracoes_saas')
      .select('dados')
      .eq('id', 'global')
      .maybeSingle();

    if (!error && data?.dados && typeof data.dados === 'object') {
      const mesclado = mesclarConfiguracao(data.dados as Partial<ConfiguracaoGlobalSaaS> & { mpAccessToken?: unknown });
      if (mesclado.mpGatewayToken && typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_MP_TOKEN_KEY, mesclado.mpGatewayToken);
      }
      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(mesclado));
      }
      return mesclado;
    }
  } catch {
    // Fallback local
  }
  return local;
}

export async function salvarConfiguracaoGlobalSaaS(
  novaConfig: ConfiguracaoGlobalSaaS
): Promise<{ salvoNaNuvem: boolean }> {
  const tokenSalvoLocal =
    typeof window !== 'undefined' ? localStorage.getItem(STORAGE_MP_TOKEN_KEY) || undefined : undefined;
  const normalizada = mesclarConfiguracao({
    ...novaConfig,
    mpGatewayToken: novaConfig.mpGatewayToken || tokenSalvoLocal
  });

  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(normalizada));
  }

  let salvoNaNuvem: boolean;
  try {
    const { error } = await supabase
      .from('configuracoes_saas')
      .upsert(
        [
          {
            id: 'global',
            dados: normalizada,
            updated_at: new Date().toISOString()
          }
        ],
        { onConflict: 'id' }
      );

    salvoNaNuvem = !error;

    const novoValorMensalBase = Number(normalizada.ciclos.mensal.valorMensalEquivalente || 40);
    if (novoValorMensalBase > 0) {
      await supabase
        .from('empresas')
        .update({ valor_mensalidade: novoValorMensalBase })
        .eq('status_assinatura', 'pendente');
    }

    try {
      await supabase.rpc('super_admin_atualizar_precos_catalogo_modulos', {
        p_precos: normalizada.precosModulos
      });
    } catch {
      // RPC opcional antes da migration
    }
  } catch {
    salvoNaNuvem = false;
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENTO_CONFIG_SAAS_ATUALIZADA, { detail: normalizada }));
  }

  return { salvoNaNuvem };
}

export function ehPublicKeyMercadoPago(chave: string): boolean {
  const limpa = chave.trim();
  return /^(APP_USR|TEST)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(limpa);
}

function mascararTokenMP(token: string): string {
  const limpo = token.trim();
  if (!limpo) return '';
  if (limpo.length <= 14) return '••••••••';
  return `${limpo.slice(0, 10)}••••••${limpo.slice(-4)}`;
}

/**
 * Realiza chamadas à API oficial do Mercado Pago via rota proxy /api-mp (Vite em dev e Vercel em produção),
 * contornando restrições de CORS do navegador e falhas de sessão na Edge Function.
 */
async function requisitarApiMercadoPago(caminho: string, init: RequestInit): Promise<Response> {
  const caminhoNormalizado = caminho.startsWith('/') ? caminho : `/${caminho}`;

  try {
    const resProxy = await fetch(`/api-mp${caminhoNormalizado}`, init);
    const contentType = resProxy.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      return resProxy;
    }
  } catch {
    // Fallback direto
  }

  return fetch(`https://api.mercadopago.com${caminhoNormalizado}`, init);
}

/**
 * Obtém o Access Token do Mercado Pago configurado para o SaaS (via RPC privada do banco,
 * configuração global sincronizada ou variáveis de ambiente).
 */
async function resolverTokenMercadoPagoAtivo(): Promise<{
  token: string;
  source: 'env' | 'vault' | 'legacy' | 'none';
}> {
  // 1. Tenta RPC SECURITY DEFINER no PostgreSQL (lê configuracoes_saas_privadas)
  try {
    const { data: tokenRpc, error: errRpc } = await supabase.rpc('obter_token_mercadopago_ativo');
    if (!errRpc && typeof tokenRpc === 'string' && tokenRpc.trim() && !ehPublicKeyMercadoPago(tokenRpc)) {
      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_MP_TOKEN_KEY, tokenRpc.trim());
      }
      return { token: tokenRpc.trim(), source: 'vault' };
    }
  } catch {
    // RPC opcional
  }

  // 2. Tenta configuração global sincronizada na nuvem
  const config = await carregarConfiguracaoGlobalSaaS();
  if (config.mpGatewayToken && config.mpGatewayToken.trim() && !ehPublicKeyMercadoPago(config.mpGatewayToken)) {
    return { token: config.mpGatewayToken.trim(), source: 'vault' };
  }

  // 3. Tenta cache local do navegador
  if (typeof window !== 'undefined') {
    const localToken = (localStorage.getItem(STORAGE_MP_TOKEN_KEY) || '').trim();
    if (localToken && !ehPublicKeyMercadoPago(localToken)) {
      return { token: localToken, source: 'vault' };
    }
  }

  // 4. Tenta variáveis de ambiente
  const envAccess = ((import.meta.env.VITE_MP_ACCESS_TOKEN as string | undefined) || '').trim();
  if (envAccess && !ehPublicKeyMercadoPago(envAccess)) {
    return { token: envAccess, source: 'env' };
  }

  const envPub = ((import.meta.env.VITE_MP_PUBLIC_KEY as string | undefined) || '').trim();
  if (envPub && !ehPublicKeyMercadoPago(envPub)) {
    return { token: envPub, source: 'env' };
  }

  return { token: '', source: 'none' };
}

/**
 * Obtém um JWT de sessão válido e atualizado do usuário autenticado.
 */
async function obterHeadersSessaoAtiva(): Promise<Record<string, string> | undefined> {
  try {
    const { data: sessaoAtual } = await supabase.auth.getSession();
    let token = sessaoAtual?.session?.access_token;

    if (!token) {
      const { data: refreshed } = await supabase.auth.refreshSession();
      token = refreshed?.session?.access_token;
    }

    if (token) {
      supabase.functions.setAuth(token);
      return { Authorization: `Bearer ${token}` };
    }
  } catch {
    // Ignora
  }
  return undefined;
}

async function extrairDetalhesErroEdgeFunction(
  error: unknown,
  data: unknown,
  mensagemFallback: string
): Promise<{ message: string; code?: string; status?: number }> {
  if (data && typeof data === 'object' && 'error' in data && typeof (data as { error?: unknown }).error === 'string') {
    const d = data as { error: string; code?: string };
    return { message: d.error, code: d.code };
  }

  if (error && typeof error === 'object' && 'context' in error) {
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.clone === 'function') {
      const status = ctx.status;
      try {
        const json = (await ctx.clone().json()) as { error?: string; message?: string; code?: string };
        const msg = json?.error || json?.message;
        if (msg) {
          return { message: msg, code: json.code, status };
        }
      } catch {
        try {
          const txt = (await ctx.clone().text()).trim();
          if (txt && !txt.startsWith('<')) {
            return { message: txt, status };
          }
        } catch {
          // Ignora
        }
      }
    }
  }

  const msgBruta = error instanceof Error ? error.message : '';
  if (msgBruta && !msgBruta.includes('non-2xx status code')) {
    return { message: msgBruta };
  }

  return { message: mensagemFallback };
}

function traduzirMensagemErroMercadoPago(detalhe: { message: string; code?: string; status?: number }): string {
  const msgLower = detalhe.message.toLowerCase();

  if (detalhe.code === 'MP_NOT_CONFIGURED' || msgLower.includes('não configurado')) {
    return 'O Access Token do Mercado Pago ainda não foi salvo. Acesse o painel Super Admin (/master → Mercado Pago), cole seu Access Token e clique em "Salvar e Testar Token".';
  }

  if (
    msgLower.includes('collector') ||
    msgLower.includes('same user') ||
    msgLower.includes('equal to the collector') ||
    msgLower.includes('invalid users involved')
  ) {
    return 'O Mercado Pago não permite gerar cobrança quando o pagador é o mesmo titular da conta recebedora do Mercado Pago.';
  }

  if (msgLower.includes('unauthorized') || msgLower.includes('invalid access token') || msgLower.includes('expirado')) {
    return 'O Access Token do Mercado Pago configurado está expirado ou inválido. Atualize a credencial em /master → Mercado Pago.';
  }

  return detalhe.message;
}

/**
 * Gera cobrança PIX diretamente via proxy /api-mp/v1/payments quando a Edge Function remota
 * apresentar erro 401 de versão legada do SDK.
 */
async function gerarPixViaProxyDireto(params: {
  cicloId: IdCicloCobranca;
  faturaId?: string;
  tokenMP: string;
}): Promise<DadosPixMercadoPago> {
  const configAtual = await carregarConfiguracaoGlobalSaaS();
  const { data: sessao } = await supabase.auth.getSession();
  const user = sessao?.session?.user;

  let empresaRow: {
    id: string;
    nome_fantasia: string;
    status_assinatura?: string | null;
    data_vencimento?: string | null;
    valor_mensalidade?: number | null;
    valor_modulos_mensal?: number | null;
    ciclo_cobranca?: string | null;
    documento?: string | null;
    email_contato?: string | null;
  } | null = null;

  let nomePerfil = 'Cliente Estabelecimento';
  let emailPerfil = user?.email || 'assinatura@tsystembeach.com.br';

  if (user?.id) {
    const { data: perfil } = await supabase
      .from('usuarios')
      .select('nome, email, empresa_id')
      .eq('id', user.id)
      .maybeSingle();

    if (perfil) {
      nomePerfil = perfil.nome || nomePerfil;
      emailPerfil = perfil.email || emailPerfil;
      if (perfil.empresa_id) {
        const { data: emp } = await supabase
          .from('empresas')
          .select('id, nome_fantasia, status_assinatura, data_vencimento, valor_mensalidade, valor_modulos_mensal, ciclo_cobranca, documento, email_contato')
          .eq('id', perfil.empresa_id)
          .maybeSingle();
        if (emp) {
          empresaRow = emp;
        }
      }
    }
  }

  const { listaCiclos } = calcularCiclosAssinaturaParaEmpresa(configAtual, empresaRow);
  const cicloCalculado =
    listaCiclos.find((c) => c.id === params.cicloId) ||
    configAtual.ciclos[params.cicloId] ||
    configAtual.ciclos.mensal;

  let valorCobranca = Number(cicloCalculado.valorTotalCiclo.toFixed(2));
  const empresaId = empresaRow?.id || 'estabelecimento';
  const nomeFantasia = empresaRow?.nome_fantasia || 'Estabelecimento';

  if (params.faturaId && empresaRow?.id) {
    const { data: faturaRow } = await supabase
      .from('faturas_assinatura')
      .select('valor, status')
      .eq('id', params.faturaId)
      .eq('empresa_id', empresaRow.id)
      .maybeSingle();

    if (faturaRow && faturaRow.status !== 'paga' && Number(faturaRow.valor) > 0) {
      valorCobranca = Number(Number(faturaRow.valor).toFixed(2));
    }
  }

  const nomePartes = (nomePerfil || nomeFantasia).trim().split(/\s+/);
  const primeiroNome = nomePartes[0] || 'Cliente';
  const sobrenome = nomePartes.slice(1).join(' ') || 'Estabelecimento';
  const emailPagador = (empresaRow?.email_contato || emailPerfil || 'assinatura@tsystembeach.com.br')
    .trim()
    .toLowerCase();

  const docDigitos = (empresaRow?.documento || '').replace(/\D/g, '');
  const identificacao =
    docDigitos.length === 11
      ? { type: 'CPF', number: docDigitos }
      : docDigitos.length === 14
        ? { type: 'CNPJ', number: docDigitos }
        : undefined;

  const supabaseUrl = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) || '').trim().replace(/\/$/, '');
  const webhookUrl = supabaseUrl.startsWith('https://')
    ? `${supabaseUrl}/functions/v1/mercadopago-webhook`
    : undefined;

  const descricao = `${configAtual.nomeSistema || 'T-System Beach'} • ${configAtual.planoNome || 'Assinatura Premium'} (${cicloCalculado.nome}) - ${nomeFantasia}`;
  const externalReference = `${empresaId}|${cicloCalculado.id}|${params.faturaId || 'ciclo'}`;

  const enviarRequisicaoPix = async (usarPagadorNeutro: boolean) => {
    const idempotencyKey =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `pix_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;

    const payload = {
      transaction_amount: valorCobranca,
      description: descricao,
      payment_method_id: 'pix',
      external_reference: externalReference,
      ...(webhookUrl ? { notification_url: webhookUrl } : {}),
      payer: usarPagadorNeutro
        ? {
            email: `faturamento.${empresaId.substring(0, 8).toLowerCase()}@tsystembeach.com.br`,
            first_name: primeiroNome,
            last_name: sobrenome
          }
        : {
            email: emailPagador,
            first_name: primeiroNome,
            last_name: sobrenome,
            ...(identificacao ? { identification: identificacao } : {})
          }
    };

    return requisitarApiMercadoPago('/v1/payments', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${params.tokenMP}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': idempotencyKey
      },
      body: JSON.stringify(payload)
    });
  };

  let res = await enviarRequisicaoPix(false);
  let payData = (await res.json()) as RespostaCriacaoPixMP;

  // Caso o CPF de teste ou o e-mail do próprio dono da conta Mercado Pago dê conflito (400),
  // refaz automaticamente com pagador neutro
  if (!res.ok && res.status === 400) {
    const resRetry = await enviarRequisicaoPix(true);
    if (resRetry.ok) {
      res = resRetry;
      payData = (await resRetry.json()) as RespostaCriacaoPixMP;
    }
  }

  if (!res.ok) {
    const detalhe = payData.cause?.[0]?.description || payData.message || 'Falha ao gerar cobrança PIX no Mercado Pago.';
    throw new Error(traduzirMensagemErroMercadoPago({ message: detalhe, status: res.status }));
  }

  const txData = payData.point_of_interaction?.transaction_data;
  if (!txData?.qr_code) {
    throw new Error('O Mercado Pago não retornou o código PIX Copia e Cola.');
  }

  return {
    paymentId: String(payData.id || ''),
    status: String(payData.status || 'pending'),
    qrCodeCopiaECola: txData.qr_code,
    qrCodeBase64: txData.qr_code_base64 || '',
    ticketUrl: txData.ticket_url || '',
    valor: valorCobranca,
    cicloId: cicloCalculado.id,
    criadoEm: new Date().toISOString()
  };
}

/**
 * Gera uma cobrança PIX instantânea para o ciclo escolhido.
 */
export async function gerarPagamentoPixMercadoPago(params: {
  cicloId: IdCicloCobranca;
  faturaId?: string;
}): Promise<DadosPixMercadoPago> {
  const headersAuth = await obterHeadersSessaoAtiva();

  const { data, error } = await supabase.functions.invoke<DadosPixMercadoPago & { error?: string; code?: string }>(
    'mercadopago-checkout',
    {
      headers: headersAuth,
      body: {
        action: 'createPix',
        cicloId: params.cicloId,
        faturaId: params.faturaId
      }
    }
  );

  if (!error && data?.qrCodeCopiaECola) {
    return data;
  }

  const detalhe = await extrairDetalhesErroEdgeFunction(
    error,
    data,
    'Não foi possível gerar o QR Code PIX no servidor.'
  );

  // Fallback resiliente via proxy /api-mp quando a Edge Function remota retornar 401 (versão legada do SDK) ou 503
  const { token: tokenAtivo } = await resolverTokenMercadoPagoAtivo();
  if (tokenAtivo) {
    return gerarPixViaProxyDireto({
      cicloId: params.cicloId,
      faturaId: params.faturaId,
      tokenMP: tokenAtivo
    });
  }

  if (detalhe.status === 401 || detalhe.message.toLowerCase().includes('sessão inválida')) {
    throw new Error(
      'Para gerar o QR Code PIX, acesse o painel Super Admin (/master → Mercado Pago), cole seu Access Token de Produção do Mercado Pago e clique em "Salvar e Testar Token".'
    );
  }

  throw new Error(traduzirMensagemErroMercadoPago(detalhe));
}

/**
 * Cria uma preferência de Checkout Pro no Mercado Pago.
 */
export async function criarCheckoutMercadoPago(params: {
  cicloId: IdCicloCobranca;
  redirectPath: '/assinatura-pendente' | '/admin/assinatura';
}): Promise<{ init_point: string }> {
  const originUrl = obterUrlBaseSistema();
  const headersAuth = await obterHeadersSessaoAtiva();

  const { data, error } = await supabase.functions.invoke<{ init_point?: string; error?: string; code?: string }>(
    'mercadopago-checkout',
    {
      headers: headersAuth,
      body: {
        action: 'createPreference',
        cicloId: params.cicloId,
        origin: originUrl,
        redirectPath: params.redirectPath
      }
    }
  );

  if (!error && data?.init_point) {
    return { init_point: data.init_point };
  }

  // Fallback via proxy oficial /api-mp/checkout/preferences
  const { token: tokenAtivo } = await resolverTokenMercadoPagoAtivo();
  if (tokenAtivo) {
    const configAtual = await carregarConfiguracaoGlobalSaaS();
    const { data: sessao } = await supabase.auth.getSession();
    const user = sessao?.session?.user;

    let empresaId = 'estabelecimento';
    let nomeFantasia = 'Estabelecimento';
    let empInput: EmpresaPrecificacaoInput | null = null;

    if (user?.id) {
      const { data: perfil } = await supabase
        .from('usuarios')
        .select('empresa_id')
        .eq('id', user.id)
        .maybeSingle();

      if (perfil?.empresa_id) {
        const { data: emp } = await supabase
          .from('empresas')
          .select('id, nome_fantasia, status_assinatura, data_vencimento, valor_mensalidade, valor_modulos_mensal, ciclo_cobranca')
          .eq('id', perfil.empresa_id)
          .maybeSingle();
        if (emp) {
          empresaId = emp.id;
          nomeFantasia = emp.nome_fantasia;
          empInput = emp;
        }
      }
    }

    const { listaCiclos } = calcularCiclosAssinaturaParaEmpresa(configAtual, empInput);
    const ciclo = listaCiclos.find((c) => c.id === params.cicloId) || configAtual.ciclos[params.cicloId];

    const preferencePayload = {
      items: [
        {
          id: `assinatura_premium_${ciclo.id}`,
          title: `${configAtual.nomeSistema} • ${configAtual.planoNome} (${ciclo.nome})`,
          description: `Licença SaaS ${configAtual.nomeSistema} para ${nomeFantasia} (${ciclo.diasVigencia} dias)`,
          category_id: 'services',
          quantity: 1,
          currency_id: 'BRL',
          unit_price: Number(ciclo.valorTotalCiclo.toFixed(2))
        }
      ],
      external_reference: `${empresaId}|${ciclo.id}`,
      back_urls: {
        success: `${originUrl}${params.redirectPath}?retorno_mp=aprovado&ciclo=${ciclo.id}`,
        pending: `${originUrl}${params.redirectPath}?retorno_mp=pendente&ciclo=${ciclo.id}`,
        failure: `${originUrl}${params.redirectPath}?retorno_mp=falha&ciclo=${ciclo.id}`
      },
      auto_return: 'approved',
      statement_descriptor: 'TSYSTEMBEACH'
    };

    const mpPrefRes = await requisitarApiMercadoPago('/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenAtivo}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(preferencePayload)
    });

    const prefData = (await mpPrefRes.json()) as RespostaPreferenceMP;
    if (mpPrefRes.ok && prefData.init_point) {
      return { init_point: prefData.init_point };
    }
  }

  const detalhe = await extrairDetalhesErroEdgeFunction(
    error,
    data,
    'Não foi possível iniciar o Checkout Pro do Mercado Pago.'
  );
  throw new Error(traduzirMensagemErroMercadoPago(detalhe));
}

/**
 * Consulta o status em tempo real de um pagamento PIX ou Checkout.
 */
export async function consultarStatusPagamentoMercadoPago(
  paymentId: string
): Promise<{ approved: boolean; status: string; externalReference?: string }> {
  if (!paymentId) {
    return { approved: false, status: 'unknown' };
  }

  const headersAuth = await obterHeadersSessaoAtiva();

  const { data, error } = await supabase.functions.invoke<{
    approved?: boolean;
    status?: string;
    externalReference?: string;
  }>('mercadopago-checkout', {
    headers: headersAuth,
    body: {
      action: 'verifyPayment',
      paymentId
    }
  });

  if (!error && data && data.status && data.status !== 'error') {
    return {
      approved: Boolean(data.approved),
      status: String(data.status || 'pending'),
      externalReference: data.externalReference
    };
  }

  // Fallback via proxy /api-mp/v1/payments/:id
  const { token: tokenAtivo } = await resolverTokenMercadoPagoAtivo();
  if (tokenAtivo) {
    try {
      const res = await requisitarApiMercadoPago(`/v1/payments/${encodeURIComponent(paymentId)}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${tokenAtivo}`,
          'Content-Type': 'application/json'
        }
      });

      if (res.ok) {
        const payData = (await res.json()) as {
          id?: number | string;
          status?: string;
          external_reference?: string;
          transaction_amount?: number;
        };
        const status = String(payData.status || 'pending');
        const approved = status === 'approved';

        if (approved && payData.external_reference) {
          const [empId, cicloIdRaw] = payData.external_reference.split('|');
          const configAtual = await carregarConfiguracaoGlobalSaaS();
          const cicloId = (cicloIdRaw as IdCicloCobranca) || 'mensal';
          const ciclo = configAtual.ciclos[cicloId] || configAtual.ciclos.mensal;

          await supabase.rpc('confirmar_pagamento_assinatura_mp', {
            p_empresa_id: empId,
            p_ciclo_id: ciclo.id,
            p_dias_vigencia: ciclo.diasVigencia,
            p_valor_mensal: ciclo.valorMensalEquivalente,
            p_payment_id: String(payData.id || paymentId)
          });

          await registrarFaturaPaga({
            empresaId: empId,
            valor: Number(payData.transaction_amount || ciclo.valorTotalCiclo),
            mesesCiclo: ciclo.meses,
            planoNome: configAtual.planoNome,
            cicloNome: ciclo.nome,
            paymentIdMp: String(payData.id || paymentId),
            formaPagamento: 'PIX Mercado Pago'
          });
        }

        return {
          approved,
          status,
          externalReference: payData.external_reference
        };
      }
    } catch {
      // Ignora erro de rede temporário no polling
    }
  }

  return { approved: false, status: 'pending' };
}

export interface ResumoPrecoModulo {
  valorTabela: number;
  valorFinal: number;
  descontoPercentual: number;
  campanhaNome: string;
}

export function obterResumoPrecoModulo(
  config: ConfiguracaoGlobalSaaS | null | undefined,
  moduloId: string,
  valorBanco?: number | string | null
): ResumoPrecoModulo {
  const mapa = config?.precosModulos as Record<string, unknown> | undefined;
  const valorConfig = Number(mapa?.[moduloId]);
  const valorRemoto = Number(valorBanco);

  let valorTabela = moduloId === 'qrcodes' ? 24.9 : 29.9;
  if (Number.isFinite(valorConfig) && valorConfig > 0) {
    valorTabela = Number(valorConfig.toFixed(2));
  } else if (Number.isFinite(valorRemoto) && valorRemoto > 0) {
    valorTabela = Number(valorRemoto.toFixed(2));
  }

  const descontoPercentual = obterDescontoCampanhaModulos(config);
  const valorFinal =
    descontoPercentual > 0
      ? Number((valorTabela * (1 - descontoPercentual / 100)).toFixed(2))
      : valorTabela;

  return {
    valorTabela,
    valorFinal,
    descontoPercentual,
    campanhaNome: descontoPercentual > 0 ? config?.campanha?.nome || 'Promoção' : ''
  };
}

export function obterPrecoMensalModulo(
  config: ConfiguracaoGlobalSaaS | null | undefined,
  moduloId: string,
  valorBanco?: number | string | null
): number {
  return obterResumoPrecoModulo(config, moduloId, valorBanco).valorFinal;
}

async function obterContextoPagadorEmpresaAtual() {
  const { data: sessao } = await supabase.auth.getSession();
  const user = sessao?.session?.user;

  let empresaRow: {
    id: string;
    nome_fantasia: string;
    documento?: string | null;
    email_contato?: string | null;
  } | null = null;

  let nomePerfil = 'Cliente Estabelecimento';
  let emailPerfil = user?.email || 'assinatura@tsystembeach.com.br';

  if (user?.id) {
    const { data: perfil } = await supabase
      .from('usuarios')
      .select('nome, email, empresa_id')
      .eq('id', user.id)
      .maybeSingle();

    if (perfil) {
      nomePerfil = perfil.nome || nomePerfil;
      emailPerfil = perfil.email || emailPerfil;
      if (perfil.empresa_id) {
        const { data: emp } = await supabase
          .from('empresas')
          .select('id, nome_fantasia, documento, email_contato')
          .eq('id', perfil.empresa_id)
          .maybeSingle();
        if (emp) {
          empresaRow = emp;
        }
      }
    }
  }

  return { empresaRow, nomePerfil, emailPerfil };
}

/**
 * Gera pagamento PIX instantâneo para contratação ou renovação autônoma de um módulo adicional.
 */
export async function gerarPagamentoPixModuloMercadoPago(params: {
  moduloId: 'financeiro' | 'qrcodes';
  tituloModulo: string;
  cicloId: IdCicloCobranca;
  valorMensalModulo: number;
}): Promise<DadosPixMercadoPago> {
  const headersAuth = await obterHeadersSessaoAtiva();

  const { data, error } = await supabase.functions.invoke<
    DadosPixMercadoPago & { error?: string; code?: string }
  >('mercadopago-checkout', {
    headers: headersAuth,
    body: {
      action: 'createModulePix',
      moduloId: params.moduloId,
      cicloId: params.cicloId
    }
  });

  if (!error && data?.qrCodeCopiaECola) {
    return data;
  }

  const detalhe = await extrairDetalhesErroEdgeFunction(
    error,
    data,
    'Não foi possível gerar o QR Code PIX do módulo no servidor.'
  );

  const { token: tokenAtivo } = await resolverTokenMercadoPagoAtivo();
  if (tokenAtivo) {
    const configAtual = await carregarConfiguracaoGlobalSaaS();
    const { empresaRow, nomePerfil, emailPerfil } = await obterContextoPagadorEmpresaAtual();
    const ciclo = configAtual.ciclos[params.cicloId] || configAtual.ciclos.mensal;
    const valorMensalEfetivo =
      params.valorMensalModulo > 0
        ? params.valorMensalModulo
        : obterPrecoMensalModulo(configAtual, params.moduloId);
    const valorCobranca = Number((valorMensalEfetivo * ciclo.meses).toFixed(2));
    const empresaId = empresaRow?.id || 'estabelecimento';
    const nomeFantasia = empresaRow?.nome_fantasia || 'Estabelecimento';

    const nomePartes = (nomePerfil || nomeFantasia).trim().split(/\s+/);
    const primeiroNome = nomePartes[0] || 'Cliente';
    const sobrenome = nomePartes.slice(1).join(' ') || 'Estabelecimento';
    const emailPagador = (empresaRow?.email_contato || emailPerfil || 'assinatura@tsystembeach.com.br')
      .trim()
      .toLowerCase();

    const docDigitos = (empresaRow?.documento || '').replace(/\D/g, '');
    const identificacao =
      docDigitos.length === 11
        ? { type: 'CPF', number: docDigitos }
        : docDigitos.length === 14
          ? { type: 'CNPJ', number: docDigitos }
          : undefined;

    const supabaseUrl = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) || '').trim().replace(/\/$/, '');
    const webhookUrl = supabaseUrl.startsWith('https://')
      ? `${supabaseUrl}/functions/v1/mercadopago-webhook`
      : undefined;

    const descricao = `${configAtual.nomeSistema || 'T-System Beach'} • Módulo ${params.tituloModulo} (${ciclo.nome}) - ${nomeFantasia}`;
    const externalReference = `MODULO|${empresaId}|${params.moduloId}|${ciclo.id}`;

    const enviarPixModulo = async (usarPagadorNeutro: boolean) => {
      const idempotencyKey =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `mod_pix_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;

      return requisitarApiMercadoPago('/v1/payments', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${tokenAtivo}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': idempotencyKey
        },
        body: JSON.stringify({
          transaction_amount: valorCobranca,
          description: descricao,
          payment_method_id: 'pix',
          external_reference: externalReference,
          ...(webhookUrl ? { notification_url: webhookUrl } : {}),
          payer: usarPagadorNeutro
            ? {
                email: `faturamento.${empresaId.substring(0, 8).toLowerCase()}@tsystembeach.com.br`,
                first_name: primeiroNome,
                last_name: sobrenome
              }
            : {
                email: emailPagador,
                first_name: primeiroNome,
                last_name: sobrenome,
                ...(identificacao ? { identification: identificacao } : {})
              }
        })
      });
    };

    let res = await enviarPixModulo(false);
    let payData = (await res.json()) as RespostaCriacaoPixMP;
    if (!res.ok && res.status === 400) {
      const resRetry = await enviarPixModulo(true);
      if (resRetry.ok) {
        res = resRetry;
        payData = (await resRetry.json()) as RespostaCriacaoPixMP;
      }
    }

    if (!res.ok) {
      const msgErroMp =
        payData.cause?.[0]?.description ||
        payData.message ||
        'Falha ao gerar cobrança PIX do módulo no Mercado Pago.';
      throw new Error(traduzirMensagemErroMercadoPago({ message: msgErroMp, status: res.status }));
    }

    const txData = payData.point_of_interaction?.transaction_data;
    if (!txData?.qr_code) {
      throw new Error('O Mercado Pago não retornou o código PIX Copia e Cola.');
    }

    return {
      paymentId: String(payData.id || ''),
      status: String(payData.status || 'pending'),
      qrCodeCopiaECola: txData.qr_code,
      qrCodeBase64: txData.qr_code_base64 || '',
      ticketUrl: txData.ticket_url || '',
      valor: valorCobranca,
      cicloId: ciclo.id,
      criadoEm: new Date().toISOString()
    };
  }

  if (detalhe.status === 401 || detalhe.message.toLowerCase().includes('sessão inválida')) {
    throw new Error(
      'Para gerar o QR Code PIX, o administrador do SaaS precisa configurar o Access Token do Mercado Pago em /master → Mercado Pago.'
    );
  }

  throw new Error(traduzirMensagemErroMercadoPago(detalhe));
}

/**
 * Cria preferência de Checkout Pro no Mercado Pago para contratação autônoma de módulo adicional.
 */
export async function criarCheckoutModuloMercadoPago(params: {
  moduloId: 'financeiro' | 'qrcodes';
  tituloModulo: string;
  cicloId: IdCicloCobranca;
  valorMensalModulo: number;
}): Promise<{ init_point: string }> {
  const originUrl = obterUrlBaseSistema();
  const headersAuth = await obterHeadersSessaoAtiva();

  const { data, error } = await supabase.functions.invoke<{
    init_point?: string;
    error?: string;
    code?: string;
  }>('mercadopago-checkout', {
    headers: headersAuth,
    body: {
      action: 'createModulePreference',
      moduloId: params.moduloId,
      cicloId: params.cicloId,
      origin: originUrl,
      redirectPath: '/admin/modulos'
    }
  });

  if (!error && data?.init_point) {
    return { init_point: data.init_point };
  }

  const { token: tokenAtivo } = await resolverTokenMercadoPagoAtivo();
  if (tokenAtivo) {
    const configAtual = await carregarConfiguracaoGlobalSaaS();
    const { empresaRow } = await obterContextoPagadorEmpresaAtual();
    const ciclo = configAtual.ciclos[params.cicloId] || configAtual.ciclos.mensal;
    const valorMensalEfetivo =
      params.valorMensalModulo > 0
        ? params.valorMensalModulo
        : obterPrecoMensalModulo(configAtual, params.moduloId);
    const unitPrice = Number((valorMensalEfetivo * ciclo.meses).toFixed(2));
    const empresaId = empresaRow?.id || 'estabelecimento';
    const nomeFantasia = empresaRow?.nome_fantasia || 'Estabelecimento';

    const mpPrefRes = await requisitarApiMercadoPago('/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenAtivo}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        items: [
          {
            id: `modulo_${params.moduloId}_${ciclo.id}`,
            title: `${configAtual.nomeSistema} • Módulo ${params.tituloModulo} (${ciclo.nome})`,
            description: `Módulo adicional para ${nomeFantasia} (${ciclo.diasVigencia} dias)`,
            category_id: 'services',
            quantity: 1,
            currency_id: 'BRL',
            unit_price: unitPrice
          }
        ],
        external_reference: `MODULO|${empresaId}|${params.moduloId}|${ciclo.id}`,
        back_urls: {
          success: `${originUrl}/admin/modulos?retorno_mp=aprovado&modulo=${params.moduloId}&ciclo=${ciclo.id}`,
          pending: `${originUrl}/admin/modulos?retorno_mp=pendente&modulo=${params.moduloId}&ciclo=${ciclo.id}`,
          failure: `${originUrl}/admin/modulos?retorno_mp=falha&modulo=${params.moduloId}&ciclo=${ciclo.id}`
        },
        auto_return: 'approved',
        statement_descriptor: 'TSYSTEMBEACH'
      })
    });

    const prefData = (await mpPrefRes.json()) as RespostaPreferenceMP;
    if (mpPrefRes.ok && prefData.init_point) {
      return { init_point: prefData.init_point };
    }
  }

  const detalhe = await extrairDetalhesErroEdgeFunction(
    error,
    data,
    'Não foi possível iniciar o Checkout Pro do Mercado Pago.'
  );
  throw new Error(traduzirMensagemErroMercadoPago(detalhe));
}

/**
 * Consulta pagamento de módulo e garante sua ativação imediata e idempotente via RPC no banco.
 */
export async function consultarStatusPagamentoModuloMercadoPago(params: {
  paymentId: string;
  moduloIdFallback?: 'financeiro' | 'qrcodes';
  cicloIdFallback?: IdCicloCobranca;
  valorMensalFallback?: number;
}): Promise<{ approved: boolean; status: string; moduloId?: string }> {
  if (!params.paymentId) {
    return { approved: false, status: 'unknown' };
  }

  const headersAuth = await obterHeadersSessaoAtiva();
  const { data, error } = await supabase.functions.invoke<{
    approved?: boolean;
    status?: string;
    moduloId?: string;
    externalReference?: string;
  }>('mercadopago-checkout', {
    headers: headersAuth,
    body: {
      action: 'verifyPayment',
      paymentId: params.paymentId
    }
  });

  if (!error && data && data.status && data.status !== 'error') {
    const modFromRef =
      data.externalReference?.startsWith('MODULO|')
        ? data.externalReference.split('|')[2]
        : undefined;
    return {
      approved: Boolean(data.approved),
      status: String(data.status || 'pending'),
      moduloId: data.moduloId || modFromRef || params.moduloIdFallback
    };
  }

  const { token: tokenAtivo } = await resolverTokenMercadoPagoAtivo();
  if (tokenAtivo) {
    try {
      const res = await requisitarApiMercadoPago(
        `/v1/payments/${encodeURIComponent(params.paymentId)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${tokenAtivo}`,
            'Content-Type': 'application/json'
          }
        }
      );

      if (res.ok) {
        const payData = (await res.json()) as {
          id?: number | string;
          status?: string;
          external_reference?: string;
          transaction_amount?: number;
        };
        const status = String(payData.status || 'pending');
        const approved = status === 'approved';
        const refParts = (payData.external_reference || '').split('|');
        const ehRefModulo = refParts[0] === 'MODULO';
        const empIdRef = ehRefModulo ? refParts[1] : undefined;
        const modIdFinal =
          (ehRefModulo ? refParts[2] : undefined) || params.moduloIdFallback || 'financeiro';
        const cicloIdFinal = ((ehRefModulo ? refParts[3] : undefined) ||
          params.cicloIdFallback ||
          'mensal') as IdCicloCobranca;

        if (approved) {
          const configAtual = await carregarConfiguracaoGlobalSaaS();
          const ciclo = configAtual.ciclos[cicloIdFinal] || configAtual.ciclos.mensal;
          let empIdFinal = empIdRef;

          if (!empIdFinal || empIdFinal === 'estabelecimento') {
            const { empresaRow } = await obterContextoPagadorEmpresaAtual();
            empIdFinal = empresaRow?.id;
          }

          if (empIdFinal) {
            const valorPagoReal = Number(payData.transaction_amount || 0);
            const valorMensalCalculado =
              params.valorMensalFallback && params.valorMensalFallback > 0
                ? params.valorMensalFallback
                : valorPagoReal > 0
                  ? Number((valorPagoReal / ciclo.meses).toFixed(2))
                  : obterPrecoMensalModulo(configAtual, modIdFinal);

            await supabase.rpc('confirmar_pagamento_modulo_mp', {
              p_empresa_id: empIdFinal,
              p_modulo_id: modIdFinal,
              p_ciclo_id: ciclo.id,
              p_dias_vigencia: ciclo.diasVigencia,
              p_valor_mensal: valorMensalCalculado,
              p_valor_pago:
                valorPagoReal > 0
                  ? valorPagoReal
                  : Number((valorMensalCalculado * ciclo.meses).toFixed(2)),
              p_payment_id: String(payData.id || params.paymentId)
            });
          }
        }

        return {
          approved,
          status,
          moduloId: modIdFinal
        };
      }
    } catch {
      // Ignora erro temporário de polling
    }
  }

  return { approved: false, status: 'pending' };
}

export async function obterStatusIntegracaoMercadoPago(): Promise<StatusIntegracaoMercadoPago> {
  const headersAuth = await obterHeadersSessaoAtiva();

  const { data, error } = await supabase.functions.invoke<StatusIntegracaoMercadoPago>(
    'mercadopago-checkout',
    {
      headers: headersAuth,
      body: { action: 'getIntegrationStatus' }
    }
  );

  if (!error && data && data.configured) {
    return data;
  }

  const { token, source } = await resolverTokenMercadoPagoAtivo();
  if (token) {
    return {
      configured: true,
      source,
      maskedPreview: mascararTokenMP(token)
    };
  }

  return { configured: false, source: 'none', maskedPreview: '' };
}

export async function salvarETestarTokenMercadoPago(token: string): Promise<{
  ok: boolean;
  accountLabel?: string;
  maskedPreview?: string;
  error?: string;
}> {
  const novoToken = token.trim();
  if (!novoToken) {
    return { ok: false, error: 'Informe o Access Token do Mercado Pago.' };
  }
  if (ehPublicKeyMercadoPago(novoToken)) {
    return {
      ok: false,
      error: 'Você colou a Public Key. Utilize o 2º campo chamado "Access Token" do Mercado Pago.'
    };
  }

  const headersAuth = await obterHeadersSessaoAtiva();
  const { data, error } = await supabase.functions.invoke<{
    ok?: boolean;
    accountLabel?: string;
    maskedPreview?: string;
    error?: string;
  }>('mercadopago-checkout', {
    headers: headersAuth,
    body: {
      action: 'saveAndTestToken',
      token: novoToken
    }
  });

  if (!error && data?.ok) {
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_MP_TOKEN_KEY, novoToken);
    }
    const cfgAtual = await carregarConfiguracaoGlobalSaaS();
    await salvarConfiguracaoGlobalSaaS({ ...cfgAtual, mpGatewayToken: novoToken });
    return {
      ok: true,
      accountLabel: data.accountLabel,
      maskedPreview: data.maskedPreview || mascararTokenMP(novoToken)
    };
  }

  // Validação direta via proxy oficial /api-mp/users/me (independente da Edge Function)
  try {
    const mpRes = await requisitarApiMercadoPago('/users/me', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${novoToken}`
      }
    });

    if (!mpRes.ok) {
      return {
        ok: false,
        error: 'Access Token inválido ou expirado segundo a API do Mercado Pago.'
      };
    }

    const dadosConta = (await mpRes.json()) as RespostaUsuarioMP;
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_MP_TOKEN_KEY, novoToken);
    }

    await supabase.rpc('salvar_token_mercadopago_privado', {
      p_token: novoToken
    });

    const cfgAtual = await carregarConfiguracaoGlobalSaaS();
    await salvarConfiguracaoGlobalSaaS({ ...cfgAtual, mpGatewayToken: novoToken });

    return {
      ok: true,
      accountLabel: dadosConta.nickname || dadosConta.email || String(dadosConta.id || 'Validada'),
      maskedPreview: mascararTokenMP(novoToken)
    };
  } catch {
    const detalhe = await extrairDetalhesErroEdgeFunction(
      error,
      data,
      'Falha ao validar token no servidor.'
    );
    return { ok: false, error: detalhe.message };
  }
}

export async function testarConexaoMercadoPagoServidor(): Promise<{
  ok: boolean;
  accountLabel?: string;
  maskedPreview?: string;
  error?: string;
}> {
  const headersAuth = await obterHeadersSessaoAtiva();

  const { data, error } = await supabase.functions.invoke<{
    ok?: boolean;
    accountLabel?: string;
    maskedPreview?: string;
    error?: string;
  }>('mercadopago-checkout', {
    headers: headersAuth,
    body: { action: 'testConnection' }
  });

  if (!error && data?.ok) {
    return {
      ok: true,
      accountLabel: data.accountLabel,
      maskedPreview: data.maskedPreview
    };
  }

  const { token } = await resolverTokenMercadoPagoAtivo();
  if (!token) {
    return {
      ok: false,
      error: 'Nenhum Access Token configurado. Cole seu Access Token acima e clique em "Salvar e Testar Token".'
    };
  }

  try {
    const mpRes = await requisitarApiMercadoPago('/users/me', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    if (!mpRes.ok) {
      return {
        ok: false,
        error: 'O Access Token salvo está inválido ou expirado.'
      };
    }

    const dadosConta = (await mpRes.json()) as RespostaUsuarioMP;
    return {
      ok: true,
      accountLabel: dadosConta.nickname || dadosConta.email || String(dadosConta.id || 'Ativa'),
      maskedPreview: mascararTokenMP(token)
    };
  } catch {
    return {
      ok: false,
      error: 'Falha ao testar conexão com a API do Mercado Pago.'
    };
  }
}
