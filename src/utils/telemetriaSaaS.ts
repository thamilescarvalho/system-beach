// src/utils/telemetriaSaaS.ts
// Telemetria real de funil (visitas + cliques comerciais) e auditoria anti-invasão (com fallback local seguro).
import { supabase } from '../lib/supabase';

export type TipoEventoFunilSaaS =
  | 'visita_landing'
  | 'visita_login'
  | 'visita_cadastro'
  | 'visita_pagamento'
  | 'clique_contato'
  | 'clique_criar_conta';

export type TipoAlertaSegurancaSaaS =
  | 'forca_bruta'
  | 'payload_suspeito'
  | 'acesso_negado_master'
  | 'falha_login';

export type SeveridadeSegurancaSaaS = 'baixa' | 'media' | 'alta' | 'critica';

export interface EventoSegurancaSaaS {
  id: string;
  tipo: TipoAlertaSegurancaSaaS;
  severidade: SeveridadeSegurancaSaaS;
  origemRota: string;
  identificadorMascarado?: string;
  detalhe: string;
  userAgentCurto?: string;
  resolvido: boolean;
  criadoEm: string;
}

export interface ContagemFunilEvento {
  hoje: number;
  total: number;
}

export interface ResumoFunilSaaS {
  visita_landing: ContagemFunilEvento;
  visita_login: ContagemFunilEvento;
  visita_cadastro: ContagemFunilEvento;
  visita_pagamento: ContagemFunilEvento;
  clique_contato: ContagemFunilEvento;
  clique_criar_conta: ContagemFunilEvento;
  fonte: 'banco' | 'local';
}

interface TelemetriaBancoRow {
  data_ref: string;
  evento: string;
  quantidade: number;
}

interface SegurancaBancoRow {
  id: string;
  tipo: string;
  severidade: string;
  origem_rota: string;
  identificador_mascarado: string | null;
  detalhe: string;
  user_agent_curto: string | null;
  resolvido: boolean;
  criado_em: string;
}

interface ArmazenamentoFunilLocal {
  hojeData: string;
  hoje: Record<TipoEventoFunilSaaS, number>;
  total: Record<TipoEventoFunilSaaS, number>;
}

const STORAGE_FUNIL_KEY = 'tsystem_funil_local_v1';
const STORAGE_SEGURANCA_KEY = 'tsystem_seguranca_local_v1';

const EVENTOS_FUNIL: readonly TipoEventoFunilSaaS[] = [
  'visita_landing',
  'visita_login',
  'visita_cadastro',
  'visita_pagamento',
  'clique_contato',
  'clique_criar_conta',
];

function criarMapaZerado(): Record<TipoEventoFunilSaaS, number> {
  return {
    visita_landing: 0,
    visita_login: 0,
    visita_cadastro: 0,
    visita_pagamento: 0,
    clique_contato: 0,
    clique_criar_conta: 0,
  };
}

function obterDataHojeLocalYMD(): string {
  const agora = new Date();
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

function lerFunilLocal(): ArmazenamentoFunilLocal {
  const hojeYmd = obterDataHojeLocalYMD();
  const padrao: ArmazenamentoFunilLocal = {
    hojeData: hojeYmd,
    hoje: criarMapaZerado(),
    total: criarMapaZerado(),
  };

  if (typeof window === 'undefined') return padrao;
  try {
    const raw = localStorage.getItem(STORAGE_FUNIL_KEY);
    if (!raw) return padrao;
    const parsed = JSON.parse(raw) as Partial<ArmazenamentoFunilLocal>;
    const mesmoDia = parsed.hojeData === hojeYmd;
    const hoje = criarMapaZerado();
    const total = criarMapaZerado();

    for (const ev of EVENTOS_FUNIL) {
      hoje[ev] = mesmoDia ? Number(parsed.hoje?.[ev] || 0) : 0;
      total[ev] = Number(parsed.total?.[ev] || 0);
    }

    return { hojeData: hojeYmd, hoje, total };
  } catch {
    return padrao;
  }
}

function salvarFunilLocal(estado: ArmazenamentoFunilLocal): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_FUNIL_KEY, JSON.stringify(estado));
  } catch {
    // Ignora falha de quota
  }
}

function lerEventosSegurancaLocal(): EventoSegurancaSaaS[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_SEGURANCA_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as EventoSegurancaSaaS[]) : [];
  } catch {
    return [];
  }
}

function salvarEventosSegurancaLocal(lista: EventoSegurancaSaaS[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_SEGURANCA_KEY, JSON.stringify(lista.slice(0, 80)));
  } catch {
    // Ignora falha de quota
  }
}

export function mascararIdentificadorSeguranca(valor?: string): string {
  const limpo = (valor || '').trim();
  if (!limpo) return 'anônimo';
  const arrobaIdx = limpo.indexOf('@');
  if (arrobaIdx > 0) {
    const prefixo = limpo.slice(0, Math.min(3, arrobaIdx));
    const dominio = limpo.slice(arrobaIdx);
    return `${prefixo}***${dominio}`;
  }
  if (limpo.length <= 4) return '***';
  return `${limpo.slice(0, 3)}***${limpo.slice(-2)}`;
}

/**
 * Verifica padrões comuns de SQL Injection, XSS e Path Traversal em entradas ou URLs.
 */
export function detectarPayloadSuspeito(texto: string): string | null {
  const entrada = (texto || '').trim();
  if (!entrada) return null;

  const regras: ReadonlyArray<{ nome: string; regex: RegExp }> = [
    { nome: 'Tentativa SQL Injection (UNION/OR/DROP)', regex: /(\bunion\s+select\b|\bdrop\s+table\b|\bdelete\s+from\b|'\s*or\s+['\d]+=|--\s*$)/i },
    { nome: 'Tentativa XSS (<script> / evento inline)', regex: /(<\s*script\b|javascript:|onerror\s*=|onload\s*=)/i },
    { nome: 'Tentativa Path Traversal (../)', regex: /(\.\.\/|\.\.\\|%2e%2e%2f)/i },
  ];

  for (const regra of regras) {
    if (regra.regex.test(entrada)) {
      return regra.nome;
    }
  }
  return null;
}

export function registrarEventoFunilSaaS(
  evento: TipoEventoFunilSaaS,
  opcoes?: { unicoNaSessao?: boolean }
): void {
  if (typeof window === 'undefined') return;

  if (opcoes?.unicoNaSessao) {
    try {
      const chaveSessao = `tsystem_seen_${evento}`;
      if (sessionStorage.getItem(chaveSessao)) return;
      sessionStorage.setItem(chaveSessao, '1');
    } catch {
      // Segue mesmo sem sessionStorage
    }
  }

  const estado = lerFunilLocal();
  estado.hoje[evento] += 1;
  estado.total[evento] += 1;
  salvarFunilLocal(estado);

  void supabase
    .rpc('registrar_evento_telemetria_publica', { p_evento: evento })
    .then(
      () => undefined,
      () => undefined
    );
}

export function registrarAlertaSegurancaSaaS(params: {
  tipo: TipoAlertaSegurancaSaaS;
  severidade: SeveridadeSegurancaSaaS;
  rota: string;
  identificador?: string;
  detalhe: string;
}): void {
  const idLocal =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? `sec_${crypto.randomUUID()}`
      : `sec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const uaCurto =
    typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 100) : 'web';
  const identificadorMascarado = params.identificador
    ? mascararIdentificadorSeguranca(params.identificador)
    : undefined;

  const novoLocal: EventoSegurancaSaaS = {
    id: idLocal,
    tipo: params.tipo,
    severidade: params.severidade,
    origemRota: params.rota.slice(0, 120),
    identificadorMascarado,
    detalhe: params.detalhe.slice(0, 180),
    userAgentCurto: uaCurto,
    resolvido: false,
    criadoEm: new Date().toISOString(),
  };

  const listaAtual = lerEventosSegurancaLocal();
  salvarEventosSegurancaLocal([novoLocal, ...listaAtual]);

  void supabase
    .rpc('registrar_alerta_seguranca_saas', {
      p_tipo: params.tipo,
      p_severidade: params.severidade,
      p_rota: novoLocal.origemRota,
      p_identificador: identificadorMascarado || null,
      p_detalhe: novoLocal.detalhe,
      p_ua: uaCurto,
    })
    .then(
      () => undefined,
      () => undefined
    );
}

export async function carregarResumoFunilSuperAdmin(): Promise<ResumoFunilSaaS> {
  const local = lerFunilLocal();
  const hojeYmd = obterDataHojeLocalYMD();

  const montarLocal = (): ResumoFunilSaaS => ({
    visita_landing: { hoje: local.hoje.visita_landing, total: local.total.visita_landing },
    visita_login: { hoje: local.hoje.visita_login, total: local.total.visita_login },
    visita_cadastro: { hoje: local.hoje.visita_cadastro, total: local.total.visita_cadastro },
    visita_pagamento: { hoje: local.hoje.visita_pagamento, total: local.total.visita_pagamento },
    clique_contato: { hoje: local.hoje.clique_contato, total: local.total.clique_contato },
    clique_criar_conta: { hoje: local.hoje.clique_criar_conta, total: local.total.clique_criar_conta },
    fonte: 'local',
  });

  try {
    const { data, error } = await supabase
      .from('telemetria_funil_diaria')
      .select('data_ref, evento, quantidade');

    if (error || !Array.isArray(data)) {
      return montarLocal();
    }

    const hojeBanco = criarMapaZerado();
    const totalBanco = criarMapaZerado();

    for (const row of data as TelemetriaBancoRow[]) {
      const ev = row.evento as TipoEventoFunilSaaS;
      if (!EVENTOS_FUNIL.includes(ev)) continue;
      const qtd = Number(row.quantidade || 0);
      totalBanco[ev] += qtd;
      if (String(row.data_ref).startsWith(hojeYmd)) {
        hojeBanco[ev] += qtd;
      }
    }

    return {
      visita_landing: {
        hoje: Math.max(hojeBanco.visita_landing, local.hoje.visita_landing),
        total: Math.max(totalBanco.visita_landing, local.total.visita_landing),
      },
      visita_login: {
        hoje: Math.max(hojeBanco.visita_login, local.hoje.visita_login),
        total: Math.max(totalBanco.visita_login, local.total.visita_login),
      },
      visita_cadastro: {
        hoje: Math.max(hojeBanco.visita_cadastro, local.hoje.visita_cadastro),
        total: Math.max(totalBanco.visita_cadastro, local.total.visita_cadastro),
      },
      visita_pagamento: {
        hoje: Math.max(hojeBanco.visita_pagamento, local.hoje.visita_pagamento),
        total: Math.max(totalBanco.visita_pagamento, local.total.visita_pagamento),
      },
      clique_contato: {
        hoje: Math.max(hojeBanco.clique_contato, local.hoje.clique_contato),
        total: Math.max(totalBanco.clique_contato, local.total.clique_contato),
      },
      clique_criar_conta: {
        hoje: Math.max(hojeBanco.clique_criar_conta, local.hoje.clique_criar_conta),
        total: Math.max(totalBanco.clique_criar_conta, local.total.clique_criar_conta),
      },
      fonte: 'banco',
    };
  } catch {
    return montarLocal();
  }
}

export async function carregarEventosSegurancaSuperAdmin(): Promise<EventoSegurancaSaaS[]> {
  const locais = lerEventosSegurancaLocal();

  try {
    const { data, error } = await supabase
      .from('eventos_seguranca_saas')
      .select('*')
      .order('criado_em', { ascending: false })
      .limit(60);

    if (error || !Array.isArray(data)) {
      return locais;
    }

    const remotos: EventoSegurancaSaaS[] = (data as SegurancaBancoRow[]).map((row) => ({
      id: String(row.id),
      tipo: (row.tipo as TipoAlertaSegurancaSaaS) || 'falha_login',
      severidade: (row.severidade as SeveridadeSegurancaSaaS) || 'media',
      origemRota: row.origem_rota || '/',
      identificadorMascarado: row.identificador_mascarado || undefined,
      detalhe: row.detalhe,
      userAgentCurto: row.user_agent_curto || undefined,
      resolvido: Boolean(row.resolvido),
      criadoEm: row.criado_em,
    }));

    return remotos.length > 0 ? remotos : locais;
  } catch {
    return locais;
  }
}

export async function marcarEventoSegurancaResolvido(id: string): Promise<void> {
  const atual = lerEventosSegurancaLocal();
  salvarEventosSegurancaLocal(atual.map((ev) => (ev.id === id ? { ...ev, resolvido: true } : ev)));

  if (!id.startsWith('sec_')) {
    try {
      await supabase
        .from('eventos_seguranca_saas')
        .update({ resolvido: true })
        .eq('id', id);
    } catch {
      // Ignora erro antes da migration
    }
  }
}

export async function limparEventosSegurancaResolvidos(): Promise<void> {
  const atual = lerEventosSegurancaLocal();
  salvarEventosSegurancaLocal(atual.filter((ev) => !ev.resolvido));

  try {
    await supabase
      .from('eventos_seguranca_saas')
      .delete()
      .eq('resolvido', true);
  } catch {
    // Ignora erro antes da migration
  }
}
