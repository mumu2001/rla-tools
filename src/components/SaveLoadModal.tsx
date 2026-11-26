import React, { useState } from 'react';
import {
  buildMapShareUrl,
  encodeMapCode,
  extractCapitalKeys,
  type SavedMapSlot,
} from '../engine/mapStorage';
import type { AppState } from '../types/game';

interface SaveLoadModalProps {
  state: AppState;
  savedSlots: SavedMapSlot[];
  onClose: () => void;
  onSaveSlot: (name: string, kind: 'map' | 'full') => void;
  onLoadSlot: (slot: SavedMapSlot, asMapOnly: boolean) => void;
  onDeleteSlot: (id: string) => void;
  onImportString: (input: string) => void;
  onResetDefault: () => void;
  onNotify: (msg: string) => void;
}

export const SaveLoadModal: React.FC<SaveLoadModalProps> = ({
  state,
  savedSlots,
  onClose,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onImportString,
  onResetDefault,
  onNotify,
}) => {
  const [saveName, setSaveName] = useState('');
  const [importText, setImportText] = useState('');

  const shareUrl = buildMapShareUrl(state);
  const compactCode = encodeMapCode(state);
  const canWebShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleSave = (kind: 'map' | 'full') => {
    const label =
      saveName.trim() ||
      `マップ ${new Date().toLocaleString('ja-JP', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })}`;
    onSaveSlot(label, kind);
    setSaveName('');
  };

  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: 'RLA Tools マップ共有',
        text: `Railways of the Lost Atlas マップ (${state.placedModules.length}モジュール)`,
        url: shareUrl,
      });
    } catch {
      // User cancelled share sheet
    }
  };

  const copyText = (text: string, msg: string) => {
    navigator.clipboard?.writeText(text);
    onNotify(msg);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="card-title-row">
          <h3 className="card-title">マップ保存 / 読込 / 共有</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            閉じる
          </button>
        </div>

        {/* 1. Browser Slot Storage (No files needed) */}
        <div className="sub-section" style={{ marginTop: 0, paddingTop: 0, borderTop: 'none' }}>
          <div className="sub-label">1. このタブレット内に保存 (localStorage)</div>
          <div className="form-row">
            <input
              className="text-input"
              placeholder="保存名（例: 4人戦バランス良）"
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
            />
          </div>
          <div className="btn-row" style={{ marginTop: 8 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => handleSave('map')}>
              マップ構成のみ保存
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleSave('full')}>
              盤面全体（線路・駅含む）保存
            </button>
          </div>

          {savedSlots.length === 0 ? (
            <p className="muted-text" style={{ marginTop: 8 }}>
              保存済みのマップはまだありません。
            </p>
          ) : (
            <div className="panel-stack" style={{ gap: 6, marginTop: 10 }}>
              {savedSlots.map((slot) => (
                <div key={slot.id} className="saved-slot-row">
                  <div className="saved-slot-info">
                    <strong>{slot.name}</strong>
                    <span className="muted-text">
                      {slot.moduleCount}モジュール・{slot.kind === 'full' ? '盤面全体' : 'マップのみ'}・
                      {new Date(slot.savedAt).toLocaleString('ja-JP', {
                        month: 'numeric',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onLoadSlot(slot, slot.kind === 'map')}
                    >
                      読込
                    </button>
                    {slot.kind === 'full' && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => onLoadSlot(slot, true)}
                      >
                        マップだけ読込
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => onDeleteSlot(slot.id)}
                    >
                      削除
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 2. URL Link & Compact Code Share (File-less cross-device sharing) */}
        <div className="sub-section">
          <div className="sub-label">
            2. URL・コードで共有（ファイル不要 / 別端末へ送る）
          </div>
          <p className="muted-text">
            現在: {state.placedModules.length}モジュール / 平地補充 {state.fillerPlainKeys.length} / ★キャピタル{' '}
            {extractCapitalKeys(state.hexOverrides).length}
          </p>
          <div className="btn-row" style={{ marginTop: 8 }}>
            {canWebShare && (
              <button type="button" className="btn btn-primary btn-sm" onClick={handleNativeShare}>
                共有シートで送る (URL)
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => copyText(shareUrl, '共有URLをコピーしました。別端末で開くとマップが復元されます。')}
            >
              共有URLをコピー
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => copyText(compactCode, '共有コード (RLA1) をコピーしました。')}
            >
              共有コードをコピー
            </button>
          </div>
        </div>

        {/* 3. Paste URL / Compact Code / JSON to Load */}
        <div className="sub-section">
          <div className="sub-label">3. 共有URL・コード・JSONを貼り付けて復元</div>
          <textarea
            className="json-box"
            placeholder="https://.../#map=RLA1:... または RLA1:... または JSON を貼り付け"
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
          />
          <div className="btn-row" style={{ marginTop: 6 }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!importText.trim()}
              onClick={() => {
                onImportString(importText);
                setImportText('');
              }}
            >
              貼り付けたデータを読み込む
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => copyText(JSON.stringify(state), '全データJSONをコピーしました。')}
            >
              全JSONコピー
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={onResetDefault}>
              初期盤面にリセット
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
