import { useState } from 'react';
import { askKeep } from '../lib/keep.js';

// "Keep me signed in", ticked from the start: 30 days from the last visit. Not ticked: signed out after 12 hours.
// Not shown to someone who kept it ticked the last time they signed in here (lib/keep.js).
export default function KeepBox({ on, set }) {
  const [ask] = useState(askKeep);
  if (!ask) return null;
  return (
    <label className="agree keep">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} />
      <span>
        Keep me signed in
        <small>Untick it on a shared phone or computer. You are then signed out after 12 hours.</small>
      </span>
    </label>
  );
}
