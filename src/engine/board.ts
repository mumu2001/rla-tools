import { COMPANY_MAP, MAJOR_COMPANIES, MINOR_COMPANIES } from '../data/companies';
import { DISTANT_REVENUE_TILE_MAP } from '../data/mapModules';
import { TRACK_TILE_MAP } from '../data/trackTiles';
import type {
  CompanyId,
  CompanyState,
  DistantAssignments,
  GamePhase,
  HexOverride,
  LaidTile,
  MajorId,
  MergePartnerId,
  MergerRecord,
  MinorId,
  PhaseValues,
  TrackNodeDef,
  TrackSegmentDef,
  TrackTileDef,
  TrainType,
} from '../types/game';
import { hexKey, neighborCoord, oppositeEdge, rotateEdgeCW } from './hex';
import type { WorldHexBase } from './mapBuilder';

export interface ResolvedNode {
  id: string;
  kind: TrackNodeDef['kind'];
  slots: number;
  baseValue: number;
  suburbBonus: number;
  totalValue: number;
  isCapital: boolean;
  x: number;
  y: number;
}

export interface ResolvedHex {
  base: WorldHexBase;
  laidTile?: LaidTile;
  tileDef?: TrackTileDef;
  override?: HexOverride;
  nodes: ResolvedNode[];
  segments: TrackSegmentDef[];
}

const COLOR_RANK: Record<TrackTileDef['color'], number> = {
  yellow: 1,
  green: 2,
  purple: 3,
  gray: 4,
  blue: 1,
};

export function resolvePhaseValue(val: number | PhaseValues, phase: GamePhase): number {
  if (typeof val === 'number') return val;
  return val[phase];
}

function rotateSegment(seg: TrackSegmentDef, rotation: number): TrackSegmentDef {
  return {
    a: seg.a.type === 'port' ? { type: 'port', edge: rotateEdgeCW(seg.a.edge, rotation) } : seg.a,
    b: seg.b.type === 'port' ? { type: 'port', edge: rotateEdgeCW(seg.b.edge, rotation) } : seg.b,
  };
}

function rotateXY(x: number, y: number, rotation: number): { x: number; y: number } {
  if (x === 0 && y === 0) return { x: 0, y: 0 };
  const rad = (rotation * 60 * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: Number((x * cos - y * sin).toFixed(3)),
    y: Number((x * sin + y * cos).toFixed(3)),
  };
}

export function isBasicCityHexForAdaptiveHome(
  base: WorldHexBase,
  override?: HexOverride
): boolean {
  const isCapital = Boolean(override?.isCapital || base.feature === 'capital');
  if (isCapital) return false;
  return base.feature === 'city' && !base.preprintedColor && !base.minorHome;
}

export function countCompanyTokens(
  tokensMap: Record<string, CompanyId[]>,
  companyId: CompanyId
): number {
  let count = 0;
  for (const list of Object.values(tokensMap)) {
    for (const cid of list) {
      if (cid === companyId) count += 1;
    }
  }
  return count;
}

export function getMergedMinorIds(companies: Record<CompanyId, CompanyState>): Set<MinorId> {
  const merged = new Set<MinorId>();
  for (const c of MAJOR_COMPANIES) {
    for (const mId of companies[c.id]?.inheritedMinors ?? []) {
      merged.add(mId);
    }
  }
  return merged;
}

export function isMajorCompanyEstablished(
  majorId: MajorId,
  companies: Record<CompanyId, CompanyState>,
  tokensMap: Record<string, CompanyId[]>
): boolean {
  const comp = companies[majorId];
  if (!comp) return false;
  return (
    comp.active ||
    comp.inheritedMinors.length > 0 ||
    countCompanyTokens(tokensMap, majorId) > 0
  );
}

export function canToggleCompanyToken(
  companyId: CompanyId,
  base: WorldHexBase,
  override: HexOverride | undefined,
  nodeId: string,
  tokensMap: Record<string, CompanyId[]>,
  companies?: Record<CompanyId, CompanyState>,
  citySlots?: number
): { canAdd: boolean; canRemove: boolean; reason?: string } {
  const nKey = `${base.key}:${nodeId}`;
  const nodeTokens = tokensMap[nKey] ?? [];
  const isPlacedHere = nodeTokens.includes(companyId);
  const def = COMPANY_MAP[companyId];

  if (def.kind === 'minor' && companies && getMergedMinorIds(companies).has(companyId as MinorId)) {
    return {
      canAdd: false,
      canRemove: false,
      reason: 'このマイナー会社は合併済みです。',
    };
  }

  if (isPlacedHere) {
    if (companyId === 'XS' && base.minorHome === 'XS') {
      return {
        canAdd: false,
        canRemove: false,
        reason: 'EXPANSIVEの初期本拠地トークンは撤去できません。',
      };
    }
    if (def.kind === 'minor' && companyId !== 'AD' && companyId !== 'XS') {
      return {
        canAdd: false,
        canRemove: false,
        reason: 'この小会社は追加トークンを持ちません。',
      };
    }
    return { canAdd: false, canRemove: true };
  }

  if (def.kind === 'minor' && companyId !== 'AD' && companyId !== 'XS') {
    return {
      canAdd: false,
      canRemove: false,
      reason: 'この小会社は追加トークンを持ちません。',
    };
  }

  if (citySlots !== undefined && nodeTokens.length >= citySlots) {
    return {
      canAdd: false,
      canRemove: false,
      reason: `都市スペースに空きがありません（${nodeTokens.length}/${citySlots}）。`,
    };
  }

  if (companyId === 'AD') {
    if (countCompanyTokens(tokensMap, 'AD') >= def.maxTokens) {
      return {
        canAdd: false,
        canRemove: false,
        reason: 'ADAPTIVEの本拠地トークンは1個のみ配置できます。',
      };
    }
    if (!isBasicCityHexForAdaptiveHome(base, override)) {
      return {
        canAdd: false,
        canRemove: false,
        reason: 'ADAPTIVEの本拠地トークンは基本都市にのみ配置できます。',
      };
    }
    return { canAdd: true, canRemove: false };
  }

  if (companyId === 'XS') {
    if (countCompanyTokens(tokensMap, 'XS') >= def.maxTokens) {
      return {
        canAdd: false,
        canRemove: false,
        reason: 'EXPANSIVEの追加トークンは1個までです。',
      };
    }
    return { canAdd: true, canRemove: false };
  }

  if (companies && !isMajorCompanyEstablished(companyId as MajorId, companies, tokensMap)) {
    return {
      canAdd: false,
      canRemove: false,
      reason: '未設立のメジャー会社のトークンは配置できません。',
    };
  }
  const majorLimit = companies?.[companyId]?.tokenLimit ?? def.maxTokens;
  if (countCompanyTokens(tokensMap, companyId) >= majorLimit) {
    return {
      canAdd: false,
      canRemove: false,
      reason: `${def.id}のトークン上限（${majorLimit}個）に達しています。`,
    };
  }
  return { canAdd: true, canRemove: false };
}

/**
 * Determine whether `base` is currently the unmerged home hex of a Minor company.
 * Printed minor home hexes require that minor's token to still exist on `:c`;
 * ADAPTIVE (`AD`) uses whichever city node holds its placed `'AD'` token.
 */
export function getUnmergedHomeMinorOnHex(
  base: WorldHexBase,
  nodes: readonly ResolvedNode[],
  tokensMap: Record<string, CompanyId[]>
): MinorId | null {
  if (base.minorHome && (tokensMap[`${base.key}:c`] ?? []).includes(base.minorHome)) {
    return base.minorHome;
  }
  for (const nd of nodes) {
    if ((tokensMap[`${base.key}:${nd.id}`] ?? []).includes('AD')) {
      return 'AD';
    }
  }
  return null;
}

/**
 * Return all distinct unmerged Minor company IDs currently having at least one token on `hexKey`.
 */
export function getUnmergedMinorsOnHex(
  hexKey: string,
  nodes: readonly ResolvedNode[],
  tokensMap: Record<string, CompanyId[]>,
  companies?: Record<CompanyId, CompanyState>
): MinorId[] {
  const mergedMinorIds = companies ? getMergedMinorIds(companies) : new Set<MinorId>();
  const found: MinorId[] = [];
  const seen = new Set<MinorId>();
  for (const nd of nodes) {
    for (const cid of tokensMap[`${hexKey}:${nd.id}`] ?? []) {
      if (COMPANY_MAP[cid]?.kind !== 'minor') continue;
      const mid = cid as MinorId;
      if (mergedMinorIds.has(mid) || seen.has(mid)) continue;
      seen.add(mid);
      found.push(mid);
    }
  }
  return found;
}

/**
 * Find all unmerged Minor companies reachable over the track network from `initiatorId`'s token(s).
 * Full enemy cities allow reaching tokens inside them, but block tracing track beyond them.
 */
export function findConnectedMergeMinors(
  initiatorId: MinorId,
  resolvedHexes: Map<string, ResolvedHex>,
  tokensMap: Record<string, CompanyId[]>
): MinorId[] {
  const hexPortSet = new Set<string>();
  const nodeLookup = new Map<string, ResolvedNode>();
  for (const [hKey, rHex] of resolvedHexes) {
    for (const nd of rHex.nodes) {
      nodeLookup.set(`${hKey}:${nd.id}`, nd);
    }
    for (const seg of rHex.segments) {
      if (seg.a.type === 'port') hexPortSet.add(`${hKey}:${seg.a.edge}`);
      if (seg.b.type === 'port') hexPortSet.add(`${hKey}:${seg.b.edge}`);
    }
  }

  const getNeighborEntry = (hKey: string, edge: number): { nbKey: string; nbEdge: number } | null => {
    const rHex = resolvedHexes.get(hKey);
    if (!rHex || rHex.base.blackBorderEdges.includes(edge)) return null;
    const nb = neighborCoord(rHex.base.q, rHex.base.r, edge);
    const nbKey = hexKey(nb.q, nb.r);
    const nbHex = resolvedHexes.get(nbKey);
    if (!nbHex) return null;
    const opp = oppositeEdge(edge);
    if (nbHex.base.blackBorderEdges.includes(opp)) return null;
    if (!hexPortSet.has(`${nbKey}:${opp}`)) return null;
    return { nbKey, nbEdge: opp };
  };

  type QueueItem =
    | { kind: 'node'; nodeKey: string }
    | { kind: 'port'; hexKey: string; entryEdge: number };

  const queue: QueueItem[] = [];
  const reachableNodes = new Set<string>();
  const visitedNodes = new Set<string>();
  const visitedPorts = new Set<string>();

  for (const [nKey, list] of Object.entries(tokensMap)) {
    if (list.includes(initiatorId) && nodeLookup.has(nKey)) {
      reachableNodes.add(nKey);
      queue.push({ kind: 'node', nodeKey: nKey });
    }
  }

  while (queue.length > 0) {
    const item = queue.shift()!;
    if (item.kind === 'node') {
      reachableNodes.add(item.nodeKey);
      if (visitedNodes.has(item.nodeKey)) continue;
      visitedNodes.add(item.nodeKey);

      const nd = nodeLookup.get(item.nodeKey);
      if (!nd) continue;
      const toks = tokensMap[item.nodeKey] ?? [];
      const isFullBlocked =
        nd.kind === 'city' &&
        nd.slots > 0 &&
        toks.length >= nd.slots &&
        !toks.includes(initiatorId);
      if (isFullBlocked) continue;

      const colonIdx = item.nodeKey.lastIndexOf(':');
      const hKey = item.nodeKey.slice(0, colonIdx);
      const nodeId = item.nodeKey.slice(colonIdx + 1);
      const rHex = resolvedHexes.get(hKey);
      if (!rHex) continue;

      for (const seg of rHex.segments) {
        let other: TrackSegmentDef['a'] | null = null;
        if (seg.a.type === 'node' && seg.a.nodeId === nodeId) {
          other = seg.b;
        } else if (seg.b.type === 'node' && seg.b.nodeId === nodeId) {
          other = seg.a;
        }
        if (!other) continue;
        if (other.type === 'node') {
          const nextNodeKey = `${hKey}:${other.nodeId}`;
          reachableNodes.add(nextNodeKey);
          queue.push({ kind: 'node', nodeKey: nextNodeKey });
        } else {
          const conn = getNeighborEntry(hKey, other.edge);
          if (conn) {
            queue.push({ kind: 'port', hexKey: conn.nbKey, entryEdge: conn.nbEdge });
          }
        }
      }
    } else {
      const pKey = `${item.hexKey}:${item.entryEdge}`;
      if (visitedPorts.has(pKey)) continue;
      visitedPorts.add(pKey);
      const rHex = resolvedHexes.get(item.hexKey);
      if (!rHex) continue;

      for (const seg of rHex.segments) {
        let other: TrackSegmentDef['a'] | null = null;
        if (seg.a.type === 'port' && seg.a.edge === item.entryEdge) {
          other = seg.b;
        } else if (seg.b.type === 'port' && seg.b.edge === item.entryEdge) {
          other = seg.a;
        }
        if (!other) continue;
        if (other.type === 'port') {
          const conn = getNeighborEntry(item.hexKey, other.edge);
          if (conn) {
            queue.push({ kind: 'port', hexKey: conn.nbKey, entryEdge: conn.nbEdge });
          }
        } else {
          const nextNodeKey = `${item.hexKey}:${other.nodeId}`;
          reachableNodes.add(nextNodeKey);
          queue.push({ kind: 'node', nodeKey: nextNodeKey });
        }
      }
    }
  }

  const found = new Set<MinorId>();
  for (const nKey of reachableNodes) {
    for (const cid of tokensMap[nKey] ?? []) {
      if (cid !== initiatorId && COMPANY_MAP[cid]?.kind === 'minor') {
        found.add(cid as MinorId);
      }
    }
  }

  return MINOR_COMPANIES.filter((m) => found.has(m.id as MinorId)).map((m) => m.id as MinorId);
}

export interface MergerResult {
  tokens: Record<string, CompanyId[]>;
  companies: Record<CompanyId, CompanyState>;
  freedTokenCount: number;
  addedTokens: number;
  mergedTrains: TrainType[];
  record: MergerRecord;
}

export interface UndoMergerResult {
  tokens: Record<string, CompanyId[]>;
  companies: Record<CompanyId, CompanyState>;
}

/**
 * Execute a merger of two Minor companies into a Major company,
 * or a direct upgrade of a single Minor company when `partnerId === 'INDEPENDENT'`:
 * - Replaces the merging minor(s)' tokens on the board with the Major's tokens
 * - If both tokens share the same city node, collapses them to 1 Major token (freeing the other slot/token)
 * - Grants the Major company 2 additional tokens
 * - Transfers all trains from merging minor company(s) to the Major company and records inherited traits
 */
export function executeCompanyMerger(
  tokensMap: Record<string, CompanyId[]>,
  companies: Record<CompanyId, CompanyState>,
  initiatorId: MinorId,
  partnerId: MergePartnerId,
  majorId: MajorId
): MergerResult {
  const isIndependent = partnerId === 'INDEPENDENT';
  const affectedIds = new Set<CompanyId>([
    majorId,
    initiatorId,
    ...(isIndependent ? [] : [partnerId]),
  ]);
  const restoredNodeTokens: Record<string, CompanyId[]> = {};
  const nextTokens: Record<string, CompanyId[]> = {};
  let rawReplacedCount = 0;
  let placedMajorFromMerge = 0;

  for (const [nKey, list] of Object.entries(tokensMap)) {
    const saved = list.filter((c) => affectedIds.has(c));
    if (saved.length > 0) {
      restoredNodeTokens[nKey] = saved;
    }
    const nextList: CompanyId[] = [];
    let hasMajorHere = list.includes(majorId);
    for (const cid of list) {
      if (cid === initiatorId || (!isIndependent && cid === partnerId)) {
        rawReplacedCount += 1;
        if (!hasMajorHere) {
          nextList.push(majorId);
          hasMajorHere = true;
          placedMajorFromMerge += 1;
        }
      } else {
        nextList.push(cid);
      }
    }
    if (nextList.length > 0) {
      nextTokens[nKey] = nextList;
    }
  }

  const freedTokenCount = rawReplacedCount - placedMajorFromMerge;
  const mergedTrains: TrainType[] = isIndependent
    ? [...companies[initiatorId].trains]
    : [...companies[initiatorId].trains, ...companies[partnerId].trains];

  const prevMajor = companies[majorId];
  const prevCompanies: Partial<Record<CompanyId, CompanyState>> = {
    [majorId]: {
      ...prevMajor,
      trains: [...prevMajor.trains],
      inheritedMinors: [...prevMajor.inheritedMinors],
    },
    [initiatorId]: {
      ...companies[initiatorId],
      trains: [...companies[initiatorId].trains],
      inheritedMinors: [...companies[initiatorId].inheritedMinors],
    },
    ...(isIndependent
      ? {}
      : {
          [partnerId]: {
            ...companies[partnerId],
            trains: [...companies[partnerId].trains],
            inheritedMinors: [...companies[partnerId].inheritedMinors],
          },
        }),
  };

  const nextTokenLimit = isIndependent
    ? Math.max(COMPANY_MAP[initiatorId].maxTokens, rawReplacedCount) + 2
    : Math.max(COMPANY_MAP[majorId].maxTokens, rawReplacedCount + 2);
  const inherited = isIndependent
    ? [...prevMajor.inheritedMinors, initiatorId]
    : [...prevMajor.inheritedMinors, initiatorId, partnerId];

  const nextCompanies: Record<CompanyId, CompanyState> = {
    ...companies,
    [majorId]: {
      ...prevMajor,
      active: true,
      trains: [...prevMajor.trains, ...mergedTrains],
      inheritedMinors: Array.from(new Set<MinorId>(inherited)),
      tokenLimit: nextTokenLimit,
    },
    [initiatorId]: {
      ...companies[initiatorId],
      active: false,
      trains: [],
    },
    ...(isIndependent
      ? {}
      : {
          [partnerId]: {
            ...companies[partnerId],
            active: false,
            trains: [],
          },
        }),
  };

  return {
    tokens: nextTokens,
    companies: nextCompanies,
    freedTokenCount,
    addedTokens: 2,
    mergedTrains,
    record: {
      majorId,
      initiatorId,
      partnerId,
      restoredNodeTokens,
      prevCompanies,
    },
  };
}

/**
 * Undo a previously executed company merger using its saved `MergerRecord`.
 * Removes tokens of the undone major company (including tokens added later) and restores
 * the pre-merger tokens and company states without disturbing unrelated companies.
 */
export function undoCompanyMerger(
  tokensMap: Record<string, CompanyId[]>,
  companies: Record<CompanyId, CompanyState>,
  record: MergerRecord
): UndoMergerResult {
  const removeSet = new Set<CompanyId>([record.majorId, record.initiatorId]);
  if (record.partnerId !== 'INDEPENDENT') {
    removeSet.add(record.partnerId);
  }

  const allKeys = new Set<string>([
    ...Object.keys(tokensMap),
    ...Object.keys(record.restoredNodeTokens),
  ]);
  const nextTokens: Record<string, CompanyId[]> = {};

  for (const nKey of allKeys) {
    const unrelated = (tokensMap[nKey] ?? []).filter((cid) => !removeSet.has(cid));
    const restored = record.restoredNodeTokens[nKey] ?? [];
    const combined = [...unrelated, ...restored];
    if (combined.length > 0) {
      nextTokens[nKey] = combined;
    }
  }

  const nextCompanies: Record<CompanyId, CompanyState> = { ...companies };
  for (const [cid, snap] of Object.entries(record.prevCompanies)) {
    if (snap) {
      nextCompanies[cid as CompanyId] = {
        ...snap,
        trains: [...snap.trains],
        inheritedMinors: [...snap.inheritedMinors],
      };
    }
  }

  return {
    tokens: nextTokens,
    companies: nextCompanies,
  };
}

export const MAX_SUBURB_TOKENS = 2;

/**
 * Determine which active company owns SUBURBAN (+10) tokens:
 * a Major company that inherited 'SU', or unmerged 'SU' when present on the map.
 */
export function getSuburbTokenOwnerId(
  presentMinorIds: ReadonlySet<MinorId>,
  companies: Record<CompanyId, CompanyState>
): CompanyId | null {
  for (const m of MAJOR_COMPANIES) {
    if (companies[m.id]?.inheritedMinors.includes('SU')) {
      return m.id;
    }
  }
  if (presentMinorIds.has('SU') && !getMergedMinorIds(companies).has('SU')) {
    return 'SU';
  }
  return null;
}

export function countSuburbTokens(
  hexOverrides: Record<string, HexOverride>,
  excludeHexKey?: string
): number {
  let count = 0;
  for (const [key, ov] of Object.entries(hexOverrides)) {
    if (key === excludeHexKey) continue;
    if ((ov.suburbTokens ?? 0) > 0) count += 1;
  }
  return count;
}

export function canPlaceSuburbToken(
  base: WorldHexBase,
  laidTile: LaidTile | undefined,
  override: HexOverride | undefined,
  hexOverrides: Record<string, HexOverride>,
  presentMinorIds?: ReadonlySet<MinorId>,
  companies?: Record<CompanyId, CompanyState>
): { valid: boolean; reason?: string } {
  if (presentMinorIds && companies && !getSuburbTokenOwnerId(presentMinorIds, companies)) {
    return { valid: false, reason: 'SUBURBAN(SU)がゲームに登場していません。' };
  }
  if ((override?.suburbTokens ?? 0) > 0) {
    return { valid: false, reason: '同じタイルに+10トークンは2個配置できません。' };
  }
  if (!isBasicCityTileHex(base, laidTile, override)) {
    return {
      valid: false,
      reason: 'SU +10トークンは敷設済みの基本都市タイルにのみ1個配置できます。',
    };
  }
  if (countSuburbTokens(hexOverrides) >= MAX_SUBURB_TOKENS) {
    return {
      valid: false,
      reason: 'SUBURBANの+10トークンは2個までしか配置できません（他タイルの撤去後に配置可能）。',
    };
  }
  return { valid: true };
}

export function isBasicCityTileHex(
  base: WorldHexBase,
  laidTile?: LaidTile,
  override?: HexOverride
): boolean {
  const isCapital = Boolean(override?.isCapital || base.feature === 'capital');
  if (isCapital) return false;
  if (base.feature !== 'city' || base.preprintedColor) return false;
  if (!laidTile) return false;
  const tileDef = TRACK_TILE_MAP[laidTile.tileId];
  return Boolean(tileDef && tileDef.category === 'city' && !tileDef.specialFor);
}

export function resolveHex(
  base: WorldHexBase,
  laidTile: LaidTile | undefined,
  override: HexOverride | undefined,
  phase: GamePhase,
  distantAssignments?: DistantAssignments
): ResolvedHex {
  const tileDef = laidTile ? TRACK_TILE_MAP[laidTile.tileId] : undefined;
  const isCapital = Boolean(override?.isCapital || base.feature === 'capital');
  const suburbTokens = isBasicCityTileHex(base, laidTile, override)
    ? Math.min(1, Math.max(0, override?.suburbTokens ?? 0))
    : 0;
  const suburbBonus = suburbTokens * 10;

  if (base.terrain === 'blackBorder' || base.terrain === 'void') {
    return { base, override, nodes: [], segments: [] };
  }

  if (tileDef && laidTile) {
    const baseNum = resolvePhaseValue(base.value, phase);
    const nodes: ResolvedNode[] = tileDef.nodes.map((nd) => {
      const tileVal = resolvePhaseValue(nd.value, phase);
      let computedBase =
        nd.kind === 'city'
          ? Math.max(tileVal, baseNum)
          : nd.kind === 'town'
            ? Math.max(tileVal, baseNum)
            : tileVal;

      if (nd.kind === 'city' && isCapital && tileDef.specialFor !== 'capital') {
        computedBase = Math.max(computedBase + 20, 50);
      }
      if (override?.customValue !== undefined && nd.kind !== 'junction') {
        computedBase = override.customValue;
      }

      const slots =
        nd.kind === 'city'
          ? (override?.customSlots ?? Math.max(nd.slots ?? 1, base.citySlots))
          : 0;

      const appliedSuburb = nd.kind === 'city' || nd.kind === 'town' ? suburbBonus : 0;
      const rotPt = rotateXY(nd.x, nd.y, laidTile.rotation);

      return {
        id: nd.id,
        kind: nd.kind,
        slots,
        baseValue: computedBase,
        suburbBonus: appliedSuburb,
        totalValue: computedBase + appliedSuburb,
        isCapital: nd.kind === 'city' && isCapital,
        x: rotPt.x,
        y: rotPt.y,
      };
    });

    const segments = tileDef.segments.map((s) => rotateSegment(s, laidTile.rotation));
    return { base, laidTile, tileDef, override, nodes, segments };
  }

  // Printed nodes (off-board, EM #2, NP #7, BR #9, SP #11)
  if (base.printedNodes.length > 0) {
    const nodes: ResolvedNode[] = base.printedNodes.map((nd) => {
      let rawVal = resolvePhaseValue(nd.value, phase);
      if (base.usesDistantCard && nd.kind === 'offboard' && distantAssignments) {
        const modKey = base.moduleId as keyof DistantAssignments;
        const assignedTileId = distantAssignments[modKey];
        rawVal = assignedTileId ? DISTANT_REVENUE_TILE_MAP[assignedTileId].values[phase] : 0;
      }
      let val = override?.customValue ?? rawVal;
      if (nd.kind === 'city' && isCapital) {
        val = Math.max(val + 20, 50);
      }
      const appliedSuburb = nd.kind === 'city' || nd.kind === 'town' ? suburbBonus : 0;
      return {
        id: nd.id,
        kind: nd.kind,
        slots: override?.customSlots ?? nd.slots ?? base.citySlots,
        baseValue: val,
        suburbBonus: appliedSuburb,
        totalValue: val + appliedSuburb,
        isCapital: nd.kind === 'city' && isCapital,
        x: nd.x,
        y: nd.y,
      };
    });
    return { base, override, nodes, segments: base.printedSegments };
  }

  // Un-tiled city or town on base terrain (no revenue until a yellow+ tile is laid)
  const nodes: ResolvedNode[] = [];
  if (
    base.feature === 'city' ||
    base.feature === 'capital' ||
    base.feature === 'mine' ||
    base.feature === 'port'
  ) {
    const baseNum = override?.customValue ?? 0;
    nodes.push({
      id: 'c',
      kind: 'city',
      slots: override?.customSlots ?? Math.max(1, base.citySlots),
      baseValue: baseNum,
      suburbBonus,
      totalValue: baseNum + suburbBonus,
      isCapital,
      x: 0,
      y: 0,
    });
  } else if (base.feature === 'town') {
    const baseNum = override?.customValue ?? resolvePhaseValue(base.value, phase);
    nodes.push({
      id: 't',
      kind: 'town',
      slots: 0,
      baseValue: baseNum,
      suburbBonus,
      totalValue: baseNum + suburbBonus,
      isCapital: false,
      x: 0,
      y: 0,
    });
  }

  return { base, override, nodes, segments: [] };
}

function getConnectedPortPairs(segments: readonly TrackSegmentDef[]): Set<string> {
  const adj = new Map<string, string[]>();
  const addEdge = (u: string, v: string) => {
    if (!adj.has(u)) adj.set(u, []);
    if (!adj.has(v)) adj.set(v, []);
    adj.get(u)!.push(v);
    adj.get(v)!.push(u);
  };

  for (const s of segments) {
    const u = s.a.type === 'port' ? `port:${s.a.edge}` : `node:${s.a.nodeId}`;
    const v = s.b.type === 'port' ? `port:${s.b.edge}` : `node:${s.b.nodeId}`;
    addEdge(u, v);
  }

  const pairs = new Set<string>();
  const ports = [...adj.keys()].filter((k) => k.startsWith('port:'));

  for (const start of ports) {
    const visited = new Set<string>([start]);
    const queue = [start];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const nxt of adj.get(curr) ?? []) {
        if (visited.has(nxt)) continue;
        visited.add(nxt);
        if (nxt.startsWith('port:')) {
          const p1 = Number(start.slice(5));
          const p2 = Number(nxt.slice(5));
          pairs.add(p1 < p2 ? `${p1}-${p2}` : `${p2}-${p1}`);
        } else {
          queue.push(nxt);
        }
      }
    }
  }

  for (const p of ports) {
    pairs.add(`single:${p.slice(5)}`);
  }

  return pairs;
}

export function checkTilePlacement(
  base: WorldHexBase,
  candidateTile: TrackTileDef,
  rotation: number,
  currentLaid: LaidTile | undefined,
  enforceRules: boolean,
  worldMap?: Map<string, WorldHexBase>,
  isCapital?: boolean
): { valid: boolean; reason?: string } {
  if (base.terrain === 'blackBorder' || base.terrain === 'offboard' || base.terrain === 'void') {
    return { valid: false, reason: '黒枠・盤外・空白ヘクスにはタイルを敷設できません。' };
  }

  const rotatedSegments = candidateTile.segments.map((s) => rotateSegment(s, rotation));

  const checkEdgeLegal = (edge: number): string | null => {
    if (base.blackBorderEdges.includes(edge)) {
      return '線路が黒枠（境界）に向かって伸びています。';
    }
    if (worldMap) {
      const nb = neighborCoord(base.q, base.r, edge);
      const nbHex = worldMap.get(hexKey(nb.q, nb.r));
      if (nbHex && (nbHex.terrain === 'blackBorder' || nbHex.terrain === 'void')) {
        return '線路が黒枠ヘクス（Black Border）に向かって伸びています。';
      }
    }
    return null;
  };

  for (const seg of rotatedSegments) {
    if (seg.a.type === 'port') {
      const err = checkEdgeLegal(seg.a.edge);
      if (err) return { valid: false, reason: err };
    }
    if (seg.b.type === 'port') {
      const err = checkEdgeLegal(seg.b.edge);
      if (err) return { valid: false, reason: err };
    }
  }

  if (!enforceRules) {
    return { valid: true };
  }

  if (base.preprintedColor === 'gray') {
    return { valid: false, reason: '灰色タイル（SPACIOUS本拠地等）はアップグレードできません。' };
  }

  if (base.preprintedColor === 'blue') {
    return { valid: false, reason: '既設の青橋梁タイルはアップグレードできません。' };
  }

  if (base.terrain === 'water' && base.feature !== 'port') {
    if (candidateTile.color !== 'blue') {
      return { valid: false, reason: '水域ヘクスには架橋会社(BR)の青タイルのみ敷設可能です。' };
    }
  } else if (candidateTile.color === 'blue') {
    return { valid: false, reason: '青タイルは水域ヘクス専用です。' };
  }

  const isCapHex = Boolean(isCapital ?? base.feature === 'capital');
  const hexSpecial: 'capital' | 'mine' | 'port' | null = isCapHex
    ? 'capital'
    : base.feature === 'mine'
      ? 'mine'
      : base.feature === 'port' && base.terrain === 'plain'
        ? 'port'
        : null;

  const hasCityFeature =
    base.feature === 'city' ||
    base.feature === 'capital' ||
    base.feature === 'mine' ||
    base.feature === 'port';
  if (hasCityFeature && candidateTile.category !== 'city' && candidateTile.category !== 'special') {
    return { valid: false, reason: '都市・鉱山・港湾ヘクスには都市タイルが必要です。' };
  }
  if (!hasCityFeature && base.feature === 'town' && candidateTile.category !== 'town') {
    return { valid: false, reason: '町(Dit)ヘクスには町タイルが必要です。' };
  }
  if (!hasCityFeature && base.feature === 'none' && candidateTile.category !== 'plain' && candidateTile.color !== 'blue') {
    return { valid: false, reason: '通常地形には平地線路タイルを敷設してください。' };
  }

  if (candidateTile.specialFor && candidateTile.specialFor !== hexSpecial) {
    return { valid: false, reason: 'この特殊タイルは対象の都市（キャピタル/鉱山/港湾）専用です。' };
  }
  if (hexSpecial !== null && candidateTile.color !== 'blue' && candidateTile.specialFor !== hexSpecial) {
    return {
      valid: false,
      reason:
        hexSpecial === 'capital'
          ? 'キャピタルヘクスにはキャピタル専用タイルを敷設してください。'
          : hexSpecial === 'mine'
            ? '鉱山ヘクスにはMINING専用タイルを敷設してください。'
            : '港湾ヘクスにはPORT専用タイルを敷設してください。',
    };
  }

  if (currentLaid) {
    const currentDef = TRACK_TILE_MAP[currentLaid.tileId];
    if (currentDef) {
      if (currentDef.color === 'blue') {
        return { valid: false, reason: '既設の青タイル（BRIDGING）はアップグレードできません。' };
      }
      if (COLOR_RANK[candidateTile.color] <= COLOR_RANK[currentDef.color]) {
        return { valid: false, reason: '現在より上位の色のタイルにのみアップグレードできます。' };
      }
      const oldPairs = getConnectedPortPairs(
        currentDef.segments.map((s) => rotateSegment(s, currentLaid.rotation))
      );
      const newPairs = getConnectedPortPairs(rotatedSegments);
      for (const req of oldPairs) {
        if (!newPairs.has(req)) {
          return { valid: false, reason: '既存の線路接続をすべて維持する必要があります。' };
        }
      }
    }
  } else if (base.preprintedColor) {
    if (COLOR_RANK[candidateTile.color] <= COLOR_RANK[base.preprintedColor]) {
      return { valid: false, reason: '既設タイルより上位の色のタイルにのみアップグレードできます。' };
    }
    if (base.printedSegments.length > 0) {
      const oldPairs = getConnectedPortPairs(base.printedSegments);
      const newPairs = getConnectedPortPairs(rotatedSegments);
      for (const req of oldPairs) {
        if (!newPairs.has(req)) {
          return { valid: false, reason: '既存の線路接続をすべて維持する必要があります。' };
        }
      }
    }
  }

  return { valid: true };
}
