// Back to top (as in the prototype): any page, list or panel scrolled well down gets a small round button with an up
// arrow that takes it back up. It shows when you start scrolling back up, and hides again when you scroll down. One button for the whole app, on every site; it follows whatever was scrolled last.
// It sits at the bottom of what was scrolled (in the middle on big pages, at the right on small panels), moves up
// past anything fixed there (a bottom bar, a message box, a Pay bar) or anything you can tap (a Next button),
// and hides while a pop-up covers the spot.

const UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"></path></svg>';

export function startToTop() {
  if (typeof document === 'undefined' || window.__agxTop) return;
  window.__agxTop = true;
  let btn = null;
  let cur = null;
  let raf = 0;
  let tick = 0; // while it shows, look again now and then (a pop-up may have opened over it)
  let up = false; // it shows only while scrolling back up (toward the top), and goes away when scrolling down
  const last = new WeakMap(); // each box's last scroll position, to tell up from down
  const page = () => document.scrollingElement || document.documentElement;

  const hide = () => {
    if (btn) btn.classList.remove('on');
    cur = null;
    if (raf) cancelAnimationFrame(raf);
    clearTimeout(tick);
    raf = 0;
  };
  const make = () => {
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'agx-top';
    btn.setAttribute('aria-label', 'Back to top');
    btn.title = 'Back to top';
    btn.innerHTML = UP;
    btn.addEventListener('click', () => {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (cur) cur.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
      hide();
    });
    document.body.appendChild(btn);
  };

  // a box that scrolls up and down and is big enough to be worth it (the page itself counts)
  const ok = (el) => {
    if (!el || el.nodeType !== 1 || !el.isConnected || el.tagName === 'TEXTAREA' || el === btn) return false;
    if (el === page()) return el.scrollHeight > innerHeight + 60;
    return /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.clientHeight >= 120 && el.scrollHeight > el.clientHeight + 60;
  };
  // is this point on the scrolled box itself, not on something fixed or a pop-up over it?
  const fixedUp = (n, stop) => {
    for (; n && n !== stop && n !== document.body; n = n.parentElement) if (/fixed|sticky/.test(getComputedStyle(n).position)) return true;
    return false;
  };
  // never over something you can tap (a Next button at the end of a form, a link, a field)
  const TAP = 'button, a[href], input, select, textarea, label, [role="button"], [role="switch"], [role="tab"], [tabindex]:not([tabindex="-1"])';
  const onBox = (el, x, y) => {
    const at = document.elementFromPoint(x, y);
    return !!at && el.contains(at) && !fixedUp(at, el) && !at.closest(TAP);
  };

  const place = () => {
    raf = 0;
    const el = cur;
    if (!el || !ok(el)) return hide();
    const whole = el === page();
    const r = whole ? { top: 0, bottom: innerHeight, left: 0, right: innerWidth } : el.getBoundingClientRect();
    const h = whole ? innerHeight : el.clientHeight;
    const big = h >= 420;
    const need = big ? 260 : Math.min(160, h * 0.5);
    const vt = Math.max(r.top, 0);
    const vb = Math.min(r.bottom, innerHeight);
    const vl = Math.max(r.left, 0);
    const vr = Math.min(r.right, innerWidth);
    if (!up || el.scrollTop < need || vb - vt < 100 || vr - vl < 120) return hide();
    const s = big ? 40 : 34;
    const x = big ? (vl + vr) / 2 - s / 2 : vr - s - 12;
    // start just above the bottom; step up past a bottom bar or message box (up to 160px), else stay hidden
    btn.style.visibility = 'hidden';
    let y = vb - s - (big ? 16 : 10);
    const top = Math.max(vt + 8, y - 160);
    // clear all round: its middle and corners, and a 10px gap under it (the raised Add button pokes up from the bar)
    const free = (y) =>
      [
        [s / 2, s / 2],
        [2, 2],
        [s - 2, 2],
        [2, s - 2],
        [s - 2, s - 2],
        [s / 2, s + 10],
      ].every(([dx, dy]) => onBox(el, x + dx, y + dy));
    while (y >= top && !free(y)) y -= 8;
    btn.style.visibility = '';
    if (y < top) {
      btn.classList.remove('on');
    } else {
      btn.classList.toggle('big', big);
      btn.style.left = Math.round(x) + 'px';
      btn.style.top = Math.round(y) + 'px';
      btn.classList.add('on');
    }
    clearTimeout(tick);
    tick = setTimeout(() => !raf && (raf = requestAnimationFrame(place)), 300);
  };

  document.addEventListener(
    'scroll',
    (e) => {
      const el = e.target === document ? page() : e.target;
      if (!ok(el)) return;
      const y = el.scrollTop;
      const was = last.has(el) ? last.get(el) : y;
      last.set(el, y);
      if (y < was - 2) up = true; // moving toward the top
      else if (y > was + 2) up = false; // moving down: out of the way
      else if (el !== cur) up = false;
      if (!btn) make();
      cur = el;
      if (!raf) raf = requestAnimationFrame(place);
    },
    true,
  );
}
