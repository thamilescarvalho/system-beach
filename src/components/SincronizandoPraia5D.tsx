// src/components/SincronizandoPraia5D.tsx
import { useEffect, useRef, useState } from 'react';

interface SincronizandoPraia5DProps {
  modo?: 'tela' | 'bloco' | 'flutuante';
}

function GuardaSolSlate() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="w-7 h-7 text-slate-600"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 2v1" />
      <path d="M21 12a9 9 0 0 0-18 0Z" />
      <path d="M12 3c-2.6 2.3-4 5.5-4.2 9" />
      <path d="M12 3c2.6 2.3 4 5.5 4.2 9" />
      <path d="M12 12v7a2 2 0 0 0 4 0" />
    </svg>
  );
}

function CocoSlate() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="w-7 h-7 text-slate-600"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6.5 10.5C5.3 13.8 6.5 18.6 10.4 20.3a4.2 4.2 0 0 0 3.2 0c3.9-1.7 5.1-6.5 3.9-9.8" />
      <ellipse cx="12" cy="10.2" rx="5.5" ry="2" />
      <path d="M9.2 15c1.7.7 3.9.7 5.6 0" />
      <path d="M13.2 9.4 15.2 4.8a1.4 1.4 0 0 1 1.6-.8L19.5 4.5" />
    </svg>
  );
}

/**
 * Indicador vetorial 5D minimalista Slate (Guarda-Sol ⇄ Coco com Canudo)
 * com giro vertical de cima para baixo sobre fundo vidro embaçado translúcido.
 */
export function SincronizandoPraia5D({ modo = 'tela' }: SincronizandoPraia5DProps) {
  const [indiceAtivo, setIndiceAtivo] = useState<0 | 1>(0);

  useEffect(() => {
    const intervalo = setInterval(() => {
      setIndiceAtivo((prev) => (prev === 0 ? 1 : 0));
    }, 1300);
    return () => clearInterval(intervalo);
  }, []);

  const emblema = (
    <div className="relative w-18 h-18 rounded-full bg-white/95 border border-slate-200/90 shadow-lg backdrop-blur-md flex items-center justify-center select-none">
      {/* Anel giroscópico 5D sutil */}
      <svg
        viewBox="0 0 80 80"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full text-slate-300 animate-sync-anel-5d"
        fill="none"
      >
        <circle
          cx="40"
          cy="40"
          r="34"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeDasharray="16 10"
        />
      </svg>

      {/* Apenas um elemento 5D montado por vez, revezando com giro vertical 5D */}
      <div key={indiceAtivo} className="w-8 h-8 flex items-center justify-center animate-sync-giro-5d">
        {indiceAtivo === 0 ? <GuardaSolSlate /> : <CocoSlate />}
      </div>
    </div>
  );

  if (modo === 'bloco') {
    return (
      <div role="status" aria-live="polite" aria-label="Carregando" className="py-10 flex items-center justify-center">
        {emblema}
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Sincronizando"
      className="fixed inset-0 z-90 bg-white/45 backdrop-blur-md flex items-center justify-center p-4 pointer-events-none animate-in fade-in duration-200"
    >
      {emblema}
    </div>
  );
}

/**
 * Monitor leve global que exibe automaticamente o indicador flutuante 5D
 * apenas quando uma ação iniciada pelo usuário entra em carregamento real (spinner/aria-busy)
 * e leva mais de 280ms para responder, encerrando imediatamente se o elemento desmontar ou navegar.
 */
export function MonitorSincronizacaoGlobal5D() {
  const [visivel, setVisivel] = useState(false);
  const timerExibirRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerJanelaRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerSegurancaRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const intervalCheckRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const observerRef = useRef<MutationObserver | null>(null);

  useEffect(() => {
    const limparTudo = () => {
      if (timerExibirRef.current) {
        clearTimeout(timerExibirRef.current);
        timerExibirRef.current = null;
      }
      if (timerJanelaRef.current) {
        clearTimeout(timerJanelaRef.current);
        timerJanelaRef.current = null;
      }
      if (timerSegurancaRef.current) {
        clearTimeout(timerSegurancaRef.current);
        timerSegurancaRef.current = null;
      }
      if (intervalCheckRef.current) {
        clearInterval(intervalCheckRef.current);
        intervalCheckRef.current = null;
      }
      if (observerRef.current) {
        observerRef.current.disconnect();
        observerRef.current = null;
      }
      setVisivel(false);
    };

    const monitorarBotao = (botao: HTMLButtonElement) => {
      limparTudo();
      if (!botao || botao.disabled) return;

      const estaCarregando = () =>
        botao.isConnected &&
        (botao.getAttribute('aria-busy') === 'true' ||
          Boolean(botao.querySelector('.animate-spin')));

      const iniciarSeAtivo = () => {
        if (!estaCarregando()) return false;
        if (!timerExibirRef.current) {
          timerExibirRef.current = setTimeout(() => {
            if (estaCarregando()) {
              setVisivel(true);
            } else {
              limparTudo();
            }
          }, 280);
        }
        if (!intervalCheckRef.current) {
          intervalCheckRef.current = setInterval(() => {
            if (!botao.isConnected || !estaCarregando()) {
              limparTudo();
            }
          }, 160);
        }
        if (!timerSegurancaRef.current) {
          timerSegurancaRef.current = setTimeout(limparTudo, 8000);
        }
        return true;
      };

      const observer = new MutationObserver(() => {
        if (!botao.isConnected || !estaCarregando()) {
          limparTudo();
        } else {
          iniciarSeAtivo();
        }
      });

      observer.observe(botao, {
        attributes: true,
        attributeFilter: ['disabled', 'aria-busy', 'class'],
        childList: true,
        subtree: true
      });
      observerRef.current = observer;

      timerJanelaRef.current = setTimeout(() => {
        if (!estaCarregando()) {
          limparTudo();
        }
      }, 400);

      requestAnimationFrame(() => {
        if (!iniciarSeAtivo() && !botao.isConnected) {
          limparTudo();
        }
      });
    };

    const handleClick = (e: MouseEvent) => {
      if (!e.isTrusted) return;
      const alvo = e.target as HTMLElement | null;
      const botao = alvo?.closest('button');
      if (botao instanceof HTMLButtonElement && !botao.disabled) {
        monitorarBotao(botao);
      }
    };

    const handleSubmit = (e: SubmitEvent) => {
      if (!e.isTrusted) return;
      const form = e.target as HTMLFormElement | null;
      const submitter =
        e.submitter instanceof HTMLButtonElement
          ? e.submitter
          : form?.querySelector<HTMLButtonElement>('button[type="submit"]');
      if (submitter && !submitter.disabled) {
        monitorarBotao(submitter);
      }
    };

    document.addEventListener('click', handleClick, true);
    document.addEventListener('submit', handleSubmit, true);
    window.addEventListener('popstate', limparTudo);

    return () => {
      limparTudo();
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('submit', handleSubmit, true);
      window.removeEventListener('popstate', limparTudo);
    };
  }, []);

  if (!visivel) return null;
  return <SincronizandoPraia5D modo="flutuante" />;
}
