// A small PDF maker for rent receipts and statements: A4 pages with Helvetica text, lines, boxes and QR codes.
// No library needed. Positions are in points from the top left (A4 is 595 × 842). The cedi sign is drawn as a C
// with a stroke, since the built-in PDF fonts have no ₵.

export const PAGE_W = 595;
export const PAGE_H = 842;

// character widths (thousandths of the font size) for ASCII 32–126, from the standard Helvetica font files
const ASCII_W = {
  regular: [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278,
    278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722,
    667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556,
    556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
  ],
  bold: [
    278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333,
    333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722,
    667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611,
    611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
  ],
};
// a few non-ASCII characters the PDF fonts have (WinAnsi code and width); anything else prints as ?
const EXTRA = { '–': [0x96, 556], '—': [0x97, 1000], '‘': [0x91, 222], '’': [0x92, 222], '“': [0x93, 333], '”': [0x94, 333], '•': [0x95, 350], '…': [0x85, 1000], '·': [0xb7, 278] };

// the font code of a character, and its width
function glyph(ch, bold) {
  const c = ch.codePointAt(0);
  if (c >= 32 && c <= 126) return [c, ASCII_W[bold ? 'bold' : 'regular'][c - 32]];
  if (EXTRA[ch]) return EXTRA[ch];
  if (c >= 0xa0 && c <= 0xff) return [c, 556]; // accented letters (é, ü…)
  return [63, 556]; // ?
}

// how wide a text is, in points
export function textWidth(s, size, bold = false) {
  let w = 0;
  for (const ch of String(s)) w += ch === '₵' ? glyph('C', bold)[1] : glyph(ch, bold)[1];
  return (w * size) / 1000;
}

// split a text into lines no wider than max points
export function wrap(s, max, size, bold = false) {
  const lines = [];
  let line = '';
  for (const word of String(s).split(/\s+/).filter(Boolean)) {
    const next = line ? line + ' ' + word : word;
    if (line && textWidth(next, size, bold) > max) (lines.push(line), (line = word));
    else line = next;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

// "#1d6f8a" → "0.114 0.435 0.541"
const rgb = (hex) =>
  [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
const n = (v) => Number(v.toFixed(2));

export class Pdf {
  constructor() {
    this.pages = [];
    this.addPage();
  }

  addPage() {
    this.ops = [];
    this.pages.push(this.ops);
  }

  // text at x, with its baseline at y; align right or center around x
  text(x, y, s, { size = 10, bold = false, color = '#1b2326', align = 'left' } = {}) {
    s = String(s ?? '');
    const w = textWidth(s, size, bold);
    if (align === 'right') x -= w;
    if (align === 'center') x -= w / 2;
    const font = bold ? '/F2' : '/F1';
    // the text in pieces around each ₵, which is drawn as C plus a stroke
    for (const [i, part] of s.split('₵').entries()) {
      if (i > 0) {
        const cw = textWidth('C', size, bold);
        this.ops.push(`BT ${font} ${size} Tf ${rgb(color)} rg ${n(x)} ${n(PAGE_H - y)} Td <43> Tj ET`);
        this.line(x + cw * 0.54, y + size * 0.16, x + cw * 0.54, y - size * 0.86, { color, width: size * (bold ? 0.09 : 0.07) });
        x += cw;
      }
      if (!part) continue;
      const hex = [...part].map((ch) => glyph(ch, bold)[0].toString(16).padStart(2, '0')).join('');
      this.ops.push(`BT ${font} ${size} Tf ${rgb(color)} rg ${n(x)} ${n(PAGE_H - y)} Td <${hex}> Tj ET`);
      x += textWidth(part, size, bold);
    }
    return w;
  }

  // a box; fill and/or stroke colours
  rect(x, y, w, h, { fill, stroke, width = 1 } = {}) {
    const box = `${n(x)} ${n(PAGE_H - y - h)} ${n(w)} ${n(h)} re`;
    if (fill && stroke) this.ops.push(`${rgb(fill)} rg ${rgb(stroke)} RG ${width} w ${box} B`);
    else if (fill) this.ops.push(`${rgb(fill)} rg ${box} f`);
    else this.ops.push(`${rgb(stroke || '#000000')} RG ${width} w ${box} S`);
  }

  line(x1, y1, x2, y2, { color = '#d5dde0', width = 1 } = {}) {
    this.ops.push(`${rgb(color)} RG ${n(width)} w ${n(x1)} ${n(PAGE_H - y1)} m ${n(x2)} ${n(PAGE_H - y2)} l S`);
  }

  // a QR code from qrcode-generator, size points wide, top left at x, y
  qr(x, y, code, size) {
    const count = code.getModuleCount();
    const cell = size / count;
    for (let r = 0; r < count; r++) {
      let c = 0;
      while (c < count) {
        if (!code.isDark(r, c)) {
          c++;
          continue;
        }
        // one box for each run of dark squares in a row
        let end = c;
        while (end < count && code.isDark(r, end)) end++;
        this.ops.push(`0 0 0 rg ${n(x + c * cell)} ${n(PAGE_H - y - (r + 1) * cell)} ${n((end - c) * cell + 0.05)} ${n(cell + 0.05)} re f`);
        c = end;
      }
    }
  }

  // the finished file
  toBuffer(title = 'AGENTX') {
    const objs = [];
    const add = (body) => objs.push(body) && objs.length;
    const catalog = add('');
    const pagesId = add('');
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const kids = this.pages.map((ops) => {
      const stream = ops.join('\n');
      const content = add(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
      return add(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R >>`,
      );
    });
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
    const info = add(`<< /Title <${Buffer.from('\ufeff' + title, 'utf16le').swap16().toString('hex')}> /Producer (AGENTX) >>`);

    let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
    const offsets = [];
    objs.forEach((body, i) => {
      offsets.push(Buffer.byteLength(out, 'latin1'));
      out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    });
    const xref = Buffer.byteLength(out, 'latin1');
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(out, 'latin1');
  }
}
