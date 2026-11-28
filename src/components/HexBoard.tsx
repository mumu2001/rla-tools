import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BUILTIN_MAP_MODULES, DISTANT_REVENUE_TILE_MAP } from '../data/mapModules';
import { ROUTE_COLORS } from '../data/routeColors';
import { resolveHex, type ResolvedHex } from '../engine/board';
import {
  clampBoardZoom,
  computeAnchoredZoom,
  getTriHexWorldCoords,
  hexKey,
  hexToPixel,
  hexVertices,
  pixelToHex,
} from '../engine/hex';
import { buildWorldHexMap, type PlacementValidation } from '../engine/mapBuilder';
import type { RevenueSolution } from '../engine/routeSolver';
import type {
  CompanyId,
  DistantAssignments,
  GamePhase,
  TriHexModuleDef,
} from '../types/game';
import { HexTileGraphic } from './HexTileGraphic';

export interface DraftModulePlacement {
  moduleId: string;
  anchorQ: number;
  anchorR: number;
  rotation: number;
}

export interface DraftTilePlacement {
  hexKey: string;
  tileId: string;
  rotation: number;
}

interface HexBoardProps {
  mode: 'map' | 'play' | 'revenue';
  resolvedHexes: Map<string, ResolvedHex>;
  tokensMap: Record<string, CompanyId[]>;
  phase: GamePhase;
  distantAssignments?: DistantAssignments;
  selectedHexKey: string | null;
  onSelectHex: (key: string) => void;
  moduleCodeById?: Record<string, string>;
  /** Interactive Draft Module Placement (Map Builder Mode) */
  draftModuleDef?: TriHexModuleDef | null;
  draftPlacement?: DraftModulePlacement | null;
  draftValidation?: PlacementValidation | null;
  onUpdateDraft?: (next: DraftModulePlacement) => void;
  onCommitDraft?: () => void;
  onCancelDraft?: () => void;
  /** Interactive Capital Placement (Map Builder Mode) */
  capitalModeActive?: boolean;
  draftCapitalHexKey?: string | null;
  eligibleCapitalHexKeys?: Set<string>;
  onPickCapitalHex?: (key: string) => void;
  onCommitCapital?: () => void;
  onCancelCapital?: () => void;
  /** Interactive Draft Tile Placement (Board Play Mode) */
  draftTile?: DraftTilePlacement | null;
  draftTileValidation?: { valid: boolean; reason?: string } | null;
  onRotateDraftTile?: () => void;
  onCommitDraftTile?: () => void;
  onCancelDraftTile?: () => void;
  /** Revenue highlight props */
  activeSolution?: RevenueSolution | null;
  focusedTrainIndex?: number | null;
}

const HEX_RADIUS = 52;

export const HexBoard: React.FC<HexBoardProps> = ({
  mode,
  resolvedHexes,
  tokensMap,
  phase,
  distantAssignments,
  selectedHexKey,
  onSelectHex,
  moduleCodeById,
  draftModuleDef,
  draftPlacement,
  draftValidation,
  onUpdateDraft,
  onCommitDraft,
  onCancelDraft,
  capitalModeActive = false,
  draftCapitalHexKey = null,
  eligibleCapitalHexKeys,
  onPickCapitalHex,
  onCommitCapital,
  onCancelCapital,
  draftTile = null,
  draftTileValidation = null,
  onRotateDraftTile,
  onCommitDraftTile,
  onCancelDraftTile,
  activeSolution,
  focusedTrainIndex = null,
}) => {
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const viewRef = useRef({ pan: { x: 0, y: 0 }, zoom: 1 });
  const svgRef = useRef<SVGSVGElement | null>(null);
  const activePointersRef = useRef<Map<number, { clientX: number; clientY: number }>>(new Map());
  const pinchRef = useRef<{
    startDist: number;
    startFocalSvg: { x: number; y: number };
    origPan: { x: number; y: number };
    origZoom: number;
  } | null>(null);
  const suppressNextClickRef = useRef(0);
  const panDragRef = useRef<{
    pointerId: number;
    startSvgX: number;
    startSvgY: number;
    origPanX: number;
    origPanY: number;
    moved: boolean;
  } | null>(null);

  const draftDragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    grabOffsetQ: number;
    grabOffsetR: number;
    moved: boolean;
  } | null>(null);

  const hexList = useMemo(() => Array.from(resolvedHexes.values()), [resolvedHexes]);

  const { moduleCenters, distantBadges } = useMemo(() => {
    const builtinMap: Record<string, string> = Object.fromEntries(
      BUILTIN_MAP_MODULES.map((m) => [m.id, m.code])
    );
    const groups = new Map<
      string,
      {
        moduleId: string;
        sumX: number;
        sumY: number;
        count: number;
        slots: Map<0 | 1 | 2, { x: number; y: number }>;
      }
    >();
    for (const h of hexList) {
      if (h.base.moduleId === 'FILLER') continue;
      const pt = hexToPixel(h.base.q, h.base.r, HEX_RADIUS);
      let g = groups.get(h.base.instanceId);
      if (g) {
        g.sumX += pt.x;
        g.sumY += pt.y;
        g.count += 1;
      } else {
        g = {
          moduleId: h.base.moduleId,
          sumX: pt.x,
          sumY: pt.y,
          count: 1,
          slots: new Map(),
        };
        groups.set(h.base.instanceId, g);
      }
      g.slots.set(h.base.slotIndex, pt);
    }

    const centers = Array.from(groups.entries()).map(([instanceId, g]) => ({
      instanceId,
      code: moduleCodeById?.[g.moduleId] ?? builtinMap[g.moduleId] ?? g.moduleId,
      x: g.sumX / g.count,
      y: g.sumY / g.count,
    }));

    const badges: {
      instanceId: string;
      x: number;
      y: number;
      angleDeg: number;
      tile: (typeof DISTANT_REVENUE_TILE_MAP)['DD1'];
    }[] = [];

    for (const [instanceId, g] of groups.entries()) {
      if (g.moduleId !== 'M26' && g.moduleId !== 'M27' && g.moduleId !== 'M28') continue;
      const assignedId = distantAssignments?.[g.moduleId];
      if (!assignedId) continue;
      const tile = DISTANT_REVENUE_TILE_MAP[assignedId];
      const pA = g.moduleId === 'M26' ? g.slots.get(0) : g.slots.get(1);
      const pB = g.slots.get(2);
      if (!pA || !pB) continue;

      let deg = (Math.atan2(pB.y - pA.y, pB.x - pA.x) * 180) / Math.PI;
      if (deg > 90) deg -= 180;
      if (deg <= -90) deg += 180;

      badges.push({
        instanceId,
        x: (pA.x + pB.x) / 2,
        y: (pA.y + pB.y) / 2,
        angleDeg: deg,
        tile,
      });
    }

    return { moduleCenters: centers, distantBadges: badges };
  }, [hexList, moduleCodeById, distantAssignments]);

  // Build preview ResolvedHexes for the floating draft module
  const draftPreview = useMemo(() => {
    if (mode !== 'map' || !draftModuleDef || !draftPlacement) return null;
    const tempWorld = buildWorldHexMap(
      [
        {
          instanceId: 'draft',
          moduleId: draftModuleDef.id,
          anchorQ: draftPlacement.anchorQ,
          anchorR: draftPlacement.anchorR,
          rotation: draftPlacement.rotation,
        },
      ],
      [draftModuleDef]
    );
    const resolvedList: ResolvedHex[] = [];
    const draftTokens: Record<string, CompanyId[]> = {};
    let sumX = 0;
    let sumY = 0;
    let maxY = -Infinity;

    for (const base of tempWorld.values()) {
      resolvedList.push(resolveHex(base, undefined, undefined, phase, distantAssignments));
      if (base.minorHome) {
        draftTokens[`${base.key}:c`] = [base.minorHome];
      }
      const pt = hexToPixel(base.q, base.r, HEX_RADIUS);
      sumX += pt.x;
      sumY += pt.y;
      maxY = Math.max(maxY, pt.y);
    }

    const coords = getTriHexWorldCoords(
      draftPlacement.anchorQ,
      draftPlacement.anchorR,
      draftPlacement.rotation,
      draftModuleDef.cells.length
    );

    const count = Math.max(1, resolvedList.length);
    return {
      resolvedList,
      draftTokens,
      coords,
      centerX: sumX / count,
      centerY: sumY / count,
      buttonY: maxY + HEX_RADIUS + 20,
    };
  }, [mode, draftModuleDef, draftPlacement, phase, distantAssignments]);

  const { highlightedSegments, highlightedStops } = useMemo(() => {
    const segs = new Map<string, string>();
    const stops = new Map<string, { color: string; skipped?: boolean }>();
    if (mode !== 'revenue' || !activeSolution) {
      return { highlightedSegments: segs, highlightedStops: stops };
    }

    activeSolution.trainRoutes.forEach((tr, tIdx) => {
      if (focusedTrainIndex !== null && focusedTrainIndex !== tIdx) return;
      const color = ROUTE_COLORS[tIdx % ROUTE_COLORS.length];
      for (const sKey of tr.usedSegments) {
        segs.set(sKey, color);
      }
      for (const st of tr.stops) {
        const nKey = `${st.hexKey}:${st.nodeId}`;
        stops.set(nKey, {
          color,
          skipped: st.skipped,
        });
      }
    });

    return { highlightedSegments: segs, highlightedStops: stops };
  }, [mode, activeSolution, focusedTrainIndex]);

  const setView = useCallback((nextPan: { x: number; y: number }, nextZoom: number) => {
    const clampedZoom = Number(clampBoardZoom(nextZoom).toFixed(4));
    viewRef.current = { pan: nextPan, zoom: clampedZoom };
    setPan(nextPan);
    setZoom(clampedZoom);
  }, []);

  const clientToSvgCoords = useCallback((clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const svgPt = pt.matrixTransform(ctm.inverse());
    return { x: svgPt.x, y: svgPt.y };
  }, []);

  const clientToBoardCoords = useCallback(
    (clientX: number, clientY: number) => {
      const svgPt = clientToSvgCoords(clientX, clientY);
      const { pan: curPan, zoom: curZoom } = viewRef.current;
      return {
        x: (svgPt.x - curPan.x) / curZoom,
        y: (svgPt.y - curPan.y) / curZoom,
      };
    },
    [clientToSvgCoords]
  );

  const setDraggingState = useCallback((active: boolean) => {
    if (typeof document === 'undefined') return;
    if (active) {
      document.body.classList.add('is-dragging-board');
      window.getSelection()?.removeAllRanges();
    } else {
      document.body.classList.remove('is-dragging-board');
    }
  }, []);

  useEffect(() => {
    return () => setDraggingState(false);
  }, [setDraggingState]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.ctrlKey
        ? Math.exp(-e.deltaY * 0.01)
        : e.deltaY < 0
          ? 1.1
          : 0.9;
      const focalSvg = clientToSvgCoords(e.clientX, e.clientY);
      const next = computeAnchoredZoom(
        viewRef.current.pan,
        viewRef.current.zoom,
        focalSvg,
        focalSvg,
        viewRef.current.zoom * factor
      );
      viewRef.current = next;
      setPan(next.pan);
      setZoom(next.zoom);
    };
    const preventGesture = (e: Event) => {
      e.preventDefault();
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    svg.addEventListener('gesturestart', preventGesture, { passive: false });
    svg.addEventListener('gesturechange', preventGesture, { passive: false });
    return () => {
      svg.removeEventListener('wheel', onWheel);
      svg.removeEventListener('gesturestart', preventGesture);
      svg.removeEventListener('gesturechange', preventGesture);
    };
  }, [clientToSvgCoords]);

  const startPinchIfTwoPointers = () => {
    if (activePointersRef.current.size !== 2) return;
    const pts = Array.from(activePointersRef.current.entries());
    const [id1, p1] = pts[0];
    const [id2, p2] = pts[1];
    const startDist = Math.max(1, Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY));
    const startFocalSvg = clientToSvgCoords(
      (p1.clientX + p2.clientX) / 2,
      (p1.clientY + p2.clientY) / 2
    );
    pinchRef.current = {
      startDist,
      startFocalSvg,
      origPan: viewRef.current.pan,
      origZoom: viewRef.current.zoom,
    };
    panDragRef.current = null;
    draftDragRef.current = null;
    setDraggingState(true);
    for (const pid of [id1, id2]) {
      try {
        svgRef.current?.setPointerCapture(pid);
      } catch {
        // ignore if pointer is no longer active
      }
    }
  };

  // Pan & pinch-zoom handlers on background SVG
  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    if (activePointersRef.current.size >= 2) {
      if (activePointersRef.current.size === 2) {
        startPinchIfTwoPointers();
      }
      return;
    }
    const startSvg = clientToSvgCoords(e.clientX, e.clientY);
    panDragRef.current = {
      pointerId: e.pointerId,
      startSvgX: startSvg.x,
      startSvgY: startSvg.y,
      origPanX: viewRef.current.pan.x,
      origPanY: viewRef.current.pan.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    }
    if (pinchRef.current && activePointersRef.current.size >= 2) {
      const pts = Array.from(activePointersRef.current.values());
      const p1 = pts[0];
      const p2 = pts[1];
      const currDist = Math.max(1, Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY));
      const currFocalSvg = clientToSvgCoords(
        (p1.clientX + p2.clientX) / 2,
        (p1.clientY + p2.clientY) / 2
      );
      const { startDist, startFocalSvg, origPan, origZoom } = pinchRef.current;
      const next = computeAnchoredZoom(
        origPan,
        origZoom,
        startFocalSvg,
        currFocalSvg,
        origZoom * (currDist / startDist)
      );
      viewRef.current = next;
      setPan(next.pan);
      setZoom(next.zoom);
      suppressNextClickRef.current = Date.now() + 250;
      return;
    }

    const d = panDragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const currSvg = clientToSvgCoords(e.clientX, e.clientY);
    const dx = currSvg.x - d.startSvgX;
    const dy = currSvg.y - d.startSvgY;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
      if (!d.moved) {
        d.moved = true;
        setDraggingState(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore if pointer is no longer active
        }
      }
      const nextPan = { x: d.origPanX + dx, y: d.origPanY + dy };
      viewRef.current = { ...viewRef.current, pan: nextPan };
      setPan(nextPan);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (pinchRef.current) {
      suppressNextClickRef.current = Date.now() + 250;
      if (activePointersRef.current.size === 1) {
        const [remId, remPos] = Array.from(activePointersRef.current.entries())[0];
        const remSvg = clientToSvgCoords(remPos.clientX, remPos.clientY);
        pinchRef.current = null;
        panDragRef.current = {
          pointerId: remId,
          startSvgX: remSvg.x,
          startSvgY: remSvg.y,
          origPanX: viewRef.current.pan.x,
          origPanY: viewRef.current.pan.y,
          moved: true,
        };
      } else if (activePointersRef.current.size === 0) {
        pinchRef.current = null;
        panDragRef.current = null;
        setDraggingState(false);
      }
      return;
    }

    if (panDragRef.current?.pointerId === e.pointerId) {
      if (panDragRef.current.moved) {
        suppressNextClickRef.current = Date.now() + 150;
      }
      panDragRef.current = null;
    }
    if (activePointersRef.current.size === 0) {
      setDraggingState(false);
    }
  };

  // Draft module drag & tap-to-rotate handlers
  const handleDraftPointerDown = (e: React.PointerEvent<SVGGElement>) => {
    if (!draftPlacement) return;
    if (activePointersRef.current.size >= 1) {
      // Second finger landed on draft module: let parent SVG handle two-finger pinch
      return;
    }
    e.stopPropagation();
    activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    const boardPt = clientToBoardCoords(e.clientX, e.clientY);
    const grabHex = pixelToHex(boardPt.x, boardPt.y, HEX_RADIUS);
    draftDragRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      grabOffsetQ: draftPlacement.anchorQ - grabHex.q,
      grabOffsetR: draftPlacement.anchorR - grabHex.r,
      moved: false,
    };
  };

  const handleDraftPointerMove = (e: React.PointerEvent<SVGGElement>) => {
    const dd = draftDragRef.current;
    if (!dd || dd.pointerId !== e.pointerId || !draftPlacement || !onUpdateDraft) return;
    e.stopPropagation();
    activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    const dist = Math.hypot(e.clientX - dd.startClientX, e.clientY - dd.startClientY);
    if (dist > 8) {
      if (!dd.moved) {
        dd.moved = true;
        setDraggingState(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
    }
    if (dd.moved) {
      const boardPt = clientToBoardCoords(e.clientX, e.clientY);
      const currHex = pixelToHex(boardPt.x, boardPt.y, HEX_RADIUS);
      const nextQ = currHex.q + dd.grabOffsetQ;
      const nextR = currHex.r + dd.grabOffsetR;
      if (nextQ !== draftPlacement.anchorQ || nextR !== draftPlacement.anchorR) {
        onUpdateDraft({
          ...draftPlacement,
          anchorQ: nextQ,
          anchorR: nextR,
        });
      }
    }
  };

  const handleDraftPointerUp = (e: React.PointerEvent<SVGGElement>) => {
    activePointersRef.current.delete(e.pointerId);
    const dd = draftDragRef.current;
    if (!dd || dd.pointerId !== e.pointerId) return;
    e.stopPropagation();
    if (!dd.moved && draftPlacement && onUpdateDraft) {
      onUpdateDraft({
        ...draftPlacement,
        rotation: (draftPlacement.rotation + 1) % 6,
      });
    }
    draftDragRef.current = null;
    if (activePointersRef.current.size === 0) {
      setDraggingState(false);
    }
  };

  const resetView = () => {
    if (hexList.length === 0) {
      setView({ x: 0, y: 0 }, 1);
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const h of hexList) {
      if (h.base.moduleId === 'FILLER') continue;
      const pt = hexToPixel(h.base.q, h.base.r, HEX_RADIUS);
      minX = Math.min(minX, pt.x);
      maxX = Math.max(maxX, pt.x);
      minY = Math.min(minY, pt.y);
      maxY = Math.max(maxY, pt.y);
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    setView({ x: -cx * 0.9, y: -cy * 0.9 }, 0.9);
  };

  const adjustZoomCenter = (delta: number) => {
    const next = computeAnchoredZoom(
      viewRef.current.pan,
      viewRef.current.zoom,
      { x: 0, y: 0 },
      { x: 0, y: 0 },
      Number((viewRef.current.zoom + delta).toFixed(2))
    );
    viewRef.current = next;
    setPan(next.pan);
    setZoom(next.zoom);
  };

  return (
    <div className="board-container">
      <svg
        ref={svgRef}
        className="board-svg"
        viewBox="-450 -320 900 640"
        onDragStart={(e) => e.preventDefault()}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClickCapture={(e) => {
          if (Date.now() < suppressNextClickRef.current) {
            e.stopPropagation();
          }
        }}
      >
        <defs>
          <pattern id="grid-dots" width="40" height="40" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.2" fill="#334155" />
          </pattern>
          <pattern id="black-border-pattern" width="12" height="12" patternUnits="userSpaceOnUse">
            <rect width="12" height="12" fill="#18181b" />
            <rect x="0" y="0" width="2" height="12" fill="#d6cbb8" opacity="0.7" />
            <rect x="5" y="0" width="1.5" height="6" fill="#d6cbb8" opacity="0.65" />
            <rect x="8" y="6" width="2" height="6" fill="#d6cbb8" opacity="0.55" />
          </pattern>
          <clipPath id="hex-tile-clip">
            <polygon
              points={hexVertices(0, 0, HEX_RADIUS)
                .map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`)
                .join(' ')}
            />
          </clipPath>
        </defs>
        <rect x="-3000" y="-3000" width="6000" height="6000" fill="url(#grid-dots)" />

        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {hexList.length === 0 && !draftPreview && (
            <text x={0} y={0} textAnchor="middle" fill="#94a3b8" fontSize={15} fontWeight={600}>
              カタログからモジュールをクリックして配置するか、サンプルを読み込んでください
            </text>
          )}

          {/* Placed Hexes */}
          {hexList.map((hex) => {
            const pt = hexToPixel(hex.base.q, hex.base.r, HEX_RADIUS);
            const isDraftCapitalTarget =
              mode === 'map' && capitalModeActive && draftCapitalHexKey === hex.base.key;
            const isEligibleCapital =
              mode === 'map' &&
              capitalModeActive &&
              Boolean(eligibleCapitalHexKeys?.has(hex.base.key));

            const isDraftTileTarget = mode === 'play' && draftTile?.hexKey === hex.base.key;

            const displayHex: ResolvedHex = isDraftCapitalTarget
              ? {
                  ...hex,
                  nodes: hex.nodes.map((nd) =>
                    nd.kind === 'city' ? { ...nd, isCapital: true } : nd
                  ),
                }
              : isDraftTileTarget && draftTile
                ? resolveHex(
                    hex.base,
                    { tileId: draftTile.tileId, rotation: draftTile.rotation },
                    hex.override,
                    phase,
                    distantAssignments
                  )
                : hex;

            return (
              <g key={hex.base.key}>
                <HexTileGraphic
                  hex={displayHex}
                  cx={pt.x}
                  cy={pt.y}
                  radius={HEX_RADIUS}
                  tokensMap={tokensMap}
                  selected={mode !== 'map' && !isDraftTileTarget && selectedHexKey === hex.base.key}
                  highlightedSegments={highlightedSegments}
                  highlightedStops={highlightedStops}
                  onClick={() => {
                    if (panDragRef.current?.moved) return;
                    if (mode === 'map') {
                      if (capitalModeActive && isEligibleCapital) {
                        onPickCapitalHex?.(hex.base.key);
                      }
                      return;
                    }
                    if (isDraftTileTarget) {
                      onRotateDraftTile?.();
                      return;
                    }
                    onSelectHex(hex.base.key);
                  }}
                />
                {isDraftTileTarget && (
                  <polygon
                    points={hexVertices(pt.x, pt.y, HEX_RADIUS - 2)
                      .map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`)
                      .join(' ')}
                    fill={
                      draftTileValidation?.valid !== false
                        ? 'rgba(34, 197, 94, 0.14)'
                        : 'rgba(239, 68, 68, 0.18)'
                    }
                    stroke={draftTileValidation?.valid !== false ? '#22c55e' : '#ef4444'}
                    strokeWidth={3.2}
                    strokeDasharray={draftTileValidation?.valid !== false ? undefined : '6 3'}
                    pointerEvents="none"
                  />
                )}
                {isEligibleCapital && !isDraftCapitalTarget && (
                  <polygon
                    points={hexVertices(pt.x, pt.y, HEX_RADIUS - 2.5)
                      .map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`)
                      .join(' ')}
                    fill="rgba(250, 204, 21, 0.16)"
                    stroke="#facc15"
                    strokeWidth={2.5}
                    strokeDasharray="5 3"
                    pointerEvents="none"
                  />
                )}
                {isDraftCapitalTarget && (
                  <polygon
                    points={hexVertices(pt.x, pt.y, HEX_RADIUS - 2)
                      .map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`)
                      .join(' ')}
                    fill="rgba(34, 197, 94, 0.14)"
                    stroke="#22c55e"
                    strokeWidth={3.2}
                    pointerEvents="none"
                  />
                )}
              </g>
            );
          })}

          {/* Distant Destination Revenue Badges (between hexes) */}
          {distantBadges.map((db) => {
            const phaseCircles = [
              { phaseId: 'yellow', x: -24, fill: '#facc15', val: db.tile.values.yellow },
              { phaseId: 'green', x: -8, fill: '#86efac', val: db.tile.values.green },
              { phaseId: 'purple', x: 8, fill: '#d8b4fe', val: db.tile.values.purple },
              { phaseId: 'gray', x: 24, fill: '#e2e8f0', val: db.tile.values.gray },
            ].sort((a, b) => {
              if (mode !== 'revenue') return 0;
              return (a.phaseId === phase ? 1 : 0) - (b.phaseId === phase ? 1 : 0);
            });

            return (
              <g
                key={`dd-${db.instanceId}`}
                transform={`translate(${db.x.toFixed(1)}, ${db.y.toFixed(1)}) rotate(${db.angleDeg.toFixed(1)})`}
                pointerEvents="none"
              >
                <rect
                  x={-35}
                  y={-11}
                  width={70}
                  height={22}
                  rx={11}
                  fill="#dc2626"
                  stroke="#0f172a"
                  strokeWidth={1.3}
                />
                {phaseCircles.map((c) => {
                  const isActivePhase = mode === 'revenue' && c.phaseId === phase;
                  const isDimmed = mode === 'revenue' && c.phaseId !== phase;
                  return (
                    <g
                      key={c.phaseId}
                      transform={`translate(${c.x}, 0)`}
                      opacity={isDimmed ? 0.42 : 1}
                    >
                      {isActivePhase && (
                        <circle
                          r={10.8}
                          fill="none"
                          stroke="#ffffff"
                          strokeWidth={2.2}
                        />
                      )}
                      <circle
                        r={isActivePhase ? 9.2 : 7.5}
                        fill={c.fill}
                        stroke="#0f172a"
                        strokeWidth={isActivePhase ? 1.8 : 1.1}
                      />
                      <text
                        y={isActivePhase ? 3.2 : 2.8}
                        textAnchor="middle"
                        fontSize={
                          isActivePhase
                            ? c.val >= 100
                              ? 7.8
                              : 9
                            : c.val >= 100
                              ? 6.8
                              : 7.8
                        }
                        fontWeight={900}
                        fill="#0f172a"
                      >
                        {c.val}
                      </text>
                    </g>
                  );
                })}
              </g>
            );
          })}

          {/* Module Numbers at Each Tri-Hex Center (Map Building mode only) */}
          {mode === 'map' &&
            moduleCenters.map((mc) => (
              <text
                key={`mod-lbl-${mc.instanceId}`}
                x={mc.x.toFixed(1)}
                y={(mc.y + 6.5).toFixed(1)}
                textAnchor="middle"
                fontSize={19}
                fontWeight={900}
                fill="rgba(30, 41, 59, 0.62)"
                stroke="rgba(248, 250, 252, 0.72)"
                strokeWidth={3.2}
                paintOrder="stroke"
                pointerEvents="none"
              >
                {mc.code.replace(/^#/, '')}
              </text>
            ))}

          {/* Interactive Draft Tri-Hex Module (Drag to Move, Tap to Rotate, Confirm beside module) */}
          {mode === 'map' && draftModuleDef && draftPlacement && draftPreview && (
            <g>
              <g
                style={{ cursor: 'grab' }}
                opacity={0.94}
                onPointerDown={handleDraftPointerDown}
                onPointerMove={handleDraftPointerMove}
                onPointerUp={handleDraftPointerUp}
                onPointerCancel={handleDraftPointerUp}
              >
                {draftPreview.resolvedList.map((dHex) => {
                  const pt = hexToPixel(dHex.base.q, dHex.base.r, HEX_RADIUS);
                  return (
                    <HexTileGraphic
                      key={`draft-${dHex.base.key}`}
                      hex={dHex}
                      cx={pt.x}
                      cy={pt.y}
                      radius={HEX_RADIUS}
                      tokensMap={draftPreview.draftTokens}
                    />
                  );
                })}

                {/* Validation Highlight Outline */}
                {draftPreview.coords.map((c) => {
                  const pt = hexToPixel(c.q, c.r, HEX_RADIUS);
                  const verts = hexVertices(pt.x, pt.y, HEX_RADIUS - 1.5);
                  const poly = verts.map((v) => `${v.x.toFixed(1)},${v.y.toFixed(1)}`).join(' ');
                  const ok = draftValidation?.valid ?? false;
                  return (
                    <polygon
                      key={`draft-ring-${hexKey(c.q, c.r)}`}
                      points={poly}
                      fill={ok ? 'rgba(34, 197, 94, 0.14)' : 'rgba(239, 68, 68, 0.2)'}
                      stroke={ok ? '#22c55e' : '#ef4444'}
                      strokeWidth={3.2}
                      strokeDasharray={ok ? undefined : '6 3'}
                    />
                  );
                })}

                {/* Draft Center Number */}
                <text
                  x={draftPreview.centerX.toFixed(1)}
                  y={(draftPreview.centerY + 6.5).toFixed(1)}
                  textAnchor="middle"
                  fontSize={19}
                  fontWeight={900}
                  fill="#0f172a"
                  stroke="#ffffff"
                  strokeWidth={3.2}
                  paintOrder="stroke"
                  pointerEvents="none"
                >
                  {draftModuleDef.code.replace(/^#/, '')}
                </text>
              </g>

              {/* Confirm & Cancel Floating Action Buttons right beside the draft module */}
              <g
                transform={`translate(${draftPreview.centerX.toFixed(1)}, ${draftPreview.buttonY.toFixed(1)})`}
                onPointerDown={(e) => e.stopPropagation()}
              >
                {!draftValidation?.valid && (
                  <g transform="translate(0, -24)" pointerEvents="none">
                    <rect x={-78} y={-10} width={156} height={20} rx={6} fill="rgba(127, 29, 29, 0.92)" />
                    <text y={3.5} textAnchor="middle" fontSize={10} fontWeight={700} fill="#fecaca">
                      {draftValidation?.reason?.includes('重複')
                        ? '既存タイルと重複しています'
                        : draftValidation?.reason?.includes('黒枠')
                          ? '黒枠の辺には隣接できません'
                          : 'この位置には配置できません'}
                    </text>
                  </g>
                )}

                {/* Confirm Button */}
                <g
                  transform="translate(-18, 0)"
                  style={{ cursor: draftValidation?.valid ? 'pointer' : 'not-allowed' }}
                  opacity={draftValidation?.valid ? 1 : 0.45}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (draftValidation?.valid) onCommitDraft?.();
                  }}
                >
                  <rect
                    x={-40}
                    y={-16}
                    width={80}
                    height={32}
                    rx={10}
                    fill={draftValidation?.valid ? '#16a34a' : '#475569'}
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                  <text y={4.5} textAnchor="middle" fontSize={13} fontWeight={800} fill="#ffffff">
                    決定 ✓
                  </text>
                </g>

                {/* Cancel Button */}
                <g
                  transform="translate(42, 0)"
                  style={{ cursor: 'pointer' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCancelDraft?.();
                  }}
                >
                  <rect
                    x={-16}
                    y={-16}
                    width={32}
                    height={32}
                    rx={10}
                    fill="#334155"
                    stroke="#cbd5e1"
                    strokeWidth={1.6}
                  />
                  <text y={5} textAnchor="middle" fontSize={14} fontWeight={800} fill="#f8fafc">
                    ✕
                  </text>
                </g>
              </g>
            </g>
          )}

          {/* Confirm & Cancel Buttons for Draft Capital Placement */}
          {mode === 'map' &&
            capitalModeActive &&
            draftCapitalHexKey &&
            (() => {
              const targetHex = resolvedHexes.get(draftCapitalHexKey);
              if (!targetHex) return null;
              const pt = hexToPixel(targetHex.base.q, targetHex.base.r, HEX_RADIUS);
              return (
                <g
                  transform={`translate(${pt.x.toFixed(1)}, ${(pt.y + HEX_RADIUS + 20).toFixed(1)})`}
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  <g
                    transform="translate(-18, 0)"
                    style={{ cursor: 'pointer' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCommitCapital?.();
                    }}
                  >
                    <rect
                      x={-40}
                      y={-16}
                      width={80}
                      height={32}
                      rx={10}
                      fill="#16a34a"
                      stroke="#ffffff"
                      strokeWidth={2}
                    />
                    <text y={4.5} textAnchor="middle" fontSize={13} fontWeight={800} fill="#ffffff">
                      決定 ✓
                    </text>
                  </g>
                  <g
                    transform="translate(42, 0)"
                    style={{ cursor: 'pointer' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCancelCapital?.();
                    }}
                  >
                    <rect
                      x={-16}
                      y={-16}
                      width={32}
                      height={32}
                      rx={10}
                      fill="#334155"
                      stroke="#cbd5e1"
                      strokeWidth={1.6}
                    />
                    <text y={5} textAnchor="middle" fontSize={14} fontWeight={800} fill="#f8fafc">
                      ✕
                    </text>
                  </g>
                </g>
              );
            })()}

          {/* Confirm & Cancel Buttons for Draft Track Tile Placement */}
          {mode === 'play' &&
            draftTile &&
            (() => {
              const targetHex = resolvedHexes.get(draftTile.hexKey);
              if (!targetHex) return null;
              const pt = hexToPixel(targetHex.base.q, targetHex.base.r, HEX_RADIUS);
              const isOk = draftTileValidation?.valid ?? true;
              return (
                <g
                  transform={`translate(${pt.x.toFixed(1)}, ${(pt.y + HEX_RADIUS + 20).toFixed(1)})`}
                  onPointerDown={(e) => e.stopPropagation()}
                >
                  {!isOk && (
                    <g transform="translate(0, -24)" pointerEvents="none">
                      <rect x={-76} y={-10} width={152} height={20} rx={6} fill="rgba(127, 29, 29, 0.92)" />
                      <text y={3.5} textAnchor="middle" fontSize={10} fontWeight={700} fill="#fecaca">
                        この向き・タイルは配置不可
                      </text>
                    </g>
                  )}
                  <g
                    transform="translate(-18, 0)"
                    style={{ cursor: isOk ? 'pointer' : 'not-allowed' }}
                    opacity={isOk ? 1 : 0.45}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isOk) onCommitDraftTile?.();
                    }}
                  >
                    <rect
                      x={-40}
                      y={-16}
                      width={80}
                      height={32}
                      rx={10}
                      fill={isOk ? '#16a34a' : '#475569'}
                      stroke="#ffffff"
                      strokeWidth={2}
                    />
                    <text y={4.5} textAnchor="middle" fontSize={13} fontWeight={800} fill="#ffffff">
                      決定 ✓
                    </text>
                  </g>
                  <g
                    transform="translate(42, 0)"
                    style={{ cursor: 'pointer' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCancelDraftTile?.();
                    }}
                  >
                    <rect
                      x={-16}
                      y={-16}
                      width={32}
                      height={32}
                      rx={10}
                      fill="#334155"
                      stroke="#cbd5e1"
                      strokeWidth={1.6}
                    />
                    <text y={5} textAnchor="middle" fontSize={14} fontWeight={800} fill="#f8fafc">
                      ✕
                    </text>
                  </g>
                </g>
              );
            })()}
        </g>
      </svg>

      <div className="board-controls">
        <button
          type="button"
          className="zoom-btn"
          onClick={() => adjustZoomCenter(0.2)}
          aria-label="拡大"
        >
          +
        </button>
        <button
          type="button"
          className="zoom-btn"
          onClick={() => adjustZoomCenter(-0.2)}
          aria-label="縮小"
        >
          −
        </button>
        <button type="button" className="zoom-btn zoom-btn-text" onClick={resetView} aria-label="中央">
          中央
        </button>
      </div>
    </div>
  );
};
