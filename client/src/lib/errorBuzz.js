// When an error shows up after a tap: the phone buzzes, the message gives a small shake and the page scrolls to it.
// Errors that pop up as a toast buzz too (no scroll, the toast is always in view).
const SEL = '.err, .auth-err, .hs-ed-err';
const ACT_MS = 20000; // only react to errors that follow something the person did
let acted = 0;
let typed = 0;
let lastBuzz = 0;
const recent = []; // messages from failed server calls, so toasts that show them count as errors

// api.js and upload.js note each error they throw
export function noteError(msg) {
  recent.push({ msg, at: Date.now() });
  if (recent.length > 5) recent.shift();
}

function buzz() {
  if (Date.now() - lastBuzz < 800) return;
  lastBuzz = Date.now();
  try {
    navigator.vibrate?.([70, 50, 70]);
  } catch {}
}

const motionOk = () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// buzz, shake, and bring the message into view if it is off screen
function flag(el) {
  const text = el.textContent.trim();
  if (!text || el.dataset.errSeen === text) return;
  el.dataset.errSeen = text;
  if (Date.now() - acted > ACT_MS || Date.now() - typed < 700) return; // not on page load, not while typing
  buzz();
  if (motionOk()) {
    el.classList.remove('err-shake');
    void el.offsetWidth;
    el.classList.add('err-shake');
    el.addEventListener('animationend', () => el.classList.remove('err-shake'), { once: true });
  }
  if (!inView(el)) {
    el.scrollIntoView({ behavior: motionOk() ? 'smooth' : 'auto', block: 'center' });
    setTimeout(() => el.isConnected && !inView(el) && el.scrollIntoView({ block: 'center' }), 700); // some browsers skip smooth scrolling
  }
}

const inView = (el) => {
  const r = el.getBoundingClientRect();
  return r.top >= 70 && r.bottom <= window.innerHeight - 70;
};

function check(node) {
  if (node.nodeType !== 1) node = node.parentElement;
  if (!node) return;
  if (node.matches?.('.toast')) {
    const t = node.textContent.trim();
    if (recent.some((e) => e.msg === t && Date.now() - e.at < 4000)) buzz();
    return;
  }
  const el = node.closest(SEL);
  if (el) return flag(el);
  node.querySelectorAll?.(SEL).forEach(flag);
}

// watch the whole app once
export function startErrorBuzz() {
  const mark = () => (acted = Date.now());
  addEventListener('pointerdown', mark, true);
  addEventListener('submit', mark, true);
  addEventListener('keydown', (e) => (e.key === 'Enter' ? mark() : (typed = Date.now())), true);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'childList') m.addedNodes.forEach(check);
      else check(m.target);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
