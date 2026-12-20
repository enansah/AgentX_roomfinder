import { useState } from 'react';
import Icon from './Icon.jsx';

// fetch a PDF from the server and save it; returns an error message, or '' when it worked
export async function savePdf(path, name) {
  const res = await fetch('/api' + path, { credentials: 'include' }).catch(() => null);
  if (!res) return 'Could not reach AGENTX. Check your internet and try again.';
  if (!res.ok) return (await res.json().catch(() => ({}))).error || 'That file could not be made. Try again.';
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return '';
}

// "PDF" for one receipt: saves it as a PDF
export function ReceiptPdfButton({ refNo, say, className = 'btn sec grow' }) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const err = await savePdf('/receipts/receipt/' + refNo, `AGENTX-receipt-${refNo}.pdf`);
    setBusy(false);
    if (err) say(err);
  };
  return (
    <button className={className} onClick={go} disabled={busy} aria-label="Download the receipt as a PDF">
      <Icon name="file" size={18} /> {busy ? 'Making…' : 'PDF'}
    </button>
  );
}

// The yearly rent statement: pick a year (the tenancy's first year to this one) and save it as a PDF
export function StatementCard({ tenantId, start, say }) {
  const first = Number(String(start).slice(0, 4)) || new Date().getFullYear();
  const now = new Date().getFullYear();
  const years = [];
  for (let y = now; y >= Math.min(first, now); y--) years.push(y);
  const [year, setYear] = useState(now);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const err = await savePdf(`/receipts/statement/${tenantId}/${year}`, `AGENTX-rent-statement-${year}.pdf`);
    setBusy(false);
    if (err) say(err);
  };
  return (
    <div className="rp-st">
      <span className="rp-st-ic">
        <Icon name="file" size={20} />
      </span>
      <span className="rp-st-t">
        <b>Yearly rent statement</b>
        <small>Every payment, the total, the months paid for and the balance, as a PDF.</small>
      </span>
      <span className="rp-st-b">
        <select value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year">
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <button className="btn pri sm" onClick={go} disabled={busy}>
          {busy ? 'Making…' : 'Download'}
        </button>
      </span>
    </div>
  );
}
