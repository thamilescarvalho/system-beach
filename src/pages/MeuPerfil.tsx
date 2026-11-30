// src/pages/MeuPerfil.tsx
import { useState, useEffect, useRef, type FormEvent, type ChangeEvent, type ReactNode } from 'react';
import * as LucideIcons from '../utils/lucideIcons';
import { Header } from '../components/Header';
import { AvatarUsuario } from '../components/AvatarUsuario';
import { isAvatarImagem } from '../utils/avatar';
import { useAppContext, NOME_PADRAO_SISTEMA } from '../context/AppContext';
import { supabase } from '../lib/supabase';
import { formatarTelefoneBR, validarEmail, validarTelefoneBR } from '../utils/validadores';

const EMOJIS_PERFIL = [
  '⚡', '🐋', '🌈', '🦖', '😎', '🐱',
  '🤖', '👑', '🔥', '🚀', '🍕', '🎮',
  '🌴', '🏖️', '🍹', '☀️', '🦀', '🐬'
];

type SecaoPerfilId = 'cadastro' | 'email' | 'senha';
type FeedbackEstado = { tipo: 'sucesso' | 'erro'; texto: string } | null;

const CLASSE_BOTAO_5D =
  'group rounded-full bg-linear-to-b from-emerald-600 to-emerald-800 hover:from-emerald-500 hover:to-emerald-700 disabled:from-slate-200 disabled:to-slate-200 disabled:text-slate-400 disabled:border-slate-200 disabled:shadow-none text-white text-xs font-medium border border-emerald-500/40 shadow-md shadow-emerald-600/25 hover:shadow-lg hover:shadow-emerald-600/35 hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97] disabled:hover:translate-y-0 transition-all duration-300 ease-fluid inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed';

const CLASSE_INPUT =
  'w-full h-10 px-3.5 rounded-xl bg-slate-50/75 border border-slate-200/90 focus:bg-white focus:border-emerald-600 focus:ring-3 focus:ring-emerald-500/12 text-sm text-slate-800 placeholder:text-slate-400 outline-none transition-all duration-200';

function obterEmojiInicial(avatarAtual?: string, userId?: string): string {
  if (avatarAtual && !isAvatarImagem(avatarAtual)) {
    return avatarAtual;
  }
  if (userId) {
    try {
      const salvo = localStorage.getItem(`tsystem_emoji_${userId}`);
      if (salvo && !isAvatarImagem(salvo)) return salvo;
    } catch {
      // Ignora erro de storage
    }
  }
  return '🦖';
}

function avaliarForcaSenha(senha: string): {
  nivel: 0 | 1 | 2 | 3 | 4;
  rotulo: string;
  corBarra: string;
  corTexto: string;
  minimoOk: boolean;
  mistaOk: boolean;
} {
  const minimoOk = senha.length >= 6;
  const comprimentoBom = senha.length >= 8;
  const mistaOk = /[a-zA-Z]/.test(senha) && /\d/.test(senha);
  const extraOk = /[A-Z]/.test(senha) || /[^a-zA-Z0-9]/.test(senha);

  if (!senha) {
    return {
      nivel: 0,
      rotulo: '',
      corBarra: 'bg-slate-200',
      corTexto: 'text-slate-400',
      minimoOk: false,
      mistaOk: false
    };
  }

  let pontos = 0;
  if (minimoOk) pontos += 1;
  if (comprimentoBom) pontos += 1;
  if (mistaOk) pontos += 1;
  if (extraOk) pontos += 1;

  const nivel = Math.max(1, Math.min(4, pontos)) as 1 | 2 | 3 | 4;
  if (nivel === 1) {
    return { nivel, rotulo: 'Fraca', corBarra: 'bg-rose-500', corTexto: 'text-rose-600', minimoOk, mistaOk };
  }
  if (nivel === 2) {
    return { nivel, rotulo: 'Média', corBarra: 'bg-amber-500', corTexto: 'text-amber-600', minimoOk, mistaOk };
  }
  if (nivel === 3) {
    return { nivel, rotulo: 'Forte', corBarra: 'bg-emerald-500', corTexto: 'text-emerald-600', minimoOk, mistaOk };
  }
  return { nivel, rotulo: 'Excelente', corBarra: 'bg-emerald-600', corTexto: 'text-emerald-700', minimoOk, mistaOk };
}

function FeedbackAlerta({ feedback }: { feedback: FeedbackEstado }) {
  if (!feedback) return null;
  const sucesso = feedback.tipo === 'sucesso';

  return (
    <div
      role="status"
      className={`p-3 rounded-2xl border text-xs flex items-center gap-2 transition-all duration-200 ${
        sucesso
          ? 'bg-emerald-50/90 border-emerald-200/80 text-emerald-700'
          : 'bg-rose-50/90 border-rose-200/80 text-rose-700'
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

interface SecaoExpansivelPerfilProps {
  id: SecaoPerfilId;
  titulo: string;
  resumo: string;
  icone: LucideIcons.LucideIcon;
  aberta: boolean;
  onToggle: (id: SecaoPerfilId) => void;
  children: ReactNode;
}

function SecaoExpansivelPerfil({
  id,
  titulo,
  resumo,
  icone: Icone,
  aberta,
  onToggle,
  children
}: SecaoExpansivelPerfilProps) {
  const painelId = `perfil-secao-${id}`;

  return (
    <div className="bg-slate-100/75 border border-slate-200/60 rounded-4xl p-1.5 transition-colors duration-300">
      <div
        className={`bg-white rounded-3xl border transition-all duration-300 ease-fluid overflow-hidden ${
          aberta
            ? 'border-emerald-200/80 shadow-md shadow-emerald-950/5'
            : 'border-slate-200/50 shadow-2xs hover:border-slate-300/70 hover:shadow-sm'
        }`}
      >
        <button
          type="button"
          onClick={() => onToggle(id)}
          aria-expanded={aberta}
          aria-controls={painelId}
          className="group w-full px-4 sm:px-5 py-3.5 sm:py-4 flex items-center justify-between gap-3 text-left cursor-pointer select-none transition-colors hover:bg-slate-50/50"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-2xl border flex items-center justify-center shrink-0 transition-all duration-300 ease-fluid ${
                aberta
                  ? 'bg-emerald-50 border-emerald-200/90 text-emerald-700 shadow-2xs'
                  : 'bg-slate-50 border-slate-200/80 text-slate-600 group-hover:text-slate-900'
              }`}
            >
              <Icone size={17} strokeWidth={1.85} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-medium text-slate-900 tracking-tight truncate">
                {titulo}
              </h3>
              <p className="text-xs text-slate-400 truncate mt-0.5">{resumo}</p>
            </div>
          </div>

          <span
            className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-all duration-300 ease-fluid ${
              aberta
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-slate-100/80 text-slate-400 group-hover:bg-slate-100 group-hover:text-slate-700'
            }`}
          >
            <LucideIcons.ChevronDown
              size={15}
              strokeWidth={2}
              className={`transition-transform duration-300 ease-fluid ${aberta ? 'rotate-180' : ''}`}
            />
          </span>
        </button>

        {/* Transição moderna estilo dropdown */}
        <div
          id={painelId}
          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-fluid ${
            aberta ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
          }`}
        >
          <div className="overflow-hidden">
            <div
              className={`px-4 sm:px-5 pb-5 pt-3.5 border-t border-slate-100 transition-transform duration-300 ease-fluid ${
                aberta ? 'translate-y-0' : '-translate-y-2'
              }`}
            >
              {children}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function MeuPerfil() {
  const {
    garcomLogado,
    dadosEmpresa,
    uploadFotoPerfil,
    atualizarMeuPerfil,
    alterarMeuEmail,
    alterarMinhaSenha
  } = useAppContext();

  const inputFotoRef = useRef<HTMLInputElement>(null);

  // Estados de Identidade Visual (Foto + Emoji)
  const [usuarioSyncId, setUsuarioSyncId] = useState<string | null>(() => garcomLogado?.id ?? null);
  const [nome, setNome] = useState<string>(() => garcomLogado?.nome || '');
  const [telefone, setTelefone] = useState<string>(() =>
    garcomLogado?.telefone ? formatarTelefoneBR(garcomLogado.telefone) : ''
  );
  const [emojiSelecionado, setEmojiSelecionado] = useState<string>(() =>
    obterEmojiInicial(garcomLogado?.avatar, garcomLogado?.id)
  );
  const [fotoUrl, setFotoUrl] = useState<string | null>(() =>
    isAvatarImagem(garcomLogado?.avatar) ? (garcomLogado?.avatar || null) : null
  );
  const [modoVisual, setModoVisual] = useState<'foto' | 'emoji'>(() =>
    isAvatarImagem(garcomLogado?.avatar) ? 'foto' : 'emoji'
  );
  const [seletorEmojiAberto, setSeletorEmojiAberto] = useState<boolean>(false);
  const [enviandoFoto, setEnviandoFoto] = useState<boolean>(false);
  const [salvandoAvatar, setSalvandoAvatar] = useState<boolean>(false);
  const [feedbackIdentidade, setFeedbackIdentidade] = useState<FeedbackEstado>(null);

  // Estado do Acordeão Expansivo
  const [secaoAberta, setSecaoAberta] = useState<SecaoPerfilId | null>(null);

  // Estados — Dados Cadastrais
  const [salvandoCadastro, setSalvandoCadastro] = useState<boolean>(false);
  const [feedbackCadastro, setFeedbackCadastro] = useState<FeedbackEstado>(null);

  // Estados — E-mail de Acesso
  const [novoEmail, setNovoEmail] = useState<string>(() => garcomLogado?.email || '');
  const [senhaConfirmacaoEmail, setSenhaConfirmacaoEmail] = useState<string>('');
  const [salvandoEmail, setSalvandoEmail] = useState<boolean>(false);
  const [feedbackEmail, setFeedbackEmail] = useState<FeedbackEstado>(null);

  // Estados — Segurança e Senha
  const [senhaAtual, setSenhaAtual] = useState<string>('');
  const [novaSenha, setNovaSenha] = useState<string>('');
  const [confirmarSenha, setConfirmarSenha] = useState<string>('');
  const [mostrarSenhas, setMostrarSenhas] = useState<boolean>(false);
  const [salvandoSenha, setSalvandoSenha] = useState<boolean>(false);
  const [feedbackSenha, setFeedbackSenha] = useState<FeedbackEstado>(null);

  if (garcomLogado && garcomLogado.id !== usuarioSyncId) {
    setUsuarioSyncId(garcomLogado.id);
    setNome(garcomLogado.nome || '');
    setNovoEmail(garcomLogado.email || '');
    setTelefone(garcomLogado.telefone ? formatarTelefoneBR(garcomLogado.telefone) : '');
    const temFoto = isAvatarImagem(garcomLogado.avatar);
    setFotoUrl(temFoto ? garcomLogado.avatar : null);
    setModoVisual(temFoto ? 'foto' : 'emoji');
    setEmojiSelecionado(obterEmojiInicial(garcomLogado.avatar, garcomLogado.id));
  }

  // Sincroniza metadados iniciais da sessão (telefone e emoji preferido)
  useEffect(() => {
    if (!garcomLogado) return;

    let ativo = true;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!ativo || !session?.user || session.user.id !== garcomLogado.id) return;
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
  }, [garcomLogado]);

  if (!garcomLogado) return null;

  const avatarPreview = modoVisual === 'foto' && fotoUrl ? fotoUrl : emojiSelecionado;
  const labelCargo =
    garcomLogado.cargo === 'super_admin'
      ? 'Super Admin'
      : garcomLogado.cargo === 'admin'
        ? 'Administrador'
        : 'Garçom';

  const forcaSenha = avaliarForcaSenha(novaSenha);
  const emailFoiAlterado =
    novoEmail.trim().toLowerCase() !== (garcomLogado.email || '').trim().toLowerCase();

  const persistirAvatar = async (
    avatarFinal: string,
    emojiPreferido: string,
    mensagemSucesso: string
  ) => {
    setSalvandoAvatar(true);
    setFeedbackIdentidade(null);
    try {
      await atualizarMeuPerfil({
        nome: nome.trim() || garcomLogado.nome,
        avatar: avatarFinal,
        emojiPreferido,
        telefone
      });
      setFeedbackIdentidade({ tipo: 'sucesso', texto: mensagemSucesso });
    } catch (err) {
      setFeedbackIdentidade({
        tipo: 'erro',
        texto: err instanceof Error ? err.message : 'Não foi possível atualizar o avatar.'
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
        nome: nome.trim() || garcomLogado.nome,
        avatar: urlGerada,
        emojiPreferido: emojiSelecionado,
        telefone
      });
      setFeedbackIdentidade({ tipo: 'sucesso', texto: 'Foto atualizada!' });
    } catch (err) {
      setFeedbackIdentidade({
        tipo: 'erro',
        texto: err instanceof Error ? err.message : 'Não foi possível enviar a foto.'
      });
    } finally {
      setEnviandoFoto(false);
    }
  };

  const handleSelecionarEmoji = async (itemEmoji: string) => {
    setEmojiSelecionado(itemEmoji);
    setModoVisual('emoji');
    setSeletorEmojiAberto(false);
    await persistirAvatar(itemEmoji, itemEmoji, 'Emoji do perfil atualizado!');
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

  const handleToggleSecao = (id: SecaoPerfilId) => {
    setSecaoAberta((atual) => (atual === id ? null : id));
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
        telefone
      });
      setFeedbackCadastro({ tipo: 'sucesso', texto: 'Dados cadastrais salvos!' });
    } catch (err) {
      setFeedbackCadastro({
        tipo: 'erro',
        texto: err instanceof Error ? err.message : 'Erro ao salvar os dados cadastrais.'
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
        texto: err instanceof Error ? err.message : 'Não foi possível alterar o e-mail.'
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
        texto: err instanceof Error ? err.message : 'Não foi possível alterar a senha.'
      });
    } finally {
      setSalvandoSenha(false);
    }
  };

  const resumoCadastro = telefone
    ? `${nome.trim() || garcomLogado.nome} · ${telefone}`
    : nome.trim() || garcomLogado.nome;

  return (
    <div className="min-h-dvh w-full overflow-x-hidden bg-white font-sans flex flex-col relative antialiased text-slate-800 md:pl-18">
      <Header />

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 md:px-8 pt-20 pb-28 md:pt-24 md:pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
          {/* COLUNA ESQUERDA: IDENTIDADE COMPACTA (AVATAR + CAMERA/EMOJI + BOTÃO 5D) */}
          <div className="lg:col-span-5">
            <div className="bg-slate-100/75 border border-slate-200/60 rounded-4xl p-1.5">
              <div className="relative bg-white rounded-3xl border border-slate-200/50 p-5 sm:p-6 flex flex-col items-center text-center shadow-2xs overflow-hidden">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-linear-to-b from-emerald-50/45 via-slate-50/30 to-transparent"
                />

                {/* Avatar circular com botões acoplados: Câmera + Emoji */}
                <div className="relative z-10 inline-flex items-center justify-center">
                  <AvatarUsuario
                    avatar={avatarPreview}
                    nome={nome || garcomLogado.nome}
                    className="w-24 h-24 rounded-full bg-slate-100 border-2 border-white ring-1 ring-slate-200/90 shadow-md shadow-slate-900/8"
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
                        ? 'bg-emerald-600 text-white shadow-emerald-600/30'
                        : 'bg-white hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 ring-1 ring-slate-200/90 shadow-slate-900/10'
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

                <h2 className="relative z-10 mt-4 text-base font-semibold text-slate-900 tracking-tight truncate max-w-full">
                  {nome.trim() || garcomLogado.nome}
                </h2>
                <p className="relative z-10 text-xs text-slate-400 truncate max-w-full mt-0.5">
                  {garcomLogado.email || 'Sem e-mail vinculado'}
                </p>

                <div className="relative z-10 mt-2.5 flex items-center justify-center gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 bg-emerald-50/80 border border-emerald-200/70 px-2.5 py-0.5 rounded-full">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    {labelCargo}
                  </span>
                  <span className="text-[11px] font-medium text-slate-500 bg-slate-50 border border-slate-200/70 px-2.5 py-0.5 rounded-full truncate max-w-48">
                    {dadosEmpresa?.nome_fantasia || NOME_PADRAO_SISTEMA}
                  </span>
                </div>

                {/* Botão compacto 5D no padrão verde-esmeralda do sistema */}
                <div className="relative z-10 mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => inputFotoRef.current?.click()}
                    disabled={enviandoFoto || salvandoAvatar}
                    title="Enviar foto (JPG, PNG ou WEBP)"
                    className={`${CLASSE_BOTAO_5D} h-8 px-4`}
                  >
                    {enviandoFoto ? (
                      <LucideIcons.Loader2 size={13} className="animate-spin" />
                    ) : (
                      <LucideIcons.Upload
                        size={13}
                        strokeWidth={2}
                        className="transition-transform duration-300 group-hover:-translate-y-0.5"
                      />
                    )}
                    <span>{fotoUrl && modoVisual === 'foto' ? 'Trocar foto' : 'Enviar foto'}</span>
                  </button>

                  {fotoUrl && modoVisual === 'emoji' && (
                    <button
                      type="button"
                      onClick={handleRestaurarFoto}
                      disabled={salvandoAvatar}
                      className="h-8 px-3.5 rounded-full bg-white hover:bg-emerald-50/70 text-slate-700 hover:text-emerald-700 border border-slate-200/90 hover:border-emerald-200 shadow-2xs hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.97] text-xs font-medium inline-flex items-center gap-1.5 transition-all duration-300 ease-fluid cursor-pointer"
                    >
                      <LucideIcons.Image size={13} strokeWidth={1.9} />
                      <span>Usar foto</span>
                    </button>
                  )}
                </div>

                {/* Gaveta expansiva de Emoji (oculta por padrão; abre ao tocar no botão emoji da foto) */}
                <div
                  className={`relative z-10 w-full grid transition-[grid-template-rows,opacity,margin] duration-300 ease-fluid ${
                    seletorEmojiAberto
                      ? 'grid-rows-[1fr] opacity-100 mt-4'
                      : 'grid-rows-[0fr] opacity-0 mt-0 pointer-events-none'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="bg-slate-50/90 border border-slate-200/70 rounded-2xl p-3 text-left">
                      <div className="flex items-center justify-between mb-2 px-0.5">
                        <span className="text-[11px] font-medium text-slate-500">
                          Escolha um emoji
                        </span>
                        {fotoUrl && (
                          <button
                            type="button"
                            onClick={handleRemoverFoto}
                            disabled={salvandoAvatar}
                            className="text-[11px] font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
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
                              className={`h-9 rounded-xl text-lg flex items-center justify-center transition-all duration-200 cursor-pointer active:scale-90 ${
                                ativo
                                  ? 'bg-emerald-50 border-2 border-emerald-500 shadow-2xs scale-105'
                                  : 'bg-white hover:bg-emerald-50/60 border border-slate-200/60 hover:border-emerald-200'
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
                  <div className="relative z-10 w-full mt-3 text-left">
                    <FeedbackAlerta feedback={feedbackIdentidade} />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* COLUNA DIREITA: SEÇÕES EXPANSIVAS EM DROPDOWN MODERNO */}
          <div className="lg:col-span-7 space-y-3">
            {/* 1. DADOS CADASTRAIS */}
            <SecaoExpansivelPerfil
              id="cadastro"
              titulo="Dados Cadastrais"
              resumo={resumoCadastro}
              icone={LucideIcons.UserRound}
              aberta={secaoAberta === 'cadastro'}
              onToggle={handleToggleSecao}
            >
              <form onSubmit={handleSalvarCadastro} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      Nome de exibição
                    </label>
                    <input
                      type="text"
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                      placeholder="Seu nome completo"
                      maxLength={60}
                      className={CLASSE_INPUT}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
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

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      Nível de acesso
                    </label>
                    <div className="w-full h-10 px-3.5 rounded-xl bg-slate-100/80 border border-slate-200/70 text-xs font-medium text-slate-500 flex items-center justify-between">
                      <span>{labelCargo}</span>
                      <LucideIcons.Lock size={13} className="text-slate-400" />
                    </div>
                  </div>
                </div>

                <FeedbackAlerta feedback={feedbackCadastro} />

                <div className="flex justify-end pt-0.5">
                  <button
                    type="submit"
                    disabled={salvandoCadastro}
                    className={`${CLASSE_BOTAO_5D} h-9 px-4.5`}
                  >
                    {salvandoCadastro ? (
                      <LucideIcons.Loader2 size={14} className="animate-spin" />
                    ) : (
                      <LucideIcons.Check size={14} strokeWidth={2.2} />
                    )}
                    <span>Salvar dados</span>
                  </button>
                </div>
              </form>
            </SecaoExpansivelPerfil>

            {/* 2. E-MAIL DE ACESSO */}
            <SecaoExpansivelPerfil
              id="email"
              titulo="E-mail de Acesso"
              resumo={garcomLogado.email || 'Nenhum e-mail vinculado'}
              icone={LucideIcons.Mail}
              aberta={secaoAberta === 'email'}
              onToggle={handleToggleSecao}
            >
              <form onSubmit={handleSalvarEmail} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className={emailFoiAlterado ? 'sm:col-span-1' : 'sm:col-span-2'}>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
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
                      <label className="block text-xs font-medium text-slate-600 mb-1.5">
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

                <div className="flex justify-end pt-0.5">
                  <button
                    type="submit"
                    disabled={salvandoEmail || !emailFoiAlterado}
                    className={`${CLASSE_BOTAO_5D} h-9 px-4.5`}
                  >
                    {salvandoEmail ? (
                      <LucideIcons.Loader2 size={14} className="animate-spin" />
                    ) : (
                      <LucideIcons.MailCheck size={14} strokeWidth={2} />
                    )}
                    <span>Atualizar e-mail</span>
                  </button>
                </div>
              </form>
            </SecaoExpansivelPerfil>

            {/* 3. SEGURANÇA E SENHA */}
            <SecaoExpansivelPerfil
              id="senha"
              titulo="Segurança e Senha"
              resumo="Alterar senha de acesso"
              icone={LucideIcons.KeyRound}
              aberta={secaoAberta === 'senha'}
              onToggle={handleToggleSecao}
            >
              <form onSubmit={handleSalvarSenha} className="space-y-3.5">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setMostrarSenhas((v) => !v)}
                    className="text-xs font-medium text-slate-500 hover:text-emerald-700 inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    {mostrarSenhas ? <LucideIcons.EyeOff size={14} /> : <LucideIcons.Eye size={14} />}
                    <span>{mostrarSenhas ? 'Ocultar senhas' : 'Mostrar senhas'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      Senha atual
                    </label>
                    <input
                      type={mostrarSenhas ? 'text' : 'password'}
                      value={senhaAtual}
                      onChange={(e) => setSenhaAtual(e.target.value)}
                      placeholder="••••••"
                      autoComplete="current-password"
                      className={CLASSE_INPUT}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      Nova senha
                    </label>
                    <input
                      type={mostrarSenhas ? 'text' : 'password'}
                      value={novaSenha}
                      onChange={(e) => setNovaSenha(e.target.value)}
                      placeholder="Mín. 6 caracteres"
                      autoComplete="new-password"
                      className={CLASSE_INPUT}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1.5">
                      Confirmar nova senha
                    </label>
                    <input
                      type={mostrarSenhas ? 'text' : 'password'}
                      value={confirmarSenha}
                      onChange={(e) => setConfirmarSenha(e.target.value)}
                      placeholder="Repita a senha"
                      autoComplete="new-password"
                      className={CLASSE_INPUT}
                    />
                  </div>
                </div>

                {/* Indicador inteligente de força da senha em tempo real */}
                {novaSenha.length > 0 && (
                  <div className="rounded-2xl bg-slate-50/80 border border-slate-200/60 p-3 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500 font-medium">Força da nova senha</span>
                      <span className={`font-semibold ${forcaSenha.corTexto}`}>{forcaSenha.rotulo}</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`h-1.5 rounded-full transition-colors duration-300 ${
                            forcaSenha.nivel >= step ? forcaSenha.corBarra : 'bg-slate-200/80'
                          }`}
                        />
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 pt-0.5">
                      <span className={`inline-flex items-center gap-1 ${forcaSenha.minimoOk ? 'text-emerald-700' : ''}`}>
                        <LucideIcons.Check size={12} strokeWidth={2.2} />
                        Mín. 6 caracteres
                      </span>
                      <span className={`inline-flex items-center gap-1 ${forcaSenha.mistaOk ? 'text-emerald-700' : ''}`}>
                        <LucideIcons.Check size={12} strokeWidth={2.2} />
                        Letras e números
                      </span>
                      {confirmarSenha.length > 0 && (
                        <span
                          className={`inline-flex items-center gap-1 ${
                            novaSenha === confirmarSenha ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          <LucideIcons.Check size={12} strokeWidth={2.2} />
                          {novaSenha === confirmarSenha ? 'Senhas conferem' : 'Senhas não conferem'}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <FeedbackAlerta feedback={feedbackSenha} />

                <div className="flex justify-end pt-0.5">
                  <button
                    type="submit"
                    disabled={salvandoSenha}
                    className={`${CLASSE_BOTAO_5D} h-9 px-4.5`}
                  >
                    {salvandoSenha ? (
                      <LucideIcons.Loader2 size={14} className="animate-spin" />
                    ) : (
                      <LucideIcons.ShieldCheck size={14} strokeWidth={2} />
                    )}
                    <span>Atualizar senha</span>
                  </button>
                </div>
              </form>
            </SecaoExpansivelPerfil>
          </div>
        </div>
      </main>
    </div>
  );
}
