import { useLayoutEffect, useState } from 'react';

const WATCH = 1500; // how long after opening a page late-loading cards still come in
const STEP_MAX = 12; // cards after this come in together
// the page's heading icon (Homes and Hostels), or a pop-up's photo or logo; on other pages only these bounce
const HEAD =
  'h1 .icon, .hero-ic .icon, .lr-hero-ic .icon, .lp-plan-ic .icon, .hs-h2-ic .icon, .hs-gate-ic .icon, .auth-ic .icon, .mp2-bub .icon, .hs-mh > .hs-ava, .hs-pubband > .hs-logo';

// the cards of a page: go down through single wrappers until a box holds several things, and take those
function frames(root) {
  let box = root;
  while (box.children.length === 1 && box.firstElementChild.children.length) box = box.firstElementChild;
  const shown = (list) => list.filter((c) => c.offsetParent !== null || getComputedStyle(c).position === 'fixed');
  let list = shown([...box.children]);
  // one or two columns of cards (like Home): the cards in them come in one by one
  if (list.length <= 2 && list.every((c) => c.children.length >= 3)) list = shown(list.flatMap((c) => [...c.children]));
  return list;
}

// Page entry: when `key` changes (or the page area first shows), its cards slide up one after another and its icons
// bounce in as their card arrives: every icon on a home page (`all`), only the heading icon elsewhere.
// Icons with their own movement (a bell rings, a door opens) use that instead of the bounce.
// Give the returned ref to the page area. The look is in styles.css.
export function useIconPop(key, all) {
  const [el, setEl] = useState(null);
  useLayoutEffect(() => {
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let n = 0;
    const seen = new WeakSet();
    const marked = [];
    const clear = () => marked.forEach((m) => m.classList.remove('ic-fr', 'ic-ic'));
    // each piece loses its class when its own entry ends, so later animations are left alone
    const done = (e) => {
      if (e.target !== e.currentTarget) return;
      e.target.classList.remove('ic-fr', 'ic-ic');
      e.target.removeEventListener('animationend', done);
    };
    const mark = (node, cls) => {
      if (seen.has(node)) return;
      seen.add(node);
      marked.push(node);
      node.classList.add(cls);
      node.addEventListener('animationend', done);
    };
    const scan = () => {
      for (const f of frames(el)) {
        if (seen.has(f)) continue;
        // a box whose cards already move in on their own (a form inside the layout) stays still, so nothing moves twice
        if (f.querySelector('.ic-fr')) {
          seen.add(f);
          continue;
        }
        // a wrapper that slid in while loading stops once its own cards show, so nothing moves twice
        const up = f.parentElement.closest('.ic-fr');
        if (up && el.contains(up)) up.classList.remove('ic-fr');
        f.style.setProperty('--ic-i', Math.min(n++, STEP_MAX));
        mark(f, 'ic-fr');
      }
      el.querySelectorAll(all ? '.icon' : HEAD).forEach((i) => mark(i, 'ic-ic'));
    };
    scan();
    // cards that load in just after opening join in too
    const obs = new MutationObserver(scan);
    obs.observe(el, { childList: true, subtree: true });
    const t = setTimeout(() => obs.disconnect(), WATCH);
    const end = setTimeout(clear, WATCH + 1500); // anything whose end was missed
    return () => {
      clearTimeout(t);
      clearTimeout(end);
      obs.disconnect();
      clear();
    };
  }, [key, el, all]);
  return setEl;
}
