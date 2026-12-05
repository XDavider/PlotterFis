export type MarkCategory = 'casco' | 'abadejo' | 'piedra' | 'general';

export interface FishingMark {
  id: string;
  name: string;
  category: MarkCategory;
  lat: number;
  lng: number;
  raw_lat: string;
  raw_lng: string;
  depth: number | null;
  notes: string | null;
  created_at: string;
}

export interface FishingMarkInput {
  name: string;
  category: MarkCategory;
  lat: number;
  lng: number;
  raw_lat: string;
  raw_lng: string;
  depth: number | null;
  notes: string | null;
}

export interface CachedMarks {
  marks: FishingMark[];
  updatedAt: number;
}

export type DepthFilter = 'all' | 'shallow' | 'mid' | 'deep' | 'unknown';

export interface BearingPoint {
  lat: number;
  lng: number;
  label: string;
}

export interface BearingResult {
  distanceNm: number;
  bearingDeg: number;
  cardinal: string;
}

export const CATEGORY_META: Record<
  MarkCategory,
  { label: string; color: string; shortLabel: string }
> = {
  casco: { label: 'Casco / Pecio', color: '#c0392b', shortLabel: 'Casco' },
  abadejo: { label: 'Abadejo', color: '#0f766e', shortLabel: 'Abadejo' },
  piedra: { label: 'Piedra / Bajo', color: '#b45309', shortLabel: 'Piedra' },
  general: { label: 'General', color: '#1d4ed8', shortLabel: 'General' },
};
