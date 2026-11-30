// src/components/ProtectedRoute.tsx
import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAppContext } from '../context/AppContext';
import { SincronizandoPraia5D } from './SincronizandoPraia5D';

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const contexto = useAppContext();

  // Se o link de confirmação de e-mail do Supabase cair na rota raiz (/), preserva o hash e redireciona para /login
  const hashAtual = typeof window !== 'undefined' ? window.location.hash : '';
  const searchAtual = typeof window !== 'undefined' ? window.location.search : '';
  const veioDeConfirmacaoEmail =
    hashAtual.includes('type=signup') ||
    hashAtual.includes('access_token=') ||
    searchAtual.includes('confirmado=sucesso') ||
    searchAtual.includes('token_hash=');

  if (veioDeConfirmacaoEmail) {
    return <Navigate to={`/login?confirmado=sucesso${hashAtual}`} replace />;
  }

  if (!contexto) {
    return <SincronizandoPraia5D />;
  }

  if (contexto.carregandoContexto) {
    if (contexto.garcomLogado && contexto.verificarAcessoLiberado()) {
      return (
        <>
          {children}
          <SincronizandoPraia5D />
        </>
      );
    }
    return <SincronizandoPraia5D />;
  }

  if (!contexto.garcomLogado) {
    return <Navigate to="/login" replace />;
  }

  if (!contexto.verificarAcessoLiberado()) {
    return <Navigate to="/assinatura-pendente" replace />;
  }

  return <>{children}</>;
}
