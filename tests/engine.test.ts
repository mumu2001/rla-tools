import assert from 'node:assert/strict';
import test from 'node:test';
import { COMPANY_MAP, createInitialCompanies, MAJOR_COMPANIES, TRAIN_TYPES } from '../src/data/companies.ts';
import {
  BUILTIN_MAP_MODULES,
  DISTANT_REVENUE_TILES,
  randomizeDistantAssignments,
  SAMPLE_PRESET_MAPS,
} from '../src/data/mapModules.ts';
import { TILE_COLOR_META, TRACK_TILE_MAP } from '../src/data/trackTiles.ts';
import {
  canPlaceSuburbToken,
  canToggleCompanyToken,
  checkTilePlacement,
  countCompanyTokens,
  countSuburbTokens,
  executeCompanyMerger,
  findConnectedMergeMinors,
  getMergedMinorIds,
  getSuburbTokenOwnerId,
  getUnmergedHomeMinorOnHex,
  getUnmergedMinorsOnHex,
  isBasicCityHexForAdaptiveHome,
  isBasicCityTileHex,
  isMajorCompanyEstablished,
  MAX_SUBURB_TOKENS,
  resolveHex,
  undoCompanyMerger,
  type ResolvedHex,
} from '../src/engine/board.ts';
import {
  buildPortArcPath,
  clampBoardZoom,
  computeAnchoredZoom,
  edgeMidpoint,
  hexKey,
  hexToPixel,
  neighborCoord,
  oppositeEdge,
  pixelToHex,
  rotateAxialCW,
} from '../src/engine/hex.ts';
import {
  autoGenerateMap,
  buildRemainingModulePool,
  buildWorldHexMap,
  collectMinorHomeTokens,
  computePlainFillers,
  countPlacedMinorModules,
  findValidPlacements,
  getEffectiveModuleQuantity,
  getMinorPlacementLimit,
  getPresentMinorIds,
  getTotalPhysicalTarget,
  validateTriHexPlacement,
} from '../src/engine/mapBuilder.ts';
import {
  applyDecodedMapToState,
  decodeMapInput,
  encodeMapCode,
} from '../src/engine/mapStorage.ts';
import { solveCompanyRevenue } from '../src/engine/routeSolver.ts';
import type { CompanyId, LaidTile, PlacedTriHex } from '../src/types/game.ts';

const TEST_DISTANT_ASSIGNMENTS = { M26: 'DD1' as const, M27: 'DD2' as const, M28: 'DD3' as const };

test('DISTANT_REVENUE_TILES and randomizeDistantAssignments match the 3 physical tokens', () => {
  assert.equal(DISTANT_REVENUE_TILES.length, 3);
  const rand = randomizeDistantAssignments();
  const vals = [rand.M26, rand.M27, rand.M28].sort();
  assert.deepEqual(vals, ['DD1', 'DD2', 'DD3']);
});

test('BUILTIN_MAP_MODULES sums to 38 physical tiles (16 minor companies + Landmarks + terrain/offboard)', () => {
  const total = BUILTIN_MAP_MODULES.reduce((sum, m) => sum + m.quantity, 0);
  assert.equal(total, 38);
  for (const id of ['M12', 'M13', 'M14', 'M15', 'M16']) {
    const mod = BUILTIN_MAP_MODULES.find((m) => m.id === id);
    assert.equal(mod?.quantity, 2);
  }
  const twMods = BUILTIN_MAP_MODULES.filter((m) => m.minorGroup === 'TW');
  assert.equal(twMods.length, 2);
  assert.equal(twMods[0].cells.length, 2);
  assert.equal(twMods[1].cells.length, 2);
});

test('rotateAxialCW cycles 6 times back to original coordinate', () => {
  let c = { q: 1, r: -1 };
  for (let i = 0; i < 6; i++) {
    c = rotateAxialCW(c.q, c.r, 1);
  }
  assert.deepEqual(c, { q: 1, r: -1 });
});

test('buildPortArcPath produces circular arcs for quick/slow curves and straight lines for opposite ports', () => {
  const r = 40;
  const quick = buildPortArcPath(0, 1, edgeMidpoint(0, r), edgeMidpoint(1, r), r);
  assert.ok(quick.includes(' A 20.0 20.0 0 0 0 '));
  const slow = buildPortArcPath(0, 2, edgeMidpoint(0, r), edgeMidpoint(2, r), r);
  assert.ok(slow.includes(' A 60.0 60.0 0 0 0 '));
  const straight = buildPortArcPath(0, 3, edgeMidpoint(0, r), edgeMidpoint(3, r), r);
  assert.ok(straight.includes(' L '));
});

test('neighborCoord + oppositeEdge is symmetric on pointy-top hexes', () => {
  for (let edge = 0; edge < 6; edge++) {
    const nb = neighborCoord(2, -3, edge);
    const back = neighborCoord(nb.q, nb.r, oppositeEdge(edge));
    assert.deepEqual(back, { q: 2, r: -3 });
  }
});

test('pixelToHex inverts hexToPixel accurately for drag-and-drop snapping', () => {
  for (let q = -4; q <= 4; q++) {
    for (let r = -4; r <= 4; r++) {
      const pt = hexToPixel(q, r, 52);
      const back = pixelToHex(pt.x + 4, pt.y - 3, 52);
      assert.deepEqual(back, { q, r });
    }
  }
});

test('SAMPLE_PRESET_MAPS[0] builds valid non-overlapping map obeying 3-edge & black-border rules', () => {
  const preset = SAMPLE_PRESET_MAPS[0];
  const placedSoFar: PlacedTriHex[] = [];
  for (const modPlacement of preset.modules) {
    const modDef = BUILTIN_MAP_MODULES.find((m) => m.id === modPlacement.moduleId);
    assert.ok(modDef, `Module ${modPlacement.moduleId} should exist`);
    const worldBefore = buildWorldHexMap(placedSoFar, BUILTIN_MAP_MODULES);
    const res = validateTriHexPlacement(
      worldBefore,
      modDef,
      modPlacement.anchorQ,
      modPlacement.anchorR,
      modPlacement.rotation
    );
    assert.equal(
      res.valid,
      true,
      `Placement ${modPlacement.instanceId} (${modPlacement.moduleId}) invalid: ${res.reason}`
    );
    placedSoFar.push(modPlacement);
  }
  const finalWorld = buildWorldHexMap(placedSoFar, BUILTIN_MAP_MODULES);
  assert.equal(finalWorld.size, preset.modules.length * 3);
});

test('collectMinorHomeTokens assigns home tokens on placed minor company modules', () => {
  const tokens = collectMinorHomeTokens(SAMPLE_PRESET_MAPS[0].modules, BUILTIN_MAP_MODULES);
  // M03 at (0,0) rot=0 has AG on slot 1 = (0,1)
  assert.deepEqual(tokens['0,1:c'], ['AG']);
  // Preset also includes M06 (SU) and M10 (ON)
  const values = Object.values(tokens).flat();
  assert.ok(values.includes('AG'));
  assert.ok(values.includes('SU'));
  assert.ok(values.includes('ON'));

  // M02 (MINING / EM) has home city 'c' at value 20 and secondary city 'c2' at value 30
  const emWorld = buildWorldHexMap(
    [{ instanceId: 'em1', moduleId: 'M02', anchorQ: 0, anchorR: 0, rotation: 0 }],
    BUILTIN_MAP_MODULES
  );
  const emResolved = resolveHex(emWorld.get('0,0')!, undefined, undefined, 'yellow');
  const homeNode = emResolved.nodes.find((n) => n.id === 'c');
  const sideNode = emResolved.nodes.find((n) => n.id === 'c2');
  assert.equal(homeNode?.totalValue, 20);
  assert.equal(sideNode?.totalValue, 30);

  // M07 (PORT / NP) at (0,0) rot=0 has NP home on slot 1 = (0,1) with two 30-cities
  const npWorld = buildWorldHexMap(
    [{ instanceId: 'np1', moduleId: 'M07', anchorQ: 0, anchorR: 0, rotation: 0 }],
    BUILTIN_MAP_MODULES
  );
  const npResolved = resolveHex(npWorld.get('0,1')!, undefined, undefined, 'yellow');
  assert.equal(npResolved.base.terrain, 'plain');
  assert.equal(npResolved.nodes.find((n) => n.id === 'c')?.totalValue, 30);
  assert.equal(npResolved.nodes.find((n) => n.id === 'c2')?.totalValue, 30);
  assert.equal(npResolved.segments.length, 3);
});

test('autoGenerateMap places physical pool cleanly with zero black-border violations', () => {
  const pool = buildRemainingModulePool([], BUILTIN_MAP_MODULES).slice(0, 14);
  const { placed } = autoGenerateMap([], BUILTIN_MAP_MODULES, pool);
  assert.ok(placed.length >= 10, `Expected >= 10 placed modules, got ${placed.length}`);
  const world = buildWorldHexMap(placed, BUILTIN_MAP_MODULES);
  const modById = new Map(BUILTIN_MAP_MODULES.map((m) => [m.id, m]));
  const expectedHexCount = placed.reduce((sum, p) => sum + (modById.get(p.moduleId)?.cells.length ?? 0), 0);
  assert.equal(world.size, expectedHexCount);
});

test('findValidPlacements rejects touching blackBorder hexes', () => {
  // M23 has blackBorder on slot 0 (0,0), plain on (1,-1) and (1,0)
  const m12 = BUILTIN_MAP_MODULES.find((m) => m.id === 'M12')!;
  const placed: PlacedTriHex[] = [{ instanceId: 'x1', moduleId: 'M23', anchorQ: 0, anchorR: 0, rotation: 0 }];
  const world = buildWorldHexMap(placed, BUILTIN_MAP_MODULES);

  const candidates = findValidPlacements(placed, BUILTIN_MAP_MODULES, m12);
  // M23 only has 2 non-blackBorder hexes (1,-1) and (1,0), wait: can a tri-hex touch 3 edges of just 2 hexes?
  // Yes! A tri-hex wrapping around the outer corner of (1,-1) and (1,0) shares 3 edges with those 2 hexes!
  for (const c of candidates) {
    const check = validateTriHexPlacement(world, m12, c.anchorQ, c.anchorR, c.rotation);
    assert.equal(check.valid, true);
    assert.ok(check.sharedEdges >= 3);
  }

  // Manual placement mode (requireThreeEdges: false) allows < 3 shared edges unless blackBorder or overlap occurs
  const detachedCheckStrict = validateTriHexPlacement(world, m12, 10, 0, 0);
  assert.equal(detachedCheckStrict.valid, false);
  const detachedCheckManual = validateTriHexPlacement(world, m12, 10, 0, 0, {
    requireThreeEdges: false,
  });
  assert.equal(detachedCheckManual.valid, true);
  assert.equal(detachedCheckManual.sharedEdges, 0);
});

test('checkTilePlacement enforces upgrade order, track preservation, special tiles, and blackBorder blocking', () => {
  // Use M25: slot 0 (0,0)=blackBorder, slot 1 (0,1)=plain, slot 2 (-1,1)=basicCity
  const world = buildWorldHexMap(
    [{ instanceId: 'b1', moduleId: 'M25', anchorQ: 0, anchorR: 0, rotation: 0 }],
    BUILTIN_MAP_MODULES
  );
  const bbHex = world.get(hexKey(0, 0))!;
  const cityHex = world.get(hexKey(-1, 1))!;
  const t57 = TRACK_TILE_MAP['57'];
  const t611 = TRACK_TILE_MAP['611'];

  // Cannot lay track on a blackBorder hex
  assert.equal(checkTilePlacement(bbHex, TRACK_TILE_MAP['9'], 0, undefined, true, world).valid, false);

  // City at (-1,1) touches blackBorder (0,0) via edge 0 (NE)!
  // #57 at rot=0 has ports 0 (NE) and 3 (SW) -> points into blackBorder (0,0), so rejected!
  assert.equal(checkTilePlacement(cityHex, t57, 0, undefined, true, world).valid, false);

  // #57 at rot=1 has ports 1 (E) and 4 (W) -> legal!
  assert.equal(checkTilePlacement(cityHex, t57, 1, undefined, true, world).valid, true);

  // Upgrade #57 rot=1 (ports 1, 4) -> #611 rot=0 (ports 0,1,2,3,5 misses 4) -> invalid!
  assert.equal(
    checkTilePlacement(cityHex, t611, 0, { tileId: '57', rotation: 1 }, true, world).valid,
    false
  );

  // Upgrade #57 rot=1 (ports 1, 4) -> #611 rot=1 (ports 1,2,3,4,0 covers 1 & 4) -> valid!
  assert.equal(
    checkTilePlacement(cityHex, t611, 1, { tileId: '57', rotation: 1 }, true, world).valid,
    true
  );

  // Un-tiled basic city has 0 revenue; laying yellow #57 gives 20 revenue
  const untiledBasic = resolveHex(world.get(hexKey(-1, 1))!, undefined, undefined, 'yellow');
  assert.equal(untiledBasic.nodes.find((n) => n.id === 'c')?.totalValue, 0);
  const tiledBasic = resolveHex(
    world.get(hexKey(-1, 1))!,
    { tileId: '57', rotation: 1 },
    undefined,
    'yellow'
  );
  assert.equal(tiledBasic.nodes.find((n) => n.id === 'c')?.totalValue, 20);

  // M11 (SPACIOUS / SP) slot 2 at (-1,1) is preprinted gray -> cannot be upgraded!
  const spWorld = buildWorldHexMap(
    [{ instanceId: 'sp1', moduleId: 'M11', anchorQ: 0, anchorR: 0, rotation: 0 }],
    BUILTIN_MAP_MODULES
  );
  const spHex = spWorld.get(hexKey(-1, 1))!;
  assert.equal(spHex.preprintedColor, 'gray');
  assert.equal(checkTilePlacement(spHex, TRACK_TILE_MAP['G50'], 0, undefined, true, spWorld).valid, false);
  assert.equal(checkTilePlacement(spHex, t611, 0, undefined, true, spWorld).valid, false);

  // Yellow Capital tiles (CAP1=straight, CAP2=slow/gentle, CAP3=quick/sharp): value 40, qty 1 each
  const cap1 = TRACK_TILE_MAP['CAP1'];
  const cap2 = TRACK_TILE_MAP['CAP2'];
  const cap3 = TRACK_TILE_MAP['CAP3'];
  assert.equal(cap1.quantity, 1);
  assert.equal(cap2.quantity, 1);
  assert.equal(cap3.quantity, 1);
  assert.equal(TRACK_TILE_MAP['57'].quantity, 7);
  assert.equal(TRACK_TILE_MAP['5'].quantity, 7);
  assert.equal(TRACK_TILE_MAP['6'].quantity, 5);
  assert.equal(TRACK_TILE_MAP['9'].quantity, 13);
  assert.equal(TRACK_TILE_MAP['8'].quantity, 14);
  assert.equal(TRACK_TILE_MAP['7'].quantity, 6);
  assert.equal(TRACK_TILE_MAP['291'], undefined);
  assert.equal(TRACK_TILE_MAP['292'], undefined);
  assert.equal(TRACK_TILE_MAP['293'], undefined);
  assert.equal(TILE_COLOR_META.purple.labelJa, '紫');

  // Replaced green catalog check: old obsolete green tiles removed, new green track/city/special tiles present
  for (const oldId of ['80', '81', '82', '83', '87', '88', '619', 'LA1', 'LA2']) {
    assert.equal(TRACK_TILE_MAP[oldId], undefined);
  }
  assert.equal(TRACK_TILE_MAP['23'].quantity, 4);
  assert.equal(TRACK_TILE_MAP['24'].quantity, 4);
  assert.equal(TRACK_TILE_MAP['25'].quantity, 2);
  for (const id of ['16', '19', '20', '26', '27', '28', '29', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6']) {
    assert.equal(TRACK_TILE_MAP[id].quantity, 1);
    assert.equal(TRACK_TILE_MAP[id].category, 'plain');
  }
  const emG = TRACK_TILE_MAP['EM-G'];
  const npG = TRACK_TILE_MAP['NP-G'];
  const capY = TRACK_TILE_MAP['CAP-Y'];
  const capK = TRACK_TILE_MAP['CAP-K'];
  const capX = TRACK_TILE_MAP['CAP-X'];
  const g14 = TRACK_TILE_MAP['14'];
  const g15 = TRACK_TILE_MAP['15'];
  const gY = TRACK_TILE_MAP['G-Y'];
  assert.ok(emG && npG && capY && capK && capX && g14 && g15 && gY);
  assert.equal(emG.quantity, 1);
  assert.equal(npG.quantity, 1);
  assert.equal(capY.quantity, 1);
  assert.equal(capK.quantity, 2);
  assert.equal(capX.quantity, 2);
  assert.equal(g14.quantity, 4);
  assert.equal(g15.quantity, 5);
  assert.equal(gY.quantity, 4);
  // Regular city #57 (rot=2: ports 2,5, avoids blackBorder edge 0) upgrades cleanly to #15 (rot=0: ports 2,3,4,5)
  assert.equal(checkTilePlacement(cityHex, g15, 0, { tileId: '57', rotation: 2 }, true, world, false).valid, true);
  assert.equal(checkTilePlacement(cityHex, g14, 0, { tileId: '57', rotation: 2 }, true, world, true).valid, false);

  // Regular basic city rejects CAP1 & Green Capitals; Capital city accepts CAP1 (40) -> CAP-X (50, 2 slots)
  assert.equal(checkTilePlacement(cityHex, cap1, 1, undefined, true, world, false).valid, false);
  assert.equal(checkTilePlacement(cityHex, capX, 1, undefined, true, world, false).valid, false);
  assert.equal(checkTilePlacement(cityHex, t57, 1, undefined, true, world, true).valid, false);
  assert.equal(checkTilePlacement(cityHex, cap1, 1, undefined, true, world, true).valid, true);
  const laidCap = resolveHex(cityHex, { tileId: 'CAP1', rotation: 1 }, { isCapital: true }, 'yellow');
  assert.equal(laidCap.nodes.find((n) => n.id === 'c')?.totalValue, 40);
  assert.equal(checkTilePlacement(cityHex, capX, 2, { tileId: 'CAP1', rotation: 1 }, true, world, true).valid, true);
  const laidCapGreen = resolveHex(cityHex, { tileId: 'CAP-X', rotation: 2 }, { isCapital: true }, 'green');
  assert.equal(laidCapGreen.nodes.find((n) => n.id === 'c')?.totalValue, 50);
  assert.equal(laidCapGreen.nodes.find((n) => n.id === 'c')?.slots, 2);

  // EM-G upgrades M02 (30 + 50 connected cities) & NP-G upgrades M07 (60 cities)
  const emWorld = buildWorldHexMap(
    [{ instanceId: 'em', moduleId: 'M02', anchorQ: 0, anchorR: 0, rotation: 0 }],
    BUILTIN_MAP_MODULES
  );
  const emHex = emWorld.get(hexKey(0, 0))!;
  assert.equal(checkTilePlacement(emHex, emG, 0, undefined, true, emWorld).valid, true);
  assert.equal(checkTilePlacement(emHex, emG, 2, undefined, true, emWorld).valid, false);
  assert.equal(checkTilePlacement(cityHex, emG, 0, undefined, true, world).valid, false);
  // #9 (rot=1: 1-4) upgrades to #23 (rot=1: 1-4, 1-5) on plain hex (0,1)
  const plainHex = emWorld.get(hexKey(0, 1))!;
  assert.equal(checkTilePlacement(plainHex, TRACK_TILE_MAP['23'], 1, { tileId: '9', rotation: 1 }, true, emWorld).valid, true);
  // #7 (rot=3: 3-4) must NOT upgrade to #23 (rot=0: 0-3, 0-4) since 3-4 is not directly connected on #23
  assert.equal(checkTilePlacement(plainHex, TRACK_TILE_MAP['23'], 0, { tileId: '7', rotation: 3 }, true, emWorld).valid, false);

  const npWorld = buildWorldHexMap(
    [{ instanceId: 'np', moduleId: 'M07', anchorQ: 0, anchorR: 0, rotation: 0 }],
    BUILTIN_MAP_MODULES
  );
  const npHex = npWorld.get(hexKey(0, 1))!;
  assert.equal(checkTilePlacement(npHex, npG, 0, undefined, true, npWorld).valid, true);
  assert.equal(checkTilePlacement(npHex, npG, 1, undefined, true, npWorld).valid, false);
  assert.equal(checkTilePlacement(cityHex, npG, 0, undefined, true, world).valid, false);

  // Replaced purple catalog check: old tiles removed, new 15 purple tiles present with exact counts
  for (const oldPurple of ['63', '611-3', 'LA3', 'LA4']) {
    assert.equal(TRACK_TILE_MAP[oldPurple], undefined);
  }
  const emB = TRACK_TILE_MAP['EM-B'];
  const npB = TRACK_TILE_MAP['NP-B'];
  const capB = TRACK_TILE_MAP['CAP-B'];
  assert.equal(emB.quantity, 1);
  assert.equal(npB.quantity, 1);
  assert.equal(capB.quantity, 2);
  assert.equal(t611.quantity, 6);
  for (const id of ['41', '42', '43', '45', '46', '47']) {
    assert.equal(TRACK_TILE_MAP[id].quantity, 2);
  }
  for (const id of ['39', '40', '44', '70', 'P1']) {
    assert.equal(TRACK_TILE_MAP[id].quantity, 1);
  }
  assert.equal(checkTilePlacement(emHex, emB, 0, { tileId: 'EM-G', rotation: 0 }, true, emWorld).valid, true);
  assert.equal(checkTilePlacement(emHex, t611, 0, { tileId: 'EM-G', rotation: 0 }, true, emWorld).valid, false);
  assert.equal(checkTilePlacement(npHex, npB, 0, { tileId: 'NP-G', rotation: 0 }, true, npWorld).valid, true);
  assert.equal(checkTilePlacement(cityHex, capB, 1, { tileId: 'CAP-X', rotation: 2 }, true, world, true).valid, true);
  assert.equal(checkTilePlacement(cityHex, t611, 2, { tileId: 'CAP-X', rotation: 2 }, true, world, true).valid, false);
  assert.equal(checkTilePlacement(plainHex, TRACK_TILE_MAP['46'], 0, { tileId: '25', rotation: 0 }, true, emWorld).valid, true);

  // Replaced gray catalog check: G51/G52 removed, EM-GY / CAP-GY / G50 present and enforced
  assert.equal(TRACK_TILE_MAP['G51'], undefined);
  assert.equal(TRACK_TILE_MAP['G52'], undefined);
  const emGy = TRACK_TILE_MAP['EM-GY'];
  const capGy = TRACK_TILE_MAP['CAP-GY'];
  const g50 = TRACK_TILE_MAP['G50'];
  assert.equal(emGy.quantity, 1);
  assert.equal(capGy.quantity, 1);
  assert.equal(g50.quantity, 3);
  assert.equal(checkTilePlacement(emHex, emGy, 0, { tileId: 'EM-B', rotation: 0 }, true, emWorld).valid, true);
  assert.equal(checkTilePlacement(emHex, g50, 0, { tileId: 'EM-B', rotation: 0 }, true, emWorld).valid, false);
  assert.equal(checkTilePlacement(cityHex, capGy, 1, { tileId: 'CAP-B', rotation: 1 }, true, world, true).valid, true);
  assert.equal(checkTilePlacement(cityHex, g50, 1, { tileId: 'CAP-B', rotation: 1 }, true, world, true).valid, false);
  assert.equal(checkTilePlacement(cityHex, g50, 1, { tileId: '611', rotation: 1 }, true, world, false).valid, true);

  // Blue BRIDGING tiles: B1 (straight x2), B2 (slow x2), B3 (quick x1) — water only, cannot upgrade
  const b1 = TRACK_TILE_MAP['B1'];
  const b2 = TRACK_TILE_MAP['B2'];
  const b3 = TRACK_TILE_MAP['B3'];
  assert.equal(b1.quantity, 2);
  assert.equal(b2.quantity, 2);
  assert.equal(b3.quantity, 1);
  const brWorld = buildWorldHexMap(
    [{ instanceId: 'br', moduleId: 'M09', anchorQ: 0, anchorR: 0, rotation: 0 }],
    BUILTIN_MAP_MODULES
  );
  const waterHex = brWorld.get(hexKey(0, 0))!;
  const brPlainHex = brWorld.get(hexKey(0, 1))!;
  assert.equal(checkTilePlacement(waterHex, b1, 0, undefined, true, brWorld).valid, true);
  assert.equal(checkTilePlacement(waterHex, TRACK_TILE_MAP['9'], 0, undefined, true, brWorld).valid, false);
  assert.equal(checkTilePlacement(brPlainHex, b1, 0, undefined, true, brWorld).valid, false);
  assert.equal(checkTilePlacement(waterHex, b2, 0, { tileId: 'B1', rotation: 0 }, true, brWorld).valid, false);
  assert.equal(checkTilePlacement(waterHex, TRACK_TILE_MAP['23'], 0, { tileId: 'B1', rotation: 0 }, true, brWorld).valid, false);
});

test('isBasicCityTileHex & resolveHex restrict SUBURBAN +10 token to laid basic city tiles and cap at 1 per tile', () => {
  const world = buildWorldHexMap(
    [
      { instanceId: 'su', moduleId: 'M06', anchorQ: 0, anchorR: 0, rotation: 0 },
      { instanceId: 'em', moduleId: 'M02', anchorQ: 2, anchorR: 0, rotation: 0 },
    ],
    BUILTIN_MAP_MODULES
  );
  const suCityHex = world.get(hexKey(0, 1))!;
  const suPlainHex = world.get(hexKey(0, 0))!;
  const emMineHex = world.get(hexKey(2, 1))!;

  // Untiled city hex is not yet a basic city tile
  assert.equal(isBasicCityTileHex(suCityHex, undefined, undefined), false);
  assert.equal(resolveHex(suCityHex, undefined, { suburbTokens: 1 }, 'yellow').nodes[0].suburbBonus, 0);

  // Laid basic city tile (#5) allows +10 token and caps at 1 token (+10 even if override is 2)
  const laidBasic: LaidTile = { tileId: '5', rotation: 0 };
  assert.equal(isBasicCityTileHex(suCityHex, laidBasic, undefined), true);
  const resolvedOnce = resolveHex(suCityHex, laidBasic, { suburbTokens: 1 }, 'yellow');
  assert.equal(resolvedOnce.nodes[0].suburbBonus, 10);
  assert.equal(resolvedOnce.nodes[0].totalValue, 30);
  const resolvedClamped = resolveHex(suCityHex, laidBasic, { suburbTokens: 2 }, 'yellow');
  assert.equal(resolvedClamped.nodes[0].suburbBonus, 10);
  assert.equal(resolvedClamped.nodes[0].totalValue, 30);

  // Removed token (0) restores base value
  const resolvedRemoved = resolveHex(suCityHex, laidBasic, { suburbTokens: 0 }, 'yellow');
  assert.equal(resolvedRemoved.nodes[0].suburbBonus, 0);
  assert.equal(resolvedRemoved.nodes[0].totalValue, 20);

  // Capital, plain, and special (Mine/Port) tiles are not basic city tiles
  assert.equal(isBasicCityTileHex(suCityHex, { tileId: 'CAP1', rotation: 0 }, { isCapital: true }), false);
  assert.equal(isBasicCityTileHex(suPlainHex, { tileId: '7', rotation: 0 }, undefined), false);
  assert.equal(isBasicCityTileHex(emMineHex, { tileId: 'EM-G', rotation: 0 }, undefined), false);

  // Global cap: max 2 SUBURBAN +10 tokens across the entire map
  const multiCityWorld = buildWorldHexMap(
    [
      { instanceId: 'c1', moduleId: 'M15', anchorQ: 0, anchorR: 0, rotation: 0 },
      { instanceId: 'c2', moduleId: 'M15', anchorQ: 2, anchorR: 0, rotation: 0 },
      { instanceId: 'c3', moduleId: 'M03', anchorQ: 4, anchorR: 0, rotation: 0 },
    ],
    BUILTIN_MAP_MODULES
  );
  const cityHexes = Array.from(multiCityWorld.values()).filter((h) => h.feature === 'city');
  assert.ok(cityHexes.length >= 3);
  const [ch1, ch2, ch3] = cityHexes;
  const ovTwo = {
    [ch1.key]: { suburbTokens: 1 },
    [ch2.key]: { suburbTokens: 1 },
  };
  assert.equal(MAX_SUBURB_TOKENS, 2);
  assert.equal(countSuburbTokens(ovTwo), 2);
  assert.equal(canPlaceSuburbToken(ch1, laidBasic, ovTwo[ch1.key], ovTwo).valid, false);
  assert.equal(canPlaceSuburbToken(ch3, laidBasic, undefined, ovTwo).valid, false);
  const ovOne = { [ch1.key]: { suburbTokens: 1 } };
  assert.equal(canPlaceSuburbToken(ch3, laidBasic, undefined, ovOne).valid, true);

  // Suburb (+10) token ownership: absent if SU not on map, 'SU' when unmerged, MajorId when SU merged into Major
  const presentNoSu = new Set<MinorId>(['AG']);
  const presentWithSu = new Set<MinorId>(['AG', 'SU']);
  const compsUnmerged = createInitialCompanies();
  assert.equal(getSuburbTokenOwnerId(presentNoSu, compsUnmerged), null);
  assert.equal(canPlaceSuburbToken(ch3, laidBasic, undefined, ovOne, presentNoSu, compsUnmerged).valid, false);
  assert.equal(getSuburbTokenOwnerId(presentWithSu, compsUnmerged), 'SU');
  assert.equal(canPlaceSuburbToken(ch3, laidBasic, undefined, ovOne, presentWithSu, compsUnmerged).valid, true);

  const mergedSu = executeCompanyMerger(
    { '0,0:c': ['SU'], '1,0:c': ['AG'] },
    compsUnmerged,
    'SU',
    'AG',
    'F'
  );
  assert.equal(getSuburbTokenOwnerId(presentWithSu, mergedSu.companies), 'F');
  assert.equal(canPlaceSuburbToken(ch3, laidBasic, undefined, ovOne, presentWithSu, mergedSu.companies).valid, true);

  // Revenue bonus (+10) applies ONLY to SU and a Major inheriting SU, NOT to other companies
  // M06 at (1,0): SU home at (0,1) [slot 2], basic city at (1,1) [slot 1]
  const subWorld = buildWorldHexMap(
    [{ instanceId: 'su', moduleId: 'M06', anchorQ: 1, anchorR: 0, rotation: 0 }],
    BUILTIN_MAP_MODULES
  );
  const subLaid: Record<string, LaidTile> = {
    '0,1': { tileId: '57', rotation: 1 }, // E-W straight city (20)
    '1,1': { tileId: '57', rotation: 1 }, // E-W straight basic city (20)
  };
  const subResolved = new Map<string, ResolvedHex>();
  for (const [k, b] of subWorld) {
    subResolved.set(
      k,
      resolveHex(
        b,
        subLaid[k],
        k === '1,1' ? { suburbTokens: 1 } : undefined,
        'yellow'
      )
    );
  }
  const subComps = createInitialCompanies();
  subComps.SU.trains = ['2'];
  subComps.AG.trains = ['2'];
  subComps.F.trains = ['2'];
  subComps.F.inheritedMinors = ['SU', 'XR'];
  subComps.S.trains = ['2'];
  subComps.S.inheritedMinors = ['AG', 'ON'];

  const subOpts = { phase: 'yellow' as const, ditsCountAsStops: false, allowLocalLines: false, maxResults: 3 };
  // SU gets 20 + (20 + 10) = 50
  assert.equal(solveCompanyRevenue(subResolved, { '0,1:c': ['SU'] }, subComps.SU, subOpts)[0].totalRevenue, 50);
  // AG does NOT get +10 -> 20 + 20 = 40
  assert.equal(solveCompanyRevenue(subResolved, { '0,1:c': ['AG'] }, subComps.AG, subOpts)[0].totalRevenue, 40);
  // Major F inheriting SU gets +10 -> 20 + (20 + 10) = 50
  assert.equal(
    solveCompanyRevenue(subResolved, { '0,1:c': ['F'] }, subComps.F, subOpts)[0].totalRevenue,
    50
  );
  // Major S NOT inheriting SU does NOT get +10 -> 20 + 20 = 40
  assert.equal(
    solveCompanyRevenue(subResolved, { '0,1:c': ['S'] }, subComps.S, subOpts)[0].totalRevenue,
    40
  );
});

test('canToggleCompanyToken restricts AD to 1 basic city home, XS to 1 extra token, and hides other minors', () => {
  const placed: PlacedTriHex[] = [
    { instanceId: 'xs', moduleId: 'M01', anchorQ: 0, anchorR: 0, rotation: 0 },
    { instanceId: 'em', moduleId: 'M02', anchorQ: 2, anchorR: 0, rotation: 0 },
    { instanceId: 'ag', moduleId: 'M03', anchorQ: 4, anchorR: 0, rotation: 0 },
    { instanceId: 'c1', moduleId: 'M15', anchorQ: 6, anchorR: 0, rotation: 0 },
    { instanceId: 'c2', moduleId: 'M15', anchorQ: 8, anchorR: 0, rotation: 0 },
  ];
  const world = buildWorldHexMap(placed, BUILTIN_MAP_MODULES);
  const tokens = collectMinorHomeTokens(placed, BUILTIN_MAP_MODULES);

  const xsHomeHex = Array.from(world.values()).find((h) => h.minorHome === 'XS')!;
  const emMineHex = Array.from(world.values()).find((h) => h.minorHome === 'EM')!;
  const agHomeHex = Array.from(world.values()).find((h) => h.minorHome === 'AG')!;
  const basicCityHexes = Array.from(world.values()).filter((h) => isBasicCityHexForAdaptiveHome(h));
  assert.ok(basicCityHexes.length >= 2);
  const basicA = basicCityHexes[0];
  const basicB = basicCityHexes[1];

  // ADAPTIVE (AD): basic city only, max 1 total, removable
  assert.equal(canToggleCompanyToken('AD', emMineHex, undefined, 'c', tokens).canAdd, false);
  assert.equal(canToggleCompanyToken('AD', agHomeHex, undefined, 'c', tokens).canAdd, false);
  assert.equal(canToggleCompanyToken('AD', basicA, { isCapital: true }, 'c', tokens).canAdd, false);
  assert.equal(canToggleCompanyToken('AD', basicA, undefined, 'c', tokens).canAdd, true);

  const tokensWithAd = { ...tokens, [`${basicA.key}:c`]: ['AD'] as CompanyId[] };
  assert.equal(canToggleCompanyToken('AD', basicB, undefined, 'c', tokensWithAd).canAdd, false);
  assert.equal(canToggleCompanyToken('AD', basicA, undefined, 'c', tokensWithAd).canRemove, true);

  // EXPANSIVE (XS): printed home cannot be removed; can place 1 extra token and remove it
  assert.equal(canToggleCompanyToken('XS', xsHomeHex, undefined, 'c', tokens).canRemove, false);
  assert.equal(canToggleCompanyToken('XS', basicA, undefined, 'c', tokens).canAdd, true);
  const tokensWithXsExtra = { ...tokens, [`${basicA.key}:c`]: ['XS'] as CompanyId[] };
  assert.equal(canToggleCompanyToken('XS', basicB, undefined, 'c', tokensWithXsExtra).canAdd, false);
  assert.equal(canToggleCompanyToken('XS', basicA, undefined, 'c', tokensWithXsExtra).canRemove, true);

  // Other minors (e.g., AG, EM): no placement or removal
  assert.equal(canToggleCompanyToken('AG', basicA, undefined, 'c', tokens).canAdd, false);
  assert.equal(canToggleCompanyToken('AG', agHomeHex, undefined, 'c', tokens).canRemove, false);
});

test('solveCompanyRevenue evaluates Distant Destination Card values & multi-train OV/ER rules', () => {
  // Chain along E direction (edge 1 -> opposite edge 4): (0,0) - (1,0) - (2,0) - (3,0) - (4,0)
  const modBase = BUILTIN_MAP_MODULES.find((m) => m.id === 'M03')!;
  const world = buildWorldHexMap(
    [{ instanceId: 'a', moduleId: modBase.id, anchorQ: 0, anchorR: 0, rotation: 0 }],
    BUILTIN_MAP_MODULES
  );
  const template = world.get('0,0')!;

  const mkHex = (
    q: number,
    r: number,
    feature: 'city' | 'town' | 'offboard',
    value: number,
    slots: number
  ) => ({
    ...template,
    key: `${q},${r}`,
    q,
    r,
    moduleId: feature === 'offboard' ? 'M26' : template.moduleId,
    terrain: feature === 'offboard' ? ('offboard' as const) : ('plain' as const),
    feature,
    citySlots: slots,
    value,
    usesDistantCard: feature === 'offboard',
    label: feature === 'offboard' ? 'TRADEWAYS' : `${feature}-${value}`,
    minorHome: undefined,
    blackBorderEdges: [],
    printedNodes:
      feature === 'offboard'
        ? [{ id: 'ob', kind: 'offboard' as const, value: 0, x: 0, y: 0 }]
        : [],
    printedSegments:
      feature === 'offboard'
        ? [{ a: { type: 'port' as const, edge: 4 }, b: { type: 'node' as const, nodeId: 'ob' } }]
        : [],
  });

  const testWorld = new Map([
    ['0,0', mkHex(0, 0, 'city', 20, 1)],
    ['1,0', mkHex(1, 0, 'town', 10, 0)],
    ['2,0', mkHex(2, 0, 'city', 30, 1)],
    ['3,0', mkHex(3, 0, 'city', 40, 2)],
    ['4,0', mkHex(4, 0, 'offboard', 40, 0)],
  ]);

  // Ports 1 (E) and 4 (W) correspond to rotation 1 on straight tiles (#57, #4)
  const laid: Record<string, LaidTile> = {
    '0,0': { tileId: '57', rotation: 1 },
    '1,0': { tileId: '4', rotation: 1 },
    '2,0': { tileId: '57', rotation: 1 },
    '3,0': { tileId: '57', rotation: 1 },
  };

  const resolved = new Map<string, ResolvedHex>();
  for (const [k, b] of testWorld) {
    resolved.set(k, resolveHex(b, laid[k], undefined, 'purple', TEST_DISTANT_ASSIGNMENTS));
  }

  const tokens: Record<string, CompanyId[]> = {
    '2,0:c': ['AG'],  // 1/1 full blocked
    '3,0:c': ['C'],
  };

  const companies = createInitialCompanies();
  companies.C.trains = ['2'];
  companies.C.inheritedMinors = [];

  // In purple phase, M26=DD1 offboard = 70 -> 3,0(40) + 4,0(70) = 110
  const twoTrain = solveCompanyRevenue(resolved, tokens, companies.C, {
    phase: 'purple',
    ditsCountAsStops: false,
    allowLocalLines: true,
    maxResults: 5,
  });
  assert.equal(twoTrain[0].totalRevenue, 110);

  // With ON (skip blocked 2,0) + XR (+1 stop -> 3 stops): 0,0(20) + town(10) + [skip 2,0] + 3,0(40) + 4,0(70) = 140
  companies.C.inheritedMinors = ['ON', 'XR'];
  const ovEr = solveCompanyRevenue(resolved, tokens, companies.C, {
    phase: 'purple',
    ditsCountAsStops: false,
    allowLocalLines: true,
    maxResults: 5,
  });
  assert.equal(ovEr[0].totalRevenue, 140);

  // Two 2-trains (disjoint segments): (3,0->4,0 = 40+70=110) + (3,0->2,0 = 40+30=70) = 180
  companies.C.trains = ['2', '2'];
  companies.C.inheritedMinors = [];
  const multi = solveCompanyRevenue(resolved, tokens, companies.C, {
    phase: 'purple',
    ditsCountAsStops: false,
    allowLocalLines: true,
    maxResults: 5,
  });
  assert.equal(multi[0].totalRevenue, 180);
});

test('computePlainFillers fills minor home neighbors, 5-neighbor single holes, and 7-neighbor 2-hex holes while skipping blackBorder neighbors', () => {
  // 1. Place M01 (XS minorHome at 0,0) -> all 4 empty outer neighbors of (0,0) should become plain fillers
  const m01World = buildWorldHexMap(
    [{ instanceId: 'm1', moduleId: 'M01', anchorQ: 0, anchorR: 0, rotation: 0 }],
    BUILTIN_MAP_MODULES
  );
  const m01Fillers = computePlainFillers(m01World);
  // (0,0) has 6 neighbors: (0,1) and (-1,1) are already in M01 -> remaining 4 empty neighbors filled
  assert.equal(m01Fillers.length, 4);

  // 2. Place M07 (blackBorder at 0,0, NP minorHome at 0,1) -> empty neighbors of (0,1) that touch (0,0) blackBorder must NOT be filled
  const m07World = buildWorldHexMap(
    [{ instanceId: 'm7', moduleId: 'M07', anchorQ: 0, anchorR: 0, rotation: 0 }],
    BUILTIN_MAP_MODULES
  );
  const m07Fillers = computePlainFillers(m07World);
  // (0,1) has 6 neighbors: (0,0)[blackBorder], (-1,1)[city], plus 4 empty neighbors:
  // (1,0) touches (0,0) blackBorder via W -> skipped! (-1,2) does NOT touch (0,0), (0,2) does NOT touch (0,0), (1,-1) touches (0,0) via SW -> skipped!
  assert.ok(!m07Fillers.includes('1,0'));
  assert.ok(!m07Fillers.includes('1,-1'));
  assert.ok(m07Fillers.includes('0,2'));
  assert.ok(m07Fillers.includes('-1,2'));

  // 3. Enclosed 1-hex hole (5+ neighbors) & 2-hex hole (7+ distinct neighbors)
  // Construct a synthetic ring around (0,0) with 5 plain neighbors (leaving (0,-1) open)
  const template = m01World.get('0,1')!;
  const mkPlain = (q: number, r: number) => ({
    ...template,
    key: `${q},${r}`,
    q,
    r,
    minorHome: undefined,
  });
  const ring5 = new Map([
    ['1,-1', mkPlain(1, -1)],
    ['1,0', mkPlain(1, 0)],
    ['0,1', mkPlain(0, 1)],
    ['-1,1', mkPlain(-1, 1)],
    ['-1,0', mkPlain(-1, 0)],
  ]);
  const hole1 = computePlainFillers(ring5);
  assert.ok(hole1.includes('0,0'));

  // 2-hex hole: {(0,0), (1,0)} surrounded by 7 distinct neighbors (out of 8)
  // Neighbors of {(0,0), (1,0)}: (0,-1), (1,-1), (2,-1), (2,0), (1,1), (0,1), (-1,1), (-1,0)
  // Leave (-1,0) empty so 7 distinct neighbors exist
  const ring7 = new Map([
    ['0,-1', mkPlain(0, -1)],
    ['1,-1', mkPlain(1, -1)],
    ['2,-1', mkPlain(2, -1)],
    ['2,0', mkPlain(2, 0)],
    ['1,1', mkPlain(1, 1)],
    ['0,1', mkPlain(0, 1)],
    ['-1,1', mkPlain(-1, 1)],
  ]);
  const hole2 = computePlainFillers(ring7);
  assert.ok(hole2.includes('0,0'));
  assert.ok(hole2.includes('1,0'));
});

test('long game selects 12 of 16 minors and short game selects 8 of 16 minors (keeping TWIN pair together)', () => {
  assert.equal(getMinorPlacementLimit('short'), 8);
  assert.equal(getMinorPlacementLimit('long'), 12);

  // All 17 physical minor tiles (15 tri-hex + 2 TWIN 2-hex = 16 companies) remain selectable
  const allMinors = BUILTIN_MAP_MODULES.filter((m) => m.category === 'minor');
  assert.equal(allMinors.length, 17);
  for (const mod of allMinors) {
    assert.equal(getEffectiveModuleQuantity(mod, 'short'), 1);
  }

  // #26 -> 0, #12/#13/#14 -> 1 each in short mode
  assert.equal(
    getEffectiveModuleQuantity(BUILTIN_MAP_MODULES.find((m) => m.id === 'M26')!, 'short'),
    0
  );
  for (const id of ['M12', 'M13', 'M14']) {
    assert.equal(
      getEffectiveModuleQuantity(BUILTIN_MAP_MODULES.find((m) => m.id === id)!, 'short'),
      1
    );
  }

  assert.equal(getTotalPhysicalTarget(BUILTIN_MAP_MODULES, 'long'), 33);
  assert.equal(getTotalPhysicalTarget(BUILTIN_MAP_MODULES, 'short'), 25);

  const longPool = buildRemainingModulePool([], BUILTIN_MAP_MODULES, 'long');
  const longMinorMods = longPool.filter((m) => m.category === 'minor');
  const longMinorGroups = new Set(longMinorMods.map((m) => m.minorGroup ?? m.id));
  assert.equal(longMinorGroups.size, 12);
  if (longMinorGroups.has('TW')) {
    assert.equal(longMinorMods.filter((m) => m.minorGroup === 'TW').length, 2);
    assert.equal(longPool.length, 34);
  } else {
    assert.equal(longPool.length, 33);
  }

  const shortPool = buildRemainingModulePool([], BUILTIN_MAP_MODULES, 'short');
  const shortMinorMods = shortPool.filter((m) => m.category === 'minor');
  const shortMinorGroups = new Set(shortMinorMods.map((m) => m.minorGroup ?? m.id));
  assert.equal(shortMinorGroups.size, 8);
  if (shortMinorGroups.has('TW')) {
    assert.equal(shortMinorMods.filter((m) => m.minorGroup === 'TW').length, 2);
    assert.equal(shortPool.length, 26);
  } else {
    assert.equal(shortPool.length, 25);
  }
  assert.ok(!shortPool.some((m) => m.id === 'M26'));

  // If MTW1 is already placed, TW counts as 1 minor company and MTW2 must be included in remaining pool
  const withTw1: PlacedTriHex[] = [
    { instanceId: 'tw1', moduleId: 'MTW1', anchorQ: 0, anchorR: 0, rotation: 0 },
  ];
  assert.equal(countPlacedMinorModules(withTw1, BUILTIN_MAP_MODULES), 1);
  const afterTw1Pool = buildRemainingModulePool(withTw1, BUILTIN_MAP_MODULES, 'short');
  assert.ok(afterTw1Pool.some((m) => m.id === 'MTW2'));
  const tw1GroupSet = new Set(
    afterTw1Pool.filter((m) => m.category === 'minor').map((m) => m.minorGroup ?? m.id)
  );
  assert.equal(tw1GroupSet.size, 8); // TW (MTW2) + 7 more minors = 8 total

  // Once 8 distinct minor companies (non-TW) are placed, remaining pool allows 0 more minors
  const singleHexMinors = allMinors.filter((m) => m.minorGroup !== 'TW');
  const eightPlacedMinors = singleHexMinors.slice(0, 8).map((m, idx) => ({
    instanceId: `p-${idx}`,
    moduleId: m.id,
    anchorQ: idx * 4,
    anchorR: 0,
    rotation: 0,
  }));
  assert.equal(countPlacedMinorModules(eightPlacedMinors, BUILTIN_MAP_MODULES), 8);
  const afterEightPool = buildRemainingModulePool(eightPlacedMinors, BUILTIN_MAP_MODULES, 'short');
  assert.equal(afterEightPool.filter((m) => m.category === 'minor').length, 0);
  assert.equal(afterEightPool.length, 17);

  const shortDistant = randomizeDistantAssignments(['M27', 'M28']);
  assert.equal(shortDistant.M26, undefined);
  assert.ok(shortDistant.M27 && shortDistant.M28 && shortDistant.M27 !== shortDistant.M28);
});

test('encodeMapCode and decodeMapInput round-trip map, fillers, capitals, and distant assignments via code or URL hash', () => {
  const baseState = {
    placedModules: [...SAMPLE_PRESET_MAPS[0].modules],
    customModules: [],
    fillerPlainKeys: ['1,0', '2,0'],
    laidTiles: {},
    tokens: {},
    hexOverrides: { '0,0': { isCapital: true } },
    distantAssignments: TEST_DISTANT_ASSIGNMENTS,
    companies: createInitialCompanies(),
    selectedCompanyId: 'C' as const,
    solverOptions: {
      phase: 'green' as const,
      ditsCountAsStops: false,
      allowLocalLines: true,
      maxResults: 5,
    },
  };

  const code = encodeMapCode(baseState, 'TestMap');
  assert.ok(code.startsWith('RLA1:'));

  // Simulate full URL with #map=
  const fakeUrl = `https://example.com/rla/#map=${encodeURIComponent(code)}`;
  const decoded = decodeMapInput(fakeUrl);
  assert.ok(decoded && decoded.kind === 'map');
  assert.equal(decoded.placedModules.length, SAMPLE_PRESET_MAPS[0].modules.length);
  assert.deepEqual(decoded.fillerPlainKeys, ['1,0', '2,0']);
  assert.deepEqual(decoded.capitalKeys, ['0,0']);
  assert.deepEqual(decoded.distantAssignments, TEST_DISTANT_ASSIGNMENTS);

  const restored = applyDecodedMapToState(baseState, decoded, BUILTIN_MAP_MODULES);
  assert.equal(restored.hexOverrides['0,0']?.isCapital, true);
  assert.deepEqual(restored.tokens['0,1:c'], ['AG']);
});

test('getPresentMinorIds filters minor companies on map and detects ADAPTIVE via #21 (M21)', () => {
  const placedWithoutAd = [
    { instanceId: 'm1', moduleId: 'M01', anchorQ: 0, anchorR: 0, rotation: 0 },
    { instanceId: 'm2', moduleId: 'M05', anchorQ: 3, anchorR: 0, rotation: 0 },
  ];
  const presentWithoutAd = getPresentMinorIds(placedWithoutAd, BUILTIN_MAP_MODULES);
  assert.equal(presentWithoutAd.has('XS'), true);
  assert.equal(presentWithoutAd.has('XR'), true);
  assert.equal(presentWithoutAd.has('AD'), false);
  assert.equal(presentWithoutAd.has('AG'), false);

  const placedWithAd = [
    ...placedWithoutAd,
    { instanceId: 'm21', moduleId: 'M21', anchorQ: 6, anchorR: 0, rotation: 0 },
  ];
  const presentWithAd = getPresentMinorIds(placedWithAd, BUILTIN_MAP_MODULES);
  assert.equal(presentWithAd.has('AD'), true);
});

test('solveCompanyRevenue calculates EM home (20) to same-hex city (30) as 50 for a 2-train', () => {
  const emWorld = buildWorldHexMap(
    [{ instanceId: 'em1', moduleId: 'M02', anchorQ: 0, anchorR: 0, rotation: 0 }],
    BUILTIN_MAP_MODULES
  );
  // Slot 0 of M02 at (0,0) has EM home (20) at 'c' and mine city (30) at 'c2', connected internally.
  // Slot 1 of M02 at (0,1) is plain connected to port 2 (SE) of (0,0) via opposite port 5 (NW).
  const resolved = new Map<string, ResolvedHex>();
  const laid: Record<string, LaidTile> = {
    '0,1': { tileId: '57', rotation: 2 }, // ports 2 & 5 -> connects to (0,0) edge 2
  };
  for (const [k, b] of emWorld) {
    resolved.set(k, resolveHex(b, laid[k], undefined, 'yellow', TEST_DISTANT_ASSIGNMENTS));
  }

  const tokens = collectMinorHomeTokens(
    [{ instanceId: 'em1', moduleId: 'M02', anchorQ: 0, anchorR: 0, rotation: 0 }],
    BUILTIN_MAP_MODULES
  );
  const companies = createInitialCompanies();
  companies.EM.trains = ['2'];

  const sols = solveCompanyRevenue(resolved, tokens, companies.EM, {
    phase: 'yellow',
    ditsCountAsStops: false,
    allowLocalLines: true,
    maxResults: 5,
  });

  assert.ok(sols.length > 0);
  assert.equal(sols[0].totalRevenue, 50);
  assert.equal(sols[0].trainRoutes[0].isLocalLine, false);
  assert.deepEqual(
    sols[0].trainRoutes[0].stops.map((s) => s.revenue).sort((a, b) => a - b),
    [20, 30]
  );

  // With a 3-train and the laid yellow city at (0,1), EM runs 30 -> 20 -> 20 = 70
  companies.EM.trains = ['3'];
  const sols3 = solveCompanyRevenue(resolved, tokens, companies.EM, {
    phase: 'yellow',
    ditsCountAsStops: false,
    allowLocalLines: true,
    maxResults: 5,
  });
  assert.equal(sols3[0].totalRevenue, 70);
});

test('TRAIN_TYPES has 7 train types (2, 3, 4, 5, 6, 7, ∞)', () => {
  assert.deepEqual(
    TRAIN_TYPES.map((t) => t.id),
    ['2', '3', '4', '5', '6', '7', '∞']
  );
});

test('solveCompanyRevenue forbids a single train from visiting the same multi-hex distant destination twice', () => {
  // Place M27 (EAGLE BAY): slot 1 at (0,1) connects port 1 (E -> neighbor (1,1) at edge 4);
  // slot 2 at (-1,1) connects port 2 (SE -> neighbor (-1,2) at edge 5) & port 4.
  // Also connect (1,1) -> (0,2) -> (-1,2) with a token city at (0,2).
  // Use M27 + synthetic city/track hexes forming a loop between the two entrances of M27.
  const m27World = buildWorldHexMap(
    [{ instanceId: 'eb1', moduleId: 'M27', anchorQ: 0, anchorR: 0, rotation: 0 }],
    BUILTIN_MAP_MODULES
  );
  const template = buildWorldHexMap(
    [{ instanceId: 't0', moduleId: 'M16', anchorQ: 10, anchorR: 10, rotation: 0 }],
    BUILTIN_MAP_MODULES
  ).get('10,10')!;

  const mkPlain = (q: number, r: number) => ({
    ...template,
    key: `${q},${r}`,
    q,
    r,
    feature: 'none' as const,
    citySlots: 0,
  });
  const mkCity = (q: number, r: number) => ({
    ...template,
    key: `${q},${r}`,
    q,
    r,
    feature: 'city' as const,
    citySlots: 1,
    value: 20,
  });

  // (0,1) edge 1 (E) <-> (1,1) edge 4 (W); (1,1) edge 3 (SW) <-> (0,2) edge 0 (NE);
  // (0,2) edge 4 (W) <-> (-1,2) edge 1 (E); (-1,2) edge 5 (NW) <-> (-1,1) edge 2 (SE)
  const testMap = new Map([
    ['0,1', m27World.get('0,1')!],   // M27 slot 1 (edge 1)
    ['-1,1', m27World.get('-1,1')!], // M27 slot 2 (edges 2, 4)
    ['1,1', mkPlain(1, 1)],          // track edges 4 <-> 3 (#7 rot=3)
    ['0,2', mkCity(0, 2)],           // city edges 0 <-> 4 (#5 rot=4? #5 is 0-2 -> rot=4 is 4-0!)
    ['-1,2', mkPlain(-1, 2)],        // track edges 1 <-> 5 (#8 rot=5? #8 is 0-2 -> rot=5 is 5-1!)
  ]);

  const laid: Record<string, LaidTile> = {
    '1,1': { tileId: '7', rotation: 3 },
    '0,2': { tileId: '5', rotation: 4 },
    '-1,2': { tileId: '8', rotation: 5 },
  };
  const resolved = new Map<string, ResolvedHex>();
  for (const [k, b] of testMap) {
    resolved.set(k, resolveHex(b, laid[k], undefined, 'green', TEST_DISTANT_ASSIGNMENTS));
  }

  // M27 = DD2 -> green value = 30; city (0,2) = 20
  const tokens: Record<string, CompanyId[]> = { '0,2:c': ['C'] };
  const companies = createInitialCompanies();

  // Single 3-train CANNOT visit both entrances of M27 (must get 30 + 20 = 50, NOT 30 + 20 + 30 = 80)
  companies.C.trains = ['3'];
  const solSingle = solveCompanyRevenue(resolved, tokens, companies.C, {
    phase: 'green',
    ditsCountAsStops: false,
    allowLocalLines: true,
    maxResults: 5,
  });
  assert.equal(solSingle[0].totalRevenue, 50);

  // Two separate 2-trains CAN use both entrances disjointly: (20+30) + (20+30) = 100
  companies.C.trains = ['2', '2'];
  const solTwo = solveCompanyRevenue(resolved, tokens, companies.C, {
    phase: 'green',
    ditsCountAsStops: false,
    allowLocalLines: true,
    maxResults: 5,
  });
  assert.equal(solTwo[0].totalRevenue, 100);
});

test('merger finds track-connected minors, replaces tokens (deduping same city as free token), grants +2 tokens, and merges trains', () => {
  // AG home at (0,1), plain (1,1), ON water (2,1) + ON home (3,1), disconnected SU at (5,1)
  const placed: PlacedTriHex[] = [
    { instanceId: 'ag', moduleId: 'M03', anchorQ: 0, anchorR: 0, rotation: 0 },
    { instanceId: 'p', moduleId: 'M12', anchorQ: 1, anchorR: 1, rotation: 0 },
    { instanceId: 'on', moduleId: 'M10', anchorQ: 3, anchorR: 0, rotation: 0 },
    { instanceId: 'su', moduleId: 'M06', anchorQ: 5, anchorR: 0, rotation: 0 },
  ];
  const world = buildWorldHexMap(placed, BUILTIN_MAP_MODULES);
  const laid: Record<string, LaidTile> = {
    '0,1': { tileId: '57', rotation: 1 }, // AG home E-W straight
    '1,1': { tileId: '9', rotation: 1 },  // E-W straight
    '2,1': { tileId: 'B1', rotation: 1 }, // E-W bridge
    '3,1': { tileId: '57', rotation: 1 }, // ON home E-W straight
  };
  const resolved = new Map<string, ResolvedHex>();
  for (const [k, b] of world) {
    resolved.set(k, resolveHex(b, laid[k], undefined, 'green'));
  }

  const baseTokens = collectMinorHomeTokens(placed, BUILTIN_MAP_MODULES);
  const agHex = resolved.get('0,1')!;
  const onHex = resolved.get('3,1')!;
  assert.equal(getUnmergedHomeMinorOnHex(agHex.base, agHex.nodes, baseTokens), 'AG');
  assert.deepEqual(getUnmergedMinorsOnHex(agHex.base.key, agHex.nodes, baseTokens), ['AG']);

  // Non-home or shared-city minor tokens (e.g. XS extra token placed on ON's green 2-slot city) are listed per company
  const multiMinorTokens: Record<string, CompanyId[]> = {
    ...baseTokens,
    '3,1:c': ['ON', 'XS'],
  };
  assert.deepEqual(getUnmergedMinorsOnHex(onHex.base.key, onHex.nodes, multiMinorTokens), ['ON', 'XS']);

  // AG (0,1) connects to ON (3,1) via 1,1 -> 2,1; SU is disconnected
  const connected = findConnectedMergeMinors('AG', resolved, baseTokens);
  assert.deepEqual(connected, ['ON']);

  const companies = createInitialCompanies();
  companies.AG.trains = ['2', '3'];
  companies.ON.trains = ['4'];

  // Standard merge on separate cities -> 2 board tokens + 2 additional = tokenLimit 4
  const merged = executeCompanyMerger(baseTokens, companies, 'AG', 'ON', 'S');
  assert.deepEqual(merged.tokens['0,1:c'], ['S']);
  assert.deepEqual(merged.tokens['3,1:c'], ['S']);
  assert.equal(merged.freedTokenCount, 0);
  assert.equal(merged.addedTokens, 2);
  assert.equal(countCompanyTokens(merged.tokens, 'S'), 2);
  assert.equal(merged.companies.S.tokenLimit, 4);
  assert.deepEqual(merged.companies.S.trains, ['2', '3', '4']);
  assert.deepEqual(merged.companies.AG.trains, []);
  assert.deepEqual(merged.companies.ON.trains, []);
  assert.equal(getUnmergedHomeMinorOnHex(agHex.base, agHex.nodes, merged.tokens), null);
  assert.deepEqual(getUnmergedMinorsOnHex(agHex.base.key, agHex.nodes, merged.tokens, merged.companies), []);
  // Also exclude already-merged minors if a minor token somehow remained in tokensMap
  assert.deepEqual(
    getUnmergedMinorsOnHex(agHex.base.key, agHex.nodes, { '0,1:c': ['AG', 'SU'] }, merged.companies),
    ['SU']
  );

  // Same-city merge (e.g. XS + AG in a 2-slot shared city): one becomes free token -> 1 placed on board, tokenLimit 4 (3 remaining)
  const sharedTokens: Record<string, CompanyId[]> = { '0,0:c': ['XS', 'AG'] };
  const mergedShared = executeCompanyMerger(sharedTokens, companies, 'XS', 'AG', 'F');
  assert.deepEqual(mergedShared.tokens['0,0:c'], ['F']);
  assert.equal(mergedShared.freedTokenCount, 1);
  assert.equal(countCompanyTokens(mergedShared.tokens, 'F'), 1);
  assert.equal(mergedShared.companies.F.tokenLimit, 4);

  // Unestablished majors & already-merged minors are rejected by canToggleCompanyToken
  const mergedSet = getMergedMinorIds(mergedShared.companies);
  assert.equal(mergedSet.has('XS'), true);
  assert.equal(mergedSet.has('AG'), true);
  assert.equal(isMajorCompanyEstablished('F', mergedShared.companies, mergedShared.tokens), true);
  assert.equal(isMajorCompanyEstablished('I', mergedShared.companies, mergedShared.tokens), false);
  const plainCityHex = resolved.get('0,1')!.base;
  assert.equal(
    canToggleCompanyToken('I', plainCityHex, undefined, 'c', mergedShared.tokens, mergedShared.companies).canAdd,
    false
  );
  assert.equal(
    canToggleCompanyToken('XS', plainCityHex, undefined, 'c', mergedShared.tokens, mergedShared.companies).canAdd,
    false
  );
  // F cannot add to a 1-slot city that already has 1 token, but CAN add to a 2-slot city with 1 token
  const tokensAtCity = { ...mergedShared.tokens, [`${plainCityHex.key}:c`]: ['S'] as CompanyId[] };
  assert.equal(
    canToggleCompanyToken('F', plainCityHex, undefined, 'c', tokensAtCity, mergedShared.companies, 1).canAdd,
    false
  );
  assert.equal(
    canToggleCompanyToken('F', plainCityHex, undefined, 'c', tokensAtCity, mergedShared.companies, 2).canAdd,
    true
  );

  // Landmarks Majors A (AUTHORITY/ALLIANCE) & L (LEAGUE/LLC) + INDEPENDENT direct upgrade
  assert.ok(MAJOR_COMPANIES.some((m) => m.id === 'A' && m.name === 'AUTHORITY'));
  assert.ok(MAJOR_COMPANIES.some((m) => m.id === 'L' && m.name === 'LEAGUE'));
  assert.equal(COMPANY_MAP.A.altName, 'ALLIANCE');
  assert.equal(COMPANY_MAP.L.altName, 'LLC');

  const indComps = createInitialCompanies();
  indComps.SU.trains = ['3'];
  const indTokens: Record<string, CompanyId[]> = { '5,1:c': ['SU'] };
  const indMerged = executeCompanyMerger(indTokens, indComps, 'SU', 'INDEPENDENT', 'A');
  assert.deepEqual(indMerged.tokens['5,1:c'], ['A']);
  assert.equal(indMerged.freedTokenCount, 0);
  assert.equal(indMerged.addedTokens, 2);
  assert.equal(countCompanyTokens(indMerged.tokens, 'A'), 1);
  assert.equal(indMerged.companies.A.tokenLimit, 3);
  assert.deepEqual(indMerged.companies.A.inheritedMinors, ['SU']);
  assert.deepEqual(indMerged.companies.A.trains, ['3']);
  assert.equal(indMerged.companies.SU.active, false);
  assert.deepEqual(indMerged.companies.SU.trains, []);
  assert.equal(isMajorCompanyEstablished('A', indMerged.companies, indMerged.tokens), true);
  assert.equal(getMergedMinorIds(indMerged.companies).has('SU'), true);

  // Undo standard merger: removes S tokens (even ones added later), restores AG & ON tokens and trains, keeps unrelated BR token intact
  const tokensAfterAdd = { ...merged.tokens, '5,1:c': ['S', 'BR'] as CompanyId[] };
  const undoneStandard = undoCompanyMerger(tokensAfterAdd, merged.companies, merged.record);
  assert.deepEqual(undoneStandard.tokens['0,1:c'], ['AG']);
  assert.deepEqual(undoneStandard.tokens['3,1:c'], ['ON']);
  assert.deepEqual(undoneStandard.tokens['5,1:c'], ['BR']);
  assert.deepEqual(undoneStandard.companies.AG.trains, ['2', '3']);
  assert.deepEqual(undoneStandard.companies.ON.trains, ['4']);
  assert.deepEqual(undoneStandard.companies.S.trains, []);
  assert.deepEqual(undoneStandard.companies.S.inheritedMinors, []);
  assert.equal(isMajorCompanyEstablished('S', undoneStandard.companies, undoneStandard.tokens), false);

  // Undo same-city merger (XS + AG -> F): restores both XS and AG tokens on the shared city
  const undoneShared = undoCompanyMerger(mergedShared.tokens, mergedShared.companies, mergedShared.record);
  assert.deepEqual(undoneShared.tokens['0,0:c'], ['XS', 'AG']);
  assert.equal(getMergedMinorIds(undoneShared.companies).has('XS'), false);
  assert.equal(getMergedMinorIds(undoneShared.companies).has('AG'), false);

  // Undo INDEPENDENT direct upgrade (SU -> A)
  const undoneInd = undoCompanyMerger(indMerged.tokens, indMerged.companies, indMerged.record);
  assert.deepEqual(undoneInd.tokens['5,1:c'], ['SU']);
  assert.deepEqual(undoneInd.companies.SU.trains, ['3']);
  assert.equal(isMajorCompanyEstablished('A', undoneInd.companies, undoneInd.tokens), false);
});

test('OVERNIGHT (ON) skips full-blocked cities with 0 revenue and 0 stop slots consumed', () => {
  const lineMods: PlacedTriHex[] = [
    { instanceId: 'on', moduleId: 'M10', anchorQ: 0, anchorR: 0, rotation: 0 }, // (0,0), (0,1)[ON], (-1,1)
    { instanceId: 'c1', moduleId: 'M15', anchorQ: 1, anchorR: 1, rotation: 0 }, // (1,1)[city], (1,2), (0,2)
    { instanceId: 'c2', moduleId: 'M15', anchorQ: 2, anchorR: 1, rotation: 5 }, // (2,1)[city], (3,1), (2,2)
  ];
  const world = buildWorldHexMap(lineMods, BUILTIN_MAP_MODULES);
  const laid: Record<string, LaidTile> = {
    '0,1': { tileId: '57', rotation: 1 }, // ON 20, E-W
    '1,1': { tileId: '14', rotation: 1 }, // 2-slot city 30, E-W connected
    '2,1': { tileId: 'G50', rotation: 1 }, // gray city 50, E-W connected
  };
  const resolved = new Map<string, ResolvedHex>();
  for (const [k, b] of world) {
    resolved.set(k, resolveHex(b, laid[k], undefined, 'gray'));
  }
  const tokens: Record<string, CompanyId[]> = {
    '0,1:c': ['ON'],
    '1,1:c': ['AG', 'EM'],
  };
  const companies = createInitialCompanies();
  companies.ON.trains = ['2'];

  const sols = solveCompanyRevenue(resolved, tokens, companies.ON, {
    phase: 'gray',
    ditsCountAsStops: false,
    allowLocalLines: false,
    maxResults: 5,
  });
  assert.ok(sols.length > 0);
  // 2-train skips 1,1 (0 rev, 0 stop consumed) -> ON(20) + [skip 1,1] + 2,1(50) = 70
  assert.equal(sols[0].totalRevenue, 70);
  const stops = sols[0].trainRoutes[0].stops;
  assert.equal(stops.length, 3);
  const skippedStop = stops.find((s) => s.hexKey === '1,1');
  assert.ok(skippedStop);
  assert.equal(skippedStop.skipped, true);
  assert.equal(skippedStop.revenue, 0);

  // Without ON (e.g. AG with a 2-train and AG token on 0,1): blocked at 1,1 -> cannot pass through 1,1 to reach 2,1!
  const nonOnTokens: Record<string, CompanyId[]> = {
    '0,1:c': ['AG'],
    '1,1:c': ['EM', 'RE'],
  };
  companies.AG.trains = ['2'];
  const agSols = solveCompanyRevenue(resolved, nonOnTokens, companies.AG, {
    phase: 'gray',
    ditsCountAsStops: false,
    allowLocalLines: false,
    maxResults: 5,
  });
  // AG can only run 0,1(20) -> 1,1(30) = 50 (cannot reach 2,1)
  assert.equal(agSols[0].totalRevenue, 50);
});

test('Landmarks powers: CIRCUS (CI) doubles once per OR, MANIFACTURING (MA) runs 2P, COUPLING (CO) splits & couples with XR, TWIN (TW) places 2 homes', () => {
  // Build 4-city chain (0,0)[CI, 20] - (1,0)[50] - (2,0)[30] - (3,0)[40]
  // Using ML1(0,0), M15(1,1,r=0)? Let's use clean disjoint anchors:
  // ML1(0,0,r=0): (0,0)[CI], (0,1)[mtn], (-1,1)[water]
  // M15(1,0,r=5): (1,0)[city], (2,0)[plain], (1,1)[mtn] -> disjoint from ML1!
  // M15(3,0,r=0): (3,0)[city], (3,1)[plain], (2,1)[mtn] -> disjoint!
  // Wait: put CO home ML3(1,-1,r=0): (1,-1)[plain], (1,0)? Let's place ML3 separately or test CI/MA/CO/TW cleanly:
  const placed: PlacedTriHex[] = [
    { instanceId: 'ci', moduleId: 'ML1', anchorQ: 0, anchorR: 0, rotation: 0 },   // (0,0)[CI]
    { instanceId: 'c1', moduleId: 'M15', anchorQ: 1, anchorR: 0, rotation: 5 },   // (1,0)[city], (2,0)[plain]
    { instanceId: 'tw1', moduleId: 'MTW1', anchorQ: 3, anchorR: 0, rotation: 0 }, // (3,0)[plain], (4,0)[TW]
    { instanceId: 'tw2', moduleId: 'MTW2', anchorQ: 3, anchorR: 1, rotation: 0 }, // (3,1)[mtn], (4,1)[TW]
  ];
  const world = buildWorldHexMap(placed, BUILTIN_MAP_MODULES);
  const homeTokens = collectMinorHomeTokens(placed, BUILTIN_MAP_MODULES);
  assert.deepEqual(homeTokens['0,0:c'], ['CI']);
  assert.deepEqual(homeTokens['4,0:c'], ['TW']);
  assert.deepEqual(homeTokens['4,1:c'], ['TW']);

  const laid: Record<string, LaidTile> = {
    '0,0': { tileId: '57', rotation: 1 }, // E-W, val 20
    '1,0': { tileId: 'G50', rotation: 1 }, // gray city 50, E-W + NE/SE/SW
    '2,0': { tileId: '9', rotation: 1 },  // E-W plain
    '3,0': { tileId: '9', rotation: 1 },  // E-W plain
    '4,0': { tileId: '57', rotation: 1 }, // TW1 city 20
  };
  const resolved = new Map<string, ResolvedHex>();
  for (const [k, b] of world) {
    resolved.set(k, resolveHex(b, laid[k], undefined, 'gray'));
  }

  // 1) CIRCUS (CI): 3-train on CI(20) - c1(50) doubles c1 -> 20 + 50*2 = 120 (consumes 3 stops total)
  const comps = createInitialCompanies();
  comps.CI.trains = ['3'];
  const ciSols = solveCompanyRevenue(resolved, homeTokens, comps.CI, {
    phase: 'gray',
    ditsCountAsStops: false,
    allowLocalLines: false,
    maxResults: 5,
  });
  assert.equal(ciSols[0].totalRevenue, 120);
  assert.equal(ciSols[0].trainRoutes[0].stops.some((s) => s.doubled), true);

  // CIRCUS with 2-train cannot double (needs 2 + 1 = 3 stops) -> runs CI(20)+c1(50)=70
  comps.CI.trains = ['2'];
  const ci2Sols = solveCompanyRevenue(resolved, homeTokens, comps.CI, {
    phase: 'gray',
    ditsCountAsStops: false,
    allowLocalLines: false,
    maxResults: 5,
  });
  assert.equal(ci2Sols[0].totalRevenue, 70);

  // CIRCUS once per OR: 2x 3-trains cannot both double -> 120 + (something disjoint; add branch from 1,0 SE -> 1,1? here check at most 1 usesCircus)
  // Put a Major C inheriting CI with 3-train + 3-train and token on (1,0) & (4,0):
  // (0,0)-(1,0) = 20+50*2 = 120 (uses Circus); second 3-train runs (1,0)-(4,0)? Same node (1,0) is allowed? Wait: (1,0)-(2,0)-(3,0)-(4,0) doesn't share segments with (0,0)-(1,0)!
  // Train 1: (0,0)[20] -> (1,0)[100, doubled] = 120; Train 2: (1,0)[50] -> (4,0)[20] = 70 => 190 (NOT 120 + 120 = 240!)
  const multiCiTokens: Record<string, CompanyId[]> = { '1,0:c': ['C'] };
  comps.C.inheritedMinors = ['CI'];
  comps.C.trains = ['3', '3'];
  const multiCiSols = solveCompanyRevenue(resolved, multiCiTokens, comps.C, {
    phase: 'gray',
    ditsCountAsStops: false,
    allowLocalLines: false,
    maxResults: 5,
  });
  assert.equal(multiCiSols[0].totalRevenue, 190);
  assert.equal(multiCiSols[0].trainRoutes.filter((r) => r.usesCircus).length, 1);

  // 2) MANIFACTURING (MA): Permanent 2-train ('2P') operates with 2 stops even in gray phase
  comps.MA.trains = ['2P'];
  const maTokens: Record<string, CompanyId[]> = { '1,0:c': ['MA'] };
  const maSols = solveCompanyRevenue(resolved, maTokens, comps.MA, {
    phase: 'gray',
    ditsCountAsStops: false,
    allowLocalLines: false,
    maxResults: 5,
  });
  assert.equal(maSols[0].totalRevenue, 70); // (0,0)[20] + (1,0)[50]

  // 3) COUPLING (CO):
  // 3a) Single 4-train splits into 2-train + 2-train running two disjoint branches out of (1,0):
  // (0,0)[20]-(1,0)[50] = 70 AND (1,0)[50]-(4,0)[20] = 70 => 140! (vs single 4-train max 20+50+20 = 90)
  const coTokens: Record<string, CompanyId[]> = { '1,0:c': ['CO'] };
  comps.CO.trains = ['4'];
  const coSplitSols = solveCompanyRevenue(resolved, coTokens, comps.CO, {
    phase: 'gray',
    ditsCountAsStops: false,
    allowLocalLines: false,
    maxResults: 5,
  });
  assert.equal(coSplitSols[0].totalRevenue, 140);
  assert.equal(coSplitSols[0].trainRoutes.length, 2);

  // 3b) Coupling 2 trains ('2' + '2') into 1 train + XR (+1 stop): becomes 5-stop single train
  // Let's test coupling [2, 2] with XR where linear chain of 3 cities (0,0)[20] - (1,0)[50] - (4,0)[20] vs local branch:
  // If we use a chain of 5 cities or simply check [2, 2] -> 4-stop train visits 3 cities (20+50+20=90) while uncoupled 2-trains only have 2 stops each!
  // On our 3-city linear graph with token only on (0,0) (so two 2-trains CANNOT both pass through 0,0!):
  // Wait: token on (0,0): ['S'], S has ['CO', 'XR'] and trains ['2', '2'] (single line from 0,0 -> 1,0 -> 4,0 has only 3 cities, so 2-train gets 70, coupled 4-train gets 20+50+20=90!)
  const coCoupleTokens: Record<string, CompanyId[]> = { '0,0:c': ['S'] };
  comps.S.inheritedMinors = ['CO', 'XR'];
  comps.S.trains = ['2', '2'];
  const coCoupleSols = solveCompanyRevenue(resolved, coCoupleTokens, comps.S, {
    phase: 'gray',
    ditsCountAsStops: false,
    allowLocalLines: false,
    maxResults: 5,
  });
  assert.equal(coCoupleSols[0].totalRevenue, 90);
  assert.equal(coCoupleSols[0].trainRoutes.length, 1);
  assert.ok(coCoupleSols[0].trainRoutes[0].displayLabel?.includes('連結・XR+1'));
});

test('computeAnchoredZoom preserves pinch focal point, supports pan, and clamps zoom bounds', () => {
  // Clamp bounds
  assert.equal(clampBoardZoom(0.1), 0.4);
  assert.equal(clampBoardZoom(5.0), 2.4);

  // Zoom in 1.5x around focal point (100, -50) while also panning midpoint by (+20, +10)
  const origPan = { x: 40, y: 10 };
  const origZoom = 1;
  const startFocal = { x: 100, y: -50 };
  const currentFocal = { x: 120, y: -40 };
  const worldBefore = {
    x: (startFocal.x - origPan.x) / origZoom,
    y: (startFocal.y - origPan.y) / origZoom,
  };
  const next = computeAnchoredZoom(origPan, origZoom, startFocal, currentFocal, 1.5);
  assert.equal(next.zoom, 1.5);
  // The same world coordinate must now lie directly under currentFocal
  const svgAfter = {
    x: worldBefore.x * next.zoom + next.pan.x,
    y: worldBefore.y * next.zoom + next.pan.y,
  };
  assert.ok(Math.abs(svgAfter.x - currentFocal.x) < 0.05);
  assert.ok(Math.abs(svgAfter.y - currentFocal.y) < 0.05);

  // Over-zooming clamps at 2.4 while still keeping focal point accurate
  const maxed = computeAnchoredZoom(origPan, origZoom, startFocal, startFocal, 4.0);
  assert.equal(maxed.zoom, 2.4);
  assert.ok(Math.abs(worldBefore.x * maxed.zoom + maxed.pan.x - startFocal.x) < 0.05);
});
