// src/components/ModuloNaoContratado.tsx
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as LucideIcons from '../utils/lucideIcons';
import { Header } from './Header';
import { useAppContext, NOME_PADRAO_SISTEMA } from '../context/AppContext';
import { CATALOGO_PERMISSOES } from '../utils/permissoes';
import {
  carregarConfiguracaoGlobalSaaS,
  obterConfiguracaoGlobalLocal
} from '../utils/configuracoesSaaS';
import type { ModuloPermissao } from '../types';

/** Ilustração vetorial 5D monocromática em estilo wireframe/RV para bloqueio de add-on. */
function IlustracaoWireframeModulo5D({ modulo }: { modulo: ModuloPermissao }) {
  if (modulo === 'qrcodes') {
    return (
      <div
        aria-hidden="true"
        className="mx-auto w-28 h-24 flex items-center justify-center text-slate-400 select-none"
      >
        <svg viewBox="0 0 140 112" className="w-full h-full" fill="none">
          <ellipse
            cx="70"
            cy="84"
            rx="50"
            ry="14"
            stroke="currentColor"
            strokeWidth="0.9"
            strokeDasharray="4 4"
            className="text-slate-300"
          />
          <ellipse
            cx="70"
            cy="84"
            rx="34"
            ry="9"
            stroke="currentColor"
            strokeWidth="0.8"
            className="text-emerald-600/40"
          />
          {/* Plaquinha QR isométrica 5D */}
          <path
            d="M 44 20 L 96 14 L 96 76 L 44 82 Z"
            stroke="currentColor"
            strokeWidth="1.3"
            className="text-slate-400"
          />
          <rect x="52" y="29" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.2" className="text-slate-500" />
          <rect x="74" y="27" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.2" className="text-slate-500" />
          <rect x="52" y="52" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.2" className="text-slate-500" />
          <path
            d="M 74 50 h 12 M 74 58 h 6 M 84 56 v 9"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            className="text-emerald-600"
          />
          <circle cx="96" cy="14" r="2.2" fill="currentColor" className="text-emerald-600" />
        </svg>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="mx-auto w-28 h-24 flex items-center justify-center text-slate-400 select-none"
    >
      <svg viewBox="0 0 140 112" className="w-full h-full" fill="none">
        {/* Anel orbital em perspectiva */}
        <ellipse
          cx="70"
          cy="78"
          rx="52"
          ry="16"
          stroke="currentColor"
          strokeWidth="0.9"
          strokeDasharray="4 4"
          className="text-slate-300"
        />
        <ellipse
          cx="70"
          cy="78"
          rx="36"
          ry="10"
          stroke="currentColor"
          strokeWidth="0.8"
          className="text-emerald-600/40"
        />

        {/* Cubo isométrico wireframe 5D */}
        <polygon
          points="70,16 104,34 104,70 70,88 36,70 36,34"
          stroke="currentColor"
          strokeWidth="1.2"
          className="text-slate-400"
        />
        <polyline
          points="36,34 70,52 104,34"
          stroke="currentColor"
          strokeWidth="1.1"
          className="text-slate-400"
        />
        <line
          x1="70"
          y1="52"
          x2="70"
          y2="88"
          stroke="currentColor"
          strokeWidth="1.1"
          className="text-slate-400"
        />
        {/* Linhas internas de profundidade RV */}
        <polyline
          points="36,70 70,52 104,70"
          stroke="currentColor"
          strokeWidth="0.8"
          strokeDasharray="3 3"
          className="text-slate-300"
        />
        <line
          x1="70"
          y1="16"
          x2="70"
          y2="52"
          stroke="currentColor"
          strokeWidth="0.8"
          strokeDasharray="3 3"
          className="text-slate-300"
        />

        {/* Pulso financeiro / nós de vértice */}
        <polyline
          points="48,60 60,48 70,54 84,38 92,42"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="text-emerald-600"
        />
        <circle cx="70" cy="16" r="2.2" fill="currentColor" className="text-slate-400" />
        <circle cx="104" cy="34" r="2" fill="currentColor" className="text-slate-400" />
        <circle cx="36" cy="34" r="2" fill="currentColor" className="text-slate-400" />
        <circle cx="84" cy="38" r="2.4" fill="currentColor" className="text-emerald-600" />
      </svg>
    </div>
  );
}

/** Tela exibida quando o módulo adicional não faz parte do plano do estabelecimento. */
export function ModuloNaoContratado({ modulo }: { modulo: ModuloPermissao }) {
  const navigate = useNavigate();
  const { garcomLogado, dadosEmpresa } = useAppContext();
  const [whatsappSuporte, setWhatsappSuporte] = useState<string>(
    () => obterConfiguracaoGlobalLocal().whatsappSuporte
  );

  useEffect(() => {
    let ativo = true;
    carregarConfiguracaoGlobalSaaS()
      .then((cfg) => {
        if (ativo && cfg.whatsappSuporte) {
          setWhatsappSuporte(cfg.whatsappSuporte);
        }
      })
      .catch(() => null);
    return () => {
      ativo = false;
    };
  }, []);

  const definicao = CATALOGO_PERMISSOES.find((m) => m.id === modulo);
  const beneficios = definicao?.beneficios ?? [];
  const isAdmin = garcomLogado?.cargo === 'admin';
  const nomeEmpresa = dadosEmpresa?.nome_fantasia || NOME_PADRAO_SISTEMA;

  const abrirWhatsappAtivacao = () => {
    const digitos = (whatsappSuporte || '5585920008349').replace(/\D/g, '');
    const numeroFinal = digitos.startsWith('55') ? digitos : `55${digitos}`;
    const nomeModulo = definicao?.titulo ?? 'Módulo Adicional';
    const msg = `Olá! Gostaria de saber mais sobre o módulo *${nomeModulo}* para o estabelecimento *${nomeEmpresa}*.`;
    window.open(
      `https://wa.me/${numeroFinal}?text=${encodeURIComponent(msg)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-slate-50/50 font-sans text-slate-800 md:pl-18">
      <Header />
      <main className="flex items-center justify-center px-4 pt-24 pb-28 md:pt-28">
        <section className="w-full max-w-md bg-white border border-slate-200/80 rounded-3xl p-6 sm:p-7 text-center shadow-sm animate-in fade-in zoom-in-95 duration-300">
          <IlustracaoWireframeModulo5D modulo={modulo} />

          <span className="inline-flex items-center gap-1.5 mt-2 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/70 text-emerald-700 text-[11px] font-medium">
            <LucideIcons.Lock size={11} strokeWidth={2.2} />
            Módulo adicional
          </span>

          <h2 className="mt-3 text-lg font-semibold text-slate-900 tracking-tight">
            {definicao?.titulo ?? 'Módulo'}
          </h2>

          {definicao?.descricao && (
            <p className="mt-1 text-xs sm:text-sm text-slate-500 leading-relaxed">
              {definicao.descricao}
            </p>
          )}

          {beneficios.length > 0 && (
            <ul className="mt-4 space-y-2 text-left bg-slate-50/80 border border-slate-200/70 rounded-2xl p-3.5">
              {beneficios.map((item) => (
                <li key={item} className="flex items-center gap-2.5 text-xs text-slate-600">
                  <span className="w-4 h-4 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
                    <LucideIcons.Check size={10} strokeWidth={2.8} />
                  </span>
                  <span className="leading-snug">{item}</span>
                </li>
              ))}
            </ul>
          )}

          {isAdmin ? (
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => navigate(`/admin/modulos?contratar=${modulo}`)}
                className="w-full h-11 px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition-all active:scale-95 cursor-pointer"
              >
                <LucideIcons.Zap size={14} className="text-emerald-400" />
                <span>Contratar e ativar agora</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('/admin/modulos')}
                className="w-full h-10 px-5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-medium transition-all active:scale-95 cursor-pointer"
              >
                Explorar todos os módulos
              </button>
              <button
                type="button"
                onClick={abrirWhatsappAtivacao}
                className="mt-1 text-[11px] font-medium text-slate-400 hover:text-emerald-700 inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
              >
                <LucideIcons.MessageCircle size={12} />
                <span>Falar no WhatsApp</span>
              </button>
            </div>
          ) : (
            <p className="mt-5 text-xs text-slate-400 leading-relaxed">
              Este módulo não está incluído no plano atual. Solicite ao administrador do estabelecimento para ativá-lo.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}
