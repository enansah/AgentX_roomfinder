import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import Logo from '../components/Logo.jsx';
import { api } from '../lib/api.js';
import { money2 } from '../lib/plan.js';

// The receipt check page, opened from the QR code on a rent receipt PDF. Open to anyone; it shows only whether the
// receipt is real, its number, amount and date, and how it was confirmed. Nothing about the tenant or landlord.
export default function ReceiptCheck() {
  const { ref, code } = useParams();
  const [r, setR] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    api(`/receipts/check/${encodeURIComponent(ref)}/${encodeURIComponent(code)}`)
      .then(setR)
      .catch((e) => setErr(e.message));
  }, [ref, code]);

  return (
    <div className="rk-page">
      <div className="rk-card">
        <Link to="/" className="rk-logo" aria-label="AGENTX home">
          <Logo />
        </Link>
        <small className="rk-kicker">RENT RECEIPT CHECK</small>
        {!r && !err && <p className="muted">Checking…</p>}
        {err && <p className="err">{err}</p>}
        {r?.valid && (
          <>
            <span className="rk-badge ok">
              <Icon name="check" size={30} />
            </span>
            <h1>This receipt is real</h1>
            <div className="rk-rows">
              <div>
                <span>Receipt no.</span>
                <b>{r.ref}</b>
              </div>
              <div>
                <span>Amount</span>
                <b>{money2(r.amount)}</b>
              </div>
              <div>
                <span>Date paid</span>
                <b>{new Date(r.paidAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</b>
              </div>
              <div>
                <span>Confirmed</span>
                <b>{r.byApp ? 'Paid via AGENTX' : 'Recorded by landlord'}</b>
              </div>
            </div>
            <small className="rk-note">
              {r.byApp
                ? 'The payment provider confirmed this payment.'
                : 'The landlord entered this payment in AGENTX. The payment provider did not confirm it.'}{' '}
              Make sure these match the receipt you were shown.
            </small>
          </>
        )}
        {r && !r.valid && (
          <>
            <span className="rk-badge no">
              <Icon name="close" size={30} />
            </span>
            <h1>We can't find this receipt</h1>
            <small className="rk-note">The receipt number or check code is wrong, or the receipt was removed. Ask the person who gave it to you, or contact AGENTX.</small>
          </>
        )}
      </div>
    </div>
  );
}
