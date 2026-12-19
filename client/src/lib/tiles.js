import L from 'leaflet';

// Map tiles: the OpenStreetMap street map, or Esri satellite photos with road and place names on top.
// Satellite: Esri has photos to zoom 18 everywhere in Ghana, and zoom 19 in the towns (Accra, Kumasi, Tamale...).
// - a sharp layer for zoom 19 sits on the zoom-18 one; where Esri has no zoom-19 photo, its tile is left
//   empty (blankTile=false makes the gap an error, not Esri's grey "no imagery" picture), so zoom 18 shows through
// - on phone and other sharp screens, the photos are fetched one zoom closer at half size, so they aren't blurry
// - VITE_ARCGIS_KEY: a free ArcGIS key, needed for a live business by Esri's terms; without it, the open (test) address
const KEY = import.meta.env.VITE_ARCGIS_KEY || '';
const ESRI = KEY ? 'https://ibasemaps-api.arcgis.com/arcgis/rest/services/' : 'https://server.arcgisonline.com/ArcGIS/rest/services/';
const TOKEN = KEY ? 'token=' + encodeURIComponent(KEY) : '';
const SHARP = typeof window !== 'undefined' && window.devicePixelRatio >= 1.5;
const EMPTY = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'; // a see-through pixel
export const MAX_ZOOM = 20; // the closest zoom: one step past the photos, slightly enlarged

const esri = (path, q, opts) => L.tileLayer(ESRI + path + '/MapServer/tile/{z}/{y}/{x}' + (q ? '?' + q : ''), { maxZoom: MAX_ZOOM, ...opts });
// photos: `native` is the closest zoom Esri has; sharp screens ask one zoom closer, at half size
const photos = (native, opts) =>
  esri('World_Imagery', [opts.q, TOKEN].filter(Boolean).join('&'), {
    tileSize: SHARP ? 128 : 256,
    zoomOffset: SHARP ? 1 : 0,
    maxNativeZoom: SHARP ? native - 1 : native,
    ...opts,
  });

export const baseLayer = (sat) =>
  sat
    ? L.layerGroup([
        photos(18, { attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' }),
        // zoom 19 where Esri has it (only loaded once that close)
        photos(19, { q: 'blankTile=false', minZoom: SHARP ? 18 : 19, errorTileUrl: EMPTY }),
        // road and place names stay normal size
        esri('Reference/World_Transportation', TOKEN, { maxNativeZoom: 18 }),
        esri('Reference/World_Boundaries_and_Places', TOKEN, { maxNativeZoom: 18 }),
      ])
    : L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: MAX_ZOOM, maxNativeZoom: 19, attribution: '© OpenStreetMap' });
