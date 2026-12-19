// Short sounds made in the browser, no audio files (same notes as the prototype):
// 'enter' a bright three-note rise on signing in, 'exit' a soft two-note fall on signing out or closing the chat,
// 'msg' a soft rising pop when the chat opens, 'reject' a low falling buzz when a payment fails,
// voice notes: 'rec' a short high blip when recording starts, 'bin' a soft low thud when it is deleted,
// 'sent' a quick upward swish when it is sent.
let ac = null;
// the "Sounds" switch (in the alerts settings): off mutes every sound here. Kept on this device.
const OFF = 'agx-sound-off';
export const soundOff = () => localStorage.getItem(OFF) === '1';
export const setSoundOff = (off) => (off ? localStorage.setItem(OFF, '1') : localStorage.removeItem(OFF));
export function agxSound(kind) {
  if (soundOff()) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = ac || new AC();
    if (ac.state === 'suspended') ac.resume();
    const notes =
      kind === 'enter'
        ? [
            [523, 0, 0.14, 'triangle', 0.16],
            [659, 0.11, 0.14, 'triangle', 0.16],
            [784, 0.22, 0.32, 'triangle', 0.18],
            [1047, 0.22, 0.32, 'sine', 0.06],
          ]
        : kind === 'rec'
          ? [
              [520, 0, 0.06, 'sine', 0.09],
              [700, 0.05, 0.08, 'sine', 0.09],
            ]
          : kind === 'bin'
            ? [
                [220, 0.62, 0.12, 'sine', 0.16],
                [150, 0.7, 0.16, 'sine', 0.13],
              ]
            : kind === 'sent'
              ? [
                  [900, 0, 0.07, 'sine', 0.08],
                  [1400, 0.05, 0.12, 'sine', 0.07],
                ]
              : kind === 'reject'
          ? [
              [330, 0, 0.16, 'sawtooth', 0.12],
              [220, 0.18, 0.3, 'sawtooth', 0.12],
            ]
          : kind === 'exit'
            ? [
                [784, 0, 0.12, 'triangle', 0.18],
                [523, 0.12, 0.26, 'triangle', 0.16],
              ]
            : [
                [660, 0, 0.07, 'sine', 0.18],
                [990, 0.07, 0.12, 'sine', 0.16],
              ];
    notes.forEach(([hz, at, len, type, vol]) => {
      const o = ac.createOscillator(),
        g = ac.createGain(),
        t = ac.currentTime + at;
      o.type = type;
      o.frequency.setValueAtTime(hz, t);
      if (kind === 'reject' || kind === 'exit' || kind === 'bin') o.frequency.linearRampToValueAtTime(hz * (kind === 'exit' ? 0.9 : 0.85), t + len);
      if (kind === 'sent') o.frequency.exponentialRampToValueAtTime(hz * 1.5, t + len);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g);
      g.connect(ac.destination);
      o.start(t);
      o.stop(t + len + 0.02);
    });
  } catch {
    // no sound on this browser; nothing else changes
  }
}

// the enter sound, only after a real tap or key press on this page, so a reload that restores a session stays quiet
let lastEnter = 0;
export function enterSound() {
  const acted = !navigator.userActivation || navigator.userActivation.hasBeenActive;
  if (!acted || Date.now() - lastEnter < 1000) return; // once, even when React runs the effect twice
  if (Date.now() - (window.__agxPulled || 0) < 3000) return; // a pull-to-refresh reopened the page
  lastEnter = Date.now();
  agxSound('enter');
}
