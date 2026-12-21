import { useEffect, useState } from 'react';
import CodeBoxes from './CodeBoxes.jsx';

// The 6-digit code (six boxes), sent by SMS, WhatsApp or email, with a "Send a new code" link that unlocks after 30 seconds.
// onOther: an account with a number and an email can switch where the code goes ("Try a different way").
export default function CodeField({ phone, value, onChange, onResend, devCode, via, onOther }) {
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
  const other = async () => {
    setWait(30);
    await onOther();
  };

  return (
    <div className="field">
      <p className="code-sent">
        Enter the 6-digit code {via === 'email' ? 'emailed' : via === 'whatsapp' ? 'sent by WhatsApp' : 'sent'} to <b>{phone}</b>.
      </p>
      <CodeBoxes value={value} onChange={onChange} />
      {devCode && <small className="dev-note">Development: no code is sent yet. Your code is {devCode}.</small>}
      <button type="button" className="link-btn" onClick={resend} disabled={wait > 0}>
        {wait > 0 ? `Send a new code in ${wait}s` : 'Send a new code'}
      </button>
      {onOther && (
        <button type="button" className="link-btn code-other" onClick={other}>
          Try a different way
        </button>
      )}
    </div>
  );
}
