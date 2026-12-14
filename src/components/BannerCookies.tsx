// src/components/BannerCookies.tsx
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import * as LucideIcons from '../utils/lucideIcons';
import {
  EVENTO_ABRIR_PREFERENCIAS_COOKIES,
  EVENTO_CONSENTIMENTO_COOKIES_ATUALIZADO,
  obterConsentimentoCookies,
  salvarConsentimentoCookies,
  type PreferenciasCookies
} from '../utils/consentimentoCookies';

interface BannerCookiesProps {
  origem: 'home' | 'landing';
}

interface SwitchToggleProps {
  id: string;
  label: string;
  checked: boolean;
  onChange: (novoValor: boolean) => void;
}

function SwitchToggle({ id, label, checked, onChange }: SwitchToggleProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 cursor-pointer ${
        checked ? 'bg-emerald-600 border-emerald-600' : 'bg-slate-200 border-slate-300'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform duration-200 ${
          checked ? 'translate-x-5' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

/**
 * Captação e central de preferências de cookies (LGPD),
 * com visual nativo do T-System Beach e tipografia sans.
 */
export function BannerCookies({ origem }: BannerCookiesProps) {
  const [consentimento, setConsentimento] = useState<PreferenciasCookies | null>(() =>
    obterConsentimentoCookies()
  );
  const [modalAberto, setModalAberto] = useState<boolean>(false);
  const [analiticosAtivos, setAnaliticosAtivos] = useState<boolean>(
    () => obterConsentimentoCookies()?.analiticos ?? true
  );
  const [preferenciasAtivas, setPreferenciasAtivas] = useState<boolean>(
    () => obterConsentimentoCookies()?.preferencias ?? true
  );

  // Sincroniza decisões entre abas ou páginas (Landing <-> Home)
  useEffect(() => {
    const sincronizarConsentimento = () => {
      const salvo = obterConsentimentoCookies();
      setConsentimento(salvo);
      if (salvo) {
        setAnaliticosAtivos(salvo.analiticos);
        setPreferenciasAtivas(salvo.preferencias);
      }
    };

    const abrirPreferencias = () => {
      const salvo = obterConsentimentoCookies();
      if (salvo) {
        setAnaliticosAtivos(salvo.analiticos);
        setPreferenciasAtivas(salvo.preferencias);
      }
      setModalAberto(true);
    };

    window.addEventListener(EVENTO_CONSENTIMENTO_COOKIES_ATUALIZADO, sincronizarConsentimento);
    window.addEventListener('storage', sincronizarConsentimento);
    window.addEventListener(EVENTO_ABRIR_PREFERENCIAS_COOKIES, abrirPreferencias);

    return () => {
      window.removeEventListener(EVENTO_CONSENTIMENTO_COOKIES_ATUALIZADO, sincronizarConsentimento);
      window.removeEventListener('storage', sincronizarConsentimento);
      window.removeEventListener(EVENTO_ABRIR_PREFERENCIAS_COOKIES, abrirPreferencias);
    };
  }, []);

  useEffect(() => {
    if (!modalAberto) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalAberto(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [modalAberto]);

  const registrarEscolha = (analiticos: boolean, preferencias: boolean) => {
    const salvo = salvarConsentimentoCookies({
      analiticos,
      preferencias,
      origem
    });
    setConsentimento(salvo);
    setAnaliticosAtivos(salvo.analiticos);
    setPreferenciasAtivas(salvo.preferencias);
    setModalAberto(false);
  };

  // Posicionamento seguro: na Home mobile fica acima da barra inferior; no desktop ocupa a largura horizontal
  const classePosicaoBanner =
    origem === 'home'
      ? 'fixed bottom-safe-20 left-3.5 right-3.5 md:bottom-5 md:left-22 md:right-6 z-40'
      : 'fixed bottom-safe-4 left-3.5 right-3.5 md:bottom-5 md:left-6 md:right-6 z-60';

  return (
    <>
      {!consentimento && !modalAberto && (
        <aside
          aria-label="Aviso de cookies e privacidade"
          className={`${classePosicaoBanner} font-sans animate-in fade-in slide-in-from-bottom-4 duration-300`}
        >
          <div className="w-full rounded-3xl md:rounded-2xl bg-white/55 backdrop-blur-2xl backdrop-saturate-150 border border-white/60 ring-1 ring-slate-900/10 shadow-[0_12px_40px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.75)] p-4 sm:p-5 md:px-6 md:py-3.5 flex flex-col md:flex-row md:items-center md:justify-between gap-3.5 md:gap-6">
            <div className="flex items-start md:items-center gap-3 min-w-0 flex-1">
              <div className="w-9 h-9 rounded-2xl bg-emerald-50/70 backdrop-blur-sm border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0">
                <LucideIcons.Cookie size={18} strokeWidth={2} />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between md:justify-start gap-2">
                  <h2 className="text-xs sm:text-sm font-bold text-slate-900 tracking-tight font-sans">
                    Privacidade & Cookies
                  </h2>
                  <span className="px-2 py-0.5 rounded-full bg-white/60 border border-slate-300/60 text-2xs font-semibold uppercase tracking-wider text-slate-700 shrink-0">
                    LGPD
                  </span>
                </div>
                <p className="text-xs text-slate-700 leading-relaxed mt-1 md:mt-0.5 font-sans">
                  Utilizamos cookies essenciais para segurança e funcionamento do sistema, além de
                  cookies opcionais de desempenho e preferências. Você pode aceitar todos ou ajustar
                  suas escolhas.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:items-center sm:justify-between md:justify-end gap-2 pt-0.5 md:pt-0 shrink-0">
              <button
                type="button"
                onClick={() => setModalAberto(true)}
                className="col-span-2 sm:col-span-1 sm:order-1 h-9 px-3.5 rounded-full bg-transparent hover:bg-white/60 text-slate-700 hover:text-slate-950 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap font-sans"
              >
                <LucideIcons.SlidersHorizontal size={13} className="shrink-0" />
                <span>Personalizar</span>
              </button>

              <div className="col-span-2 sm:order-2 grid grid-cols-2 sm:flex sm:items-center gap-2">
                <button
                  type="button"
                  onClick={() => registrarEscolha(false, false)}
                  className="h-9 px-3.5 rounded-full bg-white/65 hover:bg-white/90 backdrop-blur-sm border border-slate-300/70 text-slate-800 text-xs font-semibold transition-colors active:scale-95 cursor-pointer whitespace-nowrap font-sans"
                >
                  Apenas essenciais
                </button>

                <button
                  type="button"
                  onClick={() => registrarEscolha(true, true)}
                  className="h-9 px-4 rounded-full bg-slate-900/90 hover:bg-slate-900 text-white text-xs font-semibold shadow-sm transition-all active:scale-95 cursor-pointer whitespace-nowrap font-sans"
                >
                  Aceitar todos
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}

      {/* MODAL DE PERSONALIZAÇÃO DE COOKIES */}
      {modalAberto &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-preferencias-cookies"
            onClick={() => setModalAberto(false)}
            className="fixed inset-0 z-70 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 font-sans animate-in fade-in duration-200"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md sm:max-w-lg md:max-w-xl max-h-[85dvh] flex flex-col rounded-3xl bg-white border border-slate-200 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200"
            >
            <div className="flex items-start justify-between gap-3 px-4 sm:px-6 pt-4 pb-3 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0">
                  <LucideIcons.ShieldCheck size={18} strokeWidth={2} />
                </div>
                <div className="min-w-0">
                  <span className="text-2xs font-bold uppercase tracking-widest text-emerald-700 block">
                    LGPD • Lei nº 13.709/2018
                  </span>
                  <h3
                    id="titulo-preferencias-cookies"
                    className="text-base font-bold text-slate-900 mt-0.5 font-sans"
                  >
                    Preferências de Cookies
                  </h3>
                </div>
              </div>

              <button
                type="button"
                aria-label="Fechar preferências de cookies"
                onClick={() => setModalAberto(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <LucideIcons.X size={15} />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 space-y-3 text-xs text-slate-600 font-sans">
              <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200/70 flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <strong className="block text-emerald-950 font-semibold">
                    Cookies essenciais
                  </strong>
                  <p className="leading-relaxed">
                    Necessários para autenticação segura, proteção contra fraudes, sessão ativa e
                    navegação nas telas do sistema.
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 border border-emerald-200 text-emerald-800 text-2xs font-bold uppercase tracking-wider shrink-0">
                  Sempre ativo
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-start justify-between gap-3">
                  <label htmlFor="toggle-cookies-analiticos" className="space-y-1 min-w-0 cursor-pointer">
                    <strong className="block text-slate-900 font-semibold">
                      Desempenho e métricas
                    </strong>
                    <p className="leading-relaxed">
                      Medem tempo de carregamento e estabilidade de forma agregada e anônima.
                    </p>
                  </label>
                  <SwitchToggle
                    id="toggle-cookies-analiticos"
                    label="Cookies de desempenho e métricas"
                    checked={analiticosAtivos}
                    onChange={setAnaliticosAtivos}
                  />
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex items-start justify-between gap-3">
                  <label
                    htmlFor="toggle-cookies-preferencias"
                    className="space-y-1 min-w-0 cursor-pointer"
                  >
                    <strong className="block text-slate-900 font-semibold">
                      Preferências de uso
                    </strong>
                    <p className="leading-relaxed">
                      Memorizam escolhas de visualização, filtros operacionais e interface.
                    </p>
                  </label>
                  <SwitchToggle
                    id="toggle-cookies-preferencias"
                    label="Cookies de preferências de uso"
                    checked={preferenciasAtivas}
                    onChange={setPreferenciasAtivas}
                  />
                </div>
              </div>
            </div>

            <div className="px-4 sm:px-6 py-3.5 border-t border-slate-100 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2 font-sans shrink-0">
              <button
                type="button"
                onClick={() => registrarEscolha(false, false)}
                className="h-9 px-4 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
              >
                Apenas essenciais
              </button>

              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
                <button
                  type="button"
                  onClick={() => registrarEscolha(analiticosAtivos, preferenciasAtivas)}
                  className="h-9 px-4 rounded-full bg-white hover:bg-slate-50 border border-slate-200 text-slate-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  Salvar preferências
                </button>
                <button
                  type="button"
                  onClick={() => registrarEscolha(true, true)}
                  className="h-9 px-5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LucideIcons.Check size={13} />
                  Aceitar todos
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
        )}
    </>
  );
}
