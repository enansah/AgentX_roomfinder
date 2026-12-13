// Forgiving search: small spelling slips still match ("Kumsi" finds Kumasi), and a "Did you mean" guess when nothing does.
// Free and runs on the phone; no server or AI.

// lower case, no accents or punctuation
export const fold = (t) =>
  String(t || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

// how many letters to change, add, drop or swap to get from a to b
function dist(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

// slips allowed for a typed word of this length (short words must be exact)
const slack = (n) => (n < 4 ? 0 : n < 7 ? 1 : 2);

// a typed word against one word of the text; the last typed word may be half typed
function near(w, x, partial) {
  if (x.startsWith(w)) return true;
  const s = slack(w.length);
  if (!s) return false;
  if (dist(w, x) <= s) return true;
  return partial && x.length > w.length && dist(w, x.slice(0, w.length)) <= s;
}

// how well the typed text matches: 0 starts with it, 1 a word starts with it, 2 inside, 3 with a slip; -1 no match
export function score(typed, text) {
  const q = fold(typed),
    t = fold(text);
  if (!q) return 0;
  if (t.startsWith(q)) return 0;
  if ((' ' + t).includes(' ' + q)) return 1;
  if (t.includes(q) || t.replace(/ /g, '').includes(q.replace(/ /g, ''))) return 2;
  const tw = t.split(' '),
    qw = q.split(' ');
  return qw.every((w, i) => tw.some((x) => near(w, x, i === qw.length - 1))) ? 3 : -1;
}

// the items that match, closest first (items keep their order within the same closeness)
export function rank(typed, items, textOf) {
  return items
    .map((it, i) => [it, score(typed, textOf(it)), i])
    .filter((x) => x[1] >= 0)
    .sort((a, b) => a[1] - b[1] || a[2] - b[2])
    .map((x) => x[0]);
}

// when nothing matched: the name the person most likely meant, or ''
export function didYouMean(typed, names) {
  const full = fold(typed);
  // the whole search, and its longest word ("leggon hall" tries "leggon" too)
  const tries = [full, full.split(' ').sort((a, b) => b.length - a.length)[0]].filter((x, i, l) => x.length >= 3 && l.indexOf(x) === i);
  let best = '',
    bestD = 99;
  for (const q of tries) {
    const most = Math.max(2, Math.floor(q.length / 3));
    for (const name of names) {
      const t = fold(name);
      if (!t) continue;
      const parts = [t, ...t.split(' ')];
      const d = Math.min(...parts.map((p) => Math.min(dist(q, p), p.length > q.length ? dist(q, p.slice(0, q.length)) + 1 : 99)));
      if (d <= most && d < bestD) ((best = name), (bestD = d));
    }
  }
  return best;
}
