import type { BearingPoint, BearingResult } from '../types';

export const FISTERRA_PORT: BearingPoint = {
  lat: 42.9083,
  lng: -9.2611,
  label: 'Puerto de Fisterra',
};

const EARTH_RADIUS_NM = 3440.065;

const CARDINALS = [
  'N',
  'NNE',
  'NE',
  'ENE',
  'E',
  'ESE',
  'SE',
  'SSE',
  'S',
  'SSW',
  'SW',
  'WSW',
  'W',
  'WNW',
  'NW',
  'NNW',
] as const;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Calculates orthodromic distance (Nautical Miles) and initial true bearing (000°–360°).
 */
export function calculateBearingAndDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): BearingResult {
  const phi1 = toRad(lat1);
  const phi2 = toRad(lat2);
  const dPhi = toRad(lat2 - lat1);
  const dLambda = toRad(lng2 - lng1);

  const a =
    Math.sin(dPhi / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distanceNm = EARTH_RADIUS_NM * c;

  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  const bearingDeg = (toDeg(Math.atan2(y, x)) + 360) % 360;

  const cardinalIndex = Math.round(bearingDeg / 22.5) % 16;
  return {
    distanceNm,
    bearingDeg,
    cardinal: CARDINALS[cardinalIndex],
  };
}

export function formatBearing(deg: number): string {
  const rounded = Math.round(deg) % 360;
  return `${String(rounded).padStart(3, '0')}°`;
}
