import { createInitialCompanies } from '../data/companies';
import { collectMinorHomeTokens } from './mapBuilder';
import type {
  AppState,
  DistantAssignments,
  PlacedTriHex,
  TriHexModuleDef,
} from '../types/game';

export const SAVED_MAPS_STORAGE_KEY = 'rla-tools-saved-maps-v1';

export interface SavedMapSlot {
  id: string;
  name: string;
  savedAt: string;
  moduleCount: number;
  kind: 'map' | 'full';
  /** Present for both 'map' and 'full' */
  mapData: {
    placedModules: PlacedTriHex[];
    customModules: TriHexModuleDef[];
    fillerPlainKeys: string[];
    capitalKeys: string[];
    distantAssignments: DistantAssignments;
  };
  /** Present only when kind === 'full' */
  fullState?: AppState;
}

interface CompactMapPayloadV1 {
  v: 1;
  n?: string;
  m: [string, number, number, number][];
  f?: string[];
  c?: string[];
  d?: DistantAssignments;
  cm?: TriHexModuleDef[];
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64u: string): string {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const binary = atob(b64 + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function extractCapitalKeys(hexOverrides: AppState['hexOverrides']): string[] {
  return Object.entries(hexOverrides)
    .filter(([, ov]) => ov.isCapital)
    .map(([k]) => k);
}

export function encodeMapCode(state: AppState, name?: string): string {
  const capitals = extractCapitalKeys(state.hexOverrides);
  const payload: CompactMapPayloadV1 = {
    v: 1,
    m: state.placedModules.map((p) => [p.moduleId, p.anchorQ, p.anchorR, p.rotation]),
  };
  if (name) payload.n = name;
  if (state.fillerPlainKeys.length > 0) payload.f = state.fillerPlainKeys;
  if (capitals.length > 0) payload.c = capitals;
  if (Object.keys(state.distantAssignments).length > 0) payload.d = state.distantAssignments;
  if (state.customModules.length > 0) payload.cm = state.customModules;

  return `RLA1:${toBase64Url(JSON.stringify(payload))}`;
}

export function buildMapShareUrl(state: AppState, name?: string): string {
  const code = encodeMapCode(state, name);
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#map=${encodeURIComponent(code)}`;
}

export type DecodedImport =
  | {
      kind: 'map';
      name?: string;
      placedModules: PlacedTriHex[];
      customModules: TriHexModuleDef[];
      fillerPlainKeys: string[];
      capitalKeys: string[];
      distantAssignments: DistantAssignments;
    }
  | {
      kind: 'full';
      state: Partial<AppState>;
    };

export function decodeMapInput(rawInput: string): DecodedImport | null {
  let trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Extract from URL or hash fragment (#map=...)
  const hashIdx = trimmed.indexOf('#map=');
  if (hashIdx >= 0) {
    trimmed = decodeURIComponent(trimmed.slice(hashIdx + 5).split('&')[0]);
  } else if (trimmed.startsWith('map=')) {
    trimmed = decodeURIComponent(trimmed.slice(4).split('&')[0]);
  }

  if (trimmed.startsWith('RLA1:')) {
    try {
      const jsonStr = fromBase64Url(trimmed.slice(5));
      const parsed = JSON.parse(jsonStr) as CompactMapPayloadV1;
      if (parsed.v !== 1 || !Array.isArray(parsed.m)) return null;
      const placedModules: PlacedTriHex[] = parsed.m.map(([moduleId, anchorQ, anchorR, rotation], i) => ({
        instanceId: `imp-${i}-${moduleId}`,
        moduleId,
        anchorQ,
        anchorR,
        rotation,
      }));
      return {
        kind: 'map',
        name: parsed.n,
        placedModules,
        customModules: Array.isArray(parsed.cm) ? parsed.cm : [],
        fillerPlainKeys: Array.isArray(parsed.f) ? parsed.f : [],
        capitalKeys: Array.isArray(parsed.c) ? parsed.c : [],
        distantAssignments: parsed.d ?? {},
      };
    } catch {
      return null;
    }
  }

  // Fallback: Raw JSON (full AppState or map export)
  try {
    const parsed = JSON.parse(trimmed) as Partial<AppState>;
    if (Array.isArray(parsed.placedModules)) {
      return { kind: 'full', state: parsed };
    }
    return null;
  } catch {
    return null;
  }
}

export function applyDecodedMapToState(
  prev: AppState,
  decoded: Extract<DecodedImport, { kind: 'map' }>,
  moduleCatalog: readonly TriHexModuleDef[]
): AppState {
  const fullCatalog = [...moduleCatalog, ...decoded.customModules];
  const homeTokens = collectMinorHomeTokens(decoded.placedModules, fullCatalog);
  const hexOverrides: AppState['hexOverrides'] = {};
  for (const ck of decoded.capitalKeys) {
    hexOverrides[ck] = { isCapital: true };
  }
  return {
    ...prev,
    placedModules: decoded.placedModules,
    customModules:
      decoded.customModules.length > 0 ? decoded.customModules : prev.customModules,
    fillerPlainKeys: decoded.fillerPlainKeys,
    distantAssignments: decoded.distantAssignments,
    hexOverrides,
    laidTiles: {},
    tokens: homeTokens,
    companies: createInitialCompanies(),
    mergerHistory: [],
  };
}

export function loadSavedMapSlots(): SavedMapSlot[] {
  try {
    const raw = localStorage.getItem(SAVED_MAPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedMapSlot[]) : [];
  } catch {
    return [];
  }
}

export function persistSavedMapSlots(slots: SavedMapSlot[]): void {
  try {
    localStorage.setItem(SAVED_MAPS_STORAGE_KEY, JSON.stringify(slots));
  } catch {
    // Ignore storage quota errors
  }
}
