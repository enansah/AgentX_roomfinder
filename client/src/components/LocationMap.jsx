import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// red map pin drawn in SVG (same as the prototype), its tip on the exact spot
const PIN = L.divIcon({
  className: 'map-pin',
  html: '<svg viewBox="0 0 24 24" width="34" height="34"><path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 1 0 0 5z"/></svg>',
  iconSize: [34, 34],
  iconAnchor: [17, 33],
});

// Small OpenStreetMap map: shows the region until there's a pin, then zooms in on the pin.
// Tapping the map doesn't move the pin; the landlord sets it with "Use my current location".
// dot: a blue dot for a school (hostels); zoom: how close to show the center; label: what the map shows
export default function LocationMap({ center, pin, dot, zoom = 11, label = 'Map showing where the room is' }) {
  const box = useRef(null);
  const map = useRef(null);
  const marker = useRef(null);
  const school = useRef(null);

  // create the map once
  useEffect(() => {
    map.current = L.map(box.current, { zoomControl: true, attributionControl: true, scrollWheelZoom: false }).setView(center, zoom);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© OpenStreetMap',
    }).addTo(map.current);
    // the map box can grow or shrink with the page: fill it again
    const ro = new ResizeObserver(() => map.current.invalidateSize());
    ro.observe(box.current);
    return () => (ro.disconnect(), map.current.remove());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // move to the pin, or back to the region
  useEffect(() => {
    const m = map.current;
    if (marker.current) {
      marker.current.remove();
      marker.current = null;
    }
    if (pin) {
      marker.current = L.marker([pin.lat, pin.lng], { icon: PIN, keyboard: false }).addTo(m);
      m.setView([pin.lat, pin.lng], 17);
    } else {
      m.setView(center, zoom);
    }
  }, [pin, center, zoom]);

  // the school's blue dot
  useEffect(() => {
    if (school.current) school.current.remove();
    school.current = dot
      ? L.circleMarker(dot, { radius: 7, color: '#fff', weight: 3, fillColor: '#1592b8', fillOpacity: 1, interactive: false }).addTo(map.current)
      : null;
  }, [dot]);

  return <div ref={box} className="minimap" role="img" aria-label={label} />;
}
