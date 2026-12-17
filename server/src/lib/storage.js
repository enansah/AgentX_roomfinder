import fs from 'node:fs/promises';
import path from 'node:path';
import { v2 as cloudinary } from 'cloudinary';

// Where uploaded files are kept.
// - Cloudinary when CLOUDINARY_URL is set (the live site: Render's own disk is wiped on every deploy, restart and sleep).
//   Photos, logos, slips and agreements are public there; Ghana Card and face photos are "authenticated", so only
//   this server can fetch them (it then passes them to staff reviewers itself, never a link).
// - Otherwise the local disk: server/uploads (public, served at /uploads) and server/private (never served).
// STORAGE=local forces the disk even when CLOUDINARY_URL is set.
// Addresses saved in the uploads table:
//   /uploads/<name>                          public file on the disk
//   https://res.cloudinary.com/<cloud>/...   public file on Cloudinary
//   /private/<name>                          ID photo on the disk
//   /private/cloud/<name>                    ID photo on Cloudinary
export const UPLOAD_DIR = path.resolve(import.meta.dirname, '../../uploads');
export const PRIVATE_DIR = path.resolve(import.meta.dirname, '../../private');
const FOLDER = 'agentx';
const CLOUD_PRIVATE = '/private/cloud/';

export const cloudOn = () => process.env.STORAGE !== 'local' && !!process.env.CLOUDINARY_URL;
let configured = false;
const cld = () => {
  if (!configured) {
    cloudinary.config({ secure: true }); // the rest comes from CLOUDINARY_URL
    configured = true;
  }
  return cloudinary;
};

// where a disk file sits
export const fileOnDisk = (url) => path.join(url.startsWith('/private/') ? PRIVATE_DIR : UPLOAD_DIR, path.basename(url));

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// a public Cloudinary file of ours: images keep their extension in the address, raw files (PDFs) have it in their name
// (only our own Cloudinary account: with no CLOUDINARY_URL, no Cloudinary address counts as ours)
const NEVER = /$^/;
const cloudRe = () => {
  const name = process.env.CLOUDINARY_URL ? cld().config().cloud_name : null;
  if (!name) return NEVER;
  return new RegExp(`^https://res\\.cloudinary\\.com/${escape(name)}/(image|raw)/upload/(?:v\\d+/)?(${FOLDER}/uploads/[\\w-]+)(\\.[a-z]+)$`);
};

// true for an address of a public file this app stored (a hostel logo or picture sent back by the phone)
export const isOurFile = (u) => typeof u === 'string' && (/^\/uploads\/[\w.-]+$/.test(u) || cloudRe().test(u));

// save a new file; name is random hex, ext and mime come from the file's own bytes. Returns the address to keep.
export async function saveFile(buf, { name, ext, mime, isPrivate }) {
  if (!cloudOn()) {
    const url = (isPrivate ? '/private/' : '/uploads/') + name + '.' + ext;
    await fs.mkdir(path.dirname(fileOnDisk(url)), { recursive: true });
    await fs.writeFile(fileOnDisk(url), buf);
    return url;
  }
  const raw = ext === 'pdf'; // PDFs as raw files: free accounts don't deliver PDFs stored as images
  const r = await cld().uploader.upload(`data:${mime};base64,${buf.toString('base64')}`, {
    public_id: `${FOLDER}/${isPrivate ? 'private' : 'uploads'}/${name}${raw ? '.pdf' : ''}`,
    resource_type: raw ? 'raw' : 'image',
    type: isPrivate ? 'authenticated' : 'upload',
    overwrite: false,
  });
  return isPrivate ? CLOUD_PRIVATE + name + '.' + ext : r.secure_url;
}

// what Cloudinary calls a stored file, from the address we kept (null: not on Cloudinary)
function cloudId(url) {
  if (url.startsWith(CLOUD_PRIVATE)) {
    const base = path.basename(url);
    const ext = path.extname(base);
    return { public_id: `${FOLDER}/private/${base.slice(0, -ext.length)}`, resource_type: 'image', type: 'authenticated', format: ext.slice(1) };
  }
  const m = url.match(cloudRe());
  if (!m) return null;
  const raw = m[1] === 'raw';
  return { public_id: m[2] + (raw ? m[3] : ''), resource_type: m[1], type: 'upload', format: m[3].slice(1) };
}

// delete a stored file; a file that is already gone is fine
export async function removeFile(url) {
  if (!url) return;
  const id = cloudId(url);
  if (id) {
    if (!process.env.CLOUDINARY_URL) return console.warn('[storage] cannot delete a Cloudinary file: CLOUDINARY_URL is not set');
    await cld()
      .uploader.destroy(id.public_id, { resource_type: id.resource_type, type: id.type, invalidate: true })
      .catch((e) => console.warn('[storage] delete failed:', e?.message || e?.error?.message || 'unknown'));
    return;
  }
  if (url.startsWith('/uploads/') || url.startsWith('/private/')) await fs.unlink(fileOnDisk(url)).catch(() => {});
}

// send a private ID photo to a staff reviewer (the caller has checked they may see it and set no-store)
export async function sendPrivate(res, url) {
  const gone = () => !res.headersSent && res.status(404).json({ error: 'This photo was deleted.' });
  const id = cloudId(url);
  if (!id) return res.sendFile(fileOnDisk(url), (err) => err && gone());
  if (!process.env.CLOUDINARY_URL) return gone();
  // a signed address only this server ever sees; the bytes go to the reviewer, not the address
  const link = cld().url(id.public_id, { type: 'authenticated', resource_type: 'image', format: id.format, sign_url: true, secure: true });
  const r = await fetch(link, { signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!r?.ok) return gone();
  res.type(r.headers.get('content-type') || 'image/jpeg').send(Buffer.from(await r.arrayBuffer()));
}
