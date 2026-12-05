import { useMemo, useState } from 'react';
import { Icon, Modal } from './ui.jsx';
import { EXAMPLES, parseRequest } from '../lib/smartSearch.js';
import { matches } from '../lib/filters.js';

// "Describe your room": type a sentence, see what was understood, then search.
export default function SmartSearch({ listings, onApply, onClose }) {
  const [text, setText] = useState('');
  const { filters, understood } = useMemo(() => parseRequest(text), [text]);
  const count = useMemo(() => listings.filter((l) => matches(l, filters)).length, [listings, filters]);

  return (
    <Modal
      title="Describe your room"
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary grow" disabled={!understood.length} onClick={() => onApply(filters, understood)}>
            <Icon name="search" /> Show {count} room{count === 1 ? '' : 's'}
          </button>
        </>
      }
    >
      <p className="muted">Say what you need in your own words. AGENTX picks the filters for you.</p>
      <textarea
        className="input ai-input"
        rows={3}
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="e.g. Single room in Madina under GHC 400 with water"
        aria-label="Describe the room you want"
      />
      {understood.length > 0 ? (
        <div className="ai-understood">
          <small>I understood</small>
          <div className="chip-row">
            {understood.map((u) => (
              <span key={u} className="chip active"><Icon name="check" size={14} /> {u}</span>
            ))}
          </div>
        </div>
      ) : (
        <div className="ai-understood">
          <small>Try one of these</small>
          <div className="btn-stack">
            {EXAMPLES.map((e) => (
              <button key={e} className="ai-example" onClick={() => setText(e)}>
                <Icon name="sparkle" size={16} /> {e}
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="proto-note"><Icon name="info" size={14} /> Prototype: this reads your words with simple rules on the phone. The real app will use an AI model.</p>
    </Modal>
  );
}
