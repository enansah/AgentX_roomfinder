import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { MemberMenu } from './StaffTeam.jsx';

const TABS = [
  ['all', 'All'],
  ['hostels', 'Hostels'],
  ['homes', 'Homes'],
];
// the ⋮ at the right: how many stars (0 = any)
const STARS = [0, 5, 4, 3, 2, 1];
const starText = (s) => (s ? s + (s === 1 ? ' star' : ' stars') : 'Any number of stars');

// "5 min ago", "3 days ago", or a date
const ago = (t) => {
  const m = Math.round((Date.now() - new Date(t)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return m + ' min ago';
  const h = Math.round(m / 60);
  if (h < 24) return h + (h === 1 ? ' hour ago' : ' hours ago');
  const d = Math.round(h / 24);
  if (d < 7) return d + (d === 1 ? ' day ago' : ' days ago');
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

// a row of five stars, k of them filled
function Stars({ k }) {
  return (
    <span className="fb-row" role="img" aria-label={k + ' out of 5 stars'}>
      {[1, 2, 3, 4, 5].map((i) => (
        <svg key={i} className={'fb-s' + (i <= k ? ' on' : '')} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2.6l2.85 5.9 6.45.88-4.7 4.5 1.17 6.4L12 17.2l-5.77 3.08 1.17-6.4-4.7-4.5 6.45-.88z" />
        </svg>
      ))}
    </span>
  );
}

// Ratings: what people think of AGENTX, from Rate AGENTX
export default function StaffRatings() {
  const [all, setAll] = useState(null);
  const [tab, setTab] = useState('all');
  const [star, setStar] = useState(0);
  const [err, setErr] = useState('');

  useEffect(() => {
    api('/staff/ratings')
      .then((d) => setAll(d.ratings))
      .catch((e) => setErr(e.message));
  }, []);

  if (err) return <span className="err">{err}</span>;
  if (!all) return null;
  const n = all.length;
  const avg = n ? all.reduce((a, x) => a + x.stars, 0) / n : 0;
  const shown = all.filter((x) => (tab === 'all' || x.side === tab) && (!star || x.stars === star));
  return (
    <>
      {/* average, bars and tabs stay on top while the list scrolls */}
      <div className="fb-top">
        <div className="card fb-sum">
          <div className="fb-avg">
            <b>{avg.toFixed(1)}</b>
            <Stars k={Math.round(avg)} />
            <small>{n + (n === 1 ? ' rating' : ' ratings')}</small>
          </div>
          <div className="fb-bars">
            {[5, 4, 3, 2, 1].map((s) => {
              const c = all.filter((x) => x.stars === s).length;
              return (
                <div key={s} className="fb-bar">
                  <span>{s}</span>
                  <svg className="fb-s on" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 2.6l2.85 5.9 6.45.88-4.7 4.5 1.17 6.4L12 17.2l-5.77 3.08 1.17-6.4-4.7-4.5 6.45-.88z" />
                  </svg>
                  <i>
                    <em style={{ width: (n ? Math.round((c / n) * 100) : 0) + '%' }} />
                  </i>
                  <small>{c}</small>
                </div>
              );
            })}
          </div>
        </div>
        <div className="fb-tags" role="group" aria-label="Show ratings">
          {TABS.map(([k, label]) => (
            <button key={k} className={'fb-tag' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
          {/* the number of stars, from ⋮ at the right; the chosen one shows as a chip */}
          {star > 0 && (
            <button className="fb-tag on fb-starchip" onClick={() => setStar(0)} aria-label={'Showing ' + starText(star) + '. Show any number of stars'}>
              {star}★ ✕
            </button>
          )}
          <span className="fb-more">
            <MemberMenu
              label="Pick the number of stars"
              dot={star > 0}
              items={STARS.map((s) => ({ label: starText(s), on: star === s, onClick: () => setStar(s) }))}
            />
          </span>
        </div>
      </div>

      {/* the ratings */}
      {shown.map((r) => (
        <div key={r.id} className={'card fb-item' + (r.stars <= 2 ? ' low' : '')}>
          <div className="fb-ihead">
            <Stars k={r.stars} />
            <b>{r.who}</b>
            <span className="fb-chip">{r.side === 'hostels' ? 'Hostels' : 'Homes'}</span>
            <small className="fb-when">{ago(r.at)}</small>
          </div>
          <small className="fb-role">{r.role}</small>
          {r.note ? <span className="fb-note">{r.note}</span> : <span className="fb-nonote">Stars only, no note.</span>}
          {r.tags.length > 0 && <small className="fb-tg">{r.tags.join(' · ')}</small>}
        </div>
      ))}
      {shown.length === 0 && <p className="fb-none">No ratings here yet.</p>}
      <span className="sx-fine">Ratings come from Rate AGENTX in Messages &amp; help, and from the stars at the end of a chat.</span>
    </>
  );
}
