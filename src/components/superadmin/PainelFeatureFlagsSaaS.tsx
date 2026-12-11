// src/components/superadmin/PainelFeatureFlagsSaaS.tsx
import { useEffect, useMemo, useState } from 'react';
import * as LucideIcons from '../../utils/lucideIcons';
import { Card5D } from '../financeiro/Card5D';
import {
  excluirFeatureFlagSaaS,
  listarFeatureFlagsSaaS,
  normalizarChaveFeatureFlag,
  salvarFeatureFlagSaaS,
  type EscopoFeatureFlag,
  type FeatureFlagSaaS
} from '../../utils/centralOperacoesSaaS';

export interface EmpresaResumoFlag {
  id: string;
  nome_fantasia: string;
  status_assinatura: string;
}

interface PainelFeatureFlagsSaaSProps {
  empresas: EmpresaResumoFlag[];
  empresaIdsComSuperAdmin: Set<string>;
  onNotificar: (mensagem: string, tipo: 'sucesso' | 'erro') => void;
  onCopiarTexto: (texto: string, mensagemSucesso: string) => void;
}

const OPCOES_ESCOPO: Array<{
  id: EscopoFeatureFlag;
  label: string;
  classeAtiva: string;
}> = [
  {
    id: 'desativado',
    label: 'Desativado',
    classeAtiva: 'bg-slate-900 text-white border-slate-900'
  },
  {
    id: 'beta_selecionados',
    label: 'Beta · Selecionados',
    classeAtiva: 'bg-amber-500 text-white border-amber-500'
  },
  {
    id: 'global',
    label: 'Global · 100%',
    classeAtiva: 'bg-emerald-600 text-white border-emerald-600'
  }
];

export function PainelFeatureFlagsSaaS({
  empresas,
  empresaIdsComSuperAdmin,
  onNotificar,
  onCopiarTexto
}: PainelFeatureFlagsSaaSProps) {
  const [flags, setFlags] = useState<FeatureFlagSaaS[]>([]);
  const [tabelaAtiva, setTabelaAtiva] = useState(true);
  const [carregando, setCarregando] = useState(true);
  const [salvandoKey, setSalvandoKey] = useState<string | null>(null);
  const [flagBetaAberta, setFlagBetaAberta] = useState<string | null>(null);
  const [buscaEmpresaBeta, setBuscaEmpresaBeta] = useState('');

  // Criação de nova Feature Flag
  const [mostrarFormNova, setMostrarFormNova] = useState(false);
  const [novoNome, setNovoNome] = useState('');
  const [novaKey, setNovaKey] = useState('');
  const [novaDescricao, setNovaDescricao] = useState('');
  const [novoEscopo, setNovoEscopo] = useState<EscopoFeatureFlag>('beta_selecionados');
  const [criandoFlag, setCriandoFlag] = useState(false);

  useEffect(() => {
    let ativo = true;
    void listarFeatureFlagsSaaS()
      .then((res) => {
        if (!ativo) return;
        setFlags(res.flags);
        setTabelaAtiva(res.tabelaAtiva);
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });
    return () => {
      ativo = false;
    };
  }, []);

  const empresasOrdenadas = useMemo(() => {
    const termo = buscaEmpresaBeta.trim().toLowerCase();
    return [...empresas]
      .filter((emp) => {
        if (!termo) return true;
        return emp.nome_fantasia.toLowerCase().includes(termo);
      })
      .sort((a, b) => a.nome_fantasia.localeCompare(b.nome_fantasia, 'pt-BR'));
  }, [empresas, buscaEmpresaBeta]);

  const resumo = useMemo(() => {
    return {
      globais: flags.filter((f) => f.escopo === 'global').length,
      beta: flags.filter((f) => f.escopo === 'beta_selecionados').length,
      desativadas: flags.filter((f) => f.escopo === 'desativado').length
    };
  }, [flags]);

  const atualizarEscopoFlag = async (flag: FeatureFlagSaaS, novoEscopoFlag: EscopoFeatureFlag) => {
    setSalvandoKey(flag.key);
    try {
      const res = await salvarFeatureFlagSaaS({
        key: flag.key,
        nome: flag.nome,
        descricao: flag.descricao,
        escopo: novoEscopoFlag,
        empresaIds: novoEscopoFlag === 'beta_selecionados' ? flag.empresaIds : []
      });

      if (!res.ok) {
        onNotificar(res.erro || 'Não foi possível atualizar a Feature Flag.', 'erro');
        return;
      }

      setFlags((prev) => prev.map((f) => (f.key === flag.key ? res.flag : f)));
      if (novoEscopoFlag === 'beta_selecionados') {
        setFlagBetaAberta(flag.key);
      }
      onNotificar(
        `"${flag.nome}" atualizada para ${
          novoEscopoFlag === 'global'
            ? '100% da base'
            : novoEscopoFlag === 'beta_selecionados'
              ? 'Beta por estabelecimento'
              : 'Desativado'
        }.`,
        'sucesso'
      );
    } finally {
      setSalvandoKey(null);
    }
  };

  const alternarEmpresaNoBeta = async (flag: FeatureFlagSaaS, empresaId: string) => {
    const jaTem = flag.empresaIds.includes(empresaId);
    const proximosIds = jaTem
      ? flag.empresaIds.filter((id) => id !== empresaId)
      : [...flag.empresaIds, empresaId];

    setSalvandoKey(flag.key);
    try {
      const res = await salvarFeatureFlagSaaS({
        key: flag.key,
        nome: flag.nome,
        descricao: flag.descricao,
        escopo: 'beta_selecionados',
        empresaIds: proximosIds
      });
      if (res.ok) {
        setFlags((prev) => prev.map((f) => (f.key === flag.key ? res.flag : f)));
      }
    } finally {
      setSalvandoKey(null);
    }
  };

  const handleCriarNovaFlag = async (e: React.FormEvent) => {
    e.preventDefault();
    const keyGerada = normalizarChaveFeatureFlag(novaKey || novoNome);
    if (!novoNome.trim() || !keyGerada) {
      onNotificar('Informe o nome e uma chave válida para a Feature Flag.', 'erro');
      return;
    }

    if (flags.some((f) => f.key === keyGerada)) {
      onNotificar(`Já existe uma flag com a chave "${keyGerada}".`, 'erro');
      return;
    }

    setCriandoFlag(true);
    try {
      const res = await salvarFeatureFlagSaaS({
        key: keyGerada,
        nome: novoNome.trim(),
        descricao: novaDescricao.trim() || 'Controle gradual de rollout em produção.',
        escopo: novoEscopo,
        empresaIds: []
      });

      if (!res.ok) {
        onNotificar(res.erro || 'Falha ao criar Feature Flag.', 'erro');
        return;
      }

      setFlags((prev) => [...prev, res.flag]);
      setNovoNome('');
      setNovaKey('');
      setNovaDescricao('');
      setMostrarFormNova(false);
      if (novoEscopo === 'beta_selecionados') {
        setFlagBetaAberta(res.flag.key);
      }
      onNotificar(`Feature Flag "${res.flag.nome}" criada com sucesso!`, 'sucesso');
    } finally {
      setCriandoFlag(false);
    }
  };

  const handleExcluirFlag = async (flag: FeatureFlagSaaS) => {
    setSalvandoKey(flag.key);
    try {
      const res = await excluirFeatureFlagSaaS(flag.key, flag.nome);
      if (!res.ok) {
        onNotificar(res.erro || 'Não foi possível remover a Feature Flag.', 'erro');
        return;
      }
      setFlags((prev) => prev.filter((f) => f.key !== flag.key));
      onNotificar(`Flag "${flag.nome}" removida.`, 'sucesso');
    } finally {
      setSalvandoKey(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5 animate-in fade-in duration-300">
      {/* Cabeçalho Feature Flags */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 tracking-tight">
              Feature Flags &amp; Rollout Gradual
            </h2>
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-medium border ${
                tabelaAtiva
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {tabelaAtiva ? 'Sincronizado no Supabase' : 'Cache local ativo'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Ative novas funções primeiro em 1 estabelecimento piloto (Beta) antes de liberar para 100% da base.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setMostrarFormNova((prev) => !prev)}
          className="px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-900 text-white text-xs font-medium shadow-xs transition-all active:scale-95 flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
        >
          <LucideIcons.Plus size={15} strokeWidth={2.2} />
          {mostrarFormNova ? 'Fechar formulário' : 'Nova Feature Flag'}
        </button>
      </div>

      {/* Formulário Nova Feature Flag */}
      <div className={`qr-collapse ${mostrarFormNova ? 'qr-collapse-open' : ''}`}>
        <div className="qr-collapse-inner">
          <form
            onSubmit={handleCriarNovaFlag}
            className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-xs space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-2xs font-semibold text-slate-600 uppercase tracking-wider mb-1">
                  Nome do Recurso
                </label>
                <input
                  type="text"
                  required
                  value={novoNome}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNovoNome(val);
                    if (!novaKey) setNovaKey(normalizarChaveFeatureFlag(val));
                  }}
                  placeholder="Ex: Pix na Mesa com Gorjeta"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-2xs font-semibold text-slate-600 uppercase tracking-wider mb-1">
                  Chave Técnica (snake_case)
                </label>
                <input
                  type="text"
                  required
                  value={novaKey}
                  onChange={(e) => setNovaKey(normalizarChaveFeatureFlag(e.target.value))}
                  placeholder="pix_mesa_gorjeta"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-2xs font-semibold text-slate-600 uppercase tracking-wider mb-1">
                Descrição Operacional
              </label>
              <input
                type="text"
                value={novaDescricao}
                onChange={(e) => setNovaDescricao(e.target.value)}
                placeholder="O que muda na experiência da barraca ou do garçom quando ligada?"
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900/10 focus:bg-white"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                {OPCOES_ESCOPO.map((op) => (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => setNovoEscopo(op.id)}
                    className={`px-3 py-1.5 rounded-xl text-2xs font-medium border transition-all cursor-pointer ${
                      novoEscopo === op.id
                        ? op.classeAtiva
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {op.label}
                  </button>
                ))}
              </div>

              <button
                type="submit"
                disabled={criandoFlag}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition-all active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {criandoFlag ? (
                  <LucideIcons.Loader2 size={14} className="animate-spin" />
                ) : (
                  <LucideIcons.Check size={14} />
                )}
                Salvar Nova Flag
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Resumo Rollout */}
      <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
        <Card5D innerClassName="p-3.5 sm:p-4">
          <span className="text-2xs sm:text-xs font-medium text-slate-500">Global 100%</span>
          <p className="text-lg sm:text-2xl font-semibold text-emerald-600 tabular-nums mt-1">
            {resumo.globais}
          </p>
        </Card5D>
        <Card5D innerClassName="p-3.5 sm:p-4">
          <span className="text-2xs sm:text-xs font-medium text-slate-500">Em Beta (Piloto)</span>
          <p className="text-lg sm:text-2xl font-semibold text-amber-600 tabular-nums mt-1">
            {resumo.beta}
          </p>
        </Card5D>
        <Card5D innerClassName="p-3.5 sm:p-4">
          <span className="text-2xs sm:text-xs font-medium text-slate-500">Desativadas</span>
          <p className="text-lg sm:text-2xl font-semibold text-slate-500 tabular-nums mt-1">
            {resumo.desativadas}
          </p>
        </Card5D>
      </div>

      {/* Lista de Feature Flags */}
      {carregando ? (
        <div className="bg-white rounded-3xl border border-slate-200/80 p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
          <LucideIcons.Loader2 size={16} className="animate-spin" />
          Carregando Feature Flags...
        </div>
      ) : (
        <div className="space-y-3">
          {flags.map((flag) => {
            const ocupada = salvandoKey === flag.key;
            const painelBetaAberto =
              flag.escopo === 'beta_selecionados' && flagBetaAberta === flag.key;

            return (
              <Card5D key={flag.key} interativo={false} innerClassName="p-4 sm:p-5 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm sm:text-base font-semibold text-slate-900">
                        {flag.nome}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onCopiarTexto(
                            `consultarFeatureFlagAtivaParaEmpresa('${flag.key}', empresaId)`,
                            `Snippet da flag "${flag.key}" copiado!`
                          )
                        }
                        title="Copiar helper de consumo no código"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-slate-200/70 text-slate-700 font-mono text-2xs transition-colors cursor-pointer"
                      >
                        {flag.key}
                        <LucideIcons.Copy size={11} />
                      </button>
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed">{flag.descricao}</p>
                  </div>

                  {/* Controles de Rollout */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {OPCOES_ESCOPO.map((op) => {
                      const selecionado = flag.escopo === op.id;
                      return (
                        <button
                          key={op.id}
                          type="button"
                          disabled={ocupada}
                          onClick={() => void atualizarEscopoFlag(flag, op.id)}
                          className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-2xs sm:text-xs font-medium border transition-all active:scale-95 cursor-pointer disabled:opacity-60 ${
                            selecionado
                              ? op.classeAtiva
                              : 'bg-white hover:bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          {op.label}
                        </button>
                      );
                    })}

                    {flag.escopo === 'beta_selecionados' && (
                      <button
                        type="button"
                        onClick={() =>
                          setFlagBetaAberta((prev) => (prev === flag.key ? null : flag.key))
                        }
                        className="px-2.5 py-1.5 rounded-xl text-2xs sm:text-xs font-medium bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition-all cursor-pointer flex items-center gap-1"
                      >
                        <LucideIcons.Building2 size={13} />
                        <span>{flag.empresaIds.length} barraca(s)</span>
                        <LucideIcons.ChevronDown
                          size={12}
                          className={`transition-transform ${painelBetaAberto ? 'rotate-180' : ''}`}
                        />
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={ocupada}
                      onClick={() => void handleExcluirFlag(flag)}
                      title="Remover Feature Flag"
                      className="w-8 h-8 rounded-xl bg-slate-50 hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200/80 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <LucideIcons.Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {/* Seletor de Estabelecimentos Beta */}
                {flag.escopo === 'beta_selecionados' && (
                  <div className={`qr-collapse ${painelBetaAberto ? 'qr-collapse-open' : ''}`}>
                    <div className="qr-collapse-inner">
                      <div className="pt-3 border-t border-slate-100 space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <span className="text-2xs font-semibold text-slate-600 uppercase tracking-wider">
                            Selecione os estabelecimentos com acesso Beta
                          </span>
                          <input
                            type="text"
                            value={buscaEmpresaBeta}
                            onChange={(e) => setBuscaEmpresaBeta(e.target.value)}
                            placeholder="Filtrar estabelecimento..."
                            className="px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 focus:outline-none focus:bg-white sm:w-56"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-56 overflow-y-auto pr-1">
                          {empresasOrdenadas.map((emp) => {
                            const marcada = flag.empresaIds.includes(emp.id);
                            const isWorkspaceOficial = empresaIdsComSuperAdmin.has(emp.id);
                            return (
                              <button
                                key={emp.id}
                                type="button"
                                disabled={ocupada}
                                onClick={() => void alternarEmpresaNoBeta(flag, emp.id)}
                                className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${
                                  marcada
                                    ? 'bg-amber-50/90 border-amber-300 text-amber-950'
                                    : 'bg-slate-50/70 hover:bg-slate-100 border-slate-200/80 text-slate-700'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-medium truncate">
                                    {emp.nome_fantasia}
                                  </p>
                                  <p className="text-2xs text-slate-500">
                                    {isWorkspaceOficial ? 'Workspace Oficial' : emp.status_assinatura}
                                  </p>
                                </div>
                                <span
                                  className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                                    marcada
                                      ? 'bg-amber-500 border-amber-500 text-white'
                                      : 'bg-white border-slate-300 text-transparent'
                                  }`}
                                >
                                  <LucideIcons.Check size={12} strokeWidth={2.5} />
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </Card5D>
            );
          })}
        </div>
      )}
    </div>
  );
}
