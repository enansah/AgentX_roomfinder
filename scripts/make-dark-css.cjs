// Builds client/src/dark.css from the light CSS files, with the prototype's colour flip:
// invert(1) hue-rotate(180deg) contrast(.84) on light surfaces; teal panels, bright accents and photos keep their colours.
// Run it after changing the light styles: npm run dark-css
const fs = require('fs');
const path = require('path');
const SRC = path.join(__dirname, '../client/src');
const FILES = ['styles.css', 'pages/status.css', 'pages/auth/auth.css', 'layouts/landlord.css', 'pages/landlord/roomform.css', 'pages/landlord/room.css', 'pages/landlord/account.css', 'pages/landlord/tenants.css', 'pages/landlord/home.css', 'pages/landlord/plan.css', 'components/appearance.css', 'components/renewCard.css', 'components/devices.css', 'pages/welcome.css', 'pages/rooms/find.css', 'pages/tenant/tenant.css', 'pages/chat/chat.css', 'pages/help/help.css', 'pages/hostels/hostels.css', 'pages/staff/staff.css', 'pages/partners/partners.css'];
const PROPS = /^(color|background|background-color|background-image|border|border-(top|right|bottom|left)|border(-(top|right|bottom|left))?-color|outline|outline-color|fill|stroke|caret-color|text-decoration-color|accent-color|-webkit-text-fill-color)$/;

// ---------- tiny CSS parser (blocks, at-rules, declarations) ----------
function parse(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  let i = 0;
  function block() {
    const out = [];
    let buf = '';
    while (i < css.length) {
      const ch = css[i];
      if (ch === '{') {
        i++;
        const head = buf.trim();
        buf = '';
        if (head.startsWith('@')) out.push({ at: head, kids: /^@(media|supports|container)/.test(head) ? block() : (skip(), []) });
        else out.push({ sel: head, decls: decls() });
      } else if (ch === '}') {
        i++;
        return out;
      } else {
        buf += ch;
        i++;
        if (ch === ';' && buf.trim().startsWith('@')) buf = '';
      }
    }
    return out;
  }
  function skip() {
    let d = 1;
    while (i < css.length && d) {
      if (css[i] === '{') d++;
      else if (css[i] === '}') d--;
      i++;
    }
  }
  function decls() {
    let s = '';
    let d = 0;
    while (i < css.length) {
      const ch = css[i++];
      if (ch === '}' && !d) break;
      if (ch === '(') d++;
      if (ch === ')') d--;
      s += ch;
    }
    const list = [];
    let cur = '', p = 0;
    for (const ch of s) {
      if (ch === '(') p++;
      if (ch === ')') p--;
      if (ch === ';' && !p) { list.push(cur); cur = ''; } else cur += ch;
    }
    list.push(cur);
    return list.map((x) => x.trim()).filter(Boolean).map((x) => { const k = x.indexOf(':'); return { prop: x.slice(0, k).trim(), val: x.slice(k + 1).trim() }; });
  }
  return block();
}

// ---------- colours ----------
const NAMED = { white: [255, 255, 255, 1], black: [0, 0, 0, 1] };
const COL = /#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\bwhite\b|\bblack\b/g;
function toRgba(s) {
  if (NAMED[s]) return NAMED[s];
  if (s[0] === '#') {
    let h = s.slice(1);
    if (h.length <= 4) h = [...h].map((c) => c + c).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1];
  }
  const p = s.replace(/rgba?\(|\)/g, '').split(/[ ,/]+/).filter(Boolean).map(Number);
  return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
}
const lumOf = ([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
// same tests as the prototype's dkScan
const lum = (c) => { const l = lumOf(c), a = c[3]; return a >= 0.6 || (a >= 0.3 && l < 0.3) ? l : null; };
const vivid = (c) => { if (c[3] < 0.6) return false; const l = lumOf(c); return l >= 0.42 && (Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2])) / 255 > 0.35; };
// invert(1) hue-rotate(180deg) contrast(.84)
function flip([r, g, b, a]) {
  let v = [1 - r / 255, 1 - g / 255, 1 - b / 255];
  const M = [[-0.574, 1.43, 0.144], [0.426, 0.43, 0.144], [0.426, 1.43, -0.856]];
  v = M.map((row) => Math.min(1, Math.max(0, row[0] * v[0] + row[1] * v[1] + row[2] * v[2])));
  v = v.map((x) => Math.min(1, Math.max(0, (x - 0.5) * 0.84 + 0.5)));
  const [R, G, B] = v.map((x) => Math.round(x * 255));
  if (a >= 1) return '#' + [R, G, B].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `rgba(${R}, ${G}, ${B}, ${+a.toFixed(3)})`;
}

// ---------- variables from :root ----------
const VARS = {};
const resolve = (v) => v.replace(/var\((--[\w-]+)\)/g, (m, k) => (VARS[k] !== undefined ? resolve(VARS[k]) : m));

// what kind of background a rule paints (prototype's tone())
// a colour-mix is judged by its main colour: "the hostel colour 10% into white" is a light surface
const mainOfMix = (v) =>
  v.replace(/color-mix\(in srgb,\s*((?:var\([^()]*\)|[^,()]+(?:\([^()]*\))?))\s+(\d+)%,\s*((?:var\([^()]*\)|[^,()]+(?:\([^()]*\))?))\)/g, (m, a, n, b) => (Number(n) < 50 ? b : a));
function tone(decls) {
  let bg = null;
  for (const d of decls) if (/^background(-color|-image)?$/.test(d.prop)) bg = mainOfMix(resolve(d.val));
  if (!bg) return null;
  if (/url\(/.test(bg)) return 'pic';
  // the hostel colour (var(--hg) or var(--hc)), alone or as a gradient layer, is a strong colour panel
  if (/(^|,)\s*var\(--h[cg]\b/.test(bg)) return 'vivid';
  const cols = (bg.match(COL) || []).map(toRgba);
  if (!cols.length) return null;
  if (/gradient/.test(bg)) {
    const ls = cols.map(lum).filter((x) => x != null);
    if (!ls.length) return null;
    const a = ls.reduce((x, y) => x + y, 0) / ls.length;
    if (a >= 0.42 && cols.some(vivid)) return 'vivid';
    return a < 0.42 ? 'dark' : a > 0.85 ? 'light' : null;
  }
  const c = cols[0];
  // see-through white: glass on a teal panel
  if (c[3] < 0.6 && lumOf(c) > 0.9) return 'glass';
  if (vivid(c)) return 'vivid';
  const l = lum(c);
  return l == null ? null : l < 0.42 ? 'dark' : l > 0.85 ? 'light' : null;
}

// ---------- pass 1: variables and kept (dark/brand) panels ----------
const sheets = FILES.filter((f) => fs.existsSync(path.join(SRC, f))).map((f) => ({ f, tree: parse(fs.readFileSync(path.join(SRC, f), 'utf8').replace(/\r\n/g, '\n')) })); // CRLF sources: LF out
const walk = (nodes, fn, ctx = '') => nodes.forEach((n) => (n.kids ? walk(n.kids, fn, ctx + n.at) : n.sel ? fn(n, ctx) : 0));
sheets.forEach(({ tree }) => walk(tree, (r) => { if (/^(:root|html)$/.test(r.sel)) r.decls.forEach((d) => { if (d.prop.startsWith('--')) VARS[d.prop] = d.val; }); }));

const noPseudo = (s) => s.replace(/::?[\w-]+(\([^)]*\))?/g, '');
const parts = (p) => noPseudo(p).trim().split(/\s+|>|\+|~/).filter(Boolean);
const classKey = (c) => (c.match(/\.[\w-]+/g) || []).join('');

// a panel is kept when a one-part selector (like .hero or .btn.pri) paints a dark, bright or photo background; noted per screen size
const KEPT = new Set();
sheets.forEach(({ tree }) => walk(tree, (r, ctx) => {
  const t = tone(r.decls);
  if (t !== 'dark' && t !== 'vivid' && t !== 'pic') return;
  r.sel.split(',').forEach((p) => { const ps = parts(p); if (ps.length === 1 && classKey(ps[0])) KEPT.add(ctx + '|' + classKey(ps[0])); });
}));
const isKept = (key, ctx) => KEPT.has('|' + key) || (!!ctx && KEPT.has(ctx + '|' + key));

// the element itself is a kept panel (exact match, e.g. .btn.pri:hover), or sits inside one
function insideKept(sel, ctx) {
  return sel.split(',').every((p) => {
    const ps = parts(p);
    const last = classKey(ps.pop() || '');
    if (last && isKept(last, ctx)) return true;
    return ps.some((c) => { const k = classKey(c); return k && (isKept(k, ctx) || (c.match(/\.[\w-]+/g) || []).some((x) => isKept(x, ctx))); });
  });
}

// ---------- pass 2: write dark rules ----------
const PRE = ":root[data-theme='dark']";
const prefix = (sel) => sel.split(',').map((p) => {
  p = p.trim();
  if (p.startsWith(':root')) return PRE + p.slice(5);
  if (/^html\b/.test(p)) return PRE + p.slice(4);
  return PRE + ' ' + p;
}).join(',\n');

const BRAND = /^--(teal|teal-dark|green|orange|orange-ink|flow)$/;
const hasCol = (v) => (resolve(v).match(COL) || []).length > 0;
// pictures that must look the same in both themes (the Appearance previews)
const SKIP = /\.ap-prev/;
function darkRule(r, ctx) {
  if (SKIP.test(r.sel)) return '';
  const own = r.decls.filter((d) => PROPS.test(d.prop) || (d.prop.startsWith('--') && !BRAND.test(d.prop) && hasCol(d.val)));
  if (!own.length) return '';
  const t = tone(r.decls);
  const keep = t === 'dark' || t === 'vivid' || t === 'pic' || t === 'glass' || (t !== 'light' && insideKept(r.sel, ctx));
  const hasBg = r.decls.some((d) => /^background/.test(d.prop));
  const out = own.map((d) => {
    let v = d.prop.startsWith('--') ? d.val : resolve(d.val);
    if (!keep) {
      v = resolve(v).replace(COL, (m) => {
        const c = toRgba(m);
        // light text with no background of its own sits on a teal panel: leave it
        if (d.prop === 'color' && !hasBg && lumOf(c) > 0.6) return m;
        // in a gradient that mixes teal and light, only the light part turns dark
        if (/gradient/.test(v) && /^background/.test(d.prop) && c[3] >= 0.6 && lumOf(c) < 0.5) return m;
        // see-through white (glass on teal panels) stays the same
        if (c[3] < 0.6 && lumOf(c) > 0.9) return m;
        return flip(c);
      });
    }
    // text and icons in the hostel's own colour use its lighter tint (--hi, set in dark-fixes.css), so dark colours stay readable
    if (!keep && /^(color|fill)$/.test(d.prop)) v = v.replace(/^var\(--hc\b.*?\)(?=( !important)?$)/, (m) => `var(--hi, ${m})`);
    return `  ${d.prop}: ${v};`;
  });
  return `${prefix(r.sel)} {\n${out.join('\n')}\n}\n`;
}

let css = `/* Dark mode, made from the light styles with the prototype's colour flip.
   Light surfaces and text turn dark; teal panels, bright accents and photos keep their colours.
   Made by scripts/make-dark-css.cjs (npm run dark-css); don't edit by hand. Fixes go in scripts/dark-fixes.css. */\n\n`;
sheets.forEach(({ f, tree }) => {
  const emit = (nodes, ctx) => nodes.map((n) => {
    if (n.kids) { const inner = emit(n.kids, ctx + n.at); return inner.trim() ? `${n.at} {\n${inner.replace(/^(?=.)/gm, '  ')}}\n` : ''; }
    return n.sel ? darkRule(n, ctx) : '';
  }).join('');
  const body = emit(tree, '');
  if (body.trim()) css += `/* ---------- ${f} ---------- */\n` + body;
});
const FIX = path.join(__dirname, 'dark-fixes.css');
if (fs.existsSync(FIX)) css += '\n/* ---------- hand fixes ---------- */\n' + fs.readFileSync(FIX, 'utf8');
fs.writeFileSync(path.join(SRC, 'dark.css'), css);
console.log('dark.css written');
