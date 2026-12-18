import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { useToast } from '../lib/toast.jsx';
import { noteError } from '../lib/errorBuzz.js';

// Voice notes in chats: the mic button that records one, and the player in a message.
export const VOICE_MAX = 120; // seconds; the note sends itself at 2 minutes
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

  const stopAll = () => {
    clearInterval(tick.current);
    mr.current?.stream.getTracks().forEach((t) => t.stop());
  };
  useEffect(() => () => (keep.current = false, mr.current?.state === 'recording' && mr.current.stop(), stopAll()), []);

  const start = async () => {
    const type = pickType();
    if (type === null || !navigator.mediaDevices?.getUserMedia) return say('This browser cannot record voice notes. Update it, or type your message.');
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
      setRec(null);
      if (!keep.current) return;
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
    started.current = Date.now();
    r.start(1000);
    navigator.vibrate?.(30);
    setRec({ secs: 0 });
    tick.current = setInterval(() => {
      const secs = (Date.now() - started.current) / 1000;
      setRec({ secs });
      if (secs >= VOICE_MAX) finish(true);
    }, 250);
  };
  const finish = (send) => {
    keep.current = send;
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
        <div className="vn-rec" role="group" aria-label="Recording a voice note">
          <button type="button" className="ib vn-del" onClick={() => finish(false)} aria-label="Delete the voice note" title="Delete">
            <Icon name="trash" />
          </button>
          <span className="vn-dot" />
          <span className="vn-time">{clock(rec.secs)}</span>
          <span className="vn-hint">{rec.secs > VOICE_MAX - 10 ? 'Sends at 2:00' : 'Recording…'}</span>
          <button type="button" className="btn pri vn-go" onClick={() => finish(true)} aria-label="Send the voice note">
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
