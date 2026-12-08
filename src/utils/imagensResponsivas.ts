// src/utils/imagensResponsivas.ts
// Cada foto WebP em /public possui uma variante "-768.webp" para celulares.

/** Monta o srcSet com a variante mobile (768px) e a versão completa da imagem WebP. */
export function srcSetResponsivo(imagemWebp: string, larguraOriginal: number): string {
  return `${imagemWebp.replace(/\.webp$/, '-768.webp')} 768w, ${imagemWebp} ${larguraOriginal}w`;
}
