// src/pages/AdminUsuarios.tsx
import { useState, useEffect, useMemo } from 'react';
import { useAppContext } from '../context/AppContext';
import { Header } from '../components/Header';
import { AvatarUsuario } from '../components/AvatarUsuario';
import { MatrizPermissoesUsuario } from '../components/MatrizPermissoesUsuario';
import { supabase } from '../lib/supabase';
import type { Garcom, ModuloPermissao, PermissoesUsuario } from '../types';
import * as LucideIcons from '../utils/lucideIcons';
import { ModalConfirmacao } from '../components/ModalConfirmacao';
import { obterUrlBaseSistema } from '../utils/configuracoesSaaS';
import {
  CATALOGO_PERMISSOES,
  MODULOS_ADICIONAIS,
  contarPermissoesAtivas,
  normalizarPermissoesUsuario,
  obterPermissoesPadraoPorCargo,
  type PresetPermissao
} from '../utils/permissoes';

const AVATARES_DISPONIVEIS = ['⚡', '🐋', '🌈', '🦖', '😎', '🐱', '🤖', '👑', '🔥', '🚀', '🍕', '🎮'];

interface SeletorAvatarProps {
  avatarAtual: string;
  setAvatar: (avatar: string) => void;
  opcoes: string[];
}

const SeletorAvatarDropdown = ({ avatarAtual, setAvatar, opcoes }: SeletorAvatarProps) => {
  const [aberto, setAberto] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setAberto(!aberto)}
        className="flex items-center gap-1.5 bg-slate-50 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-200 p-2 rounded-full transition-all duration-200 group active:scale-95 cursor-pointer"
      >
        <AvatarUsuario
          avatar={avatarAtual}
          className="w-9 h-9 bg-white shadow-xs border border-slate-100 rounded-full group-hover:scale-105 transition-transform"
          emojiClassName="text-xl"
        />
        <LucideIcons.ChevronDown
          size={14}
          className={`text-slate-400 transition-transform duration-200 ${aberto ? 'rotate-180' : ''}`}
        />
      </button>

      {aberto && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setAberto(false)} />
          <div className="absolute top-full left-0 mt-2 bg-white rounded-3xl p-3 shadow-xl border border-slate-100 z-50 w-64 animate-in fade-in zoom-in-95 duration-200">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2 px-1 text-center">
              Selecione o Avatar
            </p>
            <div className="grid grid-cols-4 gap-2">
              {opcoes.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => {
                    setAvatar(a);
                    setAberto(false);
                  }}
                  className={`w-11 h-11 rounded-2xl text-xl flex items-center justify-center transition-all duration-200 active:scale-90 cursor-pointer ${
                    avatarAtual === a
                      ? 'bg-emerald-50 border-2 border-emerald-600 shadow-xs scale-105'
                      : 'bg-slate-100 border border-transparent hover:bg-slate-200 hover:scale-105'
                  }`}
                >
                  {a}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export function AdminUsuarios() {
  const contexto = useAppContext();
  const garcomLogado = contexto.garcomLogado;

  const [toast, setToast] = useState<{ mensagem: string; tipo: 'sucesso' | 'erro' } | null>(null);
  const [loading, setLoading] = useState(false);

  const mostrarToast = (mensagem: string, tipo: 'sucesso' | 'erro' = 'sucesso') => {
    setToast({ mensagem, tipo });
    setTimeout(() => setToast(null), 4500);
  };

  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [avatar, setAvatar] = useState(AVATARES_DISPONIVEIS[0]);
  const [cargo, setCargo] = useState<'admin' | 'garcom'>('garcom');
  const [permissoes, setPermissoes] = useState<PermissoesUsuario>(() =>
    obterPermissoesPadraoPorCargo('garcom')
  );
  const [mostrarSenha, setMostrarSenha] = useState(false);

  const [usuarioEditando, setUsuarioEditando] = useState<Garcom | null>(null);
  const [modalPermissoesAberto, setModalPermissoesAberto] = useState(false);
  const [usuarioPermissoesDireta, setUsuarioPermissoesDireta] = useState<Garcom | null>(null);
  const [permissoesDiretas, setPermissoesDiretas] = useState<PermissoesUsuario>(() =>
    obterPermissoesPadraoPorCargo('garcom')
  );
  const [cargoDireto, setCargoDireto] = useState<'admin' | 'garcom'>('garcom');
  const [salvandoPermissoesDiretas, setSalvandoPermissoesDiretas] = useState(false);
  const [modalConfirmacao, setModalConfirmacao] = useState<{
    aberto: boolean;
    titulo: string;
    descricao: string;
    textoConfirmar?: string;
    textoCancelar?: string;
    tipo?: 'perigo' | 'aviso' | 'primario';
    onConfirmar: () => void | Promise<void>;
  }>({
    aberto: false,
    titulo: '',
    descricao: '',
    onConfirmar: () => {}
  });

  const fecharConfirmacao = () => {
    setModalConfirmacao((prev) => ({ ...prev, aberto: false }));
  };

  useEffect(() => {
    if (usuarioEditando || modalPermissoesAberto) document.body.style.overflow = 'hidden';
    else document.body.style.overflow = 'auto';
    return () => {
      document.body.style.overflow = 'auto';
    };
  }, [usuarioEditando, modalPermissoesAberto]);

  useEffect(() => {
    if (!modalPermissoesAberto && !usuarioEditando) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (modalPermissoesAberto && !salvandoPermissoesDiretas) {
        setModalPermissoesAberto(false);
        setUsuarioPermissoesDireta(null);
        return;
      }
      if (usuarioEditando && !loading) {
        setNome('');
        setEmail('');
        setSenha('');
        setCargo('garcom');
        setPermissoes(obterPermissoesPadraoPorCargo('garcom'));
        setAvatar(AVATARES_DISPONIVEIS[0]);
        setMostrarSenha(false);
        setUsuarioEditando(null);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [modalPermissoesAberto, usuarioEditando, salvandoPermissoesDiretas, loading]);

  const limparFormulario = () => {
    setNome('');
    setEmail('');
    setSenha('');
    setCargo('garcom');
    setPermissoes(obterPermissoesPadraoPorCargo('garcom'));
    setAvatar(AVATARES_DISPONIVEIS[0]);
    setMostrarSenha(false);
    setUsuarioEditando(null);
    setModalPermissoesAberto(false);
    setUsuarioPermissoesDireta(null);
  };

  const abrirModalEditar = (usuario: Garcom) => {
    setUsuarioEditando(usuario);
    setNome(usuario.nome);
    setEmail(usuario.email || '');
    setCargo(usuario.cargo === 'admin' ? 'admin' : 'garcom');
    setPermissoes(normalizarPermissoesUsuario(usuario));
    setAvatar(usuario.avatar || AVATARES_DISPONIVEIS[0]);
    setSenha('');
  };

  const abrirModalPermissoesFormulario = () => {
    setUsuarioPermissoesDireta(null);
    setModalPermissoesAberto(true);
  };

  const abrirModalPermissoesDireta = (usuario: Garcom) => {
    setUsuarioPermissoesDireta(usuario);
    setCargoDireto(usuario.cargo === 'admin' ? 'admin' : 'garcom');
    setPermissoesDiretas(normalizarPermissoesUsuario(usuario));
    setModalPermissoesAberto(true);
  };

  const fecharModalPermissoes = () => {
    if (salvandoPermissoesDiretas) return;
    setModalPermissoesAberto(false);
    setUsuarioPermissoesDireta(null);
  };

  const moduloContratado = contexto.moduloContratado;
  const modulosNaoContratados = useMemo(
    () =>
      new Set<ModuloPermissao>(
        Array.from(MODULOS_ADICIONAIS).filter((mod) => !moduloContratado(mod))
      ),
    [moduloContratado]
  );

  const filtrarPermissoesContratadas = (alvo: PermissoesUsuario): PermissoesUsuario => {
    if (modulosNaoContratados.size === 0) return alvo;
    const limpo: PermissoesUsuario = { ...alvo };
    for (const mod of modulosNaoContratados) {
      limpo[mod] = false;
    }
    return limpo;
  };

  const handleAlterarCargo = (novoCargo: 'admin' | 'garcom') => {
    setCargo(novoCargo);
    setPermissoes(filtrarPermissoesContratadas(obterPermissoesPadraoPorCargo(novoCargo)));
  };

  const handleAlterarModuloPermissao = (modulo: ModuloPermissao, permitido: boolean) => {
    if (modulosNaoContratados.has(modulo)) return;
    if (usuarioPermissoesDireta) {
      setPermissoesDiretas((prev) => ({ ...prev, [modulo]: permitido }));
      return;
    }
    setPermissoes((prev) => ({ ...prev, [modulo]: permitido }));
  };

  const handleAplicarPreset = (preset: PresetPermissao) => {
    const filtradas = filtrarPermissoesContratadas({ ...preset.permissoes });
    if (usuarioPermissoesDireta) {
      setCargoDireto(preset.cargoSugerido);
      setPermissoesDiretas(filtradas);
      return;
    }
    setCargo(preset.cargoSugerido);
    setPermissoes(filtradas);
  };

  const handleSalvarPermissoesDiretas = async () => {
    if (!usuarioPermissoesDireta) {
      fecharModalPermissoes();
      return;
    }

    if (usuarioPermissoesDireta.cargo === 'super_admin') {
      fecharModalPermissoes();
      return;
    }

    setSalvandoPermissoesDiretas(true);
    try {
      const base = filtrarPermissoesContratadas(permissoesDiretas);
      const permissoesFinais: PermissoesUsuario =
        usuarioPermissoesDireta.id === garcomLogado?.id
          ? { ...base, equipe: true }
          : base;

      await contexto.editarUsuario(usuarioPermissoesDireta.id, {
        cargo: cargoDireto,
        permissoes: permissoesFinais
      });

      mostrarToast(`Permissões de ${usuarioPermissoesDireta.nome} atualizadas!`, 'sucesso');
      setModalPermissoesAberto(false);
      setUsuarioPermissoesDireta(null);
    } catch (error: unknown) {
      console.error(error);
      const msg = error instanceof Error ? error.message : 'Erro ao atualizar permissões.';
      mostrarToast(msg, 'erro');
    } finally {
      setSalvandoPermissoesDiretas(false);
    }
  };

  const persistirPermissoesPosCriacao = async (userId: string, empresaId: string) => {
    try {
      const chave = `tsystem_permissoes_usuarios_${empresaId}`;
      const raw = localStorage.getItem(chave);
      const mapa = raw ? (JSON.parse(raw) as Record<string, PermissoesUsuario>) : {};
      mapa[userId] = permissoes;
      localStorage.setItem(chave, JSON.stringify(mapa));
    } catch {
      // Ignora erro de armazenamento local
    }
    await supabase
      .from('usuarios')
      .update({ permissoes })
      .eq('id', userId)
      .eq('empresa_id', empresaId)
      .then(() => null, () => null);
  };

  // HANDLER: CRIAR USUÁRIO
  const handleCriarUsuario = async (e: React.FormEvent) => {
    e.preventDefault();
    if (nome.trim().length < 3) {
      mostrarToast('O nome deve ter no mínimo 3 letras.', 'erro');
      return;
    }
    if (!email.trim().includes('@')) {
      mostrarToast('Informe um e-mail válido.', 'erro');
      return;
    }
    if (senha.length < 6) {
      mostrarToast('A senha deve ter no mínimo 6 caracteres.', 'erro');
      return;
    }

    setLoading(true);

    try {
      const emailLimpo = email.trim().toLowerCase();
      const empresaAlvoId = garcomLogado?.empresaId;

      if (!empresaAlvoId) {
        throw new Error('Identificador do estabelecimento não encontrado na sessão.');
      }

      const payloadRpcBase = {
        p_email: emailLimpo,
        p_senha: senha,
        p_nome: nome.trim(),
        p_cargo: cargo,
        p_avatar: avatar,
        p_empresa_id: empresaAlvoId
      };

      // 1. Tenta a RPC atômica no PostgreSQL com p_permissoes (e fallback sem p_permissoes se migration pendente)
      let { data: rpcData, error: rpcError } = await supabase.rpc(
        'admin_criar_usuario_estabelecimento',
        { ...payloadRpcBase, p_permissoes: permissoes }
      );

      if (
        rpcError &&
        (rpcError.message?.includes('p_permissoes') ||
          rpcError.code === 'PGRST202' ||
          rpcError.message?.includes('Could not find'))
      ) {
        const retry = await supabase.rpc('admin_criar_usuario_estabelecimento', payloadRpcBase);
        rpcData = retry.data;
        rpcError = retry.error;
      }

      if (!rpcError && rpcData && typeof rpcData === 'object' && 'user_id' in rpcData) {
        const createdId = String((rpcData as { user_id: string }).user_id);
        await persistirPermissoesPosCriacao(createdId, empresaAlvoId);
        await contexto.carregarDados(true);
        mostrarToast(`Usuário ${nome.trim()} criado com sucesso!`, 'sucesso');
        limparFormulario();
        return;
      }

      // 2. Fallback para Edge Function admin-auth
      const { data: fnData, error: fnError } = await supabase.functions.invoke('admin-auth', {
        body: {
          action: 'createUser',
          newEmail: emailLimpo,
          password: senha,
          nome: nome.trim(),
          cargo,
          avatar,
          empresaId: empresaAlvoId,
          permissoes
        }
      });

      if (!fnError && fnData?.user?.id) {
        const fallbackUserId = fnData.user.id as string;
        await contexto.adicionarUsuario({
          id: fallbackUserId,
          nome: nome.trim(),
          email: emailLimpo,
          cargo,
          avatar,
          status: 'ativo',
          empresaId: empresaAlvoId,
          permissoes
        });
        mostrarToast(`Usuário ${nome.trim()} criado com sucesso!`, 'sucesso');
        limparFormulario();
        return;
      }

      if (rpcError?.message?.includes('permission denied for function')) {
        throw new Error(
          'Permissão de execução pendente na função do banco. Execute a migration SQL no Supabase SQL Editor.'
        );
      }

      let msgErro = rpcError?.message;
      if (fnError && typeof fnError === 'object' && 'context' in fnError) {
        try {
          const corpo = await (fnError as { context: Response }).context.json();
          if (corpo?.error) msgErro = corpo.error;
          else if (corpo?.message) msgErro = corpo.message;
        } catch {
          msgErro = fnError.message;
        }
      } else if (fnError?.message) {
        msgErro = fnError.message;
      } else if ((fnData as { error?: string } | null)?.error) {
        msgErro = (fnData as { error?: string }).error!;
      }
      throw new Error(msgErro || 'Erro ao criar usuário.');
    } catch (error: unknown) {
      console.error(error);
      if (error instanceof Error) {
        if (error.message.includes('already registered') || error.message.includes('já está cadastrado')) {
          mostrarToast('Este e-mail já está em uso no sistema.', 'erro');
        } else {
          mostrarToast(error.message, 'erro');
        }
      } else {
        mostrarToast('Ocorreu um erro inesperado ao salvar o usuário.', 'erro');
      }
    } finally {
      setLoading(false);
    }
  };

  // HANDLER: SALVAR EDIÇÃO GERAL E PERMISSÕES
  const handleSalvarEdicao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usuarioEditando) return;
    if (nome.trim().length < 3) {
      mostrarToast('O nome deve ter no mínimo 3 letras.', 'erro');
      return;
    }
    if (!email.trim().includes('@')) {
      mostrarToast('Informe um e-mail válido.', 'erro');
      return;
    }

    setLoading(true);

    try {
      const emailFinal = email.trim().toLowerCase();
      const ehSuperAdminAlvo = usuarioEditando.cargo === 'super_admin';
      const permissoesFinais: PermissoesUsuario | undefined = ehSuperAdminAlvo
        ? undefined
        : usuarioEditando.id === garcomLogado?.id
          ? { ...permissoes, equipe: true }
          : permissoes;

      await contexto.editarUsuario(usuarioEditando.id, {
        nome: nome.trim(),
        email: emailFinal,
        cargo: ehSuperAdminAlvo ? 'super_admin' : cargo,
        avatar,
        ...(permissoesFinais ? { permissoes: permissoesFinais } : {})
      });

      mostrarToast(`Perfil e permissões de ${nome.trim()} atualizados.`, 'sucesso');
      limparFormulario();
    } catch (error: unknown) {
      console.error(error);
      const msg = error instanceof Error ? error.message : 'Erro ao atualizar o usuário.';
      mostrarToast(msg, 'erro');
    } finally {
      setLoading(false);
    }
  };

  // HANDLER: RESET DE SENHA
  const handleResetarSenha = async () => {
    if (!email || !usuarioEditando) return;
    const emailAlvo = email.trim().toLowerCase();
    setLoading(true);
    try {
      if (emailAlvo !== (usuarioEditando.email || '').trim().toLowerCase()) {
        await contexto.editarUsuario(usuarioEditando.id, {
          nome: nome.trim(),
          email: emailAlvo,
          cargo: usuarioEditando.cargo === 'super_admin' ? 'super_admin' : cargo,
          avatar
        });
        setUsuarioEditando((prev) => (prev ? { ...prev, email: emailAlvo } : null));
      }

      const { error } = await supabase.auth.resetPasswordForEmail(emailAlvo, {
        redirectTo: `${obterUrlBaseSistema()}/login?modo=redefinir-senha`
      });
      if (error) throw error;
      mostrarToast(`Link de redefinição de senha enviado para ${emailAlvo}!`, 'sucesso');
      limparFormulario();
    } catch (error: unknown) {
      console.error(error);
      const msg = error instanceof Error ? error.message : 'Erro ao enviar e-mail de redefinição.';
      mostrarToast(msg, 'erro');
    } finally {
      setLoading(false);
    }
  };

  // HANDLER: BLOQUEAR / DESBLOQUEAR
  const handleToggleBloqueio = async () => {
    if (!usuarioEditando) return;

    const statusAtual = usuarioEditando.status || 'ativo';
    const novoStatus = statusAtual === 'bloqueado' ? 'ativo' : 'bloqueado';

    setLoading(true);
    try {
      await contexto.editarUsuario(usuarioEditando.id, {
        status: novoStatus
      });

      mostrarToast(
        `Usuário ${novoStatus === 'bloqueado' ? 'bloqueado' : 'desbloqueado'} com sucesso!`,
        'sucesso'
      );
      limparFormulario();
    } catch (error) {
      console.error(error);
      mostrarToast('Erro ao alterar status do usuário.', 'erro');
    } finally {
      setLoading(false);
    }
  };

  // HANDLER: EXCLUIR USUÁRIO
  const excluirUsuario = (id: string, nomeUsuario: string) => {
    if (id === garcomLogado?.id) {
      mostrarToast('Você não pode excluir a sua própria conta.', 'erro');
      return;
    }

    setModalConfirmacao({
      aberto: true,
      titulo: 'Remover Colaborador?',
      descricao: `Deseja remover permanentemente o acesso de "${nomeUsuario}" ao sistema? Esta ação não pode ser desfeita.`,
      textoConfirmar: 'Remover Acesso',
      tipo: 'perigo',
      onConfirmar: async () => {
        fecharConfirmacao();
        try {
          await contexto.removerUsuario(id);
          mostrarToast('Usuário removido com sucesso.', 'sucesso');
          setUsuarioEditando(null);
        } catch (error) {
          console.error('Erro ao excluir:', error);
          mostrarToast('Ocorreu um erro ao excluir o usuário.', 'erro');
        }
      }
    });
  };

  const ehSuperAdminEmEdicao = usuarioEditando?.cargo === 'super_admin';
  const bloquearEdicaoSuperAdmin =
    ehSuperAdminEmEdicao && garcomLogado?.cargo !== 'super_admin';

  const modulosDisponiveisEmpresa = CATALOGO_PERMISSOES.filter(
    (m) => !modulosNaoContratados.has(m.id)
  );
  const totalModulosCatalogo = modulosDisponiveisEmpresa.length;
  const modulosAtivosFormulario = modulosDisponiveisEmpresa.filter((m) => permissoes[m.id]);
  const qtdAtivasFormulario = contarPermissoesAtivas(permissoes, modulosNaoContratados);

  const permissoesNoModal = usuarioPermissoesDireta ? permissoesDiretas : permissoes;
  const nomeAlvoModalPermissoes = usuarioPermissoesDireta
    ? usuarioPermissoesDireta.nome
    : usuarioEditando
      ? nome.trim() || usuarioEditando.nome
      : nome.trim() || 'Novo Colaborador';
  const ehSuperAdminModalPermissoes =
    usuarioPermissoesDireta?.cargo === 'super_admin' ||
    (!usuarioPermissoesDireta && ehSuperAdminEmEdicao);
  const qtdAtivasModal = ehSuperAdminModalPermissoes
    ? CATALOGO_PERMISSOES.length
    : contarPermissoesAtivas(permissoesNoModal, modulosNaoContratados);
  const totalModulosModal = ehSuperAdminModalPermissoes
    ? CATALOGO_PERMISSOES.length
    : totalModulosCatalogo;
  const protegerPropriaContaModalPermissoes = usuarioPermissoesDireta
    ? usuarioPermissoesDireta.id === garcomLogado?.id
    : usuarioEditando?.id === garcomLogado?.id;

  return (
    <div className="min-h-dvh w-full bg-slate-50 selection:bg-emerald-200 selection:text-emerald-950 text-slate-800 flex flex-col relative pt-20 md:pt-24 md:pl-18 pb-28 md:pb-14 font-sans overflow-x-hidden">
      {/* NOTIFICAÇÃO FLUTUANTE */}
      {toast && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-100 pointer-events-none animate-in fade-in slide-in-from-top-4 duration-300 w-11/12 max-w-sm flex justify-center">
          <div
            className={`px-5 py-3.5 rounded-2xl shadow-xl border backdrop-blur-xl flex items-center gap-3 text-xs sm:text-sm font-semibold tracking-tight ${
              toast.tipo === 'sucesso'
                ? 'bg-slate-900 text-emerald-400 border-emerald-500/30'
                : 'bg-slate-900 text-rose-400 border-rose-500/30'
            }`}
          >
            {toast.tipo === 'sucesso' ? (
              <LucideIcons.CheckCircle2 size={18} className="shrink-0" />
            ) : (
              <LucideIcons.AlertCircle size={18} className="shrink-0" />
            )}
            <span className="truncate">{toast.mensagem}</span>
          </div>
        </div>
      )}

      {/* HEADER */}
      <Header />

      {/* CONTEÚDO PRINCIPAL */}
      <main className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-3 md:mt-6 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LADO ESQUERDO: FORMULÁRIO DE CRIAÇÃO + CONTROLE DE PERMISSÕES */}
          <section className="lg:col-span-6 xl:col-span-6 bg-white p-5 sm:p-6 md:p-7 rounded-4xl shadow-xs border border-slate-200">
            <div className="flex items-center gap-3.5 mb-5 pb-4 border-b border-slate-100">
              <div className="w-10 h-10 rounded-4xl bg-slate-50 text-slate-600 flex items-center justify-center shrink-0 border border-slate-200/70">
                <LucideIcons.UserPlus size={20} strokeWidth={1.5} />
              </div>
              <div className="min-w-0">
                <h2 className="text-[14px] font-medium text-slate-900 uppercase tracking-wider truncate">
                  Criar Usuário
                </h2>
                <p className="text-xs text-slate-400 mt-0.5 truncate">
                  Defina as permissões do usuário.
                </p>
              </div>
            </div>

            <form onSubmit={handleCriarUsuario} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-4 items-center">
                {/* Avatar Selector */}
                <div>
                  <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wider block mb-1.5 pl-1">
                    Avatar
                  </label>
                  <SeletorAvatarDropdown
                    avatarAtual={avatar}
                    setAvatar={setAvatar}
                    opcoes={AVATARES_DISPONIVEIS}
                  />
                </div>

                {/* Criar Usuário */}
                <div>
                  <label className="text-[11px] font-medium text-slate-500 uppercase tracking-wider block mb-1.5 pl-1">
                    Usuário
                  </label>
                  <div className="relative">
                    <LucideIcons.User
                      size={15}
                      className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="text"
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                      className="w-full bg-slate-50 h-11 pl-11 pr-4 rounded-4xl outline-none focus:border-emerald-200 focus:bg-white focus:ring-2 focus:ring-emerald-100 font-medium text-sm uppercase text-slate-800 border border-slate-200 transition-all placeholder:text-slate-400"
                      required
                    />
                  </div>
                </div>
              </div>

              {/* E-mail e Senha */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="text-xs font-medium text-slate-500 uppercase tracking-wider block mb-1.5 pl-1">
                    E-mail
                  </label>
                  <div className="relative">
                    <LucideIcons.Mail
                      size={15}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full bg-slate-50 h-11 pl-10 pr-3.5 rounded-4xl outline-none focus:border-emerald-200 focus:bg-white focus:ring-2 focus:ring-emerald-100 font-medium text-sm text-slate-800 border border-slate-200 transition-all placeholder:text-slate-400"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-500 uppercase tracking-wider block mb-1.5 pl-1">
                    Senha
                  </label>
                  <div className="relative">
                    <LucideIcons.Lock
                      size={15}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type={mostrarSenha ? 'text' : 'password'}
                      placeholder="Mín. 6 dígitos"
                      value={senha}
                      onChange={(e) => setSenha(e.target.value)}
                      minLength={6}
                      className="w-full bg-slate-50 h-11 pl-10 pr-10 rounded-4xl outline-none focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-100 font-medium text-sm text-slate-800 border border-slate-200 transition-all placeholder:text-slate-400"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setMostrarSenha(!mostrarSenha)}
                      aria-label={mostrarSenha ? 'Ocultar senha' : 'Mostrar senha'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition-colors bg-white w-7 h-7 rounded-full flex items-center justify-center shadow-xs cursor-pointer"
                    >
                      {mostrarSenha ? <LucideIcons.EyeOff size={13} /> : <LucideIcons.Eye size={13} />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Perfil */}
              <div>
                <label className="text-xs font-medium text-slate-500 uppercase tracking-wider block mb-1.5 pl-1">
                  Perfil
                </label>
                <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-4xl border border-slate-200/80 h-11 items-center">
                  <button
                    type="button"
                    onClick={() => handleAlterarCargo('garcom')}
                    className={`h-9 rounded-4xl text-[11px] font-medium uppercase tracking-wider transition-all cursor-pointer ${
                      cargo === 'garcom'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Colaborador
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAlterarCargo('admin')}
                    className={`h-9 rounded-4xl text-[11px] font-medium uppercase tracking-wider transition-all cursor-pointer ${
                      cargo === 'admin'
                        ? 'bg-emerald-700 text-white shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Administrador
                  </button>
                </div>
              </div>

              {/* Permissões */}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={abrirModalPermissoesFormulario}
                  className="group w-full p-2 rounded-4xl bg-slate-50/80 hover:bg-emerald-50/50 border border-slate-200 hover:border-emerald-300 transition-all duration-200 flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-4xl bg-white border border-slate-200/90 group-hover:border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0 shadow-2xs transition-transform duration-200 group-hover:scale-105">
                      <LucideIcons.ShieldCheck size={17} strokeWidth={1.5} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[11px] font-medium text-slate-900 uppercase tracking-wider">
                          Permissões
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200/90 text-[10px] font-semibold text-slate-600 tabular-nums">
                          {qtdAtivasFormulario === totalModulosCatalogo
                            ? 'Acesso Total'
                            : `${qtdAtivasFormulario} de ${totalModulosCatalogo}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  <span className="h-8 px-3 rounded-full bg-white border border-slate-200/90 group-hover:border-emerald-300 group-hover:bg-emerald-700 group-hover:text-white text-slate-600 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-all duration-200 shrink-0 shadow-2xs">
                    <LucideIcons.SlidersHorizontal size={12} />
                    <span>Definir</span>
                  </span>
                </button>
              </div>

              {/* Botão Salvar */}
              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 bg-slate-900 hover:bg-slate-800 shadow-md text-white font-bold h-11 rounded-2xl uppercase tracking-wider transition-all active:scale-95 text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {loading ? (
                  <LucideIcons.Loader2 size={18} className="animate-spin" />
                ) : (
                  <>
                    <LucideIcons.Check size={17} strokeWidth={2.5} />
                    <span>Confirmar Cadastro</span>
                  </>
                )}
              </button>
            </form>
          </section>

          {/* LADO DIREITO: LISTA DA EQUIPE */}
          <section className="lg:col-span-6 xl:col-span-6">
            <div className="flex items-center justify-between mb-4 px-1">
              <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Membros da Equipe
              </h2>
              <span className="text-xs font-semibold bg-white border border-slate-200 text-slate-600 px-3 py-1 rounded-full uppercase tracking-wider shadow-2xs">
                {contexto.usuarios.length}{' '}
                {contexto.usuarios.length === 1 }
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-3">
              {contexto.usuarios.map((u) => {
                const isBloqueado = u.status === 'bloqueado';
                const permsUsuario = normalizarPermissoesUsuario(u);
                const modulosDisponiveisUsuario =
                  u.cargo === 'super_admin' ? CATALOGO_PERMISSOES : modulosDisponiveisEmpresa;
                const modulosAtivos = modulosDisponiveisUsuario.filter((m) => permsUsuario[m.id]);
                const acessoTotal = modulosAtivos.length === modulosDisponiveisUsuario.length;

                return (
                  <div
                    key={u.id}
                    className={`w-full bg-white p-4 rounded-4xl flex flex-col justify-between gap-3 shadow-xs border transition-all duration-200 ${
                      isBloqueado
                        ? 'border-rose-200 opacity-75'
                        : 'border-slate-200 hover:border-emerald-300 hover:shadow-md'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => abrirModalEditar(u)}
                      className="group w-full flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99] transition-transform"
                    >
                      <div className="flex items-center gap-3 min-w-0 relative">
                        {isBloqueado && (
                          <div
                            className="absolute -top-1 -left-1 w-3 h-3 bg-rose-500 rounded-full border-2 border-white z-10"
                            title="Usuário Bloqueado"
                          />
                        )}
                        <AvatarUsuario
                          avatar={u.avatar}
                          nome={u.nome}
                          className={`w-11 h-11 rounded-full border shrink-0 group-hover:scale-105 transition-transform duration-200 ${
                            isBloqueado
                              ? 'bg-rose-50 border-rose-100 grayscale'
                              : 'bg-slate-50 border-slate-100'
                          }`}
                          emojiClassName="text-2xl"
                        />
                        <div className="flex flex-col min-w-0">
                          <p
                            className={`font-semibold text-sm uppercase tracking-tight truncate ${
                              isBloqueado ? 'text-rose-900 line-through' : 'text-slate-900'
                            }`}
                          >
                            {u.nome}
                          </p>
                          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                            <span
                              className={`w-max text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                                isBloqueado
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : u.cargo === 'super_admin' || u.cargo === 'admin'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              {isBloqueado
                                ? 'Bloqueado'
                                : u.cargo === 'super_admin'
                                  ? 'Super Admin'
                                  : u.cargo === 'admin'
                                    ? 'Admin'
                                    : 'Colaborador'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="w-8 h-8 rounded-xl bg-slate-50 flex items-center justify-center text-slate-400 group-hover:bg-slate-900 group-hover:text-white transition-colors shrink-0 border border-slate-100">
                        <LucideIcons.Pencil size={13} strokeWidth={2} />
                      </div>
                    </button>

                    {/* Modal de Permissões */}
                    <button
                      type="button"
                      onClick={() => abrirModalPermissoesDireta(u)}
                      className="group/perm pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 w-full text-left cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-1 min-w-0">
                        {acessoTotal ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[10px] font-semibold">
                            <LucideIcons.ShieldCheck size={10} />
                            <span>Acesso completo</span>
                          </span>
                        ) : modulosAtivos.length === 0 ? (
                          <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-600 border border-rose-200/70 text-[10px] font-medium">
                            Sem permissões
                          </span>
                        ) : (
                          <>
                            {modulosAtivos.slice(0, 3).map((m) => (
                              <span
                                key={m.id}
                                className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-medium"
                              >
                                {m.tituloCurto}
                              </span>
                            ))}
                            {modulosAtivos.length > 3 && (
                              <span className="px-2 py-0.5 rounded-full bg-slate-200/70 text-slate-700 text-[10px] font-semibold">
                                +{modulosAtivos.length - 3}
                              </span>
                            )}
                          </>
                        )}
                      </div>

                      <span className="text-[10px] font-semibold text-slate-400 group-hover/perm:text-emerald-700 inline-flex items-center gap-1 shrink-0 transition-colors">
                        <span>Permissões</span>
                        <LucideIcons.ChevronRight size={12} />
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </main>

      {/* MODAL DE EDIÇÃO */}
      {usuarioEditando && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-5 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-200 font-sans">
          <div className="absolute inset-0" onClick={() => !loading && limparFormulario()} />

          <div className="bg-white rounded-4xl w-full max-w-[92vw] sm:max-w-lg md:max-w-xl shadow-2xl border border-slate-200 relative animate-in zoom-in-95 duration-200 max-h-[85dvh] flex flex-col overflow-hidden">
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <AvatarUsuario
                  avatar={avatar}
                  nome={nome}
                  className="w-10 h-10 rounded-full bg-slate-50 border border-slate-200 shrink-0"
                  emojiClassName="text-xl"
                />
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                    Editar Usuário
                  </h3>
                  <p className="text-xs text-slate-400 truncate">{usuarioEditando.nome}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !loading && limparFormulario()}
                aria-label="Fechar"
                className="w-8 h-8 bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <LucideIcons.X size={16} strokeWidth={2} />
              </button>
            </div>

            <form onSubmit={handleSalvarEdicao} className="flex flex-col flex-1 min-h-0">
              <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4">
                <div className="flex items-center gap-3">
                  <SeletorAvatarDropdown
                    avatarAtual={avatar}
                    setAvatar={setAvatar}
                    opcoes={AVATARES_DISPONIVEIS}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-700">Avatar de perfil</p>
                    <p className="text-[11px] text-slate-400">Toque para alterar o ícone</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-1.5 pl-1">
                      Nome *
                    </label>
                    <div className="relative">
                      <LucideIcons.User
                        size={15}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        type="text"
                        value={nome}
                        onChange={(e) => setNome(e.target.value)}
                        disabled={bloquearEdicaoSuperAdmin}
                        className="w-full bg-slate-50 h-10 pl-10 pr-3.5 rounded-xl outline-none uppercase focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-100 font-medium text-sm text-slate-800 border border-slate-200 transition-all disabled:opacity-60"
                        required
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-1.5 pl-1">
                      E-mail de acesso *
                    </label>
                    <div className="relative">
                      <LucideIcons.Mail
                        size={15}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                      />
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        disabled={bloquearEdicaoSuperAdmin}
                        className="w-full bg-slate-50 h-10 pl-10 pr-3.5 rounded-xl outline-none font-medium text-sm text-slate-800 border border-slate-200 focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-100 transition-all disabled:opacity-60"
                        required
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider block mb-1.5 pl-1">
                    Perfil base
                  </label>
                  {ehSuperAdminEmEdicao ? (
                    <div className="flex items-center justify-center gap-1.5 bg-emerald-50 p-2 rounded-xl border border-emerald-200 h-10 text-emerald-700 text-xs font-bold uppercase tracking-wider">
                      <LucideIcons.ShieldCheck size={15} />
                      <span>Super Admin</span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200 h-10 items-center">
                      <button
                        type="button"
                        onClick={() => handleAlterarCargo('garcom')}
                        className={`h-8 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                          cargo === 'garcom'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-500 hover:text-slate-700'
                        }`}
                      >
                        Colaborador
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAlterarCargo('admin')}
                        className={`h-8 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                          cargo === 'admin'
                            ? 'bg-emerald-700 text-white shadow-xs'
                            : 'text-slate-500 hover:text-slate-700'
                        }`}
                      >
                        Admin
                      </button>
                    </div>
                  )}
                </div>

                {/* Botão Permissões dentro do Editar Usuário */}
                {ehSuperAdminEmEdicao ? (
                  <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3.5 space-y-1">
                    <div className="flex items-center gap-2 text-emerald-800 font-semibold text-xs">
                      <LucideIcons.ShieldCheck size={16} />
                      <span>Acesso Irrestrito (Super Admin)</span>
                    </div>
                    <p className="text-xs text-emerald-700/80 leading-relaxed">
                      Contas Super Admin possuem acesso total a todos os módulos do sistema.
                    </p>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={abrirModalPermissoesFormulario}
                    className="group w-full p-3.5 rounded-2xl bg-slate-50/80 hover:bg-emerald-50/50 border border-slate-200 hover:border-emerald-300 transition-all duration-200 flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-white border border-slate-200/90 group-hover:border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0 shadow-2xs">
                        <LucideIcons.ShieldCheck size={17} strokeWidth={1.5} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                            Permissões
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200/90 text-[10px] font-medium text-slate-600 tabular-nums">
                            {qtdAtivasFormulario === totalModulosCatalogo
                              ? 'Acesso Total'
                              : `${qtdAtivasFormulario} de ${totalModulosCatalogo}`}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 truncate mt-0.5">
                          {modulosAtivosFormulario.length === 0
                            ? 'Nenhuma área liberada'
                            : modulosAtivosFormulario.map((m) => m.tituloCurto).join(' · ')}
                        </p>
                      </div>
                    </div>

                    <span className="h-8 px-3 rounded-full bg-white border border-slate-200/90 group-hover:border-emerald-300 group-hover:bg-emerald-700 group-hover:text-white text-slate-600 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-all duration-200 shrink-0 shadow-2xs">
                      <LucideIcons.SlidersHorizontal size={12} />
                      <span>Gerenciar</span>
                    </span>
                  </button>
                )}

                {!bloquearEdicaoSuperAdmin && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleResetarSenha}
                      disabled={loading}
                      className="flex-1 bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 h-9 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 active:scale-95 cursor-pointer disabled:opacity-50"
                    >
                      <LucideIcons.Key size={13} strokeWidth={2.3} />
                      <span>Reset Senha</span>
                    </button>
                    {garcomLogado?.id !== usuarioEditando.id && !ehSuperAdminEmEdicao && (
                      <button
                        type="button"
                        onClick={handleToggleBloqueio}
                        disabled={loading}
                        className={`flex-1 border h-9 rounded-xl text-xs font-semibold transition-all flex items-center justify-center gap-1.5 active:scale-95 cursor-pointer disabled:opacity-50 ${
                          usuarioEditando.status === 'bloqueado'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100'
                        }`}
                      >
                        {usuarioEditando.status === 'bloqueado' ? (
                          <>
                            <LucideIcons.Unlock size={13} strokeWidth={2.3} />
                            <span>Desbloquear</span>
                          </>
                        ) : (
                          <>
                            <LucideIcons.Lock size={13} strokeWidth={2.3} />
                            <span>Bloquear</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Rodapé fixo do modal */}
              <div className="px-4 sm:px-6 py-3 sm:py-3.5 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div>
                  {garcomLogado?.id !== usuarioEditando.id && !ehSuperAdminEmEdicao && (
                    <button
                      type="button"
                      onClick={() => excluirUsuario(usuarioEditando.id, usuarioEditando.nome)}
                      className="h-9 px-3 bg-white text-rose-600 hover:bg-rose-50 border border-slate-200 hover:border-rose-200 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold transition-all active:scale-95 cursor-pointer"
                      title="Excluir Usuário Permanentemente"
                    >
                      <LucideIcons.Trash2 size={14} />
                      <span>Excluir</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={limparFormulario}
                    className="h-9 px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-medium transition-colors cursor-pointer"
                  >
                    Cancelar
                  </button>
                  {!bloquearEdicaoSuperAdmin && (
                    <button
                      type="submit"
                      disabled={loading}
                      className="h-9 px-5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 shadow-sm text-white font-semibold rounded-xl transition-all active:scale-95 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {loading ? (
                        <LucideIcons.Loader2 size={15} className="animate-spin" />
                      ) : (
                        <>
                          <LucideIcons.Save size={14} />
                          <span>Salvar Alterações</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DEDICADO: PERMISSÕES */}
      {modalPermissoesAberto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-modal-permissoes"
          className="fixed inset-0 z-70 flex items-center justify-center p-3 sm:p-5 bg-slate-900/45 backdrop-blur-xs animate-in fade-in duration-200 font-sans"
        >
          <div className="absolute inset-0" onClick={fecharModalPermissoes} />

          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-[92vw] sm:max-w-lg md:max-w-2xl bg-white rounded-3xl shadow-2xl border border-slate-200/90 max-h-[85dvh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200"
          >
            {/* Cabeçalho fixo */}
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-2xl bg-emerald-50 border border-emerald-200/70 text-emerald-700 flex items-center justify-center shrink-0">
                  <LucideIcons.ShieldCheck size={18} strokeWidth={1.9} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3
                      id="titulo-modal-permissoes"
                      className="text-sm sm:text-base font-bold text-slate-900 truncate"
                    >
                      Permissões
                    </h3>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200/80 tabular-nums shrink-0">
                      {qtdAtivasModal} de {totalModulosModal}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 truncate mt-0.5">
                    {nomeAlvoModalPermissoes}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={salvandoPermissoesDiretas}
                onClick={fecharModalPermissoes}
                aria-label="Fechar permissões"
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              >
                <LucideIcons.X size={15} strokeWidth={2} />
              </button>
            </div>

            {/* Corpo rolável */}
            <div className="p-4 sm:p-6 overflow-y-auto flex-1 min-h-0">
              {ehSuperAdminModalPermissoes ? (
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-emerald-800 font-semibold text-xs">
                    <LucideIcons.ShieldCheck size={16} />
                    <span>Acesso Irrestrito (Super Admin)</span>
                  </div>
                  <p className="text-xs text-emerald-700/85 leading-relaxed">
                    Contas Super Admin possuem acesso total a todos os módulos operacionais, administrativos e painel master da plataforma.
                  </p>
                </div>
              ) : (
                <MatrizPermissoesUsuario
                  ocultarCabecalho
                  permissoes={permissoesNoModal}
                  onAlterarModulo={handleAlterarModuloPermissao}
                  onAplicarPreset={handleAplicarPreset}
                  protegerPropriaEquipe={protegerPropriaContaModalPermissoes}
                  modulosNaoContratados={modulosNaoContratados}
                />
              )}
            </div>

            {/* Rodapé fixo */}
            <div className="px-4 sm:px-6 py-3 sm:py-3.5 border-t border-slate-100 bg-slate-50/70 flex items-center justify-between gap-3 shrink-0">
              <span className="text-[11px] text-slate-400 hidden sm:inline">
                {usuarioPermissoesDireta
                  ? 'As alterações serão aplicadas imediatamente ao salvar.'
                  : 'As permissões selecionadas serão salvas junto com o usuário.'}
              </span>

              <div className="flex items-center gap-2 ml-auto">
                {usuarioPermissoesDireta && !ehSuperAdminModalPermissoes ? (
                  <>
                    <button
                      type="button"
                      disabled={salvandoPermissoesDiretas}
                      onClick={fecharModalPermissoes}
                      className="h-9 px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={salvandoPermissoesDiretas}
                      onClick={handleSalvarPermissoesDiretas}
                      className="h-9 px-5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold shadow-xs transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {salvandoPermissoesDiretas ? (
                        <LucideIcons.Loader2 size={14} className="animate-spin" />
                      ) : (
                        <>
                          <LucideIcons.Check size={14} strokeWidth={2.5} />
                          <span>Salvar Permissões</span>
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={fecharModalPermissoes}
                    className="h-9 px-5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shadow-xs transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <LucideIcons.Check size={14} strokeWidth={2.5} />
                    <span>Concluir</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <ModalConfirmacao {...modalConfirmacao} onCancelar={fecharConfirmacao} />
    </div>
  );
}
