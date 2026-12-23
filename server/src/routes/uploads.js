import express, { Router } from 'express';
import crypto from 'node:crypto';
import { query } from '../db.js';
import { currentUser } from '../lib/session.js';
import { currentStudent } from '../lib/studentSession.js';
import { currentStaff } from '../lib/staffSession.js';
import { saveFile } from '../lib/storage.js';
import { fileLink } from './files.js';
import { validHash } from '../lib/photoDupes.js';

const router = Router();
// where files are kept (Cloudinary on the live site, the disk while developing): see lib/storage.js
export { UPLOAD_DIR, PRIVATE_DIR, fileOnDisk } from '../lib/storage.js';
const KINDS = ['photo', 'agreement', 'idcard', 'face', 'slip', 'repair'];

const MAX_BYTES = 8 * 1024 * 1024;

// tell the file type from its first bytes (never trust the name or the browser's label)
function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: 'image/png' };
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  if (buf.length > 4 && buf.toString('ascii', 0, 5) === '%PDF-') return { ext: 'pdf', mime: 'application/pdf' };
  return null;
}

// POST /api/uploads?kind=photo|agreement|idcard|face|slip|repair: the file is the request body. Only agreements can be PDFs.
// who is uploading: a signed-in account, a signed-in student or staff member (students and staff only upload their own photo)
const uploader = async (req, res, next) => {
  try {
    // ?staff=1 comes from the staff site, so the staff cookie is used even when an app account is signed in too
    // ?as=student comes from the student's pages, so their own sign-in is used even when an app account is signed in too
    if (req.query.staff) req.staff = await currentStaff(req);
    else if (req.query.as === 'student') {
      req.student = await currentStudent(req);
      if (!req.student) req.user = await currentUser(req);
    } else {
      req.user = await currentUser(req);
      if (!req.user) req.student = await currentStudent(req);
    }
    if (!req.user && !req.student && !req.staff) return res.status(401).json({ error: 'Please sign in first.' });
    // students: their photo or a fee slip; staff: their photo
    if ((req.student || req.staff) && req.query.kind && req.query.kind !== 'photo' && !(req.student && req.query.kind === 'slip'))
      return res.status(403).json({ error: 'Only a photo can be uploaded here.' });
    next();
  } catch (e) {
    next(e);
  }
};

// the file itself, as the request body
export const rawFile = express.raw({ type: () => true, limit: MAX_BYTES });

router.post('/', uploader, rawFile, async (req, res) => {
  const kind = KINDS.includes(req.query.kind) ? req.query.kind : 'photo';
  const out = await keepFile(req.body, { kind, user: req.user, student: req.student, staff: req.staff, hash: req.query.dh });
  if (out.error) return res.status(out.status).json({ error: out.error });
  res.json(out);
});

// check and store one file for its owner; returns { id, url } or { status, error }
// (also used by the link for someone at the house, whose photos belong to the landlord: routes/roomAsks.js)
export async function keepFile(body, { kind, user, student, staff, hash }) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.alloc(0);
  if (!buf.length) return { status: 400, error: 'No file was sent.' };

  const type = sniff(buf);
  if (!type || (kind !== 'agreement' && type.ext === 'pdf')) {
    return { status: 400, error: kind === 'agreement' ? 'Use a photo or a PDF.' : 'Use a JPG, PNG or WebP photo.' };
  }

  // random file name, so nobody can guess other people's files
  // Ghana Card and face photos, payment slips, tenancy agreements and repair photos are kept apart: never a public link
  const name = crypto.randomBytes(16).toString('hex');
  const isPrivate = ['idcard', 'face', 'slip', 'agreement', 'repair'].includes(kind);
  // listing photos get a fingerprint for the duplicate check: Cloudinary's when it gives one, else the phone's (?dh=)
  const out = kind === 'photo' && user ? {} : null;
  let url;
  try {
    url = await saveFile(buf, { name, ext: type.ext, mime: type.mime, isPrivate, out });
  } catch (e) {
    console.warn('[uploads] could not store the file:', e?.message || e?.error?.message || 'unknown');
    return { status: 502, error: 'The file could not be saved. Try again.' };
  }

  const { rows } = await query('insert into uploads (user_id, student_id, staff_id, kind, url, mime, bytes) values ($1, $2, $3, $4, $5, $6, $7) returning id', [
    user?.id || null,
    student?.id || null,
    staff?.id || null,
    kind,
    url,
    type.mime,
    buf.length,
  ]);
  const fp = validHash(out?.phash) ? [out.phash, 'cld'] : out && validHash(hash) ? [hash, 'web'] : null;
  // (before migration 048 there are no such columns: the photo is kept without a fingerprint)
  if (fp) await query('update uploads set phash = $2, phash_src = $3 where id = $1', [rows[0].id, ...fp]).catch(() => {});
  // ID photos: no address at all; slips and agreements: the checked address (routes/files.js)
  return { id: rows[0].id, url: kind === 'idcard' || kind === 'face' ? (url.startsWith('/private/') ? null : url) : fileLink(rows[0].id, url) };
}

// files over the size limit
export const tooBig = (err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'The file is too big. Use one under 8 MB.' });
  next(err);
};
router.use(tooBig);

export default router;
