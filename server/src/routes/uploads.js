import express, { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { query } from '../db.js';
import { requireUser } from '../lib/session.js';

const router = Router();
export const UPLOAD_DIR = path.resolve(import.meta.dirname, '../../uploads');
const MAX_BYTES = 8 * 1024 * 1024;

// tell the file type from its first bytes (never trust the name or the browser's label)
function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: 'image/png' };
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  if (buf.length > 4 && buf.toString('ascii', 0, 5) === '%PDF-') return { ext: 'pdf', mime: 'application/pdf' };
  return null;
}

// POST /api/uploads?kind=photo|agreement: the file is the request body. Photos must be images; agreements can also be PDFs.
router.post('/', requireUser(), express.raw({ type: () => true, limit: MAX_BYTES }), async (req, res) => {
  const kind = req.query.kind === 'agreement' ? 'agreement' : 'photo';
  const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!buf.length) return res.status(400).json({ error: 'No file was sent.' });

  const type = sniff(buf);
  if (!type || (kind === 'photo' && type.ext === 'pdf')) {
    return res.status(400).json({ error: kind === 'photo' ? 'Use a JPG, PNG or WebP photo.' : 'Use a photo or a PDF.' });
  }

  // random file name, so nobody can guess other people's files
  const name = crypto.randomBytes(16).toString('hex') + '.' + type.ext;
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, name), buf);

  const url = '/uploads/' + name;
  const { rows } = await query('insert into uploads (user_id, kind, url, mime, bytes) values ($1, $2, $3, $4, $5) returning id', [req.user.id, kind, url, type.mime, buf.length]);
  res.json({ id: rows[0].id, url });
});

// files over the size limit
router.use((err, req, res, next) => {
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'The file is too big. Use one under 8 MB.' });
  next(err);
});

export default router;
