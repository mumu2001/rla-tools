import React from 'react';
import { COMPANY_MAP, companyHasPower, getTrainLabel, MAJOR_COMPANIES, MINOR_COMPANIES, PERMANENT_TWO_TRAIN, TRAIN_TYPES } from '../data/companies';
import { DISTANT_REVENUE_TILES, DISTANT_REVENUE_TILE_MAP } from '../data/mapModules';
import { ROUTE_COLORS } from '../data/routeColors';
import { getMergedMinorIds, isMajorCompanyEstablished } from '../engine/board';
import type { RevenueSolution } from '../engine/routeSolver';
import type {
  CompanyId,
  CompanyState,
  DistantAssignments,
  GamePhase,
  MajorId,
  MinorId,
  SolverOptions,
  TrainType,
} from '../types/game';

interface RevenuePanelProps {
  presentMinorIds: ReadonlySet<MinorId>;
  tokensMap: Record<string, CompanyId[]>;
  companies: Record<CompanyId, CompanyState>;
  selectedCompanyId: CompanyId;
  solverOptions: SolverOptions;
  distantAssignments: DistantAssignments;
  solutions: RevenueSolution[];
  selectedSolutionIdx: number;
  focusedTrainIndex: number | null;
  onSelectCompany: (id: CompanyId) => void;
  onUpdateOptions: (patch: Partial<SolverOptions>) => void;
  onRandomizeDistant: () => void;
  onSelectSolutionIdx: (idx: number) => void;
  onFocusTrain: (idx: number | null) => void;
  onUpdateCompany: (id: CompanyId, patch: Partial<CompanyState>) => void;
}

const PHASE_LABELS: { id: GamePhase; label: string }[] = [
  { id: 'yellow', label: '黄フェイズ' },
  { id: 'green', label: '緑フェイズ' },
  { id: 'purple', label: '紫フェイズ' },
  { id: 'gray', label: '灰フェイズ' },
];

export const RevenuePanel: React.FC<RevenuePanelProps> = ({
  presentMinorIds,
  tokensMap,
  companies,
  selectedCompanyId,
  solverOptions,
  distantAssignments,
  solutions,
  selectedSolutionIdx,
  focusedTrainIndex,
  onSelectCompany,
  onUpdateOptions,
  onRandomizeDistant,
  onSelectSolutionIdx,
  onFocusTrain,
  onUpdateCompany,
}) => {
  const company = companies[selectedCompanyId];
  const def = COMPANY_MAP[selectedCompanyId];
  const activeSol = solutions[selectedSolutionIdx] ?? null;
  const mergedMinorIds = getMergedMinorIds(companies);
  const visibleMinors = MINOR_COMPANIES.filter(
    (c) => presentMinorIds.has(c.id as MinorId) && !mergedMinorIds.has(c.id as MinorId)
  );
  const establishedMajors = MAJOR_COMPANIES.filter((c) =>
    isMajorCompanyEstablished(c.id as MajorId, companies, tokensMap)
  );

  const nativeOrMergedON =
    company.id === 'ON' || (company.kind === 'major' && company.inheritedMinors.includes('ON'));
  const nativeOrMergedXR =
    company.id === 'XR' || (company.kind === 'major' && company.inheritedMinors.includes('XR'));
  const hasOvernight = companyHasPower(company, 'ON');
  const hasExpress = companyHasPower(company, 'XR');
  const hasCircus = companyHasPower(company, 'CI');
  const hasManufacturing = companyHasPower(company, 'MA');
  const hasCoupling = companyHasPower(company, 'CO');
  const hasSuburb = companyHasPower(company, 'SU');

  const shareDivisor = company.kind === 'minor' ? 5 : 10;

  return (
    <div className="panel-stack">
      {/* Company & Solver Settings */}
      <div className="card">
        <div className="card-title-row">
          <h3 className="card-title">収益計算（最適ルート検索）</h3>
          <span
            className="company-badge"
            style={{ backgroundColor: def.color, color: def.textColor }}
          >
            {def.id}
          </span>
        </div>

        <select
          className="select-full"
          value={selectedCompanyId}
          onChange={(e) => {
            onSelectCompany(e.target.value as CompanyId);
            onFocusTrain(null);
          }}
        >
          {visibleMinors.length > 0 && (
            <optgroup label="小会社 (Minor)">
              {visibleMinors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameJa} ({companies[c.id].trains.length > 0 ? companies[c.id].trains.join(',') : '列車なし'})
                </option>
              ))}
            </optgroup>
          )}
          {establishedMajors.length > 0 && (
            <optgroup label="大会社 (Major)">
              {establishedMajors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameJa} ({companies[c.id].trains.length > 0 ? companies[c.id].trains.join(',') : '列車なし'})
                </option>
              ))}
            </optgroup>
          )}
          {visibleMinors.length === 0 && establishedMajors.length === 0 && (
            <option value={selectedCompanyId}>設立済み・未合併の会社がありません</option>
          )}
        </select>

        {/* Trains Owned */}
        <div className="sub-section">
          <div className="sub-label">所有列車（タップで削除）</div>
          <div className="chip-row">
            {company.trains.length === 0 && (
              <span className="muted-text">列車なし（下から追加）</span>
            )}
            {company.trains.map((t, idx) => (
              <button
                key={`${t}-${idx}`}
                type="button"
                className="train-chip"
                onClick={() => {
                  const next = [...company.trains];
                  next.splice(idx, 1);
                  onUpdateCompany(selectedCompanyId, { trains: next, active: true });
                  onFocusTrain(null);
                }}
              >
                {getTrainLabel(t)} ×
              </button>
            ))}
          </div>
          <div className="chip-row" style={{ marginTop: 6 }}>
            {TRAIN_TYPES.map((tt) => (
              <button
                key={tt.id}
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  onUpdateCompany(selectedCompanyId, {
                    trains: [...company.trains, tt.id as TrainType],
                    active: true,
                  });
                  onFocusTrain(null);
                }}
              >
                +{tt.id}
              </button>
            ))}
            {hasManufacturing && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                title="MA能力: 設立時50で受領・フェイズ破棄なしの永続2列車を追加（OR中任意破棄可）"
                onClick={() => {
                  onUpdateCompany(selectedCompanyId, {
                    trains: [...company.trains, PERMANENT_TWO_TRAIN.id],
                    active: true,
                  });
                  onFocusTrain(null);
                }}
              >
                +永続2
              </button>
            )}
          </div>
        </div>

        {/* Phase & Rules */}
        <div className="chip-row" style={{ marginTop: 10 }}>
          {PHASE_LABELS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`toggle-chip ${solverOptions.phase === p.id ? 'toggle-chip-on' : ''}`}
              onClick={() => onUpdateOptions({ phase: p.id })}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="sub-section">
          <div className="card-title-row">
            <span className="sub-label" style={{ marginBottom: 0 }}>
              遠方目的地（26 / 27 / 28）収益割り当て
            </span>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRandomizeDistant}>
              ランダム配置
            </button>
          </div>
          <div className="chip-row" style={{ marginTop: 6 }}>
            {(['M26', 'M27', 'M28'] as const).map((mKey) => {
              const id = distantAssignments[mKey];
              const tile = id ? DISTANT_REVENUE_TILE_MAP[id] : undefined;
              return (
                <span key={mKey} className="pill">
                  #{mKey.slice(1)}: {tile ? `${tile.values[solverOptions.phase]} (${tile.label})` : '未配置'}
                </span>
              );
            })}
          </div>
          {DISTANT_REVENUE_TILES.length === 0 && <span />}
        </div>

        <div className="chip-row" style={{ marginTop: 8 }}>
          <button
            type="button"
            className={`toggle-chip ${solverOptions.allowLocalLines ? 'toggle-chip-on' : ''}`}
            onClick={() => onUpdateOptions({ allowLocalLines: !solverOptions.allowLocalLines })}
          >
            ローカル線許可
          </button>
          <button
            type="button"
            className={`toggle-chip ${hasOvernight ? 'toggle-chip-on' : ''}`}
            disabled={nativeOrMergedON}
            title={nativeOrMergedON ? 'ONの固有/合併能力により有効' : '満員都市の通過(ON)を仮定して計算'}
            onClick={() =>
              onUpdateCompany(selectedCompanyId, {
                hasOvernightOverride: !company.hasOvernightOverride,
              })
            }
          >
            ON満員通過{nativeOrMergedON ? ' (有効)' : ''}
          </button>
          <button
            type="button"
            className={`toggle-chip ${hasExpress ? 'toggle-chip-on' : ''}`}
            disabled={nativeOrMergedXR}
            title={nativeOrMergedXR ? 'XRの固有/合併能力により有効' : '単独列車+1停車(XR)を仮定して計算'}
            onClick={() =>
              onUpdateCompany(selectedCompanyId, {
                hasExpressOverride: !company.hasExpressOverride,
              })
            }
          >
            XR+1停車{nativeOrMergedXR ? ' (有効)' : ''}
          </button>
          {hasCircus && (
            <span className="pill" title="OR中に1回、停車枠2消費で1都市または遠方目的地を2倍計上">
              CI: 1回2倍停車
            </span>
          )}
          {hasCoupling && (
            <span className="pill" title="1両時は2両以上へ分割 / 2両以上時は任意列車を連結して運行可">
              CO: 分割/連結
            </span>
          )}
          {hasSuburb && (
            <span className="pill" title="郊外トークン (+10) が置かれた基本都市タイルの収益を+10します">
              SU: +10郊外
            </span>
          )}
        </div>
      </div>

      {/* Results */}
      {company.trains.length === 0 ? (
        <div className="card">
          <p className="muted-text">
            {def.nameJa} に列車が割り当てられていません。上の「所有列車」から列車を追加してください（駅トークンは「2. 盤面・トークン」タブで設定）。
          </p>
        </div>
      ) : !activeSol ? (
        <div className="card">
          <p className="error-text">
            有効な収益ルートが見つかりませんでした。駅トークンが盤面の都市に配置されているか、線路が繋がっているか確認してください。
          </p>
        </div>
      ) : (
        <>
          <div className="card card-accent">
            <div className="revenue-hero">
              <div>
                <div className="muted-text">最大合計収益</div>
                <div className="revenue-total">{activeSol.totalRevenue}</div>
              </div>
              <div className="revenue-dividend">
                <div>1株配当 ({company.kind === 'minor' ? '20%' : '10%'})</div>
                <strong>{Math.floor(activeSol.totalRevenue / shareDivisor)} / 株</strong>
                {!activeSol.exact && (
                  <span className="warn-badge">探索上限到達（近似最良）</span>
                )}
              </div>
            </div>

            <div className="sub-section">
              <div className="card-title-row">
                <span className="sub-label">列車別ルート内訳（タップで個別表示）</span>
                {focusedTrainIndex !== null && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => onFocusTrain(null)}
                  >
                    全列車表示
                  </button>
                )}
              </div>
              <div className="panel-stack" style={{ gap: 8 }}>
                {activeSol.trainRoutes.map((tr, idx) => {
                  const color = ROUTE_COLORS[idx % ROUTE_COLORS.length];
                  const isFocused = focusedTrainIndex === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={`route-card ${isFocused ? 'route-card-focused' : ''}`}
                      style={{ borderLeftColor: color }}
                      onClick={() => onFocusTrain(isFocused ? null : idx)}
                    >
                      <div className="card-title-row">
                        <span className="route-train-title" style={{ color }}>
                          {tr.displayLabel ?? getTrainLabel(tr.trainType)}{' '}
                          {tr.isLocalLine ? '(ローカル線)' : ''}
                        </span>
                        <strong className="route-rev">{tr.revenue}</strong>
                      </div>
                      <div className="route-stops-line">
                        {tr.stops.map((st, sIdx) => (
                          <React.Fragment key={`${st.hexKey}-${sIdx}`}>
                            {sIdx > 0 && <span className="route-arrow">→</span>}
                            <span className={`stop-pill ${st.skipped ? 'stop-pill-skip' : ''}`}>
                              {st.label}(
                              {st.skipped
                                ? '通過'
                                : st.doubled
                                  ? `${st.revenue}・2倍`
                                  : st.revenue}
                              )
                            </span>
                          </React.Fragment>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Alternative Solutions */}
          {solutions.length > 1 && (
            <div className="card">
              <h4 className="card-title">上位候補ルート</h4>
              <div className="panel-stack" style={{ gap: 6, marginTop: 8 }}>
                {solutions.map((sol, sIdx) => (
                  <button
                    key={sIdx}
                    type="button"
                    className={`alt-sol-btn ${sIdx === selectedSolutionIdx ? 'alt-sol-btn-active' : ''}`}
                    onClick={() => {
                      onSelectSolutionIdx(sIdx);
                      onFocusTrain(null);
                    }}
                  >
                    <span>
                      #{sIdx + 1}: {sol.trainRoutes.map((r) => `${r.displayLabel ?? getTrainLabel(r.trainType)}(${r.revenue})`).join(' + ')}
                    </span>
                    <strong>{sol.totalRevenue}</strong>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
