import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const GHANA = [
  [4.6, -3.3],
  [11.2, 1.25],
];
// regional capitals: a bubble holding several schools is named after the nearest one
const CAPITALS = [
  ['Accra', 5.6037, -0.187],
  ['Kumasi', 6.6885, -1.6244],
  ['Cape Coast', 5.1053, -1.2466],
  ['Takoradi', 4.9016, -1.7831],
  ['Koforidua', 6.0941, -0.2591],
  ['Ho', 6.6008, 0.4713],
  ['Tamale', 9.4075, -0.8533],
  ['Sunyani', 7.3349, -2.3123],
  ['Wa', 10.0601, -2.5099],
  ['Bolgatanga', 10.7856, -0.8514],
  ['Techiman', 7.5833, -1.9333],
  ['Goaso', 6.8036, -2.5172],
  ['Dambai', 8.0662, 0.1795],
  ['Nalerigu', 10.5273, -0.3698],
  ['Damongo', 9.0831, -1.8188],
  ['Sefwi Wiawso', 6.2058, -2.4894],
];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const mark = (html) => L.divIcon({ className: 'hs-mk', iconSize: [0, 0], html });

// Find a hostel map on OpenStreetMap: campus bubbles for all of Ghana; inside a campus, AGENTX hostels as
// coloured price pins and hostels not on AGENTX yet as grey dots (with their buildings once one is picked).
export default function HsMap({ camps, zoomed, fitPts, pins, ghosts, blds, tags, onCampus, onPin, onGhost, onTap }) {
  const box = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  const first = useRef(true);
  const cb = useRef({});
  cb.current = { onCampus, onPin, onGhost, onTap };
  const data = useRef({});
  data.current = { camps, zoomed, pins, ghosts, blds, tags };

  // draw every marker for what is showing now
  const draw = () => {
    const m = map.current,
      g = layer.current;
    if (!m) return;
    const { camps, zoomed, pins, ghosts, blds, tags } = data.current;
    g.clearLayers();
    const click = (fn) => (e) => {
      L.DomEvent.stopPropagation(e);
      fn();
    };
    if (!zoomed) {
      // campuses close together on screen share one bubble (Accra, Kumasi, Cape Coast ...)
      const groups = [];
      for (const c of camps) {
        const p = m.latLngToContainerPoint([c.lat, c.lng]);
        const hit = groups.find((x) => Math.hypot(x.p.x - p.x, x.p.y - p.y) < 44);
        if (hit) {
          hit.items.push(c);
          hit.p = L.point((hit.p.x * (hit.items.length - 1) + p.x) / hit.items.length, (hit.p.y * (hit.items.length - 1) + p.y) / hit.items.length);
        } else groups.push({ p, items: [c] });
      }
      for (const x of groups) {
        const n = new Set(x.items.flatMap((c) => c.ids)).size,
          one = x.items.length === 1;
        const at = m.containerPointToLatLng(x.p);
        const short = one
          ? x.items[0].short
          : CAPITALS.reduce((b, c) => (Math.hypot(c[1] - at.lat, c[2] - at.lng) < Math.hypot(b[1] - at.lat, b[2] - at.lng) ? c : b))[0];
        const size = Math.min(74, 38 + n * 5);
        L.marker(at, {
          icon: mark(`<span class="hs-bub" style="width:${size}px;height:${size}px"><b>${n}</b><small>${esc(short)}</small></span>`),
          title: (one ? x.items[0].name : x.items.map((c) => c.short).join(', ')) + ': ' + n + (n === 1 ? ' hostel' : ' hostels'),
          riseOnHover: true,
        })
          .on(
            'click',
            click(() =>
              cb.current.onCampus?.(
                x.items.map((c) => c.name),
                m.getZoom(),
              ),
            ),
          )
          .addTo(g);
      }
      return;
    }
    for (const t of tags)
      L.marker([t.lat, t.lng], { icon: mark(`<span class="hs-ctag">${esc(t.label)}</span>`), interactive: false, keyboard: false }).addTo(g);
    for (const b of blds) L.marker([b[1], b[2]], { icon: mark('<span class="hs-gbld"></span>'), title: b[0], interactive: false, keyboard: false }).addTo(g);
    for (const x of ghosts)
      L.marker([x.lat, x.lng], { icon: mark(`<span class="hs-gpin${x.sel ? ' sel' : ''}"></span>`), title: x.aria, zIndexOffset: x.sel ? 900 : 0 })
        .on(
          'click',
          click(() => cb.current.onGhost?.(x.id)),
        )
        .addTo(g);
    for (const x of pins)
      L.marker([x.lat, x.lng], {
        icon: mark(`<span class="hs-pin${x.sel ? ' sel' : ''}" style="background:${esc(x.color)}">${esc(x.label)}</span>`),
        title: x.aria,
        zIndexOffset: x.sel ? 1000 : 500,
      })
        .on(
          'click',
          click(() => cb.current.onPin?.(x.id)),
        )
        .addTo(g);
  };

  // create the map once
  useEffect(() => {
    const m = L.map(box.current, { zoomControl: false, attributionControl: true, minZoom: 6, maxZoom: 19, zoomSnap: 0.25 });
    m.fitBounds(GHANA);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    L.control.zoom({ position: 'bottomleft' }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    m.on('click', () => cb.current.onTap?.());
    // bubbles regroup as the map zooms
    m.on('zoomend', () => !data.current.zoomed && draw());
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    return () => {
      ro.disconnect();
      m.remove();
      map.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // move to the chosen campus (or all of Ghana)
  // (with bubbles showing, fitPts are the schools of a group bubble: zoom in far enough for them to split)
  const fitKey = (zoomed ? 'z' : 'b') + fitPts.map((p) => p.join(',')).join('|');
  useEffect(() => {
    const m = map.current;
    // the first fit after the map opens jumps there; later ones fly
    const go = first.current ? (bb, o) => m.fitBounds(bb, o) : (bb, o) => m.flyToBounds(bb, { ...o, duration: 0.6 });
    first.current = false;
    if (!fitPts.length) return void go(GHANA, {});
    go(L.latLngBounds(fitPts).pad(zoomed ? 0.15 : 0.35), { maxZoom: zoomed ? 16 : 13 });
  }, [fitKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // redraw whenever what shows changes
  useEffect(draw); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={box} className="hs-lmap2" role="region" aria-label="Map of hostels" />;
}
