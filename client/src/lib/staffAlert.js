import { agxSound, setSoundOff, soundOff } from './sound.js';

// Staff site chat alerts: which chat is on screen, the mute switch (the same "Sounds" setting as everyone's, lib/sound.js),
// and a soft sound at most once every 5 seconds.
let viewing = ''; // the chat open in front of the staff member ('' when none)
let lastAt = 0;

export const setViewing = (id) => (viewing = String(id || ''));
export const isViewing = (id) => !document.hidden && viewing === String(id);

export const isMuted = () => soundOff();
export const setMuted = (staffId, on) => setSoundOff(on);

// the "new message" sound, unless muted or one played in the last 5 seconds
export function chatDing(staffId) {
  if (isMuted(staffId) || Date.now() - lastAt < 5000) return;
  lastAt = Date.now();
  agxSound('msg');
}
