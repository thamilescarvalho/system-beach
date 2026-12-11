// src/App.tsx
import { Suspense, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Analytics } from '@vercel/analytics/react';

import { AppProvider } from './context/AppProvider';
import { useAppContext } from './context/AppContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { ConexaoStatus } from './components/ConexaoStatus';
import { ModuloNaoContratado } from './components/ModuloNaoContratado';
import { ErrorBoundarySistema } from './components/ErrorBoundarySistema';
import { MonitorSincronizacaoGlobal5D, SincronizandoPraia5D } from './components/SincronizandoPraia5D';
import { lazyComRetry } from './utils/carregamentoChunk';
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
import {
  detectarPayloadSuspeito,
  registrarAlertaSegurancaSaaS,
  registrarEventoFunilSaaS
} from './utils/telemetriaSaaS';

// Páginas carregadas sob demanda (Code Splitting com retry automático para internet móvel/HMR)
const importarLandingPage = () => import('./pages/LandingPage');
// Na página inicial, baixa o chunk da Landing em paralelo à checagem de sessão (reduz o LCP)
if (typeof window !== 'undefined' && ['/', '/landing'].includes(window.location.pathname)) {
  void importarLandingPage().catch(() => undefined);
}
const LandingPage = lazyComRetry(() => importarLandingPage().then(m => ({ default: m.LandingPage })));
const SuperAdminDashboard = lazyComRetry(() => import('./pages/SuperAdminDashboard').then(m => ({ default: m.SuperAdminDashboard })));
const Cadastro = lazyComRetry(() => import('./pages/Cadastro').then(m => ({ default: m.Cadastro })));
const Home = lazyComRetry(() => import('./pages/Home').then(m => ({ default: m.Home })));
const MesasGarcom = lazyComRetry(() => import('./pages/MesasGarcom').then(m => ({ default: m.MesasGarcom })));
const Comanda = lazyComRetry(() => import('./pages/Comanda').then(m => ({ default: m.Comanda })));
const Painel = lazyComRetry(() => import('./pages/Painel').then(m => ({ default: m.Painel })));
const Admin = lazyComRetry(() => import('./pages/Admin').then(m => ({ default: m.Admin })));
const Login = lazyComRetry(() => import('./pages/Login').then(m => ({ default: m.Login })));
const AdminUsuarios = lazyComRetry(() => import('./pages/AdminUsuarios').then(m => ({ default: m.AdminUsuarios })));
const AdminFinanceiro = lazyComRetry(() => import('./pages/AdminFinanceiro').then(m => ({ default: m.AdminFinanceiro })));
const AdminFinanceiroMetricas = lazyComRetry(() => import('./pages/AdminFinanceiroMetricas').then(m => ({ default: m.AdminFinanceiroMetricas })));
const AdminImpressora = lazyComRetry(() => import('./pages/AdminImpressora').then(m => ({ default: m.AdminImpressora })));
const AdminAssinatura = lazyComRetry(() => import('./pages/AdminAssinatura').then(m => ({ default: m.AdminAssinatura })));
const AdminAssinaturaRenovar = lazyComRetry(() => import('./pages/AdminAssinaturaRenovar').then(m => ({ default: m.AdminAssinaturaRenovar })));
const AdminModulos = lazyComRetry(() => import('./pages/AdminModulos').then(m => ({ default: m.AdminModulos })));
const AdminQrCodes = lazyComRetry(() => import('./pages/AdminQrCodes').then(m => ({ default: m.AdminQrCodes })));
const CardapioCliente = lazyComRetry(() => import('./pages/CardapioCliente').then(m => ({ default: m.CardapioCliente })));
const Estoque = lazyComRetry(() => import('./pages/Estoque').then(m => ({ default: m.Estoque })));
const Cozinha = lazyComRetry(() => import('./pages/Cozinha').then(m => ({ default: m.Cozinha })));
const AssinaturaPendente = lazyComRetry(() => import('./pages/AssinaturaPendente').then(m => ({ default: m.AssinaturaPendente })));
const MeuPerfil = lazyComRetry(() => import('./pages/MeuPerfil').then(m => ({ default: m.MeuPerfil })));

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

function SuperAdminRoute({ children }: { children: ReactNode }) {
  const contexto = useAppContext();

  if (contexto.garcomLogado?.cargo === 'super_admin') {
    return <>{children}</>;
  }

  if (contexto.carregandoContexto) {
    return <SincronizandoPraia5D />;
  }

  return <Navigate to="/login" replace />;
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

function ConteudoRotasComBoundary() {
  const location = useLocation();
  const contexto = useAppContext();

  // Telemetria leve de visitas públicas, cliques comerciais e detecção de tentativas suspeitas
  useEffect(() => {
    const path = location.pathname;
    const urlCompleta = `${path}${location.search || ''}`;
    const payloadSuspeito = detectarPayloadSuspeito(urlCompleta);
    if (payloadSuspeito) {
      registrarAlertaSegurancaSaaS({
        tipo: 'payload_suspeito',
        severidade: 'alta',
        rota: path,
        detalhe: `${payloadSuspeito} detectado na URL`
      });
    }

    if (path === '/master' && !contexto.carregandoContexto && contexto.garcomLogado && contexto.garcomLogado.cargo !== 'super_admin') {
      registrarAlertaSegurancaSaaS({
        tipo: 'acesso_negado_master',
        severidade: 'alta',
        rota: '/master',
        identificador: contexto.garcomLogado.email,
        detalhe: 'Tentativa não autorizada de acesso à rota exclusiva /master'
      });
    }

    if ((path === '/' && !contexto.carregandoContexto && !contexto.garcomLogado) || path === '/landing') {
      registrarEventoFunilSaaS('visita_landing', { unicoNaSessao: true });
    } else if (path === '/login') {
      registrarEventoFunilSaaS('visita_login', { unicoNaSessao: true });
    } else if (path === '/cadastro') {
      registrarEventoFunilSaaS('visita_cadastro', { unicoNaSessao: true });
    } else if (path === '/assinatura-pendente' || path === '/admin/assinatura/renovar') {
      registrarEventoFunilSaaS('visita_pagamento', { unicoNaSessao: true });
    }
  }, [location.pathname, location.search, contexto.carregandoContexto, contexto.garcomLogado]);

  useEffect(() => {
    const aoClicar = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const elemento = target.closest('a, button');
      if (!elemento) return;

      const href = (elemento.getAttribute('href') || '').toLowerCase();
      const texto = `${elemento.textContent || ''} ${elemento.getAttribute('aria-label') || ''}`.toLowerCase();

      if (href.includes('wa.me') || href.includes('whatsapp.com') || texto.includes('whatsapp') || texto.includes('entrar em contato')) {
        registrarEventoFunilSaaS('clique_contato');
        return;
      }

      if (
        href === '/cadastro' ||
        href.endsWith('/cadastro') ||
        ((location.pathname === '/' || location.pathname === '/landing' || location.pathname === '/login') &&
          (texto.includes('criar conta') || texto.includes('testar grátis')))
      ) {
        registrarEventoFunilSaaS('clique_criar_conta');
      }
    };

    document.addEventListener('click', aoClicar, { capture: true });
    return () => document.removeEventListener('click', aoClicar, { capture: true });
  }, [location.pathname]);

  return (
    <ErrorBoundarySistema resetKey={location.pathname}>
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
            <ProtectedRoute><ModuloRoute modulo="qrcodes"><AdminQrCodes /></ModuloRoute></ProtectedRoute>
          } />
          <Route path="/admin/modulos" element={
            <ProtectedRoute><GestaoRoute><AdminModulos /></GestaoRoute></ProtectedRoute>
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
    </ErrorBoundarySistema>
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
        <ConteudoRotasComBoundary />
      </BrowserRouter>
      {analyticsPermitido && <Analytics />}
    </AppProvider>
  );
}

export default App;
