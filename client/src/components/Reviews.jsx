import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import Sheet from './Sheet.jsx';
import { api } from '../lib/api.js';
import { useToast } from '../lib/toast.jsx';

// Reviews of landlords and hostels after a stay: the stars on cards, the list on room and hostel pages,
// the form tenants and students fill in, "How was your stay?", and the landlord's or manager's own list.

export const SCORES = {
  landlord: [
    ['honest', 'Room as listed'],
    ['repairs', 'Repairs and replies'],
    ['utilities', 'Water and power'],
    ['respect', 'Respect and privacy'],
  ],
  hostel: [
    ['clean', 'Cleanliness'],
    ['security', 'Security'],
    ['utilities', 'Water and power'],
    ['management', 'Management'],
  ],
};
const WORDS = ['', 'Bad', 'Not good', 'Okay', 'Good', 'Great'];
const REASONS = [
  ['abusive', 'Rude or abusive'],
  ['false', 'Not true'],
  ['personal', 'Shares personal details'],
];
// a phone number or email (the server hides such a review; same check as server/src/lib/reviews.js)
const hasContact = (s) => /[\w.+-]+@[\w-]+\.[\w.-]+/.test(s) || /(\+?233|0)[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{4}\b/.test(s) || /\d[\d\s-]{8,}\d/.test(s);
const when = (t) => new Date(t).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });

// five small stars, k filled (k can be 4.5)
export function Stars({ k, size = 14 }) {
  return (
    <span className="rv-stars" role="img" aria-label={k + ' out of 5 stars'}>
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={i <= Math.round(k) ? 'on' : ''}>
          <Icon name="star" size={size} />
        </i>
      ))}
    </span>
  );
}

// on cards: "★ 4.6 (12)", or "★ New" until there are 3 reviews; nothing before the first
export function RatingBadge({ rating, className = '' }) {
  if (!rating?.n) return null;
  return (
    <span className={'rv-badge ' + className} title={rating.n + (rating.n === 1 ? ' review' : ' reviews')}>
      <Icon name="star" size={12} />
      {rating.avg != null ? (
        <>
          {Number(rating.avg).toFixed(1)} <small>({rating.n})</small>
        </>
      ) : (
        'New'
      )}
    </span>
  );
}

// the reviews on a room page (kind 'landlord', src '/reviews/room/12') or a hostel page ('hostel', '/reviews/hostel/slug')
export function ReviewList({ kind, src, title }) {
  const [d, setD] = useState(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    api(src)
      .then(setD)
      .catch(() => setD({ summary: { n: 0 }, reviews: [] }));
  }, [src]);
  if (!d) return null;
  const { summary: s, reviews } = d;
  const shown = all ? reviews : reviews.slice(0, 3);
  return (
    <section className="rv-box">
      <div className="rv-head">
        <b>{title || (kind === 'hostel' ? 'Reviews from students' : 'Reviews of the landlord')}</b>
        {s.n > 0 && (s.avg != null ? <span className="rv-avg"><Stars k={s.avg} /> {s.avg.toFixed(1)} · {s.n} reviews</span> : <span className="rv-new">New · {s.n} {s.n === 1 ? 'review' : 'reviews'}</span>)}
      </div>
      {s.n === 0 && <p className="rv-none">No reviews yet. Only people who stayed here through AGENTX can review.</p>}
      {/* average quick scores, once there are enough reviews */}
      {s.avg != null && Object.keys(s.scores || {}).length > 0 && (
        <div className="rv-scores">
          {SCORES[kind].filter(([k]) => s.scores[k]).map(([k, label]) => (
            <div key={k} className="rv-score">
              <span>{label}</span>
              <i>
                <b style={{ width: (s.scores[k] / 5) * 100 + '%' }} />
              </i>
              <small>{s.scores[k].toFixed(1)}</small>
            </div>
          ))}
        </div>
      )}
      {shown.map((r) => (
        <article key={r.id} className="rv-it">
          <div className="rv-it-h">
            <span className="rv-av" aria-hidden="true">
              {r.name[0]}
            </span>
            <span className="rv-who">
              <b>{r.name}</b>
              <small>
                {r.stay} · {when(r.at)}
                {r.edited ? ' · edited' : ''}
              </small>
            </span>
            <Stars k={r.stars} size={13} />
          </div>
          {r.body && <p>{r.body}</p>}
          {r.reply && (
            <div className="rv-reply">
              <b>{kind === 'hostel' ? 'Reply from the hostel' : 'Reply from the landlord'}</b>
              <p>{r.reply}</p>
            </div>
          )}
        </article>
      ))}
      {reviews.length > 3 && (
        <button className="btn ghost sm rv-more" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : 'Show all ' + reviews.length + ' reviews'}
        </button>
      )}
    </section>
  );
}

// a row of stars to tap
function StarPick({ value, onPick, big, label }) {
  return (
    <div className={big ? 'fb-stars' : 'rv-pick'} role="radiogroup" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className={(big ? 'fb-star' : 'rv-pstar') + (n <= value ? ' on' : '')}
          onClick={() => onPick(n)}
          role="radio"
          aria-checked={n === value}
          aria-label={n + (n === 1 ? ' star' : ' stars')}
        >
          <Icon name="star" />
        </button>
      ))}
    </div>
  );
}

// the review form: stars, quick scores, a few words. save(body) sends it and returns the saved review
export function ReviewForm({ kind, place, review, save, onClose, onSaved }) {
  const say = useToast();
  const [stars, setStars] = useState(review?.stars || 0);
  const [scores, setScores] = useState(review?.scores || {});
  const [body, setBody] = useState(review?.body || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (!stars) return setErr('Choose how many stars.');
    setBusy(true);
    try {
      const r = await save({ stars, scores, body });
      say(r.hidden ? 'Saved. It stays hidden until you take out the phone number or email.' : review ? 'Review changed.' : 'Thanks! Your review is up.');
      onSaved(r);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      title={review ? 'Change your review' : 'Review your stay'}
      onClose={onClose}
      className="rv-sheet"
      foot={
        <button className="btn pri grow" onClick={send} disabled={busy}>
          {busy ? 'Saving…' : review ? 'Save changes' : 'Post review'}
        </button>
      }
    >
      <div className="card fb-card">
        <p className="fb-q">How was your stay at {place}?</p>
        <StarPick value={stars} onPick={(n) => (setStars(n), setErr(''))} big label="Your rating" />
        <span className={'fb-word' + (stars ? ' on' : '')}>{WORDS[stars] || 'Tap a star'}</span>
      </div>
      <div className="rv-qs">
        {SCORES[kind].map(([k, label]) => (
          <div key={k} className="rv-q">
            <span>{label}</span>
            <StarPick value={scores[k] || 0} onPick={(n) => setScores({ ...scores, [k]: n })} label={label} />
          </div>
        ))}
      </div>
      <label className="fb-sec">
        <span className="fb-lab">A few words (optional)</span>
        <textarea className="in fb-ta" rows={4} maxLength={500} value={body} onChange={(e) => setBody(e.target.value)} placeholder="What should the next person know?" />
        <span className="fb-count">{body.length}/500</span>
      </label>
      {hasContact(body) && <span className="rv-hid">Take out the phone number or email, or your review stays hidden.</span>}
      <p className="fb-small">
        Shown with your first name and last initial. Leave out phone numbers and emails. You can change it for 30 days.
      </p>
      {err && <span className="err">{err}</span>}
    </Sheet>
  );
}

// "How was your stay at …?" with Rate and Not now (comes back once, two weeks later)
export function StayAsk({ place, onRate, onLater }) {
  return (
    <div className="card rv-ask">
      <span className="rv-ask-ic" aria-hidden="true">
        <Icon name="star" />
      </span>
      <span className="rv-ask-t">
        <b>How was your stay at {place}?</b>
        <small>Your review helps the next person choose well.</small>
      </span>
      <span className="rv-ask-b">
        <button className="btn pri sm" onClick={onRate}>
          Review
        </button>
        <button className="btn ghost sm" onClick={onLater}>
          Not now
        </button>
      </span>
    </div>
  );
}

// the review you wrote, with Change (for 30 days)
export function MyReview({ review, place, onChange }) {
  return (
    <div className="rv-mine">
      <div className="rv-it-h">
        <span className="rv-who">
          <b>{place ? 'Your review of ' + place : 'Your review'}</b>
          {review.hidden && <small className="rv-hid">Hidden: {review.hiddenReason}</small>}
        </span>
        <Stars k={review.stars} size={13} />
      </div>
      {review.body && <p>{review.body}</p>}
      {review.reply && (
        <div className="rv-reply">
          <b>Their reply</b>
          <p>{review.reply}</p>
        </div>
      )}
      {review.canEdit && (
        <button className="btn ghost sm" onClick={onChange}>
          <Icon name="edit" size={15} /> Change
        </button>
      )}
    </div>
  );
}

// Reviews about me (landlord) and my hostels (manager): read them, reply once, report one
export function AboutMeReviews({ onClose, only }) {
  const say = useToast();
  const [d, setD] = useState(null);
  const [replying, setReplying] = useState(null); // { id, text }
  const [reporting, setReporting] = useState(null); // { id, reason, note }
  const [busy, setBusy] = useState(false);
  const load = () =>
    api('/reviews/about-me')
      .then(setD)
      .catch((e) => say(e.message));
  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const put = (r) =>
    setD((x) => ({
      landlord: x.landlord.map((v) => (v.id === r.id ? r : v)),
      hostels: x.hostels.map((h) => ({ ...h, reviews: h.reviews.map((v) => (v.id === r.id ? r : v)) })),
    }));
  const sendReply = async () => {
    setBusy(true);
    try {
      const { review } = await api('/reviews/' + replying.id + '/reply', { method: 'POST', body: { text: replying.text } });
      put(review);
      setReplying(null);
      say('Reply posted.');
    } catch (e) {
      say(e.message);
    } finally {
      setBusy(false);
    }
  };
  const sendReport = async () => {
    if (!reporting.reason) return say('Choose what is wrong with it.');
    setBusy(true);
    try {
      const { review } = await api('/reviews/' + reporting.id + '/report', { method: 'POST', body: { reason: reporting.reason, note: reporting.note } });
      put(review);
      setReporting(null);
      say('Reported. The AGENTX team will check it.');
    } catch (e) {
      say(e.message);
    } finally {
      setBusy(false);
    }
  };

  // only: 'landlord' (Account) or 'hostel' (hostel dashboard); a group per side
  const groups = !d
    ? []
    : [
        ...(only === 'hostel' ? [] : [{ key: 'me', name: only !== 'landlord' && d.hostels.length ? 'You as a landlord' : '', kind: 'landlord', reviews: d.landlord }]),
        ...(only === 'landlord' ? [] : d.hostels.map((h) => ({ key: 'h' + h.id, name: d.hostels.length > 1 || only !== 'hostel' ? h.name : '', kind: 'hostel', reviews: h.reviews }))),
      ];
  return (
    <Sheet title="Reviews" onClose={onClose} className="rv-sheet">
      {!d && <p className="muted">Loading…</p>}
      {groups.map((g) => (
        <div key={g.key} className="rv-group">
          {g.name && <b className="rv-gname">{g.name}</b>}
          {g.reviews.length === 0 && <p className="rv-none">No reviews yet. People who stayed through AGENTX can review after a month, or when they leave.</p>}
          {g.reviews.map((r) => (
            <article key={r.id} className="rv-it">
              <div className="rv-it-h">
                <span className="rv-av" aria-hidden="true">
                  {r.name[0]}
                </span>
                <span className="rv-who">
                  <b>{r.name}</b>
                  <small>
                    {r.stay} · {when(r.at)}
                  </small>
                </span>
                <Stars k={r.stars} size={13} />
              </div>
              {r.body && <p>{r.body}</p>}
              {r.hidden && <small className="rv-hid">Hidden by the AGENTX team or for a phone number. Only the writer sees it.</small>}
              {r.reply ? (
                <div className="rv-reply">
                  <b>Your reply</b>
                  <p>{r.reply}</p>
                </div>
              ) : replying?.id === r.id ? (
                <div className="rv-form">
                  <textarea className="in" rows={3} maxLength={500} autoFocus value={replying.text} onChange={(e) => setReplying({ ...replying, text: e.target.value })} placeholder="Thank them, or explain. Everyone can read this, and you can only reply once." />
                  <div className="rv-acts">
                    <button className="btn ghost sm" onClick={() => setReplying(null)}>
                      Cancel
                    </button>
                    <button className="btn pri sm" disabled={busy || !replying.text.trim()} onClick={sendReply}>
                      Post reply
                    </button>
                  </div>
                </div>
              ) : null}
              {reporting?.id === r.id && (
                <div className="rv-form">
                  <span className="fb-lab">What is wrong with it?</span>
                  <div className="fb-tags">
                    {REASONS.map(([k, label]) => (
                      <button key={k} type="button" className={'fb-tag' + (reporting.reason === k ? ' on' : '')} onClick={() => setReporting({ ...reporting, reason: k })}>
                        {label}
                      </button>
                    ))}
                  </div>
                  <textarea className="in" rows={2} maxLength={300} value={reporting.note} onChange={(e) => setReporting({ ...reporting, note: e.target.value })} placeholder="Anything the team should know (optional)" />
                  <div className="rv-acts">
                    <button className="btn ghost sm" onClick={() => setReporting(null)}>
                      Cancel
                    </button>
                    <button className="btn danger sm" disabled={busy} onClick={sendReport}>
                      Report
                    </button>
                  </div>
                </div>
              )}
              {!replying && !reporting && (
                <div className="rv-acts">
                  {!r.reply && (
                    <button className="btn ghost sm" onClick={() => setReplying({ id: r.id, text: '' })}>
                      <Icon name="chat" size={15} /> Reply
                    </button>
                  )}
                  {r.reported ? (
                    <small className="rv-rep">{r.reportDone ? 'Checked by the AGENTX team' : 'Reported · the team is checking'}</small>
                  ) : (
                    <button className="btn ghost sm" onClick={() => setReporting({ id: r.id, reason: '', note: '' })}>
                      <Icon name="flag" size={15} /> Report
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      ))}
      <p className="fb-small">You can't delete reviews. If one is rude, untrue or shares personal details, report it and the AGENTX team will check.</p>
    </Sheet>
  );
}

// A renter's stays (kind 'landlord') or a student's hostel stay ('hostel'): "How was your stay?", the review
// they wrote, or a button to write one. Shows nothing when there is nothing to review yet.
export function StayReviews({ kind = 'landlord' }) {
  const [stays, setStays] = useState(null);
  const [later, setLater] = useState([]); // asks put off on this visit
  const [open, setOpen] = useState(null); // the stay whose form is open
  const student = kind === 'hostel';
  useEffect(() => {
    api(student ? '/reviews/student' : '/reviews/mine')
      .then((d) => {
        const list = student ? (d.hostel ? [{ ...d, tenantId: 'me', place: d.hostel }] : []) : d.stays;
        setStays(list);
        // count each ask once when it is shown (it comes back one more time, two weeks later)
        for (const s of list) if (s.ask) api(student ? '/reviews/student/asked' : '/reviews/tenancy/' + s.tenantId + '/asked', { method: 'POST' }).catch(() => {});
      })
      .catch(() => setStays([]));
  }, [student]);
  if (!stays?.length) return null;
  const save = (s) => (body) =>
    api(s.review ? (student ? '/reviews/student/' : '/reviews/') + s.review.id : student ? '/reviews/student' : '/reviews/tenancy/' + s.tenantId, {
      method: s.review ? 'PUT' : 'POST',
      body,
    }).then((d) => d.review);
  const saved = (s) => (r) => {
    setStays((x) => x.map((y) => (y.tenantId === s.tenantId ? { ...y, review: r, ask: false } : y)));
    setOpen(null);
  };
  const shown = stays.filter((s) => s.review || s.can);
  if (!shown.length) return null;
  return (
    <>
      {shown.map((s) =>
        s.review ? (
          <MyReview key={s.tenantId} review={s.review} place={s.place} onChange={() => setOpen(s)} />
        ) : s.ask && !later.includes(s.tenantId) ? (
          <StayAsk key={s.tenantId} place={s.place} onRate={() => setOpen(s)} onLater={() => setLater([...later, s.tenantId])} />
        ) : (
          <button key={s.tenantId} className="card rv-ask rv-ask-sm" onClick={() => setOpen(s)}>
            <span className="rv-ask-ic" aria-hidden="true">
              <Icon name="star" size={18} />
            </span>
            <span className="rv-ask-t">
              <b>Review your stay at {s.place}</b>
              <small>{s.stay}</small>
            </span>
            <Icon name="next" size={16} />
          </button>
        ),
      )}
      {open && <ReviewForm kind={kind} place={open.place} review={open.review} save={save(open)} onClose={() => setOpen(null)} onSaved={saved(open)} />}
    </>
  );
}
