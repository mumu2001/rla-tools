import React, { useMemo, useState } from 'react';
import { COMPANY_MAP, MAJOR_COMPANIES, MINOR_COMPANIES } from '../data/companies';
import { TILE_COLOR_META, TRACK_TILE_MAP, TRACK_TILES } from '../data/trackTiles';
import {
  canPlaceSuburbToken,
  canToggleCompanyToken,
  checkTilePlacement,
  countCompanyTokens,
  countSuburbTokens,
  findConnectedMergeMinors,
  getMergedMinorIds,
  getSuburbTokenOwnerId,
  getUnmergedMinorsOnHex,
  isMajorCompanyEstablished,
  MAX_SUBURB_TOKENS,
  type ResolvedHex,
} from '../engine/board';
import type { WorldHexBase } from '../engine/mapBuilder';
import type {
  CompanyId,
  CompanyState,
  HexOverride,
  LaidTile,
  MajorId,
  MergePartnerId,
  MergerRecord,
  MinorId,
  TileColor,
} from '../types/game';
import type { DraftTilePlacement } from './HexBoard';
import { TrackTilePreview } from './MiniHexPreview';

interface BoardStatePanelProps {
  worldMap: Map<string, WorldHexBase>;
  resolvedHexes: Map<string, ResolvedHex>;
  presentMinorIds: ReadonlySet<MinorId>;
  selectedHex: ResolvedHex | null;
  laidTiles: Record<string, LaidTile>;
  hexOverrides: Record<string, HexOverride>;
  tokensMap: Record<string, CompanyId[]>;
  companies: Record<CompanyId, CompanyState>;
  mergerHistory: readonly MergerRecord[];
  enforceRules: boolean;
  draftTile: DraftTilePlacement | null;
  draftTileValidation: { valid: boolean; reason?: string } | null;
  onToggleEnforceRules: () => void;
  onStartDraftTile: (hexKey: string, tileId: string) => void;
  onRotateDraftTile: () => void;
  onCommitDraftTile: () => void;
  onCancelDraftTile: () => void;
  onRemoveTile: (hexKey: string) => void;
  onToggleToken: (hexKey: string, nodeId: string, companyId: CompanyId) => void;
  onUpdateHexOverride: (hexKey: string, override: HexOverride) => void;
  onMergeCompanies: (initiatorId: MinorId, partnerId: MergePartnerId, majorId: MajorId) => void;
  onUndoMerger: (majorId: MajorId) => void;
}

export const BoardStatePanel: React.FC<BoardStatePanelProps> = ({
  worldMap,
  resolvedHexes,
  presentMinorIds,
  selectedHex,
  laidTiles,
  hexOverrides,
  tokensMap,
  companies,
  mergerHistory,
  enforceRules,
  draftTile,
  draftTileValidation,
  onToggleEnforceRules,
  onStartDraftTile,
  onRotateDraftTile,
  onCommitDraftTile,
  onCancelDraftTile,
  onRemoveTile,
  onToggleToken,
  onUpdateHexOverride,
  onMergeCompanies,
  onUndoMerger,
}) => {
  const [colorFilter, setColorFilter] = useState<'all' | TileColor>('all');
  const [mergerTarget, setMergerTarget] = useState<{ hexKey: string; minorId: MinorId } | null>(null);
  const [selectedMergeMajorId, setSelectedMergeMajorId] = useState<MajorId | ''>('');
  const [selectedMergePartnerId, setSelectedMergePartnerId] = useState<MergePartnerId | ''>('');

  const mergedMinorIds = useMemo(() => getMergedMinorIds(companies), [companies]);

  const unmergedVisibleMinors = useMemo(
    () =>
      MINOR_COMPANIES.filter(
        (c) => presentMinorIds.has(c.id as MinorId) && !mergedMinorIds.has(c.id as MinorId)
      ),
    [presentMinorIds, mergedMinorIds]
  );

  const establishedMajors = useMemo(
    () =>
      MAJOR_COMPANIES.filter((m) =>
        isMajorCompanyEstablished(m.id as MajorId, companies, tokensMap)
      ),
    [companies, tokensMap]
  );

  const tokenEditableCompanies = useMemo(() => {
    const editableMinors = unmergedVisibleMinors.filter((m) => m.id === 'AD' || m.id === 'XS');
    return [...editableMinors, ...establishedMajors];
  }, [unmergedVisibleMinors, establishedMajors]);

  const suburbOwnerId = useMemo(
    () => getSuburbTokenOwnerId(presentMinorIds, companies),
    [presentMinorIds, companies]
  );

  // Count how many copies of each tile are currently laid
  const usedTileCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const laid of Object.values(laidTiles)) {
      counts[laid.tileId] = (counts[laid.tileId] ?? 0) + 1;
    }
    return counts;
  }, [laidTiles]);

  const selectedIsCapital = Boolean(
    selectedHex?.override?.isCapital || selectedHex?.base.feature === 'capital'
  );

  const filteredTiles = useMemo(() => {
    return TRACK_TILES.filter((t) => {
      if (colorFilter !== 'all' && t.color !== colorFilter) return false;
      if (enforceRules && selectedHex) {
        return [0, 1, 2, 3, 4, 5].some(
          (rot) =>
            checkTilePlacement(
              selectedHex.base,
              t,
              rot,
              selectedHex.laidTile,
              true,
              worldMap,
              selectedIsCapital
            ).valid
        );
      }
      return true;
    });
  }, [colorFilter, enforceRules, selectedHex, worldMap, selectedIsCapital]);

  const activeDraftTile =
    selectedHex && draftTile?.hexKey === selectedHex.base.key ? draftTile : null;
  const activeDraftTileDef = activeDraftTile ? TRACK_TILE_MAP[activeDraftTile.tileId] : undefined;

  const unmergedMinorsOnSelectedHex = useMemo(
    () =>
      selectedHex
        ? getUnmergedMinorsOnHex(selectedHex.base.key, selectedHex.nodes, tokensMap, companies)
        : [],
    [selectedHex, tokensMap, companies]
  );

  const activeMergeMinorId = useMemo(
    () =>
      selectedHex &&
      mergerTarget &&
      mergerTarget.hexKey === selectedHex.base.key &&
      unmergedMinorsOnSelectedHex.includes(mergerTarget.minorId)
        ? mergerTarget.minorId
        : null,
    [selectedHex, mergerTarget, unmergedMinorsOnSelectedHex]
  );

  const availableMajorsForMerger = useMemo(
    () =>
      MAJOR_COMPANIES.filter(
        (m) => !isMajorCompanyEstablished(m.id as MajorId, companies, tokensMap)
      ),
    [companies, tokensMap]
  );

  const connectedPartnerMinors = useMemo(
    () =>
      activeMergeMinorId
        ? findConnectedMergeMinors(activeMergeMinorId, resolvedHexes, tokensMap)
        : [],
    [activeMergeMinorId, resolvedHexes, tokensMap]
  );

  const effectiveMergeMajorId: MajorId | '' =
    selectedMergeMajorId && availableMajorsForMerger.some((m) => m.id === selectedMergeMajorId)
      ? selectedMergeMajorId
      : (availableMajorsForMerger[0]?.id as MajorId | undefined) ?? '';

  const effectiveMergePartnerId: MergePartnerId =
    selectedMergePartnerId === 'INDEPENDENT' ||
    (selectedMergePartnerId && connectedPartnerMinors.includes(selectedMergePartnerId))
      ? selectedMergePartnerId
      : connectedPartnerMinors[0] ?? 'INDEPENDENT';

  return (
    <div className="panel-stack">
      {/* Company Information Card */}
      <div className="card">
        <div className="card-title-row">
          <h3 className="card-title">会社情報</h3>
          <span className="pill">
            未合併 {unmergedVisibleMinors.length} / 設立済 {establishedMajors.length}
          </span>
        </div>

        <div className="sub-section" style={{ marginTop: 0, paddingTop: 0, borderTop: 'none' }}>
          <div className="sub-label">マイナー会社</div>
          {unmergedVisibleMinors.length === 0 ? (
            <p className="muted-text">マイナー会社はありません。</p>
          ) : (
            <div className="chip-row">
              {unmergedVisibleMinors.map((m) => (
                <span key={m.id} className="company-info-pill">
                  <span
                    className="company-badge"
                    style={{
                      backgroundColor: m.color,
                      color: m.textColor,
                      padding: '1px 7px',
                      fontSize: 11,
                      cursor: 'default',
                    }}
                  >
                    {m.id}
                  </span>
                  <span>{m.name}</span>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="sub-section">
          <div className="sub-label">メジャー会社</div>
          {establishedMajors.length === 0 ? (
            <p className="muted-text">メジャー会社はありません。</p>
          ) : (
            <div className="company-info-list">
              {establishedMajors.map((m) => {
                const compState = companies[m.id];
                const tokenLimit = compState?.tokenLimit ?? m.maxTokens;
                const placedCount = countCompanyTokens(tokensMap, m.id);
                const predecessors = compState?.inheritedMinors ?? [];
                const canUndo = mergerHistory.some((r) => r.majorId === m.id);
                return (
                  <div key={m.id} className="company-info-row">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                      <span
                        className="company-badge"
                        style={{
                          backgroundColor: m.color,
                          color: m.textColor,
                          padding: '2px 8px',
                          fontSize: 11,
                          cursor: 'default',
                        }}
                      >
                        {m.id}
                      </span>
                      <span style={{ fontSize: 12, fontWeight: 700 }}>{m.nameJa}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      {predecessors.length > 0 && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          {predecessors.map((pId) => {
                            const pDef = COMPANY_MAP[pId];
                            return (
                              <span
                                key={pId}
                                className="company-badge"
                                style={{
                                  backgroundColor: pDef.color,
                                  color: pDef.textColor,
                                  padding: '1px 6px',
                                  fontSize: 10.5,
                                  cursor: 'default',
                                }}
                              >
                                {pId}
                              </span>
                            );
                          })}
                        </span>
                      )}
                      <span className="muted-text" style={{ fontSize: 11 }}>
                        駅 {placedCount}/{tokenLimit}
                        {suburbOwnerId === m.id
                          ? ` / +10 ${countSuburbTokens(hexOverrides)}/${MAX_SUBURB_TOKENS}`
                          : ''}
                      </span>
                      {canUndo && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '2px 8px', fontSize: 11 }}
                          onClick={() => onUndoMerger(m.id as MajorId)}
                          title="このメジャー会社の合併を取り消して元のマイナー会社へ戻します"
                        >
                          合併取消
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Selected Hex Inspector */}
      {!selectedHex ? (
        <div className="card">
          <p className="muted-text">
            右（または上）の盤面からヘクスをタップすると、線路タイルの敷設・トークン配置を行えます。
          </p>
        </div>
      ) : (
        <>
          {/* City Tokens & Overrides */}
          <div className="card card-highlight">
            <div className="card-title-row">
              <h4 className="card-title">
                ヘクス ({selectedHex.base.q}, {selectedHex.base.r})
                {selectedHex.base.label ? ` — ${selectedHex.base.label}` : ''}
              </h4>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {unmergedMinorsOnSelectedHex.map((minorId) => {
                  const isOpenForMinor = activeMergeMinorId === minorId;
                  return (
                    <button
                      key={`merge-${minorId}`}
                      type="button"
                      className={`btn btn-sm ${isOpenForMinor ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => {
                        if (isOpenForMinor) {
                          setMergerTarget(null);
                        } else {
                          setMergerTarget({ hexKey: selectedHex.base.key, minorId });
                          setSelectedMergeMajorId('');
                          setSelectedMergePartnerId('');
                        }
                      }}
                    >
                      合併 ({minorId})
                    </button>
                  );
                })}
                {selectedHex.laidTile && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => onRemoveTile(selectedHex.base.key)}
                  >
                    タイル撤去
                  </button>
                )}
              </div>
            </div>

            {activeMergeMinorId && (
              <div className="sub-section" style={{ background: 'rgba(15, 23, 42, 0.45)', padding: 10, borderRadius: 10, border: '1px solid var(--border)', marginBottom: 8 }}>
                <div className="card-title-row" style={{ marginBottom: 6 }}>
                  <strong style={{ fontSize: 13 }}>
                    合併設立（起点: {COMPANY_MAP[activeMergeMinorId].nameJa}）
                  </strong>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                    <span className="sub-label" style={{ marginBottom: 0 }}>設立するメジャー会社</span>
                    <select
                      className="select-full"
                      value={effectiveMergeMajorId}
                      onChange={(e) => setSelectedMergeMajorId(e.target.value as MajorId)}
                      disabled={availableMajorsForMerger.length === 0}
                    >
                      {availableMajorsForMerger.length === 0 ? (
                        <option value="">設立可能なメジャー会社がありません</option>
                      ) : (
                        availableMajorsForMerger.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.nameJa}
                          </option>
                        ))
                      )}
                    </select>
                  </label>

                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                    <span className="sub-label" style={{ marginBottom: 0 }}>
                      合併相手（接続中のマイナー会社 / INDEPENDENT）
                    </span>
                    <select
                      className="select-full"
                      value={effectiveMergePartnerId}
                      onChange={(e) => setSelectedMergePartnerId(e.target.value as MergePartnerId)}
                    >
                      {connectedPartnerMinors.map((mid) => {
                        const def = COMPANY_MAP[mid];
                        const tr = companies[mid].trains;
                        return (
                          <option key={mid} value={mid}>
                            {def.nameJa} {tr.length > 0 ? `[列車: ${tr.join(',')}]` : ''}
                          </option>
                        );
                      })}
                      <option value="INDEPENDENT">
                        INDEPENDENT（1社単独でメジャー設立）
                      </option>
                    </select>
                  </label>

                  <p className="hint-text" style={{ marginTop: 0 }}>
                    {effectiveMergePartnerId === 'INDEPENDENT'
                      ? '選択したマイナー1社のトークンを新会社のトークンに置換して直接アップグレードします（追加トークン2個を付与し、列車を引き継ぎます）。'
                      : '両社のトークンを新会社のトークンに置換します（同一都市に2個ある場合は一方をフリートークン化）。新会社に追加トークン2個を付与し、両社の列車を統合します。'}
                  </p>

                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!effectiveMergeMajorId}
                      onClick={() => {
                        if (!effectiveMergeMajorId) return;
                        onMergeCompanies(
                          activeMergeMinorId,
                          effectiveMergePartnerId,
                          effectiveMergeMajorId
                        );
                        setMergerTarget(null);
                      }}
                    >
                      合併を実行
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setMergerTarget(null)}
                    >
                      キャンセル
                    </button>
                  </div>
                </div>
              </div>
            )}

            {selectedHex.nodes
              .filter((nd) => nd.kind === 'city' || nd.kind === 'town' || nd.kind === 'offboard')
              .map((nd) => {
                const nKey = `${selectedHex.base.key}:${nd.id}`;
                const toks = tokensMap[nKey] ?? [];
                const fixedMinorTokens = toks.filter((cid) => {
                  const badgeState = canToggleCompanyToken(
                    cid,
                    selectedHex.base,
                    selectedHex.override,
                    nd.id,
                    tokensMap
                  );
                  return !badgeState.canRemove;
                });
                return (
                  <div key={nd.id} className="sub-section">
                    <div className="card-title-row" style={{ marginBottom: 6 }}>
                      <span>
                        {nd.kind === 'city'
                          ? `都市 (収益 ${nd.baseValue}${nd.suburbBonus > 0 ? ` +${nd.suburbBonus}(SU)` : ''} / 枠 ${nd.slots})`
                          : nd.kind === 'town'
                            ? `町 (収益 ${nd.baseValue})`
                            : `盤外 (収益 ${nd.baseValue})`}
                      </span>
                      {nd.kind === 'city' && fixedMinorTokens.length > 0 && (
                        <div className="chip-row">
                          {fixedMinorTokens.map((cid) => (
                            <span
                              key={cid}
                              className="company-badge"
                              style={{
                                backgroundColor: COMPANY_MAP[cid].color,
                                color: COMPANY_MAP[cid].textColor,
                                cursor: 'default',
                                padding: '2px 8px',
                                fontSize: 11,
                              }}
                              title="初期本拠地トークン（撤去不可）"
                            >
                              {cid}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {nd.kind === 'city' && (
                      <>
                        <div className="chip-row">
                          {tokenEditableCompanies.map((compDef) => {
                            const tokState = canToggleCompanyToken(
                              compDef.id,
                              selectedHex.base,
                              selectedHex.override,
                              nd.id,
                              tokensMap,
                              companies,
                              nd.slots
                            );
                            const isXsOwnHome =
                              compDef.id === 'XS' &&
                              toks.includes('XS') &&
                              selectedHex.base.minorHome === 'XS';
                            if (isXsOwnHome) return null;

                            if (tokState.canRemove) {
                              return (
                                <button
                                  key={compDef.id}
                                  type="button"
                                  className="company-badge"
                                  style={{
                                    backgroundColor: compDef.color,
                                    color: compDef.textColor,
                                    padding: '4px 10px',
                                    fontSize: 11.5,
                                  }}
                                  title={`${compDef.nameJa} の駅トークンを撤去`}
                                  onClick={() => onToggleToken(selectedHex.base.key, nd.id, compDef.id)}
                                >
                                  {compDef.id} ×
                                </button>
                              );
                            }

                            return (
                              <button
                                key={compDef.id}
                                type="button"
                                className="token-action-chip"
                                disabled={!tokState.canAdd}
                                title={tokState.reason ?? `${compDef.nameJa} の駅トークンを配置`}
                                onClick={() => onToggleToken(selectedHex.base.key, nd.id, compDef.id)}
                              >
                                <span
                                  className="token-action-dot"
                                  style={{ backgroundColor: compDef.color }}
                                />
                                +{compDef.id}
                              </button>
                            );
                          })}
                        </div>
                        {nd.slots > 0 && toks.length >= nd.slots && tokenEditableCompanies.some((c) => !toks.includes(c.id)) && (
                          <p className="hint-text" style={{ marginTop: 4 }}>
                            都市スペースに空きがありません（{toks.length}/{nd.slots}）。
                          </p>
                        )}
                      </>
                    )}
                  </div>
                );
              })}

            {/* Suburb (+10) */}
            {(() => {
              const hasSuburbToken = (selectedHex.override?.suburbTokens ?? 0) > 0;
              if (!suburbOwnerId && !hasSuburbToken) return null;
              const ownerDef = suburbOwnerId ? COMPANY_MAP[suburbOwnerId] : COMPANY_MAP.SU;
              const suburbCheck = canPlaceSuburbToken(
                selectedHex.base,
                selectedHex.laidTile,
                selectedHex.override,
                hexOverrides,
                presentMinorIds,
                companies
              );
              const usedSuburb = countSuburbTokens(hexOverrides);
              const remainingSuburb = Math.max(0, MAX_SUBURB_TOKENS - usedSuburb);
              return (
                <>
                  <div className="btn-row" style={{ marginTop: 8 }}>
                    {hasSuburbToken ? (
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() =>
                          onUpdateHexOverride(selectedHex.base.key, {
                            ...selectedHex.override,
                            suburbTokens: 0,
                          })
                        }
                      >
                        {ownerDef.id} +10 撤去 ({usedSuburb}/{MAX_SUBURB_TOKENS})
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={!suburbCheck.valid}
                        title={
                          suburbCheck.valid
                            ? `${ownerDef.nameJa} の+10トークンをこの基本都市タイルに配置`
                            : suburbCheck.reason
                        }
                        onClick={() =>
                          onUpdateHexOverride(selectedHex.base.key, {
                            ...selectedHex.override,
                            suburbTokens: 1,
                          })
                        }
                      >
                        <span
                          className="token-action-dot"
                          style={{ backgroundColor: ownerDef.color }}
                        />
                        +10 配置 ({ownerDef.id} 残{remainingSuburb})
                      </button>
                    )}
                  </div>
                  {!suburbCheck.valid && !hasSuburbToken && suburbCheck.reason && (
                    <p className="hint-text" style={{ marginTop: 6 }}>
                      {suburbCheck.reason}
                    </p>
                  )}
                </>
              );
            })()}
          </div>

          {/* Track Tile Laying & Upgrading */}
          <div className="card">
            <div className="card-title-row">
              <h4 className="card-title">線路タイル敷設 / アップグレード</h4>
              <button
                type="button"
                className={`toggle-chip ${enforceRules ? 'toggle-chip-on' : ''}`}
                onClick={onToggleEnforceRules}
              >
                {enforceRules ? 'ルール制限 ON' : '自由編集'}
              </button>
            </div>

            <div className="chip-row" style={{ marginBottom: 8 }}>
              {(['all', 'yellow', 'green', 'purple', 'gray', 'blue'] as const).map((col) => (
                <button
                  key={col}
                  type="button"
                  className={`toggle-chip ${colorFilter === col ? 'toggle-chip-on' : ''}`}
                  onClick={() => setColorFilter(col)}
                >
                  {col === 'all' ? 'すべて' : TILE_COLOR_META[col].labelJa}
                </button>
              ))}
            </div>

            {activeDraftTile && activeDraftTileDef ? (
              <div className="rotation-row" style={{ marginBottom: 10 }}>
                <TrackTilePreview
                  tile={activeDraftTileDef}
                  rotation={activeDraftTile.rotation}
                  size={74}
                />
                <div className="rotation-controls">
                  <strong>{activeDraftTileDef.name}</strong>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={onRotateDraftTile}
                    >
                      ⟳ 回転
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={draftTileValidation ? !draftTileValidation.valid : false}
                      onClick={onCommitDraftTile}
                    >
                      決定 ✓
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={onCancelDraftTile}
                    >
                      キャンセル
                    </button>
                  </div>
                  {draftTileValidation && !draftTileValidation.valid ? (
                    <p className="error-text">{draftTileValidation.reason}</p>
                  ) : (
                    <p className="hint-text">
                      盤面のタイルをクリックで回転・そばの「決定 ✓」で確定できます。
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p className="hint-text" style={{ marginBottom: 8 }}>
                カタログからタイルを選ぶと、選択ヘクスに配置されます。
              </p>
            )}

            <div className="tile-grid">
              {filteredTiles.length === 0 && (
                <p className="muted-text">このヘクスに敷設可能なタイルがありません（自由編集で全表示可）。</p>
              )}
              {filteredTiles.map((t) => {
                const used = usedTileCounts[t.id] ?? 0;
                const rem = t.quantity - used;
                const active = activeDraftTile?.tileId === t.id;
                const previewRot = active
                  ? activeDraftTile.rotation
                  : enforceRules
                    ? [0, 1, 2, 3, 4, 5].find(
                        (rot) =>
                          checkTilePlacement(
                            selectedHex.base,
                            t,
                            rot,
                            selectedHex.laidTile,
                            true,
                            worldMap,
                            selectedIsCapital
                          ).valid
                      ) ?? 0
                    : 0;
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`tile-card ${active ? 'tile-card-active' : ''}`}
                    onClick={() =>
                      active
                        ? onRotateDraftTile()
                        : onStartDraftTile(selectedHex.base.key, t.id)
                    }
                  >
                    <TrackTilePreview tile={t} rotation={previewRot} size={46} />
                    <span className="tile-id">#{t.id}</span>
                    <span className={`tile-rem ${rem <= 0 ? 'tile-rem-zero' : ''}`}>残{rem}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
