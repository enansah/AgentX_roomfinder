// The last "Keep me signed in" choice on this phone or computer, saved when a sign-in goes through.
// Kept ticked: the box isn't shown again. Unticked: it shows every time, unticked, until they tick it.
const KEY = 'agx-keep';

// true (kept), false (unticked) or null (never signed in here)
export const keepChoice = () => {
  try {
    const v = localStorage.getItem(KEY);
    return v === null ? null : v === '1';
  } catch {
    return null;
  }
};
export const saveKeep = (on) => {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    // private browsing: the box just shows again
  }
};

// how the box starts, and whether to show it
export const keepStart = () => keepChoice() !== false;
export const askKeep = () => keepChoice() !== true;
