// Rent receipt and yearly rent statement PDFs for landlord tenants, and the public receipt check.
import qrcode from 'qrcode-generator';
import { APP_URL } from './rent.js';
import { Pdf, PAGE_W, textWidth, wrap } from './pdf.js';

// the business on the papers; set BIZ_NAME, BIZ_REG, BIZ_ADDRESS, BIZ_PHONE on the server (the VITE_ ones work too)
const env = (k) => process.env['BIZ_' + k] || process.env['VITE_BIZ_' + k] || '';
export const biz = () => ({ name: env('NAME') || 'AGENTX', reg: env('REG'), address: env('ADDRESS'), phone: env('PHONE') });

// who confirmed a payment, said plainly on the receipt
export const SOURCE_LINE = {
  app: 'Paid via AGENTX · confirmed by the payment provider',
  bank: 'Bank transfer · recorded by the landlord after checking',
  cash: 'Recorded by landlord · not confirmed by the payment provider',
  before: 'Paid before AGENTX · recorded by landlord',
};
const SOURCE_SHORT = { app: 'Paid via AGENTX', bank: 'Recorded by landlord (bank)', cash: 'Recorded by landlord', before: 'Recorded by landlord (before AGENTX)' };

// a receipt with its tenancy, landlord and room; check_code is empty until migration 049 has run
export const RECEIPT_SQL = `
  select p.id, p.ref, p.months, p.from_month, p.amount, p.charge, p.source, p.method, p.paid_at, (to_jsonb(p) ->> 'check_code') as check_code,
         t.id as tenant_id, t.name as tenant, t.room, t.rent, to_char(t.start_month, 'YYYY-MM-DD') as start, t.paid_months,
         t.user_id, t.landlord_id, u.name as landlord, r.type, r.area, r.gps_address
    from rent_payments p join tenants t on t.id = p.tenant_id join users u on u.id = t.landlord_id left join rooms r on r.id = t.room_id`;

// only the tenant (their account) and their landlord may have a tenancy's papers
export const mayHave = (t, user) => !!user && (String(t.user_id) === String(user.id) || String(t.landlord_id) === String(user.id));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// month number i after the start month "YYYY-MM-DD", as { y, m } (m 0–11)
const monthAt = (start, i) => {
  const [y, m] = start.split('-').map(Number);
  const k = y * 12 + (m - 1) + i;
  return { y: Math.floor(k / 12), m: k % 12 };
};
const monthText = ({ y, m }) => MONTHS[m] + ' ' + y;
export const coverText = (start, from, months) =>
  months === 1 ? monthText(monthAt(start, from)) : monthText(monthAt(start, from)) + ' – ' + monthText(monthAt(start, from + months - 1));

export const cedi = (v) => 'GH₵' + Number(v).toLocaleString('en-GB', { minimumFractionDigits: Number(v) % 1 ? 2 : 0, maximumFractionDigits: 2 });
const dateText = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const timeText = (d) => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const roomText = (t) => [t.type && t.area ? t.type + ', ' + t.area : t.room, t.gps_address].filter(Boolean).join(' · ');
export const checkUrl = (p) => `${APP_URL}/check/${p.ref}/${p.check_code}`;

// A year of a tenancy: rent paid that year, which months of the year are paid for, and the balance at the year's end
// (or today, for this year). Rent is due at the start of each month; the balance uses the current monthly rent.
export function yearSummary(t, pays, year, now = new Date()) {
  const inYear = pays.filter((p) => new Date(p.paid_at).getUTCFullYear() === year);
  const paid = inYear.reduce((a, p) => a + Number(p.amount), 0);
  const charges = inYear.reduce((a, p) => a + Number(p.charge || 0), 0);
  const [sy, sm] = t.start.split('-').map(Number);
  const startK = sy * 12 + sm - 1;
  // months of this year the tenancy has, and how many of them are paid for
  const yearMonths = [];
  for (let m = 0; m < 12; m++) if (year * 12 + m >= startK) yearMonths.push(year * 12 + m);
  const paidUpTo = startK + t.paid_months; // first month not paid for
  const monthsPaid = yearMonths.filter((k) => k < paidUpTo).length;
  // the balance on the last day counted: the end of the year, or today
  const thisYear = now.getUTCFullYear() === year;
  const asOf = thisYear ? now : new Date(Date.UTC(year, 11, 31));
  const dueMonths = Math.max(0, asOf.getUTCFullYear() * 12 + asOf.getUTCMonth() - startK + 1);
  const owed = Math.max(0, dueMonths - t.paid_months);
  const ahead = Math.max(0, t.paid_months - dueMonths);
  return { payments: inYear, paid, charges, count: inYear.length, months: yearMonths.length, monthsPaid, asOf, owed, owedAmount: owed * t.rent, ahead };
}

// the header both papers share: the business on the left, the paper's name on the right
function header(doc, title) {
  const b = biz();
  doc.rect(0, 0, PAGE_W, 96, { fill: '#0f4c5c' });
  doc.text(40, 46, b.name, { size: 22, bold: true, color: '#ffffff' });
  const sub = [b.reg && 'Reg. no. ' + b.reg, b.address, b.phone].filter(Boolean).join(' · ');
  doc.text(40, 68, sub || 'Your tailored rent', { size: 9, color: '#cfe6ea' });
  doc.text(PAGE_W - 40, 46, title, { size: 13, bold: true, color: '#ffd27a', align: 'right' });
}

// rows of label and value; long values wrap. Returns the y under the last row.
function rows(doc, x, y, w, list) {
  for (const [k, v] of list) {
    const lines = wrap(v, w - 150, 10.5, true);
    doc.text(x, y, k, { size: 10, color: '#5d6b70' });
    lines.forEach((l, i) => doc.text(x + w, y + i * 14, l, { size: 10.5, bold: true, align: 'right' }));
    doc.line(x, y + 14 * (lines.length - 1) + 8, x + w, y + 14 * (lines.length - 1) + 8, { color: '#e3e9eb' });
    y += 14 * lines.length + 8;
  }
  return y;
}

const footer = (doc, text) => {
  doc.line(40, 800, PAGE_W - 40, 800, { color: '#e3e9eb' });
  doc.text(40, 816, text, { size: 8.5, color: '#7b878b' });
};

// the receipt PDF for one payment (a row from RECEIPT_SQL)
export function receiptPdf(p, now = new Date()) {
  const doc = new Pdf();
  header(doc, 'RENT RECEIPT');
  doc.text(40, 136, 'Receipt ' + p.ref, { size: 18, bold: true });
  doc.text(40, 154, dateText(p.paid_at) + ' at ' + timeText(p.paid_at), { size: 10, color: '#5d6b70' });

  let y = rows(doc, 40, 192, PAGE_W - 80, [
    ['Receipt no.', p.ref],
    ['Date paid', dateText(p.paid_at)],
    ['Tenant', p.tenant],
    ['Landlord', p.landlord],
    ['Room', roomText(p)],
    ['Period covered', coverText(p.start, p.from_month, p.months) + ` (${p.months} month${p.months === 1 ? '' : 's'})`],
    ['Paid with', p.method],
    ['How it was confirmed', SOURCE_SHORT[p.source] || p.source],
  ]);

  // the amount box
  const charge = Number(p.charge || 0);
  const boxH = charge ? 92 : 58;
  doc.rect(40, y + 4, PAGE_W - 80, boxH, { fill: '#f2f8f9', stroke: '#cfe0e4' });
  let by = y + 30;
  if (charge) {
    doc.text(56, by, 'Rent', { size: 10.5, color: '#5d6b70' });
    doc.text(PAGE_W - 56, by, cedi(p.amount), { size: 10.5, bold: true, align: 'right' });
    doc.text(56, by + 18, 'Payment charge', { size: 10.5, color: '#5d6b70' });
    doc.text(PAGE_W - 56, by + 18, cedi(charge), { size: 10.5, bold: true, align: 'right' });
    by += 40;
  }
  doc.text(56, by + 6, 'Amount paid', { size: 13, bold: true });
  doc.text(PAGE_W - 56, by + 8, cedi(Number(p.amount) + charge), { size: 20, bold: true, color: '#0f4c5c', align: 'right' });
  y += boxH + 30;

  // who confirmed it, in green when the payment provider did
  const ok = p.source === 'app';
  const line = SOURCE_LINE[p.source] || '';
  const lw = textWidth(line, 10, true) + 28;
  doc.rect(40, y, lw, 26, { fill: ok ? '#e3f5ea' : '#fff4dc', stroke: ok ? '#9ad3b0' : '#f0cf86' });
  doc.text(54, y + 17, line, { size: 10, bold: true, color: ok ? '#1d7a43' : '#8a5a00' });
  y += 56;

  // the check: a QR code and the address, when the receipt has its check code
  if (p.check_code) {
    const qr = qrcode(0, 'M');
    qr.addData(checkUrl(p));
    qr.make();
    doc.qr(40, y, qr, 96);
    doc.text(152, y + 18, 'Check this receipt', { size: 12, bold: true });
    wrap('Scan the code, or open the address below, to see that this receipt is real. The check shows only the receipt number, amount and date.', PAGE_W - 200, 9.5).forEach((l, i) =>
      doc.text(152, y + 36 + i * 13, l, { size: 9.5, color: '#5d6b70' }),
    );
    doc.text(152, y + 78, checkUrl(p).replace(/^https?:\/\//, ''), { size: 9, bold: true, color: '#0f4c5c' });
    doc.text(152, y + 92, 'Check code: ' + p.check_code, { size: 9, color: '#5d6b70' });
  }
  footer(doc, `Made by ${biz().name} on ${dateText(now)}. AGENTX keeps this receipt; ask your landlord or AGENTX if anything on it is wrong.`);
  return doc.toBuffer('Rent receipt ' + p.ref);
}

// the yearly statement PDF: t is the tenancy (name, room, rent, start, paid_months, landlord…), pays all its payments
export function statementPdf(t, pays, year, now = new Date()) {
  const s = yearSummary(t, pays, year, now);
  const doc = new Pdf();
  header(doc, 'RENT STATEMENT ' + year);
  doc.text(40, 136, 'Rent statement for ' + year, { size: 18, bold: true });
  doc.text(40, 154, `${t.tenant} · ${roomText(t)}`, { size: 10, color: '#5d6b70' });

  let y = rows(doc, 40, 186, PAGE_W - 80, [
    ['Tenant', t.tenant],
    ['Landlord', t.landlord],
    ['Room', roomText(t)],
    ['Rent', cedi(t.rent) + ' a month'],
    ['Tenancy started', monthText(monthAt(t.start, 0))],
  ]);

  // three boxes: rent paid this year, months paid for, the balance
  const balance = s.owed ? `Owes ${cedi(s.owedAmount)}` : s.ahead ? `Paid ${s.ahead} month${s.ahead === 1 ? '' : 's'} ahead` : 'Paid up';
  const balanceNote = s.owed ? `${s.owed} month${s.owed === 1 ? '' : 's'} not paid, at ${dateText(s.asOf)}` : `at ${dateText(s.asOf)}`;
  const boxes = [
    ['Rent paid in ' + year, cedi(s.paid), `${s.count} payment${s.count === 1 ? '' : 's'}${s.charges ? ' · charges ' + cedi(s.charges) : ''}`],
    ['Months of ' + year + ' paid for', `${s.monthsPaid} of ${s.months}`, s.months < 12 ? 'Tenancy started in ' + year : 'January to December'],
    ['Balance', balance, balanceNote],
  ];
  const bw = (PAGE_W - 80 - 20) / 3;
  boxes.forEach(([k, v, note], i) => {
    const x = 40 + i * (bw + 10);
    const warn = i === 2 && s.owed;
    doc.rect(x, y + 4, bw, 70, { fill: warn ? '#fff1f1' : '#f2f8f9', stroke: warn ? '#f0b4b4' : '#cfe0e4' });
    doc.text(x + 12, y + 24, k, { size: 9, color: '#5d6b70' });
    doc.text(x + 12, y + 46, v, { size: 14, bold: true, color: warn ? '#a32020' : '#0f4c5c' });
    doc.text(x + 12, y + 64, note, { size: 8, color: '#5d6b70' });
  });
  y += 100;

  // the payments table, carried over to new pages when it is long
  const cols = [
    ['Date', 40],
    ['Receipt no.', 112],
    ['Months covered', 184],
    ['Confirmed', 330],
    ['Amount', PAGE_W - 40],
  ];
  const head = () => {
    doc.rect(40, y, PAGE_W - 80, 22, { fill: '#0f4c5c' });
    cols.forEach(([k, x], i) => doc.text(i === 4 ? x - 8 : x + 8, y + 15, k, { size: 9, bold: true, color: '#ffffff', align: i === 4 ? 'right' : 'left' }));
    y += 22;
  };
  doc.text(40, y, 'Payments in ' + year, { size: 12, bold: true });
  y += 12;
  head();
  if (!s.payments.length) {
    doc.text(48, y + 20, 'No rent was paid in ' + year + '.', { size: 10, color: '#5d6b70' });
    y += 32;
  }
  const list = [...s.payments].sort((a, b) => new Date(a.paid_at) - new Date(b.paid_at));
  list.forEach((p, i) => {
    if (y > 760) {
      footer(doc, `${biz().name} · rent statement ${year} for ${t.tenant} · continued`);
      doc.addPage();
      y = 50;
      head();
    }
    if (i % 2) doc.rect(40, y, PAGE_W - 80, 22, { fill: '#f6f9fa' });
    const d = new Date(p.paid_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    doc.text(48, y + 15, d, { size: 9 });
    doc.text(120, y + 15, p.ref, { size: 9 });
    doc.text(192, y + 15, coverText(t.start, p.from_month, p.months), { size: 9 });
    doc.text(338, y + 15, SOURCE_SHORT[p.source] || p.source, { size: 8.5, color: p.source === 'app' ? '#1d7a43' : '#8a5a00' });
    doc.text(PAGE_W - 48, y + 15, cedi(p.amount), { size: 9, bold: true, align: 'right' });
    y += 22;
  });
  doc.line(40, y + 4, PAGE_W - 40, y + 4, { color: '#0f4c5c', width: 1.2 });
  doc.text(48, y + 22, 'Total rent paid in ' + year, { size: 10.5, bold: true });
  doc.text(PAGE_W - 48, y + 22, cedi(s.paid), { size: 12, bold: true, color: '#0f4c5c', align: 'right' });
  y += 44;
  if (y < 760)
    wrap(
      `"Paid via AGENTX" payments were confirmed by the payment provider. "Recorded by landlord" ones were entered by the landlord. The balance uses the current rent of ${cedi(t.rent)} a month, due at the start of each month.`,
      PAGE_W - 80,
      8.5,
    ).forEach((l, i) => doc.text(40, y + i * 12, l, { size: 8.5, color: '#7b878b' }));
  footer(doc, `Made by ${biz().name} on ${dateText(now)}. Each payment has its own receipt in AGENTX.`);
  return doc.toBuffer(`Rent statement ${year} · ${t.tenant}`);
}
