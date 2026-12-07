import crypto from 'node:crypto';

// where links in SMS point to
export const APP_URL = process.env.CLIENT_URL || 'http://localhost:5173';

// first day of this month, n months from now
export const monthStart = (n = 0) => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
};
export const ymd = (d) => d.toISOString().slice(0, 10);
export const dayText = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const firstName = (n) => String(n || '').trim().split(/\s+/)[0];
export const cedis = (n) => 'GH₵' + Number(n).toLocaleString('en-GB');

// a new receipt number, AGX-123456
export async function newRef(db) {
  for (;;) {
    const ref = 'AGX-' + String(crypto.randomInt(0, 1e6)).padStart(6, '0');
    const { rows } = await db.query('select 1 from rent_payments where ref = $1', [ref]);
    if (!rows.length) return ref;
  }
}

// how long a join link from an accepted request works
export const LINK_DAYS = 30;
