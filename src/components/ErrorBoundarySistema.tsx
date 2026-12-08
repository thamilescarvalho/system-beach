// src/components/ErrorBoundarySistema.tsx
import { Component, type ErrorInfo, type ReactNode } from 'react';
import * as LucideIcons from '../utils/lucideIcons';
import {
  ehErroCarregamentoChunk,
  tentarReloadPorChunkSeNecessario
} from '../utils/carregamentoChunk';

interface ErrorBoundarySistemaProps {
  children: ReactNode;
  resetKey?: string;
}

interface ErrorBoundarySistemaState {
  temErro: boolean;
  mensagem: string;
  ehChunk: boolean;
}

export class ErrorBoundarySistema extends Component<
  ErrorBoundarySistemaProps,
  ErrorBoundarySistemaState
> {
  state: ErrorBoundarySistemaState = {
    temErro: false,
    mensagem: '',
    ehChunk: false
  };

  static getDerivedStateFromError(erro: Error): ErrorBoundarySistemaState {
    return {
      temErro: true,
      mensagem: erro?.message || 'Erro inesperado ao carregar a tela.',
      ehChunk: ehErroCarregamentoChunk(erro)
    };
  }

  componentDidUpdate(prevProps: ErrorBoundarySistemaProps): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.temErro) {
      this.setState({ temErro: false, mensagem: '', ehChunk: false });
    }
  }

  componentDidCatch(erro: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundarySistema]', erro, info.componentStack);
    if (ehErroCarregamentoChunk(erro)) {
      tentarReloadPorChunkSeNecessario();
    }
  }

  render(): ReactNode {
    if (!this.state.temErro) {
      return this.props.children;
    }

    const { ehChunk, mensagem } = this.state;

    return (
      <div className="min-h-dvh w-full bg-slate-50/70 flex items-center justify-center p-4 font-sans antialiased text-slate-800">
        <div className="w-full max-w-md rounded-3xl bg-white border border-slate-200/80 shadow-sm p-6 sm:p-7 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center mx-auto">
            {ehChunk ? (
              <LucideIcons.RefreshCw size={22} strokeWidth={1.9} />
            ) : (
              <LucideIcons.AlertCircle size={22} strokeWidth={1.9} />
            )}
          </div>

          <div className="space-y-1.5">
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 tracking-tight">
              {ehChunk ? 'Atualizando recursos da tela' : 'Não foi possível exibir esta tela'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
              {ehChunk
                ? 'Uma nova versão dos arquivos ou conexão oscilante interrompeu o carregamento desta tela.'
                : 'Ocorreu uma falha temporária ao processar os dados desta página.'}
            </p>
          </div>

          {!ehChunk && import.meta.env.DEV && mensagem && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl px-3 py-2 text-xs text-slate-600 font-mono break-words text-left">
              {mensagem}
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
            {!ehChunk ? (
              <button
                type="button"
                onClick={() => this.setState({ temErro: false, mensagem: '', ehChunk: false })}
                className="h-11 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors cursor-pointer sm:flex-1"
              >
                Tentar novamente
              </button>
            ) : (
              <button
                type="button"
                onClick={() => window.location.assign('/admin')}
                className="h-11 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium transition-colors cursor-pointer sm:flex-1"
              >
                Voltar para Gestão
              </button>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="h-11 px-4 rounded-2xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shadow-xs transition-all active:scale-95 cursor-pointer sm:flex-1"
            >
              <LucideIcons.RefreshCw size={14} />
              <span>Recarregar agora</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
