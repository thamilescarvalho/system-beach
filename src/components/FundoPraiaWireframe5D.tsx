// src/components/FundoPraiaWireframe5D.tsx

/**
 * Fundo vetorial 5D Wireframe em verde esmeralda temático de praia e quiosque.
 * 100% SVG leve (< 4 KB) e animações exclusivas por GPU (transform), sem pesar a página.
 */
export function FundoPraiaWireframe5D() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-0 select-none"
    >
      {/* Grade Arquitetônica 5D Base */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full text-emerald-500/15"
        fill="none"
      >
        <defs>
          <pattern
            id="wireframe-grid-5d"
            width="64"
            height="64"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M 64 0 L 0 0 0 64"
              stroke="currentColor"
              strokeWidth="0.7"
            />
            <circle cx="0" cy="0" r="1.4" fill="currentColor" />
          </pattern>
        </defs>
        <rect width="1440" height="900" fill="url(#wireframe-grid-5d)" />
      </svg>

      {/* Malha de Ondas Topográficas 5D na Base da Tela */}
      <div className="absolute inset-x-0 -bottom-8 h-56 sm:h-72 text-emerald-600/20 animate-wireframe-onda-5d">
        <svg
          viewBox="0 0 1440 280"
          preserveAspectRatio="none"
          className="w-[108%] -ml-[4%] h-full"
          fill="none"
        >
          <path
            d="M0 160 C 240 80, 480 230, 720 150 C 960 70, 1200 220, 1440 140"
            stroke="currentColor"
            strokeWidth="1.2"
          />
          <path
            d="M0 185 C 240 105, 480 250, 720 175 C 960 100, 1200 245, 1440 165"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="6 6"
          />
          <path
            d="M0 212 C 260 135, 500 270, 740 200 C 980 130, 1220 265, 1440 190"
            stroke="currentColor"
            strokeWidth="0.9"
          />
          <path
            d="M0 240 C 280 165, 520 280, 760 225 C 1000 160, 1240 275, 1440 218"
            stroke="currentColor"
            strokeWidth="0.8"
            strokeDasharray="3 5"
          />
        </svg>
      </div>

      {/* Coco Verde com Canudo 5D Wireframe Girando Suavemente (Direita / Inferior Direita) */}
      <div className="absolute -right-14 sm:-right-6 bottom-6 sm:bottom-10 w-64 h-64 sm:w-96 sm:h-96 text-emerald-600/30 animate-wireframe-coco-5d">
        <svg viewBox="0 0 360 360" className="w-full h-full" fill="none">
          {/* Anéis Orbitais 5D em Perspectiva */}
          <ellipse
            cx="185"
            cy="210"
            rx="145"
            ry="44"
            transform="rotate(-18 185 210)"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="5 6"
          />
          <ellipse
            cx="185"
            cy="210"
            rx="126"
            ry="34"
            transform="rotate(14 185 210)"
            stroke="currentColor"
            strokeWidth="0.9"
          />

          {/* Canudo Dobrado em Wireframe */}
          <path
            d="M 192 142 L 222 68 C 226 57, 234 53, 246 54 L 292 60"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M 204 146 L 233 74 C 235 68, 240 65, 248 66 L 290 71"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeDasharray="4 4"
          />
          <circle cx="292" cy="65" r="5" stroke="currentColor" strokeWidth="1.2" />

          {/* Tampa Cortada do Coco (Elipses Concêntricas da Polpa e Abertura) */}
          <ellipse
            cx="180"
            cy="144"
            rx="48"
            ry="16"
            transform="rotate(-8 180 144)"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <ellipse
            cx="180"
            cy="144"
            rx="34"
            ry="10"
            transform="rotate(-8 180 144)"
            stroke="currentColor"
            strokeWidth="1.1"
            strokeDasharray="4 4"
          />

          {/* Corpo Geodésico 5D do Coco Verde */}
          <path
            d="M 132 150 C 102 190, 108 258, 152 286 C 186 306, 224 294, 246 260 C 266 226, 256 176, 226 140"
            stroke="currentColor"
            strokeWidth="1.8"
          />

          {/* Meridianos Verticais da Malha 5D */}
          <path
            d="M 152 155 C 134 198, 138 258, 168 292"
            stroke="currentColor"
            strokeWidth="1"
          />
          <path
            d="M 182 160 C 174 205, 176 262, 190 296"
            stroke="currentColor"
            strokeWidth="1.1"
          />
          <path
            d="M 212 154 C 224 196, 224 252, 208 292"
            stroke="currentColor"
            strokeWidth="1"
          />

          {/* Paralelos Horizontais em Perspectiva */}
          <path
            d="M 118 192 Q 184 218 248 186"
            stroke="currentColor"
            strokeWidth="1"
          />
          <path
            d="M 116 232 Q 186 260 250 226"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <path
            d="M 134 266 Q 188 288 236 262"
            stroke="currentColor"
            strokeWidth="0.9"
          />

          {/* Vértices Luminosos (Nós da Malha) */}
          <circle cx="182" cy="206" r="2.5" fill="currentColor" />
          <circle cx="152" cy="244" r="2.2" fill="currentColor" />
          <circle cx="220" cy="236" r="2.2" fill="currentColor" />
          <circle cx="192" cy="142" r="2.5" fill="currentColor" />
        </svg>
      </div>

      {/* Guarda-Sol de Praia 5D Wireframe Principal (Esquerda) */}
      <div className="absolute -left-16 sm:-left-10 top-20 sm:top-24 w-60 h-60 sm:w-80 sm:h-80 text-teal-600/25 animate-wireframe-guardasol-5d">
        <svg viewBox="0 0 320 320" className="w-full h-full" fill="none">
          {/* Anel Orbital da Cúpula */}
          <ellipse
            cx="160"
            cy="148"
            rx="126"
            ry="32"
            stroke="currentColor"
            strokeWidth="0.9"
            strokeDasharray="5 5"
          />

          {/* Cúpula Facetada do Guarda-Sol */}
          <path
            d="M 48 148 C 68 74, 252 74, 272 148"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M 48 148 Q 85 134 122 150 Q 160 134 198 150 Q 235 134 272 148"
            stroke="currentColor"
            strokeWidth="1.4"
          />

          {/* Gomos Radiais Wireframe */}
          <path d="M 160 82 L 160 138" stroke="currentColor" strokeWidth="1.2" />
          <path d="M 160 82 Q 124 102 122 150" stroke="currentColor" strokeWidth="1.1" />
          <path d="M 160 82 Q 196 102 198 150" stroke="currentColor" strokeWidth="1.1" />
          <path d="M 160 82 Q 92 98 84 142" stroke="currentColor" strokeWidth="1" strokeDasharray="3 4" />
          <path d="M 160 82 Q 228 98 236 142" stroke="currentColor" strokeWidth="1" strokeDasharray="3 4" />

          {/* Linhas Horizontais da Cúpula 5D */}
          <path
            d="M 76 116 Q 160 132 244 116"
            stroke="currentColor"
            strokeWidth="0.9"
            strokeDasharray="4 4"
          />

          {/* Ponteira Superior e Mastro Central */}
          <line x1="160" y1="68" x2="160" y2="82" stroke="currentColor" strokeWidth="1.8" />
          <circle cx="160" cy="66" r="3" stroke="currentColor" strokeWidth="1.4" />
          <line x1="160" y1="142" x2="160" y2="262" stroke="currentColor" strokeWidth="2" />

          {/* Base em Perspectiva */}
          <ellipse
            cx="160"
            cy="264"
            rx="46"
            ry="13"
            stroke="currentColor"
            strokeWidth="1.2"
          />
          <ellipse
            cx="160"
            cy="264"
            rx="24"
            ry="7"
            stroke="currentColor"
            strokeWidth="0.9"
            strokeDasharray="3 3"
          />
        </svg>
      </div>

      {/* Guarda-Sol Pequeno Flutuante Secundário (Topo Direito - Desktop/Tablet) */}
      <div className="hidden md:block absolute right-14 lg:right-24 top-20 w-40 h-40 text-emerald-600/20 animate-wireframe-guardasol-5d">
        <svg viewBox="0 0 180 180" className="w-full h-full rotate-12" fill="none">
          <path
            d="M 28 84 C 44 36, 136 36, 152 84"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M 28 84 Q 58 74 90 84 Q 122 74 152 84"
            stroke="currentColor"
            strokeWidth="1.2"
          />
          <path d="M 90 44 L 90 84" stroke="currentColor" strokeWidth="1" />
          <path d="M 90 44 Q 64 56 60 81" stroke="currentColor" strokeWidth="0.9" />
          <path d="M 90 44 Q 116 56 120 81" stroke="currentColor" strokeWidth="0.9" />
          <line x1="90" y1="84" x2="90" y2="146" stroke="currentColor" strokeWidth="1.5" />
          <ellipse
            cx="90"
            cy="148"
            rx="26"
            ry="7"
            stroke="currentColor"
            strokeWidth="1"
            strokeDasharray="3 3"
          />
        </svg>
      </div>

      {/* Iluminação Atmosférica Suave Sem Pesos */}
      <div className="absolute inset-0 bg-linear-to-b from-white/70 via-slate-50/50 to-emerald-50/45" />
      <div className="absolute -top-24 right-1/4 w-96 h-96 rounded-full bg-radial from-emerald-200/30 to-transparent blur-3xl" />
      <div className="absolute -bottom-24 left-1/4 w-96 h-96 rounded-full bg-radial from-teal-100/30 to-transparent blur-3xl" />
    </div>
  );
}
