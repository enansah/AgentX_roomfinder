// Cards come into place one after another as they show up: they fade in, rise a little and settle from slightly smaller.
// Runs on top of the cards' own floating motion (the browser adds the two together), so nothing jumps.
// Groups: room and hostel list cards, the picture side of the Homes and Hostels welcome pages, and their white card.
const GROUPS = [
  { order: ['.rrow-w', '.hs-find'], step: 70, rise: 14 },
  { order: ['.wmap', '.wpin', '.wcard', '.wpaid'], step: 110, rise: 0 },
  { order: ['.hsw-ring', '.hsw-ph', '.hsw-rows i', '.hsw-av b'], step: 80, rise: 0 },
  // the welcome card: heading, line, who it's for, then the buttons
  {
    order: ['.wpanel > .wh1', '.wpanel > .wsub', '.wfor > *', '.wbtns > .wfind', '.wland > .btn', '.wbtns > .winv', '.wbtns > .hsw-me'],
    step: 70,
    rise: 14,
  },
  { order: ['.hsw-panel > h1', '.hsw-panel > p', '.hsw-pri', '.hsw-two > .btn', '.hsw-btns > .winv', '.hsw-btns > .hsw-me'], step: 70, rise: 14 },
];
const MAX_STEPS = 10;
const seen = new WeakSet();

const onScreen = (el) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
};

// fade in, then rise and grow into place (added on top of any motion the card already has)
function enter(el, delay, g) {
  const t = { duration: 480, delay, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'backwards' };
  el.animate([{ opacity: 0 }, { opacity: 1 }], { ...t, duration: 380 });
  el.animate(
    [
      { translate: '0 ' + g.rise + 'px', scale: '0.94' },
      { translate: '0 0', scale: '1' },
    ],
    { ...t, composite: 'add' },
  );
}

// the cards of each group that are new and on screen, in the group's order.
// A card that shows up just after the others (a "Please wait" row swapped for the real one) takes its turn in the same line.
function scan(root) {
  const now = performance.now();
  for (const g of GROUPS) {
    const fresh = [];
    for (const sel of g.order)
      root.querySelectorAll(sel).forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        if (!el.closest('.ic-fr') && onScreen(el)) fresh.push(el); // skip if a page frame already moves it, or it is off screen
      });
    if (!fresh.length) continue;
    if (!(now - g.t0 < 1200)) ((g.t0 = now), (g.n = 0));
    for (const el of fresh) enter(el, Math.max(0, Math.min(g.n++, MAX_STEPS) * g.step - (now - g.t0)), g);
  }
}

// watch the whole app once
export function startCascade() {
  if (!Element.prototype.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // runs before the screen is drawn, so a new card never shows for a moment before it moves in
  new MutationObserver(() => scan(document.body)).observe(document.body, { childList: true, subtree: true });
}
