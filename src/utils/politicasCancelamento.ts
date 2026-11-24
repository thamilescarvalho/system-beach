// src/utils/politicasCancelamento.ts
import { supabase } from '../lib/supabase';
import type { IdCicloCobranca } from './configuracoesSaaS';

export const VERSAO_POLITICA_CANCELAMENTO = '2026-11';

export interface RegistroAceitePolitica {
  id?: string;
  empresa_id: string;
  versao_politica: string;
  ciclo_selecionado?: string | null;
  ip_origem: string;
  aceito_em: string;
  persistidoBanco: boolean;
}

function obterChaveCacheLocal(empresaId: string): string {
  return `tsb_aceite_politica_cancelamento_${empresaId}`;
}

function salvarCacheLocal(registro: RegistroAceitePolitica): void {
  if (typeof window === 'undefined' || !registro.empresa_id) return;
  try {
    localStorage.setItem(obterChaveCacheLocal(registro.empresa_id), JSON.stringify(registro));
  } catch {
    // Ignora falha de armazenamento local
  }
}

function lerCacheLocal(empresaId: string): RegistroAceitePolitica | null {
  if (typeof window === 'undefined' || !empresaId) return null;
  try {
    const bruto = localStorage.getItem(obterChaveCacheLocal(empresaId));
    if (!bruto) return null;
    const parsed = JSON.parse(bruto) as Partial<RegistroAceitePolitica>;
    if (
      parsed.empresa_id === empresaId &&
      parsed.versao_politica === VERSAO_POLITICA_CANCELAMENTO &&
      typeof parsed.aceito_em === 'string'
    ) {
      return {
        id: parsed.id,
        empresa_id: parsed.empresa_id,
        versao_politica: parsed.versao_politica,
        ciclo_selecionado: parsed.ciclo_selecionado ?? null,
        ip_origem: parsed.ip_origem || 'nao-identificado',
        aceito_em: parsed.aceito_em,
        persistidoBanco: Boolean(parsed.persistidoBanco)
      };
    }
  } catch {
    // Ignora cache corrompido
  }
  return null;
}

/**
 * Busca no banco de dados o último aceite registrado para a empresa na versão vigente.
 */
export async function carregarUltimoAceitePolitica(
  empresaId: string
): Promise<RegistroAceitePolitica | null> {
  if (!empresaId) return null;

  try {
    const { data, error } = await supabase.rpc('obter_ultimo_aceite_politica', {
      p_empresa_id: empresaId,
      p_versao_politica: VERSAO_POLITICA_CANCELAMENTO
    });

    if (!error && data && typeof data === 'object' && 'aceito_em' in data) {
      const bruto = data as {
        id?: string;
        empresa_id?: string;
        versao_politica?: string;
        ciclo_selecionado?: string | null;
        ip_origem?: string;
        aceito_em?: string;
      };
      const registro: RegistroAceitePolitica = {
        id: bruto.id,
        empresa_id: bruto.empresa_id || empresaId,
        versao_politica: bruto.versao_politica || VERSAO_POLITICA_CANCELAMENTO,
        ciclo_selecionado: bruto.ciclo_selecionado ?? null,
        ip_origem: bruto.ip_origem || 'nao-identificado',
        aceito_em: bruto.aceito_em || new Date().toISOString(),
        persistidoBanco: true
      };
      salvarCacheLocal(registro);
      return registro;
    }

    // Fallback para SELECT direto caso apenas a tabela exista sem a RPC
    if (error) {
      const { data: linha, error: selectErr } = await supabase
        .from('aceites_politicas_cancelamento')
        .select('id, empresa_id, versao_politica, ciclo_selecionado, ip_origem, aceito_em')
        .eq('empresa_id', empresaId)
        .eq('versao_politica', VERSAO_POLITICA_CANCELAMENTO)
        .order('aceito_em', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!selectErr && linha) {
        const registro: RegistroAceitePolitica = {
          id: linha.id as string,
          empresa_id: linha.empresa_id as string,
          versao_politica: linha.versao_politica as string,
          ciclo_selecionado: (linha.ciclo_selecionado as string | null) ?? null,
          ip_origem: (linha.ip_origem as string) || 'nao-identificado',
          aceito_em: linha.aceito_em as string,
          persistidoBanco: true
        };
        salvarCacheLocal(registro);
        return registro;
      }
    }
  } catch {
    // Recua para cache local apenas se houver falha de rede ou migração pendente
  }

  return lerCacheLocal(empresaId);
}

/**
 * Grava no banco o aceite das políticas vinculado ao ID da empresa,
 * capturando versão, data/hora oficial e IP no servidor.
 */
export async function registrarAceitePoliticaBanco(params: {
  empresaId: string;
  versaoPolitica?: string;
  cicloId?: IdCicloCobranca | null;
  canalOrigem?: string;
}): Promise<RegistroAceitePolitica> {
  const versao = params.versaoPolitica || VERSAO_POLITICA_CANCELAMENTO;
  const canal = params.canalOrigem || 'assinatura_pendente';

  try {
    const { data, error } = await supabase.rpc('registrar_aceite_politica_cancelamento', {
      p_empresa_id: params.empresaId,
      p_versao_politica: versao,
      p_ciclo_selecionado: params.cicloId ?? null,
      p_canal_origem: canal
    });

    if (!error && data && typeof data === 'object') {
      const bruto = data as {
        id?: string;
        empresa_id?: string;
        versao_politica?: string;
        ciclo_selecionado?: string | null;
        ip_origem?: string;
        aceito_em?: string;
      };
      const registro: RegistroAceitePolitica = {
        id: bruto.id,
        empresa_id: bruto.empresa_id || params.empresaId,
        versao_politica: bruto.versao_politica || versao,
        ciclo_selecionado: bruto.ciclo_selecionado ?? params.cicloId ?? null,
        ip_origem: bruto.ip_origem || 'nao-identificado',
        aceito_em: bruto.aceito_em || new Date().toISOString(),
        persistidoBanco: true
      };
      salvarCacheLocal(registro);
      return registro;
    }

    // Fallback de inserção direta na tabela (trigger preenche IP/data no Postgres)
    if (error) {
      const { data: inserido, error: insertErr } = await supabase
        .from('aceites_politicas_cancelamento')
        .insert([
          {
            empresa_id: params.empresaId,
            versao_politica: versao,
            ciclo_selecionado: params.cicloId ?? null,
            canal_origem: canal
          }
        ])
        .select('id, empresa_id, versao_politica, ciclo_selecionado, ip_origem, aceito_em')
        .single();

      if (!insertErr && inserido) {
        const registro: RegistroAceitePolitica = {
          id: inserido.id as string,
          empresa_id: inserido.empresa_id as string,
          versao_politica: inserido.versao_politica as string,
          ciclo_selecionado: (inserido.ciclo_selecionado as string | null) ?? null,
          ip_origem: (inserido.ip_origem as string) || 'nao-identificado',
          aceito_em: inserido.aceito_em as string,
          persistidoBanco: true
        };
        salvarCacheLocal(registro);
        return registro;
      }
    }
  } catch {
    // Fallback local abaixo caso a tabela/RPC ainda não esteja aplicada ou offline
  }

  const fallbackLocal: RegistroAceitePolitica = {
    empresa_id: params.empresaId,
    versao_politica: versao,
    ciclo_selecionado: params.cicloId ?? null,
    ip_origem: 'nao-identificado',
    aceito_em: new Date().toISOString(),
    persistidoBanco: false
  };
  salvarCacheLocal(fallbackLocal);
  return fallbackLocal;
}
