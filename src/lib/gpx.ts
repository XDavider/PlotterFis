import { CATEGORY_META, type FishingMark } from '../types';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildGpxXml(marks: FishingMark[]): string {
  const nowIso = new Date().toISOString();
  const waypoints = marks
    .map((m) => {
      const catLabel = CATEGORY_META[m.category]?.shortLabel ?? m.category;
      const commentParts = [
        `Cat: ${catLabel}`,
        m.depth !== null ? `Sonda: ${m.depth} br` : null,
        `${m.raw_lat} / ${m.raw_lng}`,
        m.notes ? m.notes : null,
      ].filter(Boolean);

      const sym =
        m.category === 'piedra'
          ? 'Danger Area'
          : m.category === 'calamar' || m.category === 'pescado'
            ? 'Fishing Hot Spot Facility'
            : 'Waypoint';

      return [
        `  <wpt lat="${m.lat.toFixed(6)}" lon="${m.lng.toFixed(6)}">`,
        `    <name>${escapeXml(m.name)}</name>`,
        `    <cmt>${escapeXml(commentParts.join(' | '))}</cmt>`,
        `    <desc>${escapeXml(commentParts.join(' | '))}</desc>`,
        `    <sym>${escapeXml(sym)}</sym>`,
        `    <type>${escapeXml(catLabel)}</type>`,
        `  </wpt>`,
      ].join('\n');
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Plotter Fisterra" xmlns="http://www.topografix.com/GPX/1/1">',
    '  <metadata>',
    '    <name>Marcas de Pesca Fisterra</name>',
    `    <time>${nowIso}</time>`,
    '  </metadata>',
    waypoints,
    '</gpx>',
  ].join('\n');
}

export function downloadGpx(marks: FishingMark[], filename?: string): void {
  const xml = buildGpxXml(marks);
  const blob = new Blob([xml], { type: 'application/gpx+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = filename ?? `marcas-fisterra-${stamp}.gpx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
