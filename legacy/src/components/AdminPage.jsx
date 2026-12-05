// Prototype admin screen: check fraud reports and hide listings.
// Later this sits behind an admin login on the server.
import { EmptyState, Icon, SectionTitle, Segmented } from './ui.jsx';
import { useState } from 'react';
import { money } from '../lib/geo.js';
import { coverSrc } from '../lib/photo.js';

export default function AdminPage({ reports, byId, hidden, onHide, onRestore, onDismiss, onBack, totalListings, onOpen }) {
  const [view, setView] = useState('open');
  const open = reports.filter((r) => !r.status || r.status === 'open');
  const shown = view === 'open' ? open : reports.filter((r) => r.status && r.status !== 'open');

  // One card per listing, with all its reports.
  const groups = [];
  for (const r of shown) {
    let g = groups.find((x) => x.id === r.listingId);
    if (!g) groups.push((g = { id: r.listingId, items: [] }));
    g.items.push(r);
  }

  return (
    <div className="page-inner">
      <button className="btn btn-ghost sm back-link" onClick={onBack}><Icon name="chevronLeft" size={16} /> Account</button>
      <h2 className="page-title">Review reports</h2>
      <p className="proto-note"><Icon name="info" size={14} /> Prototype: shows reports sent from this phone. The real one sees reports from everyone.</p>

      <div className="stat-row">
        <div className="stat"><strong>{open.length}</strong><small>Open reports</small></div>
        <div className="stat"><strong>{hidden.size}</strong><small>Hidden rooms</small></div>
        <div className="stat"><strong>{totalListings}</strong><small>Live rooms</small></div>
      </div>

      <Segmented name="Show" value={view} onChange={setView} options={[{ v: 'open', label: `Open (${open.length})` }, { v: 'done', label: 'Done' }]} />

      {groups.length === 0 ? (
        <EmptyState icon="check" title={view === 'open' ? 'No open reports' : 'Nothing done yet'}>
          {view === 'open' ? 'Reports people send from a room page show up here.' : 'Reports you hide or dismiss move here.'}
        </EmptyState>
      ) : (
        groups.map((g) => {
          const l = byId.get(g.id);
          const isHidden = hidden.has(g.id);
          return (
            <div key={g.id} className="card report-card">
              {l ? (
                <button className="report-room" onClick={() => onOpen(l.id)}>
                  <img src={coverSrc(l)} alt="" />
                  <span className="grow">
                    <strong>{money(l.price)}/mo · {l.type}</strong>
                    <small>{l.area}, {l.region} · {l.gps}</small>
                  </span>
                  {isHidden && <span className="badge"><Icon name="eyeOff" size={12} /> Hidden</span>}
                </button>
              ) : (
                <p className="muted">This room was removed.</p>
              )}
              <SectionTitle>{g.items.length} report{g.items.length === 1 ? '' : 's'}</SectionTitle>
              <ul className="report-list">
                {g.items.map((r) => (
                  <li key={r.at}>
                    <Icon name="flag" size={14} />
                    <span className="grow">
                      <strong>{r.reason}</strong>
                      {r.note && <small>"{r.note}"</small>}
                      <small>{new Date(r.at).toLocaleString()}{r.status && r.status !== 'open' ? ` · ${r.status}` : ''}</small>
                    </span>
                  </li>
                ))}
              </ul>
              {l && (
                <div className="btn-row">
                  {isHidden ? (
                    <button className="btn btn-secondary grow" onClick={() => onRestore(g.id)}>Put back on the map</button>
                  ) : (
                    view === 'open' && (
                      <>
                        <button className="btn btn-secondary grow" onClick={() => onDismiss(g.id)}>Looks fine</button>
                        <button className="btn btn-danger grow" onClick={() => onHide(g.id)}><Icon name="eyeOff" /> Hide room</button>
                      </>
                    )
                  )}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
