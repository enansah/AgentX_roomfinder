import { useEffect, useRef, useState } from 'react';

// The phone's Back button. Pop-ups, inner steps and dashboard tabs each add a step to the browser's history
// (same address), so Back closes the pop-up or goes to the last tab instead of leaving the page.

const RUN = Math.random().toString(36).slice(2); // this page load; steps left from an earlier load are ignored
const open = []; // open steps, newest last: { id, back }
let ids = 0;
let skip = 0; // Back presses made here to drop a step closed by a button
let dropping = null; // a closed step waiting to be dropped from history

// Back pressed: close every step above the one we landed on
window.addEventListener('popstate', () => {
  if (skip) return void skip--;
  const here = history.state?.agxStep;
  while (open.length && open[open.length - 1].id !== here) open.pop().back();
  // landed on a step whose pop-up already closed (a button inside it opened another page): go back once more
  if (here && here.startsWith(RUN) && !open.length) history.back();
});

// Adds a history step while `on` is true. Back calls onBack; closing it any other way removes the step again.
export function useBack(onBack, on = true) {
  const cb = useRef(onBack);
  cb.current = onBack;
  useEffect(() => {
    if (!on) return;
    const me = { id: RUN + '-' + ++ids, back: () => cb.current() };
    const st = { ...history.state, agxStep: me.id };
    // a step closed in the same tap as this one opened: reuse its history step
    if (dropping) (clearTimeout(dropping), (dropping = null), history.replaceState(st, ''));
    else history.pushState(st, '');
    open.push(me);
    return () => {
      const i = open.indexOf(me);
      if (i < 0) return; // already closed by Back
      open.splice(i, 1);
      // closed by a button: drop its history step, unless a new page was opened on top of it
      if (history.state?.agxStep === me.id)
        dropping = setTimeout(() => {
          dropping = null;
          skip++;
          history.back();
        }, 0);
    };
  }, [on]);
}

// A tab that Back can return to: each change adds a history step; Back shows the tab before it
export function useBackTab(first) {
  const [tab, setTabNow] = useState(() => history.state?.agxTab || first);
  useEffect(() => {
    const pop = () => setTabNow(history.state?.agxTab || first);
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, [first]);
  const setTab = (t) => {
    if (t === tab) return;
    history.pushState({ ...history.state, agxTab: t, agxStep: undefined }, '');
    setTabNow(t);
  };
  return [tab, setTab];
}
