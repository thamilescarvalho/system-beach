// src/components/BannerComunicadoSaaS.tsx
// Card flutuante leve e não intrusivo para comunicados do Super Admin ao estabelecimento.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as LucideIcons from '../utils/lucideIcons';
import {
  EVENTO_COMUNICADOS_ATUALIZADOS,
  fecharComunicadoParaUsuario,
  listarComunicadosAtivosParaEmpresa,
  obterComunicadosFechados,
  type CategoriaComunicadoSaaS,
  type ComunicadoSaaS,
} from '../utils/comunicadosSaaS';

interface BannerComunicadoSaaSProps {
  empresaId?: string;
  usuarioId?: string;
  ocultarBannerFlutuante?: boolean;
}

const ESTILOS_CATEGORIA: Record<
  CategoriaComunicadoSaaS,
  {
    borda: string;
    iconeBg: string;
    rotulo: string;
    Icone: React.ElementType;
  }
> = {
  info: {
    borda: 'border-slate-200/90',
    iconeBg: 'bg-sky-50 text-sky-600 border-sky-200/70',
    rotulo: 'Informativo',
    Icone: LucideIcons.Info,
  },
  novidade: {
    borda: 'border-emerald-200/90',
    iconeBg: 'bg-emerald-50 text-emerald-600 border-emerald-200/70',
    rotulo: 'Novidade & Oferta',
    Icone: LucideIcons.Sparkles,
  },
  manutencao: {
    borda: 'border-amber-200/90',
    iconeBg: 'bg-amber-50 text-amber-700 border-amber-200/70',
    rotulo: 'Aviso Técnico',
    Icone: LucideIcons.AlertTriangle,
  },
  importante: {
    borda: 'border-rose-200/90',
    iconeBg: 'bg-rose-50 text-rose-600 border-rose-200/70',
    rotulo: 'Importante',
    Icone: LucideIcons.BellRing,
  },
};

export function BannerComunicadoSaaS({
  empresaId,
  usuarioId,
  ocultarBannerFlutuante = false,
}: BannerComunicadoSaaSProps) {
  const navigate = useNavigate();
  const [comunicados, setComunicados] = useState<ComunicadoSaaS[]>([]);
  const [fechados, setFechados] = useState<string[]>(() =>
    empresaId ? obterComunicadosFechados(empresaId, usuarioId) : []
  );

  useEffect(() => {
    if (!empresaId) return;
    let ativo = true;

    const carregar = async () => {
      const lista = await listarComunicadosAtivosParaEmpresa(empresaId);
      if (ativo) {
        setComunicados(lista);
        setFechados(obterComunicadosFechados(empresaId, usuarioId));
      }
    };

    void carregar();

    const aoAtualizar = () => {
      if (empresaId) {
        setFechados(obterComunicadosFechados(empresaId, usuarioId));
      }
    };

    window.addEventListener(EVENTO_COMUNICADOS_ATUALIZADOS, aoAtualizar);
    return () => {
      ativo = false;
      window.removeEventListener(EVENTO_COMUNICADOS_ATUALIZADOS, aoAtualizar);
    };
  }, [empresaId, usuarioId]);

  if (!empresaId || ocultarBannerFlutuante) return null;

  const visiveis = comunicados.filter((c) => !fechados.includes(c.id));
  if (visiveis.length === 0) return null;

  const atual = visiveis[0];
  const estilo = ESTILOS_CATEGORIA[atual.categoria] || ESTILOS_CATEGORIA.info;
  const Icone = estilo.Icone;

  const handleFechar = () => {
    fecharComunicadoParaUsuario(atual.id, empresaId, usuarioId);
    setFechados((prev) => (prev.includes(atual.id) ? prev : [...prev, atual.id]));
  };

  const handleAcao = () => {
    const link = atual.linkAcao;
    handleFechar();
    if (!link) return;
    if (link.startsWith('/')) {
      navigate(link);
    } else {
      window.open(link, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <aside
      aria-label="Comunicado da plataforma"
      className="fixed bottom-20 md:bottom-5 right-3 left-3 md:left-auto md:w-96 z-40 animate-in slide-in-from-bottom-4 fade-in duration-300"
    >
      <div
        className={`bg-white/95 backdrop-blur-md rounded-2xl border ${estilo.borda} shadow-lg p-3.5 sm:p-4 flex items-start gap-3`}
      >
        <div
          className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${estilo.iconeBg}`}
        >
          <Icone size={17} strokeWidth={2} />
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-2xs font-semibold uppercase tracking-wider text-slate-400">
              {estilo.rotulo}
              {visiveis.length > 1 ? ` · +${visiveis.length - 1}` : ''}
            </span>

            <button
              type="button"
              onClick={handleFechar}
              className="w-6 h-6 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              aria-label="Fechar comunicado"
              title="Marcar como lido e fechar"
            >
              <LucideIcons.X size={14} />
            </button>
          </div>

          <p className="text-xs sm:text-sm font-semibold text-slate-900 leading-snug">
            {atual.titulo}
          </p>
          <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
            {atual.mensagem}
          </p>

          <div className="pt-1.5 flex items-center justify-between gap-2">
            {atual.linkAcao ? (
              <button
                type="button"
                onClick={handleAcao}
                className="h-7 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
              >
                <span>{atual.textoBotaoAcao || 'Ver detalhes'}</span>
                <LucideIcons.ArrowRight size={12} />
              </button>
            ) : (
              <span />
            )}

            <button
              type="button"
              onClick={handleFechar}
              className="h-7 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-medium active:scale-95 transition-all cursor-pointer"
            >
              Entendi
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
