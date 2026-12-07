import { useState } from 'react';
import Sheet from '../../components/Sheet.jsx';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';

// the same reasons the server accepts
const REASONS = ['The price is different', 'The photos are not of this room', 'The location is wrong', 'The room is already taken', 'An agent asked me for money', 'I think this is a scam', 'Something else'];

// Report this listing: pick a reason, add details if you like, send
export default function ReportSheet({ roomId, onClose }) {
  const { user } = useAuth();
  const say = useToast();
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await api('/rooms/' + roomId + '/report', { method: 'POST', body: { reason, note } });
      say(user ? 'Thanks. Your report was sent. Follow it in Account, My reports.' : 'Thanks. Your report was sent. We check every report.');
      onClose();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  return (
    <Sheet
      title="Report this listing"
      onClose={onClose}
      foot={
        <>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn dang grow" onClick={send} disabled={!reason || busy}>
            {busy ? 'Sending…' : 'Send report'}
          </button>
        </>
      }
    >
      <span className="rep-sub">What's wrong with this room? We check every report.</span>
      <div className="rep-list">
        {REASONS.map((r) => (
          <button key={r} className={'radio' + (reason === r ? ' on' : '')} onClick={() => setReason(r)} aria-pressed={reason === r}>
            <i />
            {r}
          </button>
        ))}
      </div>
      <label className="rep-note">
        <span className="lbl">More details (optional)</span>
        <textarea className="in" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Tell us what happened" maxLength={500} />
      </label>
      {error && <span className="err">{error}</span>}
    </Sheet>
  );
}
