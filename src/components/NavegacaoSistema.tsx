// src/components/NavegacaoSistema.tsx
import { useState, useRef, useEffect, useMemo, Fragment } from 'react';
import type {
  ElementType,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import { Link } from 'react-router-dom';
import * as LucideIcons from '../utils/lucideIcons';

export interface NavItemConfig {
  to: string;
  icon: ElementType;
  activePaths: string[];
  label: string;
}

interface NavegacaoSistemaProps {
  navItems: NavItemConfig[];
  currentPath: string;
  showBottomNav: boolean;
  temPedidoProntoNaoLido: boolean;
  onNavigate: (destino: string) => void;
}

// Calibração 
const TOUCH_DRAG_THRESHOLD_PX = 10;
const VERTICAL_CANCEL_THRESHOLD_PX = 16;
const SLOT_HYSTERESIS_RATIO = 0.14;

function dispararFeedbackTatilLeve(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(5);
    }
  } catch {
    // Dispositivo ou navegador sem suporte a vibração
  }
}

function resolverSlotComHisterese(
  posicaoRelativa: number,
  tamanhoTotal: number,
  quantidade: number,
  indiceAtual: number | null
): number | null {
  if (tamanhoTotal <= 0 || quantidade <= 0) return null;

  const proporcao = posicaoRelativa / tamanhoTotal;
  if (proporcao < -0.04 || proporcao > 1.04) return null;

  const clamped = Math.min(Math.max(proporcao, 0), 0.9999);
  const candidato = Math.floor(clamped * quantidade);

  if (
    indiceAtual !== null &&
    indiceAtual >= 0 &&
    indiceAtual < quantidade &&
    candidato !== indiceAtual
  ) {
    const tamanhoSlot = tamanhoTotal / quantidade;
    const margem = tamanhoSlot * SLOT_HYSTERESIS_RATIO;
    const inicioAtual = indiceAtual * tamanhoSlot;
    const fimAtual = inicioAtual + tamanhoSlot;

    if (posicaoRelativa >= inicioAtual - margem && posicaoRelativa <= fimAtual + margem) {
      return indiceAtual;
    }
  }

  return candidato;
}

export function NavegacaoSistema({
  navItems,
  currentPath,
  showBottomNav,
  temPedidoProntoNaoLido,
  onNavigate,
}: NavegacaoSistemaProps) {
  const activeRouteIndex = useMemo(
    () =>
      navItems.findIndex((item) =>
        item.activePaths.some(
          (p) => currentPath === p || (p !== '/' && currentPath.startsWith(`${p}/`))
        )
      ),
    [navItems, currentPath]
  );


  // ESTADO E ENGINE 
  
  const [mobileHoverIndex, setMobileHoverIndex] = useState<number | null>(null);
  const [mobileTouchIndex, setMobileTouchIndex] = useState<number | null>(null);
  const [mobileIsPressing, setMobileIsPressing] = useState(false);

  const mobileTrackRef = useRef<HTMLDivElement>(null);
  const mobileRectRef = useRef<DOMRect | null>(null);
  const mobileHoverIndexRef = useRef<number | null>(null);

  const activeTouchPointerIdRef = useRef<number | null>(null);
  const touchStartPointRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const touchStartSlotRef = useRef<number | null>(null);
  const touchCurrentSlotRef = useRef<number | null>(null);
  const touchScrubbingActiveRef = useRef<boolean>(false);
  const touchCancelledRef = useRef<boolean>(false);
  const suppressClickUntilRef = useRef<number>(0);

  
  // ESTADO E ENGINE — BARRA LATERAL DESKTOP
  // 
  const [desktopHoverIndex, setDesktopHoverIndex] = useState<number | null>(null);
  const desktopTrackRef = useRef<HTMLDivElement>(null);
  const desktopRectRef = useRef<DOMRect | null>(null);
  const desktopHoverIndexRef = useRef<number | null>(null);

  useEffect(() => {
    const limparCachesGeometria = () => {
      mobileRectRef.current = null;
      desktopRectRef.current = null;
    };
    window.addEventListener('resize', limparCachesGeometria, { passive: true });
    window.addEventListener('orientationchange', limparCachesGeometria, { passive: true });
    return () => {
      window.removeEventListener('resize', limparCachesGeometria);
      window.removeEventListener('orientationchange', limparCachesGeometria);
    };
  }, []);

  const safeMobileTouch =
    mobileTouchIndex !== null && mobileTouchIndex < navItems.length ? mobileTouchIndex : null;
  const safeMobileHover =
    mobileHoverIndex !== null && mobileHoverIndex < navItems.length ? mobileHoverIndex : null;
  const activeMobileDockIndex = safeMobileTouch ?? safeMobileHover;

  const safeDesktopHover =
    desktopHoverIndex !== null && desktopHoverIndex < navItems.length ? desktopHoverIndex : null;

  const resolverIndiceMobile = (
    clientX: number,
    clientY: number,
    permitirMargemVertical: boolean,
    indiceAtual: number | null
  ): number | null => {
    const track = mobileTrackRef.current;
    if (!track || navItems.length === 0) return null;

    if (!mobileRectRef.current) {
      mobileRectRef.current = track.getBoundingClientRect();
    }
    const rect = mobileRectRef.current;

    const margemTopo = permitirMargemVertical ? 64 : 18;
    const margemBase = permitirMargemVertical ? 40 : 18;
    if (clientY < rect.top - margemTopo || clientY > rect.bottom + margemBase) {
      return null;
    }

    return resolverSlotComHisterese(
      clientX - rect.left,
      rect.width,
      navItems.length,
      indiceAtual
    );
  };

  const resolverIndiceDesktop = (
    clientY: number,
    indiceAtual: number | null
  ): number | null => {
    const track = desktopTrackRef.current;
    if (!track || navItems.length === 0) return null;

    if (!desktopRectRef.current) {
      desktopRectRef.current = track.getBoundingClientRect();
    }
    const rect = desktopRectRef.current;

    return resolverSlotComHisterese(
      clientY - rect.top,
      rect.height,
      navItems.length,
      indiceAtual
    );
  };

  const resetarEstadoTouchMobile = () => {
    activeTouchPointerIdRef.current = null;
    touchStartSlotRef.current = null;
    touchCurrentSlotRef.current = null;
    touchScrubbingActiveRef.current = false;
    touchCancelledRef.current = false;
    mobileRectRef.current = null;
    setMobileTouchIndex(null);
    setMobileIsPressing(false);
  };

  // --- Handlers de Pointer do Dock Mobile ---
  const handleMobilePointerEnter = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    mobileRectRef.current = e.currentTarget.getBoundingClientRect();
    const idx = resolverIndiceMobile(e.clientX, e.clientY, false, null);
    mobileHoverIndexRef.current = idx;
    setMobileHoverIndex(idx);
  };

  const handleMobilePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') return;

    mobileRectRef.current = e.currentTarget.getBoundingClientRect();
    activeTouchPointerIdRef.current = e.pointerId;
    touchStartPointRef.current = { x: e.clientX, y: e.clientY };
    touchScrubbingActiveRef.current = false;
    touchCancelledRef.current = false;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignora em navegadores sem captura ativa para o ponteiro
    }

    const idx = resolverIndiceMobile(e.clientX, e.clientY, true, null);
    touchStartSlotRef.current = idx;
    touchCurrentSlotRef.current = idx;
    setMobileTouchIndex(idx);
    setMobileIsPressing(idx !== null);
  };

  const handleMobilePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') {
      const idx = resolverIndiceMobile(
        e.clientX,
        e.clientY,
        false,
        mobileHoverIndexRef.current
      );
      if (idx !== mobileHoverIndexRef.current) {
        mobileHoverIndexRef.current = idx;
        setMobileHoverIndex(idx);
      }
      return;
    }

    if (activeTouchPointerIdRef.current !== e.pointerId || touchCancelledRef.current) return;

    const deltaX = Math.abs(e.clientX - touchStartPointRef.current.x);
    const deltaY = Math.abs(e.clientY - touchStartPointRef.current.y);

    if (!touchScrubbingActiveRef.current) {
      if (deltaY > VERTICAL_CANCEL_THRESHOLD_PX && deltaY > deltaX) {
        touchCancelledRef.current = true;
        touchCurrentSlotRef.current = null;
        setMobileTouchIndex(null);
        setMobileIsPressing(false);
        return;
      }

      if (deltaX < TOUCH_DRAG_THRESHOLD_PX) {
        return;
      }

      touchScrubbingActiveRef.current = true;
      setMobileIsPressing(false);
    }

    const idx = resolverIndiceMobile(
      e.clientX,
      e.clientY,
      true,
      touchCurrentSlotRef.current
    );

    if (idx !== touchCurrentSlotRef.current) {
      touchCurrentSlotRef.current = idx;
      setMobileTouchIndex(idx);
      if (idx !== null) {
        dispararFeedbackTatilLeve();
      }
    }
  };

  const handleMobilePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse') return;
    if (activeTouchPointerIdRef.current !== e.pointerId) return;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignora caso a captura já tenha sido liberada
    }

    const foiCancelado = touchCancelledRef.current;
    const targetIndex = touchScrubbingActiveRef.current
      ? touchCurrentSlotRef.current
      : touchStartSlotRef.current;

    suppressClickUntilRef.current = e.timeStamp + 450;
    mobileHoverIndexRef.current = null;
    setMobileHoverIndex(null);
    resetarEstadoTouchMobile();

    if (!foiCancelado && targetIndex !== null && navItems[targetIndex]) {
      onNavigate(navItems[targetIndex].to);
    }
  };

  const handleMobilePointerCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (activeTouchPointerIdRef.current !== e.pointerId) return;

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignora
    }

    mobileHoverIndexRef.current = null;
    setMobileHoverIndex(null);
    resetarEstadoTouchMobile();
  };

  const handleMobilePointerLeave = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    mobileRectRef.current = null;
    mobileHoverIndexRef.current = null;
    setMobileHoverIndex(null);
  };

  const handleMobileItemClick = (
    e: ReactMouseEvent<HTMLButtonElement>,
    destino: string
  ) => {
    if (e.timeStamp < suppressClickUntilRef.current) return;
    onNavigate(destino);
  };

  // --- Handlers da Barra Lateral Desktop 
  const handleDesktopPointerEnter = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    desktopRectRef.current = e.currentTarget.getBoundingClientRect();
    const idx = resolverIndiceDesktop(e.clientY, null);
    desktopHoverIndexRef.current = idx;
    setDesktopHoverIndex(idx);
  };

  const handleDesktopPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    const idx = resolverIndiceDesktop(e.clientY, desktopHoverIndexRef.current);
    if (idx !== desktopHoverIndexRef.current) {
      desktopHoverIndexRef.current = idx;
      setDesktopHoverIndex(idx);
    }
  };

  const handleDesktopPointerLeave = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return;
    desktopRectRef.current = null;
    desktopHoverIndexRef.current = null;
    setDesktopHoverIndex(null);
  };

  return (
    <Fragment>
      {/* BARRA LATERAL FIXA (DESKTOP)*/}
      <aside
        aria-label="Menu lateral principal"
        className="dock-motion fixed left-0 top-0 bottom-0 w-18 bg-white/95 backdrop-blur-xl border-r border-slate-200/80 shadow-sm shadow-slate-900/5 hidden md:flex flex-col z-50 select-none"
      >
        <div className="h-16 flex items-center justify-center border-b border-slate-100 shrink-0">
          <Link
            to="/"
            aria-label="Início"
            className="w-10 h-10 rounded-full flex items-center justify-center text-amber-500 hover:bg-amber-50 hover:text-emerald-500 hover:scale-108 active:scale-95 transition-all duration-300 ease-fluid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            <LucideIcons.Umbrella size={22} strokeWidth={1.5} />
          </Link>
        </div>

        <nav className="flex-1 flex flex-col justify-start py-6">
          <div
            ref={desktopTrackRef}
            onPointerEnter={handleDesktopPointerEnter}
            onPointerMove={handleDesktopPointerMove}
            onPointerLeave={handleDesktopPointerLeave}
            className="relative flex flex-col w-full"
          >
            {navItems.map((item, index) => {
              const isCurrentActive = index === activeRouteIndex;
              const isHovered = safeDesktopHover === index;
              const isAdjacent =
                safeDesktopHover !== null &&
                Math.abs(safeDesktopHover - index) === 1 &&
                !isCurrentActive;
              const is5DActive = isCurrentActive || isHovered;
              const ItemIcon = item.icon;

              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-label={item.label}
                  aria-current={isCurrentActive ? 'page' : undefined}
                  onFocus={() => {
                    desktopHoverIndexRef.current = index;
                    setDesktopHoverIndex(index);
                  }}
                  onBlur={() => {
                    desktopHoverIndexRef.current = null;
                    setDesktopHoverIndex(null);
                  }}
                  className="group relative h-17 w-full flex items-center justify-center focus-visible:outline-none"
                >
                  {/* Ícone Vetorial */}
                  <div
                    className={`relative w-10 h-10 flex items-center justify-center rounded-xl transition-transform duration-300 ease-fluid group-active:scale-95 group-focus-visible:ring-2 group-focus-visible:ring-emerald-500 ${
                      isHovered
                        ? 'scale-115 translate-x-0.5 z-30'
                        : isCurrentActive
                          ? 'scale-110 z-20'
                          : isAdjacent
                            ? 'scale-100 z-20'
                            : 'scale-100 z-10'
                    }`}
                  >
                    <ItemIcon
                      size={21}
                      strokeWidth={is5DActive ? 2.25 : isAdjacent ? 2 : 1.85}
                      className={`relative z-10 transition-colors duration-250 ease-fluid ${
                        isHovered || isCurrentActive
                          ? 'text-emerald-400'
                          : isAdjacent
                            ? 'text-slate-500'
                            : 'text-slate-400'
                      }`}
                    />

                    {/* Alerta de pedido pronto no Bar */}
                    {item.to === '/cozinha' && temPedidoProntoNaoLido && (
                      <span className="pointer-events-none absolute top-1 right-1 flex h-2.5 w-2.5 z-20">
                        <span className="absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75 animate-ping" />
                        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white" />
                      </span>
                    )}
                  </div>

                  {/* Tooltip desktop */}
                  <span
                    role="tooltip"
                    className={`pointer-events-none absolute left-full ml-3 px-3 py-1.5 rounded-full bg-emerald-950 text-emerald-50 border border-emerald-800/80 text-[11px] font-medium tracking-wide whitespace-nowrap shadow-md z-50 transition-all duration-200 ease-fluid ${
                      isHovered
                        ? 'opacity-100 translate-x-0 scale-100'
                        : 'opacity-0 -translate-x-2 scale-95'
                    }`}
                  >
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </div>
        </nav>
      </aside>

      {/* MENU INFERIOR FIXO */}
      {showBottomNav && (
        <nav
          aria-label="Navegação inferior principal"
          className="dock-motion fixed bottom-0 left-0 right-0 md:hidden pb-safe px-2 bg-white/95 backdrop-blur-xl border-t border-slate-200/80 shadow-xl shadow-slate-900/10 z-50 select-none"
        >
          <div
            ref={mobileTrackRef}
            onPointerEnter={handleMobilePointerEnter}
            onPointerDown={handleMobilePointerDown}
            onPointerMove={handleMobilePointerMove}
            onPointerUp={handleMobilePointerUp}
            onPointerCancel={handleMobilePointerCancel}
            onPointerLeave={handleMobilePointerLeave}
            className="relative flex items-stretch h-16 w-full touch-none"
          >
            {navItems.map((item, index) => {
              const isCurrentActive = index === activeRouteIndex;
              const isHighlighted = activeMobileDockIndex === index;
              const isPressedHere = isHighlighted && mobileIsPressing;
              const isAdjacent =
                activeMobileDockIndex !== null &&
                Math.abs(activeMobileDockIndex - index) === 1 &&
                !isCurrentActive;
              const is5DActive = isCurrentActive || isHighlighted;
              const ItemIcon = item.icon;

              return (
                <button
                  key={item.to}
                  type="button"
                  onClick={(e) => handleMobileItemClick(e, item.to)}
                  aria-label={item.label}
                  aria-current={isCurrentActive ? 'page' : undefined}
                  className="group relative flex-1 flex flex-col items-center justify-center h-full cursor-pointer select-none focus-visible:outline-none"
                >
                  {/* Ícone Vetorial */}
                  <div
                    className={`relative w-9 h-9 flex items-center justify-center rounded-xl transition-transform duration-300 ease-fluid group-focus-visible:ring-2 group-focus-visible:ring-emerald-600 ${
                      isPressedHere
                        ? '-translate-y-0.5 scale-95 z-30'
                        : isHighlighted
                          ? '-translate-y-1.5 scale-115 z-30'
                          : isCurrentActive
                            ? '-translate-y-1 scale-110 z-20'
                            : isAdjacent
                              ? '-translate-y-0.5 scale-105 z-20'
                              : 'translate-y-0 scale-100 z-10'
                    }`}
                  >
                    <ItemIcon
                      size={21}
                      strokeWidth={is5DActive ? 2.25 : isAdjacent ? 2 : 1.85}
                      className={`relative z-10 transition-colors duration-250 ease-fluid ${
                        isHighlighted || isCurrentActive
                          ? 'text-emerald-500'
                          : isAdjacent
                            ? 'text-slate-500'
                            : 'text-slate-400'
                      }`}
                    />

                    {/* Alerta de pedido pronto no Bar */}
                    {item.to === '/cozinha' && temPedidoProntoNaoLido && (
                      <span className="pointer-events-none absolute top-0.5 right-0.5 flex h-2.5 w-2.5 z-20">
                        <span className="absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75 animate-ping" />
                        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white" />
                      </span>
                    )}
                  </div>

                  {/* Rótulo do botão */}
                  <span
                    className={`text-[10px] tracking-wide leading-none truncate max-w-full px-1 mt-0.5 font-sans transition-colors duration-250 ease-fluid ${
                      isHighlighted || isCurrentActive
                        ? 'font-semibold text-emerald-700'
                        : isAdjacent
                          ? 'font-medium text-slate-600'
                          : 'font-normal text-slate-400'
                    }`}
                  >
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </Fragment>
  );
}
