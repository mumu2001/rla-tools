import type {
  DistantAssignments,
  DistantRevenueTileDef,
  DistantTileId,
  PlacedTriHex,
  TriHexCellDef,
  TriHexModuleDef,
} from '../types/game';

export const DISTANT_REVENUE_TILES: readonly DistantRevenueTileDef[] = [
  {
    id: 'DD1',
    label: '30 / 40 / 70 / 100',
    values: { yellow: 30, green: 40, purple: 70, gray: 100 },
  },
  {
    id: 'DD2',
    label: '20 / 30 / 50 / 80',
    values: { yellow: 20, green: 30, purple: 50, gray: 80 },
  },
  {
    id: 'DD3',
    label: '30 / 60 / 90 / 30',
    values: { yellow: 30, green: 60, purple: 90, gray: 30 },
  },
] as const;

export const DISTANT_REVENUE_TILE_MAP: Record<DistantTileId, DistantRevenueTileDef> =
  Object.fromEntries(DISTANT_REVENUE_TILES.map((d) => [d.id, d])) as Record<
    DistantTileId,
    DistantRevenueTileDef
  >;

export function randomizeDistantAssignments(
  activeDistantModules: readonly ('M26' | 'M27' | 'M28')[] = ['M26', 'M27', 'M28']
): DistantAssignments {
  const ids: DistantTileId[] = ['DD1', 'DD2', 'DD3'];
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const out: DistantAssignments = {};
  activeDistantModules.forEach((modId, idx) => {
    out[modId] = ids[idx];
  });
  return out;
}

const DEFAULT_DISTANT = { yellow: 0, green: 0, purple: 0, gray: 0 };

const plain = (slotIndex: 0 | 1 | 2): TriHexCellDef => ({
  slotIndex,
  terrain: 'plain',
  terrainCost: 0,
  feature: 'none',
  citySlots: 0,
  value: 0,
  blackBorderEdges: [],
});

const mountain = (slotIndex: 0 | 1 | 2): TriHexCellDef => ({
  slotIndex,
  terrain: 'mountain',
  terrainCost: 40,
  feature: 'none',
  citySlots: 0,
  value: 0,
  blackBorderEdges: [],
});

const water = (slotIndex: 0 | 1 | 2): TriHexCellDef => ({
  slotIndex,
  terrain: 'water',
  terrainCost: 0,
  feature: 'none',
  citySlots: 0,
  value: 0,
  blackBorderEdges: [],
});

const basicCity = (slotIndex: 0 | 1 | 2): TriHexCellDef => ({
  slotIndex,
  terrain: 'plain',
  terrainCost: 0,
  feature: 'city',
  citySlots: 1,
  value: 0,
  blackBorderEdges: [],
});

const blackBorder = (slotIndex: 0 | 1 | 2): TriHexCellDef => ({
  slotIndex,
  terrain: 'blackBorder',
  terrainCost: 0,
  feature: 'none',
  citySlots: 0,
  value: 0,
  blackBorderEdges: [],
});

/**
 * All 33 physical Tri-Hex Map Tiles from Railways of the Lost Atlas
 * (based on uploaded photos minors1.jpg, minors2.jpg, map12-16.jpg, map17-22.jpg, map23-28.jpg).
 *
 * Canonical Pointy-Top Tri-Hex slots (rotation = 0, tile numbers upright):
 *   slot 0: ( 0, 0) - Top
 *   slot 1: ( 0, 1) - Bottom-Right
 *   slot 2: (-1, 1) - Bottom-Left
 * Edges: 0=NE, 1=E, 2=SE, 3=SW, 4=W, 5=NW
 */
export const BUILTIN_MAP_MODULES: readonly TriHexModuleDef[] = [
  // ==================== MINOR COMPANY MODULES (#1 - #11) ====================
  {
    id: 'M01',
    code: '#1',
    name: 'Expansive (XS)',
    nameJa: 'EXPANSIVE (XS)',
    quantity: 1,
    category: 'minor',
    cells: [
      {
        slotIndex: 0,
        terrain: 'plain',
        terrainCost: 0,
        feature: 'city',
        citySlots: 1,
        value: 20,
        label: 'XS',
        minorHome: 'XS',
        blackBorderEdges: [],
      },
      mountain(1),
      plain(2),
    ],
  },
  {
    id: 'M02',
    code: '#2',
    name: 'Mining (EM)',
    nameJa: 'MINING (EM)',
    quantity: 1,
    category: 'minor',
    cells: [
      {
        slotIndex: 0,
        terrain: 'plain',
        terrainCost: 0,
        feature: 'mine',
        citySlots: 1,
        value: 20,
        label: 'EM',
        minorHome: 'EM',
        preprintedColor: 'yellow',
        blackBorderEdges: [],
        printedNodes: [
          { id: 'c2', kind: 'city', slots: 1, value: 30, x: 0, y: -0.38 },
          { id: 'c', kind: 'city', slots: 1, value: 20, x: 0, y: 0.28 },
        ],
        printedSegments: [
          { a: { type: 'node', nodeId: 'c2' }, b: { type: 'node', nodeId: 'c' } },
          { a: { type: 'node', nodeId: 'c' }, b: { type: 'port', edge: 2 } },
        ],
      },
      plain(1),
      mountain(2),
    ],
  },
  {
    id: 'M03',
    code: '#3',
    name: 'Agricultural (AG)',
    nameJa: 'AGRICULTURAL (AG)',
    quantity: 1,
    category: 'minor',
    cells: [
      basicCity(0),
      {
        slotIndex: 1,
        terrain: 'plain',
        terrainCost: 0,
        feature: 'city',
        citySlots: 1,
        value: 20,
        label: 'AG',
        minorHome: 'AG',
        blackBorderEdges: [],
      },
      plain(2),
    ],
  },
  {
    id: 'M04',
    code: '#4',
    name: 'Resourceful (RE)',
    nameJa: 'RESOURCEFUL (RE)',
    quantity: 1,
    category: 'minor',
    cells: [
      basicCity(0),
      {
        slotIndex: 1,
        terrain: 'plain',
        terrainCost: 0,
        feature: 'city',
        citySlots: 1,
        value: 20,
        label: 'RE',
        minorHome: 'RE',
        blackBorderEdges: [],
      },
      plain(2),
    ],
  },
  {
    id: 'M05',
    code: '#5',
    name: 'Express (XR)',
    nameJa: 'EXPRESS (XR)',
    quantity: 1,
    category: 'minor',
    cells: [
      plain(0),
      {
        slotIndex: 1,
        terrain: 'plain',
        terrainCost: 0,
        feature: 'city',
        citySlots: 1,
        value: 20,
        label: 'XR',
        minorHome: 'XR',
        blackBorderEdges: [],
      },
      water(2),
    ],
  },
  {
    id: 'M06',
    code: '#6',
    name: 'Suburban (SU)',
    nameJa: 'SUBURBAN (SU)',
    quantity: 1,
    category: 'minor',
    cells: [
      mountain(0),
      basicCity(1),
      {
        slotIndex: 2,
        terrain: 'plain',
        terrainCost: 0,
        feature: 'city',
        citySlots: 1,
        value: 20,
        label: 'SU',
        minorHome: 'SU',
        blackBorderEdges: [],
      },
    ],
  },
  {
    id: 'M07',
    code: '#7',
    name: 'Port (NP)',
    nameJa: 'PORT (NP)',
    quantity: 1,
    category: 'minor',
    cells: [
      blackBorder(0),
      {
        slotIndex: 1,
        terrain: 'plain',
        terrainCost: 0,
        feature: 'port',
        citySlots: 1,
        value: 30,
        label: 'NP',
        minorHome: 'NP',
        preprintedColor: 'yellow',
        blackBorderEdges: [],
        printedNodes: [
          { id: 'c2', kind: 'city', slots: 1, value: 30, x: 0.36, y: 0.21 },
          { id: 'c', kind: 'city', slots: 1, value: 30, x: -0.22, y: 0.34 },
        ],
        printedSegments: [
          { a: { type: 'node', nodeId: 'c2' }, b: { type: 'port', edge: 1 } },
          { a: { type: 'node', nodeId: 'c2' }, b: { type: 'port', edge: 2 } },
          { a: { type: 'node', nodeId: 'c' }, b: { type: 'port', edge: 3 } },
        ],
      },
      basicCity(2),
    ],
  },
  {
    id: 'M08',
    code: '#8',
    name: 'Tunnel (TU)',
    nameJa: 'TUNNEL (TU)',
    quantity: 1,
    category: 'minor',
    cells: [
      mountain(0),
      {
        slotIndex: 1,
        terrain: 'mountain',
        terrainCost: 40,
        feature: 'city',
        citySlots: 1,
        value: 20,
        label: 'TU',
        minorHome: 'TU',
        blackBorderEdges: [],
      },
      basicCity(2),
    ],
  },
  {
    id: 'M09',
    code: '#9',
    name: 'Bridging (BR)',
    nameJa: 'BRIDGING (BR)',
    quantity: 1,
    category: 'minor',
    cells: [
      water(0),
      plain(1),
      {
        slotIndex: 2,
        terrain: 'water',
        terrainCost: 0,
        feature: 'port',
        citySlots: 1,
        value: 30,
        label: 'BR',
        minorHome: 'BR',
        preprintedColor: 'blue',
        blackBorderEdges: [],
        printedNodes: [{ id: 'c', kind: 'city', slots: 1, value: 30, x: 0, y: 0 }],
        printedSegments: [
          { a: { type: 'node', nodeId: 'c' }, b: { type: 'port', edge: 0 } },
          { a: { type: 'node', nodeId: 'c' }, b: { type: 'port', edge: 1 } },
          { a: { type: 'node', nodeId: 'c' }, b: { type: 'port', edge: 2 } },
          { a: { type: 'node', nodeId: 'c' }, b: { type: 'port', edge: 3 } },
        ],
      },
    ],
  },
  {
    id: 'M10',
    code: '#10',
    name: 'Overnight (ON)',
    nameJa: 'OVERNIGHT (ON)',
    quantity: 1,
    category: 'minor',
    cells: [
      basicCity(0),
      {
        slotIndex: 1,
        terrain: 'plain',
        terrainCost: 0,
        feature: 'city',
        citySlots: 1,
        value: 20,
        label: 'ON',
        minorHome: 'ON',
        blackBorderEdges: [],
      },
      water(2),
    ],
  },
  {
    id: 'M11',
    code: '#11',
    name: 'Spacious (SP)',
    nameJa: 'SPACIOUS (SP)',
    quantity: 1,
    category: 'minor',
    cells: [
      water(0),
      plain(1),
      {
        slotIndex: 2,
        terrain: 'plain',
        terrainCost: 0,
        feature: 'city',
        citySlots: 1,
        value: 20,
        label: 'SP',
        minorHome: 'SP',
        preprintedColor: 'gray',
        blackBorderEdges: [],
        printedNodes: [{ id: 'c', kind: 'city', slots: 1, value: 20, x: 0, y: 0 }],
        printedSegments: [
          { a: { type: 'node', nodeId: 'c' }, b: { type: 'port', edge: 1 } },
          { a: { type: 'node', nodeId: 'c' }, b: { type: 'port', edge: 2 } },
          { a: { type: 'node', nodeId: 'c' }, b: { type: 'port', edge: 3 } },
          { a: { type: 'node', nodeId: 'c' }, b: { type: 'port', edge: 4 } },
        ],
      },
    ],
  },
  // ==================== LANDMARKS MINOR MODULES (#L1 - #L3, #TW1 - #TW2) ====================
  {
    id: 'ML1',
    code: '#L1',
    name: 'Circus (CI)',
    nameJa: 'CIRCUS (CI)',
    quantity: 1,
    category: 'minor',
    cells: [
      {
        slotIndex: 0,
        terrain: 'plain',
        terrainCost: 0,
        feature: 'city',
        citySlots: 1,
        value: 20,
        label: 'CI',
        minorHome: 'CI',
        blackBorderEdges: [],
      },
      mountain(1),
      water(2),
    ],
  },
  {
    id: 'ML2',
    code: '#L2',
    name: 'Manifacturing (MA)',
    nameJa: 'MANIFACTURING (MA)',
    quantity: 1,
    category: 'minor',
    cells: [
      basicCity(0),
      {
        slotIndex: 1,
        terrain: 'plain',
        terrainCost: 0,
        feature: 'city',
        citySlots: 1,
        value: 20,
        label: 'MA',
        minorHome: 'MA',
        blackBorderEdges: [],
      },
      mountain(2),
    ],
  },
  {
    id: 'ML3',
    code: '#L3',
    name: 'Coupling (CO)',
    nameJa: 'COUPLING (CO)',
    quantity: 1,
    category: 'minor',
    cells: [
      plain(0),
      {
        slotIndex: 1,
        terrain: 'plain',
        terrainCost: 0,
        feature: 'city',
        citySlots: 1,
        value: 20,
        label: 'CO',
        minorHome: 'CO',
        blackBorderEdges: [],
      },
      plain(2),
    ],
  },
  {
    id: 'MTW1',
    code: '#TW1',
    name: 'Twin Home 1 (TW)',
    nameJa: 'TWIN 本拠地1 (TW)',
    quantity: 1,
    category: 'minor',
    minorGroup: 'TW',
    cells: [
      plain(0),
      {
        slotIndex: 1,
        terrain: 'plain',
        terrainCost: 0,
        feature: 'city',
        citySlots: 1,
        value: 20,
        label: 'TW',
        minorHome: 'TW',
        blackBorderEdges: [],
      },
    ],
  },
  {
    id: 'MTW2',
    code: '#TW2',
    name: 'Twin Home 2 (TW)',
    nameJa: 'TWIN 本拠地2 (TW)',
    quantity: 1,
    category: 'minor',
    minorGroup: 'TW',
    cells: [
      mountain(0),
      {
        slotIndex: 1,
        terrain: 'plain',
        terrainCost: 0,
        feature: 'city',
        citySlots: 1,
        value: 20,
        label: 'TW',
        minorHome: 'TW',
        blackBorderEdges: [],
      },
    ],
  },

  // ==================== TERRAIN MODULES (#12 - #28) ====================
  {
    id: 'M12',
    code: '#12',
    name: 'All Plains',
    nameJa: '平地×3 (×2枚)',
    quantity: 2,
    category: 'terrain',
    cells: [plain(0), plain(1), plain(2)],
  },
  {
    id: 'M13',
    code: '#13',
    name: 'Double Water',
    nameJa: '平地・水域×2 (×2枚)',
    quantity: 2,
    category: 'terrain',
    cells: [plain(0), water(1), water(2)],
  },
  {
    id: 'M14',
    code: '#14',
    name: 'Mountain & Water',
    nameJa: '山・平地・水域 (×2枚)',
    quantity: 2,
    category: 'terrain',
    cells: [mountain(0), plain(1), water(2)],
  },
  {
    id: 'M15',
    code: '#15',
    name: 'City & Mountain',
    nameJa: '都市・平地・山 (×2枚)',
    quantity: 2,
    category: 'terrain',
    cells: [basicCity(0), plain(1), mountain(2)],
  },
  {
    id: 'M16',
    code: '#16',
    name: 'Single City Plains',
    nameJa: '都市・平地×2 (×2枚)',
    quantity: 2,
    category: 'terrain',
    cells: [basicCity(0), plain(1), plain(2)],
  },
  {
    id: 'M17',
    code: '#17',
    name: 'City & Peak',
    nameJa: '都市・山・平地',
    quantity: 1,
    category: 'terrain',
    cells: [basicCity(0), mountain(1), plain(2)],
  },
  {
    id: 'M18',
    code: '#18',
    name: 'Lakeside City',
    nameJa: '平地・都市・水域',
    quantity: 1,
    category: 'terrain',
    cells: [plain(0), basicCity(1), water(2)],
  },
  {
    id: 'M19',
    code: '#19',
    name: 'Twin Cities',
    nameJa: '都市×2・平地',
    quantity: 1,
    category: 'terrain',
    cells: [basicCity(0), basicCity(1), plain(2)],
  },
  {
    id: 'M20',
    code: '#20',
    name: 'Mountain Pass Cities',
    nameJa: '都市×2・山',
    quantity: 1,
    category: 'terrain',
    cells: [basicCity(0), mountain(1), basicCity(2)],
  },
  {
    id: 'M21',
    code: '#21',
    name: 'Adaptive (AD)',
    nameJa: 'ADAPTIVE (AD)',
    quantity: 1,
    category: 'minor',
    cells: [basicCity(0), basicCity(1), basicCity(2)],
  },
  {
    id: 'M22',
    code: '#22',
    name: 'Alpine Range',
    nameJa: '山岳×3',
    quantity: 1,
    category: 'terrain',
    cells: [mountain(0), mountain(1), mountain(2)],
  },
  {
    id: 'M23',
    code: '#23',
    name: 'Border Plains',
    nameJa: '黒枠・平地×2',
    quantity: 1,
    category: 'terrain',
    cells: [blackBorder(0), plain(1), plain(2)],
  },
  {
    id: 'M24',
    code: '#24',
    name: 'Border Coast',
    nameJa: '黒枠・水域・平地',
    quantity: 1,
    category: 'terrain',
    cells: [blackBorder(0), water(1), plain(2)],
  },
  {
    id: 'M25',
    code: '#25',
    name: 'Border City',
    nameJa: '黒枠・平地・都市',
    quantity: 1,
    category: 'terrain',
    cells: [blackBorder(0), plain(1), basicCity(2)],
  },
  {
    id: 'M26',
    code: '#26',
    name: 'Tradeways (Off-Board)',
    nameJa: 'TRADEWAYS (黒枠・盤外)',
    quantity: 1,
    category: 'terrain',
    cells: [
      blackBorder(0),
      plain(1),
      {
        slotIndex: 2,
        terrain: 'offboard',
        terrainCost: 0,
        feature: 'offboard',
        citySlots: 0,
        value: DEFAULT_DISTANT,
        usesDistantCard: true,
        label: 'TRADEWAYS',
        blackBorderEdges: [],
        printedNodes: [{ id: 'ob', kind: 'offboard', value: DEFAULT_DISTANT, x: 0, y: 0 }],
        printedSegments: [{ a: { type: 'port', edge: 1 }, b: { type: 'node', nodeId: 'ob' } }],
      },
    ],
  },
  {
    id: 'M27',
    code: '#27',
    name: 'Eagle Bay (Off-Board)',
    nameJa: 'EAGLE BAY (黒枠・盤外2)',
    quantity: 1,
    category: 'terrain',
    cells: [
      blackBorder(0),
      {
        slotIndex: 1,
        terrain: 'offboard',
        terrainCost: 0,
        feature: 'offboard',
        citySlots: 0,
        value: DEFAULT_DISTANT,
        usesDistantCard: true,
        label: 'EAGLE BAY',
        blackBorderEdges: [],
        printedNodes: [{ id: 'ob', kind: 'offboard', value: DEFAULT_DISTANT, x: 0, y: 0 }],
        printedSegments: [{ a: { type: 'port', edge: 1 }, b: { type: 'node', nodeId: 'ob' } }],
      },
      {
        slotIndex: 2,
        terrain: 'offboard',
        terrainCost: 0,
        feature: 'offboard',
        citySlots: 0,
        value: DEFAULT_DISTANT,
        usesDistantCard: true,
        label: 'EAGLE BAY',
        blackBorderEdges: [],
        printedNodes: [{ id: 'ob', kind: 'offboard', value: DEFAULT_DISTANT, x: 0, y: 0 }],
        printedSegments: [
          { a: { type: 'port', edge: 2 }, b: { type: 'node', nodeId: 'ob' } },
          { a: { type: 'port', edge: 4 }, b: { type: 'node', nodeId: 'ob' } },
        ],
      },
    ],
  },
  {
    id: 'M28',
    code: '#28',
    name: 'Starlight (Off-Board)',
    nameJa: 'STARLIGHT (黒枠・盤外2)',
    quantity: 1,
    category: 'terrain',
    cells: [
      blackBorder(0),
      {
        slotIndex: 1,
        terrain: 'offboard',
        terrainCost: 0,
        feature: 'offboard',
        citySlots: 0,
        value: DEFAULT_DISTANT,
        usesDistantCard: true,
        label: 'STARLIGHT',
        blackBorderEdges: [],
        printedNodes: [{ id: 'ob', kind: 'offboard', value: DEFAULT_DISTANT, x: 0, y: 0 }],
        printedSegments: [
          { a: { type: 'port', edge: 1 }, b: { type: 'node', nodeId: 'ob' } },
          { a: { type: 'port', edge: 3 }, b: { type: 'node', nodeId: 'ob' } },
        ],
      },
      {
        slotIndex: 2,
        terrain: 'offboard',
        terrainCost: 0,
        feature: 'offboard',
        citySlots: 0,
        value: DEFAULT_DISTANT,
        usesDistantCard: true,
        label: 'STARLIGHT',
        blackBorderEdges: [],
        printedNodes: [{ id: 'ob', kind: 'offboard', value: DEFAULT_DISTANT, x: 0, y: 0 }],
        printedSegments: [{ a: { type: 'port', edge: 4 }, b: { type: 'node', nodeId: 'ob' } }],
      },
    ],
  },
];

export interface MapPreset {
  id: string;
  nameJa: string;
  descJa: string;
  modules: PlacedTriHex[];
}

/**
 * Sample 6-module flat-top preset built strictly with legal 3-edge & black-border rules.
 * M03 (AG) + M12 + M16 + M06 (SU) + M10 (ON) + M26 (TRADEWAYS)
 */
export const SAMPLE_PRESET_MAPS: readonly MapPreset[] = [
  {
    id: 'intro-6',
    nameJa: 'サンプルマップ (6モジュール)',
    descJa: '平地・都市・遠隔地(TRADEWAYS)を含む実物モジュール準拠マップ',
    modules: [
      { instanceId: 'p1', moduleId: 'M03', anchorQ: 0, anchorR: 0, rotation: 0 },
      { instanceId: 'p2', moduleId: 'M16', anchorQ: 2, anchorR: -1, rotation: 1 },
      { instanceId: 'p3', moduleId: 'M12', anchorQ: 2, anchorR: 0, rotation: 0 },
      { instanceId: 'p4', moduleId: 'M06', anchorQ: 0, anchorR: -1, rotation: 1 },
      { instanceId: 'p5', moduleId: 'M10', anchorQ: -2, anchorR: 0, rotation: 0 },
      { instanceId: 'p6', moduleId: 'M26', anchorQ: 2, anchorR: -3, rotation: 0 },
    ],
  },
];
