import { useState } from 'react';
import qrcode from 'qrcode-generator';
import Icon from '../../components/Icon.jsx';
import { ProLock } from './HsPlan.jsx';
import { money } from '../../lib/rooms.js';
import { uploadFile } from '../../lib/upload.js';
import { HS_LOOKS, hsInitials, hsOwed } from '../../lib/hostels.js';
import { feeTotals } from './HsFees.jsx';

// the hostel's page address: what is shown (no https://) and the full link
export const hsLink = (h) => window.location.host + '/h/' + h.slug;
export const hsUrl = (h) => window.location.origin + '/h/' + h.slug;

// the QR modules as one SVG path (each dark square is a 1×1 cell)
const qrPath = (text) => {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + c + ' ' + r + 'h1v1h-1z';
  return { n, d };
};

// a scannable QR code with a white edge, drawn like the prototype's
export function HsQr({ text, className = 'hs-qr' }) {
  const { n, d } = qrPath(text);
  return (
    <svg className={className} viewBox={`-2 -2 ${n + 4} ${n + 4}`} aria-label="QR code for the hostel page">
      <rect x="-2" y="-2" width={n + 4} height={n + 4} fill="#fff" />
      <path d={d} fill="#14212a" />
    </svg>
  );
}

// text made safe to put inside printed HTML
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// print a small page from a hidden frame (the browser's print dialog also saves it as a PDF)
function printPage(title, css, body) {
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  document.body.appendChild(f);
  const doc = f.contentWindow.document;
  doc.open();
  doc.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#14212a;margin:0}${css}</style></head><body>${body}</body></html>`,
  );
  doc.close();
  const go = () => {
    f.contentWindow.focus();
    f.contentWindow.print();
    setTimeout(() => f.remove(), 1000);
  };
  // wait for the logo picture, if any, before printing
  const img = doc.querySelector('img');
  if (img && !img.complete) img.onload = img.onerror = go;
  else setTimeout(go, 50);
}

// the A4 poster: logo, name, campus, the QR, the link and the hostel code
function printPoster(h) {
  const { n, d } = qrPath(hsUrl(h));
  const qr = `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" width="420" height="420"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#14212a"/></svg>`;
  const logo = h.logo_url
    ? `<img class="lg" src="${esc(window.location.origin + h.logo_url)}" alt="">`
    : `<span class="lg" style="background:${esc(h.grad || h.color)}">${esc(hsInitials(h.name))}</span>`;
  printPage(
    h.name + ' QR poster',
    `@page{size:A4;margin:18mm}.p{text-align:center;padding-top:10mm}.lg{width:96px;height:96px;border-radius:24px;display:inline-flex;align-items:center;justify-content:center;color:#fff;font-size:36px;font-weight:800;object-fit:cover}
     h1{font-size:40px;margin:18px 0 4px}.c{font-size:20px;color:#5b6b74;margin:0 0 26px}.s{font-size:26px;font-weight:700;margin:0 0 14px}.l{font-size:20px;font-weight:700;margin:18px 0 4px}.k{font-size:18px;color:#5b6b74}`,
    `<div class="p">${logo}<h1>${esc(h.name)}</h1><p class="c">${esc(h.campus)}</p><p class="s">Scan to find a bed</p>${qr}<p class="l">${esc(hsLink(h))}</p><p class="k">Hostel code ${esc(h.code)}</p></div>`,
  );
}

// the semester report rows: beds, fees, owing, complaints and rules
export function reportRows(h) {
  const beds = h.rooms.reduce((a, r) => a + r.beds, 0);
  const fees = feeTotals(h);
  const S = h.students;
  return [
    ['Beds filled', S.length + ' of ' + beds],
    ['Fees collected', money(fees.collected) + ' of ' + money(fees.expected)],
    ['Students owing', String(S.filter((s) => hsOwed(s) > 0).length)],
    ['Complaints fixed', (h.issues_sem?.fixed || 0) + ' of ' + (h.issues_sem?.n || 0)],
    ['Rules accepted', S.filter((s) => s.rules_at).length + ' of ' + S.length],
  ];
}

// the report as a printable page (Save as PDF in the print dialog)
function printReport(h) {
  const rows = reportRows(h)
    .map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`)
    .join('');
  const day = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  printPage(
    h.name + ' semester report',
    `@page{size:A4;margin:20mm}h1{font-size:28px;margin:0 0 4px}.m{color:#5b6b74;margin:0 0 24px}table{width:100%;border-collapse:collapse;font-size:16px}td{padding:12px 0;border-bottom:1px solid #e6e1ee}td+td{text-align:right;font-weight:700}`,
    `<h1>Semester report</h1><p class="m">${esc(h.name)} · ${esc(h.semester)} · ${esc(day)}</p><table>${rows}</table>`,
  );
}

// Page and QR (porters: Hostel QR): the hostel's link and QR, its look, and the semester report
export function PageTab({ h, run, say, onPlan }) {
  const isMgr = h.role === 'manager';
  const pro = h.plan === 'pro'; // the poster, your own look and the report come with Pro
  const [busy, setBusy] = useState(false);

  // change the logo or colour; the dashboard updates straight away
  const look = async (body) => {
    setBusy(true);
    try {
      await run('/look', 'PUT', body);
    } catch (e) {
      say(e.message);
    }
    setBusy(false);
  };
  const onLogo = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const up = await uploadFile(file);
      await run('/look', 'PUT', { logo: up.url });
    } catch (x) {
      say(x.message || 'Could not read that picture.');
    }
    setBusy(false);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(hsUrl(h));
    } catch {}
    say('Link copied.');
  };

  return (
    <>
      <h2 className="hs-h2 hs-h2i hs-h2d">
        <span className="hs-h2-ic">
          <Icon name="globe" />
        </span>
        {isMgr ? 'Page and QR' : 'Hostel QR'}
      </h2>
      {!isMgr && <p className="hs-lead">Show this QR or share the link so students can find and join the hostel.</p>}
      <div className={'hs-pg' + (isMgr ? '' : ' hs-pgp')}>
        {/* the QR, the link and the code */}
        <div className="hs-card hs-qrcard">
          <HsQr text={hsUrl(h)} />
          <b>{hsLink(h)}</b>
          <small>Hostel code {h.code}</small>
          <div className="hs-row">
            <button className="btn sec sm" onClick={copy}>
              <Icon name="copy" size={16} /> Copy link
            </button>
            {pro ? (
              <button className="btn sm hs-btn" onClick={() => printPoster(h)}>
                Print QR poster
              </button>
            ) : (
              isMgr && (
                <button className="btn sm sec" onClick={onPlan}>
                  <span className="hs-protag">Pro</span> QR poster
                </button>
              )
            )}
          </div>
        </div>

        {/* the manager's logo and colour */}
        {isMgr && (
          <div className="hs-card hs-compose">
            <b>Your look</b>
            <div className="hs-prev">
              {h.logo_url ? <img className="hs-logo lg" src={h.logo_url} alt="" /> : <span className="hs-logo lg">{hsInitials(h.name)}</span>}
              <span>
                <b>{h.name}</b>
                <small>{h.campus}</small>
              </span>
            </div>
            {!pro && <ProLock text="Your own logo and colour come with Pro." onPlan={onPlan} />}
            {pro && (
              <>
                <div className="hs-row">
                  <label className={'btn sec sm hs-up' + (busy ? ' off' : '')}>
                    <Icon name="camera" size={16} /> Change logo
                    <input type="file" accept="image/*" onChange={onLogo} disabled={busy} style={{ display: 'none' }} />
                  </label>
                  {h.logo_url && (
                    <button className="btn ghost sm" onClick={() => look({ logo: null })} disabled={busy}>
                      Use initials
                    </button>
                  )}
                </div>
                <div className="hs-sws">
                  {HS_LOOKS.map((o) => (
                    <button
                      key={o.c + o.g}
                      className={'hs-sw' + (o.g ? ' grad' : '') + (o.move ? ' move' : '') + (h.color === o.c && (h.grad || '') === o.g ? ' on' : '')}
                      onClick={() => look({ color: o.c, grad: o.g })}
                      disabled={busy}
                      style={{ background: o.g || o.c }}
                      aria-label={o.move ? 'Pick this moving gradient' : o.g ? 'Pick this gradient' : 'Pick this colour'}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* the manager's semester report */}
      {isMgr && (
        <div className="hs-card hs-compose">
          <b>Semester report</b>
          <div className="hs-list">
            {reportRows(h).map(([k, v]) => (
              <div key={k} className="hs-kv">
                <span>{k}</span>
                <b>{v}</b>
              </div>
            ))}
          </div>
          {pro ? (
            <button className="btn sec" onClick={() => printReport(h)}>
              <Icon name="file" size={16} /> Download report
            </button>
          ) : (
            <ProLock text="Download the report with Pro." onPlan={onPlan} />
          )}
        </div>
      )}
    </>
  );
}
