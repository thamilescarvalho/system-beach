// src/utils/carregamentoChunk.ts
import { lazy, type ReactNode } from 'react';

const CHAVE_RELOAD_CHUNK = 'tsystem_chunk_reload_ts';
const JANELA_RELOAD_MS = 15_000;

export function ehErroCarregamentoChunk(erro: unknown): boolean {
  const texto =
    erro instanceof Error
      ? `${erro.name} ${erro.message}`
      : typeof erro === 'string'
        ? erro
        : '';
  const normalizado = texto.toLowerCase();
  return (
    normalizado.includes('failed to fetch dynamically imported module') ||
    normalizado.includes('importing a module script failed') ||
    normalizado.includes('outdated optimize dep') ||
    normalizado.includes('unable to preload css') ||
    normalizado.includes('error loading dynamically imported module')
  );
}

export function tentarReloadPorChunkSeNecessario(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const agora = Date.now();
    const ultimo = Number(sessionStorage.getItem(CHAVE_RELOAD_CHUNK) || '0');
    if (Number.isFinite(ultimo) && ultimo > 0 && agora - ultimo < JANELA_RELOAD_MS) {
      return false;
    }
    sessionStorage.setItem(CHAVE_RELOAD_CHUNK, String(agora));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

export function lazyComRetry<T extends () => ReactNode>(
  importador: () => Promise<{ default: T }>
) {
  return lazy(async (): Promise<{ default: T }> => {
    try {
      return await importador();
    } catch (primeiroErro) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      try {
        return await importador();
      } catch (segundoErro) {
        if (
          (ehErroCarregamentoChunk(segundoErro) || ehErroCarregamentoChunk(primeiroErro)) &&
          tentarReloadPorChunkSeNecessario()
        ) {
          return new Promise<{ default: T }>(() => {});
        }
        throw segundoErro;
      }
    }
  });
}
