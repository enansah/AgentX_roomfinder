// Take the person to what's wrong on a form: scroll the field with the problem into view, flash it red,
// put the cursor in it, and buzz the phone where the browser allows it (Android; iPhones don't vibrate from the web).
// `key` matches a data-err="…" on the field; without one, the error message itself is shown.
export function goToError(root, key) {
  // wait for the error to render before looking for it
  requestAnimationFrame(() => {
    const box = root || document;
    const el = (key && box.querySelector('[data-err="' + key + '"]')) || box.querySelector('[role="alert"], .err');
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('to-err');
    void el.offsetWidth; // restart the flash on a second try
    el.classList.add('to-err');
    setTimeout(() => el.classList.remove('to-err'), 1400);
    // only a text field gets the cursor (a label around one, or a row marked data-focus); a card of photos or choices just shows
    const field = el.matches('input, textarea') ? el : el.matches('label, [data-focus]') ? el.querySelector('input, textarea') : null;
    // after the scroll: focusing during a smooth scroll stops it part way in Chrome.
    // Some browsers skip smooth scrolling, so if the field still isn't on screen it jumps there.
    setTimeout(() => {
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) el.scrollIntoView({ block: 'center' });
      if (field) field.focus({ preventScroll: true });
    }, 450);
    try {
      navigator.vibrate?.([70, 50, 70]);
    } catch {
      // some browsers refuse; the scroll and flash still show it
    }
  });
}
