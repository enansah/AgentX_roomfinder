import { useCallback, useRef } from 'react';

// Front-page picture (the map with its price tags and floating cards): on tablets and PCs it is one group that grows
// or shrinks to fill the space it has, so at any window size the tags and cards stay on the same spots of the map
// and nothing gets squeezed. Sets --fit (the group's scale) on the stage; phones keep their own fixed sizes.
// w, h: the group's size before scaling; top: the space the top bar takes; max: never bigger than this.
// topNarrow: the same for windows under 900px (map above the card).
export function useFitStage({ w = 390, h = 486, top = 140, topNarrow = 70, min = 0.55, max = 1.6, wide = 0.92 } = {}) {
  const obs = useRef(null);
  return useCallback(
    (box) => {
      obs.current?.disconnect();
      if (!box) return;
      const stage = box.querySelector('[data-fit]');
      const fit = () => {
        if (window.innerWidth < 768) return stage.style.removeProperty('--fit');
        const r = box.getBoundingClientRect();
        // tablets (map above the card) have only the top bar above the map; side by side, the map clears the bar and the corner
        const room = window.innerWidth < 900 ? topNarrow : top;
        const s = Math.min((r.width * wide) / w, (r.height - room) / h);
        stage.style.setProperty('--fit', Math.max(min, Math.min(max, s)).toFixed(3));
      };
      obs.current = new ResizeObserver(fit);
      obs.current.observe(box);
      fit();
    },
    [w, h, top, topNarrow, min, max, wide],
  );
}
