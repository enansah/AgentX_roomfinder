import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Circle, GeoJSON, Popup, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet-rotate';
import { GHANA_BOUNDS, LANDMARKS, ROOM_TYPES, TYPE_COLORS, TYPE_SHORT } from '../data/regions.js';
import { iconSvg } from '../lib/icons.js';
import { Icon } from './ui.jsx';

const LANDMARK_ICON = { station: 'bus', market: 'market', school: 'school', hospital: 'hospital', transport: 'plane', mall: 'bag', place: 'pin' };

// ---------- Small helpers ----------

const VIEW_KEY = 'agentx.view';
const SETTINGS_KEY = 'agentx.mapSettings';

function readJson(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}
function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked: settings last for this visit only */
  }
}

const shortPrice = (p) => (p >= 1000 ? `₵${(p / 1000).toFixed(p % 1000 ? 1 : 0)}k` : `₵${p}`);

// ---------- Base maps ----------

const BASE_MAPS = {
  // Same free OpenStreetMap tiles, softened with CSS (see .tiles-light) so the pins stand out.
  light: {
    label: "Light",
    layers: [
      {
        url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        attribution: "&copy; <a href=\"https://www.openstreetmap.org/copyright\">OpenStreetMap</a>",
        subdomains: "abc",
        maxNativeZoom: 19,
        className: "tiles-light",
      },
    ],
  },
  standard: {
    label: 'Standard',
    layers: [
      {
        url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        subdomains: 'abc',
        maxNativeZoom: 19,
      },
    ],
  },
  satellite: {
    label: 'Satellite',
    layers: [
      {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics',
        maxNativeZoom: 18,
      },
      // Road and place names on top of the photo.
      { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}', maxNativeZoom: 18 },
      { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', maxNativeZoom: 18 },
    ],
  },
};

// ---------- Map behaviour pieces ----------

// Moves the map when the app asks it to (search, region filter, near me).
function FlyController({ target }) {
  const map = useMap();
  useEffect(() => {
    if (!target) return;
    if (target.bounds) {
      map.flyToBounds(target.bounds, { padding: [40, 40], maxZoom: target.maxZoom ?? 14, duration: 0.8 });
      return;
    }
    const zoom = target.zoom ?? 14;
    let center = L.latLng(target.center);
    // A room card will open over the map: shift the view so the pin stays visible
    // (above the card on phones, left of it on wide screens).
    if (target.focus) {
      const size = map.getSize();
      const offset = size.x >= 700 ? L.point(size.x * 0.2, 0) : L.point(0, size.y * 0.25);
      center = map.unproject(map.project(center, zoom).add(offset), zoom);
    }
    map.flyTo(center, zoom, { duration: 0.8 });
  }, [target, map]);
  return null;
}

// Keep users from scrolling far away from Ghana. Set after the map has a view,
// because the rotation plugin checks the limit while the map is starting up.
function KeepNearGhana() {
  const map = useMap();
  useEffect(() => {
    map.whenReady(() => map.setMaxBounds([[3.8, -4.2], [11.9, 2.1]]));
  }, [map]);
  return null;
}

// Taps on empty map, and remembering where the user left the map.
function MapEvents({ pinMode, onDraftPin, onMapTap }) {
  const map = useMapEvents({
    click(e) {
      if (pinMode) onDraftPin({ lat: e.latlng.lat, lng: e.latlng.lng });
      else onMapTap?.();
    },
    moveend() {
      const c = map.getCenter();
      writeJson(VIEW_KEY, { lat: c.lat, lng: c.lng, zoom: map.getZoom() });
    },
  });
  return null;
}

// Region borders. The file is loaded after the map shows, so the first screen stays fast.
function RegionLayer({ region, pinMode, onRegionTap }) {
  const map = useMap();
  const [geo, setGeo] = useState(null);
  useEffect(() => {
    import('../data/regions.geo.json').then((m) => setGeo(m.default));
  }, []);
  if (!geo) return null;

  const style = (f) => {
    const name = f.properties.name;
    if (!region) return { color: '#0b6e4f', weight: 1.2, opacity: 0.55, fillOpacity: 0, dashArray: '4 4' };
    if (name === region) return { color: '#0b6e4f', weight: 3, opacity: 0.9, fillColor: '#0b6e4f', fillOpacity: 0.06, dashArray: null };
    return { color: '#555', weight: 0.8, opacity: 0.4, fillColor: '#000', fillOpacity: 0.12, dashArray: null };
  };

  return (
    <GeoJSON
      key={`${region || 'all'}-${pinMode}`}
      data={geo}
      style={style}
      interactive={!pinMode}
      attribution='Region borders: <a href="https://www.geoboundaries.org">geoBoundaries</a> (CC BY 4.0)'
      onEachFeature={(f, layer) => {
        layer.bindTooltip(`${f.properties.name} Region`, { sticky: true, direction: 'top', className: 'region-tip' });
        layer.on('click', () => {
          // Tapping a region while zoomed out picks it.
          if (map.getZoom() <= 8) onRegionTap?.(f.properties.name);
        });
      }}
    />
  );
}

// Price (or room-type) pins. Zoomed out, nearby pins join into one bubble with a count.
function Pins({ listings, selectedId, onSelect, pinLabel }) {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });

  const groups = useMemo(() => {
    if (zoom >= 14) return listings.map((l) => ({ key: l.id, items: [l], lat: l.lat, lng: l.lng }));
    const cell = 84;
    const buckets = new Map();
    for (const l of listings) {
      const p = map.project([l.lat, l.lng], zoom);
      const key = `${Math.floor(p.x / cell)}:${Math.floor(p.y / cell)}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(l);
    }
    return [...buckets.entries()].map(([key, items]) => ({
      key: items.length === 1 ? items[0].id : key,
      items,
      lat: items.reduce((s, i) => s + i.lat, 0) / items.length,
      lng: items.reduce((s, i) => s + i.lng, 0) / items.length,
    }));
  }, [listings, zoom, map]);

  return groups.map((g) => {
    if (g.items.length === 1) {
      const l = g.items[0];
      const color = TYPE_COLORS[l.type] || '#0b6e4f';
      const text = pinLabel === 'type' ? TYPE_SHORT[l.type] : shortPrice(l.price);
      const icon = L.divIcon({
        className: 'pin-wrap',
        iconSize: [0, 0],
        html: `<div class="pin ${l.id === selectedId ? 'sel' : ''} ${l.sample ? '' : 'mine'}" style="--c:${color}">${l.sample ? '' : '★ '}${text}</div>`,
      });
      return (
        <Marker
          key={g.key}
          position={[l.lat, l.lng]}
          icon={icon}
          zIndexOffset={l.id === selectedId ? 1000 : 0}
          eventHandlers={{ click: () => onSelect(l.id) }}
          title={l.title}
        />
      );
    }
    // Bubble: size grows with the count; the ring shows the mix of room types.
    const n = g.items.length;
    const size = Math.round(Math.min(64, 34 + Math.log2(n) * 7));
    let at = 0;
    const stops = ROOM_TYPES.map((t) => {
      const share = (g.items.filter((i) => i.type === t).length / n) * 100;
      const s = `${TYPE_COLORS[t]} ${at}% ${at + share}%`;
      at += share;
      return s;
    }).join(', ');
    const icon = L.divIcon({
      className: 'pin-wrap',
      iconSize: [0, 0],
      html: `<div class="cluster" style="width:${size}px;height:${size}px;background:conic-gradient(${stops})"><span>${n}</span></div>`,
    });
    return (
      <Marker
        key={g.key}
        position={[g.lat, g.lng]}
        icon={icon}
        title={`${n} rooms here — tap to zoom in`}
        eventHandlers={{
          click: () =>
            map.flyToBounds(L.latLngBounds(g.items.map((i) => [i.lat, i.lng])), { padding: [60, 60], maxZoom: 15, duration: 0.6 }),
        }}
      />
    );
  });
}

// Landmark icons (stations, markets, schools…) once zoomed in enough to be useful.
function Landmarks() {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  if (zoom < 13) return null;
  return LANDMARKS.map(([name, lat, lng, kind]) => (
    <Marker
      key={name}
      position={[lat, lng]}
      zIndexOffset={-500}
      icon={L.divIcon({ className: 'pin-wrap', iconSize: [0, 0], html: `<div class="lm lm-${kind}">${iconSvg(LANDMARK_ICON[kind], 15)}</div>` })}
      title={name}
    >
      <Popup closeButton={false} offset={[0, -8]}>{name}</Popup>
    </Marker>
  ));
}

// Blue "you are here" dot with a pulse, plus a faint circle showing how accurate it is.
function YouAreHere({ pos }) {
  if (!pos) return null;
  return (
    <>
      {pos.acc > 0 && pos.acc < 2000 && (
        <Circle center={[pos.lat, pos.lng]} radius={pos.acc} interactive={false} pathOptions={{ color: '#1a73e8', weight: 1, fillOpacity: 0.1 }} />
      )}
      <Marker
        position={[pos.lat, pos.lng]}
        interactive={false}
        zIndexOffset={2000}
        icon={L.divIcon({ className: 'pin-wrap', iconSize: [0, 0], html: '<div class="me"><span></span></div>' })}
      />
    </>
  );
}

// Round buttons on the right of the map.
function Controls({ base, setBase, showLandmarks, setShowLandmarks, pinLabel, setPinLabel, onLocate, locating }) {
  const map = useMap();
  const ref = useRef(null);
  const [bearing, setBearing] = useState(0);
  const [layersOpen, setLayersOpen] = useState(false);

  useEffect(() => {
    L.DomEvent.disableClickPropagation(ref.current);
    L.DomEvent.disableScrollPropagation(ref.current);
    const onRotate = () => setBearing(map.getBearing?.() || 0);
    map.on('rotate', onRotate);
    return () => map.off('rotate', onRotate);
  }, [map]);

  return (
    <div className="map-controls" ref={ref}>
      <div className="ctl-group">
        <button className={`ctl ${layersOpen ? 'on' : ''}`} onClick={() => setLayersOpen((o) => !o)} aria-label="Map style" title="Map style">
          <Icon name="layers" />
        </button>
        {layersOpen && (
          <div className="layers-menu">
            {Object.entries(BASE_MAPS).map(([key, b]) => (
              <button key={key} className={base === key ? 'on' : ''} onClick={() => { setBase(key); setLayersOpen(false); }}>
                {b.label}
                {key === 'satellite' && <small>uses more data</small>}
              </button>
            ))}
          </div>
        )}
      </div>
      <button className={`ctl ${showLandmarks ? 'on' : ''}`} onClick={() => setShowLandmarks((v) => !v)} aria-label="Show landmarks" title="Landmarks (stations, markets, schools)">
        <Icon name="bus" />
      </button>
      <button className="ctl" onClick={() => setPinLabel((v) => (v === 'price' ? 'type' : 'price'))} aria-label="Pin labels" title={pinLabel === 'price' ? 'Show room type on pins' : 'Show price on pins'}>
        {pinLabel === 'price' ? <span className="ctl-text">₵</span> : <Icon name="tag" />}
      </button>
      <button className="ctl" onClick={onLocate} disabled={locating} aria-label="Show where I am" title="Where am I">
        {locating ? <span className="ctl-text">…</span> : <Icon name="locate" />}
      </button>
      <button className="ctl" onClick={() => map.flyToBounds(GHANA_BOUNDS, { duration: 0.8 })} aria-label="Show all of Ghana" title="All of Ghana">
        <Icon name="globe" />
      </button>
      <button className="ctl wide-only" onClick={() => map.zoomIn()} aria-label="Zoom in"><Icon name="plus" /></button>
      <button className="ctl wide-only" onClick={() => map.zoomOut()} aria-label="Zoom out"><Icon name="minus" /></button>
      {Math.round(bearing) % 360 !== 0 && (
        <button className="ctl" onClick={() => map.setBearing(0)} aria-label="Point north" title="Point north">
          <span className="compass" style={{ transform: `rotate(${-bearing}deg)` }}><Icon name="compass" /></span>
        </button>
      )}
    </div>
  );
}

// Colour key for room types. Tapping one filters to that type.
function TypeKey({ type, onTypePick }) {
  return (
    <div className="type-key">
      {ROOM_TYPES.map((t) => (
        <button key={t} className={type === t ? 'on' : ''} style={{ '--c': TYPE_COLORS[t] }} onClick={() => onTypePick(type === t ? '' : t)}>
          <i />{TYPE_SHORT[t]}
        </button>
      ))}
    </div>
  );
}

// ---------- The map ----------

export default function MapView({
  listings, selectedId, onSelect, target, userPos, pinMode, draftPin, onDraftPin,
  region, onRegionTap, type, onTypePick, onMapTap, onLocate, locating,
}) {
  const saved = useRef(readJson(SETTINGS_KEY) || {}).current;
  const [base, setBase] = useState(BASE_MAPS[saved.base] ? saved.base : 'light');
  const [showLandmarks, setShowLandmarks] = useState(saved.showLandmarks ?? true);
  const [pinLabel, setPinLabel] = useState(saved.pinLabel || 'price');
  useEffect(() => writeJson(SETTINGS_KEY, { base, showLandmarks, pinLabel }), [base, showLandmarks, pinLabel]);

  // Start where the user left off; first visit shows all of Ghana.
  const startView = useRef(readJson(VIEW_KEY)).current;
  const startProps = startView?.zoom ? { center: [startView.lat, startView.lng], zoom: startView.zoom } : { bounds: GHANA_BOUNDS };

  return (
    <div className={`map-shell ${pinMode ? 'pin-mode' : ''}`}>
      <MapContainer
        {...startProps}
        maxBoundsViscosity={1}
        minZoom={6}
        maxZoom={19}
        className="map"
        zoomControl={false}
        rotate
        touchRotate
        shiftKeyRotate
        rotateControl={false}
        bearing={0}
      >
        {/* Tiles only load when the map stops moving, which saves data on slow networks. */}
        {BASE_MAPS[base].layers.map((layer) => (
          <TileLayer key={`${base}-${layer.url}`} {...layer} maxZoom={19} updateWhenIdle keepBuffer={1} />
        ))}
        <KeepNearGhana />
        <FlyController target={target} />
        <MapEvents pinMode={pinMode} onDraftPin={onDraftPin} onMapTap={onMapTap} />
        <RegionLayer region={region} pinMode={pinMode} onRegionTap={onRegionTap} />
        {showLandmarks && <Landmarks />}
        {!pinMode && <Pins listings={listings} selectedId={selectedId} onSelect={onSelect} pinLabel={pinLabel} />}
        <YouAreHere pos={userPos} />
        {pinMode && draftPin && (
          <Marker
            position={[draftPin.lat, draftPin.lng]}
            icon={L.divIcon({ className: 'pin-wrap', iconSize: [0, 0], html: '<div class="drop-pin"></div>' })}
            draggable
            zIndexOffset={3000}
            eventHandlers={{
              dragend: (e) => {
                const p = e.target.getLatLng();
                onDraftPin({ lat: p.lat, lng: p.lng });
              },
            }}
          />
        )}
        <Controls
          base={base} setBase={setBase}
          showLandmarks={showLandmarks} setShowLandmarks={setShowLandmarks}
          pinLabel={pinLabel} setPinLabel={setPinLabel}
          onLocate={onLocate} locating={locating}
        />
      </MapContainer>
      {!pinMode && <TypeKey type={type} onTypePick={onTypePick} />}
    </div>
  );
}
