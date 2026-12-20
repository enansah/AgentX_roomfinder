import { useRef, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { sizeName } from '../../lib/hostels.js';
import { useBack } from '../../lib/back.js';
import { checkPhoto, isBlocked } from '../../lib/photoCheck.js';
import PhotoWarn, { PhotoWarnDot } from '../../components/PhotoWarn.jsx';

// a bedroom, kitchen and bathroom picture for each room size; kitchen and bathroom can be own, shared or none
const SLOTS = [
  ['bed', 'Bedroom', 'door'],
  ['kitchen', 'Kitchen', 'kitchen'],
  ['bath', 'Bathroom', 'bath'],
];
const USE = {
  kitchen: [
    ['own', 'Own kitchen'],
    ['shared', 'Shared'],
    ['none', 'No kitchen'],
  ],
  bath: [
    ['own', 'Own bathroom'],
    ['shared', 'Shared'],
    ['none', 'None'],
  ],
};
const USE_ICON = { own: 'user', shared: 'users', none: 'close' };
export const MAX_HOSTEL_PICS = 6;

// one room size's pictures, with defaults filled in
export const roomPics = (photos, n) => ({ bed: null, kitchen: null, bath: null, kitchenUse: 'shared', bathUse: 'shared', ...photos.rooms[n] });

// hostel pictures from the server ({ slot, beds, use, url } rows) in the editor's shape
export function photosFromRows(rows) {
  const out = { hostel: [], rooms: {} };
  for (const p of rows) {
    if (p.slot === 'hostel') {
      if (p.url) out.hostel.push({ src: p.url });
      continue;
    }
    const R = (out.rooms[p.beds] = out.rooms[p.beds] || {});
    if (p.url) R[p.slot] = { src: p.url };
    if (p.use) R[p.slot + 'Use'] = p.use;
  }
  return out;
}

// Pictures of the hostel and of each room size; used by List my hostel (step 4) and the Photos tab.
// Pictures are { src, file? }: a new one has its file, a saved one only its address.
export default function PhotoEditor({ photos, sizes, onChange }) {
  const [menu, setMenu] = useState(''); // kitchen / bathroom drop-down that is open
  useBack(() => setMenu(''), !!menu);
  const hostelPics = photos.hostel;
  const putRoom = (n, patch) => onChange({ ...photos, rooms: { ...photos.rooms, [n]: { ...roomPics(photos, n), ...patch } } });
  // dark or blurry pictures, by place (kept when the Photos tab saves and the picture gets its saved address):
  // 'h0', 'h1'… for pictures of the hostel, '2:bed', '2:kitchen'… for a room size's slots → 'dark' or 'blurry'
  const [warns, setWarns] = useState({});
  // a picture too dark or blurry to use is not added: { key, kind, src } until it is retaken or removed
  const [blocked, setBlocked] = useState(null);
  const again = useRef(null); // the hidden picker Retake opens
  const retakeAt = useRef(null);
  const readPic = async (e, done, key) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const { warn } = await checkPhoto(file).catch(() => ({ warn: null }));
    const src = URL.createObjectURL(file);
    if (isBlocked(warn)) return setBlocked({ key, kind: warn, src });
    setBlocked(null);
    done({ file, src });
    setWarns(({ [key]: _, ...rest }) => (warn ? { ...rest, [key]: warn } : rest));
  };
  // the picture at a place, if there is one
  const picAt = (key) => (key[0] === 'h' ? hostelPics[Number(key.slice(1))] : roomPics(photos, Number(key.split(':')[0]))[key.split(':')[1]]);
  const keep = (key) => setWarns(({ [key]: _, ...rest }) => rest);
  // taking a hostel picture off: the notes of the pictures after it move up one place
  const dropHostel = (i) => {
    setWarns((w) => {
      const out = {};
      for (const [k, v] of Object.entries(w)) {
        if (k[0] !== 'h') out[k] = v;
        else if (Number(k.slice(1)) < i) out[k] = v;
        else if (Number(k.slice(1)) > i) out['h' + (Number(k.slice(1)) - 1)] = v;
      }
      return out;
    });
    onChange({ ...photos, hostel: hostelPics.filter((_, j) => j !== i) });
  };
  // Retake: open the picker; the new picture takes the same place (cancel keeps the old one).
  // For a blocked picture the place may be a new one at the end of the hostel pictures.
  const retake = (key) => {
    setBlocked(null);
    retakeAt.current = key;
    again.current?.click();
  };
  const onRetake = (e) => {
    const key = retakeAt.current;
    readPic(
      e,
      (p) => {
        const i = Number(key.slice(1));
        if (key[0] === 'h')
          onChange({ ...photos, hostel: i < hostelPics.length ? hostelPics.map((x, j) => (j === i ? p : x)) : [...hostelPics, p].slice(0, MAX_HOSTEL_PICS) });
        else putRoom(Number(key.split(':')[0]), { [key.split(':')[1]]: p });
      },
      key,
    );
  };

  // the notes for the places whose key starts with `prefix` ('h' or '2:')
  const notes = (prefix) => {
    const list = Object.entries(warns).filter(([k]) => k.startsWith(prefix) && picAt(k));
    const stop = blocked?.key.startsWith(prefix) && blocked;
    return (
      (list.length > 0 || stop) && (
        <div className="hs-pwarns">
          {stop && <PhotoWarn kind={stop.kind} src={stop.src} onRetake={() => retake(stop.key)} onRemove={() => setBlocked(null)} />}
          {list.map(([k, kind]) => (
            <PhotoWarn key={k} kind={kind} src={picAt(k).src} onRetake={() => retake(k)} onKeep={() => keep(k)} />
          ))}
        </div>
      )
    );
  };

  return (
    <>
      <input ref={again} type="file" accept="image/*" onChange={onRetake} style={{ display: 'none' }} />
      <div className="hs-f hs-phcard">
        <span className="lbl">
          Pictures of the hostel · {hostelPics.length} of {MAX_HOSTEL_PICS}
        </span>
        <small className="hs-note">The building, gate, compound and common areas. Students see these first.</small>
        <div className="hs-pics">
          {hostelPics.map((p, i) => (
            <span key={p.src} className="hs-pic">
              <img src={p.src} alt="Hostel picture" />
              {warns['h' + i] && <PhotoWarnDot />}
              <button className="hs-pic-x" onClick={() => dropHostel(i)} aria-label="Remove picture">
                <Icon name="close" />
              </button>
            </span>
          ))}
          {hostelPics.length < MAX_HOSTEL_PICS && (
            <label className="hs-pic add">
              <Icon name="camera" />
              <span>Add picture</span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => readPic(e, (p) => onChange({ ...photos, hostel: [...hostelPics, p].slice(0, MAX_HOSTEL_PICS) }), 'h' + hostelPics.length)}
                style={{ display: 'none' }}
              />
            </label>
          )}
        </div>
        {notes('h')}
      </div>
      <span className="lbl hs-phsep">Pictures of each room type</span>
      {sizes.map((n) => {
        const R = roomPics(photos, n);
        const need = SLOTS.filter(([k]) => k === 'bed' || R[k + 'Use'] !== 'none');
        const done = need.filter(([k]) => R[k]).length;
        return (
          <div key={n} className="hs-phroom">
            <div className="hs-phroom-h">
              <b>{sizeName(n)}</b>
              <span className={'hs-chip' + (done === need.length ? ' ok' : '')}>
                {done} of {need.length} pictures
              </span>
            </div>
            <div className="hs-slots">
              {SLOTS.map(([k, label, ic]) => {
                const off = k !== 'bed' && R[k + 'Use'] === 'none';
                const use = R[k + 'Use'];
                const id = n + k;
                return (
                  <div key={k} className="hs-slot">
                    {off ? (
                      <span className="hs-pic off">
                        <Icon name={ic} />
                        <span>{k === 'kitchen' ? 'No kitchen' : 'No bathroom'}</span>
                      </span>
                    ) : R[k] ? (
                      <span className="hs-pic">
                        <img src={R[k].src} alt={label} />
                        {warns[n + ':' + k] && <PhotoWarnDot />}
                        <button className="hs-pic-x" onClick={() => putRoom(n, { [k]: null })} aria-label="Remove picture">
                          <Icon name="close" />
                        </button>
                      </span>
                    ) : (
                      <label className="hs-pic add">
                        <Icon name={ic} />
                        <span>Add</span>
                        <input type="file" accept="image/*" onChange={(e) => readPic(e, (p) => putRoom(n, { [k]: p }), n + ':' + k)} style={{ display: 'none' }} />
                      </label>
                    )}
                    <b className="hs-slot-t">{label}</b>
                    {/* kitchen and bathroom: own, shared or none */}
                    {k !== 'bed' && (
                      <div className={'hs-usedd' + (menu === id ? ' on' : '')}>
                        <button
                          className="hs-dd-b"
                          onClick={() => setMenu(menu === id ? '' : id)}
                          aria-expanded={menu === id}
                          aria-label={label + ': ' + (USE[k].find((u) => u[0] === use) || USE[k][1])[1]}
                        >
                          <Icon name={USE_ICON[use]} size={16} />
                          <span>{(USE[k].find((u) => u[0] === use) || USE[k][1])[1]}</span>
                          <Icon name="next" size={16} className="hs-dd-ch" />
                        </button>
                        {menu === id && (
                          <>
                            <div className="hs-dd-bg" onClick={() => setMenu('')} />
                            <div className="hs-dd-m" role="menu">
                              {USE[k].map(([v, t]) => (
                                <button
                                  key={v}
                                  className={'hs-dd-o' + (use === v ? ' on' : '')}
                                  onClick={() => (putRoom(n, { [k + 'Use']: v }), setMenu(''))}
                                  role="menuitem"
                                >
                                  <Icon name={USE_ICON[v]} size={16} />
                                  <span>{t}</span>
                                </button>
                              ))}
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            {notes(n + ':')}
          </div>
        );
      })}
    </>
  );
}
