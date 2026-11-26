// src/components/ModuloNaoContratado.tsx
import { Lock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Header } from './Header';
import { useAppContext } from '../context/AppContext';
import { CATALOGO_PERMISSOES } from '../utils/permissoes';
import type { ModuloPermissao } from '../types';

/** Tela exibida quando o módulo adicional não faz parte do plano do estabelecimento. */
export function ModuloNaoContratado({ modulo }: { modulo: ModuloPermissao }) {
  const navigate = useNavigate();
  const { garcomLogado } = useAppContext();
  const definicao = CATALOGO_PERMISSOES.find((m) => m.id === modulo);
  const isAdmin = garcomLogado?.cargo === 'admin';

  return (
    <div className="min-h-dvh bg-slate-50/50 font-sans text-slate-800 md:pl-18">
      <Header />
      <main className="flex items-center justify-center px-4 pt-28 pb-28 md:pt-32">
        <section className="w-full max-w-md bg-white border border-slate-200/80 rounded-3xl p-7 text-center shadow-xs animate-in fade-in zoom-in-95 duration-300">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-slate-50 border border-slate-200/80 text-slate-600 flex items-center justify-center">
            <Lock size={20} strokeWidth={1.8} />
          </div>
          <span className="inline-block mt-4 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-medium">
            Módulo adicional
          </span>
          <h2 className="mt-3 text-lg font-medium text-slate-900 tracking-tight">
            {definicao?.titulo ?? 'Módulo'}
          </h2>
          {definicao?.descricao && (
            <p className="mt-1.5 text-sm text-slate-500 leading-relaxed">{definicao.descricao}</p>
          )}
          <p className="mt-4 text-xs text-slate-400">
            {isAdmin
              ? 'Este módulo não está incluído no seu plano. Fale com o suporte para ativá-lo.'
              : 'Este módulo não está incluído no plano do estabelecimento. Fale com o administrador.'}
          </p>
          {isAdmin && (
            <button
              type="button"
              onClick={() => navigate('/admin/assinatura')}
              className="mt-5 h-10 px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-all active:scale-95 cursor-pointer"
            >
              Ver minha assinatura
            </button>
          )}
        </section>
      </main>
    </div>
  );
}
