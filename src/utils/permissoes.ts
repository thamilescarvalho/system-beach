// src/utils/permissoes.ts
import type { CargoUsuario, Garcom, Mesa, ModuloPermissao, PermissoesUsuario } from '../types';

export interface DefinicaoModuloPermissao {
  id: ModuloPermissao;
  titulo: string;
  tituloCurto: string;
  descricao: string;
  grupo: 'Operação' | 'Gestão & Administração';
  rotaPrincipal: string;
  icone: 'Umbrella' | 'UtensilsCrossed' | 'Wallet' | 'Package' | 'BarChart3' | 'Users' | 'Settings';
}

export const CATALOGO_PERMISSOES: readonly DefinicaoModuloPermissao[] = [
  {
    id: 'mesas',
    titulo: 'Mesas e Comandas',
    tituloCurto: 'Mesas',
    descricao: 'Abrir guarda-sóis, lançar pedidos e gerenciar comandas',
    grupo: 'Operação',
    rotaPrincipal: '/mesas',
    icone: 'Umbrella'
  },
  {
    id: 'cozinha',
    titulo: 'Bar e Cozinha',
    tituloCurto: 'Bar/Cozinha',
    descricao: 'Visualizar e atualizar status da fila de preparo',
    grupo: 'Operação',
    rotaPrincipal: '/cozinha',
    icone: 'UtensilsCrossed'
  },
  {
    id: 'caixa',
    titulo: 'Painel de Vendas',
    tituloCurto: 'Vendas',
    descricao: 'Consultar fechamentos, recebimentos e vales pessoais',
    grupo: 'Operação',
    rotaPrincipal: '/painel',
    icone: 'Wallet'
  },
  {
    id: 'estoque',
    titulo: 'Estoque e Cardápio',
    tituloCurto: 'Estoque',
    descricao: 'Criar e editar produtos, categorias, saldos e área de preparo',
    grupo: 'Gestão & Administração',
    rotaPrincipal: '/admin/estoque',
    icone: 'Package'
  },
  {
    id: 'financeiro',
    titulo: 'Financeiro e Fluxo',
    tituloCurto: 'Financeiro',
    descricao: 'Contas financeiras, entradas, saídas, notas de compra e métricas',
    grupo: 'Gestão & Administração',
    rotaPrincipal: '/admin/financeiro',
    icone: 'BarChart3'
  },
  {
    id: 'equipe',
    titulo: 'Equipe e Acessos',
    tituloCurto: 'Equipe',
    descricao: 'Cadastrar colaboradores e definir permissões do sistema',
    grupo: 'Gestão & Administração',
    rotaPrincipal: '/admin/equipe',
    icone: 'Users'
  },
  {
    id: 'configuracoes',
    titulo: 'Configurações Gerais',
    tituloCurto: 'Config.',
    descricao: 'Dados da empresa, impressora térmica e assinatura',
    grupo: 'Gestão & Administração',
    rotaPrincipal: '/admin',
    icone: 'Settings'
  }
] as const;

/**
 * Módulos comercializados à parte do plano base (add-ons).
 * Espelha `modulos_catalogo.cobrado_a_parte` — o bloqueio real é feito via RLS no banco.
 */
export const MODULOS_ADICIONAIS: ReadonlySet<ModuloPermissao> = new Set<ModuloPermissao>(['financeiro']);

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
  equipe: true,
  configuracoes: true
};

export const PERMISSOES_PADRAO_GARCOM: PermissoesUsuario = {
  mesas: true,
  cozinha: true,
  caixa: true,
  estoque: false,
  financeiro: false,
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
  return p.estoque || p.financeiro || p.equipe || p.configuracoes;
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
  permissoes: PermissoesUsuario
): number {
  return CATALOGO_PERMISSOES.reduce(
    (acc, mod) => (permissoes[mod.id] ? acc + 1 : acc),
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
