// Pages load in parts (code splitting), so the first visit only downloads what that page needs.

// After a new version goes live, an open tab may ask for a part that no longer exists: reload once to get the new version.
const KEY = 'agx-chunk-reload';
export function lazyPage(load) {
  return () =>
    load().then(
      (m) => {
        sessionStorage.removeItem(KEY);
        return m;
      },
      (err) => {
        if (!sessionStorage.getItem(KEY)) {
          sessionStorage.setItem(KEY, '1');
          window.location.reload();
          return new Promise(() => {}); // the page is reloading
        }
        throw err;
      },
    );
}

// Fetch a part ahead of time (on idle or when a link is hovered); errors are ignored, the real visit retries
const asked = new Set();
export function prefetch(load) {
  if (asked.has(load)) return;
  asked.add(load);
  load().catch(() => asked.delete(load));
}

// once the page is quiet, fetch the parts people usually open next
export function whenIdle(fn) {
  const go = () => setTimeout(fn, 0);
  if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 4000 });
  else setTimeout(go, 2500);
}
