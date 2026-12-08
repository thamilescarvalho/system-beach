// src/utils/permissoes.ts
import type { CargoUsuario, Garcom, Mesa, ModuloPermissao, PermissoesUsuario } from '../types';

export interface DefinicaoModuloPermissao {
  id: ModuloPermissao;
  titulo: string;
  tituloCurto: string;
  descricao: string;
  grupo: 'Operação' | 'Gestão & Administração';
  rotaPrincipal: string;
  icone: 'Umbrella' | 'UtensilsCrossed' | 'Wallet' | 'Package' | 'BarChart3' | 'QrCode' | 'Users' | 'Settings';
  /** true quando o módulo é comercializado à parte (add-on); false quando já vem incluso no plano base. */
  cobradoAParte: boolean;
  /** Destaques objetivos exibidos na vitrine de Assinatura e no painel de módulos. */
  beneficios: readonly string[];
}

export const CATALOGO_PERMISSOES: readonly DefinicaoModuloPermissao[] = [
  {
    id: 'mesas',
    titulo: 'Mesas e Comandas',
    tituloCurto: 'Mesas',
    descricao: 'Abrir guarda-sóis, lançar pedidos e gerenciar comandas',
    grupo: 'Operação',
    rotaPrincipal: '/mesas',
    icone: 'Umbrella',
    cobradoAParte: false,
    beneficios: ['Mapa de guarda-sóis em tempo real', 'Subcomandas e divisão de conta']
  },
  {
    id: 'cozinha',
    titulo: 'Bar e Cozinha',
    tituloCurto: 'Bar/Cozinha',
    descricao: 'Visualizar e atualizar status da fila de preparo',
    grupo: 'Operação',
    rotaPrincipal: '/cozinha',
    icone: 'UtensilsCrossed',
    cobradoAParte: false,
    beneficios: ['Fila KDS por setor Bar/Cozinha', 'Alertas instantâneos de pedido pronto']
  },
  {
    id: 'caixa',
    titulo: 'Painel de Vendas',
    tituloCurto: 'Vendas',
    descricao: 'Consultar fechamentos, recebimentos e vales pessoais',
    grupo: 'Operação',
    rotaPrincipal: '/painel',
    icone: 'Wallet',
    cobradoAParte: false,
    beneficios: ['Histórico de comandas fechadas', 'Acompanhamento de vales da equipe']
  },
  {
    id: 'estoque',
    titulo: 'Estoque e Cardápio',
    tituloCurto: 'Estoque',
    descricao: 'Criar e editar produtos, categorias, saldos e área de preparo',
    grupo: 'Gestão & Administração',
    rotaPrincipal: '/admin/estoque',
    icone: 'Package',
    cobradoAParte: false,
    beneficios: ['Cardápio com fotos e categorias', 'Controle automático de baixa e inventário']
  },
  {
    id: 'financeiro',
    titulo: 'Financeiro',
    tituloCurto: 'Financeiro',
    descricao: 'Contas financeiras, entradas, saídas, notas de compra e métricas',
    grupo: 'Gestão & Administração',
    rotaPrincipal: '/admin/financeiro',
    icone: 'BarChart3',
    cobradoAParte: true,
    beneficios: [
      'Fluxo de caixa em tempo real e múltiplas contas',
      'Notas de compra integradas ao estoque',
      'Gestão de vales, comissões e saídas operacionais',
      'BI executivo com lucro líquido e métricas por período'
    ]
  },
  {
    id: 'qrcodes',
    titulo: 'QR Codes das Mesas',
    tituloCurto: 'QR Mesas',
    descricao: 'Autoatendimento na mesa com cardápio digital, fotos e envio direto para Bar e Cozinha',
    grupo: 'Operação',
    rotaPrincipal: '/admin/qrcodes',
    icone: 'QrCode',
    cobradoAParte: true,
    beneficios: [
      'Cardápio digital interativo por guarda-sol e mesa sem baixar aplicativo',
      'Pedidos do cliente caem direto no Bar/Cozinha e na comanda da mesa',
      'Plaquinhas prontas para impressão em alta definição e download PNG',
      'Pausa instantânea por mesa e regeneração segura de QR Code'
    ]
  },
  {
    id: 'equipe',
    titulo: 'Equipe e Acessos',
    tituloCurto: 'Equipe',
    descricao: 'Cadastrar colaboradores e definir permissões do sistema',
    grupo: 'Gestão & Administração',
    rotaPrincipal: '/admin/equipe',
    icone: 'Users',
    cobradoAParte: false,
    beneficios: ['Perfis individuais e bloqueio rápido', 'Controle granular por área do sistema']
  },
  {
    id: 'configuracoes',
    titulo: 'Configurações Gerais',
    tituloCurto: 'Config.',
    descricao: 'Dados da empresa, impressora térmica e assinatura',
    grupo: 'Gestão & Administração',
    rotaPrincipal: '/admin',
    icone: 'Settings',
    cobradoAParte: false,
    beneficios: ['Identidade do estabelecimento', 'Impressão térmica Bluetooth/USB']
  }
] as const;

/**
 * Módulos comercializados à parte do plano base (add-ons).
 * Derivado automaticamente de `CATALOGO_PERMISSOES` — o bloqueio real é feito via RLS no banco.
 */
export const MODULOS_ADICIONAIS: ReadonlySet<ModuloPermissao> = new Set<ModuloPermissao>(
  CATALOGO_PERMISSOES.filter((m) => m.cobradoAParte).map((m) => m.id)
);

export function obterModulosPlanoBase(): DefinicaoModuloPermissao[] {
  return CATALOGO_PERMISSOES.filter((m) => !m.cobradoAParte);
}

export function obterModulosAdicionaisCatalogo(): DefinicaoModuloPermissao[] {
  return CATALOGO_PERMISSOES.filter((m) => m.cobradoAParte);
}

export type IdPeriodoModulo =
  | 'plano'
  | '7_dias'
  | '30_dias'
  | 'trimestral'
  | 'semestral'
  | 'anual'
  | 'personalizado';

export interface OpcaoPeriodoModulo {
  id: IdPeriodoModulo;
  nome: string;
  resumo: string;
  dias: number | null;
}

export const PERIODOS_MODULO: readonly OpcaoPeriodoModulo[] = [
  { id: 'plano', nome: 'Acompanhar licença do plano', resumo: 'Ciclo do plano', dias: null },
  { id: '7_dias', nome: '7 dias (Degustação)', resumo: '7 dias', dias: 7 },
  { id: '30_dias', nome: '30 dias (Mensal)', resumo: '30 dias', dias: 30 },
  { id: 'trimestral', nome: '90 dias (Trimestral)', resumo: '90 dias', dias: 90 },
  { id: 'semestral', nome: '180 dias (Semestral)', resumo: '180 dias', dias: 180 },
  { id: 'anual', nome: '365 dias (Anual)', resumo: '365 dias', dias: 365 },
  { id: 'personalizado', nome: 'Data personalizada', resumo: 'Personalizado', dias: null }
] as const;

export function calcularDataVencimentoModulo(
  periodo: IdPeriodoModulo,
  dataBase: Date = new Date()
): string {
  const opcao = PERIODOS_MODULO.find((p) => p.id === periodo);
  if (!opcao || opcao.dias === null) return '';
  const alvo = new Date(dataBase);
  alvo.setDate(alvo.getDate() + opcao.dias);
  const ano = alvo.getFullYear();
  const mes = String(alvo.getMonth() + 1).padStart(2, '0');
  const dia = String(alvo.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

export function normalizarDataModuloYMD(valor?: unknown): string {
  if (typeof valor !== 'string' || !valor) return '';
  return valor.split('T')[0] || '';
}

export function calcularDiasRestantesModulo(dataIsoOrYmd?: string | null): number | null {
  const ymd = normalizarDataModuloYMD(dataIsoOrYmd);
  if (!ymd) return null;
  const [ano, mes, dia] = ymd.split('-').map(Number);
  if (!ano || !mes || !dia) return null;
  const limite = new Date(ano, mes - 1, dia, 23, 59, 59, 999);
  if (Number.isNaN(limite.getTime())) return null;
  return Math.ceil((limite.getTime() - Date.now()) / 86_400_000) - 1;
}

export function formatarDataModuloBR(dataIsoOrYmd?: string | null): string {
  const ymd = normalizarDataModuloYMD(dataIsoOrYmd);
  if (!ymd) return '';
  const [ano, mes, dia] = ymd.split('-');
  if (!ano || !mes || !dia) return '';
  return `${dia}/${mes}/${ano}`;
}

export function ehModuloVigente(ativo: boolean, dataVencimento?: string | null): boolean {
  if (!ativo) return false;
  const dias = calcularDiasRestantesModulo(dataVencimento);
  return dias === null || dias >= 0;
}

export function obterRotuloPeriodoModulo(ciclo?: string | null): string {
  return PERIODOS_MODULO.find((p) => p.id === ciclo)?.resumo || 'Ciclo do plano';
}

export function moduloIncluidoNoPlano(
  modulo: ModuloPermissao,
  cargo: CargoUsuario | undefined,
  modulosAtivos: readonly string[] | undefined
): boolean {
  if (cargo === 'super_admin') return true;
  if (!MODULOS_ADICIONAIS.has(modulo)) return true;
  return Boolean(modulosAtivos?.includes(modulo));
}

export const TODAS_PERMISSOES_TRUE: PermissoesUsuario = {
  mesas: true,
  cozinha: true,
  caixa: true,
  estoque: true,
  financeiro: true,
  qrcodes: true,
  equipe: true,
  configuracoes: true
};

export const PERMISSOES_PADRAO_GARCOM: PermissoesUsuario = {
  mesas: true,
  cozinha: true,
  caixa: true,
  estoque: false,
  financeiro: false,
  qrcodes: false,
  equipe: false,
  configuracoes: false
};

export interface PresetPermissao {
  id: string;
  nome: string;
  cargoSugerido: 'admin' | 'garcom';
  permissoes: PermissoesUsuario;
}

export const PRESETS_PERMISSOES: readonly PresetPermissao[] = [
  {
    id: 'atendimento',
    nome: 'Garçom Padrão',
    cargoSugerido: 'garcom',
    permissoes: { ...PERMISSOES_PADRAO_GARCOM }
  },
  {
    id: 'kds',
    nome: 'Apenas Bar/Cozinha',
    cargoSugerido: 'garcom',
    permissoes: {
      mesas: false,
      cozinha: true,
      caixa: false,
      estoque: false,
      financeiro: false,
      qrcodes: false,
      equipe: false,
      configuracoes: false
    }
  },
  {
    id: 'gerente_loja',
    nome: 'Caixa + Estoque',
    cargoSugerido: 'garcom',
    permissoes: {
      mesas: true,
      cozinha: true,
      caixa: true,
      estoque: true,
      financeiro: false,
      qrcodes: false,
      equipe: false,
      configuracoes: false
    }
  },
  {
    id: 'admin_total',
    nome: 'Acesso Total',
    cargoSugerido: 'admin',
    permissoes: { ...TODAS_PERMISSOES_TRUE }
  }
];

export function obterPermissoesPadraoPorCargo(cargo?: CargoUsuario): PermissoesUsuario {
  if (cargo === 'super_admin' || cargo === 'admin') {
    return { ...TODAS_PERMISSOES_TRUE };
  }
  return { ...PERMISSOES_PADRAO_GARCOM };
}

export function sanitizarPermissoesEntrada(
  raw: unknown,
  cargoFallback?: CargoUsuario
): PermissoesUsuario | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const base = obterPermissoesPadraoPorCargo(cargoFallback);
  const obj = raw as Record<string, unknown>;
  let possuiChaveValida = false;

  const resultado: PermissoesUsuario = { ...base };
  for (const mod of CATALOGO_PERMISSOES) {
    if (typeof obj[mod.id] === 'boolean') {
      resultado[mod.id] = obj[mod.id] as boolean;
      possuiChaveValida = true;
    }
  }

  return possuiChaveValida ? resultado : undefined;
}

export function normalizarPermissoesUsuario(
  usuario?: Pick<Garcom, 'cargo' | 'permissoes'> | null
): PermissoesUsuario {
  if (!usuario) {
    return { ...PERMISSOES_PADRAO_GARCOM };
  }
  if (usuario.cargo === 'super_admin') {
    return { ...TODAS_PERMISSOES_TRUE };
  }
  const base = obterPermissoesPadraoPorCargo(usuario.cargo);
  if (!usuario.permissoes) {
    return base;
  }
  return {
    mesas: typeof usuario.permissoes.mesas === 'boolean' ? usuario.permissoes.mesas : base.mesas,
    cozinha: typeof usuario.permissoes.cozinha === 'boolean' ? usuario.permissoes.cozinha : base.cozinha,
    caixa: typeof usuario.permissoes.caixa === 'boolean' ? usuario.permissoes.caixa : base.caixa,
    estoque: typeof usuario.permissoes.estoque === 'boolean' ? usuario.permissoes.estoque : base.estoque,
    financeiro: typeof usuario.permissoes.financeiro === 'boolean' ? usuario.permissoes.financeiro : base.financeiro,
    qrcodes: typeof usuario.permissoes.qrcodes === 'boolean' ? usuario.permissoes.qrcodes : base.qrcodes,
    equipe: typeof usuario.permissoes.equipe === 'boolean' ? usuario.permissoes.equipe : base.equipe,
    configuracoes: typeof usuario.permissoes.configuracoes === 'boolean' ? usuario.permissoes.configuracoes : base.configuracoes
  };
}

export function temPermissaoModulo(
  usuario: Pick<Garcom, 'cargo' | 'permissoes'> | null | undefined,
  modulo: ModuloPermissao
): boolean {
  if (!usuario) return false;
  if (usuario.cargo === 'super_admin') return true;
  return normalizarPermissoesUsuario(usuario)[modulo];
}

export function temAlgumaPermissaoGestao(
  usuario: Pick<Garcom, 'cargo' | 'permissoes'> | null | undefined
): boolean {
  if (!usuario) return false;
  if (usuario.cargo === 'super_admin') return true;
  const p = normalizarPermissoesUsuario(usuario);
  return p.estoque || p.financeiro || p.qrcodes || p.equipe || p.configuracoes;
}

export function obterPrimeiraRotaPermitida(
  usuario: Pick<Garcom, 'cargo' | 'permissoes'> | null | undefined
): string {
  if (!usuario) return '/login';
  if (usuario.cargo === 'super_admin') return '/';
  const p = normalizarPermissoesUsuario(usuario);
  for (const mod of CATALOGO_PERMISSOES) {
    if (p[mod.id]) {
      return mod.id === 'configuracoes' ? '/admin' : mod.rotaPrincipal;
    }
  }
  return '/perfil';
}

export function contarPermissoesAtivas(
  permissoes: PermissoesUsuario,
  modulosNaoContratados?: ReadonlySet<ModuloPermissao>
): number {
  return CATALOGO_PERMISSOES.reduce(
    (acc, mod) =>
      permissoes[mod.id] && !modulosNaoContratados?.has(mod.id) ? acc + 1 : acc,
    0
  );
}

export function podeAcessarMesa(
  usuario: Pick<Garcom, 'id' | 'cargo'> | null | undefined,
  mesa: Pick<Mesa, 'status' | 'garcomId'> | null | undefined
): boolean {
  if (!usuario) return false;
  if (usuario.cargo === 'admin' || usuario.cargo === 'super_admin') return true;
  if (!mesa || mesa.status !== 'ocupada') return true;
  if (!mesa.garcomId) return true;
  return mesa.garcomId === usuario.id;
}
