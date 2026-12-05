# Marcas Fisterra · Plotter Naval

Aplicación web ultra-ligera, rápida y **mobile-first** diseñada para visualizar, buscar, filtrar, medir rumbos y gestionar marcas de pesca para plotter naval en la costa de **Fisterra (Galicia)**.

Pensada para un uso sencillo desde el móvil o tablet en casa (tipografía legible, alto contraste, botones grandes de al menos `44px` y cero menús complejos).

---

## Stack Tecnológico

- **Frontend:** Vite + TypeScript puro (Vanilla TS) + CSS moderno (Variables CSS, Flexbox y Grid) + **Leaflet.js**.
- **Backend / BaaS:** Supabase (PostgreSQL + Row Level Security + Supabase Auth).
- **Despliegue:** Vercel (100% estático desde `dist/`, cero Serverless Functions).

---

## Fuentes Cartográficas Gratuitas

El mapa se centra por defecto en la zona de Fisterra (`42.90° N, 9.40° W`, zoom `12`) e incluye selector de capas:

### Capas Base
1. **Carta Náutica Oficial (IHM España - WMS):** `https://ideihm.covam.es/ihm-wms/wms` (capa `ENC`).
2. **Satélite (ESRI World Imagery):** Imágenes aéreas de costa y cabos.
3. **Mapa Claro (CartoDB Positron):** Mapa base minimalista de alto contraste.

### Capas Superpuestas (Overlays)
1. **OpenSeaMap:** `https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png` (boyas, faros, balizas).
2. **Batimetría EMODnet (WMS):** `https://ows.emodnet-bathymetry.eu/wms` (capa `emodnet:mean_atlas_land`, relieve submarino).

---

## Base de Datos y Políticas RLS (`public.fishing_marks`)

Tabla en Supabase:

| Columna | Tipo | Restricciones | Descripción |
| :--- | :--- | :--- | :--- |
| `id` | `uuid` | PK, `gen_random_uuid()` | Identificador único |
| `name` | `text` | `NOT NULL` | Nombre de la marca (ej. `DUMEDIO`) |
| `category` | `text` | `NOT NULL`, default `'general'` | `'casco'`, `'abadejo'`, `'piedra'`, `'general'` |
| `lat` | `float8` | `NOT NULL` | Latitud en grados decimales |
| `lng` | `float8` | `NOT NULL` | Longitud en grados decimales |
| `raw_lat` | `text` | `NOT NULL` | Formato plotter (`42° 54.500' N`) |
| `raw_lng` | `text` | `NOT NULL` | Formato plotter (`9° 24.260' W`) |
| `depth` | `int4` | nullable | Sonda en brazas |
| `notes` | `text` | nullable | Notas de marea, fondo o referencias |
| `created_at` | `timestamptz` | default `now()` | Fecha de creación |

**Seguridad (RLS):**
- RLS habilitado en `public.fishing_marks`.
- **Lectura pública (`SELECT`):** permitida para `anon` y `authenticated` (`USING (true)`).
- **Escritura (`INSERT`, `UPDATE`, `DELETE`):** restringida únicamente a usuarios autenticados (`TO authenticated`).

---

## Estrategia Cache-First y Ahorro de Planes Gratuitos

Para reducir al mínimo el consumo de egress, peticiones API y logs en Supabase y Vercel:

1. **Carga inicial cache-first:** Al abrir la app, lee las marcas desde `localStorage` (`marcas_fisterra_cache_v1`) junto con su marca temporal. Solo consulta Supabase automáticamente si la caché local está vacía.
2. **Cero peticiones redundantes:** Búsqueda por nombre, filtrado por categoría/sonda, cálculo de rumbos y exportación `.GPX` se ejecutan 100% en memoria.
3. **Sincronización manual:** El botón visible **«Sincronizar marcas»** fuerza una única consulta `SELECT` a Supabase y actualiza `localStorage`.
4. **Sin Realtime ni Polling:** No se abren WebSockets ni se realizan peticiones periódicas.
5. **Caché inmutable en Vercel:** `vercel.json` configura `Cache-Control: public, max-age=31536000, immutable` para `/assets/*`.

---

## Variables de Entorno

Crea un archivo `.env` en la raíz (ignorado por Git) basándote en `.env.example`:

```env
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-clave-publica-o-anon
```

---

## Funcionalidades Principales

- **Marcadores por categoría:** Colores e iconos diferenciados para *Casco*, *Abadejo*, *Piedra* y *General*, con etiquetas activables/desactivables.
- **Buscador y filtros rápidos:** Búsqueda instantánea por nombre y píldoras por categoría y rango de sonda.
- **Tarjeta de detalle:** Coordenadas en formato plotter y decimal, sonda, distancia/rumbo desde el Puerto de Fisterra y botón **«Copiar coordenadas»**.
- **Herramienta de Rumbo y Distancia:** Calcula distancia en millas náuticas (`NM`) y rumbo verdadero (`000°–360°`) usando por defecto el **Puerto de Fisterra** (`42.9083, -9.2611`) o cualquier punto del mapa.
- **Exportación `.GPX`:** Descarga las marcas filtradas en formato GPX 1.1 estándar compatible con plotters Garmin, Furuno, Lowrance y Simrad.
- **Modo Edición (Supabase Auth):** Botón discreto de candado para iniciar sesión y añadir, editar, borrar o importar bloques masivos con formato de plotter (ej. `42° - 57' - 070'' N`).

---

## Desarrollo Local y Despliegue

```bash
# Instalar dependencias
npm install

# Arrancar servidor de desarrollo
npm run dev

# Verificar tipos y compilar versión estática en dist/
npm run build

# Previsualizar el build de producción
npm run preview
```

Para desplegar en Vercel, configura las variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` en el proyecto de Vercel y usa el preset de **Vite** (directorio de salida `dist`).
