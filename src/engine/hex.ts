export interface AxialCoord {
  q: number;
  r: number;
}

export type HexKey = string;

export function hexKey(q: number, r: number): HexKey {
  return `${q},${r}`;
}

export function parseHexKey(key: HexKey): AxialCoord {
  const [qStr, rStr] = key.split(',');
  return { q: Number(qStr), r: Number(rStr) };
}

/**
 * Edge indices for POINTY-TOP hexes (clockwise starting from NE):
 * 0: NE (+1, -1)
 * 1: E  (+1,  0)
 * 2: SE ( 0, +1)
 * 3: SW (-1, +1)
 * 4: W  (-1,  0)
 * 5: NW ( 0, -1)
 */
export const EDGE_DIRECTIONS: readonly AxialCoord[] = [
  { q: 1, r: -1 }, // 0: NE
  { q: 1, r: 0 },  // 1: E
  { q: 0, r: 1 },  // 2: SE
  { q: -1, r: 1 }, // 3: SW
  { q: -1, r: 0 }, // 4: W
  { q: 0, r: -1 }, // 5: NW
] as const;

export const EDGE_LABELS = ['NE', 'E', 'SE', 'SW', 'W', 'NW'] as const;

export function neighborCoord(q: number, r: number, edge: number): AxialCoord {
  const dir = EDGE_DIRECTIONS[((edge % 6) + 6) % 6];
  return { q: q + dir.q, r: r + dir.r };
}

export function oppositeEdge(edge: number): number {
  return (((edge + 3) % 6) + 6) % 6;
}

/**
 * Rotate axial coordinate clockwise by `steps` * 60 degrees around origin (0, 0).
 */
export function rotateAxialCW(q: number, r: number, steps: number): AxialCoord {
  const norm = ((steps % 6) + 6) % 6;
  let cq = q;
  let cr = r;
  for (let i = 0; i < norm; i++) {
    const nextQ = -cr;
    const nextR = cq + cr;
    cq = nextQ;
    cr = nextR;
  }
  return { q: cq, r: cr };
}

export function rotateEdgeCW(edge: number, steps: number): number {
  return (((edge + steps) % 6) + 6) % 6;
}

export function hexDistance(a: AxialCoord, b: AxialCoord): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  const ds = -a.q - a.r - (-b.q - b.r);
  return (Math.abs(dq) + Math.abs(dr) + Math.abs(ds)) / 2;
}

/**
 * Convert POINTY-TOP axial coordinates to 2D SVG pixel center.
 */
export function hexToPixel(q: number, r: number, radius: number): { x: number; y: number } {
  const x = radius * Math.sqrt(3) * (q + r / 2);
  const y = radius * 1.5 * r;
  return { x, y };
}

/**
 * Convert 2D SVG pixel coordinate to nearest POINTY-TOP axial hex coordinate.
 */
export function pixelToHex(x: number, y: number, radius: number): AxialCoord {
  const qf = ((Math.sqrt(3) / 3) * x - y / 3) / radius;
  const rf = ((2 / 3) * y) / radius;
  const sf = -qf - rf;

  let rq = Math.round(qf);
  let rr = Math.round(rf);
  const rs = Math.round(sf);

  const dq = Math.abs(rq - qf);
  const dr = Math.abs(rr - rf);
  const ds = Math.abs(rs - sf);

  if (dq > dr && dq > ds) {
    rq = -rr - rs;
  } else if (dr > ds) {
    rr = -rq - rs;
  }
  return { q: rq === 0 ? 0 : rq, r: rr === 0 ? 0 : rr };
}

/**
 * Get the 6 vertices of a POINTY-TOP hex centered at (cx, cy).
 * Vertex 0 is Top (-90°), Vertex 1 is Top-Right (-30°), so Edge 0 (v0->v1) is NE.
 */
export function hexVertices(cx: number, cy: number, radius: number): { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < 6; i++) {
    const angleRad = ((-90 + 60 * i) * Math.PI) / 180;
    pts.push({
      x: cx + radius * Math.cos(angleRad),
      y: cy + radius * Math.sin(angleRad),
    });
  }
  return pts;
}

/**
 * Midpoint of edge `e` (0..5) relative to hex center (0, 0) with radius `R` (POINTY-TOP).
 * Edge 0 = NE (-60°), Edge 1 = E (0°), Edge 2 = SE (+60°), Edge 3 = SW (+120°), Edge 4 = W (180°), Edge 5 = NW (-120°).
 */
export function edgeMidpoint(edge: number, radius: number): { x: number; y: number } {
  const angleRad = ((-60 + 60 * (((edge % 6) + 6) % 6)) * Math.PI) / 180;
  const apothem = (radius * Math.sqrt(3)) / 2;
  return {
    x: apothem * Math.cos(angleRad),
    y: apothem * Math.sin(angleRad),
  };
}

/**
 * Physical Tri-Hex canonical offsets (at rotation = 0) in POINTY-TOP orientation
 * (upright triangle ▲ matching tile numbers read horizontally):
 *  slot 0: ( 0, 0) - Top
 *  slot 1: ( 0, 1) - Bottom-Right
 *  slot 2: (-1, 1) - Bottom-Left
 */
export const CANONICAL_TRIHEX_OFFSETS: readonly AxialCoord[] = [
  { q: 0, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
] as const;

export const CANONICAL_DIHEX_OFFSETS: readonly AxialCoord[] = [
  { q: 0, r: 0 },
  { q: 1, r: 0 },
] as const;

export function getTriHexWorldCoords(
  anchorQ: number,
  anchorR: number,
  rotation: number,
  cellCount = 3
): AxialCoord[] {
  const offsets = cellCount === 2 ? CANONICAL_DIHEX_OFFSETS : CANONICAL_TRIHEX_OFFSETS;
  return offsets.map((offset) => {
    const rot = rotateAxialCW(offset.q, offset.r, rotation);
    return { q: anchorQ + rot.q, r: anchorR + rot.r };
  });
}

/**
 * Canonical edge-link key between two adjacent hexes (order-independent).
 */
export function edgeLinkKey(q1: number, r1: number, edge1: number): string {
  const n = neighborCoord(q1, r1, edge1);
  const k1 = hexKey(q1, r1);
  const k2 = hexKey(n.q, n.r);
  return k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
}

export const MIN_BOARD_ZOOM = 0.4;
export const MAX_BOARD_ZOOM = 2.4;

export function clampBoardZoom(zoom: number): number {
  return Math.min(MAX_BOARD_ZOOM, Math.max(MIN_BOARD_ZOOM, zoom));
}

/**
 * Compute updated `{ pan, zoom }` after zooming to `targetZoom`.
 * Keeps the board point originally under `startFocalSvg` anchored at `currentFocalSvg`
 * (supporting both anchored wheel/button zoom and combined two-finger pinch + pan).
 */
export function computeAnchoredZoom(
  origPan: { x: number; y: number },
  origZoom: number,
  startFocalSvg: { x: number; y: number },
  currentFocalSvg: { x: number; y: number },
  targetZoom: number
): { pan: { x: number; y: number }; zoom: number } {
  const safeOrigZoom = origZoom > 0 ? origZoom : 1;
  const nextZoom = Number(clampBoardZoom(targetZoom).toFixed(4));
  const worldX = (startFocalSvg.x - origPan.x) / safeOrigZoom;
  const worldY = (startFocalSvg.y - origPan.y) / safeOrigZoom;
  return {
    zoom: nextZoom,
    pan: {
      x: Number((currentFocalSvg.x - worldX * nextZoom).toFixed(2)),
      y: Number((currentFocalSvg.y - worldY * nextZoom).toFixed(2)),
    },
  };
}

/**
 * Build an SVG path between two port midpoints using true circular arcs
 * perpendicular to both hex edges (R=0.5*r for 60° quick curves, R=1.5*r for 120° slow curves).
 */
export function buildPortArcPath(
  edgeA: number,
  edgeB: number,
  pA: { x: number; y: number },
  pB: { x: number; y: number },
  radius: number
): string {
  const diff = (((edgeB - edgeA) % 6) + 6) % 6;
  if (diff === 0 || diff === 3) {
    return `M ${pA.x.toFixed(1)} ${pA.y.toFixed(1)} L ${pB.x.toFixed(1)} ${pB.y.toFixed(1)}`;
  }
  const arcR = (diff === 1 || diff === 5 ? radius * 0.5 : radius * 1.5).toFixed(1);
  const sweep = diff === 1 || diff === 2 ? 0 : 1;
  return `M ${pA.x.toFixed(1)} ${pA.y.toFixed(1)} A ${arcR} ${arcR} 0 0 ${sweep} ${pB.x.toFixed(1)} ${pB.y.toFixed(1)}`;
}
