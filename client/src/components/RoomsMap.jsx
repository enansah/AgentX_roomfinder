import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { TYPE_COLOR } from '../lib/rooms.js';
import { REGION_MID, isShut } from '../lib/find.js';
import { MAX_ZOOM, baseLayer } from '../lib/tiles.js';

const GHANA = [
  [4.6, -3.3],
  [11.2, 1.25],
];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Find a room map on OpenStreetMap: region bubbles for all of Ghana, price tags inside a region,
// and the road route when the tenant asks for directions.
export default function RoomsMap({ rooms, all, region, area, selId, onRegion, onPick, onTap, route, me, sat, dark, found, fit }) {
  const box = useRef(null);
  const map = useRef(null);
  const base = useRef(null); // the tiles: street map or satellite
  const layer = useRef(null);
  const routeLayer = useRef(null);
  const foundPin = useRef(null); // the searched place's pin
  const cb = useRef({});
  cb.current = { onRegion, onPick, onTap };

  // create the map once
  useEffect(() => {
    const m = L.map(box.current, { zoomControl: false, attributionControl: true, minZoom: 6, maxZoom: MAX_ZOOM, zoomSnap: 0.25 });
    m.fitBounds(GHANA);
    L.control.zoom({ position: 'bottomright' }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    routeLayer.current = L.layerGroup().addTo(m);
    m.on('click', () => cb.current.onTap?.());
    map.current = m;
    // the box changes size with the side list on PCs
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    return () => {
      ro.disconnect();
      m.remove();
    };
  }, []);

  // the map style: street map or satellite (dark mode doesn't flip satellite photos)
  useEffect(() => {
    base.current?.remove();
    base.current = baseLayer(sat).addTo(map.current);
    box.current.classList.toggle('sat', !!sat);
  }, [sat]);

  // the map's light or dark look (the app's theme, or the sun/moon button)
  useEffect(() => void box.current.classList.toggle('mdark', !!dark), [dark]);

  // move to the chosen region or area (or all of Ghana)
  useEffect(() => {
    const m = map.current;
    if (!region) return void m.flyToBounds(GHANA, { duration: 0.6 });
    const pts = all.filter((r) => r.region === region && (!area || r.area === area)).map((r) => [r.lat, r.lng]);
    if (pts.length) m.flyToBounds(L.latLngBounds(pts).pad(0.15), { maxZoom: area ? 16 : 14, duration: 0.6 });
    else m.flyTo(REGION_MID[region], 10, { duration: 0.6 });
  }, [region, area, fit]); // eslint-disable-line react-hooks/exhaustive-deps

  // a pin on the place that was searched for, with its name (like a search on a maps app); price tags stay on top
  useEffect(() => {
    foundPin.current?.remove();
    foundPin.current = null;
    if (!found) return;
    const icon = L.divIcon({
      className: 'fmk',
      iconSize: [0, 0],
      html: `<span class="fpin"><svg viewBox="0 0 24 34" aria-hidden="true"><path d="M12 0C5.4 0 0 5.3 0 11.9 0 20.6 12 34 12 34s12-13.4 12-22.1C24 5.3 18.6 0 12 0z"/><circle cx="12" cy="12" r="4.6"/></svg><b>${esc(found.label)}</b></span>`,
    });
    foundPin.current = L.marker(found.at, { icon, keyboard: false, interactive: false, zIndexOffset: -1000 }).addTo(map.current);
  }, [found]);

  // bubbles or price tags
  useEffect(() => {
    const g = layer.current;
    g.clearLayers();
    if (!region) {
      for (const [name, mid] of Object.entries(REGION_MID)) {
        const count = rooms.filter((r) => r.region === name).length;
        if (!count) continue;
        const size = 40 + Math.min(count, 20) * 1.6;
        const short = name.replace('Greater ', '');
        const icon = L.divIcon({
          className: 'fmk',
          iconSize: [0, 0],
          html: `<span class="bubble" style="width:${size}px;height:${size}px"><b>${count}</b><small>${esc(short)}</small></span>`,
        });
        L.marker(mid, { icon, title: `${name}: ${count} rooms`, riseOnHover: true })
          .on('click', (e) => {
            L.DomEvent.stopPropagation(e);
            cb.current.onRegion?.(name);
          })
          .addTo(g);
      }
      return;
    }
    for (const r of rooms) {
      const shut = isShut(r);
      const cls = 'pin' + (String(r.id) === String(selId) ? ' sel' : '') + (shut ? ' taken' : '');
      const label = (r.boosted ? '★ ' : '') + (shut ? 'Taken' : '₵' + r.price);
      const icon = L.divIcon({ className: 'fmk', iconSize: [0, 0], html: `<span class="${cls}" style="background:${TYPE_COLOR[r.type]}">${esc(label)}</span>` });
      L.marker([r.lat, r.lng], { icon, title: `${r.type}, GH₵${r.price.toLocaleString('en-GB')} a month, ${r.area}`, zIndexOffset: String(r.id) === String(selId) ? 1000 : 0 })
        .on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          cb.current.onPick?.(r.id);
        })
        .addTo(g);
    }
  }, [rooms, region, selId]);

  // the road route and "you are here"
  useEffect(() => {
    const g = routeLayer.current;
    g.clearLayers();
    if (me) L.marker(me, { icon: L.divIcon({ className: 'fmk', iconSize: [0, 0], html: '<span class="fme"></span>' }), keyboard: false, interactive: false }).addTo(g);
    if (route?.line?.length) {
      L.polyline(route.line, { color: '#ffffff', weight: 9, opacity: 0.9 }).addTo(g);
      const line = L.polyline(route.line, { color: '#f08a24', weight: 5 }).addTo(g);
      map.current.flyToBounds(line.getBounds().pad(0.2), { duration: 0.6 });
    } else if (me && !route) {
      map.current.flyTo(me, 15, { duration: 0.6 });
    }
  }, [route, me]);

  return <div ref={box} className="fmap" role="region" aria-label="Map of rooms" />;
}
