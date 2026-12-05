import { useEffect, useState } from 'react';

// The 6-digit SMS code box, with a "Send a new code" link that unlocks after 30 seconds
export default function CodeField({ phone, value, onChange, onResend, devCode }) {
  const [wait, setWait] = useState(30);

  // count down once a second until the resend link unlocks
  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const resend = async () => {
    setWait(30);
    await onResend();
  };

  return (
    <div className="field">
      <p className="code-sent">
        Enter the 6-digit code sent to <b>{phone}</b>.
      </p>
      <input
        className="code-in"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        placeholder="••••••"
        aria-label="6-digit code"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        autoFocus
      />
      {devCode && <small className="dev-note">Development: no SMS is sent yet. Your code is {devCode}.</small>}
      <button type="button" className="link-btn" onClick={resend} disabled={wait > 0}>
        {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
      </button>
    </div>
  );
}
