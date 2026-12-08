// src/pages/Cadastro.tsx
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import * as LucideIcons from '../utils/lucideIcons';
import { supabase } from '../lib/supabase';
import { VitrineSistemaDesktop } from '../components/VitrineSistemaDesktop';
import { BotaoWhatsappFlutuante } from '../components/BotaoWhatsappFlutuante';
import {
  extrairDigitos,
  formatarCpfCnpj,
  validarDocumentoBrasil,
  formatarTelefoneBR,
  validarTelefoneBR,
  validarEmail
} from '../utils/validadores';
import { obterUrlRedirecionamentoAuth } from '../utils/configuracoesSaaS';
import { srcSetResponsivo } from '../utils/imagensResponsivas';

export function Cadastro() {
  const navigate = useNavigate();

  // Dados do Estabelecimento e Responsável
  const [nomeEmpresa, setNomeEmpresa] = useState<string>('');
  const [documento, setDocumento] = useState<string>('');
  const [nomeUsuario, setNomeUsuario] = useState<string>('');
  const [telefone, setTelefone] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [senha, setSenha] = useState<string>('');
  const [mostrarSenha, setMostrarSenha] = useState<boolean>(false);
  const [aceitouTermos, setAceitouTermos] = useState<boolean>(false);

  // Controle de Interface e Confirmação de E-mail
  const [loading, setLoading] = useState<boolean>(false);
  const [erro, setErro] = useState<string>('');
  const [aguardandoConfirmacaoEmail, setAguardandoConfirmacaoEmail] = useState<boolean>(false);
  const [reenviandoEmail, setReenviandoEmail] = useState<boolean>(false);
  const [mensagemReenvio, setMensagemReenvio] = useState<string>('');
  const [cooldownReenvio, setCooldownReenvio] = useState<number>(0);

  const statusDocumento = validarDocumentoBrasil(documento);
  const digitosDoc = extrairDigitos(documento);
  const telefoneValido = validarTelefoneBR(telefone);
  const emailValido = validarEmail(email);

  useEffect(() => {
    if (cooldownReenvio <= 0) return;
    const timer = setInterval(() => {
      setCooldownReenvio((atual) => (atual > 1 ? atual - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownReenvio]);

  const handleVoltarParaEdicao = () => {
    setAguardandoConfirmacaoEmail(false);
    setErro('');
    setMensagemReenvio('');
  };

  const handleCadastrarEstabelecimento = async (e: React.FormEvent) => {
    e.preventDefault();

    if (nomeEmpresa.trim().length < 3) {
      return setErro('Informe o nome do estabelecimento (mínimo de 3 caracteres).');
    }
    if (!statusDocumento.valido) {
      return setErro('Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido no Brasil.');
    }
    if (nomeUsuario.trim().length < 3) {
      return setErro('Informe o nome completo do responsável.');
    }
    if (!telefoneValido) {
      return setErro('Informe um telefone/WhatsApp válido com DDD (ex: (85) 99999-0000).');
    }
    if (!emailValido) {
      return setErro('Informe um endereço de e-mail válido.');
    }
    if (senha.length < 6) {
      return setErro('A senha deve ter no mínimo 6 caracteres.');
    }
    if (!aceitouTermos) {
      return setErro('Aceite os Termos de Uso e a Política de Privacidade (LGPD) para prosseguir.');
    }

    setLoading(true);
    setErro('');
    setMensagemReenvio('');

    try {
      const emailLimpo = email.trim().toLowerCase();
      const docLimpo = extrairDigitos(documento);
      const telLimpo = extrairDigitos(telefone);
      const redirectConfirmacao = `${obterUrlRedirecionamentoAuth()}/login?confirmado=sucesso`;

      // Cria credencial no Supabase Auth enviando link de confirmação para o e-mail do cliente
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: emailLimpo,
        password: senha,
        options: {
          emailRedirectTo: redirectConfirmacao,
          data: {
            nome_empresa: nomeEmpresa.trim(),
            documento: docLimpo,
            nome_usuario: nomeUsuario.trim(),
            telefone: telLimpo,
            requer_plano_inicial: true
          }
        }
      });

      if (authError) {
        const msgLower = authError.message.toLowerCase();
        if (msgLower.includes('already registered')) {
          throw new Error('Este e-mail já possui cadastro ativo. Faça login ou recupere sua senha.');
        }
        if (
          msgLower.includes('rate limit') ||
          msgLower.includes('over_email_send_rate_limit') ||
          msgLower.includes('limite de envio')
        ) {
          throw new Error(
            'Muitas solicitações de envio de e-mail em poucos minutos. Aguarde um instante ou verifique sua caixa de entrada e Spam.'
          );
        }
        throw authError;
      }

      if (!authData.user) {
        throw new Error('Não foi possível iniciar o cadastro. Tente novamente.');
      }

      // Quando o e-mail já existe em auth.users, o Supabase retorna identities = []
      const isIdentidadeExistenteNoAuth =
        Array.isArray(authData.user.identities) && authData.user.identities.length === 0;

      if (isIdentidadeExistenteNoAuth) {
        const { error: resendErr } = await supabase.auth.resend({
          type: 'signup',
          email: emailLimpo,
          options: {
            emailRedirectTo: redirectConfirmacao
          }
        });

        if (resendErr) {
          const msgResend = resendErr.message.toLowerCase();
          if (msgResend.includes('rate limit') || msgResend.includes('60 seconds')) {
            setMensagemReenvio(
              'Um link de confirmação já foi enviado recentemente para este e-mail. Verifique sua Caixa de Entrada e a pasta Spam.'
            );
          } else {
            throw new Error(
              'Este e-mail já está registrado no sistema. Acesse a tela de Login para entrar ou recuperar sua senha.'
            );
          }
        } else {
          setMensagemReenvio(
            'Enviamos um novo link de confirmação atualizado para sua Caixa de Entrada e pasta Spam!'
          );
          setCooldownReenvio(60);
        }

        localStorage.setItem('tsystem_saved_email', emailLimpo);
        setAguardandoConfirmacaoEmail(true);
        return;
      }

      // Caso o Supabase tenha retornado sessão temporária, encerra imediatamente para exigir confirmação via link do e-mail
      if (authData.session) {
        await supabase.auth.signOut();
      }

      // Salva o e-mail para facilitar quando o usuário retornar pelo link de confirmação
      localStorage.setItem('tsystem_saved_email', emailLimpo);
      setCooldownReenvio(60);
      setAguardandoConfirmacaoEmail(true);
    } catch (err: unknown) {
      const mensagem = err instanceof Error ? err.message : 'Ocorreu um erro ao realizar o cadastro.';
      setErro(mensagem);
    } finally {
      setLoading(false);
    }
  };

  const handleReenviarEmailConfirmacao = async () => {
    if (cooldownReenvio > 0 || reenviandoEmail) return;
    setReenviandoEmail(true);
    setMensagemReenvio('');
    setErro('');

    try {
      const emailLimpo = email.trim().toLowerCase();
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: emailLimpo,
        options: {
          emailRedirectTo: `${obterUrlRedirecionamentoAuth()}/login?confirmado=sucesso`
        }
      });

      if (error) {
        const msgLower = error.message.toLowerCase();
        if (msgLower.includes('rate limit') || msgLower.includes('60 seconds')) {
          throw new Error(
            'Aguarde 60 segundos antes de solicitar um novo envio ou verifique sua pasta de Spam/Lixo Eletrônico.'
          );
        }
        throw error;
      }

      setMensagemReenvio('Novo link de confirmação enviado! Verifique sua caixa de entrada e a pasta Spam.');
      setCooldownReenvio(60);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Não foi possível reenviar o e-mail agora.';
      setErro(msg);
    } finally {
      setReenviandoEmail(false);
    }
  };

  return (
    <div className="min-h-dvh w-full flex flex-col justify-center pt-safe pb-safe bg-slate-100 font-sans text-slate-900 antialiased selection:bg-slate-900 selection:text-white relative overflow-x-hidden">
      {/* CAMADA DE FUNDO 5D WIREFRAME SUTIL + ILUMINAÇÃO ATMOSFÉRICA */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <img
          src="/praia-wireframe-hero.webp"
          srcSet={srcSetResponsivo('/praia-wireframe-hero.webp', 1376)}
          sizes="100vw"
          alt=""
          className="w-full h-full object-cover object-bottom-right opacity-25 mix-blend-multiply"
        />
        <div className="absolute inset-0 bg-linear-to-br from-slate-100/95 via-slate-100/80 to-emerald-50/40" />
        <div className="absolute -top-32 left-1/4 w-96 h-96 rounded-full bg-radial from-slate-200/85 to-transparent blur-2xl" />
        <div className="absolute -bottom-32 right-1/4 w-96 h-96 rounded-full bg-radial from-emerald-500/10 to-transparent blur-2xl" />
      </div>

      {/* CONTAINER PRINCIPAL (12 COLUNAS NO DESKTOP & 100% RESPONSIVO NO CELULAR) */}
      <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 lg:py-10 relative z-10">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* COLUNA ESQUERDA: VITRINE INTERATIVA DO SISTEMA (DESKTOP 7 COLUNAS) */}
          <VitrineSistemaDesktop />

          {/* COLUNA DIREITA: CARD BENTO 5D DE CADASTRO OU CONFIRMAÇÃO DE E-MAIL (5 COLUNAS NO DESKTOP, 100% NO MOBILE) */}
          <div className="w-full max-w-md mx-auto lg:max-w-none lg:col-span-5 flex flex-col justify-center">
            {/* Moldura Externa Esculpida (Bento Tray 5D) */}
            <div className="w-full h-full bg-slate-200/60 border border-slate-200/90 rounded-4xl p-1.5 sm:p-2 shadow-inner flex flex-col">
              {/* Superfície Elevada Principal */}
              <div className="w-full flex-1 bg-white border border-slate-200/80 rounded-4xl shadow-xl shadow-slate-300/50 p-5 sm:p-7 flex flex-col justify-between relative overflow-hidden animate-in fade-in zoom-in-95 duration-300">
                {aguardandoConfirmacaoEmail ? (
                  /* ============================================================================
                     TELA MODERNIZADA 5D WIREFRAME: QUASE TUDO PRONTO — CONFIRME SEU E-MAIL
                     ============================================================================ */
                  <div className="flex flex-col justify-between h-full animate-in fade-in zoom-in-95 duration-300">
                    <div>
                      {/* Barra Superior: Botão Voltar + Selo de Etapa */}
                      <div className="flex items-center justify-between gap-2 mb-4">
                        <button
                          type="button"
                          onClick={handleVoltarParaEdicao}
                          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-full bg-slate-100 hover:bg-slate-200/80 border border-slate-200/80 text-xs font-semibold text-slate-700 hover:text-slate-900 transition-all active:scale-95 cursor-pointer"
                          title="Voltar para revisar ou corrigir os dados do cadastro"
                        >
                          <LucideIcons.ArrowLeft size={14} strokeWidth={2.3} />
                          <span>Voltar</span>
                        </button>

                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-[11px] font-semibold text-emerald-700 shadow-2xs">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          <span>Aguardando E-mail</span>
                        </span>
                      </div>

                      {/* PALCO VISUAL 5D WIREFRAME (ILUSTRAÇÃO ARQUITETÔNICA + VIDRO TRANSLÚCIDO) */}
                      <div className="relative w-full rounded-3xl overflow-hidden border border-emerald-900/20 bg-linear-to-br from-slate-900 via-emerald-950 to-slate-900 text-white p-5 sm:p-6 mb-4 shadow-lg shadow-slate-900/15 isolate">
                        {/* Ilustração Wireframe 5D em Camada Espacial */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 overflow-hidden"
                        >
                          <img
                            src="/wireframe-ancora-5d-768.webp"
                            alt=""
                            className="w-full h-full object-cover object-right opacity-25 invert mix-blend-screen scale-105"
                          />
                          <div className="absolute inset-0 bg-linear-to-t from-slate-950/90 via-slate-900/45 to-transparent" />
                          <div className="absolute -top-16 -right-16 w-44 h-44 rounded-full bg-radial from-emerald-400/25 via-transparent to-transparent blur-2xl" />
                          <div className="absolute -bottom-16 -left-12 w-40 h-40 rounded-full bg-radial from-amber-400/15 via-transparent to-transparent blur-2xl" />
                        </div>

                        {/* Conteúdo do Hero 5D */}
                        <div className="relative z-10 flex flex-col items-center text-center">
                          {/* Ícone 5D Esculpido com Halo Luminoso */}
                          <div className="w-14 h-14 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-emerald-300 shadow-md mb-3">
                            <LucideIcons.MailCheck size={27} strokeWidth={2.1} />
                          </div>

                          <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-emerald-400/15 border border-emerald-300/30 text-[10px] font-bold uppercase tracking-widest text-emerald-300 mb-1.5">
                            <LucideIcons.Sparkles size={11} />
                            <span>Quase tudo pronto</span>
                          </span>

                          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight leading-tight">
                            Confirme seu E-mail
                          </h2>

                          <p className="text-xs text-slate-300 leading-relaxed mt-1.5 max-w-xs">
                            Enviamos um link de confirmação segura para ativar o estabelecimento:
                          </p>

                          {/* Pill do Estabelecimento */}
                          <div className="mt-3 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-xs border border-white/15 text-xs font-semibold text-amber-300 max-w-full">
                            <LucideIcons.Store size={14} className="shrink-0 text-amber-400" />
                            <span className="truncate uppercase tracking-wide">
                              {nomeEmpresa.trim()}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* CARD BENTO DO E-MAIL DESTINATÁRIO COM ATALHO DE CORREÇÃO */}
                      <div className="w-full bg-slate-100/80 border border-slate-200/80 rounded-2xl p-3 mb-3.5 flex items-center justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-white border border-slate-200/80 text-slate-700 flex items-center justify-center shrink-0 shadow-2xs">
                            <LucideIcons.Mail size={16} strokeWidth={2} />
                          </div>
                          <div className="min-w-0 text-left">
                            <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              E-mail de confirmação
                            </span>
                            <strong className="block text-xs sm:text-sm font-bold text-slate-900 truncate">
                              {email.trim().toLowerCase()}
                            </strong>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={handleVoltarParaEdicao}
                          className="h-8 px-3 rounded-full bg-white hover:bg-slate-900 text-slate-700 hover:text-white border border-slate-200/90 hover:border-slate-900 text-[11px] font-semibold transition-all shrink-0 cursor-pointer active:scale-95"
                          title="Corrigir endereço de e-mail"
                        >
                          Alterar
                        </button>
                      </div>

                      {/* CHECKLIST 5D DOS DADOS VALIDADOS */}
                      <div className="w-full bg-slate-50/90 border border-slate-200/80 rounded-2xl p-3.5 text-left space-y-2.5 mb-4">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-700">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-6 h-6 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-600 flex items-center justify-center shrink-0">
                              <LucideIcons.CheckCircle2 size={14} strokeWidth={2.3} />
                            </span>
                            <span className="font-semibold truncate">
                              {statusDocumento.tipo}: {documento}
                            </span>
                          </div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2 py-0.5 rounded-full shrink-0">
                            Validado
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-xs text-slate-700">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-6 h-6 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-600 flex items-center justify-center shrink-0">
                              <LucideIcons.Phone size={14} strokeWidth={2.2} />
                            </span>
                            <span className="font-semibold truncate">Contato: {telefone}</span>
                          </div>
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600 bg-white border border-slate-200/80 px-2 py-0.5 rounded-full shrink-0">
                            Registrado
                          </span>
                        </div>

                        <div className="flex items-center gap-2.5 text-xs text-slate-700 pt-1 border-t border-slate-200/60">
                          <span className="w-6 h-6 rounded-lg bg-amber-50 border border-amber-200/80 text-amber-600 flex items-center justify-center shrink-0">
                            <LucideIcons.Crown size={14} strokeWidth={2.2} />
                          </span>
                          <span className="font-semibold leading-snug">
                            Contratação da Assinatura Premium liberada após confirmação e login
                          </span>
                        </div>
                      </div>

                      {/* Orientação de Confirmação Exclusiva via E-mail */}
                      {!mensagemReenvio && !erro && (
                        <div className="w-full flex items-start gap-2.5 bg-amber-50/75 border border-amber-200/80 rounded-2xl p-3 text-left mb-4">
                          <LucideIcons.Info size={15} className="text-amber-600 shrink-0 mt-0.5" />
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            Abra seu e-mail na <strong className="text-slate-800">Caixa de Entrada</strong> (ou na pasta{' '}
                            <strong className="text-slate-800">Spam / Promoções</strong>) e clique no{' '}
                            <strong className="text-slate-800">link de confirmação recebido</strong> para validar seu cadastro e liberar o login.
                          </p>
                        </div>
                      )}

                      {mensagemReenvio && (
                        <div className="w-full flex items-start gap-2.5 text-emerald-800 bg-emerald-50 border border-emerald-200 p-3 rounded-2xl text-xs font-medium text-left mb-4 animate-in fade-in duration-200">
                          <LucideIcons.CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                          <span className="leading-relaxed">{mensagemReenvio}</span>
                        </div>
                      )}

                      {erro && (
                        <div className="w-full flex items-start gap-2.5 text-rose-700 bg-rose-50 border border-rose-200 p-3 rounded-2xl text-xs font-medium text-left mb-4 animate-in fade-in duration-200">
                          <LucideIcons.AlertCircle size={16} className="text-rose-600 shrink-0 mt-0.5" />
                          <span className="leading-relaxed">{erro}</span>
                        </div>
                      )}
                    </div>

                    {/* BOTÕES DE AÇÃO 100% RESPONSIVOS */}
                    <div className="w-full space-y-2.5 pt-1">
                      <button
                        type="button"
                        disabled={reenviandoEmail || cooldownReenvio > 0}
                        onClick={() => void handleReenviarEmailConfirmacao()}
                        className="w-full h-11 bg-slate-100 hover:bg-slate-200/80 border border-slate-200/80 text-slate-700 font-semibold text-xs uppercase tracking-wider rounded-full transition-all active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer px-4"
                      >
                        {reenviandoEmail ? (
                          <LucideIcons.Loader2 size={15} className="animate-spin shrink-0" />
                        ) : (
                          <LucideIcons.RefreshCw size={15} className="shrink-0" />
                        )}
                        <span className="truncate">
                          {cooldownReenvio > 0
                            ? `Reenviar e-mail em ${cooldownReenvio}s`
                            : 'Reenviar link de confirmação'}
                        </span>
                      </button>

                      {/* Rodapé de Navegação Rápida */}
                      <div className="pt-2 flex items-center justify-between gap-2 text-xs text-slate-500 px-1">
                        <button
                          type="button"
                          onClick={handleVoltarParaEdicao}
                          className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium underline underline-offset-4 transition-colors cursor-pointer"
                        >
                          <LucideIcons.ArrowLeft size={13} />
                          <span>Voltar ao formulário</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => navigate('/login')}
                          className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium underline underline-offset-4 transition-colors cursor-pointer"
                        >
                          <span>Ir para o Login</span>
                          <LucideIcons.ChevronRight size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  /* ============================================================================
                     FORMULÁRIO DE CADASTRO DE ESTABELECIMENTO (PADRÃO BENTO 5D)
                     ============================================================================ */
                  <>
                    <div>
                      {/* Barra Superior: Botão Voltar + Status SSL */}
                      <div className="flex items-center justify-between gap-2 mb-5">
                        <button
                          type="button"
                          onClick={() => navigate('/login')}
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full bg-slate-100 hover:bg-slate-200/80 border border-slate-200/80 text-xs font-medium text-slate-600 hover:text-slate-900 transition-all active:scale-95 cursor-pointer"
                        >
                          <LucideIcons.ArrowLeft size={14} strokeWidth={2.2} />
                          <span>Voltar</span>
                        </button>

                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                          <LucideIcons.ShieldCheck size={14} className="text-emerald-600" />
                          <span>Ambiente Seguro</span>
                        </span>
                      </div>

                      {/* Cabeçalho de Identidade */}
                      <div className="flex items-center gap-3.5 mb-5">
                        <div className="w-11 h-11 rounded-3xl bg-amber-500 border border-amber-600 flex items-center justify-center text-amber-100 shadow-md shadow-slate-900/15 shrink-0">
                          <LucideIcons.Umbrella size={21} strokeWidth={2.4} />
                        </div>

                        <div className="min-w-0 flex-1">
                          <span className="block text-[11px] font-sans uppercase tracking-widest text-slate-400 truncate">
                            T-System Beach
                          </span>
                          <h2 className="text-base sm:text-lg font-semibold text-slate-800 tracking-tight truncate">
                            Cadastrar Estabelecimento
                          </h2>
                        </div>
                      </div>

                      <form onSubmit={handleCadastrarEstabelecimento} className="space-y-3.5" noValidate>
                        {/* Nome do Estabelecimento */}
                        <div className="space-y-1">
                          <label
                            htmlFor="cad-empresa"
                            className="block text-xs font-medium text-slate-600 uppercase tracking-wider pl-1"
                          >
                            Nome do Estabelecimento
                          </label>
                          <div className="relative group">
                            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-slate-900 transition-colors">
                              <LucideIcons.Store size={17} strokeWidth={2} />
                            </div>
                            <input
                              id="cad-empresa"
                              type="text"
                              placeholder="Ex: Barraca Sol & Mar"
                              value={nomeEmpresa}
                              onChange={(e) => setNomeEmpresa(e.target.value)}
                              className="w-full h-11 bg-slate-100/75 hover:bg-slate-100 focus:bg-white border border-slate-200/90 focus:border-slate-900 text-slate-900 text-sm font-medium rounded-3xl pl-10 pr-4 outline-none shadow-inner focus:shadow-sm transition-all placeholder:text-slate-400"
                              required
                            />
                          </div>
                        </div>

                        {/* CPF/CNPJ */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2 px-1">
                            <label
                              htmlFor="cad-documento"
                              className="block text-xs font-medium text-slate-600 uppercase tracking-wider"
                            >
                              CPF / CNPJ
                            </label>
                            {digitosDoc.length > 0 && (
                              <span
                                className={`inline-flex items-center gap-1 text-xs font-bold ${
                                  statusDocumento.valido ? 'text-emerald-600' : 'text-amber-600'
                                }`}
                              >
                                {statusDocumento.valido ? (
                                  <>
                                    <LucideIcons.CheckCircle2 size={13} /> {statusDocumento.tipo} válido
                                  </>
                                ) : (
                                  <>
                                    <LucideIcons.Info size={13} /> Digite CPF (11) ou CNPJ (14)
                                  </>
                                )}
                              </span>
                            )}
                          </div>
                          <div className="relative group">
                            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-slate-900 transition-colors">
                              <LucideIcons.FileCheck2 size={17} strokeWidth={2} />
                            </div>
                            <input
                              id="cad-documento"
                              type="text"
                              inputMode="numeric"
                              placeholder="000.000.000-00"
                              value={documento}
                              onChange={(e) => setDocumento(formatarCpfCnpj(e.target.value))}
                              className={`w-full h-11 bg-slate-100/75 hover:bg-slate-100 focus:bg-white border text-slate-900 text-sm font-medium rounded-3xl pl-10 pr-4 outline-none shadow-inner focus:shadow-sm transition-all placeholder:text-slate-400 tabular-nums ${
                                digitosDoc.length > 0 && statusDocumento.valido
                                  ? 'border-emerald-300 focus:border-emerald-600'
                                  : 'border-slate-200/90 focus:border-slate-900'
                              }`}
                              required
                            />
                          </div>
                        </div>

                        {/* Nome do Responsável e Telefone */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label
                              htmlFor="cad-responsavel"
                              className="block text-xs font-medium text-slate-600 uppercase tracking-wider pl-1"
                            >
                              Nome do Responsável
                            </label>
                            <div className="relative group">
                              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-slate-900 transition-colors">
                                <LucideIcons.User size={17} strokeWidth={2} />
                              </div>
                              <input
                                id="cad-responsavel"
                                type="text"
                                autoComplete="name"
                                placeholder="Seu nome"
                                value={nomeUsuario}
                                onChange={(e) => setNomeUsuario(e.target.value)}
                                className="w-full h-11 bg-slate-100/75 hover:bg-slate-100 focus:bg-white border border-slate-200/90 focus:border-slate-900 text-slate-900 text-sm font-medium rounded-3xl pl-10 pr-3 outline-none shadow-inner focus:shadow-sm transition-all placeholder:text-slate-400"
                                required
                              />
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label
                              htmlFor="cad-telefone"
                              className="block text-xs font-medium text-slate-600 uppercase tracking-wider pl-1"
                            >
                              WhatsApp / Telefone
                            </label>
                            <div className="relative group">
                              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-slate-900 transition-colors">
                                <LucideIcons.Phone size={17} strokeWidth={2} />
                              </div>
                              <input
                                id="cad-telefone"
                                type="tel"
                                inputMode="tel"
                                autoComplete="tel"
                                placeholder="(85) 99999-0000"
                                value={telefone}
                                onChange={(e) => setTelefone(formatarTelefoneBR(e.target.value))}
                                className={`w-full h-11 bg-slate-100/75 hover:bg-slate-100 focus:bg-white border text-slate-900 text-sm font-medium rounded-3xl pl-10 pr-3 outline-none shadow-inner focus:shadow-sm transition-all placeholder:text-slate-400 tabular-nums ${
                                  telefone.length > 0 && telefoneValido
                                    ? 'border-emerald-300 focus:border-emerald-600'
                                    : 'border-slate-200/90 focus:border-slate-900'
                                }`}
                                required
                              />
                            </div>
                          </div>
                        </div>

                        {/* E-mail e Senha */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label
                              htmlFor="cad-email"
                              className="block text-xs font-medium text-slate-600 uppercase tracking-wider pl-1"
                            >
                              E-mail de Acesso
                            </label>
                            <div className="relative group">
                              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-slate-900 transition-colors">
                                <LucideIcons.Mail size={17} strokeWidth={2} />
                              </div>
                              <input
                                id="cad-email"
                                type="email"
                                inputMode="email"
                                autoComplete="email"
                                autoCapitalize="none"
                                autoCorrect="off"
                                spellCheck={false}
                                placeholder="seuemail@exemplo.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                className="w-full h-11 bg-slate-100/75 hover:bg-slate-100 focus:bg-white border border-slate-200/90 focus:border-slate-900 text-slate-900 text-sm font-medium rounded-3xl pl-10 pr-3 outline-none shadow-inner focus:shadow-sm transition-all placeholder:text-slate-400"
                                required
                              />
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label
                              htmlFor="cad-senha"
                              className="block text-xs font-medium text-slate-600 uppercase tracking-wider pl-1"
                            >
                              Senha (Mín. 6)
                            </label>
                            <div className="relative group">
                              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400 group-focus-within:text-slate-900 transition-colors">
                                <LucideIcons.Lock size={17} strokeWidth={2} />
                              </div>
                              <input
                                id="cad-senha"
                                type={mostrarSenha ? 'text' : 'password'}
                                autoComplete="new-password"
                                value={senha}
                                onChange={(e) => setSenha(e.target.value)}
                                placeholder="••••••••"
                                className="w-full h-11 bg-slate-100/75 hover:bg-slate-100 focus:bg-white border border-slate-200/90 focus:border-slate-900 text-slate-900 text-sm font-medium rounded-3xl pl-10 pr-10 outline-none shadow-inner focus:shadow-sm transition-all placeholder:text-slate-400"
                                required
                              />
                              <button
                                type="button"
                                onClick={() => setMostrarSenha((prev) => !prev)}
                                aria-label={mostrarSenha ? 'Ocultar senha' : 'Ver senha digitada'}
                                className="absolute inset-y-1 right-1 w-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 active:scale-90 transition-all cursor-pointer"
                              >
                                {mostrarSenha ? (
                                  <LucideIcons.EyeOff size={16} strokeWidth={2} />
                                ) : (
                                  <LucideIcons.Eye size={16} strokeWidth={2} />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Termos de Uso e LGPD */}
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={aceitouTermos}
                          onClick={() => setAceitouTermos((prev) => !prev)}
                          className="w-full flex items-start gap-3 p-3.5 rounded-3xl bg-slate-50 hover:bg-slate-100/80 border border-slate-200/80 text-left transition-colors cursor-pointer"
                        >
                          <span
                            className={`mt-0.5 w-4 h-4 rounded-md flex items-center justify-center border shrink-0 transition-all ${
                              aceitouTermos
                                ? 'bg-slate-900 border-slate-900 text-white'
                                : 'bg-white border-slate-300 text-transparent'
                            }`}
                          >
                            <LucideIcons.Check size={11} strokeWidth={3} />
                          </span>
                          <span className="text-xs text-slate-500 font-sans leading-snug">
                            Declaro que li e concordo com os{' '}
                            <strong className="text-slate-700">Termos de Uso</strong> e a{' '}
                            <strong className="text-slate-700">Política de Privacidade (LGPD)</strong>.
                          </span>
                        </button>

                        {erro && (
                          <div className="flex items-start gap-2 text-rose-700 bg-rose-50 border border-rose-200/80 p-3 rounded-2xl animate-in zoom-in-95 duration-200">
                            <LucideIcons.AlertCircle
                              size={17}
                              strokeWidth={2.5}
                              className="shrink-0 mt-0.5 text-rose-600"
                            />
                            <span className="text-xs font-semibold leading-relaxed">{erro}</span>
                          </div>
                        )}

                        <button
                          type="submit"
                          disabled={loading}
                          className="w-full h-11 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs uppercase tracking-widest rounded-full shadow-lg shadow-slate-900/15 hover:shadow-xl hover:-translate-y-0.5 active:scale-95 active:translate-y-0 transition-all duration-200 disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
                        >
                          {loading ? (
                            <>
                              <LucideIcons.Loader2 size={17} className="animate-spin" />
                              <span>Validando e Criando...</span>
                            </>
                          ) : (
                            <>
                              <span>Concluir Cadastro</span>
                              <LucideIcons.ArrowRight size={16} strokeWidth={2.5} />
                            </>
                          )}
                        </button>
                      </form>
                    </div>

                    {/* Rodapé: Voltar para Login */}
                    <div className="mt-5 pt-4 border-t border-slate-100">
                      <div className="bg-slate-100/80 border border-slate-200/70 rounded-3xl p-3 flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-500 pl-1 truncate min-w-0">
                          Já possui cadastro?
                        </span>
                        <button
                          type="button"
                          onClick={() => navigate('/login')}
                          className="h-8 px-3.5 rounded-full bg-white hover:bg-slate-900 text-slate-900 hover:text-white border border-slate-200/90 hover:border-slate-900 text-xs font-medium shadow-2xs transition-all cursor-pointer shrink-0 active:scale-95 whitespace-nowrap"
                        >
                          Acessar Estabelecimento
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Botão WhatsApp Flutuante */}
      <BotaoWhatsappFlutuante mensagem="Olá! Quero tirar uma dúvida sobre a assinatura do T-System Beach." />
    </div>
  );
}
