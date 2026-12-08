import { useMemo, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { uploadFile } from '../../lib/upload.js';
import PhotoEditor, { photosFromRows, roomPics } from './PhotoEditor.jsx';

// Photos tab: change the hostel and room pictures; each change uploads and saves straight away
export function PhotosTab({ h, run, say }) {
  const saved = useMemo(() => photosFromRows(h.photos), [h.photos]);
  const [shown, setShown] = useState(null); // what's on screen while a save is on its way
  const [busy, setBusy] = useState(false);
  const photos = shown || saved;
  const sizes = [...new Set(h.rooms.map((r) => r.beds))].sort((a, b) => a - b);

  // upload any new picture, then send the whole set; the logo stays as it is
  const save = async (next) => {
    if (busy) return;
    setShown(next);
    setBusy(true);
    try {
      const up = async (p) => (p?.file ? (await uploadFile(p.file)).url : p?.src || null);
      const list = [];
      for (const p of next.hostel) list.push({ slot: 'hostel', url: await up(p) });
      for (const n of sizes) {
        const R = roomPics(next, n);
        list.push({ slot: 'bed', beds: n, url: await up(R.bed) });
        list.push({ slot: 'kitchen', beds: n, use: R.kitchenUse, url: R.kitchenUse === 'none' ? null : await up(R.kitchen) });
        list.push({ slot: 'bath', beds: n, use: R.bathUse, url: R.bathUse === 'none' ? null : await up(R.bath) });
      }
      await run('/media', 'PUT', { photos: list });
      say('Photos saved. Students see them on your hostel page.');
    } catch (e) {
      say(e.message || 'That picture did not upload. Try again.');
    }
    setShown(null);
    setBusy(false);
  };

  return (
    <>
      <h2 className="hs-h2 hs-h2i hs-h2d">
        <span className="hs-h2-ic">
          <Icon name="camera" />
        </span>
        Photos
      </h2>
      <p className="hs-lead">These show on your hostel page and in Find a hostel. Each room type has a bedroom, kitchen and bathroom picture.</p>
      <PhotoEditor photos={photos} sizes={sizes} onChange={save} />
    </>
  );
}
