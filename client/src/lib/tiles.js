import L from 'leaflet';

// Map tiles: the OpenStreetMap street map, or Esri satellite photos with road and place names on top.
// Free for testing; before going live check Esri's terms or move to a paid provider (see the deploy reminder).
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
const esri = (path, extra) => L.tileLayer(ESRI + path + '/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, maxNativeZoom: 18, ...extra });

export const baseLayer = (sat) =>
  sat
    ? L.layerGroup([
        esri('World_Imagery', { attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' }),
        esri('Reference/World_Transportation'),
        esri('Reference/World_Boundaries_and_Places'),
      ])
    : L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' });
