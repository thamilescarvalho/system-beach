// src/components/superadmin/PainelPerfilSuperAdmin.tsx
// Gestão completa da conta Super Admin: foto/emoji sincronizados, dados cadastrais, e-mail e senha.
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import * as LucideIcons from '../../utils/lucideIcons';
import { useAppContext } from '../../context/AppContext';
import { supabase } from '../../lib/supabase';
import type { Garcom } from '../../types';
import { isAvatarImagem } from '../../utils/avatar';
import { formatarTelefoneBR, validarEmail, validarTelefoneBR } from '../../utils/validadores';
import { AvatarUsuario } from '../AvatarUsuario';
import { Card5D } from '../financeiro/Card5D';

type FeedbackEstado = { tipo: 'sucesso' | 'erro'; texto: string } | null;

const EMOJIS_PERFIL: readonly string[] = [
  '⚡', '🐋', '🌈', '🦖', '😎', '🐱',
  '🤖', '👑', '🔥', '🚀', '🍕', '🎮',
  '🌴', '🏖️', '🍹', '☀️', '🦀', '🐬',
];

const CLASSE_INPUT =
  'w-full h-10 px-3.5 rounded-xl bg-slate-50 border border-slate-200/90 focus:bg-white focus:border-emerald-600 focus:ring-3 focus:ring-emerald-500/15 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all duration-200';

function obterEmojiInicial(avatarAtual?: string, userId?: string): string {
  if (avatarAtual && !isAvatarImagem(avatarAtual)) {
    return avatarAtual;
  }
  if (userId && typeof window !== 'undefined') {
    try {
      const salvo = localStorage.getItem(`tsystem_emoji_${userId}`);
      if (salvo && !isAvatarImagem(salvo)) return salvo;
    } catch {
      // Ignora falha de leitura local
    }
  }
  return '👑';
}

function avaliarForcaSenha(senha: string): {
  nivel: 0 | 1 | 2 | 3 | 4;
  rotulo: string;
  corBarra: string;
  corTexto: string;
} {
  if (!senha) {
    return { nivel: 0, rotulo: '', corBarra: 'bg-slate-200', corTexto: 'text-slate-400' };
  }
  let pontos = 0;
  if (senha.length >= 6) pontos += 1;
  if (senha.length >= 8) pontos += 1;
  if (/[a-zA-Z]/.test(senha) && /\d/.test(senha)) pontos += 1;
  if (/[A-Z]/.test(senha) || /[^a-zA-Z0-9]/.test(senha)) pontos += 1;

  const nivel = Math.max(1, Math.min(4, pontos)) as 1 | 2 | 3 | 4;
  if (nivel === 1) return { nivel, rotulo: 'Fraca', corBarra: 'bg-rose-500', corTexto: 'text-rose-600' };
  if (nivel === 2) return { nivel, rotulo: 'Média', corBarra: 'bg-amber-500', corTexto: 'text-amber-600' };
  if (nivel === 3) return { nivel, rotulo: 'Forte', corBarra: 'bg-emerald-500', corTexto: 'text-emerald-600' };
  return { nivel, rotulo: 'Excelente', corBarra: 'bg-emerald-600', corTexto: 'text-emerald-700' };
}

function FeedbackAlerta({ feedback }: { feedback: FeedbackEstado }) {
  if (!feedback) return null;
  const sucesso = feedback.tipo === 'sucesso';

  return (
    <div
      role="status"
      className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
        sucesso
          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
          : 'bg-rose-50 border-rose-200 text-rose-700'
      }`}
    >
      {sucesso ? (
        <LucideIcons.CheckCircle2 size={15} className="shrink-0" />
      ) : (
        <LucideIcons.AlertCircle size={15} className="shrink-0" />
      )}
      <span className="leading-snug">{feedback.texto}</span>
    </div>
  );
}

function ConteudoPerfilSuperAdmin({ usuario }: { usuario: Garcom }) {
  const { uploadFotoPerfil, atualizarMeuPerfil, alterarMeuEmail, alterarMinhaSenha } = useAppContext();
  const inputFotoRef = useRef<HTMLInputElement>(null);

  const [nome, setNome] = useState<string>(() => usuario.nome || '');
  const [telefone, setTelefone] = useState<string>(() =>
    usuario.telefone ? formatarTelefoneBR(usuario.telefone) : ''
  );
  const [emojiSelecionado, setEmojiSelecionado] = useState<string>(() =>
    obterEmojiInicial(usuario.avatar, usuario.id)
  );
  const [fotoUrl, setFotoUrl] = useState<string | null>(() =>
    isAvatarImagem(usuario.avatar) ? usuario.avatar : null
  );
  const [modoVisual, setModoVisual] = useState<'foto' | 'emoji'>(() =>
    isAvatarImagem(usuario.avatar) ? 'foto' : 'emoji'
  );
  const [seletorEmojiAberto, setSeletorEmojiAberto] = useState<boolean>(false);
  const [enviandoFoto, setEnviandoFoto] = useState<boolean>(false);
  const [salvandoAvatar, setSalvandoAvatar] = useState<boolean>(false);
  const [feedbackIdentidade, setFeedbackIdentidade] = useState<FeedbackEstado>(null);

  const [salvandoCadastro, setSalvandoCadastro] = useState<boolean>(false);
  const [feedbackCadastro, setFeedbackCadastro] = useState<FeedbackEstado>(null);

  const [novoEmail, setNovoEmail] = useState<string>(() => usuario.email || '');
  const [senhaConfirmacaoEmail, setSenhaConfirmacaoEmail] = useState<string>('');
  const [salvandoEmail, setSalvandoEmail] = useState<boolean>(false);
  const [feedbackEmail, setFeedbackEmail] = useState<FeedbackEstado>(null);

  const [senhaAtual, setSenhaAtual] = useState<string>('');
  const [novaSenha, setNovaSenha] = useState<string>('');
  const [confirmarSenha, setConfirmarSenha] = useState<string>('');
  const [mostrarSenhas, setMostrarSenhas] = useState<boolean>(false);
  const [salvandoSenha, setSalvandoSenha] = useState<boolean>(false);
  const [feedbackSenha, setFeedbackSenha] = useState<FeedbackEstado>(null);

  useEffect(() => {
    let ativo = true;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!ativo || !session?.user || session.user.id !== usuario.id) return;
      const meta = session.user.user_metadata || {};
      if (typeof meta.telefone === 'string' && meta.telefone) {
        setTelefone(formatarTelefoneBR(meta.telefone));
      }
      if (typeof meta.avatar_emoji === 'string' && meta.avatar_emoji && !isAvatarImagem(meta.avatar_emoji)) {
        setEmojiSelecionado(meta.avatar_emoji);
      }
    });
    return () => {
      ativo = false;
    };
  }, [usuario.id]);

  const avatarPreview = modoVisual === 'foto' && fotoUrl ? fotoUrl : emojiSelecionado;
  const emailFoiAlterado = novoEmail.trim().toLowerCase() !== (usuario.email || '').trim().toLowerCase();
  const forcaSenha = avaliarForcaSenha(novaSenha);

  const persistirAvatar = async (
    avatarFinal: string,
    emojiPreferido: string,
    mensagemSucesso: string
  ) => {
    setSalvandoAvatar(true);
    setFeedbackIdentidade(null);
    try {
      await atualizarMeuPerfil({
        nome: nome.trim() || usuario.nome,
        avatar: avatarFinal,
        emojiPreferido,
        telefone,
      });
      setFeedbackIdentidade({ tipo: 'sucesso', texto: mensagemSucesso });
    } catch (err) {
      setFeedbackIdentidade({
        tipo: 'erro',
        texto: err instanceof Error ? err.message : 'Não foi possível atualizar o avatar.',
      });
    } finally {
      setSalvandoAvatar(false);
    }
  };

  const handleSelecionarArquivoFoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFeedbackIdentidade(null);
    setSeletorEmojiAberto(false);
    setEnviandoFoto(true);
    try {
      const urlGerada = await uploadFotoPerfil(file);
      setFotoUrl(urlGerada);
      setModoVisual('foto');
      await atualizarMeuPerfil({
        nome: nome.trim() || usuario.nome,
        avatar: urlGerada,
        emojiPreferido: emojiSelecionado,
        telefone,
      });
      setFeedbackIdentidade({ tipo: 'sucesso', texto: 'Foto de perfil atualizada!' });
    } catch (err) {
      setFeedbackIdentidade({
        tipo: 'erro',
        texto: err instanceof Error ? err.message : 'Não foi possível enviar a foto.',
      });
    } finally {
      setEnviandoFoto(false);
    }
  };

  const handleSelecionarEmoji = async (itemEmoji: string) => {
    setEmojiSelecionado(itemEmoji);
    setModoVisual('emoji');
    setSeletorEmojiAberto(false);
    await persistirAvatar(itemEmoji, itemEmoji, 'Avatar atualizado!');
  };

  const handleRestaurarFoto = async () => {
    if (!fotoUrl) return;
    setModoVisual('foto');
    setSeletorEmojiAberto(false);
    await persistirAvatar(fotoUrl, emojiSelecionado, 'Foto de perfil restaurada!');
  };

  const handleRemoverFoto = async () => {
    setFotoUrl(null);
    setModoVisual('emoji');
    setSeletorEmojiAberto(false);
    await persistirAvatar(emojiSelecionado, emojiSelecionado, 'Foto removida.');
  };

  const handleSalvarCadastro = async (e: FormEvent) => {
    e.preventDefault();
    setFeedbackCadastro(null);

    const nomeLimpo = nome.trim();
    if (nomeLimpo.length < 2) {
      setFeedbackCadastro({ tipo: 'erro', texto: 'Informe seu nome com pelo menos 2 caracteres.' });
      return;
    }
    if (telefone.trim() && !validarTelefoneBR(telefone)) {
      setFeedbackCadastro({ tipo: 'erro', texto: 'Informe um WhatsApp/telefone válido com DDD.' });
      return;
    }

    setSalvandoCadastro(true);
    try {
      await atualizarMeuPerfil({
        nome: nomeLimpo,
        avatar: avatarPreview,
        emojiPreferido: emojiSelecionado,
        telefone,
      });
      setFeedbackCadastro({ tipo: 'sucesso', texto: 'Dados cadastrais atualizados!' });
    } catch (err) {
      setFeedbackCadastro({
        tipo: 'erro',
        texto: err instanceof Error ? err.message : 'Erro ao salvar os dados cadastrais.',
      });
    } finally {
      setSalvandoCadastro(false);
    }
  };

  const handleSalvarEmail = async (e: FormEvent) => {
    e.preventDefault();
    setFeedbackEmail(null);

    const emailLimpo = novoEmail.trim().toLowerCase();
    if (!validarEmail(emailLimpo)) {
      setFeedbackEmail({ tipo: 'erro', texto: 'Informe um endereço de e-mail válido.' });
      return;
    }
    if (!emailFoiAlterado) {
      setFeedbackEmail({ tipo: 'erro', texto: 'O e-mail informado já é o seu e-mail atual.' });
      return;
    }
    if (!senhaConfirmacaoEmail) {
      setFeedbackEmail({ tipo: 'erro', texto: 'Digite sua senha atual para confirmar a alteração.' });
      return;
    }

    setSalvandoEmail(true);
    try {
      await alterarMeuEmail(emailLimpo, senhaConfirmacaoEmail);
      setSenhaConfirmacaoEmail('');
      setFeedbackEmail({ tipo: 'sucesso', texto: 'E-mail de acesso atualizado!' });
    } catch (err) {
      setFeedbackEmail({
        tipo: 'erro',
        texto: err instanceof Error ? err.message : 'Não foi possível alterar o e-mail.',
      });
    } finally {
      setSalvandoEmail(false);
    }
  };

  const handleSalvarSenha = async (e: FormEvent) => {
    e.preventDefault();
    setFeedbackSenha(null);

    if (!senhaAtual) {
      setFeedbackSenha({ tipo: 'erro', texto: 'Digite sua senha atual.' });
      return;
    }
    if (novaSenha.length < 6) {
      setFeedbackSenha({ tipo: 'erro', texto: 'A nova senha deve ter no mínimo 6 caracteres.' });
      return;
    }
    if (novaSenha !== confirmarSenha) {
      setFeedbackSenha({ tipo: 'erro', texto: 'A confirmação da nova senha não confere.' });
      return;
    }

    setSalvandoSenha(true);
    try {
      await alterarMinhaSenha(senhaAtual, novaSenha);
      setSenhaAtual('');
      setNovaSenha('');
      setConfirmarSenha('');
      setFeedbackSenha({ tipo: 'sucesso', texto: 'Senha atualizada com segurança!' });
    } catch (err) {
      setFeedbackSenha({
        tipo: 'erro',
        texto: err instanceof Error ? err.message : 'Não foi possível alterar a senha.',
      });
    } finally {
      setSalvandoSenha(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 animate-in fade-in duration-300">
      {/* COLUNA 1: FOTO & IDENTIDADE VISUAL */}
      <Card5D interativo={false} className="lg:col-span-5 p-5 sm:p-6 border-slate-200/80">
        <div className="flex flex-col items-center text-center">
          <div className="relative inline-flex items-center justify-center">
            <AvatarUsuario
              avatar={avatarPreview}
              nome={nome || usuario.nome}
              className="w-24 h-24 rounded-full bg-slate-100 border-2 border-white ring-1 ring-slate-200/90 shadow-md"
              emojiClassName="text-5xl"
              fallbackEmoji={emojiSelecionado}
            />

            <button
              type="button"
              onClick={() => setSeletorEmojiAberto((prev) => !prev)}
              disabled={enviandoFoto || salvandoAvatar}
              aria-expanded={seletorEmojiAberto}
              title="Escolher emoji do perfil"
              aria-label="Escolher emoji do perfil"
              className={`absolute -bottom-1 -right-1 w-8 h-8 rounded-full border-2 border-white shadow-md hover:scale-110 active:scale-95 transition-all duration-300 ease-fluid flex items-center justify-center cursor-pointer ${
                seletorEmojiAberto
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 ring-1 ring-slate-200/90'
              }`}
            >
              <LucideIcons.Smile size={14} strokeWidth={2} />
            </button>

            <input
              ref={inputFotoRef}
              type="file"
              accept="image/png,image/jpeg,image/jpg,image/webp"
              onChange={handleSelecionarArquivoFoto}
              className="hidden"
            />
          </div>

          <h2 className="mt-4 text-base font-semibold text-slate-900 tracking-tight truncate max-w-full">
            {nome.trim() || usuario.nome}
          </h2>
          <p className="text-xs text-slate-500 truncate max-w-full mt-0.5">
            {usuario.email || 'Sem e-mail vinculado'}
          </p>

          <span className="mt-2.5 inline-flex items-center gap-1.5 text-2xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-2.5 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            Super Admin
          </span>

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => inputFotoRef.current?.click()}
              disabled={enviandoFoto || salvandoAvatar}
              className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 shadow-2xs active:scale-95 transition-all cursor-pointer disabled:opacity-50"
            >
              {enviandoFoto ? (
                <LucideIcons.Loader2 size={14} className="animate-spin" />
              ) : (
                <LucideIcons.Upload size={14} strokeWidth={2} />
              )}
              <span>{fotoUrl && modoVisual === 'foto' ? 'Trocar foto' : 'Enviar foto'}</span>
            </button>

            {fotoUrl && modoVisual === 'emoji' && (
              <button
                type="button"
                onClick={handleRestaurarFoto}
                disabled={salvandoAvatar}
                className="h-9 px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-medium inline-flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
              >
                <LucideIcons.Image size={14} />
                <span>Usar foto</span>
              </button>
            )}
          </div>

          <div className={`w-full qr-collapse ${seletorEmojiAberto ? 'qr-collapse-open mt-4' : ''}`}>
            <div className="qr-collapse-inner">
              <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-3 text-left">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-2xs font-medium text-slate-500">Escolha um emoji</span>
                  {fotoUrl && (
                    <button
                      type="button"
                      onClick={handleRemoverFoto}
                      disabled={salvandoAvatar}
                      className="text-2xs font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
                    >
                      Remover foto
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  {EMOJIS_PERFIL.map((itemEmoji) => {
                    const ativo = emojiSelecionado === itemEmoji && modoVisual === 'emoji';
                    return (
                      <button
                        key={itemEmoji}
                        type="button"
                        onClick={() => handleSelecionarEmoji(itemEmoji)}
                        className={`h-9 rounded-xl text-lg flex items-center justify-center transition-all cursor-pointer active:scale-95 ${
                          ativo
                            ? 'bg-emerald-50 border-2 border-emerald-500 scale-105'
                            : 'bg-white hover:bg-emerald-50/70 border border-slate-200/70'
                        }`}
                      >
                        {itemEmoji}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {feedbackIdentidade && (
            <div className="w-full mt-3 text-left">
              <FeedbackAlerta feedback={feedbackIdentidade} />
            </div>
          )}
        </div>
      </Card5D>

      {/* COLUNA 2: DADOS CADASTRAIS, E-MAIL E SENHA */}
      <div className="lg:col-span-7 space-y-4">
        <Card5D interativo={false} className="p-4 sm:p-5 border-slate-200/80">
          <form onSubmit={handleSalvarCadastro} className="space-y-3.5">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <LucideIcons.UserRound size={16} className="text-emerald-600 shrink-0" />
              <span>Dados Cadastrais</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Nome</label>
                <input
                  type="text"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  maxLength={60}
                  placeholder="Seu nome completo"
                  className={CLASSE_INPUT}
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Telefone / WhatsApp
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={telefone}
                  onChange={(e) => setTelefone(formatarTelefoneBR(e.target.value))}
                  placeholder="(00) 00000-0000"
                  className={`${CLASSE_INPUT} tabular-nums`}
                />
              </div>
            </div>

            <FeedbackAlerta feedback={feedbackCadastro} />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={salvandoCadastro}
                className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
              >
                {salvandoCadastro ? (
                  <LucideIcons.Loader2 size={14} className="animate-spin" />
                ) : (
                  <LucideIcons.Check size={14} />
                )}
                <span>Salvar dados</span>
              </button>
            </div>
          </form>
        </Card5D>

        <Card5D interativo={false} className="p-4 sm:p-5 border-slate-200/80">
          <form onSubmit={handleSalvarEmail} className="space-y-3.5">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <LucideIcons.Mail size={16} className="text-sky-600 shrink-0" />
              <span>E-mail de Acesso</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className={emailFoiAlterado ? 'sm:col-span-1' : 'sm:col-span-2'}>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Endereço de e-mail
                </label>
                <input
                  type="email"
                  value={novoEmail}
                  onChange={(e) => setNovoEmail(e.target.value)}
                  placeholder="seuemail@exemplo.com"
                  className={CLASSE_INPUT}
                />
              </div>

              {emailFoiAlterado && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Senha atual (confirmação)
                  </label>
                  <input
                    type="password"
                    value={senhaConfirmacaoEmail}
                    onChange={(e) => setSenhaConfirmacaoEmail(e.target.value)}
                    placeholder="Confirme sua senha"
                    autoComplete="current-password"
                    className={CLASSE_INPUT}
                  />
                </div>
              )}
            </div>

            <FeedbackAlerta feedback={feedbackEmail} />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={salvandoEmail || !emailFoiAlterado}
                className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-medium inline-flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer disabled:cursor-not-allowed"
              >
                {salvandoEmail ? (
                  <LucideIcons.Loader2 size={14} className="animate-spin" />
                ) : (
                  <LucideIcons.MailCheck size={14} />
                )}
                <span>Atualizar e-mail</span>
              </button>
            </div>
          </form>
        </Card5D>

        <Card5D interativo={false} className="p-4 sm:p-5 border-slate-200/80">
          <form onSubmit={handleSalvarSenha} className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <LucideIcons.KeyRound size={16} className="text-amber-600 shrink-0" />
                <span>Segurança e Senha</span>
              </h3>

              <button
                type="button"
                onClick={() => setMostrarSenhas((v) => !v)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
              >
                {mostrarSenhas ? <LucideIcons.EyeOff size={14} /> : <LucideIcons.Eye size={14} />}
                <span>{mostrarSenhas ? 'Ocultar' : 'Mostrar'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Senha atual</label>
                <input
                  type={mostrarSenhas ? 'text' : 'password'}
                  value={senhaAtual}
                  onChange={(e) => setSenhaAtual(e.target.value)}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className={CLASSE_INPUT}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Nova senha</label>
                <input
                  type={mostrarSenhas ? 'text' : 'password'}
                  value={novaSenha}
                  onChange={(e) => setNovaSenha(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Mín. 6 caracteres"
                  className={CLASSE_INPUT}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Confirmar</label>
                <input
                  type={mostrarSenhas ? 'text' : 'password'}
                  value={confirmarSenha}
                  onChange={(e) => setConfirmarSenha(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Repita a senha"
                  className={CLASSE_INPUT}
                />
              </div>
            </div>

            {novaSenha && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-2xs">
                  <span className="text-slate-500">Força da senha</span>
                  <span className={`font-semibold ${forcaSenha.corTexto}`}>{forcaSenha.rotulo}</span>
                </div>
                <div className="grid grid-cols-4 gap-1 h-1.5">
                  {[1, 2, 3, 4].map((passo) => (
                    <div
                      key={passo}
                      className={`rounded-full transition-colors ${
                        forcaSenha.nivel >= passo ? forcaSenha.corBarra : 'bg-slate-200'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            <FeedbackAlerta feedback={feedbackSenha} />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={salvandoSenha}
                className="h-9 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
              >
                {salvandoSenha ? (
                  <LucideIcons.Loader2 size={14} className="animate-spin" />
                ) : (
                  <LucideIcons.ShieldCheck size={14} />
                )}
                <span>Alterar senha</span>
              </button>
            </div>
          </form>
        </Card5D>
      </div>
    </div>
  );
}

export function PainelPerfilSuperAdmin() {
  const { garcomLogado } = useAppContext();
  if (!garcomLogado) return null;
  return <ConteudoPerfilSuperAdmin key={garcomLogado.id} usuario={garcomLogado} />;
}
