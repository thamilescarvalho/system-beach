// src/components/GuardaSolOctogono.tsx
export type VarianteGuardaSolOctogono =
  | 'livre'
  | 'ocupada'
  | 'pronta'
  | 'bloqueada'
  | 'ativo'
  | 'pausado';

interface GuardaSolOctogonoProps {
  variante: VarianteGuardaSolOctogono;
  selecionado?: boolean;
  tamanho?: 'card' | 'mapa' | 'mini';
}

interface PaletaGuardaSol {
  corA: string;
  corB: string;
  corBorda: string;
  corVareta: string;
  sombra: string;
}

function obterPaleta(
  variante: VarianteGuardaSolOctogono,
  selecionado: boolean
): PaletaGuardaSol {
  switch (variante) {
    case 'ocupada':
      return {
        corA: 'fill-emerald-200/90',
        corB: 'fill-emerald-50',
        corBorda: 'stroke-emerald-600',
        corVareta: 'stroke-emerald-400/90',
        sombra: 'fill-emerald-900/10'
      };
    case 'pronta':
      return {
        corA: 'fill-amber-200/95',
        corB: 'fill-amber-50',
        corBorda: 'stroke-amber-500',
        corVareta: 'stroke-amber-400',
        sombra: 'fill-amber-900/10'
      };
    case 'bloqueada':
    case 'pausado':
      return {
        corA: 'fill-slate-100',
        corB: 'fill-slate-50',
        corBorda: 'stroke-slate-300',
        corVareta: 'stroke-slate-200',
        sombra: 'fill-slate-900/5'
      };
    case 'ativo':
      return {
        corA: selecionado ? 'fill-emerald-200/85' : 'fill-emerald-100/80',
        corB: selecionado ? 'fill-emerald-50' : 'fill-white',
        corBorda: selecionado ? 'stroke-emerald-600' : 'stroke-emerald-400',
        corVareta: 'stroke-emerald-300/80',
        sombra: 'fill-emerald-900/5'
      };
    case 'livre':
    default:
      return {
        corA: 'fill-slate-100/90',
        corB: 'fill-white',
        corBorda: 'stroke-slate-300 group-hover:stroke-emerald-400',
        corVareta: 'stroke-slate-200',
        sombra: 'fill-slate-900/5'
      };
  }
}

export function GuardaSolOctogono({
  variante,
  selecionado = false,
  tamanho = 'card'
}: GuardaSolOctogonoProps) {
  const { corA, corB, corBorda, corVareta, sombra } = obterPaleta(variante, selecionado);
  const dimensao =
    tamanho === 'mini'
      ? 'w-10 h-10'
      : tamanho === 'mapa'
        ? 'w-16 h-16 sm:w-22 sm:h-22'
        : 'w-20 h-20 sm:w-24 sm:h-24';

  return (
    <svg
      viewBox="0 0 120 120"
      aria-hidden="true"
      className={`${dimensao} shrink-0 transition-transform duration-300 group-hover:rotate-12 group-active:scale-90`}
      fill="none"
    >
      {/* Sombra projetada discreta do guarda-sol */}
      <polygon
        points="44,13 80,13 111,44 111,80 80,111 44,111 13,80 13,44"
        className={sombra}
      />

      {/* Gomos octogonais alternados */}
      <polygon points="60,60 41,8 79,8" className={corA} />
      <polygon points="60,60 79,8 112,41" className={corB} />
      <polygon points="60,60 112,41 112,79" className={corA} />
      <polygon points="60,60 112,79 79,112" className={corB} />
      <polygon points="60,60 79,112 41,112" className={corA} />
      <polygon points="60,60 41,112 8,79" className={corB} />
      <polygon points="60,60 8,79 8,41" className={corA} />
      <polygon points="60,60 8,41 41,8" className={corB} />

      {/* Varetas radiais */}
      <g className={corVareta} strokeWidth="1.2" strokeLinecap="round">
        <line x1="60" y1="60" x2="41" y2="8" />
        <line x1="60" y1="60" x2="79" y2="8" />
        <line x1="60" y1="60" x2="112" y2="41" />
        <line x1="60" y1="60" x2="112" y2="79" />
        <line x1="60" y1="60" x2="79" y2="112" />
        <line x1="60" y1="60" x2="41" y2="112" />
        <line x1="60" y1="60" x2="8" y2="79" />
        <line x1="60" y1="60" x2="8" y2="41" />
      </g>

      {/* Contorno externo octogonal */}
      <polygon
        points="41,8 79,8 112,41 112,79 79,112 41,112 8,79 8,41"
        className={corBorda}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}
