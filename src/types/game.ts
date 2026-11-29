export type TileColor = 'yellow' | 'green' | 'purple' | 'gray' | 'blue';

export type TerrainType = 'plain' | 'hill' | 'mountain' | 'water' | 'offboard' | 'blackBorder' | 'void';

export type HexFeature = 'none' | 'town' | 'city' | 'capital' | 'port' | 'mine' | 'offboard';

export type CompanyKind = 'minor' | 'major';

export type MinorId =
  | 'AD'
  | 'AG'
  | 'BR'
  | 'CI'
  | 'CO'
  | 'EM'
  | 'MA'
  | 'NP'
  | 'ON'
  | 'RE'
  | 'SP'
  | 'SU'
  | 'TU'
  | 'TW'
  | 'XR'
  | 'XS';

export type MajorId = 'S' | 'I' | 'C' | 'U' | 'F' | 'E' | 'A' | 'L';

export type CompanyId = MinorId | MajorId;

export type MergePartnerId = MinorId | 'INDEPENDENT';

export type TrainType = '2' | '2P' | '3' | '4' | '5' | '6' | '7' | '∞';

export type GamePhase = 'yellow' | 'green' | 'purple' | 'gray';

export interface PhaseValues {
  yellow: number;
  green: number;
  purple: number;
  gray: number;
}

export interface TrackNodeDef {
  id: string;
  kind: 'city' | 'town' | 'offboard' | 'junction';
  slots?: number;
  value: number | PhaseValues;
  /** Normalized offset relative to hex radius (-0.65..0.65) */
  x: number;
  y: number;
}

export type SegmentEndpoint =
  | { type: 'port'; edge: number }
  | { type: 'node'; nodeId: string };

export interface TrackSegmentDef {
  a: SegmentEndpoint;
  b: SegmentEndpoint;
}

export interface TrackTileDef {
  id: string;
  name: string;
  color: TileColor;
  quantity: number;
  category: 'plain' | 'town' | 'city' | 'special';
  specialFor?: 'capital' | 'mine' | 'port';
  nodes: TrackNodeDef[];
  segments: TrackSegmentDef[];
  note?: string;
}

export interface TriHexCellDef {
  /** Index 0=Left, 1=Top-Right, 2=Bottom-Right in canonical tri-hex */
  slotIndex: 0 | 1 | 2;
  terrain: TerrainType;
  terrainCost: number;
  feature: HexFeature;
  citySlots: number;
  value: number | PhaseValues;
  /** If true, off-board uses SolverOptions.distantValues */
  usesDistantCard?: boolean;
  label?: string;
  minorHome?: MinorId;
  /** Local edge indices (0..5) marked with black border */
  blackBorderEdges: number[];
  /** Optional printed track segments on base map hex (local edge indices) */
  printedNodes?: TrackNodeDef[];
  printedSegments?: TrackSegmentDef[];
  /** Pre-printed tile color if the base hex already acts as a laid tile (e.g. yellow/blue/gray) */
  preprintedColor?: TileColor;
}

export interface TriHexModuleDef {
  id: string;
  code: string;
  name: string;
  nameJa: string;
  /** Physical quantity in box (e.g. #12-#16 = 2 copies, others = 1) */
  quantity: number;
  category: 'minor' | 'terrain' | 'custom';
  /** If multiple physical tiles belong to 1 minor company (e.g. TW1 & TW2 -> 'TW') */
  minorGroup?: MinorId;
  cells: TriHexCellDef[];
  isCustom?: boolean;
}

export interface PlacedTriHex {
  instanceId: string;
  moduleId: string;
  anchorQ: number;
  anchorR: number;
  rotation: number; // 0..5
}

export interface LaidTile {
  tileId: string;
  rotation: number; // 0..5
}

export interface HexOverride {
  isCapital?: boolean;
  customValue?: number;
  customSlots?: number;
  suburbTokens?: number; // SU +10 tokens count
}

export interface CompanyState {
  id: CompanyId;
  kind: CompanyKind;
  active: boolean;
  trains: TrainType[];
  /** Minor traits inherited if this is a Major Corp */
  inheritedMinors: MinorId[];
  /** Effective token cap (e.g. from merger: replaced tokens + 2 additional) */
  tokenLimit?: number;
  /** Manual override toggles for route rules */
  hasOvernightOverride?: boolean;
  hasExpressOverride?: boolean;
}

export interface CompanyDef {
  id: CompanyId;
  kind: CompanyKind;
  name: string;
  nameJa: string;
  altName?: string;
  altNameJa?: string;
  color: string;
  textColor: string;
  maxTokens: number;
  powerTitleJa?: string;
  powerDescJa?: string;
}

export type DistantTileId = 'DD1' | 'DD2' | 'DD3';

export interface DistantRevenueTileDef {
  id: DistantTileId;
  label: string;
  values: PhaseValues;
}

export type DistantAssignments = Partial<Record<'M26' | 'M27' | 'M28', DistantTileId>>;

export interface SolverOptions {
  phase: GamePhase;
  ditsCountAsStops: boolean;
  allowLocalLines: boolean;
  maxResults: number;
}

export type GameMode = 'long' | 'short';

export interface MergerRecord {
  majorId: MajorId;
  initiatorId: MinorId;
  partnerId: MergePartnerId;
  /** Original tokens (for major/initiator/partner) at each hex:node key prior to merger */
  restoredNodeTokens: Record<string, CompanyId[]>;
  /** Snapshots of the involved companies' states prior to merger */
  prevCompanies: Partial<Record<CompanyId, CompanyState>>;
}

export interface AppState {
  placedModules: PlacedTriHex[];
  customModules: TriHexModuleDef[];
  /** Single-hex plain fillers added after map setup (stored as hexKey strings) */
  fillerPlainKeys: string[];
  laidTiles: Record<string, LaidTile>;
  /** Keyed by `${hexKey}:${nodeId}` -> array of CompanyIds */
  tokens: Record<string, CompanyId[]>;
  hexOverrides: Record<string, HexOverride>;
  distantAssignments: DistantAssignments;
  companies: Record<CompanyId, CompanyState>;
  mergerHistory?: MergerRecord[];
  selectedCompanyId: CompanyId;
  solverOptions: SolverOptions;
}
