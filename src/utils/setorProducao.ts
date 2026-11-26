// src/utils/setorProducao.ts
import type { Categoria, Produto, SetorProducao } from '../types';

const ICONES_BAR = new Set([
  'Beer',
  'Martini',
  'Wine',
  'WineGlass',
  'GlassWater',
  'CupSoda',
  'Coffee',
  'Snowflake'
]);

const PALAVRAS_BAR = [
  'bebida',
  'drink',
  'cerveja',
  'chopp',
  'vinho',
  'refrigerante',
  'suco',
  'agua',
  'coco',
  'cafe',
  'caipirinha',
  'dose',
  'destilad',
  'energetico',
  'ice',
  'long neck',
  'balde',
  'bar',
  'brahma',
  'heineken',
  'skol',
  'budweiser',
  'corona',
  'stella',
  'spaten',
  'imperio',
  'amstel',
  'original',
  'devassa',
  'itaipava',
  'bohemia',
  'antarctica',
  'lata',
  '600ml',
  'litrao'
];

function normalizarTexto(valor?: string): string {
  return (valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Resolve em qual praça ('bar' ou 'cozinha') um produto deve ser produzido.
 * Prioriza o setor explicitamente configurado no cadastro do produto e usa
 * heurística por categoria/nome apenas como fallback para itens legados.
 */
export function resolverSetorProduto(
  produto: Pick<Produto, 'nome' | 'categoria' | 'subcategoria' | 'setor'>,
  categorias: Categoria[] = []
): SetorProducao {
  if (produto.setor === 'bar' || produto.setor === 'cozinha') {
    return produto.setor;
  }

  const nomeCatNorm = normalizarTexto(produto.categoria);
  const categoriaEncontrada = categorias.find(
    (c) => normalizarTexto(c.nome) === nomeCatNorm
  );

  if (categoriaEncontrada?.icone && ICONES_BAR.has(categoriaEncontrada.icone)) {
    return 'bar';
  }

  const textoCompleto = `${nomeCatNorm} ${normalizarTexto(produto.subcategoria)} ${normalizarTexto(produto.nome)}`;
  if (PALAVRAS_BAR.some((palavra) => textoCompleto.includes(palavra))) {
    return 'bar';
  }

  return 'cozinha';
}
