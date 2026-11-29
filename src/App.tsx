import { useEffect, useMemo, useState } from 'react';
import { BoardStatePanel } from './components/BoardStatePanel';
import {
  type DraftModulePlacement,
  type DraftTilePlacement,
  HexBoard,
} from './components/HexBoard';
import { MapBuilderPanel } from './components/MapBuilderPanel';
import { RevenuePanel } from './components/RevenuePanel';
import { SaveLoadModal } from './components/SaveLoadModal';
import { COMPANY_MAP, createInitialCompanies, MAJOR_COMPANIES, MINOR_COMPANIES } from './data/companies';
import {
  BUILTIN_MAP_MODULES,
  randomizeDistantAssignments,
  SAMPLE_PRESET_MAPS,
} from './data/mapModules';
import {
  canToggleCompanyToken,
  checkTilePlacement,
  countSuburbTokens,
  executeCompanyMerger,
  getMergedMinorIds,
  getSuburbTokenOwnerId,
  isBasicCityTileHex,
  isMajorCompanyEstablished,
  MAX_SUBURB_TOKENS,
  resolveHex,
  undoCompanyMerger,
  type ResolvedHex,
} from './engine/board';
import { rotateEdgeCW } from './engine/hex';
import { TRACK_TILE_MAP } from './data/trackTiles';
import {
  autoGenerateMap,
  buildRemainingModulePool,
  buildWorldHexMap,
  collectMinorHomeTokens,
  computePlainFillers,
  findValidPlacements,
  getPresentMinorIds,
  getTotalPhysicalTarget,
  validateTriHexPlacement,
} from './engine/mapBuilder';
import {
  applyDecodedMapToState,
  decodeMapInput,
  extractCapitalKeys,
  loadSavedMapSlots,
  persistSavedMapSlots,
  type SavedMapSlot,
} from './engine/mapStorage';
import { solveCompanyRevenue } from './engine/routeSolver';
import type {
  AppState,
  CompanyId,
  CompanyState,
  DistantAssignments,
  GameMode,
  HexOverride,
  MajorId,
  MergePartnerId,
  MinorId,
  PlacedTriHex,
  SolverOptions,
  TriHexModuleDef,
} from './types/game';
import './App.css';

const STORAGE_KEY = 'rla-tools-state-v7';

type AppMode = 'map' | 'play' | 'revenue';

function createDefaultState(): AppState {
  const preset = SAMPLE_PRESET_MAPS[0];
  const homeTokens = collectMinorHomeTokens(preset.modules, BUILTIN_MAP_MODULES);
  const companies = createInitialCompanies();
  companies.C = { ...companies.C, active: true, trains: ['3', '4'] };
  return {
    placedModules: [...preset.modules],
    customModules: [],
    fillerPlainKeys: [],
    laidTiles: {
      '0,0': { tileId: '57', rotation: 1 },
      '-1,0': { tileId: '57', rotation: 1 },
      '-2,0': { tileId: '57', rotation: 1 },
    },
    tokens: {
      ...homeTokens,
      '0,0:c': ['C'],
    },
    hexOverrides: {},
    distantAssignments: randomizeDistantAssignments(),
    companies,
    mergerHistory: [],
    selectedCompanyId: 'C',
    solverOptions: {
      phase: 'green',
      ditsCountAsStops: false,
      allowLocalLines: true,
      maxResults: 5,
    },
  };
}

const LEGACY_MAJOR_ID_MAP: Record<string, CompanyId> = {
  SYN: 'S',
  INT: 'I',
  CON: 'C',
  UNL: 'U',
  FED: 'F',
  EXP: 'E',
};

function normalizeCompanyId(id: string | undefined, fallback: CompanyId): CompanyId {
  if (!id) return fallback;
  const mapped = LEGACY_MAJOR_ID_MAP[id] ?? id;
  return mapped in COMPANY_MAP ? (mapped as CompanyId) : fallback;
}

function normalizeRestoredState(base: AppState, parsed: Partial<AppState>): AppState {
  const companies = { ...base.companies };
  if (parsed.companies) {
    for (const [rawId, rawComp] of Object.entries(parsed.companies)) {
      const cid = normalizeCompanyId(rawId, 'C');
      if (cid in COMPANY_MAP && rawComp) {
        companies[cid] = { ...companies[cid], ...rawComp, id: cid };
      }
    }
  }
  const tokens: Record<string, CompanyId[]> = {};
  const rawTokens = parsed.tokens ?? base.tokens;
  for (const [k, list] of Object.entries(rawTokens)) {
    tokens[k] = list.map((cid) => normalizeCompanyId(cid, 'C'));
  }
  return {
    ...base,
    ...parsed,
    tokens,
    distantAssignments: parsed.distantAssignments ?? base.distantAssignments,
    companies,
    mergerHistory: Array.isArray(parsed.mergerHistory) ? parsed.mergerHistory : [],
    selectedCompanyId: normalizeCompanyId(parsed.selectedCompanyId, base.selectedCompanyId),
    solverOptions: {
      ...base.solverOptions,
      ...(parsed.solverOptions ?? {}),
    },
  };
}

function loadSavedState(): { initialState: AppState; loadedFromUrlMsg: string | null } {
  const base = createDefaultState();
  try {
    if (typeof window !== 'undefined' && window.location.hash.includes('map=')) {
      const decoded = decodeMapInput(window.location.hash);
      if (decoded && decoded.kind === 'map') {
        const applied = applyDecodedMapToState(base, decoded, BUILTIN_MAP_MODULES);
        return {
          initialState: applied,
          loadedFromUrlMsg: `共有URLからマップ（${applied.placedModules.length}モジュール）を読み込みました。`,
        };
      }
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { initialState: base, loadedFromUrlMsg: null };
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return {
      initialState: normalizeRestoredState(base, parsed),
      loadedFromUrlMsg: null,
    };
  } catch {
    return { initialState: base, loadedFromUrlMsg: null };
  }
}

export function App() {
  const [boot] = useState(loadSavedState);
  const [state, setState] = useState<AppState>(boot.initialState);
  const [savedSlots, setSavedSlots] = useState<SavedMapSlot[]>(loadSavedMapSlots);
  const [mode, setMode] = useState<AppMode>('map');
  const [selectedHexKey, setSelectedHexKey] = useState<string | null>(null);
  const [draftPlacement, setDraftPlacement] = useState<DraftModulePlacement | null>(null);
  const [capitalModeActive, setCapitalModeActive] = useState(false);
  const [draftCapitalHexKey, setDraftCapitalHexKey] = useState<string | null>(null);
  const [draftTile, setDraftTile] = useState<DraftTilePlacement | null>(null);
  const [tileEnforceRules, setTileEnforceRules] = useState(true);
  const [selectedSolutionIdx, setSelectedSolutionIdx] = useState(0);
  const [focusedTrainIndex, setFocusedTrainIndex] = useState<number | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(boot.loadedFromUrlMsg);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  useEffect(() => {
    persistSavedMapSlots(savedSlots);
  }, [savedSlots]);

  const moduleCatalog = useMemo(
    () => [...BUILTIN_MAP_MODULES, ...state.customModules],
    [state.customModules]
  );

  const moduleCodeById = useMemo(
    () => Object.fromEntries(moduleCatalog.map((m) => [m.id, m.code])),
    [moduleCatalog]
  );

  const worldMap = useMemo(
    () => buildWorldHexMap(state.placedModules, moduleCatalog, state.fillerPlainKeys),
    [state.placedModules, moduleCatalog, state.fillerPlainKeys]
  );

  const presentMinorIds = useMemo(
    () => getPresentMinorIds(state.placedModules, moduleCatalog),
    [state.placedModules, moduleCatalog]
  );

  const resolvedHexes = useMemo(() => {
    const out = new Map<string, ResolvedHex>();
    for (const [k, base] of worldMap) {
      out.set(
        k,
        resolveHex(
          base,
          state.laidTiles[k],
          state.hexOverrides[k],
          state.solverOptions.phase,
          state.distantAssignments
        )
      );
    }
    return out;
  }, [
    worldMap,
    state.laidTiles,
    state.hexOverrides,
    state.solverOptions.phase,
    state.distantAssignments,
  ]);

  const draftModuleDef = useMemo(
    () =>
      draftPlacement ? moduleCatalog.find((m) => m.id === draftPlacement.moduleId) ?? null : null,
    [moduleCatalog, draftPlacement]
  );

  const draftValidation = useMemo(() => {
    if (mode !== 'map' || !draftModuleDef || !draftPlacement) return null;
    const baseOnlyWorld = buildWorldHexMap(state.placedModules, moduleCatalog);
    return validateTriHexPlacement(
      baseOnlyWorld,
      draftModuleDef,
      draftPlacement.anchorQ,
      draftPlacement.anchorR,
      draftPlacement.rotation,
      { requireThreeEdges: false }
    );
  }, [mode, state.placedModules, moduleCatalog, draftModuleDef, draftPlacement]);

  const selectedResolvedHex = selectedHexKey ? resolvedHexes.get(selectedHexKey) ?? null : null;

  const draftTileValidation = useMemo(() => {
    if (mode !== 'play' || !draftTile) return null;
    const targetHex = resolvedHexes.get(draftTile.hexKey);
    const tileDef = TRACK_TILE_MAP[draftTile.tileId];
    if (!targetHex || !tileDef) return null;
    const isCap = Boolean(targetHex.override?.isCapital || targetHex.base.feature === 'capital');
    return checkTilePlacement(
      targetHex.base,
      tileDef,
      draftTile.rotation,
      targetHex.laidTile,
      tileEnforceRules,
      worldMap,
      isCap
    );
  }, [mode, draftTile, resolvedHexes, tileEnforceRules, worldMap]);

  const eligibleCapitalHexKeys = useMemo(() => {
    const out = new Set<string>();
    for (const [k, base] of worldMap) {
      if (
        base.feature === 'city' &&
        !base.minorHome &&
        base.terrain === 'plain' &&
        !state.hexOverrides[k]?.isCapital
      ) {
        out.add(k);
      }
    }
    return out;
  }, [worldMap, state.hexOverrides]);

  const activeSelectedCompanyId: CompanyId = useMemo(() => {
    const mergedMinors = getMergedMinorIds(state.companies);
    const def = COMPANY_MAP[state.selectedCompanyId];
    if (def.kind === 'minor') {
      if (presentMinorIds.has(def.id as MinorId) && !mergedMinors.has(def.id as MinorId)) {
        return state.selectedCompanyId;
      }
    } else if (isMajorCompanyEstablished(def.id as MajorId, state.companies, state.tokens)) {
      return state.selectedCompanyId;
    }
    const firstPresentMinor = MINOR_COMPANIES.find(
      (m) => presentMinorIds.has(m.id as MinorId) && !mergedMinors.has(m.id as MinorId)
    );
    if (firstPresentMinor) return firstPresentMinor.id;
    const firstEstablishedMajor = MAJOR_COMPANIES.find((m) =>
      isMajorCompanyEstablished(m.id as MajorId, state.companies, state.tokens)
    );
    return (firstEstablishedMajor?.id ?? 'C') as CompanyId;
  }, [state.selectedCompanyId, state.companies, state.tokens, presentMinorIds]);

  const solutions = useMemo(() => {
    if (mode !== 'revenue') return [];
    const comp = state.companies[activeSelectedCompanyId];
    return solveCompanyRevenue(resolvedHexes, state.tokens, comp, state.solverOptions);
  }, [mode, resolvedHexes, state.tokens, state.companies, activeSelectedCompanyId, state.solverOptions]);

  const activeSolution = solutions[selectedSolutionIdx] ?? solutions[0] ?? null;

  const handleStartDraftModule = (moduleId: string) => {
    setCapitalModeActive(false);
    setDraftCapitalHexKey(null);
    const modDef = moduleCatalog.find((m) => m.id === moduleId);
    if (!modDef) return;
    if (state.placedModules.length === 0) {
      setDraftPlacement({ moduleId, anchorQ: 0, anchorR: 0, rotation: 0 });
      return;
    }
    const strictCandidates = findValidPlacements(state.placedModules, moduleCatalog, modDef);
    const candidates =
      strictCandidates.length > 0
        ? strictCandidates
        : findValidPlacements(state.placedModules, moduleCatalog, modDef, {
            requireThreeEdges: false,
          });
    if (candidates.length > 0) {
      const pick = candidates[0];
      setDraftPlacement({
        moduleId,
        anchorQ: pick.anchorQ,
        anchorR: pick.anchorR,
        rotation: pick.rotation,
      });
    } else {
      setDraftPlacement({ moduleId, anchorQ: 0, anchorR: 0, rotation: 0 });
    }
  };

  const handleToggleCapitalMode = () => {
    setDraftPlacement(null);
    setDraftCapitalHexKey(null);
    setCapitalModeActive((v) => !v);
  };

  const handleCommitCapital = () => {
    if (!draftCapitalHexKey) return;
    setState((prev) => ({
      ...prev,
      hexOverrides: {
        ...prev.hexOverrides,
        [draftCapitalHexKey]: {
          ...prev.hexOverrides[draftCapitalHexKey],
          isCapital: true,
        },
      },
    }));
    setDraftCapitalHexKey(null);
    setCapitalModeActive(false);
  };

  const handleClearCapitals = () => {
    setState((prev) => {
      const next: typeof prev.hexOverrides = {};
      for (const [k, ov] of Object.entries(prev.hexOverrides)) {
        const rest = { ...ov };
        delete rest.isCapital;
        if (Object.keys(rest).length > 0) next[k] = rest;
      }
      return { ...prev, hexOverrides: next };
    });
    setDraftCapitalHexKey(null);
    setCapitalModeActive(false);
  };

  const handleCommitDraft = () => {
    if (!draftModuleDef || !draftPlacement || !draftValidation?.valid) return;
    const next: PlacedTriHex = {
      instanceId: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      moduleId: draftModuleDef.id,
      anchorQ: draftPlacement.anchorQ,
      anchorR: draftPlacement.anchorR,
      rotation: draftPlacement.rotation,
    };
    const newHomeTokens = collectMinorHomeTokens([next], moduleCatalog);
    const targetTotal = getTotalPhysicalTarget(moduleCatalog, 'long');
    setState((prev) => {
      const nextPlaced = [...prev.placedModules, next];
      const allPhysical =
        nextPlaced.filter((m) => !m.moduleId.startsWith('CUST-')).length >= targetTotal;
      const shouldAutoAssignDistant =
        allPhysical && Object.keys(prev.distantAssignments).length === 0;
      const nextFillers = allPhysical
        ? computePlainFillers(buildWorldHexMap(nextPlaced, moduleCatalog))
        : prev.fillerPlainKeys;
      return {
        ...prev,
        placedModules: nextPlaced,
        fillerPlainKeys: nextFillers,
        tokens: {
          ...newHomeTokens,
          ...prev.tokens,
        },
        distantAssignments: shouldAutoAssignDistant
          ? randomizeDistantAssignments()
          : prev.distantAssignments,
      };
    });
    setDraftPlacement(null);
  };

  const handleRemovePlacedModule = (instanceId: string) => {
    setState((prev) => {
      const removedHexKeys = new Set(
        Array.from(worldMap.values())
          .filter((h) => h.instanceId === instanceId)
          .map((h) => h.key)
      );
      const nextLaid = { ...prev.laidTiles };
      const nextOverrides = { ...prev.hexOverrides };
      const nextTokens = { ...prev.tokens };
      for (const hk of removedHexKeys) {
        delete nextLaid[hk];
        delete nextOverrides[hk];
        for (const tk of Object.keys(nextTokens)) {
          if (tk.startsWith(`${hk}:`)) delete nextTokens[tk];
        }
      }
      return {
        ...prev,
        placedModules: prev.placedModules.filter((m) => m.instanceId !== instanceId),
        laidTiles: nextLaid,
        hexOverrides: nextOverrides,
        tokens: nextTokens,
      };
    });
    setSelectedHexKey(null);
  };

  const handleAutoFillRemaining = () => {
    const remaining = buildRemainingModulePool(state.placedModules, moduleCatalog, 'long');
    if (remaining.length === 0) {
      setStatusMsg('未配置のモジュールはありません。');
      return;
    }
    const { placed, unplacedIds } = autoGenerateMap(state.placedModules, moduleCatalog, remaining);
    const homeTokens = collectMinorHomeTokens(placed, moduleCatalog);
    const fillers = computePlainFillers(buildWorldHexMap(placed, moduleCatalog));
    setState((prev) => ({
      ...prev,
      placedModules: placed,
      fillerPlainKeys: fillers,
      tokens: { ...homeTokens, ...prev.tokens },
      distantAssignments:
        Object.keys(prev.distantAssignments).length === 0
          ? randomizeDistantAssignments()
          : prev.distantAssignments,
    }));
    setStatusMsg(
      unplacedIds.length === 0
        ? `残り ${remaining.length} 枚を配置し、平地補充(${fillers.length}枚)・遠方収益配置を完了しました。`
        : `${remaining.length - unplacedIds.length} 枚を配置（${unplacedIds.length} 枚は黒枠制約等により未配置）。`
    );
  };

  const handleAutoGenerateFresh = (genMode: GameMode, count?: number) => {
    const fullPool = buildRemainingModulePool([], moduleCatalog, genMode);
    const selected =
      count !== undefined
        ? [...fullPool].sort(() => Math.random() - 0.5).slice(0, count)
        : fullPool;
    const { placed, unplacedIds } = autoGenerateMap([], moduleCatalog, selected);
    const homeTokens = collectMinorHomeTokens(placed, moduleCatalog);
    const fillers =
      count === undefined ? computePlainFillers(buildWorldHexMap(placed, moduleCatalog)) : [];
    const distantTargets =
      genMode === 'short' ? (['M27', 'M28'] as const) : (['M26', 'M27', 'M28'] as const);
    setState((prev) => ({
      ...prev,
      placedModules: placed,
      fillerPlainKeys: fillers,
      laidTiles: {},
      tokens: homeTokens,
      hexOverrides: {},
      distantAssignments: randomizeDistantAssignments(distantTargets),
      companies: createInitialCompanies(),
      mergerHistory: [],
    }));
    setSelectedHexKey(null);
    setDraftPlacement(null);
    const modeLabel = count ? `${count}枚ランダム` : genMode === 'short' ? 'ショート' : 'ロング';
    setStatusMsg(
      unplacedIds.length === 0
        ? `${modeLabel}（${placed.length} 枚）で新規マップを自動生成しました。`
        : `${modeLabel}で ${placed.length} 枚を自動配置しました（${unplacedIds.length} 枚未配置）。`
    );
  };

  const handleUpdateCompany = (id: CompanyId, patch: Partial<CompanyState>) => {
    setState((prev) => ({
      ...prev,
      companies: {
        ...prev.companies,
        [id]: { ...prev.companies[id], ...patch },
      },
    }));
    setSelectedSolutionIdx(0);
  };

  const handleLayTile = (hKey: string, tileId: string, rotation: number) => {
    setState((prev) => ({
      ...prev,
      laidTiles: {
        ...prev.laidTiles,
        [hKey]: { tileId, rotation },
      },
    }));
  };

  const handleRemoveTile = (hKey: string) => {
    if (draftTile?.hexKey === hKey) setDraftTile(null);
    setState((prev) => {
      const next = { ...prev.laidTiles };
      delete next[hKey];
      const existingOv = prev.hexOverrides[hKey];
      if (!existingOv?.suburbTokens) {
        return { ...prev, laidTiles: next };
      }
      const nextOverrides = { ...prev.hexOverrides };
      const { suburbTokens: _removed, ...restOv } = existingOv;
      if (Object.keys(restOv).length === 0 || (!restOv.isCapital && restOv.customValue === undefined && restOv.customSlots === undefined)) {
        delete nextOverrides[hKey];
      } else {
        nextOverrides[hKey] = restOv;
      }
      return { ...prev, laidTiles: next, hexOverrides: nextOverrides };
    });
  };

  const handleStartDraftTile = (hKey: string, tileId: string) => {
    const targetHex = resolvedHexes.get(hKey);
    const tileDef = TRACK_TILE_MAP[tileId];
    if (!targetHex || !tileDef) return;
    const isCap = Boolean(targetHex.override?.isCapital || targetHex.base.feature === 'capital');
    const firstValid = tileEnforceRules
      ? [0, 1, 2, 3, 4, 5].find(
          (rot) =>
            checkTilePlacement(
              targetHex.base,
              tileDef,
              rot,
              targetHex.laidTile,
              true,
              worldMap,
              isCap
            ).valid
        ) ?? 0
      : 0;
    setDraftTile({ hexKey: hKey, tileId, rotation: firstValid });
  };

  const handleRotateDraftTile = () => {
    if (!draftTile) return;
    const targetHex = resolvedHexes.get(draftTile.hexKey);
    const tileDef = TRACK_TILE_MAP[draftTile.tileId];
    if (!targetHex || !tileDef) return;

    if (!tileEnforceRules) {
      setDraftTile({ ...draftTile, rotation: (draftTile.rotation + 1) % 6 });
      return;
    }

    const isCap = Boolean(targetHex.override?.isCapital || targetHex.base.feature === 'capital');
    const getSegSig = (rot: number) =>
      tileDef.segments
        .map((s) => {
          const a = s.a.type === 'port' ? `p${rotateEdgeCW(s.a.edge, rot)}` : `n${s.a.nodeId}`;
          const b = s.b.type === 'port' ? `p${rotateEdgeCW(s.b.edge, rot)}` : `n${s.b.nodeId}`;
          return a < b ? `${a}-${b}` : `${b}-${a}`;
        })
        .sort()
        .join(',');

    const currSig = getSegSig(draftTile.rotation);
    let fallbackValid: number | null = null;
    for (let step = 1; step <= 5; step++) {
      const cand = (draftTile.rotation + step) % 6;
      if (
        checkTilePlacement(
          targetHex.base,
          tileDef,
          cand,
          targetHex.laidTile,
          true,
          worldMap,
          isCap
        ).valid
      ) {
        if (getSegSig(cand) !== currSig) {
          setDraftTile({ ...draftTile, rotation: cand });
          return;
        }
        if (fallbackValid === null) fallbackValid = cand;
      }
    }
    if (fallbackValid !== null) {
      setDraftTile({ ...draftTile, rotation: fallbackValid });
    }
  };

  const handleCommitDraftTile = () => {
    if (!draftTile || !draftTileValidation?.valid) return;
    handleLayTile(draftTile.hexKey, draftTile.tileId, draftTile.rotation);
    setDraftTile(null);
  };

  const handleToggleToken = (hKey: string, nodeId: string, companyId: CompanyId) => {
    const hexBase = worldMap.get(hKey);
    if (!hexBase) return;
    const targetNode = resolvedHexes.get(hKey)?.nodes.find((n) => n.id === nodeId);
    const nKey = `${hKey}:${nodeId}`;
    setState((prev) => {
      const check = canToggleCompanyToken(
        companyId,
        hexBase,
        prev.hexOverrides[hKey],
        nodeId,
        prev.tokens,
        prev.companies,
        targetNode?.slots
      );
      const curr = prev.tokens[nKey] ?? [];
      const exists = curr.includes(companyId);
      if (exists && !check.canRemove) return prev;
      if (!exists && !check.canAdd) return prev;
      const nextList = exists ? curr.filter((c) => c !== companyId) : [...curr, companyId];
      const nextTokens = { ...prev.tokens };
      if (nextList.length === 0) {
        delete nextTokens[nKey];
      } else {
        nextTokens[nKey] = nextList;
      }
      return { ...prev, tokens: nextTokens };
    });
  };

  const handleUpdateHexOverride = (hKey: string, override: HexOverride) => {
    const hexBase = worldMap.get(hKey);
    setState((prev) => {
      const cleaned: HexOverride = { ...override };
      if (!cleaned.isCapital) delete cleaned.isCapital;
      if (!cleaned.suburbTokens || cleaned.suburbTokens <= 0) {
        delete cleaned.suburbTokens;
      } else {
        const alreadyPlacedHere = (prev.hexOverrides[hKey]?.suburbTokens ?? 0) > 0;
        const hasSuburbOwner = getSuburbTokenOwnerId(presentMinorIds, prev.companies) !== null;
        const canAddHere =
          hasSuburbOwner &&
          Boolean(hexBase && isBasicCityTileHex(hexBase, prev.laidTiles[hKey], cleaned)) &&
          (alreadyPlacedHere || countSuburbTokens(prev.hexOverrides, hKey) < MAX_SUBURB_TOKENS);
        if (canAddHere) {
          cleaned.suburbTokens = 1;
        } else {
          delete cleaned.suburbTokens;
        }
      }
      const nextOverrides = { ...prev.hexOverrides };
      if (
        !cleaned.isCapital &&
        !cleaned.suburbTokens &&
        cleaned.customValue === undefined &&
        cleaned.customSlots === undefined
      ) {
        delete nextOverrides[hKey];
      } else {
        nextOverrides[hKey] = cleaned;
      }
      return {
        ...prev,
        hexOverrides: nextOverrides,
      };
    });
  };

  const handleMergeCompanies = (
    initiatorId: MinorId,
    partnerId: MergePartnerId,
    majorId: MajorId
  ) => {
    const isIndependent = partnerId === 'INDEPENDENT';
    setState((prev) => {
      const merged = executeCompanyMerger(
        prev.tokens,
        prev.companies,
        initiatorId,
        partnerId,
        majorId
      );
      const nextSelected =
        prev.selectedCompanyId === initiatorId ||
        (!isIndependent && prev.selectedCompanyId === partnerId)
          ? majorId
          : prev.selectedCompanyId;
      return {
        ...prev,
        tokens: merged.tokens,
        companies: merged.companies,
        mergerHistory: [...(prev.mergerHistory ?? []), merged.record],
        selectedCompanyId: nextSelected,
      };
    });
    setSelectedSolutionIdx(0);
    setFocusedTrainIndex(null);
    setStatusMsg(
      isIndependent
        ? `${initiatorId} が単独で ${COMPANY_MAP[majorId].nameJa} へアップグレードしました。`
        : `${initiatorId} と ${partnerId} が合併し、${COMPANY_MAP[majorId].nameJa} を設立しました。`
    );
  };

  const handleUndoMerger = (majorId: MajorId) => {
    const history = state.mergerHistory ?? [];
    const idx = history.map((r) => r.majorId).lastIndexOf(majorId);
    if (idx < 0) return;
    const record = history[idx];
    setState((prev) => {
      const prevHist = prev.mergerHistory ?? [];
      const recIdx = prevHist.map((r) => r.majorId).lastIndexOf(majorId);
      if (recIdx < 0) return prev;
      const targetRec = prevHist[recIdx];
      const undone = undoCompanyMerger(prev.tokens, prev.companies, targetRec);
      const nextHist = [...prevHist.slice(0, recIdx), ...prevHist.slice(recIdx + 1)];
      return {
        ...prev,
        tokens: undone.tokens,
        companies: undone.companies,
        mergerHistory: nextHist,
        selectedCompanyId:
          prev.selectedCompanyId === majorId ? targetRec.initiatorId : prev.selectedCompanyId,
      };
    });
    setSelectedSolutionIdx(0);
    setFocusedTrainIndex(null);
    setStatusMsg(
      record.partnerId === 'INDEPENDENT'
        ? `${COMPANY_MAP[majorId].nameJa} の単独設立を取り消し、${record.initiatorId} に戻しました。`
        : `${COMPANY_MAP[majorId].nameJa} の合併を取り消し、${record.initiatorId} と ${record.partnerId} に戻しました。`
    );
  };

  const handleUpdateSolverOptions = (patch: Partial<SolverOptions>) => {
    setState((prev) => ({
      ...prev,
      solverOptions: { ...prev.solverOptions, ...patch },
    }));
    setSelectedSolutionIdx(0);
    setFocusedTrainIndex(null);
  };

  const handleAddCustomModule = (mod: TriHexModuleDef) => {
    setState((prev) => ({
      ...prev,
      customModules: [...prev.customModules, mod],
    }));
  };

  const handleSaveSlot = (name: string, kind: 'map' | 'full') => {
    const slot: SavedMapSlot = {
      id: `slot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      savedAt: new Date().toISOString(),
      moduleCount: state.placedModules.length,
      kind,
      mapData: {
        placedModules: state.placedModules,
        customModules: state.customModules,
        fillerPlainKeys: state.fillerPlainKeys,
        capitalKeys: extractCapitalKeys(state.hexOverrides),
        distantAssignments: state.distantAssignments,
      },
      fullState: kind === 'full' ? state : undefined,
    };
    setSavedSlots((prev) => [slot, ...prev]);
    setStatusMsg(`「${name}」をタブレット内に保存しました。`);
  };

  const handleLoadSlot = (slot: SavedMapSlot, asMapOnly: boolean) => {
    if (!asMapOnly && slot.fullState) {
      const base = createDefaultState();
      setState(normalizeRestoredState(base, slot.fullState));
    } else {
      setState((prev) =>
        applyDecodedMapToState(
          prev,
          {
            kind: 'map',
            placedModules: slot.mapData.placedModules,
            customModules: slot.mapData.customModules,
            fillerPlainKeys: slot.mapData.fillerPlainKeys,
            capitalKeys: slot.mapData.capitalKeys,
            distantAssignments: slot.mapData.distantAssignments,
          },
          moduleCatalog
        )
      );
    }
    setDraftPlacement(null);
    setDraftCapitalHexKey(null);
    setCapitalModeActive(false);
    setDraftTile(null);
    setSelectedHexKey(null);
    setShowShareModal(false);
    setStatusMsg(`「${slot.name}」を読み込みました。`);
  };

  const handleImportString = (rawInput: string) => {
    const decoded = decodeMapInput(rawInput);
    if (!decoded) {
      setStatusMsg('無効なURL・共有コード・JSON形式です。');
      return;
    }
    if (decoded.kind === 'map') {
      setState((prev) => applyDecodedMapToState(prev, decoded, moduleCatalog));
      setStatusMsg(`共有マップ（${decoded.placedModules.length}モジュール）を読み込みました。`);
    } else {
      const base = createDefaultState();
      setState(normalizeRestoredState(base, decoded.state));
      setStatusMsg('盤面JSONデータを読み込みました。');
    }
    setDraftPlacement(null);
    setDraftCapitalHexKey(null);
    setCapitalModeActive(false);
    setDraftTile(null);
    setSelectedHexKey(null);
    setShowShareModal(false);
  };

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand">
          <span className="brand-dot" />
          <div>
            <div className="brand-title">RLA Tools</div>
            <div className="brand-sub">Railways of the Lost Atlas</div>
          </div>
        </div>

        <nav className="mode-tabs" aria-label="ツール切替">
          <button
            type="button"
            className={`mode-tab ${mode === 'map' ? 'mode-tab-active' : ''}`}
            onClick={() => {
              setMode('map');
              setDraftTile(null);
            }}
          >
            1. マップ構築
          </button>
          <button
            type="button"
            className={`mode-tab ${mode === 'play' ? 'mode-tab-active' : ''}`}
            onClick={() => {
              setMode('play');
              setDraftPlacement(null);
              setDraftCapitalHexKey(null);
              setCapitalModeActive(false);
            }}
          >
            2. 盤面・トークン
          </button>
          <button
            type="button"
            className={`mode-tab ${mode === 'revenue' ? 'mode-tab-active' : ''}`}
            onClick={() => {
              setMode('revenue');
              setDraftTile(null);
              setSelectedSolutionIdx(0);
              setFocusedTrainIndex(null);
            }}
          >
            3. 収益計算
          </button>
        </nav>

        <div className="header-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowShareModal(true)}
          >
            保存 / 読込
          </button>
        </div>
      </header>

      {statusMsg && (
        <div className="status-banner" onClick={() => setStatusMsg(null)}>
          <span>{statusMsg}</span>
          <span className="muted-text">（タップで閉じる）</span>
        </div>
      )}

      <main className="workspace">
        <section className="board-pane">
          <HexBoard
            mode={mode}
            resolvedHexes={resolvedHexes}
            tokensMap={state.tokens}
            phase={state.solverOptions.phase}
            distantAssignments={state.distantAssignments}
            selectedHexKey={selectedHexKey}
            onSelectHex={(k) => {
              if (draftTile && draftTile.hexKey !== k) {
                setDraftTile(null);
              }
              setSelectedHexKey(k);
            }}
            moduleCodeById={moduleCodeById}
            draftModuleDef={draftModuleDef}
            draftPlacement={draftPlacement}
            draftValidation={draftValidation}
            onUpdateDraft={setDraftPlacement}
            onCommitDraft={handleCommitDraft}
            onCancelDraft={() => setDraftPlacement(null)}
            capitalModeActive={capitalModeActive}
            draftCapitalHexKey={draftCapitalHexKey}
            eligibleCapitalHexKeys={eligibleCapitalHexKeys}
            onPickCapitalHex={(k) => setDraftCapitalHexKey(k)}
            onCommitCapital={handleCommitCapital}
            onCancelCapital={() => {
              setDraftCapitalHexKey(null);
              setCapitalModeActive(false);
            }}
            draftTile={draftTile}
            draftTileValidation={draftTileValidation}
            onRotateDraftTile={handleRotateDraftTile}
            onCommitDraftTile={handleCommitDraftTile}
            onCancelDraftTile={() => setDraftTile(null)}
            activeSolution={activeSolution}
            focusedTrainIndex={focusedTrainIndex}
          />
        </section>

        <aside className="side-pane">
          {mode === 'map' && (
            <MapBuilderPanel
              moduleCatalog={moduleCatalog}
              placedModules={state.placedModules}
              fillerCount={state.fillerPlainKeys.length}
              draftPlacement={draftPlacement}
              draftValidation={draftValidation}
              capitalModeActive={capitalModeActive}
              draftCapitalHexKey={draftCapitalHexKey}
              hexOverrides={state.hexOverrides}
              distantAssignments={state.distantAssignments}
              onStartDraftModule={handleStartDraftModule}
              onUpdateDraft={setDraftPlacement}
              onCommitDraft={handleCommitDraft}
              onCancelDraft={() => setDraftPlacement(null)}
              onToggleCapitalMode={handleToggleCapitalMode}
              onCommitCapital={handleCommitCapital}
              onCancelCapital={() => {
                setDraftCapitalHexKey(null);
                setCapitalModeActive(false);
              }}
              onClearCapitals={handleClearCapitals}
              onUndoLastModule={() => {
                const last = state.placedModules[state.placedModules.length - 1];
                if (last) handleRemovePlacedModule(last.instanceId);
              }}
              onClearMap={() => {
                setState((prev) => ({
                  ...prev,
                  placedModules: [],
                  fillerPlainKeys: [],
                  laidTiles: {},
                  tokens: {},
                  hexOverrides: {},
                  distantAssignments: {},
                  companies: createInitialCompanies(),
                  mergerHistory: [],
                }));
                setSelectedHexKey(null);
                setDraftPlacement(null);
                setDraftCapitalHexKey(null);
                setCapitalModeActive(false);
              }}
              onLoadPreset={(modules) => {
                const homeTokens = collectMinorHomeTokens(modules, moduleCatalog);
                setState((prev) => ({
                  ...prev,
                  placedModules: modules,
                  fillerPlainKeys: [],
                  laidTiles: {},
                  tokens: homeTokens,
                  hexOverrides: {},
                  distantAssignments: randomizeDistantAssignments(),
                  companies: createInitialCompanies(),
                  mergerHistory: [],
                }));
                setSelectedHexKey(null);
                setDraftPlacement(null);
                setDraftCapitalHexKey(null);
                setCapitalModeActive(false);
              }}
              onAutoFillRemaining={handleAutoFillRemaining}
              onAutoGenerateFresh={handleAutoGenerateFresh}
              onAddCustomModule={handleAddCustomModule}
              onRandomizeDistant={() => {
                setState((prev) => ({
                  ...prev,
                  distantAssignments: randomizeDistantAssignments(),
                }));
                setStatusMsg('遠方目的地の収益タイルをランダム配置しました。');
              }}
              onUpdateDistantAssignments={(next: DistantAssignments) =>
                setState((prev) => ({ ...prev, distantAssignments: next }))
              }
              onFillPlainHexes={() => {
                const baseOnly = buildWorldHexMap(state.placedModules, moduleCatalog);
                const fillers = computePlainFillers(baseOnly);
                setState((prev) => ({ ...prev, fillerPlainKeys: fillers }));
                setStatusMsg(`条件を満たす ${fillers.length} 箇所の空きヘクスを平地タイルで埋めました。`);
              }}
              onClearFillerHexes={() => {
                setState((prev) => ({ ...prev, fillerPlainKeys: [] }));
                setStatusMsg('平地補充ヘクスをクリアしました。');
              }}
            />
          )}

          {mode === 'play' && (
            <BoardStatePanel
              worldMap={worldMap}
              resolvedHexes={resolvedHexes}
              presentMinorIds={presentMinorIds}
              selectedHex={selectedResolvedHex}
              laidTiles={state.laidTiles}
              hexOverrides={state.hexOverrides}
              tokensMap={state.tokens}
              companies={state.companies}
              mergerHistory={state.mergerHistory ?? []}
              enforceRules={tileEnforceRules}
              draftTile={draftTile}
              draftTileValidation={draftTileValidation}
              onToggleEnforceRules={() => setTileEnforceRules((v) => !v)}
              onStartDraftTile={handleStartDraftTile}
              onRotateDraftTile={handleRotateDraftTile}
              onCommitDraftTile={handleCommitDraftTile}
              onCancelDraftTile={() => setDraftTile(null)}
              onRemoveTile={handleRemoveTile}
              onToggleToken={handleToggleToken}
              onUpdateHexOverride={handleUpdateHexOverride}
              onMergeCompanies={handleMergeCompanies}
              onUndoMerger={handleUndoMerger}
            />
          )}

          {mode === 'revenue' && (
            <RevenuePanel
              presentMinorIds={presentMinorIds}
              tokensMap={state.tokens}
              companies={state.companies}
              selectedCompanyId={activeSelectedCompanyId}
              solverOptions={state.solverOptions}
              distantAssignments={state.distantAssignments}
              solutions={solutions}
              selectedSolutionIdx={selectedSolutionIdx}
              focusedTrainIndex={focusedTrainIndex}
              onSelectCompany={(id) => {
                setState((prev) => ({ ...prev, selectedCompanyId: id }));
                setSelectedSolutionIdx(0);
              }}
              onUpdateOptions={handleUpdateSolverOptions}
              onRandomizeDistant={() =>
                setState((prev) => ({
                  ...prev,
                  distantAssignments: randomizeDistantAssignments(),
                }))
              }
              onSelectSolutionIdx={setSelectedSolutionIdx}
              onFocusTrain={setFocusedTrainIndex}
              onUpdateCompany={handleUpdateCompany}
            />
          )}
        </aside>
      </main>

      {showShareModal && (
        <SaveLoadModal
          state={state}
          savedSlots={savedSlots}
          onClose={() => setShowShareModal(false)}
          onSaveSlot={handleSaveSlot}
          onLoadSlot={handleLoadSlot}
          onDeleteSlot={(id) => setSavedSlots((prev) => prev.filter((s) => s.id !== id))}
          onImportString={handleImportString}
          onResetDefault={() => {
            setState(createDefaultState());
            setDraftTile(null);
            setShowShareModal(false);
            setStatusMsg('初期テスト盤面にリセットしました。');
          }}
          onNotify={(msg) => setStatusMsg(msg)}
        />
      )}
    </div>
  );
}

export default App;
