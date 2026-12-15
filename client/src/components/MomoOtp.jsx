import { useState } from 'react';
import Icon from './Icon.jsx';
import CodeBoxes from './CodeBoxes.jsx';
import { api } from '../lib/api.js';

// Some networks (Telecel Cash) text a one-time code before the MoMo prompt. The pay screen shows this
// while the payment waits for it; url is the payment's address (/payments/REF or /student/pay/REF).
// After the code goes through, the screen's own check carries on (the PIN prompt, then paid or not).
// onCancel: for screens with no Cancel button of their own.
export default function MomoOtp({ url, phone, onSent, onCancel }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // send the code; the six boxes send it by themselves when full
  const send = async (otp = code) => {
    if (!/^\d{6}$/.test(otp)) return setError('Enter the 6-digit code from the text message.');
    setBusy(true);
    setError('');
    try {
      await api(url + '/otp', { method: 'POST', body: { otp } });
      onSent();
    } catch (e) {
      setError(e.message);
      setCode('');
    } finally {
      setBusy(false);
    }
  };
  const type = (v) => {
    setCode(v);
    setError('');
    if (v.length === 6 && !busy) send(v);
  };

  return (
    <form
      className="lpp-wait momo-otp"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <span className="momo-otp-ic">
        <Icon name="chat" />
      </span>
      <b>Enter the code from your network</b>
      <small>Your network texted a code to {phone}. Type it here, then approve the prompt with your MoMo PIN.</small>
      <CodeBoxes value={code} onChange={type} />
      {error && (
        <span className="err" role="alert">
          {error}
        </span>
      )}
      <button className="btn block lpp-go" disabled={busy}>
        {busy ? 'Checking…' : 'Continue'}
      </button>
      {onCancel && (
        <button type="button" className="btn ghost" onClick={onCancel}>
          Cancel
        </button>
      )}
    </form>
  );
}
