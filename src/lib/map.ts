import L from 'leaflet';
import {
  CATEGORY_META,
  type BearingPoint,
  type BearingResult,
  type FishingMark,
  type MarkCategory,
} from '../types';
import { formatBearing } from './navigation';

const FISTERRA_CENTER: [number, number] = [42.90, -9.40];
const DEFAULT_ZOOM = 12;

export interface MapController {
  map: L.Map;
  renderMarks: (
    marks: FishingMark[],
    selectedId: string | null,
    showLabels: boolean
  ) => void;
  focusMark: (mark: FishingMark) => void;
  renderBearing: (
    origin: BearingPoint | null,
    dest: BearingPoint | null,
    result: BearingResult | null
  ) => void;
  clearBearing: () => void;
  invalidateSize: () => void;
}

function createMarkIcon(
  category: MarkCategory,
  isSelected: boolean
): L.DivIcon {
  const meta = CATEGORY_META[category] ?? CATEGORY_META.general;
  const size = isSelected ? 36 : 28;
  const stroke = isSelected ? '#fde047' : '#ffffff';
  const strokeWidth = isSelected ? 3 : 2;

  const glyph =
    category === 'casco'
      ? '<path d="M12 7v10M8 12h8" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>'
      : category === 'abadejo'
        ? '<circle cx="12" cy="12" r="3.5" fill="#fff"/>'
        : category === 'piedra'
          ? '<polygon points="12,7 17,16 7,16" fill="#fff"/>'
          : '<rect x="9" y="9" width="6" height="6" rx="1" fill="#fff"/>';

  const html = `
    <svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" style="filter: drop-shadow(0 2px 4px rgba(0,0,0,0.45));">
      <circle cx="12" cy="12" r="10" fill="${meta.color}" stroke="${stroke}" stroke-width="${strokeWidth}"/>
      ${glyph}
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
  onMapClick: (lat: number, lng: number) => void
): MapController {
  const map = L.map(containerId, {
    center: FISTERRA_CENTER,
    zoom: DEFAULT_ZOOM,
    zoomControl: false,
  });

  L.control.zoom({ position: 'bottomright' }).addTo(map);
  L.control.scale({ imperial: false, metric: true, position: 'bottomright' }).addTo(map);

  // Base layers
  const ihmNautical = L.tileLayer.wms('https://ideihm.covam.es/ihm-wms/wms', {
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

  const cartoLight = L.tileLayer(
    'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
    {
      maxZoom: 19,
      subdomains: 'abcd',
      attribution: '© OpenStreetMap & CARTO',
    }
  );

  // Overlays
  const openSeaMap = L.tileLayer(
    'https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png',
    {
      maxZoom: 18,
      attribution: 'Balizas © OpenSeaMap',
    }
  );

  const emodnetBathymetry = L.tileLayer.wms(
    'https://ows.emodnet-bathymetry.eu/wms',
    {
      layers: 'emodnet:mean_atlas_land',
      format: 'image/png',
      transparent: true,
      opacity: 0.6,
      attribution: 'Batimetría © EMODnet',
    }
  );

  ihmNautical.addTo(map);
  openSeaMap.addTo(map);

  L.control
    .layers(
      {
        'Carta Náutica (IHM)': ihmNautical,
        'Satélite (ESRI)': esriSatellite,
        'Mapa Claro (Carto)': cartoLight,
      },
      {
        'OpenSeaMap (Balizas)': openSeaMap,
        'Batimetría EMODnet': emodnetBathymetry,
      },
      { position: 'topright', collapsed: true }
    )
    .addTo(map);

  const marksLayer = L.layerGroup().addTo(map);
  const bearingLayer = L.layerGroup().addTo(map);

  map.on('click', (ev: L.LeafletMouseEvent) => {
    onMapClick(ev.latlng.lat, ev.latlng.lng);
  });

  function renderMarks(
    marks: FishingMark[],
    selectedId: string | null,
    showLabels: boolean
  ): void {
    marksLayer.clearLayers();
    for (const mark of marks) {
      const isSelected = mark.id === selectedId;
      const marker = L.marker([mark.lat, mark.lng], {
        icon: createMarkIcon(mark.category, isSelected),
        zIndexOffset: isSelected ? 500 : 0,
      });

      if (showLabels || isSelected) {
        marker.bindTooltip(mark.name, {
          permanent: true,
          direction: 'top',
          offset: [0, -14],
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
    const targetZoom = Math.max(map.getZoom(), 14);
    map.flyTo([mark.lat, mark.lng], targetZoom, { duration: 0.55 });
  }

  function renderBearing(
    origin: BearingPoint | null,
    dest: BearingPoint | null,
    result: BearingResult | null
  ): void {
    bearingLayer.clearLayers();
    if (origin) {
      L.circleMarker([origin.lat, origin.lng], {
        radius: 8,
        color: '#ffffff',
        weight: 3,
        fillColor: '#0284c7',
        fillOpacity: 1,
      })
        .bindTooltip(`Origen: ${origin.label}`, {
          permanent: true,
          direction: 'bottom',
          offset: [0, 8],
          className: 'bearing-tooltip',
        })
        .addTo(bearingLayer);
    }

    if (dest) {
      L.circleMarker([dest.lat, dest.lng], {
        radius: 8,
        color: '#ffffff',
        weight: 3,
        fillColor: '#dc2626',
        fillOpacity: 1,
      })
        .bindTooltip(`Destino: ${dest.label}`, {
          permanent: true,
          direction: 'bottom',
          offset: [0, 8],
          className: 'bearing-tooltip',
        })
        .addTo(bearingLayer);
    }

    if (origin && dest && result) {
      const latlngs: L.LatLngExpression[] = [
        [origin.lat, origin.lng],
        [dest.lat, dest.lng],
      ];
      L.polyline(latlngs, {
        color: '#facc15',
        weight: 4,
        dashArray: '8 8',
        opacity: 0.95,
      }).addTo(bearingLayer);

      const midLat = (origin.lat + dest.lat) / 2;
      const midLng = (origin.lng + dest.lng) / 2;
      L.marker([midLat, midLng], {
        interactive: false,
        icon: L.divIcon({
          className: 'bearing-badge-wrapper',
          html: `<div class="bearing-map-badge">${result.distanceNm.toFixed(2)} NM · ${formatBearing(result.bearingDeg)} ${result.cardinal}</div>`,
          iconSize: [160, 30],
          iconAnchor: [80, 15],
        }),
      }).addTo(bearingLayer);
    }
  }

  function clearBearing(): void {
    bearingLayer.clearLayers();
  }

  function invalidateSize(): void {
    map.invalidateSize();
  }

  return {
    map,
    renderMarks,
    focusMark,
    renderBearing,
    clearBearing,
    invalidateSize,
  };
}
