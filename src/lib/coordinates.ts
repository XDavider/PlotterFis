export interface ParsedCoord {
  decimal: number;
  formatted: string;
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
 * - `42° - 57' - 070'' N` (thousandths/ten-thousandths of decimal minute)
 * - `42° 57.070' N`
 * - `42.951167` or `-9.417500`
 */
export function parsePlotterCoord(raw: string, axis: 'lat' | 'lng'): ParsedCoord {
  const cleaned = raw.trim().replace(/,/g, '.').replace(/\s+/g, ' ');
  if (!cleaned) {
    throw new Error('Coordenada vacía.');
  }

  if (/^[+-]?\d+(\.\d+)?$/.test(cleaned)) {
    const decimal = Number(cleaned);
    validateAxisRange(decimal, axis);
    return {
      decimal: Number(decimal.toFixed(6)),
      formatted: decimalToPlotter(decimal, axis),
    };
  }

  const plotterThreePart = cleaned.match(
    /^([+-]?\d{1,3})\s*[°º]?\s*[- ]\s*(\d{1,2})\s*['’′]?\s*[- ]\s*(\d{1,4})\s*(?:''|["”″])?\s*([NSEWO])?$/i
  );
  if (plotterThreePart) {
    const deg = Math.abs(Number(plotterThreePart[1]));
    const minInt = Number(plotterThreePart[2]);
    const fracRaw = plotterThreePart[3];
    const fracPadded = fracRaw.length <= 3 ? fracRaw.padEnd(3, '0') : fracRaw;
    const hemiRaw = (plotterThreePart[4] ?? '').toUpperCase();
    const minutes = minInt + Number(fracPadded) / 10 ** fracPadded.length;
    return finalizeDdm(deg, minutes, hemiRaw, axis, plotterThreePart[1].startsWith('-'));
  }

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
