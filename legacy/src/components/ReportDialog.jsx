import { useState } from 'react';
import { Modal } from './ui.jsx';
import { REPORT_REASONS } from '../data/options.js';

export default function ReportDialog({ listing, onSubmit, onClose }) {
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const needsNote = reason === 'Something else';
  const ready = reason && (!needsNote || note.trim());

  return (
    <Modal
      title="Report this listing"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button
            className="btn btn-danger grow"
            disabled={!ready}
            onClick={() => onSubmit({ listingId: listing.id, reason, note: note.trim(), at: Date.now() })}
          >
            Send report
          </button>
        </>
      }
    >
      <p className="muted">What's wrong with this room? We check every report.</p>
      <div className="radio-list">
        {REPORT_REASONS.map((r) => (
          <label key={r} className={`radio-row ${reason === r ? 'on' : ''}`}>
            <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
            <span>{r}</span>
          </label>
        ))}
      </div>
      <label className="field">
        <span className="field-label">More details {needsNote ? '' : '(optional)'}</span>
        <textarea className="input" rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Tell us what happened" />
      </label>
    </Modal>
  );
}
