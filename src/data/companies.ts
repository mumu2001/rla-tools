import type { CompanyDef, CompanyId, CompanyState, MinorId, TrainType } from '../types/game';

export const MINOR_COMPANIES: readonly CompanyDef[] = [
  {
    id: 'AD',
    kind: 'minor',
    name: 'ADAPTIVE',
    nameJa: 'ADAPTIVE (AD)',
    color: '#9575cd',
    textColor: '#1e1b4b',
    maxTokens: 1,
    powerTitleJa: '自由な本拠地設定',
    powerDescJa: 'マップ上の任意の空き基本都市に本拠地トークンを1個だけ配置できる。',
  },
  {
    id: 'AG',
    kind: 'minor',
    name: 'AGRICULTURAL',
    nameJa: 'AGRICULTURAL (AG)',
    color: '#1b4d3e',
    textColor: '#fde68a',
    maxTokens: 1,
    powerTitleJa: '追加の黄色タイル敷設',
    powerDescJa: 'タイルのアップグレード直後に、追加で黄色タイルを1枚敷設できる。',
  },
  {
    id: 'BR',
    kind: 'minor',
    name: 'BRIDGING',
    nameJa: 'BRIDGING (BR)',
    color: '#2e8b99',
    textColor: '#ffffff',
    maxTokens: 1,
    powerTitleJa: '水域への青タイル架橋',
    powerDescJa: '通常タイルの代わりに水域ヘクスへ青色の橋梁タイルを敷設できる。',
  },
  {
    id: 'XS',
    kind: 'minor',
    name: 'EXPANSIVE',
    nameJa: 'EXPANSIVE (XS)',
    color: '#ec4899',
    textColor: '#ffffff',
    maxTokens: 2,
    powerTitleJa: '追加トークン (+1)',
    powerDescJa: '本拠地に加えて追加の駅トークンを1個持つ。',
  },
  {
    id: 'EM',
    kind: 'minor',
    name: 'MINING',
    nameJa: 'MINING (EM)',
    color: '#b45309',
    textColor: '#ffffff',
    maxTokens: 1,
    powerTitleJa: '専用鉱山アップグレード',
    powerDescJa: '専用の鉱山タイルと独自アップグレード経路を持つ。',
  },
  {
    id: 'XR',
    kind: 'minor',
    name: 'EXPRESS',
    nameJa: 'EXPRESS (XR)',
    color: '#7f1d1d',
    textColor: '#ffffff',
    maxTokens: 1,
    powerTitleJa: '単独列車 +1停車',
    powerDescJa: '所有列車が1両のみのとき、その列車の最大停車数が+1される。',
  },
  {
    id: 'NP',
    kind: 'minor',
    name: 'PORT',
    nameJa: 'PORT (NP)',
    color: '#1e3a5f',
    textColor: '#ffffff',
    maxTokens: 1,
    powerTitleJa: '専用港湾アップグレード',
    powerDescJa: '専用の港湾タイルと独自アップグレード経路を持つ。',
  },
  {
    id: 'ON',
    kind: 'minor',
    name: 'OVERNIGHT',
    nameJa: 'OVERNIGHT (ON)',
    color: '#18181b',
    textColor: '#f8fafc',
    maxTokens: 1,
    powerTitleJa: '満員都市の通過',
    powerDescJa: '他社トークンで満員の都市を、停車数・収益0として素通り（通過）できる。',
  },
  {
    id: 'RE',
    kind: 'minor',
    name: 'RESOURCEFUL',
    nameJa: 'RESOURCEFUL (RE)',
    color: '#caa07a',
    textColor: '#291710',
    maxTokens: 1,
    powerTitleJa: '錆び列車のラストラン',
    powerDescJa: '列車が錆びて廃棄される際、最後の1回だけ運行して収益を得られる。',
  },
  {
    id: 'SP',
    kind: 'minor',
    name: 'SPACIOUS',
    nameJa: 'SPACIOUS (SP)',
    color: '#4d9e48',
    textColor: '#ffffff',
    maxTokens: 1,
    powerTitleJa: '列車保有上限 +1',
    powerDescJa: '会社の列車保有上限が恒久的に+1枠される。',
  },
  {
    id: 'SU',
    kind: 'minor',
    name: 'SUBURBAN',
    nameJa: 'SUBURBAN (SU)',
    color: '#fbcfe8',
    textColor: '#831843',
    maxTokens: 1,
    powerTitleJa: '郊外トークン (+10)',
    powerDescJa: '基本都市タイルに配置できる+10収益ボーナスの郊外トークンを2つ持つ（同一タイル1個まで）。',
  },
  {
    id: 'TU',
    kind: 'minor',
    name: 'TUNNEL',
    nameJa: 'TUNNEL (TU)',
    color: '#475569',
    textColor: '#ffffff',
    maxTokens: 1,
    powerTitleJa: '山岳敷設コスト軽減',
    powerDescJa: '山岳ヘクスへの線路敷設コストを大幅に軽減できる。',
  },
  // ==================== LANDMARKS EXPANSION MINORS ====================
  {
    id: 'CI',
    kind: 'minor',
    name: 'CIRCUS',
    nameJa: 'CIRCUS (CI)',
    color: '#5b21b6',
    textColor: '#ffffff',
    maxTokens: 1,
    powerTitleJa: '2倍収益停車',
    powerDescJa: 'OR中に1回、停車枠を2消費して1つの都市または遠方目的地を2回収益に計上する。',
  },
  {
    id: 'MA',
    kind: 'minor',
    name: 'MANIFACTURING',
    nameJa: 'MANIFACTURING (MA)',
    color: '#d97706',
    textColor: '#ffffff',
    maxTokens: 1,
    powerTitleJa: '永続2列車',
    powerDescJa: '設立時に50を支払い永続2列車を受領（先行列車購入不可）。フェイズで錆びずOR中任意破棄可。',
  },
  {
    id: 'CO',
    kind: 'minor',
    name: 'COUPLING',
    nameJa: 'COUPLING (CO)',
    color: '#0f766e',
    textColor: '#ffffff',
    maxTokens: 1,
    powerTitleJa: '列車の分割 / 連結',
    powerDescJa: '1両時は2両以上へ分割運行可。2両以上時は任意列車を連結し合計停車枠の1列車として運行可（連結1両ならXR+1適用）。',
  },
  {
    id: 'TW',
    kind: 'minor',
    name: 'TWIN',
    nameJa: 'TWIN (TW)',
    color: '#1e3a8a',
    textColor: '#ffffff',
    maxTokens: 2,
    powerTitleJa: '双子都市本拠地',
    powerDescJa: '2つのTWIN本拠地モジュール（各2ヘクス）に本拠地トークンを持つ。',
  },
] as const;

export const MAJOR_COMPANIES: readonly CompanyDef[] = [
  {
    id: 'S',
    kind: 'major',
    name: 'SYNDICATE',
    nameJa: 'SYNDICATE / SYSTEM (S)',
    altName: 'SYSTEM',
    altNameJa: 'SYSTEM',
    color: '#eab308',
    textColor: '#1e293b',
    maxTokens: 4,
    powerTitleJa: '合併大企業',
    powerDescJa: '2つの小会社が合併して設立。前身となる小会社の特殊能力を引き継ぐ。',
  },
  {
    id: 'I',
    kind: 'major',
    name: 'INTERNATIONAL',
    nameJa: 'INTERNATIONAL / INC. (I)',
    altName: 'INC.',
    altNameJa: 'INC.',
    color: '#38bdf8',
    textColor: '#0f172a',
    maxTokens: 4,
    powerTitleJa: '合併大企業',
    powerDescJa: '2つの小会社が合併して設立。前身となる小会社の特殊能力を引き継ぐ。',
  },
  {
    id: 'C',
    kind: 'major',
    name: 'CONGLOMERATE',
    nameJa: 'CONGLOMERATE / CONSORTIUM (C)',
    altName: 'CONSORTIUM',
    altNameJa: 'CONSORTIUM',
    color: '#dc2626',
    textColor: '#ffffff',
    maxTokens: 4,
    powerTitleJa: '合併大企業',
    powerDescJa: '2つの小会社が合併して設立。前身となる小会社の特殊能力を引き継ぐ。',
  },
  {
    id: 'U',
    kind: 'major',
    name: 'UNLIMITED',
    nameJa: 'UNLIMITED / UNION (U)',
    altName: 'UNION',
    altNameJa: 'UNION',
    color: '#f97316',
    textColor: '#ffffff',
    maxTokens: 4,
    powerTitleJa: '合併大企業',
    powerDescJa: '2つの小会社が合併して設立。前身となる小会社の特殊能力を引き継ぐ。',
  },
  {
    id: 'F',
    kind: 'major',
    name: 'FEDERATION',
    nameJa: 'FEDERATION / FIRM (F)',
    altName: 'FIRM',
    altNameJa: 'FIRM',
    color: '#16a34a',
    textColor: '#ffffff',
    maxTokens: 4,
    powerTitleJa: '合併大企業',
    powerDescJa: '2つの小会社が合併して設立。前身となる小会社の特殊能力を引き継ぐ。',
  },
  {
    id: 'E',
    kind: 'major',
    name: 'ENTERPRISE',
    nameJa: 'ENTERPRISE / EXPERIMENT (E)',
    altName: 'EXPERIMENT',
    altNameJa: 'EXPERIMENT',
    color: '#9333ea',
    textColor: '#ffffff',
    maxTokens: 4,
    powerTitleJa: '合併大企業',
    powerDescJa: '2つの小会社が合併して設立。前身となる小会社の特殊能力を引き継ぐ。',
  },
  // ==================== LANDMARKS EXPANSION MAJORS ====================
  {
    id: 'A',
    kind: 'major',
    name: 'AUTHORITY',
    nameJa: 'AUTHORITY / ALLIANCE (A)',
    altName: 'ALLIANCE',
    altNameJa: 'ALLIANCE',
    color: '#cbd5e1',
    textColor: '#0f172a',
    maxTokens: 4,
    powerTitleJa: '合併大企業',
    powerDescJa: '2つの小会社が合併（またはINDEPENDENTで単独アップグレード）して設立。前身となる小会社の特殊能力を引き継ぐ。',
  },
  {
    id: 'L',
    kind: 'major',
    name: 'LEAGUE',
    nameJa: 'LEAGUE / LLC (L)',
    altName: 'LLC',
    altNameJa: 'LLC',
    color: '#3f3f46',
    textColor: '#f8fafc',
    maxTokens: 4,
    powerTitleJa: '合併大企業',
    powerDescJa: '2つの小会社が合併（またはINDEPENDENTで単独アップグレード）して設立。前身となる小会社の特殊能力を引き継ぐ。',
  },
] as const;

export const ALL_COMPANIES: readonly CompanyDef[] = [...MINOR_COMPANIES, ...MAJOR_COMPANIES];

export const COMPANY_MAP: Record<CompanyId, CompanyDef> = Object.fromEntries(
  ALL_COMPANIES.map((c) => [c.id, c])
) as Record<CompanyId, CompanyDef>;

export const TRAIN_TYPES: readonly { id: TrainType; label: string; stops: number | 'inf' }[] = [
  { id: '2', label: '2列車', stops: 2 },
  { id: '3', label: '3列車', stops: 3 },
  { id: '4', label: '4列車', stops: 4 },
  { id: '5', label: '5列車', stops: 5 },
  { id: '6', label: '6列車', stops: 6 },
  { id: '7', label: '7列車', stops: 7 },
  { id: '∞', label: '∞列車', stops: 'inf' },
];

export const PERMANENT_TWO_TRAIN = { id: '2P' as const, label: '永続2列車', stops: 2 };

export function getTrainLabel(train: TrainType): string {
  if (train === '2P') return '永続2列車';
  return `${train}列車`;
}

export function createInitialCompanies(): Record<CompanyId, CompanyState> {
  const result = {} as Record<CompanyId, CompanyState>;
  for (const def of ALL_COMPANIES) {
    result[def.id] = {
      id: def.id,
      kind: def.kind,
      active: def.id === 'AG' || def.id === 'ON',
      trains: def.id === 'AG' ? ['2'] : [],
      inheritedMinors: [],
    };
  }
  return result;
}

export function companyHasPower(company: CompanyState, minorId: MinorId): boolean {
  if (company.id === minorId) return true;
  if (company.kind === 'major' && company.inheritedMinors.includes(minorId)) return true;
  if (minorId === 'ON' && company.hasOvernightOverride) return true;
  if (minorId === 'XR' && company.hasExpressOverride) return true;
  return false;
}
