// src/components/ModalDetalheProduto.tsx
import { useState } from 'react';
import { ModalBase } from './ModalBase';
import type { Categoria, Produto } from '../types';
import { MAPA_ICONES_CATEGORIA } from '../utils/iconesCategoria';
import * as LucideIcons from '../utils/lucideIcons';

export interface ModalDetalheProdutoProps {
  produto: Produto | null;
  aberto: boolean;
  onFechar: () => void;
  modo: 'cliente' | 'garcom';
  subtituloContexto?: string;
  disponivelParaAdicionar?: number | null;
  categorias?: Categoria[];
  onConfirmar: (produto: Produto, quantidade: number, observacao: string) => void;
}

const SUGESTOES_OBS_COZINHA = [
  'Sem cebola',
  'Bem passado',
  'Molho à parte',
  'Para compartilhar'
];

const SUGESTOES_OBS_BAR = [
  'Bem gelada',
  'Com limão e gelo',
  'Copos extras',
  'Sem açúcar'
];

function formatarMoeda(valor: number): string {
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function normalizarTexto(valor?: string): string {
  return (valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function IconeCategoriaProduto({
  icone,
  size = 18,
  strokeWidth = 1.8
}: {
  icone?: string;
  size?: number;
  strokeWidth?: number;
}) {
  const Icone = (icone && MAPA_ICONES_CATEGORIA[icone]) || LucideIcons.Package;
  return <Icone size={size} strokeWidth={strokeWidth} />;
}

function ModalDetalheProdutoInterno({
  produto,
  aberto,
  onFechar,
  modo,
  subtituloContexto,
  disponivelParaAdicionar,
  categorias,
  onConfirmar
}: {
  produto: Produto;
  aberto: boolean;
  onFechar: () => void;
  modo: 'cliente' | 'garcom';
  subtituloContexto?: string;
  disponivelParaAdicionar?: number | null;
  categorias?: Categoria[];
  onConfirmar: (produto: Produto, quantidade: number, observacao: string) => void;
}) {
  const [indiceFoto, setIndiceFoto] = useState(0);
  const [quantidade, setQuantidade] = useState(1);
  const [observacao, setObservacao] = useState('');
  const [erroQtd, setErroQtd] = useState<string | null>(null);

  const fotos = [produto.imagem_url, ...(produto.imagens_extras || [])].filter(
    (u): u is string => Boolean(u && u.trim() !== '')
  );
  const indiceSeguro = fotos.length > 0 ? indiceFoto % fotos.length : 0;
  const fotoAtiva = fotos[indiceSeguro];

  const precoAtual = Number(produto.preco || 0);
  const precoOriginal =
    typeof produto.preco_original === 'number' && produto.preco_original > precoAtual
      ? produto.preco_original
      : null;
  const temPromocao = precoOriginal !== null;
  const descontoPct =
    precoOriginal && precoOriginal > 0
      ? Math.max(1, Math.round(((precoOriginal - precoAtual) / precoOriginal) * 100))
      : 0;

  const categoriaInfo = categorias?.find(
    (c) => normalizarTexto(c.nome) === normalizarTexto(produto.categoria)
  );

  const sugestoesObs =
    produto.setor === 'cozinha' ? SUGESTOES_OBS_COZINHA : SUGESTOES_OBS_BAR;

  const alternarSugestaoObs = (sugestao: string) => {
    const atual = observacao.trim();
    const partes = atual
      ? atual
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean)
      : [];
    const existe = partes.some((p) => normalizarTexto(p) === normalizarTexto(sugestao));
    const proximas = existe
      ? partes.filter((p) => normalizarTexto(p) !== normalizarTexto(sugestao))
      : [...partes, sugestao];
    setObservacao(proximas.join(', ').slice(0, 140));
  };

  const poucasUnidades =
    disponivelParaAdicionar !== undefined &&
    disponivelParaAdicionar !== null &&
    disponivelParaAdicionar > 0 &&
    disponivelParaAdicionar <= 5;

  const limiteAtingido =
    disponivelParaAdicionar !== undefined &&
    disponivelParaAdicionar !== null &&
    quantidade >= disponivelParaAdicionar;

  const esgotado =
    disponivelParaAdicionar !== undefined &&
    disponivelParaAdicionar !== null &&
    disponivelParaAdicionar <= 0;

  const subtitulo = [produto.categoria, subtituloContexto].filter(Boolean).join(' · ');

  return (
    <ModalBase
      aberto={aberto}
      onFechar={onFechar}
      titulo={produto.nome}
      subtitulo={subtitulo}
      icone={<IconeCategoriaProduto icone={categoriaInfo?.icone} size={18} />}
      tomIcone="emerald"
      tamanho="sm"
      zIndexClass="z-60"
      footer={
        <button
          type="button"
          disabled={esgotado}
          onClick={() => onConfirmar(produto, quantidade, observacao)}
          className="w-full h-11 rounded-full bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all shadow-xs"
        >
          {modo === 'cliente' ? (
            <LucideIcons.ShoppingBag size={15} />
          ) : (
            <LucideIcons.Check size={15} strokeWidth={2.5} />
          )}
          <span>{modo === 'cliente' ? 'Adicionar à sacola' : 'Lançar na comanda'}</span>
          <span>·</span>
          <span className="tabular-nums">{formatarMoeda(precoAtual * quantidade)}</span>
        </button>
      }
    >
      <div className="space-y-4">
        {/* Galeria de fotos (1 a 3 imagens) */}
        <div className="space-y-2">
          <div className="relative w-full h-52 sm:h-56 rounded-2xl bg-slate-50 border border-slate-200/70 flex items-center justify-center overflow-hidden p-2">
            {fotoAtiva ? (
              <img
                key={fotoAtiva}
                src={fotoAtiva}
                alt={produto.nome}
                className="max-h-full max-w-full object-contain rounded-xl animate-qr-pop"
              />
            ) : (
              <div className="w-20 h-20 rounded-3xl bg-white border border-slate-200/80 shadow-2xs flex items-center justify-center text-slate-300">
                <IconeCategoriaProduto icone={categoriaInfo?.icone} size={36} strokeWidth={1.6} />
              </div>
            )}

            {temPromocao && (
              <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-700 text-white text-xs font-bold shadow-xs">
                <LucideIcons.Tag size={12} />
                <span>-{descontoPct}% OFF</span>
              </span>
            )}

            {produto.destaque_tag && (
              <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900/90 text-amber-300 text-xs font-semibold shadow-xs">
                <LucideIcons.Sparkles size={11} />
                <span>{produto.destaque_tag}</span>
              </span>
            )}

            {fotos.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setIndiceFoto((prev) => (prev - 1 + fotos.length) % fotos.length)
                  }
                  aria-label="Foto anterior"
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white border border-slate-200/80 text-slate-700 shadow-xs flex items-center justify-center cursor-pointer active:scale-90 transition-all"
                >
                  <LucideIcons.ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => setIndiceFoto((prev) => (prev + 1) % fotos.length)}
                  aria-label="Próxima foto"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/90 hover:bg-white border border-slate-200/80 text-slate-700 shadow-xs flex items-center justify-center cursor-pointer active:scale-90 transition-all"
                >
                  <LucideIcons.ChevronRight size={16} />
                </button>
              </>
            )}
          </div>

          {fotos.length > 1 && (
            <div className="flex items-center justify-center gap-2">
              {fotos.map((url, idx) => (
                <button
                  key={`${url}_${idx}`}
                  type="button"
                  onClick={() => setIndiceFoto(idx)}
                  aria-label={`Ver foto ${idx + 1}`}
                  className={`w-12 h-12 rounded-xl border overflow-hidden p-0.5 bg-white transition-all cursor-pointer ${
                    idx === indiceSeguro
                      ? 'border-emerald-600 ring-2 ring-emerald-500/20 scale-105'
                      : 'border-slate-200 opacity-65 hover:opacity-100'
                  }`}
                >
                  <img
                    src={url}
                    alt={`${produto.nome} ${idx + 1}`}
                    className="w-full h-full object-cover rounded-lg"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Informações, tamanho, rendimento e setor */}
        <div className="flex flex-wrap items-center gap-1.5">
          {produto.subcategoria && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-100 border border-slate-200/80 text-xs font-semibold text-slate-700 uppercase">
              {produto.subcategoria}
            </span>
          )}

          {produto.serve_pessoas && produto.serve_pessoas >= 1 && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-xs font-semibold text-emerald-800">
              <LucideIcons.Users size={12} />
              <span>
                {produto.serve_pessoas === 1
                  ? 'Individual'
                  : `Serve ${produto.serve_pessoas} pessoas · ${formatarMoeda(
                      precoAtual / produto.serve_pessoas
                    )}/pessoa`}
              </span>
            </span>
          )}

          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-xs font-semibold ${
              produto.setor === 'cozinha'
                ? 'bg-amber-50 border-amber-200/80 text-amber-800'
                : 'bg-sky-50 border-sky-200/80 text-sky-800'
            }`}
          >
            {produto.setor === 'cozinha' ? (
              <LucideIcons.ChefHat size={12} />
            ) : (
              <LucideIcons.Beer size={12} />
            )}
            <span>{produto.setor === 'cozinha' ? 'Cozinha' : 'Bar'}</span>
          </span>

          {poucasUnidades && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
              Últimas {disponivelParaAdicionar} un.
            </span>
          )}
        </div>

        {/* Descrição do produto */}
        {produto.descricao && produto.descricao.trim() !== '' && (
          <div className="rounded-2xl bg-slate-50/80 border border-slate-200/70 p-3.5">
            <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
              {produto.descricao}
            </p>
          </div>
        )}

        {/* Preço, promoção e seletor de quantidade */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <div>
            {temPromocao && precoOriginal !== null && (
              <p className="text-xs text-slate-400 line-through tabular-nums">
                De {formatarMoeda(precoOriginal)}
              </p>
            )}
            <span
              className={`text-xl font-bold tabular-nums leading-tight block ${
                temPromocao ? 'text-emerald-800' : 'text-slate-900'
              }`}
            >
              {formatarMoeda(precoAtual)}
            </span>
            {temPromocao && precoOriginal !== null && (
              <p className="text-xs font-semibold text-emerald-700 mt-0.5 tabular-nums">
                Economize {formatarMoeda(precoOriginal - precoAtual)}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 bg-slate-100 rounded-full p-1">
            <button
              type="button"
              onClick={() => {
                setErroQtd(null);
                setQuantidade((q) => Math.max(1, q - 1));
              }}
              aria-label="Diminuir quantidade"
              className="w-8 h-8 rounded-full bg-white text-slate-700 flex items-center justify-center shadow-2xs cursor-pointer active:scale-90 transition-transform"
            >
              <LucideIcons.Minus size={14} />
            </button>
            <span className="w-7 text-center text-sm font-bold tabular-nums">{quantidade}</span>
            <button
              type="button"
              onClick={() => {
                if (limiteAtingido) {
                  setErroQtd(`Restam ${disponivelParaAdicionar} un. disponíveis.`);
                  return;
                }
                setErroQtd(null);
                setQuantidade((q) => Math.min(50, q + 1));
              }}
              aria-label="Aumentar quantidade"
              className="w-8 h-8 rounded-full bg-white text-slate-700 flex items-center justify-center shadow-2xs cursor-pointer active:scale-90 transition-transform"
            >
              <LucideIcons.Plus size={14} />
            </button>
          </div>
        </div>

        {erroQtd && <p className="text-xs font-medium text-rose-600">{erroQtd}</p>}

        {/* Observação com atalhos rápidos */}
        <div className="space-y-2">
          <label htmlFor="modal-detalhe-obs" className="text-xs font-medium text-slate-700 block">
            Observação para o preparo (opcional)
          </label>

          <div className="flex flex-wrap gap-1.5">
            {sugestoesObs.map((sug) => {
              const selecionada = normalizarTexto(observacao).includes(normalizarTexto(sug));
              return (
                <button
                  key={sug}
                  type="button"
                  onClick={() => alternarSugestaoObs(sug)}
                  className={`h-7 px-2.5 rounded-full text-xs font-medium border transition-all active:scale-95 cursor-pointer ${
                    selecionada
                      ? 'bg-emerald-800 text-white border-emerald-800'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {sug}
                </button>
              );
            })}
          </div>

          <textarea
            id="modal-detalhe-obs"
            rows={2}
            maxLength={140}
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
            placeholder="Ex.: Sem cebola, bem gelada, com limão e sal..."
            className="w-full p-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-emerald-500 outline-none resize-none"
          />
        </div>
      </div>
    </ModalBase>
  );
}

export function ModalDetalheProduto({
  produto,
  aberto,
  onFechar,
  modo,
  subtituloContexto,
  disponivelParaAdicionar,
  categorias,
  onConfirmar
}: ModalDetalheProdutoProps) {
  if (!aberto || !produto) return null;

  return (
    <ModalDetalheProdutoInterno
      key={produto.id}
      produto={produto}
      aberto={aberto}
      onFechar={onFechar}
      modo={modo}
      subtituloContexto={subtituloContexto}
      disponivelParaAdicionar={disponivelParaAdicionar}
      categorias={categorias}
      onConfirmar={onConfirmar}
    />
  );
}
