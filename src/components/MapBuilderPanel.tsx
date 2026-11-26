import React, { useState } from 'react';
import { DISTANT_REVENUE_TILES, SAMPLE_PRESET_MAPS } from '../data/mapModules';
import {
  getTotalPhysicalTarget,
  type PlacementValidation,
} from '../engine/mapBuilder';
import type {
  DistantAssignments,
  DistantTileId,
  GameMode,
  HexFeature,
  HexOverride,
  PlacedTriHex,
  TerrainType,
  TriHexCellDef,
  TriHexModuleDef,
} from '../types/game';
import type { DraftModulePlacement } from './HexBoard';
import { CapitalTilePreview, TriHexPreview } from './MiniHexPreview';

interface MapBuilderPanelProps {
  moduleCatalog: readonly TriHexModuleDef[];
  placedModules: readonly PlacedTriHex[];
  fillerCount: number;
  draftPlacement: DraftModulePlacement | null;
  draftValidation: PlacementValidation | null;
  capitalModeActive: boolean;
  draftCapitalHexKey: string | null;
  hexOverrides: Record<string, HexOverride>;
  distantAssignments: DistantAssignments;
  onStartDraftModule: (id: string) => void;
  onUpdateDraft: (next: DraftModulePlacement) => void;
  onCommitDraft: () => void;
  onCancelDraft: () => void;
  onToggleCapitalMode: () => void;
  onCommitCapital: () => void;
  onCancelCapital: () => void;
  onClearCapitals: () => void;
  onUndoLastModule: () => void;
  onClearMap: () => void;
  onLoadPreset: (modules: PlacedTriHex[]) => void;
  onAutoFillRemaining: () => void;
  onAutoGenerateFresh: (genMode: GameMode, count?: number) => void;
  onAddCustomModule: (mod: TriHexModuleDef) => void;
  onRandomizeDistant: () => void;
  onUpdateDistantAssignments: (next: DistantAssignments) => void;
  onFillPlainHexes: () => void;
  onClearFillerHexes: () => void;
}

export const MapBuilderPanel: React.FC<MapBuilderPanelProps> = ({
  moduleCatalog,
  placedModules,
  fillerCount,
  draftPlacement,
  draftValidation,
  capitalModeActive,
  draftCapitalHexKey,
  hexOverrides,
  distantAssignments,
  onStartDraftModule,
  onUpdateDraft,
  onCommitDraft,
  onCancelDraft,
  onToggleCapitalMode,
  onCommitCapital,
  onCancelCapital,
  onClearCapitals,
  onUndoLastModule,
  onClearMap,
  onLoadPreset,
  onAutoFillRemaining,
  onAutoGenerateFresh,
  onAddCustomModule,
  onRandomizeDistant,
  onUpdateDistantAssignments,
  onFillPlainHexes,
  onClearFillerHexes,
}) => {
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customCode, setCustomCode] = useState('C01');
  const [customName, setCustomName] = useState('カスタムタイル');
  const [slots, setSlots] = useState<[TriHexCellDef, TriHexCellDef, TriHexCellDef]>([
    { slotIndex: 0, terrain: 'plain', terrainCost: 0, feature: 'city', citySlots: 1, value: 0, blackBorderEdges: [] },
    { slotIndex: 1, terrain: 'plain', terrainCost: 0, feature: 'none', citySlots: 0, value: 0, blackBorderEdges: [] },
    { slotIndex: 2, terrain: 'mountain', terrainCost: 40, feature: 'none', citySlots: 0, value: 0, blackBorderEdges: [] },
  ]);

  const usedCounts: Record<string, number> = {};
  for (const p of placedModules) {
    usedCounts[p.moduleId] = (usedCounts[p.moduleId] ?? 0) + 1;
  }

  const totalPhysical = getTotalPhysicalTarget(moduleCatalog, 'long');
  const shortTotalPhysical = getTotalPhysicalTarget(moduleCatalog, 'short');

  const capitalCount = Object.values(hexOverrides).filter((o) => o.isCapital).length;
  const capitalExhausted = capitalCount >= 3;

  const pendingModule = draftPlacement
    ? moduleCatalog.find((m) => m.id === draftPlacement.moduleId) ?? null
    : null;

  const updateSlot = (idx: 0 | 1 | 2, patch: Partial<TriHexCellDef>) => {
    setSlots((prev) => {
      const next = [...prev] as [TriHexCellDef, TriHexCellDef, TriHexCellDef];
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  };

  const handleSaveCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const id = `CUST-${Date.now().toString(36)}`;
    onAddCustomModule({
      id,
      code: customCode.trim() || 'CUST',
      name: customName.trim() || 'Custom Module',
      nameJa: customName.trim() || 'カスタムモジュール',
      quantity: 1,
      category: 'custom',
      cells: slots,
      isCustom: true,
    });
    onStartDraftModule(id);
    setShowCustomForm(false);
  };

  const renderModuleGrid = (list: readonly TriHexModuleDef[]) => (
    <div className="module-grid">
      {list.map((mod) => {
        const used = usedCounts[mod.id] ?? 0;
        const exhausted = used >= mod.quantity;
        const isSelected = draftPlacement?.moduleId === mod.id;
        return (
          <button
            key={mod.id}
            type="button"
            disabled={exhausted && !isSelected}
            title={mod.nameJa}
            className={`module-card ${isSelected ? 'module-card-active' : ''} ${
              exhausted ? 'module-card-placed' : ''
            }`}
            onClick={() => (isSelected ? onCancelDraft() : onStartDraftModule(mod.id))}
          >
            <TriHexPreview
              moduleDef={mod}
              rotation={isSelected && draftPlacement ? draftPlacement.rotation : 0}
              size={56}
            />
            <div className="module-card-info">
              <span className="module-code">
                {mod.code} ({used}/{mod.quantity})
              </span>
              {exhausted && <span className="placed-tag">配置済</span>}
            </div>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="panel-stack">
      {/* Quick Actions & Presets */}
      <div className="card">
        <div className="card-title-row">
          <h3 className="card-title">マップ構築（全{totalPhysical}枚）</h3>
          <span className="pill">{placedModules.length} / {totalPhysical} 配置</span>
        </div>

        <div className="btn-grid-2">
          {SAMPLE_PRESET_MAPS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="btn btn-secondary"
              onClick={() => onLoadPreset([...preset.modules])}
            >
              {preset.nameJa}
            </button>
          ))}
          <button type="button" className="btn btn-secondary" onClick={onAutoFillRemaining}>
            残りを自動配置 (Beta)
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => onAutoGenerateFresh('long', 16)}>
            ランダム生成 (16枚)
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onAutoGenerateFresh('long')}
          >
            ロング生成 (12社/{totalPhysical}〜枚)
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onAutoGenerateFresh('short')}
          >
            ショート生成 (8社/{shortTotalPhysical}〜枚)
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onFillPlainHexes}
            disabled={placedModules.length === 0}
          >
            空きヘクスを平地補充 {fillerCount > 0 ? `(${fillerCount})` : ''}
          </button>
          {fillerCount > 0 && (
            <button type="button" className="btn btn-ghost" onClick={onClearFillerHexes}>
              平地補充クリア
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onUndoLastModule}
            disabled={placedModules.length === 0}
          >
            1つ戻す
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={onClearMap}
            disabled={placedModules.length === 0}
          >
            盤面クリア
          </button>
        </div>
      </div>

      {/* Draft Capital Placement Status */}
      {capitalModeActive && (
        <div className="card card-accent">
          <div className="card-title-row">
            <h4 className="card-title">★ キャピタル配置中 ({capitalCount}/3)</h4>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onCancelCapital}>
              キャンセル
            </button>
          </div>
          <p className="muted-text">
            {draftCapitalHexKey
              ? '選択中の基本都市に仮配置しました。マップ上の「決定 ✓」ボタンで確定します。'
              : 'マップ上の黄色くハイライトされた基本都市（○）をタップしてキャピタルタイルを配置してください。'}
          </p>
          {draftCapitalHexKey && (
            <div className="btn-row" style={{ marginTop: 8 }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={onCommitCapital}>
                決定 ✓
              </button>
            </div>
          )}
        </div>
      )}

      {/* Draft Module Placement Status & Controls */}
      {pendingModule && draftPlacement && (
        <div className="card card-accent">
          <div className="card-title-row">
            <h4 className="card-title">配置中: {pendingModule.code}</h4>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onCancelDraft}>
              キャンセル
            </button>
          </div>

          <div className="rotation-row">
            <TriHexPreview moduleDef={pendingModule} rotation={draftPlacement.rotation} size={76} />
            <div className="rotation-controls">
              <div className="btn-row">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    onUpdateDraft({
                      ...draftPlacement,
                      rotation: (draftPlacement.rotation + 5) % 6,
                    })
                  }
                >
                  ⟲ −60°
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    onUpdateDraft({
                      ...draftPlacement,
                      rotation: (draftPlacement.rotation + 1) % 6,
                    })
                  }
                >
                  ⟳ +60°
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!draftValidation?.valid}
                  onClick={onCommitDraft}
                >
                  決定 ✓
                </button>
              </div>
              {draftValidation && !draftValidation.valid ? (
                <p className="error-text">{draftValidation.reason}</p>
              ) : (
                <p className="muted-text">
                  合法な位置です（隣接 {draftValidation?.sharedEdges ?? 0} 辺）
                </p>
              )}
              <p className="hint-text">マップ上でドラッグ移動・タップで回転・そばの「決定」で確定できます。</p>
            </div>
          </div>
        </div>
      )}

      {/* Distant Destination Revenue Placement (#26, #27, #28) */}
      <div className="card">
        <div className="card-title-row">
          <h4 className="card-title">
            遠方目的地の収益配置 (26 / 27 / 28)
          </h4>
        </div>
        <p className="muted-text">
          マップ配置後、3種類の遠方目的地収益タイルを #26・#27・#28 へランダムに割り当てます。
        </p>
        <div className="btn-row" style={{ marginTop: 8 }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={onRandomizeDistant}>
            ランダム配置
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => onUpdateDistantAssignments({})}
          >
            クリア
          </button>
        </div>
        <div className="panel-stack" style={{ gap: 6, marginTop: 8 }}>
          {(['M26', 'M27', 'M28'] as const).map((mKey) => (
            <div key={mKey} className="slot-editor">
              <span className="slot-badge">#{mKey.slice(1)}</span>
              <select
                style={{ flex: 1 }}
                value={distantAssignments[mKey] ?? ''}
                onChange={(e) => {
                  const val = e.target.value as DistantTileId | '';
                  const next = { ...distantAssignments };
                  if (!val) {
                    delete next[mKey];
                  } else {
                    next[mKey] = val;
                  }
                  onUpdateDistantAssignments(next);
                }}
              >
                <option value="">未配置</option>
                {DISTANT_REVENUE_TILES.map((dt) => (
                  <option key={dt.id} value={dt.id}>
                    {dt.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </div>

      {/* Capital Catalog Card + Minor Company Modules */}
      <div className="card">
        <div className="card-title-row">
          <h4 className="card-title">キャピタル &amp; マイナー会社モジュール</h4>
          {capitalCount > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClearCapitals}>
              ★リセット
            </button>
          )}
        </div>

        <div className="module-grid" style={{ marginBottom: 8 }}>
          <button
            type="button"
            disabled={capitalExhausted && !capitalModeActive}
            className={`module-card ${capitalModeActive ? 'module-card-active' : ''} ${
              capitalExhausted ? 'module-card-placed' : ''
            }`}
            onClick={onToggleCapitalMode}
          >
            <CapitalTilePreview size={56} />
            <div className="module-card-info">
              <span className="module-code">★ ({capitalCount}/3)</span>
              {capitalExhausted && <span className="placed-tag">配置済</span>}
            </div>
          </button>
        </div>

        {renderModuleGrid(moduleCatalog.filter((m) => m.category === 'minor'))}
      </div>

      {/* Terrain Modules (#12-#28) */}
      <div className="card">
        <div className="card-title-row">
          <h4 className="card-title">地形・遠隔地モジュール (#12–#28)</h4>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowCustomForm((v) => !v)}
          >
            {showCustomForm ? '閉じる' : '+ カスタム'}
          </button>
        </div>

        {showCustomForm && (
          <form className="custom-form" onSubmit={handleSaveCustom}>
            <div className="form-row">
              <label className="field">
                <span>コード</span>
                <input value={customCode} onChange={(e) => setCustomCode(e.target.value)} maxLength={8} />
              </label>
              <label className="field">
                <span>名前</span>
                <input value={customName} onChange={(e) => setCustomName(e.target.value)} />
              </label>
            </div>
            {([0, 1, 2] as const).map((idx) => (
              <div key={idx} className="slot-editor">
                <span className="slot-badge">ヘクス {idx + 1}</span>
                <select
                  value={slots[idx].terrain}
                  onChange={(e) => {
                    const t = e.target.value as TerrainType;
                    updateSlot(idx, {
                      terrain: t,
                      terrainCost: t === 'mountain' ? 40 : t === 'hill' ? 20 : 0,
                    });
                  }}
                >
                  <option value="plain">平地</option>
                  <option value="mountain">山岳(40)</option>
                  <option value="water">水域</option>
                  <option value="blackBorder">黒枠ヘクス</option>
                  <option value="offboard">盤外</option>
                </select>
                <select
                  value={slots[idx].feature}
                  onChange={(e) => {
                    const f = e.target.value as HexFeature;
                    updateSlot(idx, {
                      feature: f,
                      citySlots: f === 'city' || f === 'capital' ? 1 : 0,
                      value: f === 'town' ? 10 : f === 'offboard' ? 40 : 0,
                    });
                  }}
                >
                  <option value="none">なし</option>
                  <option value="town">町(10)</option>
                  <option value="city">都市</option>
                  <option value="offboard">盤外終点</option>
                </select>
                {(slots[idx].feature === 'city' || slots[idx].feature === 'offboard') && (
                  <input
                    type="number"
                    step={10}
                    min={10}
                    max={100}
                    value={typeof slots[idx].value === 'number' ? slots[idx].value : 30}
                    onChange={(e) => updateSlot(idx, { value: Number(e.target.value) })}
                    aria-label="収益値"
                  />
                )}
              </div>
            ))}
            <button type="submit" className="btn btn-primary">
              カスタムモジュールを追加
            </button>
          </form>
        )}

        {renderModuleGrid(moduleCatalog.filter((m) => m.category === 'terrain' || m.isCustom))}
      </div>
    </div>
  );
};
