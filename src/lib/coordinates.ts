import type { FishingMarkInput, MarkCategory } from '../types';

export interface ParsedCoord {
  decimal: number;
  formatted: string;
}

export interface BulkImportResult {
  valid: FishingMarkInput[];
  errors: Array<{ line: number; text: string; reason: string }>;
}

/**
 * Formats decimal degrees into naval plotter DDM format: e.g. `42° 57.070' N`
 */
export function decimalToPlotter(decimal: number, axis: 'lat' | 'lng'): string {
  const hemi =
    axis === 'lat' ? (decimal >= 0 ? 'N' : 'S') : decimal >= 0 ? 'E' : 'W';
  const abs = Math.abs(decimal);
  let degrees = Math.floor(abs);
  let minutes = (abs - degrees) * 60;

  if (Number(minutes.toFixed(3)) >= 60) {
    degrees += 1;
    minutes = 0;
  }

  const minFormatted = minutes.toFixed(3).padStart(6, '0');
  return `${degrees}° ${minFormatted}' ${hemi}`;
}

/**
 * Parses plotter formats such as:
 * - `42° - 57' - 070'' N` (thousandths of decimal minute; 2 digits like `76''` -> `.760'`)
 * - `42° 57.070' N`
 * - `42.951167` or `-9.417500`
 */
export function parsePlotterCoord(raw: string, axis: 'lat' | 'lng'): ParsedCoord {
  const cleaned = raw.trim().replace(/,/g, '.').replace(/\s+/g, ' ');
  if (!cleaned) {
    throw new Error('Coordenada vacía.');
  }

  // Case 1: Pure decimal degrees
  if (/^[+-]?\d+(\.\d+)?$/.test(cleaned)) {
    const decimal = Number(cleaned);
    validateAxisRange(decimal, axis);
    return {
      decimal: Number(decimal.toFixed(6)),
      formatted: decimalToPlotter(decimal, axis),
    };
  }

  // Case 2: Plotter with 3 groups: e.g. `42° - 57' - 070'' N` or `9° 23' 76" W`
  const plotterThreePart = cleaned.match(
    /^([+-]?\d{1,3})\s*[°º]?\s*[- ]\s*(\d{1,2})\s*['’′]?\s*[- ]\s*(\d{1,3})\s*(?:''|["”″])?\s*([NSEWO])?$/i
  );
  if (plotterThreePart) {
    const deg = Math.abs(Number(plotterThreePart[1]));
    const minInt = Number(plotterThreePart[2]);
    const fracRaw = plotterThreePart[3].padEnd(3, '0').slice(0, 3);
    const hemiRaw = (plotterThreePart[4] ?? '').toUpperCase();
    const minutes = minInt + Number(fracRaw) / 1000;
    return finalizeDdm(deg, minutes, hemiRaw, axis, plotterThreePart[1].startsWith('-'));
  }

  // Case 3: Standard DDM: e.g. `42° 57.070' N` or `9 25.050 W`
  const ddmMatch = cleaned.match(
    /^([+-]?\d{1,3})\s*[°º]?\s+(\d{1,2}(?:\.\d+)?)\s*['’′]?\s*([NSEWO])?$/i
  );
  if (ddmMatch) {
    const deg = Math.abs(Number(ddmMatch[1]));
    const minutes = Number(ddmMatch[2]);
    const hemiRaw = (ddmMatch[3] ?? '').toUpperCase();
    return finalizeDdm(deg, minutes, hemiRaw, axis, ddmMatch[1].startsWith('-'));
  }

  throw new Error(`Formato no reconocido: "${raw}"`);
}

function finalizeDdm(
  deg: number,
  minutes: number,
  hemiRaw: string,
  axis: 'lat' | 'lng',
  hasMinus: boolean
): ParsedCoord {
  if (!Number.isFinite(deg) || !Number.isFinite(minutes) || minutes < 0 || minutes >= 60) {
    throw new Error('Los minutos deben estar entre 0 y 59.999.');
  }

  let sign = hasMinus ? -1 : 1;
  if (axis === 'lat') {
    if (hemiRaw === 'S') sign = -1;
    else if (hemiRaw === 'N') sign = 1;
    else if (hemiRaw && hemiRaw !== 'N' && hemiRaw !== 'S') {
      throw new Error(`Hemisferio inválido para latitud: ${hemiRaw}`);
    }
  } else {
    if (hemiRaw === 'W' || hemiRaw === 'O') sign = -1;
    else if (hemiRaw === 'E') sign = 1;
    else if (!hasMinus) {
      // Default West for Galicia if hemisphere omitted? Better require or respect W
      sign = 1;
    }
  }

  const decimal = Number((sign * (deg + minutes / 60)).toFixed(6));
  validateAxisRange(decimal, axis);

  return {
    decimal,
    formatted: decimalToPlotter(decimal, axis),
  };
}

function validateAxisRange(decimal: number, axis: 'lat' | 'lng'): void {
  if (!Number.isFinite(decimal)) {
    throw new Error('Valor numérico inválido.');
  }
  const max = axis === 'lat' ? 90 : 180;
  if (Math.abs(decimal) > max) {
    throw new Error(
      axis === 'lat' ? 'Latitud fuera de rango (-90 a 90).' : 'Longitud fuera de rango (-180 a 180).'
    );
  }
}

export function inferCategoryFromName(
  name: string,
  fallback: MarkCategory = 'casco'
): MarkCategory {
  const upper = name.toUpperCase();
  if (upper.includes('ABADEJO') || upper.includes('ABADE')) {
    return 'abadejo';
  }
  if (upper.includes('PIEDRA') || upper.includes('BAJO')) {
    return 'piedra';
  }
  return fallback;
}

/**
 * Parses lines like:
 * `1. DUMEDIO | 42° - 54' - 500'' N | 9° - 24' - 260'' W | Sonda: 84`
 * or `SAN MARTIN | 42° - 57' - 070'' N | 9° - 25' - 050'' W | Sonda: null`
 */
export function parseBulkImport(
  text: string,
  defaultCategory: MarkCategory = 'casco'
): BulkImportResult {
  const valid: FishingMarkInput[] = [];
  const errors: Array<{ line: number; text: string; reason: string }> = [];

  const lines = text.split(/\r?\n/);
  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const trimmed = rawLine.trim();
    if (!trimmed) return;

    try {
      const cleanLine = trimmed.replace(/^\d+\s*[.)\-:]\s*/, '');
      const parts = cleanLine.includes('|')
        ? cleanLine.split('|').map((p) => p.trim())
        : cleanLine.split(/\t|;/).map((p) => p.trim());

      if (parts.length < 3) {
        throw new Error('Usa separador "|" con Nombre | Latitud | Longitud.');
      }

      const name = parts[0].trim();
      if (!name) {
        throw new Error('Falta el nombre de la marca.');
      }

      const latParsed = parsePlotterCoord(parts[1], 'lat');
      const lngParsed = parsePlotterCoord(parts[2], 'lng');

      let depth: number | null = null;
      let notes: string | null = null;

      for (const extra of parts.slice(3)) {
        if (!extra) continue;
        const depthMatch = extra.match(/^(?:sonda\s*:\s*)?(\d+)\s*(?:br|brazas|m)?$/i);
        if (depthMatch) {
          depth = Number(depthMatch[1]);
        } else if (/^sonda\s*:\s*(?:null|-|—|n\/a)$/i.test(extra)) {
          depth = null;
        } else {
          const cleanNote = extra.replace(/^notas?\s*:\s*/i, '').trim();
          if (cleanNote && cleanNote.toLowerCase() !== 'null') {
            notes = notes ? `${notes} · ${cleanNote}` : cleanNote;
          }
        }
      }

      valid.push({
        name,
        category: inferCategoryFromName(name, defaultCategory),
        lat: latParsed.decimal,
        lng: lngParsed.decimal,
        raw_lat: latParsed.formatted,
        raw_lng: lngParsed.formatted,
        depth,
        notes,
      });
    } catch (err) {
      errors.push({
        line: lineNum,
        text: trimmed,
        reason: err instanceof Error ? err.message : 'Error de formato',
      });
    }
  });

  return { valid, errors };
}
