import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';

// Google's sign-in script and the app's Google client ID, each fetched once for the whole app
let gsi;
const loadGsi = () =>
  (gsi ||= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => ok(window.google);
    s.onerror = () => ((gsi = null), no(new Error('Google did not load')));
    document.head.appendChild(s);
  }));
let idAsk;
const googleId = () => (idAsk ||= api('/auth/google-id').catch(() => ((idAsk = null), { id: '' })));

const WAIT_MS = 2000; // the "Please wait" screen stays at least this long

// "Continue with Google", under an "or" line (or: false leaves it out): Google's own button; onToken gets the signed answer for the server.
// After Google answers, a "Please wait" screen shows for 2 seconds, then stays while the server signs them in.
// waitText: what it says (signing in, creating the account, or linking Google).
// Hidden while Google isn't set up. While developing without a client ID, a test button asks for an email instead.
export default function GoogleBtn({ onToken, text = 'continue_with', busy = false, or = true, waitText }) {
  const box = useRef(null);
  const live = useRef(true);
  const [cfg, setCfg] = useState(null);
  const [dev, setDev] = useState(null); // the test email box, while developing
  const [wait, setWait] = useState(false);
  // Google answered: the wait screen for 2 seconds, then onToken (it signs in and moves on, or shows an error)
  const cb = useRef(null);
  cb.current = async (credential) => {
    setWait(true);
    try {
      await new Promise((ok) => setTimeout(ok, WAIT_MS));
      await onToken(credential);
    } finally {
      if (live.current) setWait(false);
    }
  };

  useEffect(() => {
    let on = true;
    live.current = true;
    googleId().then((c) => on && setCfg(c));
    return () => {
      on = false;
      live.current = false;
    };
  }, []);

  // Google's real button, drawn invisibly over our own look (Google's button can't take our shape or colours)
  useEffect(() => {
    if (!cfg?.id || !box.current) return;
    let on = true;
    loadGsi()
      .then((g) => {
        if (!on || !box.current) return;
        g.accounts.id.initialize({ client_id: cfg.id, callback: (r) => cb.current(r.credential), ux_mode: 'popup', auto_select: false });
        const dark = document.documentElement.dataset.theme === 'dark';
        g.accounts.id.renderButton(box.current, {
          type: 'standard',
          theme: dark ? 'filled_black' : 'outline',
          size: 'large', // 40px tall, the height of our button under it
          text,
          shape: 'pill',
          logo_alignment: 'center',
          width: Math.min(400, box.current.offsetWidth || 280),
        });
      })
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [cfg, text]);

  if (!cfg || (!cfg.id && !cfg.dev)) return null;
  const words = { signup_with: 'Sign up with Google', signin_with: 'Sign in with Google' }[text] || 'Continue with Google';
  const waiting = waitText || (text === 'signup_with' ? 'Creating your account with Google' : 'Signing you in with Google');
  const line = (
    <div className="or-line">
      <span>or</span>
    </div>
  );
  // or: the "or" line above the button; 'after' puts it below, when Google comes first
  return (
    <div className="g-wrap">
      {or === true && line}
      {cfg.id ? (
        <div className="g-btn" aria-busy={busy}>
          <span className="btn sec g-dev g-face" aria-hidden="true">
            <GLogo /> {words}
          </span>
          <div ref={box} className="g-real" />
        </div>
      ) : dev === null ? (
        <button type="button" className="btn sec g-dev" disabled={busy} onClick={() => setDev('')}>
          <GLogo /> {words}
        </button>
      ) : (
        <div className="g-devbox">
          <input
            type="email"
            autoFocus
            placeholder="Development: a test Google email"
            value={dev}
            onChange={(e) => setDev(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), dev.includes('@') && cb.current('dev:' + dev.trim() + ':'))}
          />
          <button type="button" className="btn sec sm" disabled={busy || !dev.includes('@')} onClick={() => cb.current('dev:' + dev.trim() + ':')}>
            Use
          </button>
        </div>
      )}
      {or === 'after' && line}
      {wait && (
        <div className="g-wait" role="status" aria-live="polite">
          <div className="g-wait-card">
            <span className="g-wait-ring">
              <GLogo />
            </span>
            <b>Please wait</b>
            <span>{waiting}…</span>
          </div>
        </div>
      )}
    </div>
  );
}

// Google's "G", for the test button
function GLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
