import {
  type AxialCoord,
  getTriHexWorldCoords,
  hexKey,
  neighborCoord,
  oppositeEdge,
  parseHexKey,
  rotateEdgeCW,
} from './hex';
import type {
  CompanyId,
  GameMode,
  MinorId,
  PlacedTriHex,
  TileColor,
  TrackSegmentDef,
  TriHexCellDef,
  TriHexModuleDef,
} from '../types/game';

export interface WorldHexBase {
  key: string;
  q: number;
  r: number;
  instanceId: string;
  moduleId: string;
  slotIndex: 0 | 1 | 2;
  rotation: number;
  terrain: TriHexCellDef['terrain'];
  terrainCost: number;
  feature: TriHexCellDef['feature'];
  citySlots: number;
  value: TriHexCellDef['value'];
  usesDistantCard?: boolean;
  label?: string;
  minorHome?: TriHexCellDef['minorHome'];
  blackBorderEdges: number[];
  printedNodes: NonNullable<TriHexCellDef['printedNodes']>;
  printedSegments: TrackSegmentDef[];
  preprintedColor?: TileColor;
}

export interface PlacementValidation {
  valid: boolean;
  reason?: string;
  sharedEdges: number;
  coords: AxialCoord[];
}

export interface ValidPlacementCandidate {
  anchorQ: number;
  anchorR: number;
  rotation: number;
  sharedEdges: number;
}

function rotateSegment(seg: TrackSegmentDef, rotation: number): TrackSegmentDef {
  return {
    a: seg.a.type === 'port' ? { type: 'port', edge: rotateEdgeCW(seg.a.edge, rotation) } : seg.a,
    b: seg.b.type === 'port' ? { type: 'port', edge: rotateEdgeCW(seg.b.edge, rotation) } : seg.b,
  };
}

function rotateNodePoint(
  nd: NonNullable<TriHexCellDef['printedNodes']>[number],
  rotation: number
): NonNullable<TriHexCellDef['printedNodes']>[number] {
  const rad = (rotation * 60 * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    ...nd,
    x: Number((nd.x * cos - nd.y * sin).toFixed(3)),
    y: Number((nd.x * sin + nd.y * cos).toFixed(3)),
  };
}

function createFillerHex(q: number, r: number): WorldHexBase {
  const key = hexKey(q, r);
  return {
    key,
    q,
    r,
    instanceId: `filler-${key}`,
    moduleId: 'FILLER',
    slotIndex: 0,
    rotation: 0,
    terrain: 'plain',
    terrainCost: 0,
    feature: 'none',
    citySlots: 0,
    value: 0,
    blackBorderEdges: [],
    printedNodes: [],
    printedSegments: [],
  };
}

export function buildWorldHexMap(
  placedModules: readonly PlacedTriHex[],
  moduleCatalog: readonly TriHexModuleDef[],
  fillerPlainKeys: readonly string[] = []
): Map<string, WorldHexBase> {
  const byId = new Map(moduleCatalog.map((m) => [m.id, m]));
  const world = new Map<string, WorldHexBase>();

  for (const placed of placedModules) {
    const mod = byId.get(placed.moduleId);
    if (!mod) continue;
    const coords = getTriHexWorldCoords(
      placed.anchorQ,
      placed.anchorR,
      placed.rotation,
      mod.cells.length
    );
    for (let i = 0; i < mod.cells.length; i++) {
      const cell = mod.cells[i];
      const coord = coords[i];
      const key = hexKey(coord.q, coord.r);
      world.set(key, {
        key,
        q: coord.q,
        r: coord.r,
        instanceId: placed.instanceId,
        moduleId: placed.moduleId,
        slotIndex: cell.slotIndex,
        rotation: placed.rotation,
        terrain: cell.terrain,
        terrainCost: cell.terrainCost,
        feature: cell.feature,
        citySlots: cell.citySlots,
        value: cell.value,
        usesDistantCard: cell.usesDistantCard,
        label: cell.label,
        minorHome: cell.minorHome,
        blackBorderEdges: cell.blackBorderEdges.map((e) => rotateEdgeCW(e, placed.rotation)),
        printedNodes: cell.printedNodes
          ? cell.printedNodes.map((nd) => rotateNodePoint(nd, placed.rotation))
          : [],
        printedSegments: cell.printedSegments
          ? cell.printedSegments.map((s) => rotateSegment(s, placed.rotation))
          : [],
        preprintedColor: cell.preprintedColor,
      });
    }
  }

  for (const fKey of fillerPlainKeys) {
    if (!world.has(fKey)) {
      const { q, r } = parseHexKey(fKey);
      world.set(fKey, createFillerHex(q, r));
    }
  }

  return world;
}

export function validateTriHexPlacement(
  worldMap: Map<string, WorldHexBase>,
  moduleDef: TriHexModuleDef,
  anchorQ: number,
  anchorR: number,
  rotation: number,
  options?: { requireThreeEdges?: boolean }
): PlacementValidation {
  const requireThreeEdges = options?.requireThreeEdges ?? true;
  const coords = getTriHexWorldCoords(anchorQ, anchorR, rotation, moduleDef.cells.length);
  const newKeys = new Set(coords.map((c) => hexKey(c.q, c.r)));

  for (const coord of coords) {
    if (worldMap.has(hexKey(coord.q, coord.r))) {
      return {
        valid: false,
        reason: '既存のマップヘクスと重複しています。',
        sharedEdges: 0,
        coords,
      };
    }
  }

  if (worldMap.size === 0) {
    return { valid: true, sharedEdges: 0, coords };
  }

  let sharedEdges = 0;

  for (let i = 0; i < moduleDef.cells.length; i++) {
    const coord = coords[i];
    const cell = moduleDef.cells[i];
    const rotatedBorders = new Set(cell.blackBorderEdges.map((e) => rotateEdgeCW(e, rotation)));

    for (let edge = 0; edge < 6; edge++) {
      const nb = neighborCoord(coord.q, coord.r, edge);
      const nbKey = hexKey(nb.q, nb.r);
      if (newKeys.has(nbKey)) continue;

      const existingNb = worldMap.get(nbKey);
      if (!existingNb) continue;

      // RLA Rule: No tile may share an edge with a Black Border hex
      if (cell.terrain === 'blackBorder' || existingNb.terrain === 'blackBorder') {
        return {
          valid: false,
          reason: '黒枠ヘクス（Black Border）の辺には他のモジュールを隣接できません。',
          sharedEdges,
          coords,
        };
      }

      const opp = oppositeEdge(edge);
      if (rotatedBorders.has(edge) || existingNb.blackBorderEdges.includes(opp)) {
        return {
          valid: false,
          reason: '黒枠（境界線）の辺には隣接配置できません。',
          sharedEdges,
          coords,
        };
      }

      sharedEdges++;
    }
  }

  if (requireThreeEdges && sharedEdges < 3) {
    return {
      valid: false,
      reason: `既存マップと3辺以上接する必要があります（現在 ${sharedEdges} 辺）。`,
      sharedEdges,
      coords,
    };
  }

  return { valid: true, sharedEdges, coords };
}

export function findValidPlacements(
  placedModules: readonly PlacedTriHex[],
  moduleCatalog: readonly TriHexModuleDef[],
  candidateModule: TriHexModuleDef,
  options?: { requireThreeEdges?: boolean }
): ValidPlacementCandidate[] {
  const worldMap = buildWorldHexMap(placedModules, moduleCatalog);
  if (worldMap.size === 0) {
    return [0, 1, 2, 3, 4, 5].map((rotation) => ({
      anchorQ: 0,
      anchorR: 0,
      rotation,
      sharedEdges: 0,
    }));
  }

  const frontier = new Map<string, AxialCoord>();
  for (const hex of worldMap.values()) {
    if (hex.terrain === 'blackBorder') continue;
    for (let e = 0; e < 6; e++) {
      const nb = neighborCoord(hex.q, hex.r, e);
      const k = hexKey(nb.q, nb.r);
      if (!worldMap.has(k)) {
        frontier.set(k, nb);
      }
    }
  }

  const seen = new Set<string>();
  const results: ValidPlacementCandidate[] = [];

  for (let rotation = 0; rotation < 6; rotation++) {
    const relCoords = getTriHexWorldCoords(0, 0, rotation, candidateModule.cells.length);
    for (const fHex of frontier.values()) {
      for (let slot = 0; slot < candidateModule.cells.length; slot++) {
        if (candidateModule.cells[slot].terrain === 'blackBorder') continue;

        const anchorQ = fHex.q - relCoords[slot].q;
        const anchorR = fHex.r - relCoords[slot].r;
        const pKey = `${anchorQ},${anchorR},${rotation}`;
        if (seen.has(pKey)) continue;
        seen.add(pKey);

        const check = validateTriHexPlacement(
          worldMap,
          candidateModule,
          anchorQ,
          anchorR,
          rotation,
          options
        );
        if (check.valid) {
          results.push({
            anchorQ,
            anchorR,
            rotation,
            sharedEdges: check.sharedEdges,
          });
        }
      }
    }
  }

  results.sort((a, b) => b.sharedEdges - a.sharedEdges);
  return results;
}

export const SHORT_GAME_SINGLE_REDUCED_IDS = ['M12', 'M13', 'M14'] as const;
export const SHORT_GAME_FIXED_EXCLUDED_IDS = ['M26'] as const;
export const LONG_GAME_MINOR_LIMIT = 12;
export const SHORT_GAME_MINOR_LIMIT = 8;

export function getMinorPlacementLimit(gameMode: GameMode): number {
  return gameMode === 'short' ? SHORT_GAME_MINOR_LIMIT : LONG_GAME_MINOR_LIMIT;
}

export function getMinorCompanyKey(mod: TriHexModuleDef): string {
  return mod.minorGroup ?? mod.id;
}

export function countPlacedMinorModules(
  placedModules: readonly PlacedTriHex[],
  moduleCatalog: readonly TriHexModuleDef[]
): number {
  const byId = new Map(moduleCatalog.map((m) => [m.id, m]));
  const placedGroups = new Set<string>();
  for (const p of placedModules) {
    const mod = byId.get(p.moduleId);
    if (mod?.category === 'minor') {
      placedGroups.add(getMinorCompanyKey(mod));
    }
  }
  return placedGroups.size;
}

export function getEffectiveModuleQuantity(
  mod: TriHexModuleDef,
  gameMode: GameMode
): number {
  if (gameMode === 'long') return mod.quantity;
  if ((SHORT_GAME_FIXED_EXCLUDED_IDS as readonly string[]).includes(mod.id)) return 0;
  if ((SHORT_GAME_SINGLE_REDUCED_IDS as readonly string[]).includes(mod.id)) {
    return Math.max(0, mod.quantity - 1);
  }
  return mod.quantity;
}

export function getTotalPhysicalTarget(
  moduleCatalog: readonly TriHexModuleDef[],
  gameMode: GameMode
): number {
  const minorGroups = new Set<string>();
  let otherTotal = 0;
  for (const m of moduleCatalog) {
    if (m.isCustom) continue;
    const qty = getEffectiveModuleQuantity(m, gameMode);
    if (m.category === 'minor') {
      if (qty > 0) minorGroups.add(getMinorCompanyKey(m));
    } else {
      otherTotal += qty;
    }
  }
  return Math.min(minorGroups.size, getMinorPlacementLimit(gameMode)) + otherTotal;
}

export function buildRemainingModulePool(
  placedModules: readonly PlacedTriHex[],
  moduleCatalog: readonly TriHexModuleDef[],
  gameMode: GameMode = 'long'
): TriHexModuleDef[] {
  const byId = new Map(moduleCatalog.map((m) => [m.id, m]));
  const usedCounts: Record<string, number> = {};
  const placedMinorGroups = new Set<string>();
  for (const p of placedModules) {
    usedCounts[p.moduleId] = (usedCounts[p.moduleId] ?? 0) + 1;
    const mod = byId.get(p.moduleId);
    if (mod?.category === 'minor') {
      placedMinorGroups.add(getMinorCompanyKey(mod));
    }
  }

  const remainingMinorSlots = Math.max(0, getMinorPlacementLimit(gameMode) - placedMinorGroups.size);

  const minorGroupsMap = new Map<string, TriHexModuleDef[]>();
  const otherPool: TriHexModuleDef[] = [];

  for (const mod of moduleCatalog) {
    const maxQty = getEffectiveModuleQuantity(mod, gameMode);
    const rem = Math.max(0, maxQty - (usedCounts[mod.id] ?? 0));
    if (mod.category === 'minor') {
      const gKey = getMinorCompanyKey(mod);
      if (!minorGroupsMap.has(gKey)) minorGroupsMap.set(gKey, []);
      for (let i = 0; i < rem; i++) {
        minorGroupsMap.get(gKey)!.push(mod);
      }
    } else {
      for (let i = 0; i < rem; i++) {
        otherPool.push(mod);
      }
    }
  }

  const requiredMinorModules: TriHexModuleDef[] = [];
  const candidateMinorGroups: TriHexModuleDef[][] = [];
  for (const [gKey, mods] of minorGroupsMap) {
    if (mods.length === 0) continue;
    if (placedMinorGroups.has(gKey)) {
      requiredMinorModules.push(...mods);
    } else {
      candidateMinorGroups.push(mods);
    }
  }

  for (let i = candidateMinorGroups.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidateMinorGroups[i], candidateMinorGroups[j]] = [
      candidateMinorGroups[j],
      candidateMinorGroups[i],
    ];
  }

  const selectedMinorModules = candidateMinorGroups
    .slice(0, remainingMinorSlots)
    .flat();

  return [...requiredMinorModules, ...selectedMinorModules, ...otherPool];
}

export function autoGenerateMap(
  initialModules: readonly PlacedTriHex[],
  moduleCatalog: readonly TriHexModuleDef[],
  modulesToPlace: readonly TriHexModuleDef[]
): { placed: PlacedTriHex[]; unplacedIds: string[] } {
  const placed: PlacedTriHex[] = [...initialModules];
  const unplacedIds: string[] = [];

  const queue = [...modulesToPlace];
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [queue[i], queue[j]] = [queue[j], queue[i]];
  }

  if (placed.length === 0 && queue.length > 1) {
    const firstNonBorderIdx = queue.findIndex(
      (m) => m.cells.length === 3 && m.cells.every((c) => c.terrain !== 'blackBorder')
    );
    if (firstNonBorderIdx > 0) {
      [queue[0], queue[firstNonBorderIdx]] = [queue[firstNonBorderIdx], queue[0]];
    }
  }

  for (const mod of queue) {
    const candidates = findValidPlacements(placed, moduleCatalog, mod);
    if (candidates.length === 0) {
      unplacedIds.push(mod.id);
      continue;
    }

    const topPool = candidates.slice(0, Math.max(1, Math.min(8, Math.ceil(candidates.length * 0.4))));
    const chosen = topPool[Math.floor(Math.random() * topPool.length)];
    placed.push({
      instanceId: `auto-${mod.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      moduleId: mod.id,
      anchorQ: chosen.anchorQ,
      anchorR: chosen.anchorR,
      rotation: chosen.rotation,
    });
  }

  return { placed, unplacedIds };
}

/**
 * Derive initial home station tokens (`${hexKey}:c` -> [minorId]) for all minor company home hexes
 * present in the given placed modules.
 */
export function collectMinorHomeTokens(
  placedModules: readonly PlacedTriHex[],
  moduleCatalog: readonly TriHexModuleDef[]
): Record<string, CompanyId[]> {
  const world = buildWorldHexMap(placedModules, moduleCatalog);
  const tokens: Record<string, CompanyId[]> = {};
  for (const hex of world.values()) {
    if (hex.minorHome) {
      tokens[`${hex.key}:c`] = [hex.minorHome];
    }
  }
  return tokens;
}

/**
 * Determine which minor companies appear on the current map.
 * Most minors (#1-#11) are detected via minorHome cells; ADAPTIVE (#21 / M21)
 * has no printed home city, so its presence is determined by module M21.
 */
export function getPresentMinorIds(
  placedModules: readonly PlacedTriHex[],
  moduleCatalog: readonly TriHexModuleDef[]
): Set<MinorId> {
  const present = new Set<MinorId>();
  const world = buildWorldHexMap(placedModules, moduleCatalog);
  for (const hex of world.values()) {
    if (hex.minorHome) {
      present.add(hex.minorHome);
    }
  }
  if (placedModules.some((p) => p.moduleId === 'M21')) {
    present.add('AD');
  }
  return present;
}

/**
 * Post-map-setup plain hex filler rule:
 * 1. Any empty hex adjacent to a Minor Company home hex -> fill with plain hex
 * 2. Any 1 empty hex surrounded by >= 5 tiles, or 2 adjacent empty hexes surrounded by >= 7 distinct tiles -> fill with plain hex
 * 3. Exception: Never fill an empty hex adjacent to a Black Border hex
 */
export function computePlainFillers(baseWorld: Map<string, WorldHexBase>): string[] {
  const occupied = new Map(baseWorld);
  const addedKeys: string[] = [];

  const isBlackAdjacent = (q: number, r: number): boolean => {
    for (let e = 0; e < 6; e++) {
      const nb = neighborCoord(q, r, e);
      const nbHex = occupied.get(hexKey(nb.q, nb.r));
      if (nbHex?.terrain === 'blackBorder') return true;
      if (nbHex?.blackBorderEdges.includes(oppositeEdge(e))) return true;
    }
    return false;
  };

  const addFiller = (q: number, r: number): boolean => {
    const k = hexKey(q, r);
    if (occupied.has(k) || isBlackAdjacent(q, r)) return false;
    occupied.set(k, createFillerHex(q, r));
    addedKeys.push(k);
    return true;
  };

  // Rule 1: Empty hexes adjacent to any Minor Company home hex
  for (const hex of baseWorld.values()) {
    if (!hex.minorHome) continue;
    for (let e = 0; e < 6; e++) {
      const nb = neighborCoord(hex.q, hex.r, e);
      addFiller(nb.q, nb.r);
    }
  }

  // Rule 2: 1-hex (>= 5 neighbors) or 2-hex (>= 7 distinct neighbors) enclosed pockets
  let changed = true;
  while (changed) {
    changed = false;
    const emptyCandidates = new Map<string, AxialCoord>();
    for (const hex of occupied.values()) {
      if (hex.terrain === 'blackBorder') continue;
      for (let e = 0; e < 6; e++) {
        const nb = neighborCoord(hex.q, hex.r, e);
        const k = hexKey(nb.q, nb.r);
        if (!occupied.has(k)) emptyCandidates.set(k, nb);
      }
    }

    for (const [k, coord] of emptyCandidates) {
      if (isBlackAdjacent(coord.q, coord.r)) continue;
      let count = 0;
      for (let e = 0; e < 6; e++) {
        const nb = neighborCoord(coord.q, coord.r, e);
        if (occupied.has(hexKey(nb.q, nb.r))) count++;
      }
      if (count >= 5) {
        if (addFiller(coord.q, coord.r)) {
          emptyCandidates.delete(k);
          changed = true;
        }
      }
    }

    const pairsToFill: AxialCoord[] = [];
    const seenPairs = new Set<string>();
    for (const [k1, c1] of emptyCandidates) {
      for (let e = 0; e < 6; e++) {
        const c2 = neighborCoord(c1.q, c1.r, e);
        const k2 = hexKey(c2.q, c2.r);
        if (!emptyCandidates.has(k2)) continue;
        const pKey = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`;
        if (seenPairs.has(pKey)) continue;
        seenPairs.add(pKey);

        if (isBlackAdjacent(c1.q, c1.r) || isBlackAdjacent(c2.q, c2.r)) continue;

        const distinctNeighbors = new Set<string>();
        for (const c of [c1, c2]) {
          for (let dir = 0; dir < 6; dir++) {
            const nb = neighborCoord(c.q, c.r, dir);
            const nk = hexKey(nb.q, nb.r);
            if (nk === k1 || nk === k2) continue;
            if (occupied.has(nk)) distinctNeighbors.add(nk);
          }
        }
        if (distinctNeighbors.size >= 7) {
          pairsToFill.push(c1, c2);
        }
      }
    }

    for (const c of pairsToFill) {
      if (addFiller(c.q, c.r)) changed = true;
    }
  }

  return addedKeys;
}

