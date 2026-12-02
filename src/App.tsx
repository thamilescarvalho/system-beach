// src/App.tsx
import { lazy, Suspense, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Analytics } from '@vercel/analytics/react';

import { AppProvider } from './context/AppProvider';
import { useAppContext } from './context/AppContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { ConexaoStatus } from './components/ConexaoStatus';
import { ModuloNaoContratado } from './components/ModuloNaoContratado';
import { MonitorSincronizacaoGlobal5D, SincronizandoPraia5D } from './components/SincronizandoPraia5D';
import type { ModuloPermissao } from './types';
import {
  obterPrimeiraRotaPermitida,
  temAlgumaPermissaoGestao,
  temPermissaoModulo
} from './utils/permissoes';
import {
  EVENTO_CONSENTIMENTO_COOKIES_ATUALIZADO,
  obterConsentimentoCookies
} from './utils/consentimentoCookies';

// Páginas carregadas sob demanda (Code Splitting para internet móvel/oscilante)
const LandingPage = lazy(() => import('./pages/LandingPage').then(m => ({ default: m.LandingPage })));
const SuperAdminDashboard = lazy(() => import('./pages/SuperAdminDashboard').then(m => ({ default: m.SuperAdminDashboard })));
const Cadastro = lazy(() => import('./pages/Cadastro').then(m => ({ default: m.Cadastro })));
const Home = lazy(() => import('./pages/Home').then(m => ({ default: m.Home })));
const MesasGarcom = lazy(() => import('./pages/MesasGarcom').then(m => ({ default: m.MesasGarcom })));
const Comanda = lazy(() => import('./pages/Comanda').then(m => ({ default: m.Comanda })));
const Painel = lazy(() => import('./pages/Painel').then(m => ({ default: m.Painel })));
const Admin = lazy(() => import('./pages/Admin').then(m => ({ default: m.Admin })));
const Login = lazy(() => import('./pages/Login').then(m => ({ default: m.Login })));
const AdminUsuarios = lazy(() => import('./pages/AdminUsuarios').then(m => ({ default: m.AdminUsuarios })));
const AdminFinanceiro = lazy(() => import('./pages/AdminFinanceiro').then(m => ({ default: m.AdminFinanceiro })));
const AdminFinanceiroMetricas = lazy(() => import('./pages/AdminFinanceiroMetricas').then(m => ({ default: m.AdminFinanceiroMetricas })));
const AdminImpressora = lazy(() => import('./pages/AdminImpressora').then(m => ({ default: m.AdminImpressora })));
const AdminAssinatura = lazy(() => import('./pages/AdminAssinatura').then(m => ({ default: m.AdminAssinatura })));
const AdminAssinaturaRenovar = lazy(() => import('./pages/AdminAssinaturaRenovar').then(m => ({ default: m.AdminAssinaturaRenovar })));
const AdminQrCodes = lazy(() => import('./pages/AdminQrCodes').then(m => ({ default: m.AdminQrCodes })));
const CardapioCliente = lazy(() => import('./pages/CardapioCliente').then(m => ({ default: m.CardapioCliente })));
const Estoque = lazy(() => import('./pages/Estoque').then(m => ({ default: m.Estoque })));
const Cozinha = lazy(() => import('./pages/Cozinha').then(m => ({ default: m.Cozinha })));
const AssinaturaPendente = lazy(() => import('./pages/AssinaturaPendente').then(m => ({ default: m.AssinaturaPendente })));
const MeuPerfil = lazy(() => import('./pages/MeuPerfil').then(m => ({ default: m.MeuPerfil })));

function CarregandoTela() {
  return <SincronizandoPraia5D />;
}

function ModuloRoute({ modulo, children }: { modulo: ModuloPermissao; children: ReactNode }) {
  const contexto = useAppContext();
  if (!temPermissaoModulo(contexto.garcomLogado, modulo)) {
    const destino = obterPrimeiraRotaPermitida(contexto.garcomLogado);
    return <Navigate to={destino} replace />;
  }
  if (!contexto.moduloContratado(modulo)) {
    return <ModuloNaoContratado modulo={modulo} />;
  }
  return <>{children}</>;
}

function GestaoRoute({ children }: { children: ReactNode }) {
  const contexto = useAppContext();
  const cargo = contexto.garcomLogado?.cargo;
  const podeEntrar =
    cargo === 'admin' ||
    cargo === 'super_admin' ||
    temAlgumaPermissaoGestao(contexto.garcomLogado);

  if (!podeEntrar) {
    return <Navigate to={obterPrimeiraRotaPermitida(contexto.garcomLogado)} replace />;
  }
  return <>{children}</>;
}

function QrCodesRoute({ children }: { children: ReactNode }) {
  const contexto = useAppContext();
  const cargo = contexto.garcomLogado?.cargo;
  const podeEntrar =
    cargo === 'admin' ||
    cargo === 'super_admin' ||
    temPermissaoModulo(contexto.garcomLogado, 'mesas') ||
    temPermissaoModulo(contexto.garcomLogado, 'configuracoes');

  if (!podeEntrar) {
    return <Navigate to={obterPrimeiraRotaPermitida(contexto.garcomLogado)} replace />;
  }
  return <>{children}</>;
}

function SuperAdminRoute({ children }: { children: ReactNode }) {
  const contexto = useAppContext();

  if (contexto.carregandoContexto) {
    if (contexto.garcomLogado?.cargo === 'super_admin') {
      return (
        <>
          {children}
          <SincronizandoPraia5D />
        </>
      );
    }
    return <SincronizandoPraia5D />;
  }

  if (!contexto.garcomLogado || contexto.garcomLogado.cargo !== 'super_admin') {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function AuthRoute({ children }: { children: ReactNode }) {
  const contexto = useAppContext();

  if (contexto.carregandoContexto) {
    if (contexto.garcomLogado) {
      return (
        <>
          {children}
          <SincronizandoPraia5D />
        </>
      );
    }
    return <SincronizandoPraia5D />;
  }

  if (!contexto.garcomLogado) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RootRoute() {
  const contexto = useAppContext();

  // Preserva recuperação de senha e confirmação de e-mail do Supabase
  const hashAtual = typeof window !== 'undefined' ? window.location.hash : '';
  const searchAtual = typeof window !== 'undefined' ? window.location.search : '';
  const veioDeRecuperacaoSenha =
    hashAtual.includes('type=recovery') ||
    searchAtual.includes('type=recovery') ||
    searchAtual.includes('modo=redefinir-senha');

  if (veioDeRecuperacaoSenha) {
    const queryExtra = searchAtual ? `${searchAtual}&modo=redefinir-senha` : '?modo=redefinir-senha';
    return <Navigate to={`/login${queryExtra}${hashAtual}`} replace />;
  }

  const veioDeConfirmacaoEmail =
    hashAtual.includes('type=signup') ||
    hashAtual.includes('access_token=') ||
    searchAtual.includes('confirmado=sucesso') ||
    searchAtual.includes('token_hash=');

  if (veioDeConfirmacaoEmail) {
    return <Navigate to={`/login?confirmado=sucesso${hashAtual}`} replace />;
  }

  if (contexto.carregandoContexto) {
    return <SincronizandoPraia5D />;
  }

  // Visitantes não autenticados veem a Landing Page comercial
  if (!contexto.garcomLogado) {
    return <LandingPage />;
  }

  return (
    <ProtectedRoute>
      <Home />
    </ProtectedRoute>
  );
}

export function App() {
  const [analyticsPermitido, setAnalyticsPermitido] = useState<boolean>(
    () => Boolean(obterConsentimentoCookies()?.analiticos)
  );

  useEffect(() => {
    const atualizarAnalytics = () => {
      setAnalyticsPermitido(Boolean(obterConsentimentoCookies()?.analiticos));
    };

    window.addEventListener(EVENTO_CONSENTIMENTO_COOKIES_ATUALIZADO, atualizarAnalytics);
    window.addEventListener('storage', atualizarAnalytics);
    return () => {
      window.removeEventListener(EVENTO_CONSENTIMENTO_COOKIES_ATUALIZADO, atualizarAnalytics);
      window.removeEventListener('storage', atualizarAnalytics);
    };
  }, []);

  return (
    <AppProvider>
      <ConexaoStatus />
      <MonitorSincronizacaoGlobal5D />
      <BrowserRouter>
        <Suspense fallback={<CarregandoTela />}>
          <Routes>
          {/* ROTAS PÚBLICAS */}
          <Route path="/landing" element={<LandingPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/cadastro" element={<Cadastro />} />
          <Route path="/m/:token" element={<CardapioCliente />} />
          <Route path="/cardapio/:token" element={<CardapioCliente />} />

          {/* TELA DE PENDÊNCIA (Requer login, mas não requer licença ativa) */}
          <Route path="/assinatura-pendente" element={
            <AuthRoute>
              <AssinaturaPendente />
            </AuthRoute>
          } />

          {/* ROTAS DE OPERAÇÃO (Requer login, licença ativa e permissão do módulo) */}
          <Route path="/" element={<RootRoute />} />
          <Route path="/mesas" element={<ProtectedRoute><ModuloRoute modulo="mesas"><MesasGarcom /></ModuloRoute></ProtectedRoute>} />
          <Route path="/comanda/:idMesa" element={<ProtectedRoute><ModuloRoute modulo="mesas"><Comanda /></ModuloRoute></ProtectedRoute>} />
          <Route path="/painel" element={<ProtectedRoute><ModuloRoute modulo="caixa"><Painel /></ModuloRoute></ProtectedRoute>} />
          <Route path="/cozinha" element={<ProtectedRoute><ModuloRoute modulo="cozinha"><Cozinha /></ModuloRoute></ProtectedRoute>} />
          <Route path="/perfil" element={<ProtectedRoute><MeuPerfil /></ProtectedRoute>} />
          <Route path="/admin/perfil" element={<ProtectedRoute><MeuPerfil /></ProtectedRoute>} />

          {/* ROTA MASTER (Blindada exclusivamente para Super Admin no roteador) */}
          <Route path="/master" element={
            <SuperAdminRoute>
              <SuperAdminDashboard />
            </SuperAdminRoute>
          } />

          {/* ROTAS DE ADMINISTRAÇÃO & GESTÃO GRANULAR */}
          <Route path="/admin" element={
            <ProtectedRoute><GestaoRoute><Admin /></GestaoRoute></ProtectedRoute>
          } />
          <Route path="/admin/financeiro" element={
            <ProtectedRoute><ModuloRoute modulo="financeiro"><AdminFinanceiro /></ModuloRoute></ProtectedRoute>
          } />
          <Route path="/admin/financeiro/metricas" element={
            <ProtectedRoute><ModuloRoute modulo="financeiro"><AdminFinanceiroMetricas /></ModuloRoute></ProtectedRoute>
          } />
          <Route path="/admin/equipe" element={
            <ProtectedRoute><ModuloRoute modulo="equipe"><AdminUsuarios /></ModuloRoute></ProtectedRoute>
          } />
          <Route path="/admin/estoque" element={
            <ProtectedRoute><ModuloRoute modulo="estoque"><Estoque /></ModuloRoute></ProtectedRoute>
          } />
          <Route path="/admin/impressora" element={
            <ProtectedRoute><ModuloRoute modulo="configuracoes"><AdminImpressora /></ModuloRoute></ProtectedRoute>
          } />
          <Route path="/admin/qrcodes" element={
            <ProtectedRoute><QrCodesRoute><AdminQrCodes /></QrCodesRoute></ProtectedRoute>
          } />
          <Route path="/admin/assinatura" element={
            <ProtectedRoute><ModuloRoute modulo="configuracoes"><AdminAssinatura /></ModuloRoute></ProtectedRoute>
          } />
          <Route path="/admin/assinatura/renovar" element={
            <ProtectedRoute><ModuloRoute modulo="configuracoes"><AdminAssinaturaRenovar /></ModuloRoute></ProtectedRoute>
          } />

          {/* FALLBACK */}
          <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
      {analyticsPermitido && <Analytics />}
    </AppProvider>
  );
}

export default App;
