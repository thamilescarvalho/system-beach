// src/utils/consentimentoCookies.ts

export const VERSAO_POLITICA_COOKIES = '2026-11';
export const STORAGE_CONSENTIMENTO_COOKIES_KEY = 'tsystem_consentimento_cookies_v1';
export const EVENTO_CONSENTIMENTO_COOKIES_ATUALIZADO = 'tsb-consentimento-cookies-atualizado';
export const EVENTO_ABRIR_PREFERENCIAS_COOKIES = 'tsb-abrir-preferencias-cookies';

export interface PreferenciasCookies {
  versao: string;
  essenciais: true;
  analiticos: boolean;
  preferencias: boolean;
  decididoEm: string;
  origem: 'home' | 'landing';
}

export function obterConsentimentoCookies(): PreferenciasCookies | null {
  if (typeof window === 'undefined') return null;
  try {
    const bruto = localStorage.getItem(STORAGE_CONSENTIMENTO_COOKIES_KEY);
    if (!bruto) return null;
    const parsed = JSON.parse(bruto) as Partial<PreferenciasCookies>;
    if (
      parsed.versao === VERSAO_POLITICA_COOKIES &&
      typeof parsed.analiticos === 'boolean' &&
      typeof parsed.preferencias === 'boolean' &&
      typeof parsed.decididoEm === 'string'
    ) {
      return {
        versao: parsed.versao,
        essenciais: true,
        analiticos: parsed.analiticos,
        preferencias: parsed.preferencias,
        decididoEm: parsed.decididoEm,
        origem: parsed.origem === 'home' ? 'home' : 'landing'
      };
    }
  } catch {
    // Ignora registro inválido ou bloqueado
  }
  return null;
}

export function salvarConsentimentoCookies(params: {
  analiticos: boolean;
  preferencias: boolean;
  origem: 'home' | 'landing';
}): PreferenciasCookies {
  const registro: PreferenciasCookies = {
    versao: VERSAO_POLITICA_COOKIES,
    essenciais: true,
    analiticos: params.analiticos,
    preferencias: params.preferencias,
    decididoEm: new Date().toISOString(),
    origem: params.origem
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_CONSENTIMENTO_COOKIES_KEY, JSON.stringify(registro));
    } catch {
      // Ignora erro de cota ou navegação privada restrita
    }

    try {
      const seguro = window.location.protocol === 'https:' ? '; Secure' : '';
      const valorCookie = `v=${VERSAO_POLITICA_COOKIES}&a=${params.analiticos ? 1 : 0}&p=${params.preferencias ? 1 : 0}`;
      document.cookie = `tsb_cookie_consent=${encodeURIComponent(valorCookie)}; Max-Age=15552000; Path=/; SameSite=Lax${seguro}`;
    } catch {
      // Ignora erro ao gravar cookie
    }

    window.dispatchEvent(
      new CustomEvent(EVENTO_CONSENTIMENTO_COOKIES_ATUALIZADO, { detail: registro })
    );
  }

  return registro;
}

export function solicitarAberturaPreferenciasCookies(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(EVENTO_ABRIR_PREFERENCIAS_COOKIES));
}
