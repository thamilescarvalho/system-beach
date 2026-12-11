// src/components/superadmin/PainelComunicadosSaaS.tsx
// Central de Comunicados do Super Admin para envio segmentado (Todos ou Estabelecimentos específicos).
import { useEffect, useMemo, useState } from 'react';
import * as LucideIcons from '../../utils/lucideIcons';
import { Card5D } from '../financeiro/Card5D';
import {
  alternarAtivoComunicadoSuperAdmin,
  criarComunicadoSuperAdmin,
  excluirComunicadoSuperAdmin,
  listarTodosComunicadosSuperAdmin,
  type CategoriaComunicadoSaaS,
  type ComunicadoSaaS,
} from '../../utils/comunicadosSaaS';

export interface EmpresaDestinoComunicado {
  id: string;
  nome_fantasia: string;
  status_assinatura: string;
}

interface PainelComunicadosSaaSProps {
  empresas: EmpresaDestinoComunicado[];
  onNotificar: (mensagem: string, tipo: 'sucesso' | 'erro') => void;
}

const OPCOES_CATEGORIA: ReadonlyArray<{
  id: CategoriaComunicadoSaaS;
  label: string;
  badge: string;
  Icone: React.ElementType;
}> = [
  { id: 'info', label: 'Informativo', badge: 'bg-sky-50 text-sky-700 border-sky-200', Icone: LucideIcons.Info },
  { id: 'novidade', label: 'Oferta / Novidade', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', Icone: LucideIcons.Sparkles },
  { id: 'manutencao', label: 'Manutenção', badge: 'bg-amber-50 text-amber-800 border-amber-200', Icone: LucideIcons.AlertTriangle },
  { id: 'importante', label: 'Importante', badge: 'bg-rose-50 text-rose-700 border-rose-200', Icone: LucideIcons.BellRing },
];

const ATALHOS_DESTINO: ReadonlyArray<{ label: string; link: string; botao: string }> = [
  { label: 'Sem botão de atalho', link: '', botao: '' },
  { label: 'Módulos & Upgrades (/admin/modulos)', link: '/admin/modulos', botao: 'Ver módulos' },
  { label: 'Assinatura & Planos (/admin/assinatura)', link: '/admin/assinatura', botao: 'Ver assinatura' },
  { label: 'Financeiro (/admin/financeiro)', link: '/admin/financeiro', botao: 'Abrir financeiro' },
];

export function PainelComunicadosSaaS({ empresas, onNotificar }: PainelComunicadosSaaSProps) {
  const [comunicados, setComunicados] = useState<ComunicadoSaaS[]>([]);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [enviando, setEnviando] = useState<boolean>(false);

  const [categoria, setCategoria] = useState<CategoriaComunicadoSaaS>('info');
  const [destinoTodos, setDestinoTodos] = useState<boolean>(true);
  const [selecionadasIds, setSelecionadasIds] = useState<string[]>([]);
  const [buscaEmpresa, setBuscaEmpresa] = useState<string>('');
  const [titulo, setTitulo] = useState<string>('');
  const [mensagem, setMensagem] = useState<string>('');
  const [expiraEm, setExpiraEm] = useState<string>('');
  const [atalhoLink, setAtalhoLink] = useState<string>('');

  useEffect(() => {
    let ativo = true;
    listarTodosComunicadosSuperAdmin()
      .then((lista) => {
        if (ativo) setComunicados(lista);
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, []);

  const empresasFiltradas = useMemo(() => {
    const termo = buscaEmpresa.trim().toLowerCase();
    if (!termo) return empresas;
    return empresas.filter((emp) => emp.nome_fantasia.toLowerCase().includes(termo));
  }, [empresas, buscaEmpresa]);

  const alternarEmpresa = (id: string) => {
    setSelecionadasIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleEnviar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titulo.trim() || !mensagem.trim()) {
      onNotificar('Informe um título e uma mensagem para o comunicado.', 'erro');
      return;
    }
    if (!destinoTodos && selecionadasIds.length === 0) {
      onNotificar('Selecione ao menos 1 estabelecimento ou marque "Todos".', 'erro');
      return;
    }

    setEnviando(true);
    try {
      const atalhoSelecionado = ATALHOS_DESTINO.find((a) => a.link === atalhoLink);
      const criado = await criarComunicadoSuperAdmin({
        titulo: titulo.trim(),
        mensagem: mensagem.trim(),
        categoria,
        destinoTodos,
        empresaIds: destinoTodos ? [] : selecionadasIds,
        linkAcao: atalhoSelecionado?.link || undefined,
        textoBotaoAcao: atalhoSelecionado?.botao || undefined,
        expiraEm: expiraEm || undefined,
        ativo: true,
      });

      setComunicados((prev) => [criado, ...prev]);
      setTitulo('');
      setMensagem('');
      setExpiraEm('');
      setAtalhoLink('');
      onNotificar(
        destinoTodos
          ? 'Comunicado enviado para todos os estabelecimentos!'
          : `Comunicado enviado para ${selecionadasIds.length} estabelecimento(s)!`,
        'sucesso'
      );
    } catch {
      onNotificar('Não foi possível enviar o comunicado.', 'erro');
    } finally {
      setEnviando(false);
    }
  };

  const handleAlternarAtivo = async (com: ComunicadoSaaS) => {
    const novoStatus = !com.ativo;
    setComunicados((prev) => prev.map((c) => (c.id === com.id ? { ...c, ativo: novoStatus } : c)));
    await alternarAtivoComunicadoSuperAdmin(com.id, novoStatus);
    onNotificar(novoStatus ? 'Comunicado reativado.' : 'Comunicado pausado.', 'sucesso');
  };

  const handleExcluir = async (id: string) => {
    setComunicados((prev) => prev.filter((c) => c.id !== id));
    await excluirComunicadoSuperAdmin(id);
    onNotificar('Comunicado removido.', 'sucesso');
  };

  const categoriaMeta = OPCOES_CATEGORIA.find((c) => c.id === categoria) || OPCOES_CATEGORIA[0];
  const IconePreview = categoriaMeta.Icone;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 animate-in fade-in duration-300">
      {/* COMPOSITOR DE COMUNICADO */}
      <Card5D interativo={false} className="lg:col-span-7 p-4 sm:p-6 border-slate-200/80">
        <form onSubmit={handleEnviar} className="space-y-4">
          <div>
            <h2 className="text-sm sm:text-base font-semibold text-slate-900 flex items-center gap-2">
              <LucideIcons.Send size={16} className="text-emerald-600 shrink-0" />
              <span>Enviar aviso para estabelecimentos</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Aparece de forma leve e o estabelecimento pode fechar com 1 toque sem atrapalhar o atendimento.
            </p>
          </div>

          {/* Categoria */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {OPCOES_CATEGORIA.map((op) => {
              const Icone = op.Icone;
              const ativo = categoria === op.id;
              return (
                <button
                  key={op.id}
                  type="button"
                  onClick={() => setCategoria(op.id)}
                  className={`p-2.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer active:scale-95 ${
                    ativo
                      ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200/80'
                  }`}
                >
                  <Icone size={14} className="shrink-0" />
                  <span className="truncate">{op.label}</span>
                </button>
              );
            })}
          </div>

          {/* Destino: Todos ou Específicos */}
          <div className="space-y-2.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">Destinatários</span>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-slate-200/80 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setDestinoTodos(true)}
                  className={`h-7 px-3 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                    destinoTodos ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Todos ({empresas.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDestinoTodos(false)}
                  className={`h-7 px-3 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                    !destinoTodos ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Selecionar ({selecionadasIds.length})
                </button>
              </div>
            </div>

            {!destinoTodos && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <LucideIcons.Search
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                    />
                    <input
                      type="text"
                      value={buscaEmpresa}
                      onChange={(e) => setBuscaEmpresa(e.target.value)}
                      placeholder="Filtrar estabelecimento..."
                      className="w-full h-8 pl-8 pr-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-800 outline-none focus:border-slate-900"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelecionadasIds(empresasFiltradas.map((e) => e.id))}
                    className="h-8 px-2.5 rounded-xl bg-white border border-slate-200 text-2xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                  >
                    Marcar visíveis
                  </button>
                  {selecionadasIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelecionadasIds([])}
                      className="h-8 px-2.5 rounded-xl bg-white border border-slate-200 text-2xs font-medium text-slate-500 hover:text-rose-600 cursor-pointer shrink-0"
                    >
                      Limpar
                    </button>
                  )}
                </div>

                <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
                  {empresasFiltradas.map((emp) => {
                    const marcada = selecionadasIds.includes(emp.id);
                    return (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => alternarEmpresa(emp.id)}
                        className={`px-2.5 py-2 rounded-xl border text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          marcada
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-medium'
                            : 'bg-white border-slate-200/80 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        <span className="truncate">{emp.nome_fantasia}</span>
                        <span
                          className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${
                            marcada ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 bg-white'
                          }`}
                        >
                          {marcada && <LucideIcons.Check size={11} strokeWidth={2.5} />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Campos de texto */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Título do comunicado</label>
              <input
                type="text"
                maxLength={90}
                required
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex: Nova função de QR Code liberada com 20% OFF"
                className="w-full h-10 bg-slate-50 border border-slate-200 rounded-xl px-3.5 text-sm text-slate-900 focus:bg-white focus:border-slate-900 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">Mensagem</label>
              <textarea
                rows={3}
                maxLength={500}
                required
                value={mensagem}
                onChange={(e) => setMensagem(e.target.value)}
                placeholder="Escreva de forma direta e clara o que o cliente precisa saber..."
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-sm text-slate-900 focus:bg-white focus:border-slate-900 outline-none resize-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Exibir até (opcional)
                </label>
                <input
                  type="date"
                  value={expiraEm}
                  onChange={(e) => setExpiraEm(e.target.value)}
                  className="w-full h-10 bg-slate-50 border border-slate-200 rounded-xl px-3 text-xs text-slate-800 focus:bg-white focus:border-slate-900 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Atalho no botão (opcional)
                </label>
                <select
                  value={atalhoLink}
                  onChange={(e) => setAtalhoLink(e.target.value)}
                  className="w-full h-10 bg-slate-50 border border-slate-200 rounded-xl px-3 text-xs text-slate-800 focus:bg-white focus:border-slate-900 outline-none cursor-pointer"
                >
                  {ATALHOS_DESTINO.map((op) => (
                    <option key={op.label} value={op.link}>
                      {op.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Preview ao vivo */}
          {(titulo.trim() || mensagem.trim()) && (
            <div className="p-3.5 rounded-2xl bg-slate-100/80 border border-slate-200/80 space-y-2">
              <span className="text-2xs font-mono uppercase tracking-wider text-slate-400 block">
                Pré-visualização no estabelecimento
              </span>
              <div className="bg-white rounded-xl border border-slate-200/90 p-3 flex items-start gap-2.5 shadow-2xs">
                <span className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${categoriaMeta.badge}`}>
                  <IconePreview size={15} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {titulo || 'Título do aviso'}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5 whitespace-pre-line">
                    {mensagem || 'Sua mensagem aparecerá aqui...'}
                  </p>
                </div>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={enviando}
            className="w-full h-10 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer disabled:opacity-50"
          >
            {enviando ? <LucideIcons.Loader2 size={15} className="animate-spin" /> : <LucideIcons.Send size={14} />}
            <span>Publicar comunicado</span>
          </button>
        </form>
      </Card5D>

      {/* HISTÓRICO DE COMUNICADOS ENVIADOS */}
      <Card5D interativo={false} className="lg:col-span-5 p-4 sm:p-6 border-slate-200/80 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Comunicados enviados</h2>
            <p className="text-xs text-slate-500">Pause ou exclua avisos a qualquer momento</p>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-2xs font-medium text-slate-600 tabular-nums">
            {comunicados.length}
          </span>
        </div>

        {carregando ? (
          <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-400">
            <LucideIcons.Loader2 size={15} className="animate-spin" />
            <span>Carregando histórico...</span>
          </div>
        ) : comunicados.length === 0 ? (
          <div className="py-10 text-center rounded-2xl bg-slate-50 border border-dashed border-slate-200 px-4">
            <LucideIcons.Bell size={20} className="text-slate-300 mx-auto mb-2" />
            <p className="text-xs font-medium text-slate-600">Nenhum comunicado enviado ainda</p>
            <p className="text-2xs text-slate-400 mt-0.5">
              Use o formulário ao lado para avisar sobre promoções, novidades ou manutenções.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5 overflow-y-auto max-h-96 pr-1">
            {comunicados.map((com) => {
              const cat = OPCOES_CATEGORIA.find((c) => c.id === com.categoria) || OPCOES_CATEGORIA[0];
              return (
                <li
                  key={com.id}
                  className={`p-3 rounded-2xl border transition-opacity space-y-2 ${
                    com.ativo ? 'bg-white border-slate-200/90' : 'bg-slate-50 border-slate-200/60 opacity-70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`px-2 py-0.5 rounded-full border text-2xs font-medium ${cat.badge}`}>
                          {cat.label}
                        </span>
                        <span className="text-2xs text-slate-400">
                          {com.destinoTodos ? 'Todos' : `${com.empresaIds.length} estab.`}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-900 mt-1 truncate">{com.titulo}</p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleAlternarAtivo(com)}
                        className="w-7 h-7 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200/80 flex items-center justify-center cursor-pointer"
                        title={com.ativo ? 'Pausar comunicado' : 'Reativar comunicado'}
                        aria-label={com.ativo ? 'Pausar comunicado' : 'Reativar comunicado'}
                      >
                        {com.ativo ? <LucideIcons.Power size={13} className="text-emerald-600" /> : <LucideIcons.Play size={13} />}
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleExcluir(com.id)}
                        className="w-7 h-7 rounded-lg bg-slate-50 hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200/80 flex items-center justify-center cursor-pointer"
                        title="Excluir comunicado"
                        aria-label="Excluir comunicado"
                      >
                        <LucideIcons.Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 line-clamp-2">{com.mensagem}</p>
                </li>
              );
            })}
          </ul>
        )}
      </Card5D>
    </div>
  );
}
