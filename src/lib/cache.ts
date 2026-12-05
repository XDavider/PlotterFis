import type { CachedMarks, FishingMark } from '../types';

const STORAGE_KEY = 'marcas_fisterra_cache_v1';

export function readMarksCache(): CachedMarks | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedMarks>;
    if (!Array.isArray(parsed.marks) || typeof parsed.updatedAt !== 'number') {
      return null;
    }
    return {
      marks: parsed.marks,
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return null;
  }
}

export function writeMarksCache(marks: FishingMark[]): CachedMarks {
  const payload: CachedMarks = {
    marks,
    updatedAt: Date.now(),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors while keeping in-memory state functional
  }
  return payload;
}

export function formatSyncTimestamp(timestamp: number | null): string {
  if (!timestamp) return 'Sin sincronizar';
  const date = new Date(timestamp);
  return date.toLocaleString('es-ES', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
