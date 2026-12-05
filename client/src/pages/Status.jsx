import { useEffect, useState } from 'react';
import Logo from '../components/Logo.jsx';
import { api } from '../lib/api.js';

// Temporary start page: shows that the client, server and database are talking.
// The landlord pages replace it next.
export default function Status() {
  const [health, setHealth] = useState(null);
  const [error, setError] = useState('');

  // ask the server once when the page opens
  useEffect(() => {
    api('/health').then(setHealth).catch((e) => setError(e.message));
  }, []);

  // one line of the checklist: green dot when working, red when not
  const row = (label, ok) => (
    <li className={'st-row ' + (ok ? 'ok' : 'bad')}>
      <i aria-hidden="true" />
      <span>{label}</span>
      <b>{ok ? 'Working' : 'Not yet'}</b>
    </li>
  );

  return (
    <main className="st-page">
      <div className="card st-card">
        <Logo />
        <h1>Setup check</h1>
        <ul>
          {row('App (React)', true)}
          {row('Server (Express)', !!health)}
          {row('Database (PostgreSQL)', !!health?.db)}
        </ul>
        {error && <p className="st-note">{error} Is the server running?</p>}
        {health && !health.db && <p className="st-note">The server can't reach the database. Install PostgreSQL, fill in server/.env, then run the migrations.</p>}
      </div>
    </main>
  );
}
