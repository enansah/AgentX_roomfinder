import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { useToast } from '../lib/toast.jsx';
import { noteError } from '../lib/errorBuzz.js';
import { agxSound } from '../lib/sound.js';

// Voice notes in chats: the mic button that records one, and the player in a message.
export const VOICE_MAX = 120; // seconds; the note sends itself at 2 minutes
const BARS = 48; // bars in the live sound line while recording
const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

// the sound type this phone or computer can record (Android and Chrome: WebM; iPhone and Safari: MP4)
const TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
const pickType = () => (typeof MediaRecorder === 'undefined' ? null : TYPES.find((t) => MediaRecorder.isTypeSupported?.(t)) ?? '');

// send a recorded note to the server; url is the chat's voice address (…/voice). Returns what the server answered.
export async function postVoice(url, blob, secs) {
  const res = await fetch('/api' + url + (url.includes('?') ? '&' : '?') + 'secs=' + secs, {
    method: 'POST',
    headers: { 'Content-Type': blob.type || 'application/octet-stream' },
    body: blob,
    credentials: 'include',
  }).catch(() => null);
  const data = res ? await res.json().catch(() => ({})) : {};
  if (!res?.ok) {
    const msg = data.error || 'Could not reach AGENTX. Check your internet and try again.';
    noteError(msg);
    throw Object.assign(new Error(msg), { code: data.code });
  }
  return data;
}

// The mic button. Tap to start; while recording, a bar covers the typing row with the time, Delete and Send.
// onSend(blob, secs) sends it (a promise). The parent of the button needs position: relative (the bar fills it).
export function VoiceButton({ onSend, disabled, className = '' }) {
  const say = useToast();
  const [rec, setRec] = useState(null); // { secs } while recording
  const [busy, setBusy] = useState(false);
  const mr = useRef(null);
  const parts = useRef([]);
  const started = useRef(0);
  const tick = useRef(null);
  const keep = useRef(false);
  const [levels, setLevels] = useState([]); // the live sound line: how loud the mic was, newest last (0 to 1)
  const [trash, setTrash] = useState(false); // the bin animation after Delete
  const ac = useRef(null); // the sound reader on the mic (Web Audio)
  const trashT = useRef(null);

  const stopAll = () => {
    clearInterval(tick.current);
    mr.current?.stream.getTracks().forEach((t) => t.stop());
    ac.current?.close().catch(() => {});
    ac.current = null;
  };
  useEffect(() => () => (keep.current = false, clearTimeout(trashT.current), mr.current?.state === 'recording' && mr.current.stop(), stopAll()), []);

  const start = async () => {
    const type = pickType();
    if (type === null || !navigator.mediaDevices?.getUserMedia) return say('This browser cannot record voice notes. Update it, or type your message.');
    agxSound('rec'); // a short blip before the mic opens, so it stays out of the note
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      return say('AGENTX needs your microphone for voice notes. Allow it in your browser, then try again.');
    }
    const r = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32000 });
    parts.current = [];
    r.ondataavailable = (e) => e.data.size && parts.current.push(e.data);
    r.onstop = async () => {
      stopAll();
      const secs = Math.min(VOICE_MAX, Math.round((Date.now() - started.current) / 1000));
      // deleted: the note drops into the bin, then the typing row comes back
      if (!keep.current) {
        trashT.current = setTimeout(() => (setRec(null), setTrash(false)), still() ? 0 : 950);
        return;
      }
      setRec(null);
      if (secs < 1) return say('Hold on a moment longer before you send a voice note.');
      const blob = new Blob(parts.current, { type: (r.mimeType || type || 'audio/webm').split(';')[0] });
      setBusy(true);
      try {
        await onSend(blob, secs);
      } catch (e) {
        say(e.message);
      } finally {
        setBusy(false);
      }
    };
    mr.current = r;
    keep.current = false;
    // read how loud the mic is, for the moving sound line
    let read = null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ac.current = new AC();
      const an = ac.current.createAnalyser();
      an.fftSize = 512;
      ac.current.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      read = () => {
        an.getByteTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += ((v - 128) / 128) ** 2;
        return Math.min(1, Math.sqrt(sum / buf.length) * 4); // speech is quiet: lift it so the bars move
      };
    } catch {
      ac.current = null; // no sound line on this browser; recording still works
    }
    started.current = Date.now();
    r.start(1000);
    navigator.vibrate?.(30);
    setTrash(false);
    setLevels([]);
    setRec({ secs: 0 });
    // about 20 times a second: the time, and a new bar at the right of the sound line
    tick.current = setInterval(() => {
      const secs = (Date.now() - started.current) / 1000;
      setRec({ secs });
      if (read) setLevels((l) => [...l.slice(-(BARS - 1)), read()]);
      if (secs >= VOICE_MAX) finish(true);
    }, 50);
  };
  const finish = (send) => {
    keep.current = send;
    if (!send) setTrash(true);
    agxSound(send ? 'sent' : 'bin'); // the bin's thud lands as the note drops in
    if (mr.current?.state === 'recording') mr.current.stop();
  };

  return (
    <>
      <button
        type="button"
        className={'ib vn-mic ' + className}
        onClick={start}
        disabled={disabled || busy || !!rec}
        aria-label="Record a voice note"
        title="Voice note"
      >
        {busy ? <span className="vn-spin" /> : <Icon name="mic" />}
      </button>
      {rec && (
        <div className={'vn-rec' + (trash ? ' trash' : '')} role="group" aria-label="Recording a voice note">
          {/* Delete: a bin whose lid opens, the note drops in and the lid closes */}
          <button type="button" className="ib vn-del" onClick={() => finish(false)} disabled={trash} aria-label="Delete the voice note" title="Delete">
            <svg className="icon vn-bin" width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
              <path className="vn-lid" d="M3 6h18M9 6V4h6v2" />
              <path d="M6 6l1 15h10l1-15M10 11v6M14 11v6" />
            </svg>
            {trash && (
              <span className="vn-fly" aria-hidden="true">
                <Icon name="mic" size={13} />
              </span>
            )}
          </button>
          <span className="vn-dot" />
          <span className="vn-time">{clock(rec.secs)}</span>
          {/* the sound line: thin bars, as loud as the mic, moving right to left */}
          <span className="vn-wave" aria-hidden="true">
            {levels.map((v, i) => (
              <i key={i} style={{ height: Math.max(3, Math.round(v * 22)) + 'px' }} />
            ))}
          </span>
          {rec.secs > VOICE_MAX - 10 && <span className="vn-hint">Sends at 2:00</span>}
          <button type="button" className="btn pri vn-go" onClick={() => finish(true)} disabled={trash} aria-label="Send the voice note">
            <Icon name="send" size={18} /> Send
          </button>
        </div>
      )}
    </>
  );
}

// only one note plays at a time
let playing = null;

// A voice note in a message. src: where to play it from (null once it expired, after 90 days).
export function VoiceNote({ src, secs, mine }) {
  const say = useToast();
  const audio = useRef(null);
  const [on, setOn] = useState(false);
  const [at, setAt] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => () => audio.current?.pause(), []);
  if (!src)
    return (
      <span className={'vn vn-gone' + (mine ? ' me' : '')}>
        <Icon name="mic" size={16} /> Voice note expired
      </span>
    );

  const toggle = async () => {
    const a = audio.current;
    if (on) return a.pause();
    if (playing && playing !== a) playing.pause();
    playing = a;
    setLoading(true);
    try {
      await a.play();
    } catch {
      say('This voice note could not play. Try again.');
    } finally {
      setLoading(false);
    }
  };
  const seek = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const t = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * secs;
    if (audio.current) audio.current.currentTime = t;
    setAt(t);
  };
  const pct = Math.min(100, (at / secs) * 100);

  return (
    <span className={'vn' + (mine ? ' me' : '')}>
      <audio
        ref={audio}
        src={src}
        preload="none"
        onPlay={() => setOn(true)}
        onPause={() => setOn(false)}
        onEnded={() => (setOn(false), setAt(0))}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)}
        onError={() => (setOn(false), setLoading(false))}
      />
      <button type="button" className="vn-play" onClick={toggle} aria-label={on ? 'Pause' : 'Play voice note'}>
        {loading ? <span className="vn-spin" /> : <Icon name={on ? 'pause' : 'play'} size={16} />}
      </button>
      <span className="vn-bar" onClick={seek} role="slider" aria-label="Position" aria-valuemin={0} aria-valuemax={secs} aria-valuenow={Math.round(at)}>
        <i style={{ width: pct + '%' }} />
      </span>
      <span className="vn-len">{clock(on || at ? at : secs)}</span>
    </span>
  );
}
