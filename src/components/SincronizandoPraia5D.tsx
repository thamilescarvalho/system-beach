// src/components/SincronizandoPraia5D.tsx
import { useEffect, useRef, useState } from 'react';

interface SincronizandoPraia5DProps {
  modo?: 'tela' | 'bloco' | 'flutuante';
}

function GuardaSol5DSlate() {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      className="w-11 h-11 text-slate-700"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* Halo orbital 5D */}
      <ellipse
        cx="32"
        cy="30"
        rx="22"
        ry="5.5"
        className="text-slate-300"
        stroke="currentColor"
        strokeWidth="0.9"
        strokeDasharray="3 3"
      />
      {/* Cúpula arqueada inspirada na logo do sistema */}
      <path
        d="M 11 31 C 14 14, 50 14, 53 31 Z"
        className="fill-slate-100/80 text-slate-700"
        stroke="currentColor"
        strokeWidth="2"
      />
      {/* Nervuras 5D da cúpula */}
      <path d="M 32 18 L 32 31" className="text-slate-500" stroke="currentColor" strokeWidth="1.4" />
      <path d="M 32 18 Q 22 22 21 31" className="text-slate-400" stroke="currentColor" strokeWidth="1.2" />
      <path d="M 32 18 Q 42 22 43 31" className="text-slate-400" stroke="currentColor" strokeWidth="1.2" />
      {/* Ponteira superior e haste com gancho */}
      <circle cx="32" cy="14.5" r="1.8" fill="currentColor" />
      <path d="M 32 31 L 32 47 C 32 51, 38 51, 38 47" stroke="currentColor" strokeWidth="2.1" />
    </svg>
  );
}

function CocoCanudo5DSlate() {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden="true"
      className="w-11 h-11 text-slate-700"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* Canudo dobrado listrado */}
      <path
        d="M 33 25 L 39 12 C 40 9.5, 43 8.5, 46 9 L 54 11"
        className="text-slate-600"
        stroke="currentColor"
        strokeWidth="2.3"
      />
      <path
        d="M 34.5 23 L 40 12.5 L 53 11.2"
        className="text-slate-300"
        stroke="currentColor"
        strokeWidth="0.9"
        strokeDasharray="2.5 2.5"
      />
      {/* Abertura superior concêntrica do coco */}
      <ellipse
        cx="31"
        cy="26"
        rx="12.5"
        ry="4.5"
        transform="rotate(-7 31 26)"
        className="fill-slate-100/80 text-slate-700"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <ellipse
        cx="31"
        cy="26"
        rx="8.5"
        ry="2.6"
        transform="rotate(-7 31 26)"
        className="text-slate-400"
        stroke="currentColor"
        strokeWidth="1"
      />
      {/* Corpo geodésico 5D */}
      <path
        d="M 18.5 27.5 C 14 38, 17 51.5, 28 54.5 C 37 56.5, 44 51, 46 42 C 47.5 34.5, 45 28.5, 43 24.5"
        className="fill-slate-100/75 text-slate-700"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path d="M 25 30.5 C 22 40, 23.5 49, 29.5 54.5" className="text-slate-400" stroke="currentColor" strokeWidth="1" />
      <path d="M 36.5 29.5 C 39 39, 38 48, 34 54" className="text-slate-400" stroke="currentColor" strokeWidth="1" />
      <path
        d="M 17 39 Q 31.5 44, 45.5 38"
        className="text-slate-400"
        stroke="currentColor"
        strokeWidth="0.9"
        strokeDasharray="2.5 2.5"
      />
    </svg>
  );
}

/**
 * Indicador vetorial 5D monocromático (Slate) sem texto:
 * Alterna estritamente um ícone por vez (Guarda-Sol da marca ⇄ Coco com Canudo)
 * girando em perspectiva 5D sobre a página atual levemente desfocada.
 */
export function SincronizandoPraia5D({ modo = 'tela' }: SincronizandoPraia5DProps) {
  const [indiceAtivo, setIndiceAtivo] = useState<0 | 1>(0);

  useEffect(() => {
    const intervalo = setInterval(() => {
      setIndiceAtivo((prev) => (prev === 0 ? 1 : 0));
    }, 1150);
    return () => clearInterval(intervalo);
  }, []);

  const emblema = (
    <div className="relative w-20 h-20 rounded-full bg-white/90 border border-slate-200/90 shadow-xl backdrop-blur-md flex items-center justify-center select-none">
      {/* Anel orbital sutil */}
      <svg
        viewBox="0 0 80 80"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full text-slate-300 animate-sync-anel-5d"
        fill="none"
      >
        <circle
          cx="40"
          cy="40"
          r="35"
          stroke="currentColor"
          strokeWidth="1.2"
          strokeDasharray="16 8 4 8"
        />
      </svg>

      {/* Apenas um elemento 5D montado por vez, revezando com giro em perspectiva */}
      <div key={indiceAtivo} className="w-11 h-11 flex items-center justify-center animate-sync-giro-5d">
        {indiceAtivo === 0 ? <GuardaSol5DSlate /> : <CocoCanudo5DSlate />}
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
      className="fixed inset-0 z-90 bg-slate-900/10 backdrop-blur-xs flex items-center justify-center p-4 pointer-events-none animate-in fade-in duration-200"
    >
      {emblema}
    </div>
  );
}

/**
 * Monitor leve global que exibe automaticamente o indicador flutuante 5D
 * apenas quando uma ação iniciada pelo usuário (clique em botão ou envio de formulário)
 * entra em carregamento e leva mais de 280ms para responder.
 */
export function MonitorSincronizacaoGlobal5D() {
  const [visivel, setVisivel] = useState(false);
  const timerExibirRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerJanelaRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timerSegurancaRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
        !botao.isConnected
          ? false
          : botao.disabled ||
            botao.getAttribute('aria-busy') === 'true' ||
            Boolean(botao.querySelector('.animate-spin'));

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
        if (!timerSegurancaRef.current) {
          timerSegurancaRef.current = setTimeout(limparTudo, 15000);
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

    return () => {
      limparTudo();
      document.removeEventListener('click', handleClick, true);
      document.removeEventListener('submit', handleSubmit, true);
    };
  }, []);

  if (!visivel) return null;
  return <SincronizandoPraia5D modo="flutuante" />;
}
