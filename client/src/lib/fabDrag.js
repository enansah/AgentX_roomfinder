import { useEffect, useRef, useState } from 'react';

// Round chat buttons can be dragged anywhere on the screen; a tap still opens them. Each button remembers its spot.
export function useFabDrag(key) {
  const ref = useRef(null);
  const moved = useRef(false);
  const [at, setAt] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('agx-fab-' + key)) || null;
    } catch {
      return null;
    }
  });

  // keep the button on screen when the window gets smaller (or the phone turns)
  useEffect(() => {
    if (!at) return;
    const fit = () => {
      const el = ref.current;
      if (!el) return;
      const W = document.documentElement.clientWidth,
        H = document.documentElement.clientHeight;
      const r = Math.max(6, Math.min(at.r, W - el.offsetWidth - 6)),
        b = Math.max(6, Math.min(at.b, H - el.offsetHeight - 6));
      if (r !== at.r || b !== at.b) setAt({ r, b });
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [at]);

  // follow the finger once it has moved a little; let go to drop it there
  const onPointerDown = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    const el = ref.current;
    const r0 = el.getBoundingClientRect();
    const W = document.documentElement.clientWidth,
      H = document.documentElement.clientHeight;
    const sx = e.clientX,
      sy = e.clientY;
    let last = null;
    moved.current = false;
    const mv = (ev) => {
      const dx = ev.clientX - sx,
        dy = ev.clientY - sy;
      if (!moved.current && Math.hypot(dx, dy) < 6) return;
      moved.current = true;
      el.classList.add('fab-drag');
      if (ev.cancelable) ev.preventDefault();
      const left = Math.min(Math.max(r0.left + dx, 6), W - r0.width - 6),
        top = Math.min(Math.max(r0.top + dy, 6), H - r0.height - 6);
      last = { r: Math.round(W - left - r0.width), b: Math.round(H - top - r0.height) };
      el.style.right = last.r + 'px';
      el.style.bottom = last.b + 'px';
    };
    const up = () => {
      document.removeEventListener('pointermove', mv);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      el.classList.remove('fab-drag');
      if (!last) return;
      setAt(last);
      localStorage.setItem('agx-fab-' + key, JSON.stringify(last));
    };
    document.addEventListener('pointermove', mv, { passive: false });
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
  };

  // a drag is not a tap: don't open the chat when it is dropped
  const onClickCapture = (e) => {
    if (!moved.current) return;
    moved.current = false;
    e.stopPropagation();
    e.preventDefault();
  };

  return { ref, onPointerDown, onClickCapture, style: at ? { right: at.r, bottom: at.b } : undefined };
}
