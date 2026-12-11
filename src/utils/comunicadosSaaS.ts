// src/utils/comunicadosSaaS.ts
// Motor de comunicados segmentados do Super Admin para os estabelecimentos (com fallback resiliente).
import { supabase } from '../lib/supabase';

export type CategoriaComunicadoSaaS = 'info' | 'novidade' | 'manutencao' | 'importante';

export interface ComunicadoSaaS {
  id: string;
  titulo: string;
  mensagem: string;
  categoria: CategoriaComunicadoSaaS;
  destinoTodos: boolean;
  empresaIds: string[];
  linkAcao?: string;
  textoBotaoAcao?: string;
  expiraEm?: string;
  ativo: boolean;
  criadoEm: string;
}

interface ComunicadoRow {
  id: string;
  titulo: string;
  mensagem: string;
  categoria: string;
  destino_todos: boolean;
  empresa_ids: string[] | null;
  link_acao: string | null;
  texto_botao_acao: string | null;
  expira_em: string | null;
  ativo: boolean;
  criado_em: string;
}

const FALLBACK_DOC_ID = 'comunicados_ativos';
const STORAGE_FECHADOS_PREFIX = 'tsystem_comunicados_fechados_';
export const EVENTO_COMUNICADOS_ATUALIZADOS = 'tsystem:comunicados-atualizados';

function normalizarCategoria(cat: string | undefined): CategoriaComunicadoSaaS {
  if (cat === 'novidade' || cat === 'manutencao' || cat === 'importante') return cat;
  return 'info';
}

function mapRowParaComunicado(row: ComunicadoRow): ComunicadoSaaS {
  return {
    id: String(row.id),
    titulo: String(row.titulo || '').trim(),
    mensagem: String(row.mensagem || '').trim(),
    categoria: normalizarCategoria(row.categoria),
    destinoTodos: Boolean(row.destino_todos),
    empresaIds: Array.isArray(row.empresa_ids) ? row.empresa_ids.map(String) : [],
    linkAcao: row.link_acao || undefined,
    textoBotaoAcao: row.texto_botao_acao || undefined,
    expiraEm: row.expira_em || undefined,
    ativo: Boolean(row.ativo),
    criadoEm: row.criado_em || new Date().toISOString(),
  };
}

function comunicadoNaoExpirado(com: ComunicadoSaaS): boolean {
  if (!com.expiraEm) return true;
  const limite = new Date(`${com.expiraEm.trim()}T23:59:59`);
  if (Number.isNaN(limite.getTime())) return true;
  return limite.getTime() >= Date.now();
}

async function lerListaFallbackConfig(): Promise<ComunicadoSaaS[]> {
  try {
    const { data, error } = await supabase
      .from('configuracoes_saas')
      .select('dados')
      .eq('id', FALLBACK_DOC_ID)
      .maybeSingle();

    if (error || !data?.dados || typeof data.dados !== 'object') return [];
    const payload = data.dados as { lista?: unknown };
    if (!Array.isArray(payload.lista)) return [];

    return payload.lista
      .filter((item): item is ComunicadoSaaS => Boolean(item && typeof item === 'object' && 'id' in item))
      .map((item) => ({
        ...item,
        categoria: normalizarCategoria(item.categoria),
        empresaIds: Array.isArray(item.empresaIds) ? item.empresaIds : [],
      }));
  } catch {
    return [];
  }
}

async function salvarListaFallbackConfig(lista: ComunicadoSaaS[]): Promise<void> {
  try {
    await supabase
      .from('configuracoes_saas')
      .upsert(
        [
          {
            id: FALLBACK_DOC_ID,
            dados: { lista: lista.slice(0, 40) },
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: 'id' }
      );
  } catch {
    // Ignora falha silenciosa de fallback
  }
}

export async function listarTodosComunicadosSuperAdmin(): Promise<ComunicadoSaaS[]> {
  try {
    const { data, error } = await supabase
      .from('comunicados_saas')
      .select('*')
      .order('criado_em', { ascending: false });

    if (!error && Array.isArray(data)) {
      return (data as ComunicadoRow[]).map(mapRowParaComunicado);
    }
  } catch {
    // Usa fallback
  }

  return lerListaFallbackConfig();
}

export async function criarComunicadoSuperAdmin(
  entrada: Omit<ComunicadoSaaS, 'id' | 'criadoEm'>
): Promise<ComunicadoSaaS> {
  const id =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? `com_${crypto.randomUUID()}`
      : `com_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const novo: ComunicadoSaaS = {
    ...entrada,
    id,
    titulo: entrada.titulo.trim(),
    mensagem: entrada.mensagem.trim(),
    categoria: normalizarCategoria(entrada.categoria),
    empresaIds: entrada.destinoTodos ? [] : Array.from(new Set(entrada.empresaIds)),
    criadoEm: new Date().toISOString(),
  };

  let salvouTabela: boolean;
  try {
    const { error } = await supabase.from('comunicados_saas').insert({
      id: novo.id,
      titulo: novo.titulo,
      mensagem: novo.mensagem,
      categoria: novo.categoria,
      destino_todos: novo.destinoTodos,
      empresa_ids: novo.empresaIds,
      link_acao: novo.linkAcao || null,
      texto_botao_acao: novo.textoBotaoAcao || null,
      expira_em: novo.expiraEm || null,
      ativo: novo.ativo,
      criado_em: novo.criadoEm,
    });
    salvouTabela = !error;
  } catch {
    salvouTabela = false;
  }

  const listaAtual = await lerListaFallbackConfig();
  await salvarListaFallbackConfig([novo, ...listaAtual.filter((c) => c.id !== novo.id)]);

  if (!salvouTabela && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(EVENTO_COMUNICADOS_ATUALIZADOS));
  }

  return novo;
}

export async function alternarAtivoComunicadoSuperAdmin(id: string, ativo: boolean): Promise<void> {
  try {
    await supabase.from('comunicados_saas').update({ ativo }).eq('id', id);
  } catch {
    // Segue para atualizar fallback
  }

  const listaAtual = await lerListaFallbackConfig();
  if (listaAtual.some((c) => c.id === id)) {
    await salvarListaFallbackConfig(listaAtual.map((c) => (c.id === id ? { ...c, ativo } : c)));
  }
}

export async function excluirComunicadoSuperAdmin(id: string): Promise<void> {
  try {
    await supabase.from('comunicados_saas').delete().eq('id', id);
  } catch {
    // Segue para atualizar fallback
  }

  const listaAtual = await lerListaFallbackConfig();
  if (listaAtual.some((c) => c.id === id)) {
    await salvarListaFallbackConfig(listaAtual.filter((c) => c.id !== id));
  }
}

export async function listarComunicadosAtivosParaEmpresa(empresaId: string): Promise<ComunicadoSaaS[]> {
  if (!empresaId) return [];

  let lista: ComunicadoSaaS[];
  try {
    const { data, error } = await supabase
      .from('comunicados_saas')
      .select('*')
      .eq('ativo', true)
      .order('criado_em', { ascending: false });

    if (!error && Array.isArray(data)) {
      lista = (data as ComunicadoRow[]).map(mapRowParaComunicado);
    } else {
      lista = await lerListaFallbackConfig();
    }
  } catch {
    lista = await lerListaFallbackConfig();
  }

  return lista.filter(
    (com) =>
      com.ativo &&
      comunicadoNaoExpirado(com) &&
      (com.destinoTodos || com.empresaIds.includes(empresaId))
  );
}

function obterChaveStorageFechados(empresaId: string, usuarioId?: string): string {
  return `${STORAGE_FECHADOS_PREFIX}${empresaId}_${usuarioId || 'geral'}`;
}

export function obterComunicadosFechados(empresaId: string, usuarioId?: string): string[] {
  if (typeof window === 'undefined' || !empresaId) return [];
  try {
    const raw = localStorage.getItem(obterChaveStorageFechados(empresaId, usuarioId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export function fecharComunicadoParaUsuario(
  comunicadoId: string,
  empresaId: string,
  usuarioId?: string
): void {
  if (typeof window === 'undefined' || !empresaId || !comunicadoId) return;
  try {
    const atuais = obterComunicadosFechados(empresaId, usuarioId);
    if (!atuais.includes(comunicadoId)) {
      const atualizados = [...atuais, comunicadoId].slice(-100);
      localStorage.setItem(obterChaveStorageFechados(empresaId, usuarioId), JSON.stringify(atualizados));
    }
    window.dispatchEvent(new CustomEvent(EVENTO_COMUNICADOS_ATUALIZADOS));
  } catch {
    // Ignora erro de quota
  }
}
