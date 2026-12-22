import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import PaySheet from '../../components/PaySheet.jsx';
import RenewCard, { cardBack, CardResult } from '../../components/RenewCard.jsx';
import { PayoutSheet } from './Account.jsx';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../lib/toast.jsx';
import { api } from '../../lib/api.js';
import { payoutLine } from '../../lib/payout.js';
import { PLAN_PRICE, planText, planUntil, countdown, smsText } from '../../lib/plan.js';
import { fmtD } from '../../lib/tenants.js';

// Your plan: the plan state and countdown, pay by MoMo or a card that renews by itself, where rent goes, and SMS for reminders
export default function Plan() {
  const nav = useNavigate();
  const loc = useLocation();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  // another page can open the pay sheet straight away (e.g. a paused plan blocking a tenant tool)
  const [pay, setPay] = useState(loc.state?.pay || '');
  const [card, setCard] = useState(cardBack); // back from Paystack's card page
  const [again, setAgain] = useState(0); // Try again opens the card pop-up once more
  const [payout, setPayout] = useState(false); // Where rent is paid to, opened here instead of on Account
  const { user, setUser } = useAuth();
  const say = useToast();

  const load = () =>
    Promise.all([api('/landlord/plan'), api('/account')])
      .then(([p, a]) => (setD({ ...p, payout: a.payout }), setError('')))
      .catch((e) => setError(e.message));
  useEffect(() => {
    load();
    // forget the "open pay" ask so a reload does not open it again
    if (loc.state?.pay || card) nav('/landlord/plan', { replace: true, state: null });
  }, []);

  const back = () => (loc.key !== 'default' ? nav(-1) : nav('/landlord'));

  if (!d)
    return (
      <div className="page-in">
        <p className="err">{error}</p>
      </div>
    );

  const p = d.plan;
  const T = planText(p);
  const cd = countdown(p);
  const canPay = p.state === 'due' || p.state === 'paused';
  const s = d.sms;
  const all = s.incl + s.extra;

  return (
    <div className="lpl-page">
      <div className="lpl-bar">
        <button className="ib gh" onClick={back} aria-label="Back">
          <Icon name="back" />
        </button>
        <b>Your plan</b>
      </div>

      <div className="lpl-body">
        {/* the plan */}
        <div className="card lp-plan">
          <div className="lp-plan-h">
            <span className="lp-plan-ic">
              <Icon name="tag" />
            </span>
            <span className="lh-grow">
              <small>Your plan</small>
              <b>{T.title}</b>
            </span>
            <span className={'lp-plan-tag ' + p.state}>{T.tag}</span>
          </div>
          <div className={'lp-plan-box ' + p.state}>
            <span className="lh-grow">
              <b>{T.head}</b>
              <small>{T.sub}</small>
            </span>
            {canPay && (
              <button className="btn sm lp-plan-pay" onClick={() => setPay('plan')}>
                Pay GH₵49
              </button>
            )}
            {cd && (
              <span className={'lp-cd ' + p.state} style={{ '--p': Math.round((cd[0] / cd[1]) * 100) }} role="img" aria-label={cd[0] + ' days left'}>
                <b>{cd[0]}</b>
                <small>{cd[0] === 1 ? 'day left' : 'days left'}</small>
              </span>
            )}
          </div>
          <ul className="lp-plan-l">
            <li>
              <Icon name="check" size={16} />
              <span>First month free. Then GH₵49 a month for your rooms on the map and this tenant and rent page.</span>
            </li>
            <li>
              <Icon name="info" size={16} />
              <span>Not paid 7 days after the due date: your account becomes read only (no replies, calls or texts to tenants) and your rooms may be removed from the map until you pay.</span>
            </li>
          </ul>
          <RenewCard
            key={again}
            base="/landlord/plan"
            card={d.card}
            momo={d.momo}
            amount={PLAN_PRICE}
            renews={canPay ? 'Renewal is due' : 'Renews on ' + fmtD(new Date(p.paidTo))}
            ask={pay === 'card' || again > 0}
            lines={(total, change) => [
              change
                ? 'You pay one month now (' + total + ') with the new card. It is added after the days you already paid for, so your plan runs until ' + fmtD(planUntil(p, 1)) + '.'
                : p.state === 'free'
                  ? '' // the button shows the amount
                  : 'You pay one month now (' + total + '). Your plan then runs until ' + fmtD(planUntil(p, 1)) + '.',
              (p.state === 'free' && !change ? 'The card pays ' : 'After that the card pays ') + total + ' every 30 days. We remind you 3 days before.',
              'Turn it off any time in Your plan.',
            ].filter(Boolean)}
            onChange={load}
          />
          <div className="lp-plan-po">
            <span className="lh-grow">
              <small>Rent is paid to</small>
              <b>{payoutLine(d.payout)}</b>
            </span>
            <button className="btn ghost sm" onClick={() => setPayout(true)}>
              {d.payout ? 'Change' : 'Set up'}
            </button>
          </div>
        </div>

        {/* SMS for rent reminders */}
        <div className="card lp-sms">
          <div className="lp-sms-h">
            <span className="lp-sms-ic">
              <Icon name="phone" />
            </span>
            <span className="lh-grow">
              <b>SMS for rent reminders</b>
              <small>Your plan includes 20 SMS a month. Extra: 100 SMS for GH₵5. Reminders in the app are free.</small>
            </span>
          </div>
          <div className="lp-sms-row">
            <span>
              <b className="lp-sms-n">{s.left}</b>
              <small>SMS left</small>
            </span>
            <button className="btn sm" onClick={() => setPay('sms')}>
              <Icon name="plus" size={16} /> Buy SMS
            </button>
          </div>
          <span className="lp-sms-bar">
            <span style={{ width: (all ? Math.round((s.left / all) * 100) : 0) + '%' }} />
          </span>
          <small className="lp-sms-sub">{smsText(s)}</small>
        </div>
      </div>

      {payout && (
        <PayoutSheet
          u={user}
          payout={d.payout}
          onClose={() => setPayout(false)}
          onSaved={(a, msg) => (setD((x) => ({ ...x, payout: a.payout })), a.user && setUser({ ...user, ...a.user }), setPayout(false), say(msg))}
        />
      )}
      {card && (
        <CardResult
          back={card}
          text={(x) => 'Plan paid until ' + fmtD(new Date(x.plan.paidTo)) + '.' + (x.cardSaved ? ' Your card renews it from then.' : '')}
          onPaid={load}
          onClose={() => setCard(null)}
          onRetry={() => (setCard(null), setAgain((n) => n + 1))}
        />
      )}
      {pay && pay !== 'card' && <PaySheet kind={pay} plan={p} sms={s} momo={d.momo} onClose={() => setPay('')} onPaid={load} />}
    </div>
  );
}
