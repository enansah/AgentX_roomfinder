import express, { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { query } from '../db.js';
import { currentUser } from '../lib/session.js';
import { currentStudent } from '../lib/studentSession.js';
import { currentStaff } from '../lib/staffSession.js';

const router = Router();
export const UPLOAD_DIR = path.resolve(import.meta.dirname, '../../uploads');
// Ghana Card and face photos: kept apart and never served to the web
export const PRIVATE_DIR = path.resolve(import.meta.dirname, '../../private');
const KINDS = ['photo', 'agreement', 'idcard', 'face', 'slip'];

// where an upload's file sits on disk
export const fileOnDisk = (url) => path.join(url.startsWith('/private/') ? PRIVATE_DIR : UPLOAD_DIR, path.basename(url));
const MAX_BYTES = 8 * 1024 * 1024;

// tell the file type from its first bytes (never trust the name or the browser's label)
function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: 'image/png' };
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  if (buf.length > 4 && buf.toString('ascii', 0, 5) === '%PDF-') return { ext: 'pdf', mime: 'application/pdf' };
  return null;
}

// POST /api/uploads?kind=photo|agreement|idcard|face|slip: the file is the request body. Only agreements can be PDFs.
// who is uploading: a signed-in account, a signed-in student or staff member (students and staff only upload their own photo)
const uploader = async (req, res, next) => {
  try {
    // ?staff=1 comes from the staff site, so the staff cookie is used even when an app account is signed in too
    if (req.query.staff) req.staff = await currentStaff(req);
    else {
      req.user = await currentUser(req);
      if (!req.user) req.student = await currentStudent(req);
    }
    if (!req.user && !req.student && !req.staff) return res.status(401).json({ error: 'Please sign in first.' });
    if ((req.student || req.staff) && req.query.kind && req.query.kind !== 'photo')
      return res.status(403).json({ error: 'Only a photo can be uploaded here.' });
    next();
  } catch (e) {
    next(e);
  }
};

router.post('/', uploader, express.raw({ type: () => true, limit: MAX_BYTES }), async (req, res) => {
  const kind = KINDS.includes(req.query.kind) ? req.query.kind : 'photo';
  const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!buf.length) return res.status(400).json({ error: 'No file was sent.' });

  const type = sniff(buf);
  if (!type || (kind !== 'agreement' && type.ext === 'pdf')) {
    return res.status(400).json({ error: kind === 'agreement' ? 'Use a photo or a PDF.' : 'Use a JPG, PNG or WebP photo.' });
  }

  // random file name, so nobody can guess other people's files
  const name = crypto.randomBytes(16).toString('hex') + '.' + type.ext;
  const url = (kind === 'idcard' || kind === 'face' ? '/private/' : '/uploads/') + name;
  await fs.mkdir(path.dirname(fileOnDisk(url)), { recursive: true });
  await fs.writeFile(fileOnDisk(url), buf);

  const { rows } = await query('insert into uploads (user_id, student_id, staff_id, kind, url, mime, bytes) values ($1, $2, $3, $4, $5, $6, $7) returning id', [
    req.user?.id || null,
    req.student?.id || null,
    req.staff?.id || null,
    kind,
    url,
    type.mime,
    buf.length,
  ]);
  res.json({ id: rows[0].id, url: url.startsWith('/private/') ? null : url });
});

// files over the size limit
router.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'The file is too big. Use one under 8 MB.' });
  next(err);
});

export default router;
