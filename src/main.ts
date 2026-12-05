import 'leaflet/dist/leaflet.css';
import './styles/main.css';

import type { Session } from '@supabase/supabase-js';
import {
  CATEGORY_META,
  type BearingPoint,
  type DepthFilter,
  type FishingMark,
  type FishingMarkInput,
  type MarkCategory,
} from './types';
import {
  formatSyncTimestamp,
  readMarksCache,
  writeMarksCache,
} from './lib/cache';
import {
  createMark,
  createMarksBatch,
  deleteMark,
  fetchAllMarks,
  getCurrentSession,
  onAuthChange,
  signIn,
  signOut,
  updateMark,
} from './lib/supabase';
import { parseBulkImport, parsePlotterCoord } from './lib/coordinates';
import {
  calculateBearingAndDistance,
  FISTERRA_PORT,
  formatBearing,
} from './lib/navigation';
import { downloadGpx } from './lib/gpx';
import { initNauticalMap, type MapController } from './lib/map';

interface AppState {
  allMarks: FishingMark[];
  filteredMarks: FishingMark[];
  lastSyncAt: number | null;
  searchQuery: string;
  categoryFilter: MarkCategory | 'all';
  depthFilter: DepthFilter;
  showLabels: boolean;
  selectedMarkId: string | null;
  session: Session | null;
  bearingActive: boolean;
  pickingOrigin: boolean;
  bearingOrigin: BearingPoint;
  bearingDest: BearingPoint | null;
  bulkParsed: FishingMarkInput[];
}

const state: AppState = {
  allMarks: [],
  filteredMarks: [],
  lastSyncAt: null,
  searchQuery: '',
  categoryFilter: 'all',
  depthFilter: 'all',
  showLabels: true,
  selectedMarkId: null,
  session: null,
  bearingActive: false,
  pickingOrigin: false,
  bearingOrigin: { ...FISTERRA_PORT },
  bearingDest: null,
  bulkParsed: [],
};

let mapCtrl: MapController;
let toastTimer: number | undefined;

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

function showToast(message: string): void {
  const toast = $<HTMLDivElement>('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.classList.add('hidden');
  }, 3000);
}

function applyFilters(): void {
  const q = state.searchQuery.trim().toLowerCase();

  state.filteredMarks = state.allMarks.filter((mark) => {
    if (state.categoryFilter !== 'all' && mark.category !== state.categoryFilter) {
      return false;
    }
    if (q) {
      const haystack = `${mark.name} ${mark.notes ?? ''}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    switch (state.depthFilter) {
      case 'shallow':
        return mark.depth !== null && mark.depth < 80;
      case 'mid':
        return mark.depth !== null && mark.depth >= 80 && mark.depth <= 85;
      case 'deep':
        return mark.depth !== null && mark.depth > 85;
      case 'unknown':
        return mark.depth === null;
      default:
        return true;
    }
  });

  renderList();
  mapCtrl.renderMarks(state.filteredMarks, state.selectedMarkId, state.showLabels);
}

function renderList(): void {
  const listEl = $<HTMLUListElement>('marks-list');
  const countEl = $<HTMLSpanElement>('marks-count');
  const summaryEl = $<HTMLSpanElement>('sheet-summary');

  const count = state.filteredMarks.length;
  const total = state.allMarks.length;
  countEl.textContent =
    count === total ? `${count} marcas` : `${count} de ${total} marcas`;
  summaryEl.textContent = `Ver marcas (${count})`;

  listEl.innerHTML = '';

  if (count === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty-state';
    empty.textContent =
      total === 0
        ? 'No hay marcas cargadas. Pulsa "Sincronizar marcas".'
        : 'Ninguna marca coincide con los filtros actuales.';
    listEl.appendChild(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const mark of state.filteredMarks) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
      mark.id === state.selectedMarkId
        ? 'mark-item-btn is-selected'
        : 'mark-item-btn';

    const main = document.createElement('div');
    main.className = 'mark-item-main';

    const title = document.createElement('span');
    title.className = 'mark-item-name';
    title.textContent = mark.name;

    const coords = document.createElement('span');
    coords.className = 'mark-item-coords';
    coords.textContent = `${mark.raw_lat} · ${mark.raw_lng}`;

    main.append(title, coords);

    const right = document.createElement('div');
    right.className = 'mark-item-right';

    const badge = document.createElement('span');
    badge.className = `cat-badge cat-${mark.category}`;
    badge.textContent = CATEGORY_META[mark.category]?.shortLabel ?? mark.category;

    const depth = document.createElement('span');
    depth.className = 'depth-pill';
    depth.textContent = mark.depth !== null ? `${mark.depth} br` : 'Sonda —';

    right.append(badge, depth);
    btn.append(main, right);
    btn.addEventListener('click', () => {
      selectMark(mark, true);
      closeMobileSheet();
    });

    li.appendChild(btn);
    fragment.appendChild(li);
  }
  listEl.appendChild(fragment);
}

function selectMark(mark: FishingMark, centerMap: boolean): void {
  state.selectedMarkId = mark.id;
  if (centerMap) {
    mapCtrl.focusMark(mark);
  }

  if (state.bearingActive && !state.pickingOrigin) {
    state.bearingDest = { lat: mark.lat, lng: mark.lng, label: mark.name };
    updateBearingDisplay();
  }

  renderDetailCard(mark);
  renderList();
  mapCtrl.renderMarks(state.filteredMarks, state.selectedMarkId, state.showLabels);
}

function renderDetailCard(mark: FishingMark): void {
  const card = $<HTMLElement>('detail-card');
  const badge = $<HTMLSpanElement>('detail-category-badge');
  const nameEl = $<HTMLHeadingElement>('detail-name');
  const rawEl = $<HTMLDivElement>('detail-raw-coords');
  const decEl = $<HTMLDivElement>('detail-dec-coords');
  const depthEl = $<HTMLElement>('detail-depth');
  const portEl = $<HTMLElement>('detail-from-port');
  const notesEl = $<HTMLParagraphElement>('detail-notes');
  const adminEl = $<HTMLDivElement>('detail-admin-actions');

  const meta = CATEGORY_META[mark.category] ?? CATEGORY_META.general;
  badge.className = `cat-badge cat-${mark.category}`;
  badge.textContent = meta.label;
  nameEl.textContent = mark.name;
  rawEl.textContent = `${mark.raw_lat} / ${mark.raw_lng}`;
  decEl.textContent = `${mark.lat.toFixed(6)}, ${mark.lng.toFixed(6)}`;
  depthEl.textContent = mark.depth !== null ? `${mark.depth} brazas` : 'No registrada';

  const fromPort = calculateBearingAndDistance(
    FISTERRA_PORT.lat,
    FISTERRA_PORT.lng,
    mark.lat,
    mark.lng
  );
  portEl.textContent = `${fromPort.distanceNm.toFixed(2)} NM · ${formatBearing(fromPort.bearingDeg)}`;

  if (mark.notes) {
    notesEl.textContent = mark.notes;
    notesEl.classList.remove('hidden');
  } else {
    notesEl.classList.add('hidden');
  }

  adminEl.classList.toggle('hidden', !state.session);
  card.classList.remove('hidden');
}

function closeDetailCard(): void {
  state.selectedMarkId = null;
  $<HTMLElement>('detail-card').classList.add('hidden');
  renderList();
  mapCtrl.renderMarks(state.filteredMarks, null, state.showLabels);
}

function updateBearingDisplay(): void {
  const panel = $<HTMLDivElement>('bearing-panel');
  const originText = $<HTMLSpanElement>('bearing-origin-text');
  const destText = $<HTMLSpanElement>('bearing-dest-text');
  const metrics = $<HTMLDivElement>('bearing-metrics');
  const distEl = $<HTMLElement>('bearing-distance');
  const courseEl = $<HTMLElement>('bearing-course');
  const pickOriginBtn = $<HTMLButtonElement>('btn-pick-origin');
  const hintEl = $<HTMLParagraphElement>('bearing-hint');

  panel.classList.toggle('hidden', !state.bearingActive);
  $<HTMLButtonElement>('btn-bearing').setAttribute(
    'aria-pressed',
    String(state.bearingActive)
  );
  pickOriginBtn.classList.toggle('is-active', state.pickingOrigin);

  if (!state.bearingActive) {
    mapCtrl.clearBearing();
    return;
  }

  hintEl.textContent = state.pickingOrigin
    ? 'Toca cualquier punto del mapa para fijar el nuevo ORIGEN.'
    : 'Toca una marca o un punto del mapa para medir rumbo y distancia.';

  originText.textContent = state.bearingOrigin.label;
  destText.textContent = state.bearingDest
    ? state.bearingDest.label
    : 'Sin seleccionar';

  if (state.bearingDest) {
    const res = calculateBearingAndDistance(
      state.bearingOrigin.lat,
      state.bearingOrigin.lng,
      state.bearingDest.lat,
      state.bearingDest.lng
    );
    distEl.textContent = `${res.distanceNm.toFixed(2)} NM`;
    courseEl.textContent = `${formatBearing(res.bearingDeg)} ${res.cardinal}`;
    metrics.classList.remove('hidden');
    mapCtrl.renderBearing(state.bearingOrigin, state.bearingDest, res);
  } else {
    metrics.classList.add('hidden');
    mapCtrl.renderBearing(state.bearingOrigin, null, null);
  }
}

function updateSyncStatus(): void {
  $<HTMLSpanElement>('sync-status').textContent =
    `Act: ${formatSyncTimestamp(state.lastSyncAt)}`;
}

async function syncMarksFromSupabase(silent = false): Promise<void> {
  const syncBtn = $<HTMLButtonElement>('btn-sync');
  syncBtn.disabled = true;
  syncBtn.classList.add('is-spinning');

  try {
    const marks = await fetchAllMarks();
    const cached = writeMarksCache(marks);
    state.allMarks = cached.marks;
    state.lastSyncAt = cached.updatedAt;
    updateSyncStatus();
    applyFilters();

    if (state.selectedMarkId) {
      const updatedSelected = state.allMarks.find(
        (m) => m.id === state.selectedMarkId
      );
      if (updatedSelected) renderDetailCard(updatedSelected);
      else closeDetailCard();
    }

    if (!silent) {
      showToast(`Sincronizadas ${marks.length} marcas.`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error de sincronización';
    showToast(msg);
  } finally {
    syncBtn.disabled = false;
    syncBtn.classList.remove('is-spinning');
  }
}

function updateAuthUI(session: Session | null): void {
  state.session = session;
  const lockBtn = $<HTMLButtonElement>('btn-auth');
  const lockIcon = $<HTMLSpanElement>('lock-icon');
  const authToolbar = $<HTMLDivElement>('auth-toolbar');

  const isAuth = Boolean(session);
  lockBtn.classList.toggle('is-unlocked', isAuth);
  lockIcon.textContent = isAuth ? '🔓' : '🔒';
  lockBtn.title = isAuth ? 'Sesión iniciada' : 'Iniciar sesión para editar';
  authToolbar.classList.toggle('hidden', !isAuth);

  if (state.selectedMarkId) {
    const mark = state.allMarks.find((m) => m.id === state.selectedMarkId);
    if (mark) renderDetailCard(mark);
  }
  window.setTimeout(() => mapCtrl?.invalidateSize(), 60);
}

function openModal(id: string): void {
  $<HTMLDivElement>(id).classList.remove('hidden');
}

function closeModal(id: string): void {
  $<HTMLDivElement>(id).classList.add('hidden');
}

function closeMobileSheet(): void {
  $<HTMLElement>('marks-panel').classList.remove('is-open');
}

function togglePanel(): void {
  const panel = $<HTMLElement>('marks-panel');
  if (window.innerWidth >= 900) {
    panel.classList.toggle('is-collapsed');
    window.setTimeout(() => mapCtrl.invalidateSize(), 220);
  } else {
    panel.classList.toggle('is-open');
  }
}

function openMarkEditor(mark?: FishingMark): void {
  $<HTMLHeadingElement>('modal-mark-title').textContent = mark
    ? `Editar: ${mark.name}`
    : 'Añadir nueva marca';
  $<HTMLInputElement>('mark-id').value = mark?.id ?? '';
  $<HTMLInputElement>('mark-name').value = mark?.name ?? '';
  $<HTMLSelectElement>('mark-category').value = mark?.category ?? 'casco';
  $<HTMLInputElement>('mark-depth').value =
    mark?.depth !== null && mark?.depth !== undefined ? String(mark.depth) : '';
  $<HTMLInputElement>('mark-lat').value = mark?.raw_lat ?? '';
  $<HTMLInputElement>('mark-lng').value = mark?.raw_lng ?? '';
  $<HTMLTextAreaElement>('mark-notes').value = mark?.notes ?? '';
  $<HTMLParagraphElement>('mark-error').classList.add('hidden');
  openModal('modal-mark');
}

async function copySelectedCoords(): Promise<void> {
  const mark = state.allMarks.find((m) => m.id === state.selectedMarkId);
  if (!mark) return;
  const text = `${mark.name}: ${mark.raw_lat} / ${mark.raw_lng} (${mark.lat.toFixed(6)}, ${mark.lng.toFixed(6)})`;

  try {
    await navigator.clipboard.writeText(text);
    showToast('Coordenadas copiadas al portapapeles.');
  } catch {
    const tmp = document.createElement('textarea');
    tmp.value = text;
    document.body.appendChild(tmp);
    tmp.select();
    document.execCommand('copy');
    document.body.removeChild(tmp);
    showToast('Coordenadas copiadas.');
  }
}

function refreshBulkPreview(): void {
  const rawText = $<HTMLTextAreaElement>('bulk-textarea').value;
  const defaultCat = $<HTMLSelectElement>('bulk-default-category')
    .value as MarkCategory;
  const previewEl = $<HTMLDivElement>('bulk-preview');
  const submitBtn = $<HTMLButtonElement>('btn-bulk-submit');

  if (!rawText.trim()) {
    state.bulkParsed = [];
    previewEl.textContent = 'Pega líneas arriba para ver la vista previa.';
    submitBtn.disabled = true;
    return;
  }

  const { valid, errors } = parseBulkImport(rawText, defaultCat);
  state.bulkParsed = valid;
  submitBtn.disabled = valid.length === 0;

  previewEl.innerHTML = '';
  const summary = document.createElement('div');
  summary.innerHTML = `<strong>${valid.length}</strong> marcas válidas listas para importar.`;
  previewEl.appendChild(summary);

  if (valid.length > 0) {
    const sample = document.createElement('div');
    sample.style.marginTop = '4px';
    sample.textContent = valid
      .slice(0, 3)
      .map(
        (m) =>
          `${m.name} (${m.category}) → ${m.lat.toFixed(5)}, ${m.lng.toFixed(5)}`
      )
      .join(' · ');
    previewEl.appendChild(sample);
  }

  if (errors.length > 0) {
    const ul = document.createElement('ul');
    ul.className = 'bulk-errors';
    for (const err of errors) {
      const li = document.createElement('li');
      li.textContent = `Línea ${err.line}: ${err.reason}`;
      ul.appendChild(li);
    }
    previewEl.appendChild(ul);
  }
}

function wireEvents(): void {
  $<HTMLButtonElement>('btn-toggle-panel').addEventListener('click', togglePanel);
  $<HTMLButtonElement>('sheet-handle').addEventListener('click', togglePanel);

  $<HTMLButtonElement>('btn-sync').addEventListener('click', () => {
    void syncMarksFromSupabase(false);
  });

  // Search
  const searchInput = $<HTMLInputElement>('search-input');
  const clearSearchBtn = $<HTMLButtonElement>('btn-clear-search');
  searchInput.addEventListener('input', () => {
    state.searchQuery = searchInput.value;
    clearSearchBtn.classList.toggle('hidden', !state.searchQuery);
    applyFilters();
  });
  clearSearchBtn.addEventListener('click', () => {
    searchInput.value = '';
    state.searchQuery = '';
    clearSearchBtn.classList.add('hidden');
    applyFilters();
  });

  // Category pills
  document.querySelectorAll<HTMLButtonElement>('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document
        .querySelectorAll('[data-cat]')
        .forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      state.categoryFilter = (btn.dataset.cat ?? 'all') as MarkCategory | 'all';
      applyFilters();
    });
  });

  // Depth pills
  document.querySelectorAll<HTMLButtonElement>('[data-depth]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document
        .querySelectorAll('[data-depth]')
        .forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      state.depthFilter = (btn.dataset.depth ?? 'all') as DepthFilter;
      applyFilters();
    });
  });

  // Toggle labels
  const toggleLabels = $<HTMLInputElement>('toggle-labels');
  toggleLabels.addEventListener('change', () => {
    state.showLabels = toggleLabels.checked;
    mapCtrl.renderMarks(state.filteredMarks, state.selectedMarkId, state.showLabels);
  });

  // GPX Export
  $<HTMLButtonElement>('btn-gpx').addEventListener('click', () => {
    if (state.filteredMarks.length === 0) {
      showToast('No hay marcas visibles para exportar.');
      return;
    }
    downloadGpx(state.filteredMarks);
    showToast(`Descargado GPX con ${state.filteredMarks.length} marcas.`);
  });

  // Bearing tool
  $<HTMLButtonElement>('btn-bearing').addEventListener('click', () => {
    state.bearingActive = !state.bearingActive;
    state.pickingOrigin = false;
    updateBearingDisplay();
  });
  $<HTMLButtonElement>('btn-close-bearing').addEventListener('click', () => {
    state.bearingActive = false;
    state.pickingOrigin = false;
    updateBearingDisplay();
  });
  $<HTMLButtonElement>('btn-pick-origin').addEventListener('click', () => {
    state.pickingOrigin = !state.pickingOrigin;
    updateBearingDisplay();
  });
  $<HTMLButtonElement>('btn-origin-port').addEventListener('click', () => {
    state.pickingOrigin = false;
    state.bearingOrigin = { ...FISTERRA_PORT };
    updateBearingDisplay();
  });
  $<HTMLButtonElement>('btn-clear-bearing').addEventListener('click', () => {
    state.bearingDest = null;
    state.pickingOrigin = false;
    updateBearingDisplay();
  });

  // Detail card
  $<HTMLButtonElement>('btn-close-detail').addEventListener(
    'click',
    closeDetailCard
  );
  $<HTMLButtonElement>('btn-copy-coords').addEventListener('click', () => {
    void copySelectedCoords();
  });
  $<HTMLButtonElement>('btn-bearing-to-mark').addEventListener('click', () => {
    const mark = state.allMarks.find((m) => m.id === state.selectedMarkId);
    if (!mark) return;
    state.bearingActive = true;
    state.pickingOrigin = false;
    state.bearingDest = { lat: mark.lat, lng: mark.lng, label: mark.name };
    updateBearingDisplay();
  });

  // Auth & Admin
  $<HTMLButtonElement>('btn-auth').addEventListener('click', () => {
    if (state.session) {
      showToast(`Conectado como ${state.session.user.email ?? 'patrón'}`);
      return;
    }
    $<HTMLParagraphElement>('auth-error').classList.add('hidden');
    openModal('modal-auth');
  });

  $<HTMLButtonElement>('btn-logout').addEventListener('click', async () => {
    try {
      await signOut();
      showToast('Sesión cerrada.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al cerrar sesión');
    }
  });

  $<HTMLFormElement>('form-auth').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const email = $<HTMLInputElement>('auth-email').value.trim();
    const password = $<HTMLInputElement>('auth-password').value;
    const errEl = $<HTMLParagraphElement>('auth-error');
    const submitBtn = $<HTMLButtonElement>('btn-auth-submit');

    errEl.classList.add('hidden');
    submitBtn.disabled = true;

    try {
      await signIn(email, password);
      closeModal('modal-auth');
      $<HTMLFormElement>('form-auth').reset();
      showToast('Modo edición activado.');
    } catch (err) {
      errEl.textContent =
        err instanceof Error ? err.message : 'No se pudo iniciar sesión.';
      errEl.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
    }
  });

  // Add / Edit / Delete
  $<HTMLButtonElement>('btn-add-mark').addEventListener('click', () => {
    openMarkEditor();
  });

  $<HTMLButtonElement>('btn-edit-mark').addEventListener('click', () => {
    const mark = state.allMarks.find((m) => m.id === state.selectedMarkId);
    if (mark) openMarkEditor(mark);
  });

  $<HTMLButtonElement>('btn-delete-mark').addEventListener('click', async () => {
    const mark = state.allMarks.find((m) => m.id === state.selectedMarkId);
    if (!mark) return;
    if (!window.confirm(`¿Seguro que quieres borrar la marca "${mark.name}"?`)) {
      return;
    }
    try {
      await deleteMark(mark.id);
      closeDetailCard();
      await syncMarksFromSupabase(true);
      showToast(`Marca "${mark.name}" eliminada.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo borrar.');
    }
  });

  $<HTMLFormElement>('form-mark').addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const errEl = $<HTMLParagraphElement>('mark-error');
    const submitBtn = $<HTMLButtonElement>('btn-mark-submit');
    errEl.classList.add('hidden');

    try {
      const id = $<HTMLInputElement>('mark-id').value;
      const name = $<HTMLInputElement>('mark-name').value.trim();
      const category = $<HTMLSelectElement>('mark-category')
        .value as MarkCategory;
      const depthStr = $<HTMLInputElement>('mark-depth').value.trim();
      const latParsed = parsePlotterCoord(
        $<HTMLInputElement>('mark-lat').value,
        'lat'
      );
      const lngParsed = parsePlotterCoord(
        $<HTMLInputElement>('mark-lng').value,
        'lng'
      );
      const notesRaw = $<HTMLTextAreaElement>('mark-notes').value.trim();

      if (!name) throw new Error('El nombre es obligatorio.');

      const payload: FishingMarkInput = {
        name,
        category,
        lat: latParsed.decimal,
        lng: lngParsed.decimal,
        raw_lat: latParsed.formatted,
        raw_lng: lngParsed.formatted,
        depth: depthStr ? Number(depthStr) : null,
        notes: notesRaw || null,
      };

      submitBtn.disabled = true;
      const saved = id
        ? await updateMark(id, payload)
        : await createMark(payload);

      closeModal('modal-mark');
      await syncMarksFromSupabase(true);
      selectMark(saved, true);
      showToast(id ? 'Marca actualizada.' : 'Marca añadida.');
    } catch (err) {
      errEl.textContent =
        err instanceof Error ? err.message : 'Error al guardar la marca.';
      errEl.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
    }
  });

  // Bulk import
  $<HTMLButtonElement>('btn-bulk-import').addEventListener('click', () => {
    $<HTMLTextAreaElement>('bulk-textarea').value = '';
    $<HTMLParagraphElement>('bulk-error').classList.add('hidden');
    refreshBulkPreview();
    openModal('modal-bulk');
  });

  $<HTMLTextAreaElement>('bulk-textarea').addEventListener(
    'input',
    refreshBulkPreview
  );
  $<HTMLSelectElement>('bulk-default-category').addEventListener(
    'change',
    refreshBulkPreview
  );

  $<HTMLButtonElement>('btn-bulk-submit').addEventListener('click', async () => {
    if (state.bulkParsed.length === 0) return;
    const btn = $<HTMLButtonElement>('btn-bulk-submit');
    const errEl = $<HTMLParagraphElement>('bulk-error');
    errEl.classList.add('hidden');
    btn.disabled = true;

    try {
      const created = await createMarksBatch(state.bulkParsed);
      closeModal('modal-bulk');
      await syncMarksFromSupabase(true);
      showToast(`Importadas ${created.length} marcas.`);
    } catch (err) {
      errEl.textContent =
        err instanceof Error ? err.message : 'Error al importar.';
      errEl.classList.remove('hidden');
    } finally {
      btn.disabled = false;
    }
  });

  // Modal close buttons
  document.querySelectorAll<HTMLElement>('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.close;
      if (id) closeModal(id);
    });
  });

  // Close modals on backdrop click
  document.querySelectorAll<HTMLElement>('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) {
        backdrop.classList.add('hidden');
      }
    });
  });
}

async function bootstrap(): Promise<void> {
  mapCtrl = initNauticalMap(
    'map',
    (mark) => {
      selectMark(mark, false);
    },
    (lat, lng) => {
      if (!state.bearingActive) return;
      if (state.pickingOrigin) {
        state.bearingOrigin = {
          lat,
          lng,
          label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        };
        state.pickingOrigin = false;
      } else {
        state.bearingDest = {
          lat,
          lng,
          label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        };
      }
      updateBearingDisplay();
    }
  );

  wireEvents();

  // Auth listener (no polling)
  updateAuthUI(await getCurrentSession());
  onAuthChange(updateAuthUI);

  // Cache-first strategy: load from localStorage immediately; fetch once only if empty
  const cached = readMarksCache();
  if (cached && cached.marks.length > 0) {
    state.allMarks = cached.marks;
    state.lastSyncAt = cached.updatedAt;
    updateSyncStatus();
    applyFilters();
  } else {
    await syncMarksFromSupabase(true);
  }
}

void bootstrap();
