// src/context/AppContext.ts
import { createContext, useContext } from 'react';
import type {
  Mesa, ItemComanda, VendaFechada, Garcom, Produto,
  MovimentacaoEstoque, Pagamento, Categoria, PagamentoGarcom,
  NovoPagamentoGarcom, StatusPagamentoGarcom,
  ContaFinanceira, NovaContaFinanceira, MovimentacaoCaixa, NovaMovimentacaoCaixa,
  NotaCompraEstoque, NovaNotaCompraInput, ModuloPermissao, ModoSegurancaQr
} from '../types';

export interface EmpresaSaaS {
  id: string;
  nome_fantasia: string;
  status_assinatura: string;
  data_vencimento: string;
  valor_mensalidade?: number;
  plano_nome?: string;
  ciclo_cobranca?: string;
  documento?: string;
  telefone?: string;
  nome_exibicao?: string;
  email_contato?: string;
  /** Módulos adicionais ativos (cache sincronizado por trigger a partir de `empresa_modulos`). */
  modulos_ativos?: string[];
  /** Soma mensal dos módulos adicionais ativos (somada ao plano base nas cobranças). */
  valor_modulos_mensal?: number;
  /** True quando o cliente agendou cancelamento da renovação automática ao fim da vigência. */
  cancelar_assinatura_ao_vencer?: boolean;
  /** Modo de segurança para pedidos via QR Code ('aberto' | 'codigo_mesa'). */
  qr_modo_seguranca?: ModoSegurancaQr;
}

/** Nome padrão da plataforma, exibido quando o estabelecimento não personalizou sua identidade. */
export const NOME_PADRAO_SISTEMA = 'T-System Beach';

export interface AppContextType {
  dadosEmpresa: EmpresaSaaS | null | undefined;
  carregandoContexto: boolean;
  verificarAcessoLiberado: () => boolean;
  /** true se o módulo faz parte do plano do estabelecimento (módulos base ou adicionais contratados). */
  moduloContratado: (modulo: ModuloPermissao) => boolean;
  carregarDados: (silencioso?: boolean) => Promise<void>;
  atualizarIdentidadeEmpresa: (nomeExibicao: string) => Promise<void>;
  atualizarDadosMinhaEmpresa: (dados: {
    nome_fantasia: string;
    nome_exibicao?: string;
    documento?: string;
    telefone?: string;
    email_contato?: string;
  }) => Promise<void>;
  mesas: Mesa[];
  historicoVendas: VendaFechada[];
  garcomLogado: Garcom | null;
  setGarcomLogado: (garcom: Garcom | null) => void;
  usuarios: Garcom[];
  garcons: Garcom[];
  produtos: Produto[];
  categorias: Categoria[];
  historicoEstoque: MovimentacaoEstoque[];
  historicoPagamentos: PagamentoGarcom[];
  contasFinanceiras: ContaFinanceira[];
  movimentacoesCaixa: MovimentacaoCaixa[];
  notasCompraEstoque: NotaCompraEstoque[];
  uploadImagemProduto: (file: File) => Promise<string | null>;
  autenticarUsuario: (email: string, senha: string) => Promise<boolean>;
  adicionarProduto: (produto: Omit<Produto, 'id'>) => Promise<void>;
  editarProduto: (id: number, atualizacao: Partial<Produto>) => Promise<void>;
  excluirProduto: (id: number) => Promise<void>;
  alternarStatusProduto: (id: number) => Promise<void>;
  adicionarCategoria: (nome: string, icone: string) => Promise<void>;
  editarCategoria: (id: number, nome: string, icone: string) => Promise<void>;
  excluirCategoria: (id: number) => Promise<void>;
  reordenarCategorias: (categoriasReordenadas: Categoria[]) => Promise<void>;
  darEntradaEstoque: (idProduto: number, qtdAdicionada: number, precoCusto: number, usuario: string) => Promise<void>;
  registrarInventario: (idProduto: number, qtdFisicaReal: number, usuario: string) => Promise<void>;
  excluirMovimentacaoEstoque: (idMovimentacao: string) => Promise<void>;
  adicionarUsuario: (usuario: Garcom) => Promise<void>;
  removerUsuario: (id: string) => Promise<void>;
  editarUsuario: (id: string, dadosAtualizados: Partial<Garcom>) => Promise<void>;
  adicionarMesa: (numero: number) => Promise<void>;
  editarMesa: (id: number | string, atualizacao: { numero: number }) => Promise<void>;
  removerMesa: (numero: number) => Promise<void>;
  transferirMesa: (numeroOrigem: number, numeroDestino: number) => Promise<void>;
  abrirComandaAvulsa: (numeroCartao: string, nomeCliente: string) => Promise<number>;
  verificarCartaoComandaDisponivelRealtime: (
    numeroCartao: string,
    ignorarComandaId?: string
  ) => Promise<{ disponivel: boolean; localConflito?: string }>;
  finalizarSubcomandaMesa: (params: {
    numeroMesa: number;
    comandaId: string;
    numeroComanda: string;
    nomeCliente: string;
    itensSubcomanda: ItemComanda[];
    valorTaxa?: number;
    pagamentosRealizados: Pagamento[];
    valorDesconto?: number;
  }) => Promise<{ mesaContinuaOcupada: boolean }>;
  atualizarStatusCozinha: (numeroMesa: number, idItem: string, status: 'pendente' | 'preparo' | 'pronto' | 'entregue') => Promise<void>;
  atualizarStatusLoteCozinha: (numeroMesa: number, idsItens: string[], status: 'pendente' | 'preparo' | 'pronto' | 'entregue') => Promise<void>;
  salvarComanda: (numeroMesa: number, itens: ItemComanda[], nomeCliente: string) => Promise<void>;
  finalizarMesa: (numeroMesa: number, valorTaxa: number, pagamentosRealizados: Pagamento[], valorDesconto?: number) => Promise<void>;
  cancelarVenda: (idVenda: string, motivo: string, adminNome: string) => Promise<void>;
  registrarValeFuncionario: (dados: NovoPagamentoGarcom) => Promise<void>;
  excluirPagamentoGarcom: (id: string) => Promise<void>;
  atualizarStatusPagamentoGarcom: (id: string, novoStatus: StatusPagamentoGarcom) => Promise<void>;
  uploadFotoPerfil: (file: File) => Promise<string>;
  atualizarMeuPerfil: (dados: { nome: string; avatar: string; emojiPreferido?: string; telefone?: string }) => Promise<void>;
  alterarMeuEmail: (novoEmail: string, senhaAtual: string) => Promise<void>;
  alterarMinhaSenha: (senhaAtual: string, novaSenha: string) => Promise<void>;
  // Fluxo de Caixa Fintech, Contas Financeiras e Notas de Compra (Estoque -> Caixa)
  criarContaFinanceira: (dados: NovaContaFinanceira) => Promise<ContaFinanceira>;
  atualizarContaFinanceira: (id: string, atualizacao: Partial<NovaContaFinanceira>) => Promise<void>;
  definirContaFinanceiraPadrao: (id: string) => Promise<void>;
  excluirContaFinanceira: (id: string) => Promise<void>;
  registrarMovimentacaoCaixa: (dados: NovaMovimentacaoCaixa) => Promise<MovimentacaoCaixa>;
  excluirMovimentacaoCaixa: (id: string) => Promise<void>;
  registrarNotaCompraEstoque: (dados: NovaNotaCompraInput) => Promise<{ notaId: string; movimentacaoCaixaId?: string | null; valorTotal: number }>;
  estornarNotaCompraEstoque: (notaId: string) => Promise<void>;
  regenerarQrMesa: (mesaId: number) => Promise<string>;
  alternarQrAtivoMesa: (mesaId: number | null, ativo: boolean) => Promise<void>;
  atualizarModoSegurancaQr: (modo: ModoSegurancaQr) => Promise<void>;
}

export const AppContext = createContext<AppContextType | undefined>(undefined);

export function useAppContext(): AppContextType {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error('useAppContext deve ser usado dentro de um AppProvider. Violação de Arquitetura.');
  }
  return context;
}
