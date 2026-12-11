// src/utils/centralOperacoesSaaS.ts
import { supabase } from '../lib/supabase';

// ============================================================================
// 1. AUDIT TRAIL GLOBAL (TRILHA DE AUDITORIA SUPER ADMIN)
// ============================================================================

export type CategoriaAuditoriaSaaS =
  | 'licenca'
  | 'empresa'
  | 'usuario'
  | 'planos'
  | 'fatura'
  | 'feature_flag'
  | 'webhook'
  | 'cardapio';

export type DetalheAuditoriaValor = string | number | boolean | null | string[];

export interface RegistroAuditoriaSaaS {
  id: string;
  acao: string;
  categoria: CategoriaAuditoriaSaaS;
  alvoNome?: string;
  alvoEmpresaId?: string;
  responsavelEmail?: string;
  detalhes: Record<string, DetalheAuditoriaValor>;
  criadoEm: string;
  origemLocal?: boolean;
}

export interface NovoRegistroAuditoriaInput {
  acao: string;
  categoria: CategoriaAuditoriaSaaS;
  alvoNome?: string;
  alvoEmpresaId?: string;
  responsavelEmail?: string;
  detalhes?: Record<string, DetalheAuditoriaValor>;
}

interface AuditoriaRowDB {
  id: string;
  acao: string;
  categoria: CategoriaAuditoriaSaaS;
  alvo_nome?: string | null;
  alvo_empresa_id?: string | null;
  responsavel_email?: string | null;
  detalhes?: Record<string, DetalheAuditoriaValor> | null;
  criado_em: string;
}

const STORAGE_AUDITORIA_KEY = 'tsystem_auditoria_master_local';
const STORAGE_FLAGS_KEY = 'tsystem_feature_flags_saas_cache';

function lerAuditoriaLocal(): RegistroAuditoriaSaaS[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_AUDITORIA_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as RegistroAuditoriaSaaS[]) : [];
  } catch {
    return [];
  }
}

function gravarAuditoriaLocal(registro: RegistroAuditoriaSaaS): void {
  if (typeof window === 'undefined') return;
  try {
    const atuais = lerAuditoriaLocal();
    const proximos = [registro, ...atuais].slice(0, 80);
    localStorage.setItem(STORAGE_AUDITORIA_KEY, JSON.stringify(proximos));
  } catch {
    // Ignora limite de storage
  }
}

async function obterEmailSessaoAtual(emailExplicito?: string): Promise<string> {
  if (emailExplicito && emailExplicito.trim()) return emailExplicito.trim().toLowerCase();
  try {
    const { data } = await supabase.auth.getUser();
    return data.user?.email?.trim().toLowerCase() || 'super_admin@tsystembeach.com';
  } catch {
    return 'super_admin@tsystembeach.com';
  }
}

export async function registrarAuditoriaSuperAdmin(
  input: NovoRegistroAuditoriaInput
): Promise<void> {
  const emailResponsavel = await obterEmailSessaoAtual(input.responsavelEmail);
  const registroLocal: RegistroAuditoriaSaaS = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    acao: input.acao,
    categoria: input.categoria,
    alvoNome: input.alvoNome,
    alvoEmpresaId: input.alvoEmpresaId,
    responsavelEmail: emailResponsavel,
    detalhes: input.detalhes || {},
    criadoEm: new Date().toISOString(),
    origemLocal: true
  };

  gravarAuditoriaLocal(registroLocal);

  try {
    await supabase.from('auditoria_super_admin').insert([
      {
        acao: input.acao,
        categoria: input.categoria,
        alvo_nome: input.alvoNome || null,
        alvo_empresa_id: input.alvoEmpresaId || null,
        responsavel_email: emailResponsavel,
        detalhes: input.detalhes || {}
      }
    ]);
  } catch {
    // Mantém apenas no fallback local até a migration rodar
  }
}

export async function listarAuditoriaSuperAdmin(
  limite = 100
): Promise<{ registros: RegistroAuditoriaSaaS[]; tabelaAtiva: boolean }> {
  const locais = lerAuditoriaLocal();
  try {
    const { data, error } = await supabase
      .from('auditoria_super_admin')
      .select('id, acao, categoria, alvo_nome, alvo_empresa_id, responsavel_email, detalhes, criado_em')
      .order('criado_em', { ascending: false })
      .limit(limite);

    if (error) {
      return { registros: locais, tabelaAtiva: false };
    }

    const doBanco: RegistroAuditoriaSaaS[] = ((data || []) as AuditoriaRowDB[]).map((row) => ({
      id: row.id,
      acao: row.acao,
      categoria: row.categoria,
      alvoNome: row.alvo_nome || undefined,
      alvoEmpresaId: row.alvo_empresa_id || undefined,
      responsavelEmail: row.responsavel_email || undefined,
      detalhes: row.detalhes || {},
      criadoEm: row.criado_em,
      origemLocal: false
    }));

    // Se a tabela existe e já possui registros, ela é a fonte principal
    if (doBanco.length > 0) {
      return { registros: doBanco, tabelaAtiva: true };
    }

    return { registros: locais, tabelaAtiva: true };
  } catch {
    return { registros: locais, tabelaAtiva: false };
  }
}

// ============================================================================
// 2. FEATURE FLAGS & CONTROLE DE ROLLOUT (GLOBAL / BETA POR BARRACA)
// ============================================================================

export type EscopoFeatureFlag = 'desativado' | 'beta_selecionados' | 'global';

export interface FeatureFlagSaaS {
  key: string;
  nome: string;
  descricao: string;
  escopo: EscopoFeatureFlag;
  empresaIds: string[];
  atualizadoPor?: string;
  atualizadoEm: string;
}

interface FeatureFlagRowDB {
  key: string;
  nome: string;
  descricao: string;
  escopo: EscopoFeatureFlag;
  empresa_ids?: string[] | null;
  atualizado_por?: string | null;
  atualizado_em: string;
}

const FEATURE_FLAGS_PADRAO: FeatureFlagSaaS[] = [
  {
    key: 'checkout_pix_express',
    nome: 'Checkout PIX Express 1-Clique',
    descricao:
      'Exibe geração instantânea de QR Code PIX nativo sem redirecionar o dono para fora do sistema.',
    escopo: 'global',
    empresaIds: [],
    atualizadoEm: new Date().toISOString()
  },
  {
    key: 'alerta_sonoro_pedidos_qr',
    nome: 'Alerta Sonoro em Pedidos via QR Code',
    descricao:
      'Dispara aviso sonoro reforçado na tela de garçons assim que um cliente da praia envia pedido pelo cardápio digital.',
    escopo: 'beta_selecionados',
    empresaIds: [],
    atualizadoEm: new Date().toISOString()
  },
  {
    key: 'cardapio_destaque_sugestao_chef',
    nome: 'Selo Sugestão da Casa no Cardápio',
    descricao:
      'Destaca itens estratégicos de maior margem com selo especial no topo do cardápio digital das mesas.',
    escopo: 'desativado',
    empresaIds: [],
    atualizadoEm: new Date().toISOString()
  },
  {
    key: 'fechamento_caixa_resumo_whatsapp',
    nome: 'Resumo de Caixa para WhatsApp',
    descricao:
      'Gera resumo diário formatado com vendas por forma de pagamento pronto para enviar ao proprietário.',
    escopo: 'beta_selecionados',
    empresaIds: [],
    atualizadoEm: new Date().toISOString()
  },
  {
    key: 'modo_alta_temporada_cache',
    nome: 'Modo Turbo Alta Temporada (3G/4G)',
    descricao:
      'Prioriza cache local instantâneo de cardápio e mesas em quiosques com sinal de internet instável na praia.',
    escopo: 'global',
    empresaIds: [],
    atualizadoEm: new Date().toISOString()
  }
];

function lerFlagsCacheLocal(): FeatureFlagSaaS[] {
  if (typeof window === 'undefined') return FEATURE_FLAGS_PADRAO;
  try {
    const raw = localStorage.getItem(STORAGE_FLAGS_KEY);
    if (!raw) return FEATURE_FLAGS_PADRAO;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) && parsed.length > 0
      ? (parsed as FeatureFlagSaaS[])
      : FEATURE_FLAGS_PADRAO;
  } catch {
    return FEATURE_FLAGS_PADRAO;
  }
}

function gravarFlagsCacheLocal(flags: FeatureFlagSaaS[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_FLAGS_KEY, JSON.stringify(flags));
  } catch {
    // Ignora limite de storage
  }
}

export function normalizarChaveFeatureFlag(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
}

export function empresaTemFeatureFlagAtiva(
  flag: Pick<FeatureFlagSaaS, 'escopo' | 'empresaIds'>,
  empresaId?: string | null
): boolean {
  if (flag.escopo === 'global') return true;
  if (flag.escopo === 'desativado' || !empresaId) return false;
  return flag.empresaIds.includes(empresaId);
}

export async function consultarFeatureFlagAtivaParaEmpresa(
  key: string,
  empresaId?: string | null
): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('feature_flags_saas')
      .select('escopo, empresa_ids')
      .eq('key', key)
      .maybeSingle();

    if (!error && data) {
      return empresaTemFeatureFlagAtiva(
        {
          escopo: data.escopo as EscopoFeatureFlag,
          empresaIds: Array.isArray(data.empresa_ids) ? (data.empresa_ids as string[]) : []
        },
        empresaId
      );
    }
  } catch {
    // Fallback local
  }

  const local = lerFlagsCacheLocal().find((f) => f.key === key);
  if (!local) return false;
  return empresaTemFeatureFlagAtiva(local, empresaId);
}

export async function listarFeatureFlagsSaaS(): Promise<{
  flags: FeatureFlagSaaS[];
  tabelaAtiva: boolean;
}> {
  const fallback = lerFlagsCacheLocal();
  try {
    const { data, error } = await supabase
      .from('feature_flags_saas')
      .select('key, nome, descricao, escopo, empresa_ids, atualizado_por, atualizado_em')
      .order('nome', { ascending: true });

    if (error) {
      return { flags: fallback, tabelaAtiva: false };
    }

    const rows = ((data || []) as FeatureFlagRowDB[]).map((row) => ({
      key: row.key,
      nome: row.nome,
      descricao: row.descricao,
      escopo: row.escopo,
      empresaIds: Array.isArray(row.empresa_ids) ? row.empresa_ids : [],
      atualizadoPor: row.atualizado_por || undefined,
      atualizadoEm: row.atualizado_em
    }));

    const resultado = rows.length > 0 ? rows : fallback;
    gravarFlagsCacheLocal(resultado);
    return { flags: resultado, tabelaAtiva: true };
  } catch {
    return { flags: fallback, tabelaAtiva: false };
  }
}

export async function salvarFeatureFlagSaaS(
  flag: Omit<FeatureFlagSaaS, 'atualizadoEm'>,
  responsavelEmail?: string
): Promise<{
  ok: boolean;
  flag: FeatureFlagSaaS;
  salvoNoBanco: boolean;
  erro?: string;
}> {
  const email = await obterEmailSessaoAtual(responsavelEmail);
  const agoraIso = new Date().toISOString();
  const keyLimpa = normalizarChaveFeatureFlag(flag.key);

  if (!keyLimpa) {
    return {
      ok: false,
      flag: { ...flag, atualizadoEm: agoraIso },
      salvoNoBanco: false,
      erro: 'Chave técnica inválida para a Feature Flag.'
    };
  }

  const flagFinal: FeatureFlagSaaS = {
    key: keyLimpa,
    nome: flag.nome.trim(),
    descricao: flag.descricao.trim(),
    escopo: flag.escopo,
    empresaIds: flag.escopo === 'beta_selecionados' ? Array.from(new Set(flag.empresaIds)) : [],
    atualizadoPor: email,
    atualizadoEm: agoraIso
  };

  const cacheAtual = lerFlagsCacheLocal();
  const existeNoCache = cacheAtual.some((item) => item.key === keyLimpa);
  const proximoCache = existeNoCache
    ? cacheAtual.map((item) => (item.key === keyLimpa ? flagFinal : item))
    : [...cacheAtual, flagFinal];
  gravarFlagsCacheLocal(proximoCache);

  let salvoNoBanco: boolean;
  try {
    const { error } = await supabase.from('feature_flags_saas').upsert(
      [
        {
          key: flagFinal.key,
          nome: flagFinal.nome,
          descricao: flagFinal.descricao,
          escopo: flagFinal.escopo,
          empresa_ids: flagFinal.empresaIds,
          atualizado_por: email,
          atualizado_em: agoraIso
        }
      ],
      { onConflict: 'key' }
    );
    salvoNoBanco = !error;
  } catch {
    salvoNoBanco = false;
  }

  void registrarAuditoriaSuperAdmin({
    acao: `Feature Flag "${flagFinal.nome}" definida como ${flagFinal.escopo}`,
    categoria: 'feature_flag',
    alvoNome: flagFinal.key,
    responsavelEmail: email,
    detalhes: {
      key: flagFinal.key,
      escopo: flagFinal.escopo,
      barracas_beta_qtd: flagFinal.empresaIds.length
    }
  });

  return { ok: true, flag: flagFinal, salvoNoBanco };
}

export async function excluirFeatureFlagSaaS(
  key: string,
  nome: string,
  responsavelEmail?: string
): Promise<{ ok: boolean; erro?: string }> {
  const cacheAtual = lerFlagsCacheLocal().filter((item) => item.key !== key);
  gravarFlagsCacheLocal(cacheAtual);

  try {
    const { error } = await supabase.from('feature_flags_saas').delete().eq('key', key);
    if (error && !error.message.toLowerCase().includes('does not exist')) {
      return { ok: false, erro: error.message };
    }
  } catch {
    // Segue com remoção local se a tabela ainda não existir
  }

  void registrarAuditoriaSuperAdmin({
    acao: `Feature Flag "${nome}" removida`,
    categoria: 'feature_flag',
    alvoNome: key,
    responsavelEmail,
    detalhes: { key }
  });

  return { ok: true };
}

// ============================================================================
// 3. CENTRAL DE WEBHOOKS & PAGAMENTOS MERCADO PAGO (LOGS + RETRY)
// ============================================================================

export type StatusWebhookMP = 'approved' | 'pending' | 'rejected' | 'error' | 'in_process' | 'cancelled';

export interface EventoWebhookPagamentoSaaS {
  id: string;
  paymentId: string;
  statusMp: string;
  empresaId?: string;
  empresaNome?: string;
  referenciaExterna?: string;
  valor?: number;
  origem: 'webhook' | 'checkout_verify' | 'super_admin_retry' | 'fatura_banco';
  mensagem?: string;
  reprocessadoEm?: string;
  criadoEm: string;
}

export interface ResultadoReprocessamentoMP {
  ok: boolean;
  approved: boolean;
  status: string;
  paymentId: string;
  amount?: number;
  externalReference?: string;
  empresaId?: string;
  empresaNome?: string;
  mensagem: string;
}

interface WebhookLogRowDB {
  id: string;
  payment_id: string;
  status_mp: string;
  empresa_id?: string | null;
  referencia_externa?: string | null;
  valor?: number | null;
  origem?: string | null;
  mensagem?: string | null;
  reprocessado_em?: string | null;
  criado_em: string;
}

interface FaturaLogRowDB {
  id: string;
  empresa_id: string;
  competencia?: string | null;
  valor?: number | null;
  status?: string | null;
  payment_id_mp?: string | null;
  plano_nome?: string | null;
  ciclo_nome?: string | null;
  data_pagamento?: string | null;
  data_emissao?: string | null;
}

export async function listarEventosWebhookEPagamentos(
  mapaEmpresas: Map<string, string>
): Promise<{ eventos: EventoWebhookPagamentoSaaS[]; tabelaLogsAtiva: boolean }> {
  let tabelaLogsAtiva = false;
  const eventosLogs: EventoWebhookPagamentoSaaS[] = [];
  const paymentIdsNosLogs = new Set<string>();

  try {
    const { data, error } = await supabase
      .from('webhooks_mercadopago_log')
      .select(
        'id, payment_id, status_mp, empresa_id, referencia_externa, valor, origem, mensagem, reprocessado_em, criado_em'
      )
      .order('criado_em', { ascending: false })
      .limit(80);

    if (!error) {
      tabelaLogsAtiva = true;
      for (const row of (data || []) as WebhookLogRowDB[]) {
        paymentIdsNosLogs.add(String(row.payment_id));
        const origemValida: EventoWebhookPagamentoSaaS['origem'] =
          row.origem === 'checkout_verify' || row.origem === 'super_admin_retry'
            ? row.origem
            : 'webhook';
        eventosLogs.push({
          id: row.id,
          paymentId: String(row.payment_id),
          statusMp: row.status_mp || 'unknown',
          empresaId: row.empresa_id || undefined,
          empresaNome: row.empresa_id ? mapaEmpresas.get(row.empresa_id) : undefined,
          referenciaExterna: row.referencia_externa || undefined,
          valor: typeof row.valor === 'number' ? Number(row.valor) : undefined,
          origem: origemValida,
          mensagem: row.mensagem || undefined,
          reprocessadoEm: row.reprocessado_em || undefined,
          criadoEm: row.criado_em
        });
      }
    }
  } catch {
    tabelaLogsAtiva = false;
  }

  // Complementa com transações reais gravadas em `faturas_assinatura` que tenham payment_id_mp
  const eventosFaturas: EventoWebhookPagamentoSaaS[] = [];
  try {
    const { data: faturasData } = await supabase
      .from('faturas_assinatura')
      .select(
        'id, empresa_id, competencia, valor, status, payment_id_mp, plano_nome, ciclo_nome, data_pagamento, data_emissao'
      )
      .not('payment_id_mp', 'is', null)
      .order('data_emissao', { ascending: false })
      .limit(40);

    for (const fat of (faturasData || []) as FaturaLogRowDB[]) {
      const pid = (fat.payment_id_mp || '').trim();
      if (!pid || paymentIdsNosLogs.has(pid)) continue;
      paymentIdsNosLogs.add(pid);
      const statusMapeado =
        fat.status === 'paga' ? 'approved' : fat.status === 'cancelada' ? 'rejected' : 'pending';
      eventosFaturas.push({
        id: `fat-${fat.id}`,
        paymentId: pid,
        statusMp: statusMapeado,
        empresaId: fat.empresa_id,
        empresaNome: mapaEmpresas.get(fat.empresa_id),
        referenciaExterna: `${fat.empresa_id}|${(fat.ciclo_nome || 'mensal').toLowerCase()}`,
        valor: typeof fat.valor === 'number' ? Number(fat.valor) : undefined,
        origem: 'fatura_banco',
        mensagem: `Fatura ${fat.id} (${fat.competencia || fat.ciclo_nome || 'Assinatura'})`,
        criadoEm: fat.data_pagamento || fat.data_emissao || new Date().toISOString()
      });
    }
  } catch {
    // Sem impacto caso não haja permissão ou faturas
  }

  const todos = [...eventosLogs, ...eventosFaturas].sort(
    (a, b) => new Date(b.criadoEm).getTime() - new Date(a.criadoEm).getTime()
  );

  return { eventos: todos, tabelaLogsAtiva };
}

export async function reprocessarPagamentoMercadoPagoSuperAdmin(
  paymentId: string,
  responsavelEmail?: string
): Promise<ResultadoReprocessamentoMP> {
  const pidLimpo = paymentId.trim();
  if (!pidLimpo) {
    return {
      ok: false,
      approved: false,
      status: 'error',
      paymentId: '',
      mensagem: 'Informe um Payment ID válido do Mercado Pago.'
    };
  }

  try {
    const { data, error } = await supabase.functions.invoke('mercadopago-checkout', {
      body: {
        action: 'superAdminReprocessPayment',
        paymentId: pidLimpo
      }
    });

    if (error) {
      let msgErro = error.message || 'Falha ao consultar Edge Function do Mercado Pago.';
      if ('context' in error && error.context instanceof Response) {
        try {
          const corpo = (await error.context.json()) as { error?: string; message?: string };
          if (corpo.error) msgErro = corpo.error;
          else if (corpo.message) msgErro = corpo.message;
        } catch {
          // Mantém mensagem padrão
        }
      }

      void registrarAuditoriaSuperAdmin({
        acao: `Tentativa de reprocessamento do pagamento #${pidLimpo} falhou`,
        categoria: 'webhook',
        alvoNome: pidLimpo,
        responsavelEmail,
        detalhes: { payment_id: pidLimpo, erro: msgErro }
      });

      return {
        ok: false,
        approved: false,
        status: 'error',
        paymentId: pidLimpo,
        mensagem: msgErro
      };
    }

    const res = (data || {}) as Partial<ResultadoReprocessamentoMP> & { error?: string };
    const resultado: ResultadoReprocessamentoMP = {
      ok: res.ok !== false && !res.error,
      approved: Boolean(res.approved),
      status: res.status || (res.approved ? 'approved' : 'unknown'),
      paymentId: res.paymentId || pidLimpo,
      amount: typeof res.amount === 'number' ? res.amount : undefined,
      externalReference: res.externalReference,
      empresaId: res.empresaId,
      empresaNome: res.empresaNome,
      mensagem:
        res.mensagem ||
        res.error ||
        (res.approved
          ? 'Pagamento confirmado e licença atualizada!'
          : `Status atual retornado pelo Mercado Pago: ${res.status || 'desconhecido'}.`)
    };

    void registrarAuditoriaSuperAdmin({
      acao: `Reprocessamento manual do pagamento MP #${pidLimpo} (${resultado.status})`,
      categoria: 'webhook',
      alvoNome: resultado.empresaNome || pidLimpo,
      alvoEmpresaId: resultado.empresaId,
      responsavelEmail,
      detalhes: {
        payment_id: pidLimpo,
        status: resultado.status,
        aprovado: resultado.approved,
        valor: resultado.amount ?? null
      }
    });

    return resultado;
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro inesperado ao reprocessar pagamento.';
    return {
      ok: false,
      approved: false,
      status: 'error',
      paymentId: pidLimpo,
      mensagem: msg
    };
  }
}

// ============================================================================
// 4. SUPORTE & SAUDE DE CLIENTES (CHURN RADAR)
// ============================================================================

export type NivelRiscoChurn = 'critico' | 'atencao' | 'onboarding' | 'saudavel';

export interface EmpresaResumoChurn {
  id: string;
  nome_fantasia: string;
  status_assinatura: string;
  data_vencimento?: string | null;
  ciclo_cobranca?: string | null;
  valor_mensalidade?: number | null;
  telefone?: string | null;
  email_contato?: string | null;
  created_at?: string | null;
}

export interface SaudeOperacionalCliente {
  empresaId: string;
  nomeFantasia: string;
  statusAssinatura: string;
  telefone?: string;
  emailContato?: string;
  cicloCobranca: string;
  valorMensalidade: number;
  dataVencimento?: string;
  ultimaVendaEm?: string;
  diasSemOperar: number;
  diasDesdeCadastro: number;
  totalVendas30d: number;
  volumeVendas30d: number;
  mesasOcupadasAgora: number;
  totalProdutosAtivos: number;
  nivelRisco: NivelRiscoChurn;
  motivoAlerta: string;
  urlWhatsappRetencao?: string;
}

interface RadarRpcRowDB {
  empresa_id: string;
  ultima_venda_em: string | null;
  total_vendas_30d: number;
  volume_vendas_30d: number;
  mesas_ocupadas_agora: number;
  total_produtos_ativos: number;
}

interface VendaResumoRowDB {
  empresa_id: string;
  data_fechamento?: string | null;
  total?: number | null;
  status?: string | null;
}

interface MesaResumoRowDB {
  empresa_id: string;
  status?: string | null;
}

interface ProdutoResumoRowDB {
  empresa_id: string;
  ativo?: boolean | null;
}

function calcularDiasEntreIsoEAgora(iso?: string | null): number {
  if (!iso) return 999;
  const ms = new Date(iso).getTime();
  if (Number.isNaN(ms)) return 999;
  const diff = Date.now() - ms;
  return Math.max(0, Math.floor(diff / 86_400_000));
}

function gerarUrlWhatsappRetencao(
  nomeFantasia: string,
  telefone?: string | null,
  diasSemOperar?: number,
  semCardapio?: boolean
): string | undefined {
  const digitos = (telefone || '').replace(/\D/g, '');
  if (digitos.length < 10) return undefined;
  const numeroComDDI = digitos.startsWith('55') ? digitos : `55${digitos}`;

  const texto = semCardapio
    ? `Olá equipe ${nomeFantasia}! Aqui é da T-System Beach. Vi que o cardápio de vocês ainda está em implantação — posso ajudar a cadastrar os primeiros itens e liberar as mesas em 5 minutinhos?`
    : `Olá equipe ${nomeFantasia}! Aqui é do suporte da T-System Beach. Notei que não houve fechamento de comandas nos últimos ${diasSemOperar || 7} dias. Está tudo certinho com o sistema ou posso ajudar em alguma configuração?`;

  return `https://wa.me/${numeroComDDI}?text=${encodeURIComponent(texto)}`;
}

async function buscarMetricasRadarFallback(): Promise<Map<string, RadarRpcRowDB>> {
  const mapa = new Map<string, RadarRpcRowDB>();
  const garantirEntrada = (empresaId: string): RadarRpcRowDB => {
    const existente = mapa.get(empresaId);
    if (existente) return existente;
    const novo: RadarRpcRowDB = {
      empresa_id: empresaId,
      ultima_venda_em: null,
      total_vendas_30d: 0,
      volume_vendas_30d: 0,
      mesas_ocupadas_agora: 0,
      total_produtos_ativos: 0
    };
    mapa.set(empresaId, novo);
    return novo;
  };

  const limite30dMs = Date.now() - 30 * 86_400_000;

  const [vendasRes, mesasRes, prodsRes] = await Promise.all([
    supabase
      .from('vendas')
      .select('empresa_id, data_fechamento, total, status')
      .order('data_fechamento', { ascending: false })
      .limit(1200),
    supabase.from('mesas').select('empresa_id, status').eq('status', 'ocupada').is('deletado_em', null),
    supabase.from('produtos').select('empresa_id, ativo').eq('ativo', true)
  ]);

  if (!vendasRes.error && vendasRes.data) {
    for (const v of vendasRes.data as VendaResumoRowDB[]) {
      if (!v.empresa_id || v.status === 'cancelada') continue;
      const entry = garantirEntrada(v.empresa_id);
      if (v.data_fechamento) {
        if (!entry.ultima_venda_em || new Date(v.data_fechamento) > new Date(entry.ultima_venda_em)) {
          entry.ultima_venda_em = v.data_fechamento;
        }
        if (new Date(v.data_fechamento).getTime() >= limite30dMs) {
          entry.total_vendas_30d += 1;
          entry.volume_vendas_30d += Number(v.total || 0);
        }
      }
    }
  }

  if (!mesasRes.error && mesasRes.data) {
    for (const m of mesasRes.data as MesaResumoRowDB[]) {
      if (!m.empresa_id) continue;
      const entry = garantirEntrada(m.empresa_id);
      entry.mesas_ocupadas_agora += 1;
    }
  }

  if (!prodsRes.error && prodsRes.data) {
    for (const p of prodsRes.data as ProdutoResumoRowDB[]) {
      if (!p.empresa_id) continue;
      const entry = garantirEntrada(p.empresa_id);
      entry.total_produtos_ativos += 1;
    }
  }

  return mapa;
}

export async function carregarSaudeOperacionalClientes(
  empresas: EmpresaResumoChurn[],
  diasLimiteInatividade: number
): Promise<SaudeOperacionalCliente[]> {
  let mapaMetricas = new Map<string, RadarRpcRowDB>();

  try {
    const { data, error } = await supabase.rpc('super_admin_radar_saude_clientes');
    if (!error && Array.isArray(data)) {
      for (const row of data as RadarRpcRowDB[]) {
        mapaMetricas.set(row.empresa_id, {
          empresa_id: row.empresa_id,
          ultima_venda_em: row.ultima_venda_em,
          total_vendas_30d: Number(row.total_vendas_30d || 0),
          volume_vendas_30d: Number(row.volume_vendas_30d || 0),
          mesas_ocupadas_agora: Number(row.mesas_ocupadas_agora || 0),
          total_produtos_ativos: Number(row.total_produtos_ativos || 0)
        });
      }
    } else {
      mapaMetricas = await buscarMetricasRadarFallback();
    }
  } catch {
    mapaMetricas = await buscarMetricasRadarFallback();
  }

  const pesoRisco: Record<NivelRiscoChurn, number> = {
    critico: 0,
    atencao: 1,
    onboarding: 2,
    saudavel: 3
  };

  return empresas
    .map((emp): SaudeOperacionalCliente => {
      const m = mapaMetricas.get(emp.id);
      const diasDesdeCadastro = emp.created_at ? calcularDiasEntreIsoEAgora(emp.created_at) : 0;
      const diasDesdeUltimaVenda = m?.ultima_venda_em
        ? calcularDiasEntreIsoEAgora(m.ultima_venda_em)
        : diasDesdeCadastro;
      const mesasOcupadasAgora = m?.mesas_ocupadas_agora ?? 0;
      const diasSemOperar = mesasOcupadasAgora > 0 ? 0 : diasDesdeUltimaVenda;
      const totalVendas30d = m?.total_vendas_30d ?? 0;
      const volumeVendas30d = Number((m?.volume_vendas_30d ?? 0).toFixed(2));
      const totalProdutosAtivos = m?.total_produtos_ativos ?? 0;
      const nuncaVendeu = !m?.ultima_venda_em && mesasOcupadasAgora === 0;
      const diasParaVencer = emp.data_vencimento
        ? Math.ceil((new Date(emp.data_vencimento).getTime() - Date.now()) / 86_400_000)
        : null;

      let nivelRisco: NivelRiscoChurn = 'saudavel';
      let motivoAlerta = 'Operando regularmente com comandas recentes.';

      if (emp.status_assinatura === 'bloqueada' || emp.status_assinatura === 'inadimplente') {
        nivelRisco = 'critico';
        motivoAlerta = 'Licença suspensa ou inadimplente — contato de recuperação urgente.';
      } else if (mesasOcupadasAgora > 0) {
        nivelRisco = 'saudavel';
        motivoAlerta = `${mesasOcupadasAgora} comanda(s) aberta(s) neste exato momento.`;
      } else if (nuncaVendeu && totalProdutosAtivos === 0) {
        if (diasDesdeCadastro >= diasLimiteInatividade) {
          nivelRisco = 'critico';
          motivoAlerta = `Cadastrada há ${diasDesdeCadastro} dias com cardápio vazio e 0 vendas.`;
        } else {
          nivelRisco = 'onboarding';
          motivoAlerta = 'Em onboarding inicial: 0 produtos cadastrados ainda.';
        }
      } else if (nuncaVendeu) {
        if (diasDesdeCadastro >= diasLimiteInatividade) {
          nivelRisco = 'atencao';
          motivoAlerta = `${totalProdutosAtivos} itens prontos, mas nenhuma venda registrada em ${diasDesdeCadastro}d.`;
        } else {
          nivelRisco = 'onboarding';
          motivoAlerta = `${totalProdutosAtivos} itens cadastrados — aguardando primeira comanda.`;
        }
      } else if (diasSemOperar >= diasLimiteInatividade * 2) {
        nivelRisco = 'critico';
        motivoAlerta = `Sem fechar comandas há ${diasSemOperar} dias (alto risco de churn).`;
      } else if (diasSemOperar >= diasLimiteInatividade) {
        nivelRisco = 'atencao';
        motivoAlerta = `Sem atividade operacional há ${diasSemOperar} dias.`;
      } else if (diasParaVencer !== null && diasParaVencer <= 3 && diasSemOperar >= 3) {
        nivelRisco = 'atencao';
        motivoAlerta = `Vence em ${Math.max(0, diasParaVencer)} dia(s) e está parada há ${diasSemOperar}d.`;
      }

      return {
        empresaId: emp.id,
        nomeFantasia: emp.nome_fantasia,
        statusAssinatura: emp.status_assinatura || 'pendente',
        telefone: emp.telefone || undefined,
        emailContato: emp.email_contato || undefined,
        cicloCobranca: emp.ciclo_cobranca || 'mensal',
        valorMensalidade: Number(emp.valor_mensalidade || 0),
        dataVencimento: emp.data_vencimento || undefined,
        ultimaVendaEm: m?.ultima_venda_em || undefined,
        diasSemOperar,
        diasDesdeCadastro,
        totalVendas30d,
        volumeVendas30d,
        mesasOcupadasAgora,
        totalProdutosAtivos,
        nivelRisco,
        motivoAlerta,
        urlWhatsappRetencao: gerarUrlWhatsappRetencao(
          emp.nome_fantasia,
          emp.telefone,
          diasSemOperar,
          nuncaVendeu && totalProdutosAtivos === 0
        )
      };
    })
    .sort((a, b) => {
      const diffPeso = pesoRisco[a.nivelRisco] - pesoRisco[b.nivelRisco];
      if (diffPeso !== 0) return diffPeso;
      return b.diasSemOperar - a.diasSemOperar;
    });
}
