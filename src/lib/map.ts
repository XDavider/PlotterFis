import L from 'leaflet';
import { CATEGORY_META, type FishingMark, type MarkCategory } from '../types';

const FISTERRA_CENTER: [number, number] = [42.90, -9.40];
const DEFAULT_ZOOM = 12;
export const AUTO_LABEL_ZOOM = 14;

export interface MapController {
  map: L.Map;
  renderMarks: (
    marks: FishingMark[],
    selectedId: string | null,
    forceLabels: boolean
  ) => void;
  focusMark: (mark: FishingMark) => void;
  setGpsPosition: (
    lat: number | null,
    lng: number | null,
    accuracyMeters?: number,
    center?: boolean
  ) => void;
  setPickMode: (active: boolean) => void;
  invalidateSize: () => void;
}

function createMarkIcon(
  category: MarkCategory,
  isSelected: boolean
): L.DivIcon {
  const meta = CATEGORY_META[category] ?? CATEGORY_META.general;
  const size = isSelected ? 30 : 22;
  const stroke = isSelected ? '#facc15' : '#ffffff';
  const strokeWidth = isSelected ? 3 : 2;

  const html = `
    <svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="${meta.color}" stroke="${stroke}" stroke-width="${strokeWidth}"/>
      <circle cx="12" cy="12" r="2.5" fill="#ffffff"/>
    </svg>
  `;

  return L.divIcon({
    html,
    className: isSelected ? 'fishing-marker is-selected' : 'fishing-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export function initNauticalMap(
  containerId: string,
  onSelectMark: (mark: FishingMark) => void,
  onMapClick: (lat: number, lng: number) => void,
  onZoomChange: () => void
): MapController {
  const map = L.map(containerId, {
    center: FISTERRA_CENTER,
    zoom: DEFAULT_ZOOM,
    zoomControl: false,
  });

  L.control.zoom({ position: 'bottomright' }).addTo(map);
  L.control.scale({ imperial: false, metric: true, position: 'bottomright' }).addTo(map);

  const ihmNautical = L.tileLayer.wms('https://ideihm.covam.es/encwms', {
    layers: 'ENC',
    format: 'image/png',
    transparent: false,
    version: '1.3.0',
    attribution: 'Carta Náutica © IHM España',
  });

  const esriSatellite = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    {
      maxZoom: 18,
      attribution: 'Satélite © Esri',
    }
  );

  const osmBase = L.tileLayer(
    'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    }
  );

  const emodnetRelief = L.tileLayer.wms(
    'https://ows.emodnet-bathymetry.eu/wms',
    {
      layers: 'emodnet:mean_atlas_land',
      format: 'image/png',
      transparent: false,
      attribution: 'Batimetría © EMODnet',
    }
  );

  const openSeaMap = L.tileLayer(
    'https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png',
    {
      maxZoom: 18,
      attribution: 'Balizas © OpenSeaMap',
    }
  );

  ihmNautical.addTo(map);
  openSeaMap.addTo(map);

  L.control
    .layers(
      {
        'Carta Náutica (IHM)': ihmNautical,
        'Satélite (ESRI)': esriSatellite,
        'Mapa Base (OSM)': osmBase,
        'Relieve Submarino (EMODnet)': emodnetRelief,
      },
      {
        'Balizas y Faros (OpenSeaMap)': openSeaMap,
      },
      { position: 'topright', collapsed: true }
    )
    .addTo(map);

  const marksLayer = L.layerGroup().addTo(map);
  const gpsLayer = L.layerGroup().addTo(map);

  map.on('click', (ev: L.LeafletMouseEvent) => {
    onMapClick(ev.latlng.lat, ev.latlng.lng);
  });

  map.on('zoomend', () => {
    onZoomChange();
  });

  function renderMarks(
    marks: FishingMark[],
    selectedId: string | null,
    forceLabels: boolean
  ): void {
    marksLayer.clearLayers();
    const showAllLabels = forceLabels || map.getZoom() >= AUTO_LABEL_ZOOM;

    for (const mark of marks) {
      const isSelected = mark.id === selectedId;
      const marker = L.marker([mark.lat, mark.lng], {
        icon: createMarkIcon(mark.category, isSelected),
        zIndexOffset: isSelected ? 500 : 0,
      });

      if (showAllLabels || isSelected) {
        marker.bindTooltip(mark.name, {
          permanent: true,
          direction: 'top',
          offset: [0, -12],
          className: isSelected ? 'mark-tooltip is-selected' : 'mark-tooltip',
        });
      }

      marker.on('click', (ev: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(ev);
        onSelectMark(mark);
      });

      marker.addTo(marksLayer);
    }
  }

  function focusMark(mark: FishingMark): void {
    const targetZoom = Math.max(map.getZoom(), AUTO_LABEL_ZOOM);
    map.flyTo([mark.lat, mark.lng], targetZoom, { duration: 0.45 });
  }

  function setGpsPosition(
    lat: number | null,
    lng: number | null,
    accuracyMeters = 0,
    center = false
  ): void {
    gpsLayer.clearLayers();
    if (lat === null || lng === null) return;

    if (accuracyMeters > 0 && accuracyMeters < 2000) {
      L.circle([lat, lng], {
        radius: accuracyMeters,
        color: '#0284c7',
        weight: 1,
        fillColor: '#38bdf8',
        fillOpacity: 0.18,
        interactive: false,
      }).addTo(gpsLayer);
    }

    L.circleMarker([lat, lng], {
      radius: 8,
      color: '#ffffff',
      weight: 3,
      fillColor: '#0284c7',
      fillOpacity: 1,
      interactive: false,
    })
      .bindTooltip('Mi posición', {
        permanent: false,
        direction: 'top',
      })
      .addTo(gpsLayer);

    if (center) {
      map.flyTo([lat, lng], Math.max(map.getZoom(), 14), { duration: 0.45 });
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
    focusMark,
    setGpsPosition,
    setPickMode,
    invalidateSize,
  };
}
