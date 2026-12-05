import L from 'leaflet';
import { CATEGORY_META, type FishingMark } from '../types';

const FISTERRA_CENTER: [number, number] = [42.90, -9.40];
const DEFAULT_ZOOM = 12;
export const AUTO_LABEL_ZOOM = 14;
const MAX_VISIBLE_LABELS = 35;

/** Minimum boat speed (m/s, ~1.5 kn) required to show heading cone (ignores wave/tide drift). */
const MIN_HEADING_SPEED_MS = 0.8;

export interface MapController {
  map: L.Map;
  renderMarks: (
    marks: FishingMark[],
    selectedId: string | null,
    forceLabels: boolean
  ) => void;
  refreshVisibleLabels: (
    marks: FishingMark[],
    selectedId: string | null,
    forceLabels: boolean
  ) => void;
  focusMark: (mark: FishingMark) => void;
  setGpsPosition: (
    lat: number | null,
    lng: number | null,
    accuracyMeters?: number,
    headingDeg?: number | null,
    speedMs?: number | null,
    center?: boolean
  ) => void;
  setPickMode: (active: boolean) => void;
  invalidateSize: () => void;
}

function createTriangleIcon(isSelected: boolean): L.DivIcon {
  const size = isSelected ? 22 : 16;
  return L.divIcon({
    html: `<span class="marker-triangle${isSelected ? ' is-selected' : ''}"></span>`,
    className: 'fishing-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

function createGpsIcon(headingDeg: number | null, speedMs: number | null): L.DivIcon {
  const showCone =
    speedMs !== null &&
    speedMs >= MIN_HEADING_SPEED_MS &&
    headingDeg !== null &&
    Number.isFinite(headingDeg);

  const coneHtml = showCone
    ? `<svg class="gps-cone" width="64" height="64" viewBox="0 0 64 64" style="transform: rotate(${Math.round(headingDeg)}deg);">
         <path d="M32 4 L48 32 L32 25 L16 32 Z" fill="rgba(2,132,199,0.38)" stroke="#0284c7" stroke-width="1.5"/>
       </svg>`
    : '';

  return L.divIcon({
    className: 'gps-marker-wrap',
    html: `${coneHtml}<span class="gps-dot"></span>`,
    iconSize: [64, 64],
    iconAnchor: [32, 32],
  });
}

export function initNauticalMap(
  containerId: string,
  onSelectMark: (mark: FishingMark) => void,
  onMapClick: (lat: number, lng: number) => void,
  onViewportChange: () => void
): MapController {
  const map = L.map(containerId, {
    center: FISTERRA_CENTER,
    zoom: DEFAULT_ZOOM,
    zoomControl: false,
    preferCanvas: true,
    fadeAnimation: false,
    markerZoomAnimation: false,
  });

  const canvasRenderer = L.canvas({ padding: 0.4 });

  L.control.zoom({ position: 'bottomright' }).addTo(map);
  L.control.scale({ imperial: false, metric: true, position: 'bottomright' }).addTo(map);

  const ihmNautical = L.tileLayer.wms('https://ideihm.covam.es/encwms', {
    layers: 'ENC',
    format: 'image/png',
    transparent: false,
    version: '1.3.0',
    updateWhenIdle: true,
    updateWhenZooming: false,
    keepBuffer: 2,
    attribution: 'Carta Náutica © IHM España',
  });

  const esriSatellite = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {
      maxZoom: 18,
      updateWhenIdle: true,
      updateWhenZooming: false,
      keepBuffer: 2,
      attribution: 'Satélite © Esri',
    }
  );

  const osmBase = L.tileLayer(
    'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    {
      maxZoom: 19,
      updateWhenIdle: true,
      updateWhenZooming: false,
      keepBuffer: 2,
      attribution: '© OpenStreetMap',
    }
  );

  const emodnetRelief = L.tileLayer.wms(
    'https://ows.emodnet-bathymetry.eu/wms',
    {
      layers: 'emodnet:mean_atlas_land',
      format: 'image/png',
      transparent: false,
      updateWhenIdle: true,
      updateWhenZooming: false,
      attribution: 'Batimetría © EMODnet',
    }
  );

  const openSeaMap = L.tileLayer(
    'https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png',
    {
      maxZoom: 18,
      updateWhenIdle: true,
      updateWhenZooming: false,
      attribution: 'Balizas © OpenSeaMap',
    }
  );

  // Capas experimentales (batimetría / detalle costero) desactivadas por defecto
  const mapaHillshade = L.tileLayer.wms(
    'https://wms.mapama.gob.es/sig/Pesca/CartoPlataforma',
    {
      layers: 'Modelo de sombreado del terreno Plataforma Continental',
      format: 'image/png',
      transparent: true,
      version: '1.3.0',
      opacity: 0.72,
      updateWhenIdle: true,
      updateWhenZooming: false,
      attribution: 'Sombreado © MAPA',
    }
  );

  const mapaBathymetry = L.tileLayer.wms(
    'https://wms.mapama.gob.es/sig/Pesca/CartoPlataforma',
    {
      layers: 'Batimetría Plataforma Continental',
      format: 'image/png',
      transparent: true,
      version: '1.3.0',
      opacity: 0.72,
      updateWhenIdle: true,
      updateWhenZooming: false,
      attribution: 'Batimetría © MAPA',
    }
  );

  const mapaSediments = L.tileLayer.wms(
    'https://wms.mapama.gob.es/sig/Pesca/CartoPlataforma',
    {
      layers: 'Muestras de sedimento Plataforma Continental',
      format: 'image/png',
      transparent: true,
      version: '1.3.0',
      updateWhenIdle: true,
      updateWhenZooming: false,
      attribution: 'Sedimentos © MAPA',
    }
  );

  const emodnetContours = L.tileLayer.wms(
    'https://ows.emodnet-bathymetry.eu/wms',
    {
      layers: 'emodnet:contours',
      format: 'image/png',
      transparent: true,
      updateWhenIdle: true,
      updateWhenZooming: false,
      attribution: 'Isóbatas © EMODnet',
    }
  );

  const ihmWrecksSoundings = L.tileLayer.wms(
    'https://ideihm.covam.es/wms/cartaENCp4',
    {
      layers: 'WRECKS_P,SOUNDG',
      format: 'image/png',
      transparent: true,
      version: '1.3.0',
      updateWhenIdle: true,
      updateWhenZooming: false,
      attribution: 'Pecios y Sondas © IHM',
    }
  );

  const ignPnoa = L.tileLayer.wms('https://www.ign.es/wms-inspire/pnoa-ma', {
    layers: 'OI.OrthoimageCoverage',
    format: 'image/png',
    transparent: false,
    version: '1.3.0',
    maxZoom: 20,
    updateWhenIdle: true,
    updateWhenZooming: false,
    attribution: 'Ortofoto PNOA © IGN España',
  });

  ihmNautical.addTo(map);
  openSeaMap.addTo(map);

  const layersControl = L.control
    .layers(
      {
        'Carta Náutica (IHM)': ihmNautical,
        'Satélite (ESRI)': esriSatellite,
        'Mapa Base (OSM)': osmBase,
        'Relieve Submarino (EMODnet)': emodnetRelief,
      },
      {
        'Balizas y Faros (OpenSeaMap)': openSeaMap,
        'Sombreado Fondo (MAPA)': mapaHillshade,
        'Batimetría Plataforma (MAPA)': mapaBathymetry,
        'Sedimentos / Fondo (MAPA)': mapaSediments,
        'Isóbatas (EMODnet)': emodnetContours,
        'Pecios y Sondas (IHM)': ihmWrecksSoundings,
        'Ortofoto Costera (IGN PNOA)': ignPnoa,
      },
      { position: 'topright', collapsed: true }
    )
    .addTo(map);

  // Separador visual en el desplegable para distinguir las capas de prueba
  const overlaysContainer = layersControl
    .getContainer()
    ?.querySelector('.leaflet-control-layers-overlays');
  const firstTestLabel = overlaysContainer?.querySelectorAll('label')[1];
  if (overlaysContainer && firstTestLabel) {
    const divider = document.createElement('div');
    divider.className = 'layers-test-divider';
    divider.textContent = 'Pruebas (Batimetría y Costa)';
    overlaysContainer.insertBefore(divider, firstTestLabel);
  }

  const marksLayer = L.layerGroup().addTo(map);
  const labelsLayer = L.layerGroup().addTo(map);
  const gpsLayer = L.layerGroup().addTo(map);

  map.on('click', (ev: L.LeafletMouseEvent) => {
    onMapClick(ev.latlng.lat, ev.latlng.lng);
  });

  map.on('zoomend moveend', () => {
    onViewportChange();
  });

  function refreshVisibleLabels(
    marks: FishingMark[],
    selectedId: string | null,
    forceLabels: boolean
  ): void {
    labelsLayer.clearLayers();
    const showInViewport = forceLabels || map.getZoom() >= AUTO_LABEL_ZOOM;

    if (!showInViewport) {
      if (selectedId) {
        const sel = marks.find((m) => m.id === selectedId);
        if (sel) addLabel(sel, true);
      }
      return;
    }

    const bounds = map.getBounds();
    let count = 0;

    if (selectedId) {
      const sel = marks.find((m) => m.id === selectedId);
      if (sel && bounds.contains([sel.lat, sel.lng])) {
        addLabel(sel, true);
        count += 1;
      }
    }

    for (const mark of marks) {
      if (count >= MAX_VISIBLE_LABELS) break;
      if (mark.id === selectedId) continue;
      if (!bounds.contains([mark.lat, mark.lng])) continue;
      addLabel(mark, false);
      count += 1;
    }
  }

  function addLabel(mark: FishingMark, isSelected: boolean): void {
    L.tooltip({
      permanent: true,
      direction: 'top',
      offset: [0, -10],
      className: isSelected ? 'mark-tooltip is-selected' : 'mark-tooltip',
      interactive: false,
    })
      .setLatLng([mark.lat, mark.lng])
      .setContent(mark.name)
      .addTo(labelsLayer);
  }

  function renderMarks(
    marks: FishingMark[],
    selectedId: string | null,
    forceLabels: boolean
  ): void {
    marksLayer.clearLayers();

    for (const mark of marks) {
      const isSelected = mark.id === selectedId;
      const meta = CATEGORY_META[mark.category] ?? CATEGORY_META.general;

      let layer: L.Marker | L.CircleMarker;

      if (mark.category === 'piedra') {
        layer = L.marker([mark.lat, mark.lng], {
          icon: createTriangleIcon(isSelected),
          zIndexOffset: isSelected ? 500 : 0,
        });
      } else {
        layer = L.circleMarker([mark.lat, mark.lng], {
          renderer: canvasRenderer,
          radius: isSelected ? 10 : 7,
          color: isSelected ? '#facc15' : '#ffffff',
          weight: isSelected ? 3 : 2,
          fillColor: meta.color,
          fillOpacity: 1,
        });
      }

      layer.on('click', (ev: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(ev);
        onSelectMark(mark);
      });

      layer.addTo(marksLayer);
    }

    refreshVisibleLabels(marks, selectedId, forceLabels);
  }

  function focusMark(mark: FishingMark): void {
    const targetZoom = Math.max(map.getZoom(), AUTO_LABEL_ZOOM);
    map.setView([mark.lat, mark.lng], targetZoom, { animate: false });
  }

  function setGpsPosition(
    lat: number | null,
    lng: number | null,
    accuracyMeters = 0,
    headingDeg: number | null = null,
    speedMs: number | null = null,
    center = false
  ): void {
    gpsLayer.clearLayers();
    if (lat === null || lng === null) return;

    if (accuracyMeters > 0 && accuracyMeters < 2000) {
      L.circle([lat, lng], {
        renderer: canvasRenderer,
        radius: accuracyMeters,
        color: '#0284c7',
        weight: 1,
        fillColor: '#38bdf8',
        fillOpacity: 0.16,
        interactive: false,
      }).addTo(gpsLayer);
    }

    L.marker([lat, lng], {
      icon: createGpsIcon(headingDeg, speedMs),
      interactive: false,
      zIndexOffset: 900,
    }).addTo(gpsLayer);

    if (center) {
      map.setView([lat, lng], Math.max(map.getZoom(), 14), { animate: false });
    }
  }

  function setPickMode(active: boolean): void {
    const el = document.getElementById(containerId);
    if (el) {
      el.classList.toggle('is-picking-mark', active);
    }
  }

  function invalidateSize(): void {
    map.invalidateSize();
  }

  return {
    map,
    renderMarks,
    refreshVisibleLabels,
    focusMark,
    setGpsPosition,
    setPickMode,
    invalidateSize,
  };
}
