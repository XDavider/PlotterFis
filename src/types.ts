export type MarkCategory = 'piedra' | 'calamar' | 'pescado' | 'general';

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

export const CATEGORY_META: Record<
  MarkCategory,
  { label: string; color: string; shortLabel: string }
> = {
  piedra: { label: 'Piedra / Bajo', color: '#1d4ed8', shortLabel: 'Piedra' },
  calamar: { label: 'Calamar', color: '#15803d', shortLabel: 'Calamar' },
  pescado: { label: 'Pescado', color: '#dc2626', shortLabel: 'Pescado' },
  general: { label: 'General', color: '#334155', shortLabel: 'General' },
};
