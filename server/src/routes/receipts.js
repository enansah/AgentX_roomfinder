import { Router } from 'express';
import { query } from '../db.js';
import { requireUser } from '../lib/session.js';
import { RECEIPT_SQL, mayHave, receiptPdf, statementPdf } from '../lib/receipts.js';

// Rent receipt and yearly statement PDFs (only for the tenant and their landlord), and the public receipt check
const router = Router();
const REF = /^AGX-\d{6}$/;

// GET /api/receipts/check/:ref/:code: open to anyone with the receipt's QR code. Says only if it is real,
// with its number, amount and date; nothing about the people.
router.get('/check/:ref/:code', async (req, res) => {
  const { ref, code } = req.params;
  if (!REF.test(ref) || !/^[0-9a-f]{6,32}$/.test(code)) return res.json({ valid: false });
  const { rows } = await query(
    "select ref, amount, charge, source, paid_at from rent_payments where ref = $1 and (to_jsonb(rent_payments) ->> 'check_code') = $2",
    [ref, code],
  );
  const p = rows[0];
  if (!p) return res.json({ valid: false });
  res.json({ valid: true, ref: p.ref, amount: Number(p.amount) + Number(p.charge || 0), paidAt: p.paid_at, byApp: p.source === 'app' });
});

router.use(requireUser());

// send a PDF to save
const sendPdf = (res, name, buf) => {
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'private, no-store' });
  res.send(buf);
};

// GET /api/receipts/receipt/:ref: one receipt as a PDF
router.get('/receipt/:ref', async (req, res) => {
  if (!REF.test(req.params.ref)) return res.status(404).json({ error: 'Receipt not found.' });
  const { rows } = await query(RECEIPT_SQL + ' where p.ref = $1', [req.params.ref]);
  const p = rows[0];
  // someone else's receipt looks the same as one that doesn't exist
  if (!p || !mayHave(p, req.user)) return res.status(404).json({ error: 'Receipt not found.' });
  sendPdf(res, `AGENTX-receipt-${p.ref}.pdf`, receiptPdf(p));
});

// GET /api/receipts/statement/:tid/:year: a tenancy's rent statement for one year as a PDF
router.get('/statement/:tid/:year', async (req, res) => {
  const { tid, year } = req.params;
  const y = Number(year);
  const now = new Date();
  if (!/^\d+$/.test(tid) || !Number.isInteger(y) || y < 2000 || y > now.getUTCFullYear()) return res.status(404).json({ error: 'Statement not found.' });
  const { rows } = await query(
    `select t.id, t.name as tenant, t.room, t.rent, to_char(t.start_month, 'YYYY-MM-DD') as start, t.paid_months, t.user_id, t.landlord_id,
            u.name as landlord, r.type, r.area, r.gps_address
       from tenants t join users u on u.id = t.landlord_id left join rooms r on r.id = t.room_id where t.id = $1`,
    [tid],
  );
  const t = rows[0];
  if (!t || !mayHave(t, req.user)) return res.status(404).json({ error: 'Statement not found.' });
  if (y < Number(t.start.slice(0, 4))) return res.status(404).json({ error: 'The tenancy started after ' + y + '.' });
  const pays = await query('select ref, months, from_month, amount, charge, source, method, paid_at from rent_payments where tenant_id = $1', [t.id]);
  sendPdf(res, `AGENTX-rent-statement-${y}-${t.tenant.replace(/[^A-Za-z0-9]+/g, '-')}.pdf`, statementPdf(t, pays.rows, y, now));
});

export default router;
