// src/context/AppProvider.tsx
import { useState, useEffect, useCallback, useRef } from 'react';
import type { ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import { AppContext } from './AppContext';
import type { EmpresaSaaS } from './AppContext';
import {
  COMANDA_ID_PADRAO,
  OFFSET_COMANDA_AVULSA,
  extrairSubcomandasDaMesa,
  limparNumeroCartao,
  serializarSubcomandasParaNomeCliente,
  validarCartaoComandaDisponivel
} from '../utils/comandasUtils';
import {
  moduloIncluidoNoPlano,
  podeAcessarMesa,
  sanitizarPermissoesEntrada,
  temPermissaoModulo
} from '../utils/permissoes';
import type {
  ModuloPermissao,
  Mesa,
  ItemComanda,
  VendaFechada,
  Garcom,
  Produto,
  SetorProducao,
  PermissoesUsuario,
  MovimentacaoEstoque,
  Pagamento,
  Categoria,
  PagamentoGarcom,
  NovoPagamentoGarcom,
  CategoriaPagamentoGarcom,
  StatusPagamentoGarcom,
  CargoUsuario,
  StatusUsuario,
  ContaFinanceira,
  NovaContaFinanceira,
  DBContaFinanceira,
  TipoContaFinanceira,
  MovimentacaoCaixa,
  NovaMovimentacaoCaixa,
  DBMovimentacaoCaixa,
  TipoMovimentacaoCaixa,
  NotaCompraEstoque,
  NovaNotaCompraInput,
  DBNotaCompraEstoque,
  DBItemNotaCompra,
  ModoSegurancaQr
} from '../types';

interface DBMesa {
  id: number;
  numero: number;
  status: 'livre' | 'ocupada';
  garcom_id?: string;
  garcom_nome?: string;
  nome_cliente?: string;
  itens?: ItemComanda[];
  empresa_id?: string;
  qr_token?: string;
  qr_ativo?: boolean;
  codigo_mesa?: string | null;
}

interface DBProduto {
  id: number;
  nome: string;
  categoria: string;
  subcategoria?: string;
  descricao?: string | null;
  imagens_extras?: string[] | null;
  preco_original?: number | null;
  serve_pessoas?: number | null;
  destaque_tag?: string | null;
  setor?: SetorProducao | null;
  imagem_url?: string;
  preco: number;
  preco_custo: number;
  estoque?: number;
  ativo: boolean;
  empresa_id?: string;
}

interface DBVenda {
  id: string;
  numero_mesa: number;
  total: number;
  pagamentos?: Pagamento[];
  itens?: ItemComanda[];
  garcom_nome: string;
  nome_cliente?: string;
  status: string;
  conta_id?: string | null;
  data_fechamento: string;
  cancelado_por?: string;
  motivo_cancelamento?: string;
  data_cancelamento?: string;
  empresa_id?: string;
}

interface DBUsuario {
  id: string;
  nome: string;
  avatar: string;
  cargo: CargoUsuario;
  email?: string;
  status?: StatusUsuario;
  empresa_id?: string;
  telefone?: string;
  permissoes?: unknown;
}

interface DBHistorico {
  id: string;
  produto_id: number;
  produto_nome: string;
  tipo: string;
  quantidade: number;
  preco_custo: number;
  usuario_nome: string;
  data: string;
  nota_compra_id?: string | null;
  empresa_id?: string;
}

interface DBCategoria {
  id: number;
  nome: string;
  icone: string;
  ativo: boolean;
  ordem: number;
  empresa_id?: string;
}

interface DBPagamentoGarcomRow {
  id: string;
  garcom_id: string;
  garcom_nome: string;
  valor: number;
  data_pagamento: string;
  descricao: string;
  categoria: string;
  status: string;
  conta_id?: string | null;
  metodo_pagamento?: string | null;
}

const IMPERSONATION_STORAGE_KEY = 'tsystem_impersonated_user_id';

function lerSetorProdutoLocal(eid: string | undefined, produtoId: number): SetorProducao | undefined {
  if (!eid) return undefined;
  try {
    const raw = localStorage.getItem(`tsystem_setores_produtos_${eid}`);
    if (!raw) return undefined;
    const mapa = JSON.parse(raw) as Record<string, unknown>;
    const valor = mapa[String(produtoId)];
    return valor === 'bar' || valor === 'cozinha' ? valor : undefined;
  } catch {
    return undefined;
  }
}

function salvarSetorProdutoLocal(eid: string | undefined, produtoId: number, setor: SetorProducao) {
  if (!eid) return;
  try {
    const chave = `tsystem_setores_produtos_${eid}`;
    const raw = localStorage.getItem(chave);
    const mapa = raw ? (JSON.parse(raw) as Record<string, SetorProducao>) : {};
    mapa[String(produtoId)] = setor;
    localStorage.setItem(chave, JSON.stringify(mapa));
  } catch {
    // Ignora erro de storage local
  }
}

interface MetaProdutoLocal {
  descricao?: string;
  imagens_extras?: string[];
  preco_original?: number | null;
  serve_pessoas?: number | null;
  destaque_tag?: string | null;
}

function lerMetaProdutoLocal(
  eid: string | undefined,
  produtoId: number
): MetaProdutoLocal | undefined {
  if (!eid) return undefined;
  try {
    const raw = localStorage.getItem(`tsystem_meta_produtos_${eid}`);
    if (!raw) return undefined;
    const mapa = JSON.parse(raw) as Record<string, MetaProdutoLocal>;
    return mapa[String(produtoId)];
  } catch {
    return undefined;
  }
}

function salvarMetaProdutoLocal(
  eid: string | undefined,
  produtoId: number,
  meta: MetaProdutoLocal
) {
  if (!eid) return;
  try {
    const chave = `tsystem_meta_produtos_${eid}`;
    const raw = localStorage.getItem(chave);
    const mapa = raw ? (JSON.parse(raw) as Record<string, MetaProdutoLocal>) : {};
    mapa[String(produtoId)] = {
      ...(mapa[String(produtoId)] || {}),
      ...meta
    };
    localStorage.setItem(chave, JSON.stringify(mapa));
  } catch {
    // Ignora erro de storage local
  }
}

function lerPermissoesUsuarioLocal(
  eid: string | undefined,
  usuarioId: string,
  cargo?: CargoUsuario
): PermissoesUsuario | undefined {
  if (!eid) return undefined;
  try {
    const raw = localStorage.getItem(`tsystem_permissoes_usuarios_${eid}`);
    if (!raw) return undefined;
    const mapa = JSON.parse(raw) as Record<string, unknown>;
    return sanitizarPermissoesEntrada(mapa[usuarioId], cargo);
  } catch {
    return undefined;
  }
}

function salvarPermissoesUsuarioLocal(
  eid: string | undefined,
  usuarioId: string,
  permissoes: PermissoesUsuario
) {
  if (!eid) return;
  try {
    const chave = `tsystem_permissoes_usuarios_${eid}`;
    const raw = localStorage.getItem(chave);
    const mapa = raw ? (JSON.parse(raw) as Record<string, PermissoesUsuario>) : {};
    mapa[usuarioId] = permissoes;
    localStorage.setItem(chave, JSON.stringify(mapa));
  } catch {
    // Ignora erro de storage local
  }
}

function erroColunaOuFuncaoAusente(
  error: { message?: string; code?: string } | null,
  identificador: string
): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  const alvo = identificador.toLowerCase();
  return (
    error.code === 'PGRST204' ||
    error.code === 'PGRST202' ||
    error.code === '42703' ||
    msg.includes(alvo) ||
    msg.includes('schema cache') ||
    msg.includes('could not find')
  );
}

function mapearUsuarioDB(perfil: DBUsuario): Garcom {
  const permissoesBanco = sanitizarPermissoesEntrada(perfil.permissoes, perfil.cargo);
  const permissoesFallback = lerPermissoesUsuarioLocal(perfil.empresa_id, perfil.id, perfil.cargo);

  return {
    id: perfil.id,
    nome: perfil.nome,
    avatar: perfil.avatar,
    cargo: perfil.cargo,
    email: perfil.email || '',
    status: perfil.status || 'ativo',
    empresaId: perfil.empresa_id,
    telefone: perfil.telefone || '',
    permissoes: permissoesBanco ?? permissoesFallback
  };
}

type TabelaSync =
  | 'mesas'
  | 'produtos'
  | 'vendas'
  | 'categorias'
  | 'historico_estoque'
  | 'empresas'
  | 'usuarios'
  | 'contas_financeiras'
  | 'movimentacoes_caixa'
  | 'notas_compra_estoque';

function mapearMesaDB(m: DBMesa): Mesa {
  return {
    id: m.id,
    numero: m.numero,
    status: m.status,
    garcomId: m.garcom_id,
    garcomNome: m.garcom_nome,
    nomeCliente: m.nome_cliente || '',
    itens: m.itens || [],
    qrToken: m.qr_token,
    qrAtivo: m.qr_ativo ?? true,
    codigoMesa: m.codigo_mesa || undefined
  };
}

function mapearProdutoDB(p: DBProduto, eid?: string): Produto {
  const setorBanco = p.setor === 'bar' || p.setor === 'cozinha' ? p.setor : undefined;
  const metaLocal = lerMetaProdutoLocal(eid ?? p.empresa_id, p.id);
  const descricao =
    p.descricao !== undefined ? p.descricao || undefined : metaLocal?.descricao;
  const imagensExtras = Array.isArray(p.imagens_extras)
    ? p.imagens_extras.filter((u): u is string => typeof u === 'string' && u.trim() !== '')
    : metaLocal?.imagens_extras;
  const precoOriginal =
    p.preco_original !== undefined
      ? p.preco_original !== null
        ? Number(p.preco_original)
        : null
      : (metaLocal?.preco_original ?? null);
  const servePessoas =
    p.serve_pessoas !== undefined ? p.serve_pessoas : (metaLocal?.serve_pessoas ?? null);
  const destaqueTag =
    p.destaque_tag !== undefined ? p.destaque_tag : (metaLocal?.destaque_tag ?? null);

  return {
    id: p.id,
    nome: p.nome,
    categoria: p.categoria,
    subcategoria: p.subcategoria,
    descricao,
    imagens_extras: imagensExtras,
    preco_original: precoOriginal,
    serve_pessoas: servePessoas,
    destaque_tag: destaqueTag,
    setor: setorBanco ?? lerSetorProdutoLocal(eid ?? p.empresa_id, p.id),
    imagem_url: p.imagem_url,
    preco: Number(p.preco),
    precoCusto: Number(p.preco_custo),
    estoque: p.estoque,
    ativo: p.ativo
  };
}

function mapearCategoriaDB(c: DBCategoria): Categoria {
  return {
    id: c.id,
    nome: c.nome,
    icone: c.icone,
    ativo: c.ativo,
    ordem: c.ordem
  };
}

function mapearVendaDB(v: DBVenda): VendaFechada {
  return {
    id: v.id,
    numeroMesa: v.numero_mesa,
    total: Number(v.total),
    pagamentos: v.pagamentos || [],
    itens: v.itens || [],
    garcomNome: v.garcom_nome,
    nomeCliente: v.nome_cliente || '',
    contaId: v.conta_id ?? null,
    status: (v.status === 'fechada' ? 'concluida' : v.status) as 'concluida' | 'cancelada',
    dataFechamento: v.data_fechamento,
    canceladoPor: v.cancelado_por,
    motivoCancelamento: v.motivo_cancelamento,
    dataCancelamento: v.data_cancelamento
  };
}

function mapearHistoricoDB(h: DBHistorico): MovimentacaoEstoque {
  return {
    id: h.id,
    produtoId: h.produto_id,
    produtoNome: h.produto_nome,
    tipo: h.tipo as 'entrada' | 'inventario' | 'estorno',
    quantidade: h.quantidade,
    precoCusto: Number(h.preco_custo),
    usuarioNome: h.usuario_nome,
    data: h.data,
    notaCompraId: h.nota_compra_id ?? undefined
  };
}

function mapearContaFinanceiraDB(c: DBContaFinanceira): ContaFinanceira {
  return {
    id: c.id,
    nome: c.nome,
    tipo: (c.tipo || 'banco') as TipoContaFinanceira,
    saldoInicial: Number(c.saldo_inicial ?? 0),
    cor: c.cor || 'emerald',
    icone: c.icone || 'wallet',
    recebeDinheiroPdv: Boolean(c.recebe_dinheiro_pdv),
    recebeDigitalPdv: Boolean(c.recebe_digital_pdv),
    ativo: Boolean(c.ativo),
    padrao: Boolean(c.padrao),
    createdAt: c.created_at
  };
}

function mapearMovimentacaoCaixaDB(m: DBMovimentacaoCaixa): MovimentacaoCaixa {
  return {
    id: m.id,
    contaId: m.conta_id,
    contaDestinoId: m.conta_destino_id ?? null,
    notaCompraId: m.nota_compra_id ?? null,
    tipo: m.tipo as TipoMovimentacaoCaixa,
    categoria: m.categoria,
    metodoPagamento: m.metodo_pagamento,
    valor: Number(m.valor),
    dataMovimentacao: m.data_movimentacao,
    descricao: m.descricao || '',
    usuarioNome: m.usuario_nome,
    createdAt: m.created_at
  };
}

function mapearNotaCompraDB(n: DBNotaCompraEstoque): NotaCompraEstoque {
  const itens = Array.isArray(n.itens_nota_compra)
    ? n.itens_nota_compra.map((item: DBItemNotaCompra) => ({
        id: item.id,
        notaId: item.nota_id,
        produtoId: item.produto_id,
        produtoNome: item.produto_nome,
        quantidade: Number(item.quantidade),
        valorUnitario: Number(item.valor_unitario),
        valorTotalItem: Number(item.valor_total_item)
      }))
    : [];
  return {
    id: n.id,
    fornecedor: n.fornecedor,
    numeroNota: n.numero_nota ?? undefined,
    dataCompra: n.data_compra,
    valorItens: Number(n.valor_itens),
    valorExtras: Number(n.valor_extras),
    valorTotal: Number(n.valor_total),
    formaPagamento: n.forma_pagamento,
    contaId: n.conta_id ?? null,
    lancarNoCaixa: Boolean(n.lancar_no_caixa),
    movimentacaoCaixaId: n.movimentacao_caixa_id ?? null,
    status: (n.status === 'estornada' ? 'estornada' : 'ativa'),
    observacoes: n.observacoes ?? undefined,
    usuarioNome: n.usuario_nome,
    canceladoPor: n.cancelado_por ?? undefined,
    dataCancelamento: n.data_cancelamento ?? undefined,
    createdAt: n.created_at,
    itens
  };
}

function garantirSucesso(error: { message?: string } | null, mensagemPadrao: string) {
  if (error) {
    throw new Error(error.message || mensagemPadrao);
  }
}

function salvarCacheLocal(eid: string, parte: { mesas?: Mesa[]; produtos?: Produto[]; categorias?: Categoria[] }) {
  try {
    const chave = `tsystem_cache_${eid}`;
    const atualRaw = localStorage.getItem(chave);
    const atual = atualRaw ? JSON.parse(atualRaw) : {};
    localStorage.setItem(chave, JSON.stringify({ ...atual, ...parte }));
  } catch {
    // Ignora erro de quota ou storage indisponível
  }
}

function lerCacheLocal(eid: string): { mesas?: Mesa[]; produtos?: Produto[]; categorias?: Categoria[] } | null {
  try {
    const raw = localStorage.getItem(`tsystem_cache_${eid}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [dadosEmpresa, setDadosEmpresa] = useState<EmpresaSaaS | null | undefined>(undefined);
  const [carregandoContexto, setCarregandoContexto] = useState<boolean>(true);
  const [mesas, setMesas] = useState<Mesa[]>([]);
  const [historicoVendas, setHistoricoVendas] = useState<VendaFechada[]>([]);
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [historicoEstoque, setHistoricoEstoque] = useState<MovimentacaoEstoque[]>([]);
  const [usuarios, setUsuarios] = useState<Garcom[]>([]);
  const [historicoPagamentos, setHistoricoPagamentos] = useState<PagamentoGarcom[]>([]);
  const [contasFinanceiras, setContasFinanceiras] = useState<ContaFinanceira[]>([]);
  const [movimentacoesCaixa, setMovimentacoesCaixa] = useState<MovimentacaoCaixa[]>([]);
  const [notasCompraEstoque, setNotasCompraEstoque] = useState<NotaCompraEstoque[]>([]);
  const [garcomLogado, setGarcomLogadoState] = useState<Garcom | null>(null);

  const isAdminRef = useRef<boolean>(false);
  const isSuperAdminRef = useRef<boolean>(false);
  const podeCarregarEstoqueRef = useRef<boolean>(false);
  const podeCarregarFinanceiroRef = useRef<boolean>(false);
  const moduloFinanceiroContratadoRef = useRef<boolean | undefined>(undefined);
  useEffect(() => {
    const isAdmin = garcomLogado?.cargo === 'admin' || garcomLogado?.cargo === 'super_admin';
    isAdminRef.current = isAdmin;
    isSuperAdminRef.current = garcomLogado?.cargo === 'super_admin';
    podeCarregarEstoqueRef.current = isAdmin || temPermissaoModulo(garcomLogado, 'estoque');
    podeCarregarFinanceiroRef.current = isAdmin || temPermissaoModulo(garcomLogado, 'financeiro');
    moduloFinanceiroContratadoRef.current =
      garcomLogado?.cargo === 'super_admin'
        ? true
        : dadosEmpresa !== undefined
          ? Boolean(dadosEmpresa?.modulos_ativos?.includes('financeiro'))
          : undefined;
  }, [garcomLogado, dadosEmpresa]);

  const realtimeDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isRecuperacaoInicial =
    typeof window !== 'undefined' &&
    (window.location.hash.includes('type=recovery') ||
      window.location.search.includes('type=recovery') ||
      window.location.search.includes('modo=redefinir-senha'));
  const isFluxoRecuperacaoSenhaRef = useRef<boolean>(isRecuperacaoInicial);
  const isFluxoConfirmacaoEmailRef = useRef<boolean>(
    typeof window !== 'undefined' &&
      !isRecuperacaoInicial &&
      (window.location.hash.includes('type=signup') ||
        window.location.hash.includes('access_token=') ||
        window.location.search.includes('confirmado=sucesso') ||
        window.location.search.includes('token_hash='))
  );

  const obterEmpresaId = useCallback((): string | undefined => {
    return garcomLogado?.empresaId;
  }, [garcomLogado?.empresaId]);

  // Busca o perfil em public.usuarios ou provisiona automaticamente caso o usuário tenha acabado de confirmar o e-mail de cadastro
  const obterOuProvisionarPerfil = useCallback(async (
    userId: string,
    emailUsuario?: string,
    metadata?: Record<string, unknown>
  ): Promise<DBUsuario | null> => {
    let { data: perfil } = await supabase
      .from('usuarios')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (!perfil && emailUsuario) {
      const emailLimpoFallback = emailUsuario.trim().toLowerCase();
      const resPorEmail = await supabase
        .from('usuarios')
        .select('*')
        .eq('email', emailLimpoFallback)
        .maybeSingle();
      perfil = resPorEmail.data;
    }

    if (!perfil && metadata) {
      const nomeEmpresa = typeof metadata.nome_empresa === 'string' ? metadata.nome_empresa : undefined;
      const nomeUsuario = typeof metadata.nome_usuario === 'string' ? metadata.nome_usuario : undefined;
      const documento = typeof metadata.documento === 'string' ? metadata.documento : null;
      const telefone = typeof metadata.telefone === 'string' ? metadata.telefone : null;
      const emailLimpo = (emailUsuario || '').trim().toLowerCase();

      if (nomeEmpresa && nomeUsuario) {
        const { error: rpcError } = await supabase.rpc('criar_workspace_onboarding', {
          p_nome_empresa: nomeEmpresa,
          p_nome_usuario: nomeUsuario,
          p_email: emailLimpo,
          p_documento: documento,
          p_telefone: telefone
        });

        // Se a RPC falhou, verifica se o perfil já foi criado por trigger antes de tentar fallback manual
        if (rpcError) {
          const { data: perfilExistente } = await supabase
            .from('usuarios')
            .select('*')
            .or(`id.eq.${userId},email.eq.${emailLimpo}`)
            .maybeSingle();

          if (perfilExistente) {
            perfil = perfilExistente;
          } else {
            const { data: novaEmpresa } = await supabase
              .from('empresas')
              .insert([{
                nome_fantasia: nomeEmpresa,
                documento,
                telefone,
                status_assinatura: 'pendente',
                data_vencimento: null
              }])
              .select('id')
              .single();

            if (novaEmpresa) {
              const { error: errInsertUser } = await supabase.from('usuarios').insert([{
                id: userId,
                nome: nomeUsuario,
                email: emailLimpo,
                telefone,
                cargo: 'admin',
                status: 'ativo',
                avatar: '👑',
                empresa_id: novaEmpresa.id
              }]);

              // Rollback atômico: nunca deixa um estabelecimento órfão sem usuário
              if (errInsertUser) {
                await supabase.from('empresas').delete().eq('id', novaEmpresa.id);
              }
            }
          }
        }

        if (!perfil) {
          const resNovoPerfil = await supabase
            .from('usuarios')
            .select('*')
            .eq('id', userId)
            .maybeSingle();
          perfil = resNovoPerfil.data;
        }
      }
    }

    // Se o perfil acabou de ser provisionado via auto-atendimento (/cadastro), garante que a empresa inicie como 'pendente'
    if (
      perfil?.empresa_id &&
      perfil.cargo !== 'super_admin' &&
      metadata?.requer_plano_inicial === true
    ) {
      await supabase.rpc('normalizar_empresa_pendente_onboarding', {
        p_empresa_id: perfil.empresa_id
      });

      const { error: errUpdEmp } = await supabase
        .from('empresas')
        .update({
          status_assinatura: 'pendente',
          data_vencimento: null
        })
        .eq('id', perfil.empresa_id);

      if (!errUpdEmp) {
        await supabase.auth
          .updateUser({
            data: { requer_plano_inicial: false }
          })
          .catch(() => null);
      }
    }

    return (perfil as DBUsuario | null) ?? null;
  }, []);

  const normalizarRegistroEmpresa = useCallback(
    (rawEmpresa: Record<string, unknown>, metadata?: Record<string, unknown>): EmpresaSaaS => {
      const statusBanco = String(rawEmpresa.status_assinatura || 'pendente');
      const valorMensal = Number(rawEmpresa.valor_mensalidade ?? 149.90);

      // Regra de Negócio: O período de 7 dias grátis ('degustacao') NUNCA é liberado automaticamente
      // no auto-cadastro (/cadastro); ele só existe quando ativado pelo Super Admin no painel /master
      // (que define valor_mensalidade = 0). Se o banco estiver com 'degustacao' mas valor_mensalidade > 0
      // (ou requer_plano_inicial === true), força o status para 'pendente'.
      const isTrialAutomaticoNaoAutorizado =
        (statusBanco === 'degustacao' && valorMensal > 0) ||
        (metadata?.requer_plano_inicial === true && statusBanco === 'degustacao');

      return {
        id: String(rawEmpresa.id),
        nome_fantasia: String(rawEmpresa.nome_fantasia || ''),
        status_assinatura: isTrialAutomaticoNaoAutorizado ? 'pendente' : statusBanco,
        data_vencimento: isTrialAutomaticoNaoAutorizado
          ? ''
          : String(rawEmpresa.data_vencimento || ''),
        valor_mensalidade: valorMensal,
        plano_nome: String(rawEmpresa.plano_nome || 'Assinatura Premium'),
        ciclo_cobranca: String(rawEmpresa.ciclo_cobranca || 'semestral'),
        documento: String(rawEmpresa.documento || ''),
        telefone: String(rawEmpresa.telefone || ''),
        nome_exibicao: String(rawEmpresa.nome_exibicao || ''),
        email_contato: String(rawEmpresa.email_contato || ''),
        modulos_ativos: Array.isArray(rawEmpresa.modulos_ativos)
          ? rawEmpresa.modulos_ativos.filter((m): m is string => typeof m === 'string')
          : [],
        valor_modulos_mensal: Math.max(0, Number(rawEmpresa.valor_modulos_mensal ?? 0) || 0),
        cancelar_assinatura_ao_vencer: Boolean(rawEmpresa.cancelar_assinatura_ao_vencer),
        qr_modo_seguranca:
          rawEmpresa.qr_modo_seguranca === 'codigo_mesa' ? 'codigo_mesa' : 'aberto'
      };
    },
    []
  );

  const carregarENormalizarEmpresa = useCallback(async (
    empresaId: string,
    metadata?: Record<string, unknown>
  ): Promise<EmpresaSaaS | null> => {
    const { data: rawEmpresa } = await supabase
      .from('empresas')
      .select('*')
      .eq('id', empresaId)
      .limit(1)
      .maybeSingle();

    if (!rawEmpresa) return null;

    const normalizada = normalizarRegistroEmpresa(rawEmpresa as Record<string, unknown>, metadata);

    if (
      normalizada.status_assinatura === 'pendente' &&
      String(rawEmpresa.status_assinatura) === 'degustacao'
    ) {
      await supabase.rpc('normalizar_empresa_pendente_onboarding', {
        p_empresa_id: empresaId
      });

      const { error: errUpd } = await supabase
        .from('empresas')
        .update({
          status_assinatura: 'pendente',
          data_vencimento: null
        })
        .eq('id', empresaId);

      if (!errUpd && metadata?.requer_plano_inicial === true) {
        await supabase.auth
          .updateUser({
            data: { requer_plano_inicial: false }
          })
          .catch(() => null);
      }
    }

    return normalizada;
  }, [normalizarRegistroEmpresa]);

  const sincronizarSessaoSegura = useCallback(async () => {
    try {
      if (typeof window !== 'undefined' && window.location.search.includes('token_hash=')) {
        const params = new URLSearchParams(window.location.search);
        const tokenHash = params.get('token_hash');
        const tipoOtp = params.get('type') === 'recovery' || isFluxoRecuperacaoSenhaRef.current ? 'recovery' : 'signup';
        if (tokenHash) {
          await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: tipoOtp
          }).catch(() => null);
        }
      }

      const { data: { session }, error: sessionError } = await supabase.auth.getSession();

      if (sessionError || !session?.user) {
        if (isFluxoConfirmacaoEmailRef.current) {
          sessionStorage.setItem('tsystem_email_confirmado_aviso', 'true');
        }
        sessionStorage.removeItem(IMPERSONATION_STORAGE_KEY);
        localStorage.removeItem('coral_device_session');
        setGarcomLogadoState(null);
        setCarregandoContexto(false);
        return;
      }

      // Se o usuário chegou pelo link de recuperação de senha (Reset password), mantém a sessão aberta
      // e aguarda ele cadastrar a nova senha na tela de Login sem deslogar e sem redirecionar antes da hora
      if (
        isFluxoRecuperacaoSenhaRef.current ||
        sessionStorage.getItem('tsystem_password_recovery_mode') === 'true'
      ) {
        sessionStorage.setItem('tsystem_password_recovery_mode', 'true');
        if (session.user.email) {
          localStorage.setItem('tsystem_saved_email', session.user.email.trim().toLowerCase());
        }
        setCarregandoContexto(false);
        return;
      }

      if (isFluxoConfirmacaoEmailRef.current) {
        isFluxoConfirmacaoEmailRef.current = false;
        sessionStorage.setItem('tsystem_email_confirmado_aviso', 'true');
        if (session.user.email) {
          localStorage.setItem('tsystem_saved_email', session.user.email.trim().toLowerCase());
        }
        const perfilConfirmado = await obterOuProvisionarPerfil(
          session.user.id,
          session.user.email,
          session.user.user_metadata
        );
        if (perfilConfirmado?.empresa_id) {
          await carregarENormalizarEmpresa(perfilConfirmado.empresa_id, session.user.user_metadata);
        }
        await supabase.auth.signOut();
        setGarcomLogadoState(null);
        setCarregandoContexto(false);
        return;
      }

      // Se o usuário desmarcou "Manter conectado" e fechou o navegador, encerra a sessão ao reabrir
      if (localStorage.getItem('tsystem_remember_me') === 'false' && !sessionStorage.getItem('tsystem_active_tab_session')) {
        await supabase.auth.signOut();
        sessionStorage.removeItem(IMPERSONATION_STORAGE_KEY);
        setGarcomLogadoState(null);
        setCarregandoContexto(false);
        return;
      }
      sessionStorage.setItem('tsystem_active_tab_session', 'true');

      const perfilReal = await obterOuProvisionarPerfil(
        session.user.id,
        session.user.email,
        session.user.user_metadata
      );

      if (!perfilReal || perfilReal.status === 'bloqueado') {
        await supabase.auth.signOut();
        sessionStorage.removeItem(IMPERSONATION_STORAGE_KEY);
        setGarcomLogadoState(null);
        setCarregandoContexto(false);
        return;
      }

      const impersonatedUserId = sessionStorage.getItem(IMPERSONATION_STORAGE_KEY);
      if (perfilReal.cargo === 'super_admin' && impersonatedUserId) {
        const { data: perfilImpersonado } = await supabase
          .from('usuarios')
          .select('*')
          .eq('id', impersonatedUserId)
          .maybeSingle();

        if (perfilImpersonado) {
          const usuarioImpersonado = mapearUsuarioDB(perfilImpersonado as DBUsuario);
          if (usuarioImpersonado.empresaId) {
            const empresaImp = await carregarENormalizarEmpresa(usuarioImpersonado.empresaId);
            setDadosEmpresa(empresaImp);
          } else {
            setCarregandoContexto(false);
          }
          setGarcomLogadoState(usuarioImpersonado);
          return;
        }
      }

      const usuarioMapeado = mapearUsuarioDB(perfilReal);
      if (usuarioMapeado.cargo === 'super_admin') {
        setGarcomLogadoState(usuarioMapeado);
        setCarregandoContexto(false);
        if (usuarioMapeado.empresaId) {
          void carregarENormalizarEmpresa(
            usuarioMapeado.empresaId,
            session.user.user_metadata
          )
            .then((empresaValidada) => setDadosEmpresa(empresaValidada))
            .catch(() => null);
        }
        return;
      }

      if (usuarioMapeado.empresaId) {
        const empresaValidada = await carregarENormalizarEmpresa(
          usuarioMapeado.empresaId,
          session.user.user_metadata
        );
        setDadosEmpresa(empresaValidada);
      } else {
        setCarregandoContexto(false);
      }
      setGarcomLogadoState(usuarioMapeado);
    } catch {
      setGarcomLogadoState(null);
      setCarregandoContexto(false);
    }
  }, [carregarENormalizarEmpresa, obterOuProvisionarPerfil]);

  useEffect(() => {
    localStorage.removeItem('coral_device_session');
    const inicializacaoSessao = setTimeout(() => {
      void sincronizarSessaoSegura();
    }, 0);

    const { data: authListener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        sessionStorage.removeItem(IMPERSONATION_STORAGE_KEY);
        sessionStorage.removeItem('tsystem_password_recovery_mode');
        setGarcomLogadoState(null);
        setDadosEmpresa(null);
        setCarregandoContexto(false);
      } else if (event === 'PASSWORD_RECOVERY') {
        isFluxoRecuperacaoSenhaRef.current = true;
        sessionStorage.setItem('tsystem_password_recovery_mode', 'true');
        setCarregandoContexto(false);
      } else if (event === 'SIGNED_IN' && isFluxoConfirmacaoEmailRef.current) {
        void sincronizarSessaoSegura();
      }
    });

    return () => {
      clearTimeout(inicializacaoSessao);
      authListener.subscription.unsubscribe();
    };
  }, [sincronizarSessaoSegura]);

  const setGarcomLogado = useCallback((garcom: Garcom | null) => {
    if (!garcom) {
      sessionStorage.removeItem(IMPERSONATION_STORAGE_KEY);
      localStorage.removeItem('coral_device_session');
      void supabase.auth.signOut();
      setGarcomLogadoState(null);
      setCarregandoContexto(false);
      return;
    }

    if (garcomLogado?.cargo === 'super_admin' && garcom.id !== garcomLogado.id) {
      sessionStorage.setItem(IMPERSONATION_STORAGE_KEY, garcom.id);
    }
    if (garcom.empresaId && garcom.empresaId !== garcomLogado?.empresaId) {
      setCarregandoContexto(true);
    }
    setGarcomLogadoState(garcom);
  }, [garcomLogado]);

  const registrarAuditoria = async (acao: string, entidade: string, detalhes: string) => {
    const eid = obterEmpresaId();
    if (!eid || !garcomLogado?.id) return;

    await supabase.from('auditoria_logs').insert([{
      empresa_id: eid,
      usuario_id: garcomLogado.id,
      usuario_nome: garcomLogado.nome,
      acao,
      entidade,
      detalhes
    }]);
  };

  const verificarAcessoLiberado = useCallback((): boolean => {
    if (garcomLogado?.cargo === 'super_admin') return true;
    if (!dadosEmpresa) return false;
    if (dadosEmpresa.status_assinatura !== 'ativa' && dadosEmpresa.status_assinatura !== 'degustacao') return false;
    if (!dadosEmpresa.data_vencimento) {
      return dadosEmpresa.status_assinatura === 'ativa';
    }
    const dataApenas = dadosEmpresa.data_vencimento.split('T')[0];
    const [ano, mes, dia] = dataApenas.split('-');
    const dataLimite = new Date(Number(ano), Number(mes) - 1, Number(dia), 23, 59, 59, 999);
    const dataAtual = new Date();
    return dataAtual.getTime() <= dataLimite.getTime();
  }, [garcomLogado, dadosEmpresa]);

  const moduloContratado = useCallback(
    (modulo: ModuloPermissao): boolean =>
      moduloIncluidoNoPlano(modulo, garcomLogado?.cargo, dadosEmpresa?.modulos_ativos),
    [garcomLogado?.cargo, dadosEmpresa?.modulos_ativos]
  );

  const carregarDados = useCallback(async (silencioso = false) => {
    const eid = obterEmpresaId();
    if (!eid) return;

    let timeoutSeguranca: ReturnType<typeof setTimeout> | null = null;

    if (!silencioso) {
      // Hidratação imediata via cache local para abertura rápida em 3G/4G oscilante
      const cache = lerCacheLocal(eid);
      const temCacheOperacional = Boolean(cache?.mesas?.length || cache?.produtos?.length);
      if (cache) {
        if (cache.mesas?.length) setMesas(cache.mesas);
        if (cache.produtos?.length) setProdutos(cache.produtos);
        if (cache.categorias?.length) setCategorias(cache.categorias);
      }
      if (temCacheOperacional) {
        setCarregandoContexto(false);
      } else {
        setCarregandoContexto(true);
        timeoutSeguranca = setTimeout(() => {
          setCarregandoContexto(false);
        }, 6000);
      }
    }

    try {
      const carregarEstoque = isAdminRef.current || podeCarregarEstoqueRef.current;
      const permissaoFinanceiro = isAdminRef.current || podeCarregarFinanceiroRef.current;
      const carregarFinanceiro =
        permissaoFinanceiro && (isSuperAdminRef.current || moduloFinanceiroContratadoRef.current === true);
      const carregarTabelasAdmin = carregarEstoque || carregarFinanceiro;
      const respostaVazia = Promise.resolve({ data: null, error: null });

      const [
        resMesas,
        resProds,
        resVendas,
        resUsers,
        resHist,
        resCats,
        resPagamentos,
        resEmpresa,
        resContas,
        resMovCaixa,
        resNotas
      ] = await Promise.all([
        supabase.from('mesas').select('*').eq('empresa_id', eid).is('deletado_em', null).order('numero'),
        supabase.from('produtos').select('*').eq('empresa_id', eid).is('deletado_em', null).order('id'),
        supabase.from('vendas').select('*').eq('empresa_id', eid).order('data_fechamento', { ascending: false }).limit(carregarTabelasAdmin ? 500 : 120),
        supabase.from('usuarios').select('*').eq('empresa_id', eid).is('deletado_em', null),
        carregarEstoque
          ? supabase.from('historico_estoque').select('*').eq('empresa_id', eid).order('data', { ascending: false }).limit(300)
          : respostaVazia,
        supabase.from('categorias').select('*').eq('empresa_id', eid).is('deletado_em', null).order('ordem', { ascending: true }),
        supabase.from('pagamentos_garcons').select('*').eq('empresa_id', eid).is('deletado_em', null).order('data_pagamento', { ascending: false }).limit(200),
        supabase.from('empresas').select('*').eq('id', eid).limit(1).maybeSingle(),
        carregarFinanceiro
          ? supabase.from('contas_financeiras').select('*').eq('empresa_id', eid).is('deletado_em', null).order('padrao', { ascending: false }).order('created_at', { ascending: true })
          : respostaVazia,
        carregarFinanceiro
          ? supabase.from('movimentacoes_caixa').select('*').eq('empresa_id', eid).is('deletado_em', null).order('data_movimentacao', { ascending: false }).limit(500)
          : respostaVazia,
        carregarFinanceiro
          ? supabase.from('notas_compra_estoque').select('*, itens_nota_compra(*)').eq('empresa_id', eid).order('data_compra', { ascending: false }).order('created_at', { ascending: false }).limit(200)
          : respostaVazia
      ]);

      let dadosMesas = resMesas.data as DBMesa[] | null;
      if (dadosMesas && dadosMesas.length === 0) {
        const mesasPadrao = [1, 2, 3, 4, 5, 6].map(n => ({ numero: n, status: 'livre', itens: [], empresa_id: eid }));
        const { error } = await supabase.from('mesas').insert(mesasPadrao);
        if (!error) {
          const novasMesas = await supabase.from('mesas').select('*').eq('empresa_id', eid).is('deletado_em', null).order('numero');
          dadosMesas = novasMesas.data as DBMesa[] | null;
        }
      }

      const mesasMapeadas = dadosMesas ? dadosMesas.map(mapearMesaDB) : undefined;
      const prodsMapeados = resProds.data ? (resProds.data as DBProduto[]).map(p => mapearProdutoDB(p, eid)) : undefined;
      const catsMapeadas = resCats.data ? (resCats.data as DBCategoria[]).map(mapearCategoriaDB) : undefined;

      if (mesasMapeadas) setMesas(mesasMapeadas);
      if (prodsMapeados) setProdutos(prodsMapeados);
      if (catsMapeadas) setCategorias(catsMapeadas);

      if (mesasMapeadas || prodsMapeados || catsMapeadas) {
        salvarCacheLocal(eid, {
          ...(mesasMapeadas ? { mesas: mesasMapeadas } : {}),
          ...(prodsMapeados ? { produtos: prodsMapeados } : {}),
          ...(catsMapeadas ? { categorias: catsMapeadas } : {})
        });
      }

      if (resVendas.data) {
        setHistoricoVendas((resVendas.data as DBVenda[]).map(mapearVendaDB));
      }

      if (resUsers.data) {
        setUsuarios((resUsers.data as DBUsuario[]).map(mapearUsuarioDB));
      }

      if (resHist.data) {
        setHistoricoEstoque((resHist.data as DBHistorico[]).map(mapearHistoricoDB));
      }

      if (resPagamentos.data) {
        setHistoricoPagamentos((resPagamentos.data as DBPagamentoGarcomRow[]).map((p: DBPagamentoGarcomRow): PagamentoGarcom => ({
          id: p.id,
          garcomId: p.garcom_id,
          garcomNome: p.garcom_nome,
          valor: Number(p.valor),
          data: p.data_pagamento,
          descricao: p.descricao,
          categoria: p.categoria as CategoriaPagamentoGarcom,
          status: p.status as StatusPagamentoGarcom,
          contaId: p.conta_id ?? null,
          metodoPagamento: p.metodo_pagamento || 'Dinheiro'
        })));
      }

      const empresaNormalizada = resEmpresa.data
        ? normalizarRegistroEmpresa(resEmpresa.data as Record<string, unknown>)
        : null;
      const financeiroAtivoAgora =
        isSuperAdminRef.current ||
        (empresaNormalizada
          ? Boolean(empresaNormalizada.modulos_ativos?.includes('financeiro'))
          : moduloFinanceiroContratadoRef.current === true);

      if (resEmpresa.data && empresaNormalizada) {
        setDadosEmpresa(empresaNormalizada);
      } else if (!silencioso && !resEmpresa.error) {
        setDadosEmpresa(null);
      }

      if (!financeiroAtivoAgora) {
        setContasFinanceiras([]);
        setMovimentacoesCaixa([]);
        setNotasCompraEstoque([]);
      } else if (permissaoFinanceiro) {
        let contasDados = resContas.data as DBContaFinanceira[] | null;
        let movCaixaDados = resMovCaixa.data as DBMovimentacaoCaixa[] | null;
        let notasDados = resNotas.data as DBNotaCompraEstoque[] | null;

        if (!carregarFinanceiro) {
          const [resContasPos, resMovPos, resNotasPos] = await Promise.all([
            supabase.from('contas_financeiras').select('*').eq('empresa_id', eid).is('deletado_em', null).order('padrao', { ascending: false }).order('created_at', { ascending: true }),
            supabase.from('movimentacoes_caixa').select('*').eq('empresa_id', eid).is('deletado_em', null).order('data_movimentacao', { ascending: false }).limit(500),
            supabase.from('notas_compra_estoque').select('*, itens_nota_compra(*)').eq('empresa_id', eid).order('data_compra', { ascending: false }).order('created_at', { ascending: false }).limit(200)
          ]);
          contasDados = resContasPos.data as DBContaFinanceira[] | null;
          movCaixaDados = resMovPos.data as DBMovimentacaoCaixa[] | null;
          notasDados = resNotasPos.data as DBNotaCompraEstoque[] | null;
        }

        if (contasDados) {
          const contasMapeadas = contasDados.map(mapearContaFinanceiraDB);
          if (contasMapeadas.length === 0) {
            const { data: contasProvisionadas, error: errProv } = await supabase.rpc('garantir_contas_financeiras_padrao', {
              p_empresa_id: eid
            });
            if (!errProv && Array.isArray(contasProvisionadas)) {
              setContasFinanceiras((contasProvisionadas as DBContaFinanceira[]).map(mapearContaFinanceiraDB));
            } else {
              setContasFinanceiras([]);
            }
          } else {
            setContasFinanceiras(contasMapeadas);
          }
        }

        if (movCaixaDados) {
          setMovimentacoesCaixa(movCaixaDados.map(mapearMovimentacaoCaixaDB));
        }

        if (notasDados) {
          setNotasCompraEstoque(notasDados.map(mapearNotaCompraDB));
        }
      }
    } catch (err) {
      console.error('Erro ao carregar dados do Supabase:', err);
      // Em oscilações de internet, preserva o estado/cache atual sem derrubar a tela
    } finally {
      if (timeoutSeguranca) clearTimeout(timeoutSeguranca);
      setCarregandoContexto(false);
    }
  }, [obterEmpresaId, normalizarRegistroEmpresa]);

  const recarregarTabela = useCallback(async (tabela: TabelaSync) => {
    const eid = obterEmpresaId();
    if (!eid) return;

    try {
      if (tabela === 'mesas') {
        const { data } = await supabase.from('mesas').select('*').eq('empresa_id', eid).is('deletado_em', null).order('numero');
        if (data) {
          const mapeadas = (data as DBMesa[]).map(mapearMesaDB);
          setMesas(mapeadas);
          salvarCacheLocal(eid, { mesas: mapeadas });
        }
      } else if (tabela === 'produtos') {
        const { data } = await supabase.from('produtos').select('*').eq('empresa_id', eid).is('deletado_em', null).order('id');
        if (data) {
          const mapeados = (data as DBProduto[]).map(p => mapearProdutoDB(p, eid));
          setProdutos(mapeados);
          salvarCacheLocal(eid, { produtos: mapeados });
        }
      } else if (tabela === 'usuarios') {
        const { data } = await supabase.from('usuarios').select('*').eq('empresa_id', eid).is('deletado_em', null);
        if (data) {
          const usuariosMapeados = (data as DBUsuario[]).map(mapearUsuarioDB);
          setUsuarios(usuariosMapeados);
          setGarcomLogadoState((atual) => {
            if (!atual) return atual;
            const encontrado = usuariosMapeados.find((u) => u.id === atual.id);
            if (!encontrado || encontrado.status === 'bloqueado') return atual;
            return encontrado;
          });
        }
      } else if (tabela === 'categorias') {
        const { data } = await supabase.from('categorias').select('*').eq('empresa_id', eid).is('deletado_em', null).order('ordem', { ascending: true });
        if (data) {
          const mapeadas = (data as DBCategoria[]).map(mapearCategoriaDB);
          setCategorias(mapeadas);
          salvarCacheLocal(eid, { categorias: mapeadas });
        }
      } else if (tabela === 'vendas') {
        const { data } = await supabase.from('vendas').select('*').eq('empresa_id', eid).order('data_fechamento', { ascending: false }).limit(500);
        if (data) setHistoricoVendas((data as DBVenda[]).map(mapearVendaDB));
      } else if (tabela === 'historico_estoque') {
        const { data } = await supabase.from('historico_estoque').select('*').eq('empresa_id', eid).order('data', { ascending: false }).limit(300);
        if (data) setHistoricoEstoque((data as DBHistorico[]).map(mapearHistoricoDB));
      } else if (tabela === 'contas_financeiras') {
        if (!isSuperAdminRef.current && moduloFinanceiroContratadoRef.current !== true) return;
        const { data } = await supabase.from('contas_financeiras').select('*').eq('empresa_id', eid).is('deletado_em', null).order('padrao', { ascending: false }).order('created_at', { ascending: true });
        if (data) setContasFinanceiras((data as DBContaFinanceira[]).map(mapearContaFinanceiraDB));
      } else if (tabela === 'movimentacoes_caixa') {
        if (!isSuperAdminRef.current && moduloFinanceiroContratadoRef.current !== true) return;
        const { data } = await supabase.from('movimentacoes_caixa').select('*').eq('empresa_id', eid).is('deletado_em', null).order('data_movimentacao', { ascending: false }).limit(500);
        if (data) setMovimentacoesCaixa((data as DBMovimentacaoCaixa[]).map(mapearMovimentacaoCaixaDB));
      } else if (tabela === 'notas_compra_estoque') {
        if (!isSuperAdminRef.current && moduloFinanceiroContratadoRef.current !== true) return;
        const { data } = await supabase.from('notas_compra_estoque').select('*, itens_nota_compra(*)').eq('empresa_id', eid).order('data_compra', { ascending: false }).order('created_at', { ascending: false }).limit(200);
        if (data) setNotasCompraEstoque((data as DBNotaCompraEstoque[]).map(mapearNotaCompraDB));
      } else if (tabela === 'empresas') {
        const { data } = await supabase.from('empresas').select('*').eq('id', eid).limit(1).maybeSingle();
        if (data) {
          const empresaNormalizada = normalizarRegistroEmpresa(data as Record<string, unknown>);
          setDadosEmpresa(empresaNormalizada);

          const financeiroAtivo =
            isSuperAdminRef.current || Boolean(empresaNormalizada.modulos_ativos?.includes('financeiro'));

          if (financeiroAtivo && (isAdminRef.current || podeCarregarFinanceiroRef.current)) {
            const [resContas, resMovCaixa, resNotas] = await Promise.all([
              supabase.from('contas_financeiras').select('*').eq('empresa_id', eid).is('deletado_em', null).order('padrao', { ascending: false }).order('created_at', { ascending: true }),
              supabase.from('movimentacoes_caixa').select('*').eq('empresa_id', eid).is('deletado_em', null).order('data_movimentacao', { ascending: false }).limit(500),
              supabase.from('notas_compra_estoque').select('*, itens_nota_compra(*)').eq('empresa_id', eid).order('data_compra', { ascending: false }).order('created_at', { ascending: false }).limit(200)
            ]);

            if (resContas.data) {
              const contasMapeadas = (resContas.data as DBContaFinanceira[]).map(mapearContaFinanceiraDB);
              if (contasMapeadas.length === 0) {
                const { data: contasProvisionadas, error: errProv } = await supabase.rpc('garantir_contas_financeiras_padrao', {
                  p_empresa_id: eid
                });
                if (!errProv && Array.isArray(contasProvisionadas)) {
                  setContasFinanceiras((contasProvisionadas as DBContaFinanceira[]).map(mapearContaFinanceiraDB));
                } else {
                  setContasFinanceiras([]);
                }
              } else {
                setContasFinanceiras(contasMapeadas);
              }
            }
            if (resMovCaixa.data) {
              setMovimentacoesCaixa((resMovCaixa.data as DBMovimentacaoCaixa[]).map(mapearMovimentacaoCaixaDB));
            }
            if (resNotas.data) {
              setNotasCompraEstoque((resNotas.data as DBNotaCompraEstoque[]).map(mapearNotaCompraDB));
            }
          } else if (!financeiroAtivo) {
            setContasFinanceiras([]);
            setMovimentacoesCaixa([]);
            setNotasCompraEstoque([]);
          }
        }
      }
    } catch (err) {
      console.warn(`Falha ao sincronizar tabela ${tabela}:`, err);
    }
  }, [obterEmpresaId, normalizarRegistroEmpresa]);

  // Personalização: nome exibido no topo do sistema
  const atualizarIdentidadeEmpresa = useCallback(async (nomeExibicao: string): Promise<void> => {
    const eid = obterEmpresaId();
    if (!eid) throw new Error('Estabelecimento não identificado.');

    const { data, error } = await supabase.rpc('atualizar_identidade_estabelecimento', {
      p_empresa_id: eid,
      p_nome_exibicao: nomeExibicao.trim()
    });
    if (error) throw new Error(error.message);

    const nomeSalvo = typeof data === 'string' ? data : '';
    setDadosEmpresa((prev) => (prev ? { ...prev, nome_exibicao: nomeSalvo } : prev));
  }, [obterEmpresaId]);

  // Gestão: o administrador edita os dados cadastrais da sua própria empresa
  const atualizarDadosMinhaEmpresa = useCallback(async (dados: {
    nome_fantasia: string;
    nome_exibicao?: string;
    documento?: string;
    telefone?: string;
    email_contato?: string;
  }): Promise<void> => {
    const eid = obterEmpresaId();
    if (!eid) throw new Error('Estabelecimento não identificado.');

    const payloadRpc = {
      p_empresa_id: eid,
      p_nome_fantasia: dados.nome_fantasia.trim(),
      p_nome_exibicao: dados.nome_exibicao ? dados.nome_exibicao.trim() : null,
      p_documento: dados.documento ? dados.documento.replace(/\D/g, '') : null,
      p_telefone: dados.telefone ? dados.telefone.replace(/\D/g, '') : null,
      p_email_contato: dados.email_contato ? dados.email_contato.trim().toLowerCase() : null
    };

    let rpcSuccess = false;
    try {
      const { data, error } = await supabase.rpc('atualizar_dados_minha_empresa', payloadRpc);
      if (!error && data) {
        rpcSuccess = true;
      }
    } catch {
      rpcSuccess = false;
    }

    if (!rpcSuccess) {
      const payloadDireto = {
        nome_fantasia: payloadRpc.p_nome_fantasia,
        nome_exibicao: payloadRpc.p_nome_exibicao,
        documento: payloadRpc.p_documento,
        telefone: payloadRpc.p_telefone,
        email_contato: payloadRpc.p_email_contato
      };

      const { error: errUpdate } = await supabase
        .from('empresas')
        .update(payloadDireto)
        .eq('id', eid);

      if (errUpdate) {
        throw new Error(errUpdate.message);
      }
    }

    setDadosEmpresa((prev) => (prev ? {
      ...prev,
      nome_fantasia: payloadRpc.p_nome_fantasia,
      nome_exibicao: payloadRpc.p_nome_exibicao ?? '',
      documento: payloadRpc.p_documento ?? '',
      telefone: payloadRpc.p_telefone ?? '',
      email_contato: payloadRpc.p_email_contato ?? ''
    } : prev));
  }, [obterEmpresaId]);

  // Logout automático por inatividade (30 minutos) — Otimizado com Throttle + Passive Listeners
  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;
    let ultimoResetMs = 0;
    const fazerLogout = () => setGarcomLogado(null);

    const resetarTimer = () => {
      const agora = Date.now();
      if (agora - ultimoResetMs < 10000) return;
      ultimoResetMs = agora;
      clearTimeout(timeoutId);
      timeoutId = setTimeout(fazerLogout, 30 * 60 * 1000);
    };

    if (garcomLogado) {
      resetarTimer();
      window.addEventListener('mousemove', resetarTimer, { passive: true });
      window.addEventListener('keydown', resetarTimer, { passive: true });
      window.addEventListener('touchstart', resetarTimer, { passive: true });
      window.addEventListener('click', resetarTimer, { passive: true });
      window.addEventListener('scroll', resetarTimer, { passive: true });
    }

    return () => {
      clearTimeout(timeoutId);
      window.removeEventListener('mousemove', resetarTimer);
      window.removeEventListener('keydown', resetarTimer);
      window.removeEventListener('touchstart', resetarTimer);
      window.removeEventListener('click', resetarTimer);
      window.removeEventListener('scroll', resetarTimer);
    };
  }, [garcomLogado, setGarcomLogado]);

  // Carregamento inicial da empresa + WebSocket Realtime seletivo + ressincronização ao voltar sinal
  useEffect(() => {
    const eid = obterEmpresaId();
    if (!eid) return;

    const emImpersonation = Boolean(sessionStorage.getItem(IMPERSONATION_STORAGE_KEY));
    const modoSilenciosoInicial = garcomLogado?.cargo === 'super_admin' && !emImpersonation;

    const timer = setTimeout(() => {
      void carregarDados(modoSilenciosoInicial);
    }, 0);

    const tabelasPendentes = new Set<TabelaSync>();

    const agendarAtualizacaoSeletiva = (tabela: TabelaSync) => {
      tabelasPendentes.add(tabela);
      if (realtimeDebounceRef.current) clearTimeout(realtimeDebounceRef.current);
      realtimeDebounceRef.current = setTimeout(() => {
        const lote = Array.from(tabelasPendentes);
        tabelasPendentes.clear();
        void Promise.all(lote.map((t) => recarregarTabela(t)));
      }, 300);
    };

    const aoVoltarOnline = () => {
      void carregarDados(true);
    };
    window.addEventListener('online', aoVoltarOnline);

    const channel = supabase
      .channel(`tenant-sync-${eid}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'mesas', filter: `empresa_id=eq.${eid}` }, () => agendarAtualizacaoSeletiva('mesas'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'produtos', filter: `empresa_id=eq.${eid}` }, () => agendarAtualizacaoSeletiva('produtos'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'vendas', filter: `empresa_id=eq.${eid}` }, () => agendarAtualizacaoSeletiva('vendas'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'categorias', filter: `empresa_id=eq.${eid}` }, () => agendarAtualizacaoSeletiva('categorias'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'historico_estoque', filter: `empresa_id=eq.${eid}` }, () => agendarAtualizacaoSeletiva('historico_estoque'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'contas_financeiras', filter: `empresa_id=eq.${eid}` }, () => agendarAtualizacaoSeletiva('contas_financeiras'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'movimentacoes_caixa', filter: `empresa_id=eq.${eid}` }, () => agendarAtualizacaoSeletiva('movimentacoes_caixa'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notas_compra_estoque', filter: `empresa_id=eq.${eid}` }, () => agendarAtualizacaoSeletiva('notas_compra_estoque'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'usuarios', filter: `empresa_id=eq.${eid}` }, () => agendarAtualizacaoSeletiva('usuarios'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'empresas', filter: `id=eq.${eid}` }, () => agendarAtualizacaoSeletiva('empresas'))
      .subscribe();

    return () => {
      clearTimeout(timer);
      window.removeEventListener('online', aoVoltarOnline);
      if (realtimeDebounceRef.current) clearTimeout(realtimeDebounceRef.current);
      void supabase.removeChannel(channel);
    };
  }, [carregarDados, recarregarTabela, obterEmpresaId, garcomLogado?.cargo]);

  const autenticarUsuario = async (email: string, senha: string): Promise<boolean> => {
    isFluxoConfirmacaoEmailRef.current = false;
    isFluxoRecuperacaoSenhaRef.current = false;
    sessionStorage.removeItem('tsystem_email_confirmado_aviso');
    sessionStorage.removeItem('tsystem_password_recovery_mode');
    sessionStorage.removeItem(IMPERSONATION_STORAGE_KEY);
    const emailLimpo = email.trim().toLowerCase();
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: emailLimpo,
      password: senha
    });

    if (authError) {
      if (authError.message.toLowerCase().includes('email not confirmed')) {
        throw new Error('Seu e-mail ainda não foi confirmado. Clique no link enviado para sua caixa de entrada.');
      }
      return false;
    }

    if (!authData.user) return false;

    const perfil = await obterOuProvisionarPerfil(
      authData.user.id,
      emailLimpo,
      authData.user.user_metadata
    );

    if (perfil) {
      if (perfil.status === 'bloqueado') {
        await supabase.auth.signOut();
        throw new Error('Conta bloqueada pelo Administrador.');
      }
      const usuarioMapeado = mapearUsuarioDB(perfil);
      if (usuarioMapeado.cargo === 'super_admin') {
        setCarregandoContexto(false);
        setGarcomLogadoState(usuarioMapeado);
        if (usuarioMapeado.empresaId) {
          void carregarENormalizarEmpresa(
            usuarioMapeado.empresaId,
            authData.user.user_metadata
          )
            .then((empresaValidada) => setDadosEmpresa(empresaValidada))
            .catch(() => null);
        }
        return true;
      }

      if (usuarioMapeado.empresaId) {
        setCarregandoContexto(true);
        const empresaValidada = await carregarENormalizarEmpresa(
          usuarioMapeado.empresaId,
          authData.user.user_metadata
        );
        setDadosEmpresa(empresaValidada);
      } else {
        setCarregandoContexto(false);
      }
      setGarcomLogadoState(usuarioMapeado);
      return true;
    }
    return false;
  };

  const uploadImagemProduto = async (file: File): Promise<string | null> => {
    try {
      const tiposPermitidos = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
      if (!tiposPermitidos.includes(file.type)) {
        throw new Error('Formato de imagem não suportado. Use PNG, JPG ou WEBP.');
      }
      if (file.size > 5 * 1024 * 1024) {
        throw new Error('A imagem excede o limite máximo de 5MB.');
      }

      const extLimpa = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
      const pastaTenant = obterEmpresaId() || 'geral';
      const uuid = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}_${Math.random().toString(36).substring(2, 12)}`;
      const filePath = `${pastaTenant}/${uuid}.${extLimpa}`;

      const { error: uploadError } = await supabase.storage.from('produtos').upload(filePath, file, {
        contentType: file.type,
        upsert: false
      });
      if (uploadError) throw uploadError;
      const { data } = supabase.storage.from('produtos').getPublicUrl(filePath);
      return data.publicUrl;
    } catch {
      return null;
    }
  };

  // ==========================================
  // MEU PERFIL (DADOS CADASTRAIS, FOTO, EMOJI E ACESSO)
  // ==========================================
  const comprimirERecortarFotoPerfil = async (file: File): Promise<{ blob: Blob; dataUrl: string; ext: string; mime: string }> => {
    const bitmap = await createImageBitmap(file);
    const lado = Math.min(bitmap.width, bitmap.height);
    const sx = (bitmap.width - lado) / 2;
    const sy = (bitmap.height - lado) / 2;
    const tamanhoFinal = Math.min(320, lado);

    const canvas = document.createElement('canvas');
    canvas.width = tamanhoFinal;
    canvas.height = tamanhoFinal;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      throw new Error('Não foi possível processar a imagem.');
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, sx, sy, lado, lado, 0, 0, tamanhoFinal, tamanhoFinal);
    bitmap.close();

    const dataUrlWebp = canvas.toDataURL('image/webp', 0.85);
    const usaWebp = dataUrlWebp.startsWith('data:image/webp');
    const dataUrl = usaWebp ? dataUrlWebp : canvas.toDataURL('image/jpeg', 0.88);
    const mime = usaWebp ? 'image/webp' : 'image/jpeg';
    const ext = usaWebp ? 'webp' : 'jpg';

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), mime, 0.86)
    );
    if (!blob) throw new Error('Falha ao comprimir a imagem de perfil.');
    return { blob, dataUrl, ext, mime };
  };

  const uploadFotoPerfil = async (file: File): Promise<string> => {
    const tiposPermitidos = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!tiposPermitidos.includes(file.type)) {
      throw new Error('Formato não suportado. Use PNG, JPG ou WEBP.');
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error('A imagem deve ter no máximo 5MB.');
    }

    const { blob, dataUrl, ext, mime } = await comprimirERecortarFotoPerfil(file);

    try {
      const pastaTenant = obterEmpresaId() || 'geral';
      const userId = garcomLogado?.id || 'user';
      const filePath = `${pastaTenant}/avatares/${userId}_${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage.from('produtos').upload(filePath, blob, {
        contentType: mime,
        upsert: true
      });
      if (!uploadError) {
        const { data } = supabase.storage.from('produtos').getPublicUrl(filePath);
        if (data?.publicUrl) return data.publicUrl;
      }
    } catch {
      // Fallback seguro para Data URL otimizada caso o bucket bloqueie escrita
    }

    return dataUrl;
  };

  const atualizarMeuPerfil = async (dados: { nome: string; avatar: string; emojiPreferido?: string; telefone?: string }) => {
    if (!garcomLogado) {
      throw new Error('Nenhum usuário autenticado.');
    }

    const nomeLimpo = dados.nome.trim();
    if (nomeLimpo.length < 2) {
      throw new Error('Informe um nome válido com pelo menos 2 caracteres.');
    }

    const avatarFinal = dados.avatar.trim() || '👤';

    // 1. Atualização atômica no banco (public.usuarios + auth.users metadata)
    const { error: rpcError } = await supabase.rpc('perfil_atualizar_dados_cadastrais', {
      p_usuario_id: garcomLogado.id,
      p_nome: nomeLimpo,
      p_avatar: avatarFinal,
      p_telefone: dados.telefone ? dados.telefone.trim() : null,
      p_emoji: dados.emojiPreferido ? dados.emojiPreferido.trim() : null
    });

    if (rpcError) {
      console.warn('Fallback para update direto de usuarios:', rpcError.message);
      const { error: dbError } = await supabase
        .from('usuarios')
        .update({
          nome: nomeLimpo,
          avatar: avatarFinal,
          telefone: dados.telefone ? dados.telefone.trim() : null
        })
        .eq('id', garcomLogado.id);

      if (dbError) {
        throw new Error('Não foi possível atualizar os dados do perfil.');
      }
    }

    if (dados.emojiPreferido) {
      try {
        localStorage.setItem(`tsystem_emoji_${garcomLogado.id}`, dados.emojiPreferido);
      } catch {
        // Ignora erro de storage local
      }
    }

    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user && session.user.id === garcomLogado.id) {
      await supabase.auth.updateUser({
        data: {
          nome_usuario: nomeLimpo,
          avatar_emoji: dados.emojiPreferido || undefined,
          telefone: dados.telefone !== undefined ? dados.telefone : undefined
        }
      }).catch(() => null);
    }

    setGarcomLogadoState(prev => prev ? { ...prev, nome: nomeLimpo, avatar: avatarFinal, telefone: dados.telefone } : prev);
    setUsuarios(prev => prev.map(u => u.id === garcomLogado.id ? { ...u, nome: nomeLimpo, avatar: avatarFinal, telefone: dados.telefone } : u));
    await registrarAuditoria('EDICAO', 'PERFIL', `Usuário '${nomeLimpo}' atualizou seu próprio perfil.`);
  };

  const alterarMeuEmail = async (novoEmail: string, senhaAtual: string) => {
    if (!garcomLogado) throw new Error('Nenhum usuário autenticado.');
    const emailLimpo = novoEmail.trim().toLowerCase();
    if (!emailLimpo || !emailLimpo.includes('@')) {
      throw new Error('Informe um endereço de e-mail válido.');
    }
    if (!senhaAtual) {
      throw new Error('Digite sua senha atual para confirmar a alteração.');
    }

    // Atualização atômica em auth.users, auth.identities e public.usuarios
    // Funciona tanto para o próprio usuário logado quanto para Super Admin em 'Assumir Identidade'
    const { error: rpcError } = await supabase.rpc('perfil_atualizar_email', {
      p_usuario_id: garcomLogado.id,
      p_novo_email: emailLimpo,
      p_senha_atual: senhaAtual
    });

    if (rpcError) {
      console.error('Erro na RPC perfil_atualizar_email:', rpcError);
      throw new Error(rpcError.message || 'Não foi possível atualizar o e-mail de acesso.');
    }

    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user && session.user.id === garcomLogado.id) {
      localStorage.setItem('tsystem_saved_email', emailLimpo);
    }

    setGarcomLogadoState(prev => prev ? { ...prev, email: emailLimpo } : prev);
    setUsuarios(prev => prev.map(u => u.id === garcomLogado.id ? { ...u, email: emailLimpo } : u));
    await registrarAuditoria('EDICAO', 'PERFIL', `E-mail de acesso de '${garcomLogado.nome}' atualizado para '${emailLimpo}'.`);
  };

  const alterarMinhaSenha = async (senhaAtual: string, novaSenha: string) => {
    if (!garcomLogado) throw new Error('Nenhum usuário autenticado.');
    if (!senhaAtual) {
      throw new Error('Digite sua senha atual.');
    }
    if (novaSenha.length < 6) {
      throw new Error('A nova senha deve ter no mínimo 6 caracteres.');
    }

    // Atualização atômica em auth.users com bcrypt seguro e validação de credencial
    const { error: rpcError } = await supabase.rpc('perfil_atualizar_senha', {
      p_usuario_id: garcomLogado.id,
      p_senha_atual: senhaAtual,
      p_nova_senha: novaSenha
    });

    if (rpcError) {
      console.error('Erro na RPC perfil_atualizar_senha:', rpcError);
      throw new Error(rpcError.message || 'Não foi possível atualizar a senha.');
    }

    const { data: { session } } = await supabase.auth.getSession();
    if (session?.user && session.user.id === garcomLogado.id) {
      await supabase.auth.updateUser({ password: novaSenha }).catch(() => null);
    }

    await registrarAuditoria('SEGURANCA', 'SENHA', `Senha de acesso do usuário '${garcomLogado.nome}' atualizada com sucesso.`);
  };

  const adicionarCategoria = async (nome: string, icone: string) => {
    const eid = obterEmpresaId();
    const nomeNormalizado = nome.trim().toUpperCase();
    const novaOrdem = categorias.length;
    const { error } = await supabase.from('categorias').insert([{ nome: nomeNormalizado, icone, ativo: true, ordem: novaOrdem, empresa_id: eid }]);
    garantirSucesso(error, 'Erro ao criar categoria. Verifique sua conexão.');
    await registrarAuditoria('CRIACAO', 'CATEGORIA', `Categoria '${nomeNormalizado}' criada.`);
    await recarregarTabela('categorias');
  };

  const editarCategoria = async (id: number, nome: string, icone: string) => {
    const eid = obterEmpresaId();
    const nomeNormalizado = nome.trim().toUpperCase();
    const catAntiga = categorias.find(c => c.id === id);
    const { error } = await supabase.from('categorias').update({ nome: nomeNormalizado, icone }).eq('id', id).eq('empresa_id', eid);
    garantirSucesso(error, 'Erro ao atualizar categoria. Verifique sua conexão.');
    if (catAntiga && catAntiga.nome !== nomeNormalizado) {
      const { error: errProd } = await supabase
        .from('produtos')
        .update({ categoria: nomeNormalizado })
        .eq('categoria', catAntiga.nome)
        .eq('empresa_id', eid);
      garantirSucesso(errProd, 'Erro ao atualizar categoria nos produtos.');
      await Promise.all([recarregarTabela('categorias'), recarregarTabela('produtos')]);
      return;
    }
    await recarregarTabela('categorias');
  };

  const excluirCategoria = async (id: number) => {
    const eid = obterEmpresaId();
    const cat = categorias.find(c => c.id === id);
    const { error } = await supabase.from('categorias').update({ deletado_em: new Date().toISOString(), ativo: false }).eq('id', id).eq('empresa_id', eid);
    garantirSucesso(error, 'Erro ao excluir categoria. Verifique sua conexão.');
    await registrarAuditoria('EXCLUSAO', 'CATEGORIA', `Categoria '${cat?.nome}' movida para lixeira oculta.`);
    await recarregarTabela('categorias');
  };

  const reordenarCategorias = async (categoriasReordenadas: Categoria[]) => {
    const eid = obterEmpresaId();
    setCategorias(categoriasReordenadas);
    for (const cat of categoriasReordenadas) {
      const { error } = await supabase.from('categorias').update({ ordem: cat.ordem }).eq('id', cat.id).eq('empresa_id', eid);
      garantirSucesso(error, 'Erro ao reordenar categorias.');
    }
  };

  const adicionarProduto = async (novo: Omit<Produto, 'id'>) => {
    const eid = obterEmpresaId();
    const nomeNormalizado = novo.nome.trim().toUpperCase();
    const categoriaNormalizada = novo.categoria.trim().toUpperCase();
    const subcategoriaNormalizada = novo.subcategoria ? novo.subcategoria.trim().toUpperCase() : novo.subcategoria;
    const setorNormalizado: SetorProducao = novo.setor === 'cozinha' ? 'cozinha' : 'bar';
    const descricaoLimpa = novo.descricao !== undefined ? novo.descricao.trim() : '';
    const imagensExtrasLimpas = Array.isArray(novo.imagens_extras)
      ? novo.imagens_extras
          .map((u) => u.trim())
          .filter(Boolean)
          .slice(0, 2)
      : [];
    const precoOriginalLimpo =
      typeof novo.preco_original === 'number' &&
      Number.isFinite(novo.preco_original) &&
      novo.preco_original > novo.preco
        ? novo.preco_original
        : null;
    const servePessoasLimpo =
      typeof novo.serve_pessoas === 'number' &&
      Number.isFinite(novo.serve_pessoas) &&
      novo.serve_pessoas >= 1 &&
      novo.serve_pessoas <= 20
        ? Math.round(novo.serve_pessoas)
        : null;
    const destaqueTagLimpo = novo.destaque_tag ? novo.destaque_tag.trim() : null;

    const payloadBase = {
      nome: nomeNormalizado,
      categoria: categoriaNormalizada,
      subcategoria: subcategoriaNormalizada,
      imagem_url: novo.imagem_url,
      preco: novo.preco,
      preco_custo: novo.precoCusto,
      estoque: novo.estoque,
      ativo: novo.ativo !== false,
      empresa_id: eid
    };

    const payloadComSetor = {
      ...payloadBase,
      setor: setorNormalizado
    };

    const payloadRico = {
      ...payloadComSetor,
      descricao: descricaoLimpa || null,
      imagens_extras: imagensExtrasLimpas,
      preco_original: precoOriginalLimpo,
      serve_pessoas: servePessoasLimpo,
      destaque_tag: destaqueTagLimpo
    };

    let resInsert = await supabase
      .from('produtos')
      .insert([payloadRico])
      .select('id')
      .single();

    if (
      resInsert.error &&
      (erroColunaOuFuncaoAusente(resInsert.error, 'descricao') ||
        erroColunaOuFuncaoAusente(resInsert.error, 'preco_original') ||
        erroColunaOuFuncaoAusente(resInsert.error, 'imagens_extras'))
    ) {
      resInsert = await supabase
        .from('produtos')
        .insert([payloadComSetor])
        .select('id')
        .single();
    }

    if (resInsert.error && erroColunaOuFuncaoAusente(resInsert.error, 'setor')) {
      resInsert = await supabase
        .from('produtos')
        .insert([payloadBase])
        .select('id')
        .single();
    }

    garantirSucesso(resInsert.error, 'Erro ao cadastrar produto. Verifique sua conexão.');
    if (resInsert.data?.id) {
      salvarSetorProdutoLocal(eid, resInsert.data.id, setorNormalizado);
      salvarMetaProdutoLocal(eid, resInsert.data.id, {
        descricao: descricaoLimpa || undefined,
        imagens_extras: imagensExtrasLimpas,
        preco_original: precoOriginalLimpo,
        serve_pessoas: servePessoasLimpo,
        destaque_tag: destaqueTagLimpo
      });
    }
    await registrarAuditoria('CRIACAO', 'PRODUTO', `Produto '${nomeNormalizado}' adicionado ao catálogo.`);
    await recarregarTabela('produtos');
  };

  const editarProduto = async (id: number, atualizacao: Partial<Produto>) => {
    const eid = obterEmpresaId();
    const produtoAtual = produtos.find((x) => x.id === id);
    const precoReferencia = atualizacao.preco ?? produtoAtual?.preco ?? 0;

    const payloadBase = {
      nome: atualizacao.nome !== undefined ? atualizacao.nome.trim().toUpperCase() : undefined,
      categoria: atualizacao.categoria !== undefined ? atualizacao.categoria.trim().toUpperCase() : undefined,
      subcategoria: atualizacao.subcategoria !== undefined
        ? (atualizacao.subcategoria ? atualizacao.subcategoria.trim().toUpperCase() : atualizacao.subcategoria)
        : undefined,
      imagem_url: atualizacao.imagem_url,
      preco: atualizacao.preco,
      preco_custo: atualizacao.precoCusto,
      ativo: atualizacao.ativo
    };

    const payloadComSetor = atualizacao.setor !== undefined
      ? { ...payloadBase, setor: atualizacao.setor }
      : payloadBase;

    const camposRicos: Record<string, unknown> = {};
    const metaLocalAtualizar: MetaProdutoLocal = {};

    if (atualizacao.descricao !== undefined) {
      const desc = atualizacao.descricao.trim();
      camposRicos.descricao = desc || null;
      metaLocalAtualizar.descricao = desc || undefined;
    }
    if (atualizacao.imagens_extras !== undefined) {
      const imgs = atualizacao.imagens_extras
        .map((u) => u.trim())
        .filter(Boolean)
        .slice(0, 2);
      camposRicos.imagens_extras = imgs;
      metaLocalAtualizar.imagens_extras = imgs;
    }
    if (atualizacao.preco_original !== undefined) {
      const precoOrig =
        typeof atualizacao.preco_original === 'number' &&
        Number.isFinite(atualizacao.preco_original) &&
        atualizacao.preco_original > precoReferencia
          ? atualizacao.preco_original
          : null;
      camposRicos.preco_original = precoOrig;
      metaLocalAtualizar.preco_original = precoOrig;
    }
    if (atualizacao.serve_pessoas !== undefined) {
      const serve =
        typeof atualizacao.serve_pessoas === 'number' &&
        Number.isFinite(atualizacao.serve_pessoas) &&
        atualizacao.serve_pessoas >= 1 &&
        atualizacao.serve_pessoas <= 20
          ? Math.round(atualizacao.serve_pessoas)
          : null;
      camposRicos.serve_pessoas = serve;
      metaLocalAtualizar.serve_pessoas = serve;
    }
    if (atualizacao.destaque_tag !== undefined) {
      const tag = atualizacao.destaque_tag ? atualizacao.destaque_tag.trim() : null;
      camposRicos.destaque_tag = tag;
      metaLocalAtualizar.destaque_tag = tag;
    }

    const temCamposRicos = Object.keys(camposRicos).length > 0;
    const payloadRico = temCamposRicos ? { ...payloadComSetor, ...camposRicos } : payloadComSetor;

    let { error } = await supabase
      .from('produtos')
      .update(payloadRico)
      .eq('id', id)
      .eq('empresa_id', eid);

    if (
      error &&
      temCamposRicos &&
      (erroColunaOuFuncaoAusente(error, 'descricao') ||
        erroColunaOuFuncaoAusente(error, 'preco_original') ||
        erroColunaOuFuncaoAusente(error, 'imagens_extras'))
    ) {
      const retryRico = await supabase
        .from('produtos')
        .update(payloadComSetor)
        .eq('id', id)
        .eq('empresa_id', eid);
      error = retryRico.error;
    }

    if (error && atualizacao.setor !== undefined && erroColunaOuFuncaoAusente(error, 'setor')) {
      const retry = await supabase
        .from('produtos')
        .update(payloadBase)
        .eq('id', id)
        .eq('empresa_id', eid);
      error = retry.error;
    }

    garantirSucesso(error, 'Erro ao atualizar produto. Verifique sua conexão.');

    if (temCamposRicos) {
      salvarMetaProdutoLocal(eid, id, metaLocalAtualizar);
    }

    if (atualizacao.setor !== undefined) {
      salvarSetorProdutoLocal(eid, id, atualizacao.setor);

      // Atualiza também os pedidos abertos nas mesas que contenham este produto
      if (eid) {
        const mesasComItem = mesas.filter(
          (m) => m.status === 'ocupada' && m.itens.some((i) => i.produto.id === id)
        );
        if (mesasComItem.length > 0) {
          await Promise.all(
            mesasComItem.map((m) => {
              const itensAtualizados = m.itens.map((i) =>
                i.produto.id === id
                  ? { ...i, produto: { ...i.produto, setor: atualizacao.setor } }
                  : i
              );
              return supabase
                .from('mesas')
                .update({ itens: itensAtualizados })
                .eq('numero', m.numero)
                .eq('empresa_id', eid);
            })
          );
          await recarregarTabela('mesas');
        }
      }
    }

    await recarregarTabela('produtos');
  };

  const excluirProduto = async (id: number) => {
    const eid = obterEmpresaId();
    const p = produtos.find(x => x.id === id);
    const { error } = await supabase.from('produtos').update({ deletado_em: new Date().toISOString(), ativo: false }).eq('id', id).eq('empresa_id', eid);
    garantirSucesso(error, 'Erro ao excluir produto. Verifique sua conexão.');
    await registrarAuditoria('EXCLUSAO', 'PRODUTO', `Produto '${p?.nome}' movido para lixeira oculta.`);
    await recarregarTabela('produtos');
  };

  const alternarStatusProduto = async (id: number) => {
    const eid = obterEmpresaId();
    const p = produtos.find(x => x.id === id);
    if (p) {
      const { error } = await supabase.from('produtos').update({ ativo: !p.ativo }).eq('id', id).eq('empresa_id', eid);
      garantirSucesso(error, 'Erro ao alterar status do produto. Verifique sua conexão.');
      await recarregarTabela('produtos');
    }
  };

  const registrarLogEstoque = async (produtoId: number, nome: string, qtd: number, custo: number, usuario: string, tipo: string) => {
    const eid = obterEmpresaId();
    const { error } = await supabase.from('historico_estoque').insert([{
      produto_id: produtoId,
      produto_nome: nome,
      tipo,
      quantidade: qtd,
      preco_custo: custo,
      usuario_nome: usuario,
      empresa_id: eid
    }]);
    garantirSucesso(error, 'Erro ao registrar histórico de estoque.');
  };

  const darEntradaEstoque = async (idProduto: number, qtdAdicionada: number, precoCusto: number, usuario: string) => {
    const eid = obterEmpresaId();
    const p = produtos.find(x => x.id === idProduto);
    if (p) {
      const { error } = await supabase.from('produtos').update({ estoque: (p.estoque || 0) + qtdAdicionada, preco_custo: precoCusto }).eq('id', idProduto).eq('empresa_id', eid);
      garantirSucesso(error, 'Erro ao dar entrada no estoque. Verifique sua conexão.');
      await registrarLogEstoque(idProduto, p.nome, qtdAdicionada, precoCusto, usuario, 'entrada');
      await registrarAuditoria('EDICAO', 'ESTOQUE', `Entrada de ${qtdAdicionada}x no produto '${p.nome}'.`);
      await Promise.all([recarregarTabela('produtos'), recarregarTabela('historico_estoque')]);
    }
  };

  const registrarInventario = async (idProduto: number, qtdFisicaReal: number, usuario: string) => {
    const eid = obterEmpresaId();
    const p = produtos.find(x => x.id === idProduto);
    if (p) {
      const diff = qtdFisicaReal - (p.estoque || 0);
      const { error } = await supabase.from('produtos').update({ estoque: qtdFisicaReal }).eq('id', idProduto).eq('empresa_id', eid);
      garantirSucesso(error, 'Erro ao ajustar inventário. Verifique sua conexão.');
      if (diff !== 0) {
        await registrarLogEstoque(idProduto, p.nome, diff, p.precoCusto || 0, usuario, 'inventario');
        await registrarAuditoria('EDICAO', 'ESTOQUE', `Inventário ajustado para ${qtdFisicaReal} no produto '${p.nome}'.`);
      }
      await Promise.all([recarregarTabela('produtos'), recarregarTabela('historico_estoque')]);
    }
  };

  const excluirMovimentacaoEstoque = async (idMovimentacao: string) => {
    const eid = obterEmpresaId();
    const podeGerirEstoque =
      garcomLogado?.cargo === 'admin' ||
      garcomLogado?.cargo === 'super_admin' ||
      temPermissaoModulo(garcomLogado, 'estoque');
    if (!eid || !podeGerirEstoque) {
      throw new Error('Apenas usuários autorizados podem desfazer lançamentos de estoque.');
    }

    const log = historicoEstoque.find(h => h.id === idMovimentacao);
    if (!log) {
      throw new Error('Movimentação não encontrada.');
    }
    if (log.notaCompraId) {
      throw new Error('Esta entrada pertence a uma Nota de Compra do Estoque. Estorne a Nota para manter estoque e financeiro sincronizados.');
    }

    const { error: rpcErr } = await supabase.rpc('desfazer_movimentacao_estoque', {
      p_historico_id: idMovimentacao
    });

    if (rpcErr) {
      const p = produtos.find(x => x.id === log.produtoId);
      if (p && p.estoque !== undefined) {
        const novoEstoque = Math.max(0, (p.estoque || 0) - log.quantidade);
        const { error: prodErr } = await supabase
          .from('produtos')
          .update({ estoque: novoEstoque })
          .eq('id', p.id)
          .eq('empresa_id', eid);
        if (prodErr) throw prodErr;
      }

      const { error: delErr } = await supabase
        .from('historico_estoque')
        .delete()
        .eq('id', idMovimentacao)
        .eq('empresa_id', eid);
      if (delErr) throw delErr;
    }

    setHistoricoEstoque(prev => prev.filter(h => h.id !== idMovimentacao));
    await registrarAuditoria(
      'EXCLUSAO',
      'ESTOQUE',
      `Movimentação (${log.tipo}) de ${log.quantidade > 0 ? `+${log.quantidade}` : log.quantidade}x em '${log.produtoNome}' desfeita/excluída.`
    );
    await Promise.all([recarregarTabela('produtos'), recarregarTabela('historico_estoque')]);
  };

  const adicionarUsuario = async (novoUsuario: Garcom) => {
    const eid = obterEmpresaId();
    const payloadBase = {
      id: novoUsuario.id,
      nome: novoUsuario.nome,
      avatar: novoUsuario.avatar,
      email: novoUsuario.email?.toLowerCase(),
      cargo: novoUsuario.cargo,
      status: 'ativo',
      empresa_id: eid
    };

    const { error } = await supabase.from('usuarios').upsert([{
      ...payloadBase,
      ...(novoUsuario.permissoes !== undefined ? { permissoes: novoUsuario.permissoes } : {})
    }]);

    if (error && novoUsuario.permissoes !== undefined && erroColunaOuFuncaoAusente(error, 'permissoes')) {
      await supabase.from('usuarios').upsert([payloadBase]);
    }

    if (novoUsuario.permissoes !== undefined) {
      salvarPermissoesUsuarioLocal(eid, novoUsuario.id, novoUsuario.permissoes);
    }

    await registrarAuditoria('CRIACAO', 'USUARIO', `Colaborador '${novoUsuario.nome}' adicionado à equipe.`);
    await carregarDados(true);
  };

  const editarUsuario = async (id: string, dadosAtualizados: Partial<Garcom>) => {
    const eid = obterEmpresaId();
    if (!eid) throw new Error('Estabelecimento não identificado na sessão.');

    const payloadRpcBase = {
      p_usuario_id: id,
      p_nome: dadosAtualizados.nome ? dadosAtualizados.nome.trim() : null,
      p_email: dadosAtualizados.email ? dadosAtualizados.email.trim().toLowerCase() : null,
      p_cargo: dadosAtualizados.cargo ?? null,
      p_avatar: dadosAtualizados.avatar ?? null,
      p_status: dadosAtualizados.status ?? null
    };

    let { error: rpcError } = await supabase.rpc('admin_atualizar_usuario_estabelecimento', {
      ...payloadRpcBase,
      ...(dadosAtualizados.permissoes !== undefined ? { p_permissoes: dadosAtualizados.permissoes } : {})
    });

    if (
      rpcError &&
      dadosAtualizados.permissoes !== undefined &&
      erroColunaOuFuncaoAusente(rpcError, 'p_permissoes')
    ) {
      const retry = await supabase.rpc('admin_atualizar_usuario_estabelecimento', payloadRpcBase);
      rpcError = retry.error;
    }

    if (rpcError) {
      console.error('Erro na RPC admin_atualizar_usuario_estabelecimento:', rpcError);
      throw new Error(rpcError.message || 'Falha ao sincronizar dados e credenciais do usuário.');
    }

    if (dadosAtualizados.permissoes !== undefined) {
      salvarPermissoesUsuarioLocal(eid, id, dadosAtualizados.permissoes);
      await supabase
        .from('usuarios')
        .update({ permissoes: dadosAtualizados.permissoes })
        .eq('id', id)
        .eq('empresa_id', eid)
        .then(() => null, () => null);
    }

    setUsuarios(prev => prev.map(u => u.id === id ? { ...u, ...dadosAtualizados } : u));
    setGarcomLogadoState(prev => (prev && prev.id === id ? { ...prev, ...dadosAtualizados } : prev));
    await carregarDados(true);
  };

  const removerUsuario = async (id: string) => {
    const eid = obterEmpresaId();
    if (!eid) throw new Error('Estabelecimento não identificado na sessão.');
    const u = usuarios.find(x => x.id === id);

    // 1. Tenta a RPC atômica que bane do auth.users e aplica soft-delete no banco
    const { error: rpcError } = await supabase.rpc('admin_excluir_usuario_estabelecimento', {
      p_usuario_id: id
    });

    if (rpcError) {
      await supabase
        .from('usuarios')
        .update({ deletado_em: new Date().toISOString(), status: 'bloqueado' })
        .eq('id', id)
        .eq('empresa_id', eid);

      await supabase.functions.invoke('admin-auth', {
        body: { action: 'deleteUser', userId: id }
      }).catch(() => null);
    }

    setUsuarios(prev => prev.filter(item => item.id !== id));
    await registrarAuditoria('EXCLUSAO', 'USUARIO', `Colaborador '${u?.nome}' bloqueado e removido.`);
    await carregarDados(true);
  };

  const adicionarMesa = async (numero: number) => {
    const eid = obterEmpresaId();
    if (!mesas.some(m => m.numero === numero)) {
      await supabase.from('mesas').insert([{ numero, status: 'livre', itens: [], empresa_id: eid }]);
      await registrarAuditoria('CRIACAO', 'MESA', `Mesa/Guarda-sol ${numero} criada.`);
      await carregarDados(true);
    }
  };

  const editarMesa = async (id: number | string, atualizacao: { numero: number }) => {
    const eid = obterEmpresaId();
    await supabase.from('mesas').update({ numero: atualizacao.numero }).eq('id', id).eq('empresa_id', eid);
    await carregarDados(true);
  };

  const removerMesa = async (numero: number) => {
    const eid = obterEmpresaId();
    await supabase.from('mesas').update({ deletado_em: new Date().toISOString(), status: 'desativada' }).eq('numero', numero).eq('empresa_id', eid);
    await registrarAuditoria('EXCLUSAO', 'MESA', `Mesa/Guarda-sol ${numero} movida para lixeira oculta.`);
    await carregarDados(true);
  };

  const transferirMesa = async (numeroOrigem: number, numeroDestino: number) => {
    const eid = obterEmpresaId();
    if (!eid) throw new Error('Estabelecimento não identificado.');
    if (numeroOrigem === numeroDestino) return;

    const mesaOrigem = mesas.find((m) => m.numero === numeroOrigem);
    const mesaDestino = mesas.find((m) => m.numero === numeroDestino);

    if (!mesaOrigem || mesaOrigem.status !== 'ocupada') {
      throw new Error('A mesa de origem não está ocupada.');
    }
    if (!podeAcessarMesa(garcomLogado, mesaOrigem)) {
      throw new Error('Este guarda-sol está sendo atendido por outro garçom.');
    }
    if (!mesaDestino || mesaDestino.status !== 'livre') {
      throw new Error('O guarda-sol de destino não está livre.');
    }

    const { error: errDestino } = await supabase
      .from('mesas')
      .update({
        status: 'ocupada',
        itens: mesaOrigem.itens,
        nome_cliente: mesaOrigem.nomeCliente || '',
        garcom_id: mesaOrigem.garcomId || garcomLogado?.id || null,
        garcom_nome: mesaOrigem.garcomNome || garcomLogado?.nome || null,
      })
      .eq('numero', numeroDestino)
      .eq('empresa_id', eid);

    garantirSucesso(errDestino, 'Não foi possível transferir os itens para o guarda-sol de destino.');

    const { error: errOrigem } = await supabase
      .from('mesas')
      .update({
        status: 'livre',
        itens: [],
        nome_cliente: '',
        garcom_id: null,
        garcom_nome: null,
      })
      .eq('numero', numeroOrigem)
      .eq('empresa_id', eid);

    garantirSucesso(errOrigem, 'Não foi possível liberar o guarda-sol de origem.');

    setMesas((prev) =>
      prev.map((m) => {
        if (m.numero === numeroDestino) {
          return {
            ...m,
            status: 'ocupada',
            itens: mesaOrigem.itens,
            nomeCliente: mesaOrigem.nomeCliente || '',
            garcomId: mesaOrigem.garcomId || garcomLogado?.id,
            garcomNome: mesaOrigem.garcomNome || garcomLogado?.nome,
          };
        }
        if (m.numero === numeroOrigem) {
          return {
            ...m,
            status: 'livre',
            itens: [],
            nomeCliente: '',
            garcomId: undefined,
            garcomNome: undefined,
          };
        }
        return m;
      })
    );

    await registrarAuditoria(
      'TRANSFERENCIA',
      'MESA',
      `Comanda da Mesa ${numeroOrigem} (${mesaOrigem.nomeCliente || 'Sem Nome'}) transferida para Mesa ${numeroDestino}.`
    );
    await carregarDados(true);
  };

  const verificarCartaoComandaDisponivelRealtime = useCallback(
    async (
      numeroCartao: string,
      ignorarComandaId?: string
    ): Promise<{ disponivel: boolean; localConflito?: string }> => {
      const cartaoLimpo = limparNumeroCartao(numeroCartao);
      if (!cartaoLimpo) {
        return { disponivel: false, localConflito: 'Número de comanda inválido' };
      }

      const validacaoLocal = validarCartaoComandaDisponivel(mesas, cartaoLimpo, ignorarComandaId);
      if (!validacaoLocal.disponivel) {
        return validacaoLocal;
      }

      const eid = obterEmpresaId();
      if (!eid) return validacaoLocal;

      const { data, error } = await supabase
        .from('mesas')
        .select('id, numero, status, garcom_id, garcom_nome, nome_cliente, itens')
        .eq('empresa_id', eid)
        .eq('status', 'ocupada')
        .is('deletado_em', null);

      if (error || !data) {
        throw new Error(
          'Não foi possível validar a disponibilidade da comanda com o servidor. Tente novamente.'
        );
      }

      const mesasAtivasServidor = (data as DBMesa[]).map(mapearMesaDB);
      return validarCartaoComandaDisponivel(mesasAtivasServidor, cartaoLimpo, ignorarComandaId);
    },
    [mesas, obterEmpresaId]
  );

  const abrirComandaAvulsa = async (numeroCartao: string, nomeCliente: string): Promise<number> => {
    const eid = obterEmpresaId();
    if (!eid) throw new Error('Estabelecimento não identificado.');

    const cartaoLimpo = limparNumeroCartao(numeroCartao);
    if (!cartaoLimpo) {
      throw new Error('Informe um número de cartão/comanda válido (1 a 99999).');
    }

    const nomeLimpo = nomeCliente.replace(/\|/g, ' ').trim().toUpperCase();
    if (!nomeLimpo) {
      throw new Error('Informe o nome do cliente para abrir a comanda.');
    }

    const validacao = validarCartaoComandaDisponivel(mesas, cartaoLimpo);
    if (!validacao.disponivel) {
      throw new Error(`O cartão #${cartaoLimpo} já está em uso em ${validacao.localConflito}.`);
    }

    const numeroVirtual = OFFSET_COMANDA_AVULSA + parseInt(cartaoLimpo, 10);
    const nomeFormatado = `#${cartaoLimpo} ${nomeLimpo}`;

    const { data: linhaExistente } = await supabase
      .from('mesas')
      .select('id, status')
      .eq('empresa_id', eid)
      .eq('numero', numeroVirtual)
      .is('deletado_em', null)
      .maybeSingle();

    if (linhaExistente) {
      if (linhaExistente.status === 'ocupada') {
        throw new Error(`O cartão #${cartaoLimpo} já está com uma comanda avulsa em aberto.`);
      }
      const { error: errUpd } = await supabase
        .from('mesas')
        .update({
          status: 'ocupada',
          itens: [],
          nome_cliente: nomeFormatado,
          garcom_id: garcomLogado?.id || null,
          garcom_nome: garcomLogado?.nome || null
        })
        .eq('id', linhaExistente.id)
        .eq('empresa_id', eid);
      garantirSucesso(errUpd, 'Não foi possível abrir a comanda avulsa.');
    } else {
      const { error: errIns } = await supabase.from('mesas').insert([
        {
          numero: numeroVirtual,
          status: 'ocupada',
          itens: [],
          nome_cliente: nomeFormatado,
          garcom_id: garcomLogado?.id || null,
          garcom_nome: garcomLogado?.nome || null,
          empresa_id: eid
        }
      ]);
      garantirSucesso(errIns, 'Não foi possível criar a comanda avulsa.');
    }

    await recarregarTabela('mesas');
    return numeroVirtual;
  };

  const finalizarSubcomandaMesa = async (params: {
    numeroMesa: number;
    comandaId: string;
    numeroComanda: string;
    nomeCliente: string;
    itensSubcomanda: ItemComanda[];
    valorTaxa?: number;
    pagamentosRealizados: Pagamento[];
    valorDesconto?: number;
  }): Promise<{ mesaContinuaOcupada: boolean }> => {
    const eid = obterEmpresaId();
    const mesa = mesas.find((m) => m.numero === params.numeroMesa);
    if (!mesa || !eid) {
      throw new Error('Mesa ou comanda não encontrada.');
    }
    if (mesa.status === 'ocupada' && !podeAcessarMesa(garcomLogado, mesa)) {
      throw new Error('Este guarda-sol está sendo atendido por outro garçom.');
    }

    const valorTaxa = params.valorTaxa || 0;
    const valorDesconto = params.valorDesconto || 0;

    let totalSubcomanda = params.itensSubcomanda.reduce(
      (total, item) => total + item.produto.preco * item.quantidade,
      0
    );
    const itensFinais = [...params.itensSubcomanda];

    if (valorTaxa > 0) {
      totalSubcomanda += valorTaxa;
      itensFinais.push({
        id: `taxa-${Date.now()}`,
        produto: {
          id: 999,
          nome: 'Valor Guarda-Sol',
          preco: valorTaxa,
          categoria: 'Outros',
          ativo: true,
          precoCusto: 0
        },
        quantidade: 1,
        statusCozinha: 'entregue'
      });
    }

    if (valorDesconto > 0) {
      const descontoEfetivo = Math.min(totalSubcomanda, valorDesconto);
      totalSubcomanda = Math.max(0, Number((totalSubcomanda - descontoEfetivo).toFixed(2)));
      itensFinais.push({
        id: `desconto-${Date.now()}`,
        produto: {
          id: 998,
          nome: 'Desconto Aplicado',
          preco: -descontoEfetivo,
          categoria: 'Outros',
          ativo: true,
          precoCusto: 0
        },
        quantidade: 1,
        statusCozinha: 'entregue'
      });
    }

    const cartaoLimpo = limparNumeroCartao(params.numeroComanda);
    const nomeLimpo = params.nomeCliente.replace(/\|/g, ' ').trim().toUpperCase();
    const fallbackNomeMesa =
      mesa.nomeCliente && !mesa.nomeCliente.includes('|') && !mesa.nomeCliente.startsWith('#')
        ? mesa.nomeCliente
        : '';
    const nomeClienteVenda = cartaoLimpo
      ? `#${cartaoLimpo}${nomeLimpo ? ` ${nomeLimpo}` : ''}`
      : nomeLimpo || fallbackNomeMesa;

    const { error: errVenda } = await supabase.from('vendas').insert([
      {
        numero_mesa: mesa.numero,
        nome_cliente: nomeClienteVenda,
        garcom_nome: garcomLogado?.nome || 'Sistema',
        itens: itensFinais,
        total: totalSubcomanda,
        pagamentos: params.pagamentosRealizados,
        status: 'fechada',
        empresa_id: eid
      }
    ]);
    garantirSucesso(errVenda, 'Não foi possível registrar o fechamento da comanda.');

    const itensRestantes = (mesa.itens || []).filter(
      (i) => (i.comandaId || COMANDA_ID_PADRAO) !== params.comandaId
    );
    const subsRestantes = extrairSubcomandasDaMesa(mesa).filter(
      (s) => s.id !== params.comandaId
    );
    const mesaContinuaOcupada = itensRestantes.length > 0 || subsRestantes.length > 0;

    if (mesaContinuaOcupada) {
      const novoNomeCliente = serializarSubcomandasParaNomeCliente(subsRestantes);
      const { error: errMesa } = await supabase
        .from('mesas')
        .update({
          status: 'ocupada',
          itens: itensRestantes,
          nome_cliente: novoNomeCliente
        })
        .eq('numero', params.numeroMesa)
        .eq('empresa_id', eid);
      garantirSucesso(errMesa, 'Venda gravada, mas houve falha ao atualizar as demais comandas.');
    } else {
      const { error: errMesa } = await supabase
        .from('mesas')
        .update({
          status: 'livre',
          itens: [],
          garcom_id: null,
          garcom_nome: null,
          nome_cliente: null
        })
        .eq('numero', params.numeroMesa)
        .eq('empresa_id', eid);
      garantirSucesso(errMesa, 'Venda gravada, mas houve falha ao liberar a mesa.');
    }

    await Promise.all([recarregarTabela('mesas'), recarregarTabela('vendas')]);
    return { mesaContinuaOcupada };
  };

  const atualizarStatusCozinha = async (numeroMesa: number, idItem: string, status: 'pendente' | 'preparo' | 'pronto' | 'entregue') => {
    const eid = obterEmpresaId();
    const mesa = mesas.find(m => m.numero === numeroMesa);
    if (!mesa || !eid) return;

    const novosItens = mesa.itens.map(i => i.id === idItem ? { ...i, statusCozinha: status } : i);
    setMesas(prev => prev.map(m => m.numero === numeroMesa ? { ...m, itens: novosItens } : m));

    if (status === 'preparo') {
      await supabase.from('mesas').update({ itens: novosItens }).eq('numero', numeroMesa).eq('empresa_id', eid);
    } else {
      const { error: rpcErr } = await supabase.rpc('atualizar_status_item_cozinha', {
        p_numero_mesa: numeroMesa,
        p_item_id: idItem,
        p_novo_status: status
      });

      if (rpcErr) {
        await supabase.from('mesas').update({ itens: novosItens }).eq('numero', numeroMesa).eq('empresa_id', eid);
      }
    }
    await carregarDados(true);
  };

  const atualizarStatusLoteCozinha = async (
    numeroMesa: number,
    idsItens: string[],
    status: 'pendente' | 'preparo' | 'pronto' | 'entregue'
  ) => {
    const eid = obterEmpresaId();
    const mesa = mesas.find(m => m.numero === numeroMesa);
    if (!mesa || !eid || idsItens.length === 0) return;

    const idsSet = new Set(idsItens);
    const novosItens = mesa.itens.map(i => (idsSet.has(i.id) ? { ...i, statusCozinha: status } : i));
    setMesas(prev => prev.map(m => (m.numero === numeroMesa ? { ...m, itens: novosItens } : m)));

    if (status === 'preparo') {
      await supabase.from('mesas').update({ itens: novosItens }).eq('numero', numeroMesa).eq('empresa_id', eid);
    } else {
      let fallbackDireto = false;
      for (const idItem of idsItens) {
        const { error: rpcErr } = await supabase.rpc('atualizar_status_item_cozinha', {
          p_numero_mesa: numeroMesa,
          p_item_id: idItem,
          p_novo_status: status
        });
        if (rpcErr) {
          fallbackDireto = true;
          break;
        }
      }
      if (fallbackDireto) {
        await supabase.from('mesas').update({ itens: novosItens }).eq('numero', numeroMesa).eq('empresa_id', eid);
      }
    }
    await carregarDados(true);
  };

  const salvarComanda = async (numero: number, itens: ItemComanda[], nomeCliente: string) => {
    const eid = obterEmpresaId();
    const mesa = mesas.find(m => m.numero === numero);
    if (!mesa || !eid) return;
    if (mesa.status === 'ocupada' && !podeAcessarMesa(garcomLogado, mesa)) {
      throw new Error('Este guarda-sol está sendo atendido por outro garçom.');
    }

    const diferencasEstoque = new Map<number, number>();
    const itensFinaisParaMesa: ItemComanda[] = [];
    const qtdAntigaPorProduto = new Map<number, number>();

    mesa.itens.forEach(item => {
      qtdAntigaPorProduto.set(item.produto.id, (qtdAntigaPorProduto.get(item.produto.id) || 0) + item.quantidade);
    });

    const qtdNovaPorProduto = new Map<number, number>();
    itens.forEach(item => {
      qtdNovaPorProduto.set(item.produto.id, (qtdNovaPorProduto.get(item.produto.id) || 0) + item.quantidade);
    });

    for (const [prodId, novaQtd] of qtdNovaPorProduto) {
      const antiga = qtdAntigaPorProduto.get(prodId) || 0;
      diferencasEstoque.set(prodId, novaQtd - antiga);
    }

    for (const [prodId, antigaQtd] of qtdAntigaPorProduto) {
      if (!qtdNovaPorProduto.has(prodId)) {
        diferencasEstoque.set(prodId, -antigaQtd);
      }
    }

    const chavesCart = Array.from(
      new Set(itens.map(i => `${i.comandaId || COMANDA_ID_PADRAO}__${i.produto.id}`))
    );
    chavesCart.forEach(chave => {
      const itensNovosChave = itens.filter(
        i => `${i.comandaId || COMANDA_ID_PADRAO}__${i.produto.id}` === chave
      );
      const itemInterface = itensNovosChave[0];
      const novaQtdTotal = itensNovosChave.reduce((acc, i) => acc + i.quantidade, 0);

      const itensAntigosChave = mesa.itens.filter(
        i => `${i.comandaId || COMANDA_ID_PADRAO}__${i.produto.id}` === chave
      );
      const antigaQtdTotal = itensAntigosChave.reduce((acc, i) => acc + i.quantidade, 0);

      if (novaQtdTotal > antigaQtdTotal) {
        const antigosAtualizados = itensAntigosChave.map(antigo => ({
          ...antigo,
          observacao: itemInterface.observacao,
          comandaId: itemInterface.comandaId ?? antigo.comandaId,
          numeroComanda: itemInterface.numeroComanda ?? antigo.numeroComanda,
          nomeClienteComanda: itemInterface.nomeClienteComanda ?? antigo.nomeClienteComanda
        }));
        itensFinaisParaMesa.push(...antigosAtualizados);
        const diff = novaQtdTotal - antigaQtdTotal;
        itensFinaisParaMesa.push({
          ...itemInterface,
          id: `item_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          quantidade: diff,
          statusCozinha: 'pendente',
          horaPedido: new Date().toISOString()
        });
      } else if (novaQtdTotal === antigaQtdTotal) {
        const antigosAtualizados = itensAntigosChave.map(antigo => ({
          ...antigo,
          observacao: itemInterface.observacao,
          comandaId: itemInterface.comandaId ?? antigo.comandaId,
          numeroComanda: itemInterface.numeroComanda ?? antigo.numeroComanda,
          nomeClienteComanda: itemInterface.nomeClienteComanda ?? antigo.nomeClienteComanda
        }));
        itensFinaisParaMesa.push(...antigosAtualizados);
      } else {
        let toRemove = antigaQtdTotal - novaQtdTotal;
        const sortedAntigos = [...itensAntigosChave].sort((a, b) => {
          if (a.statusCozinha === 'pendente' && b.statusCozinha !== 'pendente') return -1;
          if (a.statusCozinha !== 'pendente' && b.statusCozinha === 'pendente') return 1;
          return 0;
        });

        for (const oldItem of sortedAntigos) {
          if (toRemove <= 0) {
            itensFinaisParaMesa.push({
              ...oldItem,
              observacao: itemInterface.observacao,
              comandaId: itemInterface.comandaId ?? oldItem.comandaId,
              numeroComanda: itemInterface.numeroComanda ?? oldItem.numeroComanda,
              nomeClienteComanda: itemInterface.nomeClienteComanda ?? oldItem.nomeClienteComanda
            });
          } else if (oldItem.quantidade > toRemove) {
            itensFinaisParaMesa.push({
              ...oldItem,
              quantidade: oldItem.quantidade - toRemove,
              observacao: itemInterface.observacao,
              comandaId: itemInterface.comandaId ?? oldItem.comandaId,
              numeroComanda: itemInterface.numeroComanda ?? oldItem.numeroComanda,
              nomeClienteComanda: itemInterface.nomeClienteComanda ?? oldItem.nomeClienteComanda
            });
            toRemove = 0;
          } else {
            toRemove -= oldItem.quantidade;
          }
        }
      }
    });

    for (const [id, diff] of diferencasEstoque) {
      if (diff <= 0) continue;
      const p = produtos.find(x => x.id === id);
      if (p && p.estoque !== undefined && diff > p.estoque) {
        throw new Error(
          `Estoque insuficiente para ${p.nome.toUpperCase()} (restam ${p.estoque} un.).`
        );
      }
    }

    const clienteLimpo = nomeCliente.trim();
    const novoStatus: 'livre' | 'ocupada' = (itensFinaisParaMesa.length > 0 || clienteLimpo.length > 0) ? 'ocupada' : 'livre';

    let donoId: string | null | undefined = mesa.garcomId;
    let donoNome: string | null | undefined = mesa.garcomNome;

    if (novoStatus === 'ocupada') {
      if (!donoId && garcomLogado) {
        donoId = garcomLogado.id;
        donoNome = garcomLogado.nome;
      }
    } else {
      donoId = null;
      donoNome = null;
    }

    // 1. Atualização
    setMesas(prev => prev.map(m => m.numero === numero ? {
      ...m,
      status: novoStatus,
      itens: itensFinaisParaMesa,
      nomeCliente: clienteLimpo,
      garcomId: donoId || undefined,
      garcomNome: donoNome || undefined
    } : m));

    // 2. Persistência no Supabase
    const { error: errMesa } = await supabase.from('mesas').update({
      status: novoStatus,
      itens: itensFinaisParaMesa,
      nome_cliente: clienteLimpo,
      garcom_id: donoId,
      garcom_nome: donoNome
    }).eq('numero', numero).eq('empresa_id', eid);
    if (errMesa) {
      await recarregarTabela('mesas');
      throw new Error(errMesa.message || 'Falha de conexão ao salvar pedido na mesa.');
    }

    // 3. Atualização de Estoque
    for (const [id, diff] of diferencasEstoque) {
      if (diff === 0) continue;
      const p = produtos.find(x => x.id === id);
      if (p && p.estoque !== undefined) {
        const { error: rpcEstErr } = await supabase.rpc('ajustar_estoque_atomico', {
          p_produto_id: id,
          p_delta: -diff
        });
        if (rpcEstErr) {
          console.warn('Erro ao ajustar estoque atômico:', rpcEstErr.message);
        }
      }
    }

    // 4. Sincronização seletiva com o banco
    await Promise.all([recarregarTabela('mesas'), recarregarTabela('produtos')]);
  };

  const finalizarMesa = async (numero: number, valorTaxa = 0, pagamentosRealizados: Pagamento[] = [], valorDesconto = 0) => {
    const eid = obterEmpresaId();
    const mesa = mesas.find(m => m.numero === numero);
    if (mesa && mesa.status === 'ocupada' && !podeAcessarMesa(garcomLogado, mesa)) {
      throw new Error('Este guarda-sol está sendo atendido por outro garçom.');
    }
    if (mesa && mesa.status === 'ocupada' && eid) {
      let totalDaMesa = mesa.itens.reduce((total, item) => total + (item.produto.preco * item.quantidade), 0);
      const itensFinais = [...mesa.itens];

      if (valorTaxa > 0) {
        totalDaMesa += valorTaxa;
        itensFinais.push({
          id: `taxa-${Date.now()}`,
          produto: { id: 999, nome: 'Valor Guarda-Sol', preco: valorTaxa, categoria: 'Outros', ativo: true, precoCusto: 0 },
          quantidade: 1,
          statusCozinha: 'entregue'
        });
      }

      if (valorDesconto > 0) {
        const descontoEfetivo = Math.min(totalDaMesa, valorDesconto);
        totalDaMesa = Math.max(0, Number((totalDaMesa - descontoEfetivo).toFixed(2)));
        itensFinais.push({
          id: `desconto-${Date.now()}`,
          produto: { id: 998, nome: 'Desconto Aplicado', preco: -descontoEfetivo, categoria: 'Outros', ativo: true, precoCusto: 0 },
          quantidade: 1,
          statusCozinha: 'entregue'
        });
      }

      const { error: errVenda } = await supabase.from('vendas').insert([{
        numero_mesa: mesa.numero,
        nome_cliente: mesa.nomeCliente || '',
        garcom_nome: garcomLogado?.nome || 'Sistema',
        itens: itensFinais,
        total: totalDaMesa,
        pagamentos: pagamentosRealizados,
        status: 'fechada',
        empresa_id: eid
      }]);
      garantirSucesso(errVenda, 'Não foi possível registrar o fechamento. Verifique sua internet.');

      const { error: errMesa } = await supabase.from('mesas').update({
        status: 'livre',
        itens: [],
        garcom_id: null,
        garcom_nome: null,
        nome_cliente: null
      }).eq('numero', numero).eq('empresa_id', eid);
      garantirSucesso(errMesa, 'Venda salva, mas houve falha ao liberar a mesa. Atualize a tela.');

      await Promise.all([recarregarTabela('mesas'), recarregarTabela('vendas')]);
    }
  };

  const cancelarVenda = async (idVenda: string, motivo: string, adminNome: string) => {
    const eid = obterEmpresaId();
    const venda = historicoVendas.find(v => v.id === idVenda);
    if (!venda || venda.status === 'cancelada' || !eid) return;

    const { error: errCanc } = await supabase.from('vendas').update({
      status: 'cancelada',
      cancelado_por: adminNome,
      motivo_cancelamento: motivo,
      data_cancelamento: new Date().toISOString()
    }).eq('id', idVenda).eq('empresa_id', eid);
    garantirSucesso(errCanc, 'Não foi possível cancelar a venda. Verifique sua conexão.');

    for (const item of venda.itens) {
      if (item.produto.id !== 999 && item.produto.id !== 998) {
        const { data: pData } = await supabase
          .from('produtos')
          .select('id, estoque, preco_custo, nome')
          .eq('id', item.produto.id)
          .eq('empresa_id', eid)
          .single();

        if (pData && pData.estoque !== null) {
          const { error: rpcEstErr } = await supabase.rpc('ajustar_estoque_atomico', {
            p_produto_id: pData.id,
            p_delta: item.quantidade
          });
          if (rpcEstErr) {
            await supabase
              .from('produtos')
              .update({ estoque: pData.estoque + item.quantidade })
              .eq('id', pData.id)
              .eq('empresa_id', eid);
          }
          await registrarLogEstoque(pData.id, pData.nome, item.quantidade, pData.preco_custo || 0, adminNome, 'estorno');
        }
      }
    }

    await registrarAuditoria('CANCELAMENTO', 'VENDA', `Venda #${venda.numeroMesa} de R$${venda.total.toFixed(2)} cancelada por ${adminNome}. Motivo: ${motivo}`);
    await carregarDados(true);
  };

  const registrarValeFuncionario = async (dados: NovoPagamentoGarcom): Promise<void> => {
    const eid = obterEmpresaId();
    const payload = {
      garcom_id: dados.garcomId,
      garcom_nome: dados.garcomNome,
      valor: dados.valor,
      data_pagamento: dados.data,
      descricao: dados.descricao,
      categoria: dados.categoria,
      status: dados.status,
      conta_id: dados.contaId || null,
      metodo_pagamento: dados.metodoPagamento || 'Dinheiro',
      empresa_id: eid
    };
    const { data, error } = await supabase.from('pagamentos_garcons').insert([payload]).select('*').single();
    if (error) throw error;
    if (data) {
      setHistoricoPagamentos(prev => [{
        id: data.id,
        garcomId: data.garcom_id,
        garcomNome: data.garcom_nome,
        valor: Number(data.valor),
        data: data.data_pagamento,
        descricao: data.descricao,
        categoria: data.categoria as CategoriaPagamentoGarcom,
        status: data.status as StatusPagamentoGarcom,
        contaId: data.conta_id ?? null,
        metodoPagamento: data.metodo_pagamento || 'Dinheiro'
      }, ...prev]);
    }
    await carregarDados(true);
  };

  const excluirPagamentoGarcom = async (id: string): Promise<void> => {
    const eid = obterEmpresaId();
    await supabase.from('pagamentos_garcons').update({ deletado_em: new Date().toISOString() }).eq('id', id).eq('empresa_id', eid);
    await registrarAuditoria('EXCLUSAO', 'FINANCEIRO', 'Vale removido.');
    setHistoricoPagamentos(prev => prev.filter(p => p.id !== id));
    await carregarDados(true);
  };

  const atualizarStatusPagamentoGarcom = async (id: string, novoStatus: StatusPagamentoGarcom): Promise<void> => {
    const eid = obterEmpresaId();
    const { error } = await supabase.from('pagamentos_garcons').update({ status: novoStatus }).eq('id', id).eq('empresa_id', eid);
    if (error) throw error;
    setHistoricoPagamentos(prev => prev.map(p => p.id === id ? { ...p, status: novoStatus } : p));
    await carregarDados(true);
  };

  // ==============================================================================
  // CONTAS FINANCEIRAS, MOVIMENTAÇÕES DE CAIXA E NOTAS DE COMPRA DO ESTOQUE
  // ==============================================================================
  const criarContaFinanceira = async (dados: NovaContaFinanceira): Promise<ContaFinanceira> => {
    const eid = obterEmpresaId();
    if (!eid) throw new Error('Estabelecimento não identificado.');
    const nomeLimpo = dados.nome.trim();
    if (!nomeLimpo) throw new Error('Informe o nome da conta.');

    const { data, error } = await supabase
      .from('contas_financeiras')
      .insert([{
        empresa_id: eid,
        nome: nomeLimpo,
        tipo: dados.tipo,
        saldo_inicial: Number(dados.saldoInicial || 0),
        cor: dados.cor || 'emerald',
        icone: dados.icone || 'wallet',
        recebe_dinheiro_pdv: Boolean(dados.recebeDinheiroPdv),
        recebe_digital_pdv: Boolean(dados.recebeDigitalPdv),
        ativo: dados.ativo ?? true,
        padrao: false
      }])
      .select('*')
      .single();

    garantirSucesso(error, 'Não foi possível criar a conta financeira.');
    const novaConta = mapearContaFinanceiraDB(data as DBContaFinanceira);
    setContasFinanceiras((prev) => [...prev, novaConta]);
    await registrarAuditoria('CRIACAO', 'FINANCEIRO', `Conta financeira '${novaConta.nome}' criada.`);
    if (dados.padrao) {
      await definirContaFinanceiraPadrao(novaConta.id);
      return { ...novaConta, padrao: true, ativo: true };
    }
    return novaConta;
  };

  const definirContaFinanceiraPadrao = async (id: string): Promise<void> => {
    const eid = obterEmpresaId();
    if (!eid) throw new Error('Estabelecimento não identificado.');

    const { data, error } = await supabase.rpc('definir_conta_financeira_padrao', {
      p_conta_id: id
    });
    garantirSucesso(error, 'Não foi possível definir a conta padrão.');

    const nomeAudit =
      (data && typeof data === 'object' && 'nome' in data && typeof data.nome === 'string' && data.nome) ||
      contasFinanceiras.find((c) => c.id === id)?.nome ||
      id;
    setContasFinanceiras((prev) =>
      prev
        .map((c) => ({
          ...c,
          padrao: c.id === id,
          ativo: c.id === id ? true : c.ativo
        }))
        .sort((a, b) => Number(b.padrao) - Number(a.padrao))
    );
    await recarregarTabela('contas_financeiras');
    await registrarAuditoria(
      'EDICAO',
      'FINANCEIRO',
      `Conta padrão das mesas alterada para '${nomeAudit}'.`
    );
  };

  const atualizarContaFinanceira = async (id: string, atualizacao: Partial<NovaContaFinanceira>): Promise<void> => {
    const eid = obterEmpresaId();
    if (!eid) throw new Error('Estabelecimento não identificado.');

    const payload: Record<string, unknown> = {};
    if (atualizacao.nome !== undefined) payload.nome = atualizacao.nome.trim();
    if (atualizacao.tipo !== undefined) payload.tipo = atualizacao.tipo;
    if (atualizacao.saldoInicial !== undefined) payload.saldo_inicial = Number(atualizacao.saldoInicial);
    if (atualizacao.cor !== undefined) payload.cor = atualizacao.cor;
    if (atualizacao.icone !== undefined) payload.icone = atualizacao.icone;
    if (atualizacao.recebeDinheiroPdv !== undefined) payload.recebe_dinheiro_pdv = Boolean(atualizacao.recebeDinheiroPdv);
    if (atualizacao.recebeDigitalPdv !== undefined) payload.recebe_digital_pdv = Boolean(atualizacao.recebeDigitalPdv);
    if (atualizacao.ativo !== undefined) payload.ativo = Boolean(atualizacao.ativo);

    if (Object.keys(payload).length > 0) {
      const { error } = await supabase
        .from('contas_financeiras')
        .update(payload)
        .eq('id', id)
        .eq('empresa_id', eid);

      garantirSucesso(error, 'Não foi possível atualizar a conta financeira.');
    }

    if (atualizacao.padrao) {
      await definirContaFinanceiraPadrao(id);
      return;
    }

    await recarregarTabela('contas_financeiras');
  };

  const excluirContaFinanceira = async (id: string): Promise<void> => {
    const eid = obterEmpresaId();
    if (!eid) throw new Error('Estabelecimento não identificado.');
    if (contasFinanceiras.filter((c) => c.ativo).length <= 1) {
      throw new Error('Mantenha pelo menos uma conta financeira ativa no estabelecimento.');
    }

    const alvo = contasFinanceiras.find((c) => c.id === id);
    const proximaAtiva = contasFinanceiras.find((c) => c.id !== id && c.ativo);

    const { error } = await supabase
      .from('contas_financeiras')
      .update({ deletado_em: new Date().toISOString(), ativo: false, padrao: false })
      .eq('id', id)
      .eq('empresa_id', eid);

    garantirSucesso(error, 'Não foi possível excluir a conta financeira.');
    setContasFinanceiras((prev) => prev.filter((c) => c.id !== id));

    if (alvo?.padrao && proximaAtiva) {
      await definirContaFinanceiraPadrao(proximaAtiva.id);
    }

    await registrarAuditoria('EXCLUSAO', 'FINANCEIRO', `Conta financeira removida (${id}).`);
  };

  const registrarMovimentacaoCaixa = async (dados: NovaMovimentacaoCaixa): Promise<MovimentacaoCaixa> => {
    const eid = obterEmpresaId();
    if (!eid) throw new Error('Estabelecimento não identificado.');
    if (!(dados.valor > 0)) throw new Error('Informe um valor maior que zero.');
    if (!dados.contaId) throw new Error('Selecione uma conta de origem.');
    if (dados.tipo === 'transferencia' && (!dados.contaDestinoId || dados.contaDestinoId === dados.contaId)) {
      throw new Error('Selecione uma conta de destino diferente da origem.');
    }

    const { data, error } = await supabase
      .from('movimentacoes_caixa')
      .insert([{
        empresa_id: eid,
        conta_id: dados.contaId,
        conta_destino_id: dados.tipo === 'transferencia' ? dados.contaDestinoId : null,
        tipo: dados.tipo,
        categoria: dados.categoria || 'Outros',
        metodo_pagamento: dados.metodoPagamento || 'PIX',
        valor: Number(dados.valor),
        data_movimentacao: dados.dataMovimentacao || new Date().toISOString(),
        descricao: dados.descricao.trim(),
        usuario_nome: dados.usuarioNome || garcomLogado?.nome || 'Administrador'
      }])
      .select('*')
      .single();

    garantirSucesso(error, 'Não foi possível lançar a movimentação no caixa.');
    const novaMov = mapearMovimentacaoCaixaDB(data as DBMovimentacaoCaixa);
    setMovimentacoesCaixa((prev) => [novaMov, ...prev]);
    await registrarAuditoria(
      'MOVIMENTACAO',
      'FINANCEIRO',
      `${dados.tipo.toUpperCase()} de R$ ${Number(dados.valor).toFixed(2)} (${dados.categoria}): ${dados.descricao || '-'}`
    );
    await recarregarTabela('movimentacoes_caixa');
    return novaMov;
  };

  const excluirMovimentacaoCaixa = async (id: string): Promise<void> => {
    const eid = obterEmpresaId();
    if (!eid) throw new Error('Estabelecimento não identificado.');

    const alvo = movimentacoesCaixa.find((m) => m.id === id);
    if (alvo?.notaCompraId) {
      throw new Error('Esta saída está vinculada a uma Nota de Compra do Estoque. Estorne a Nota de Compra para manter o estoque sincronizado.');
    }

    const { error } = await supabase
      .from('movimentacoes_caixa')
      .update({ deletado_em: new Date().toISOString() })
      .eq('id', id)
      .eq('empresa_id', eid);

    garantirSucesso(error, 'Não foi possível excluir a movimentação.');
    setMovimentacoesCaixa((prev) => prev.filter((m) => m.id !== id));
    await registrarAuditoria('EXCLUSAO', 'FINANCEIRO', `Movimentação manual removida (${alvo?.descricao || id}).`);
  };

  const registrarNotaCompraEstoque = async (
    dados: NovaNotaCompraInput
  ): Promise<{ notaId: string; movimentacaoCaixaId?: string | null; valorTotal: number }> => {
    const eid = obterEmpresaId();
    if (!eid) throw new Error('Estabelecimento não identificado.');

    const payloadItens = dados.itens.map((item) => ({
      produto_id: item.produtoId,
      quantidade: item.quantidade,
      valor_unitario: item.valorUnitario
    }));

    const { data, error } = await supabase.rpc('registrar_nota_compra_estoque', {
      p_empresa_id: eid,
      p_fornecedor: dados.fornecedor.trim(),
      p_numero_nota: dados.numeroNota?.trim() || null,
      p_data_compra: dados.dataCompra,
      p_itens: payloadItens,
      p_valor_extras: Number(dados.valorExtras || 0),
      p_forma_pagamento: dados.formaPagamento || 'PIX',
      p_conta_id: dados.lancarNoCaixa ? (dados.contaId || null) : null,
      p_lancar_no_caixa: Boolean(dados.lancarNoCaixa),
      p_observacoes: dados.observacoes?.trim() || null,
      p_usuario_nome: dados.usuarioNome || garcomLogado?.nome || 'Administrador'
    });

    garantirSucesso(error, 'Não foi possível registrar a nota de compra no estoque.');

    const retorno = (data || {}) as {
      nota_id?: string;
      movimentacao_caixa_id?: string | null;
      valor_total?: number | string;
    };
    const valorTotal = Number(retorno.valor_total ?? 0);

    await registrarAuditoria(
      'COMPRA',
      'ESTOQUE',
      `Nota de compra '${dados.fornecedor.trim()}' (${dados.itens.length} itens, R$ ${valorTotal.toFixed(2)}) lançada no estoque.`
    );

    await Promise.all([
      recarregarTabela('produtos'),
      recarregarTabela('historico_estoque'),
      recarregarTabela('notas_compra_estoque'),
      recarregarTabela('movimentacoes_caixa')
    ]);

    return {
      notaId: retorno.nota_id || '',
      movimentacaoCaixaId: retorno.movimentacao_caixa_id ?? null,
      valorTotal
    };
  };

  const estornarNotaCompraEstoque = async (notaId: string): Promise<void> => {
    const eid = obterEmpresaId();
    if (!eid) throw new Error('Estabelecimento não identificado.');

    const { error } = await supabase.rpc('estornar_nota_compra_estoque', {
      p_nota_id: notaId,
      p_usuario_nome: garcomLogado?.nome || 'Administrador'
    });

    garantirSucesso(error, 'Não foi possível estornar a nota de compra.');
    await registrarAuditoria('ESTORNO', 'ESTOQUE', `Nota de compra estornada (${notaId}).`);

    await Promise.all([
      recarregarTabela('produtos'),
      recarregarTabela('historico_estoque'),
      recarregarTabela('notas_compra_estoque'),
      recarregarTabela('movimentacoes_caixa')
    ]);
  };

  const regenerarQrMesa = async (mesaId: number): Promise<string> => {
    const eid = obterEmpresaId();
    if (!eid) throw new Error('Estabelecimento não identificado.');

    const { data, error } = await supabase.rpc('regenerar_qr_mesa', {
      p_mesa_id: mesaId
    });
    garantirSucesso(error, 'Não foi possível regenerar o QR Code da mesa.');

    await recarregarTabela('mesas');
    return String(data || '');
  };

  const alternarQrAtivoMesa = async (mesaId: number | null, ativo: boolean): Promise<void> => {
    const eid = obterEmpresaId();
    if (!eid) throw new Error('Estabelecimento não identificado.');

    const { error } = await supabase.rpc('alternar_qr_ativo_mesa', {
      p_mesa_id: mesaId,
      p_ativo: ativo
    });
    garantirSucesso(error, 'Não foi possível atualizar o status do QR Code.');

    await recarregarTabela('mesas');
  };

  const atualizarModoSegurancaQr = async (modo: ModoSegurancaQr): Promise<void> => {
    const eid = obterEmpresaId();
    if (!eid) throw new Error('Estabelecimento não identificado.');

    const { error } = await supabase.rpc('atualizar_config_qr_empresa', {
      p_modo_seguranca: modo
    });
    garantirSucesso(error, 'Não foi possível atualizar a política de segurança do QR Code.');

    setDadosEmpresa((prev) => (prev ? { ...prev, qr_modo_seguranca: modo } : prev));
    await recarregarTabela('empresas');
  };

  return (
    <AppContext.Provider value={{
      dadosEmpresa,
      carregandoContexto,
      verificarAcessoLiberado,
      moduloContratado,
      carregarDados,
      atualizarIdentidadeEmpresa,
      atualizarDadosMinhaEmpresa,
      mesas,
      historicoVendas,
      garcomLogado,
      setGarcomLogado,
      usuarios,
      garcons: usuarios,
      produtos,
      categorias,
      historicoEstoque,
      historicoPagamentos,
      contasFinanceiras,
      movimentacoesCaixa,
      notasCompraEstoque,
      uploadImagemProduto,
      autenticarUsuario,
      adicionarProduto,
      excluirProduto,
      alternarStatusProduto,
      adicionarCategoria,
      editarCategoria,
      excluirCategoria,
      reordenarCategorias,
      darEntradaEstoque,
      registrarInventario,
      excluirMovimentacaoEstoque,
      adicionarUsuario,
      removerUsuario,
      editarUsuario,
      adicionarMesa,
      editarMesa,
      removerMesa,
      transferirMesa,
      abrirComandaAvulsa,
      verificarCartaoComandaDisponivelRealtime,
      finalizarSubcomandaMesa,
      atualizarStatusCozinha,
      atualizarStatusLoteCozinha,
      salvarComanda,
      finalizarMesa,
      cancelarVenda,
      editarProduto,
      registrarValeFuncionario,
      excluirPagamentoGarcom,
      atualizarStatusPagamentoGarcom,
      uploadFotoPerfil,
      atualizarMeuPerfil,
      alterarMeuEmail,
      alterarMinhaSenha,
      criarContaFinanceira,
      atualizarContaFinanceira,
      definirContaFinanceiraPadrao,
      excluirContaFinanceira,
      registrarMovimentacaoCaixa,
      excluirMovimentacaoCaixa,
      registrarNotaCompraEstoque,
      estornarNotaCompraEstoque,
      regenerarQrMesa,
      alternarQrAtivoMesa,
      atualizarModoSegurancaQr
    }}>
      {children}
    </AppContext.Provider>
  );
}
