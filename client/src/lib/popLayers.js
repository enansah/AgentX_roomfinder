// One pop-up at a time, on every site.
// When a pop-up opens from another one, the first is hidden (it keeps what was typed in it) and the new one
// takes its place, with a back arrow at the top left that returns to the one before.
//  - back arrow, or the phone's Back button: back to the pop-up before
//  - ✕, Cancel, Close, tapping outside or Esc: closes them all (it doesn't go back to the one before)
// It watches the page for pop-up backgrounds, so every kind of pop-up follows it without changes of its own.

// full-screen pop-ups (their background closes them when tapped); small menus and drop-downs aren't pop-ups here
// (a sign-up shown as a full page is a page, not a pop-up)
const BG = ':is(.sheet-bg, .dlg-bg, .shr-bg, .lg-bg, .hs-modal-bg):not(.ijpage)';
// where the back arrow goes: the pop-up's head row, or its title
const HEAD = ':scope > :is(.sheet-head, .hs-mh, .lg-h, .shr-h, h2), :scope > .ij-band > .ij-top';
const BACK_SVG =
  '<svg class="icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>';

let layers = []; // open pop-up backgrounds, oldest first
let ours = 0; // clicks made here (closing the ones below): not a tap by the person

// tap a pop-up's background, the way each pop-up closes itself
const shut = (bg) => {
  if (!bg.isConnected) return;
  ours++;
  try {
    bg.click();
  } finally {
    ours--;
  }
};

// close every pop-up still open below the top one (after the top one has closed itself)
function closeAll() {
  const below = layers.slice(0, -1).reverse();
  setTimeout(() => below.forEach(shut), 0);
}

// the back arrow on the top pop-up
function backBtn() {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ib gh pop-back';
  b.setAttribute('aria-label', 'Back to the last pop-up');
  b.innerHTML = BACK_SVG;
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    const top = layers[layers.length - 1];
    if (top) shut(top);
  });
  return b;
}

// match the list to the page: hide all but the newest, and give the newest a back arrow when there's one below it
function sync() {
  const now = [...document.querySelectorAll(BG)];
  layers = layers.filter((el) => now.includes(el));
  for (const el of now) if (!layers.includes(el)) layers.push(el);
  layers.forEach((el, i) => {
    const top = i === layers.length - 1;
    el.classList.toggle('pop-under', !top);
    el.classList.toggle('pop-top', top && i > 0);
    const box = el.firstElementChild;
    if (!box) return;
    const has = box.querySelector(':scope .pop-back');
    if (top && i > 0) {
      if (!has || has.closest(BG) !== el) {
        const head = box.querySelector(HEAD);
        const b = backBtn();
        if (head) head.insertBefore(b, head.firstChild);
        else box.insertBefore(b, box.firstChild);
        box.classList.add('pop-hasback');
      }
    } else if (has && has.closest(BG) === el) {
      has.remove();
      box.classList.remove('pop-hasback');
    }
  });
}

// is this tap a "close" (✕, Cancel, Close or the background itself) on the top pop-up?
function isClose(e, top) {
  if (e.target === top) return true;
  const btn = e.target.closest?.('button');
  if (!btn || !top.contains(btn) || btn.classList.contains('pop-back')) return false;
  const name = (btn.getAttribute('aria-label') || btn.textContent || '').trim();
  return /^(close|cancel|not now)\b/i.test(name);
}

export function startPopLayers() {
  new MutationObserver(sync).observe(document.body, { childList: true, subtree: true });
  sync();
  // a close on a pop-up that has others under it closes them all
  document.addEventListener(
    'click',
    (e) => {
      if (ours || layers.length < 2) return;
      if (isClose(e, layers[layers.length - 1])) closeAll();
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && layers.length > 1) {
        const top = layers[layers.length - 1];
        closeAll();
        setTimeout(() => shut(top), 0); // pop-ups with no Esc of their own
      }
    },
    true,
  );
}
