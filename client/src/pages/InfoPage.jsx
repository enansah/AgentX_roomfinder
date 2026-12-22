import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import Logo from '../components/Logo.jsx';
import SiteFooter, { SITE_LINKS, legalTo } from '../components/SiteFooter.jsx';
import { api } from '../lib/api.js';
import { BIZ } from '../lib/business.js';
import { LIVE_SHORT, useLiveOpen } from '../lib/liveHours.js';
import * as L from '../lib/legal.js';

// The public pages anyone can open without an account: About, FAQ, Terms, Privacy, Refunds and Contact.
// They show what AGENTX does and its policies (the payment provider asks every business for these).
const HEAD = {
  about: ['About AGENTX', 'Rooms, houses and student hostels in Ghana, straight from the people who own them.'],
  faq: ['Questions and answers', 'The things people ask us most. Still stuck? Contact us.'],
  terms: ['Terms of use', 'The deal between you and AGENTX, kept short so you can read it.'],
  privacy: ['Privacy policy', 'What we keep about you, who sees it, and your choices.'],
  refunds: ['Refunds and cancellations', 'What happens to money paid on AGENTX, and how to get it back when something goes wrong.'],
  contact: ['Contact us', "We're real people in Ghana. Reach us whichever way suits you."],
};

export default function InfoPage({ page }) {
  // the Terms and Privacy links keep the kind of account picked on either page
  const [params] = useSearchParams();
  const who = params.get('for') || '';
  const [title, lead] = HEAD[page];
  useEffect(() => {
    window.scrollTo(0, 0);
    // phones: bring this page's tab into view in the row of tabs
    const on = document.querySelector('.ip-nav .on');
    if (on) on.parentNode.scrollLeft = on.offsetLeft - (on.parentNode.clientWidth - on.offsetWidth) / 2;
    document.title = page === 'about' ? 'About AgentX Rent' : title + ' · AgentX Rent';
    return () => {
      document.title = 'AgentX Rent: Rooms and hostels in Ghana';
    };
  }, [title, page]);

  return (
    <div className="ip">
      <header className="ip-top">
        <div className="ip-bar">
          <Link to="/" className="ip-logo" aria-label="AGENTX home">
            <Logo />
          </Link>
          <Link to="/" className="ip-open">
            Open AGENTX
            <Icon name="next" size={11} />
          </Link>
        </div>
        <div className="ip-head">
          <h1>{title}</h1>
          <p>{lead}</p>
        </div>
      </header>
      <nav className="ip-nav" aria-label="AGENTX pages">
        {SITE_LINKS.map(([to, label]) => (
          <Link key={to} to={legalTo(to, who)} className={to === '/' + page ? 'on' : ''} aria-current={to === '/' + page ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      <main className="ip-main">
        {page === 'about' && <About />}
        {page === 'faq' && <Faq />}
        {(page === 'terms' || page === 'privacy') && <Legal kind={page} />}
        {page === 'refunds' && <Refunds />}
        {page === 'contact' && <Contact />}
      </main>
      <SiteFooter className="ip-foot" who={who} />
    </div>
  );
}

const Card = ({ icon, title, children }) => (
  <section className="ip-card">
    {title && (
      <h2>
        {icon && (
          <span className="ip-ic">
            <Icon name={icon} size={18} />
          </span>
        )}
        {title}
      </h2>
    )}
    {children}
  </section>
);

// the registered details, each only once it is set (lib/business.js)
function Company() {
  const rows = [
    ['Business name', BIZ.name],
    ['Registration number', BIZ.reg],
    ['Address', BIZ.address],
    ['Phone', BIZ.phone && <a href={'tel:' + BIZ.phone.replace(/\s/g, '')}>{BIZ.phone}</a>],
    ['Email', <a href={'mailto:' + BIZ.email}>{BIZ.email}</a>],
  ].filter((r) => r[1]);
  return (
    <dl className="ip-dl">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function About() {
  const [rate, setRate] = useState(null);
  useEffect(() => {
    api('/site/ratings')
      .then(setRate)
      .catch(() => setRate({ count: 0 }));
  }, []);

  return (
    <>
      <Card icon="sparkle" title="What we do">
        <p>
          AGENTX is an online service that helps people in Ghana find rooms and houses to rent and student hostels near their campus. You
          search on a map, talk to the landlord or hostel manager yourself, and pay rent or hostel fees with mobile money. No agents in the
          middle and no viewing fees.
        </p>
      </Card>

      <Card icon="users" title="Who it's for">
        <div className="ip-grid">
          {[
            ['search', 'People looking for a room', 'Search rooms on the map, save the ones you like, chat or call the landlord for free, and pay rent in the app.'],
            ['home', 'Landlords', 'List your rooms, meet tenants directly, keep your tenants and rent in one place, and get rent paid to your account.'],
            ['school', 'Students', 'Find a hostel near campus, join yours with its code, pay fees, read notices and send complaints.'],
            ['door', 'Hostel managers', 'Run rooms, students, fees, notices and porters from one dashboard.'],
          ].map(([icon, h, p]) => (
            <div key={h} className="ip-tile">
              <Icon name={icon} size={20} />
              <b>{h}</b>
              <span>{p}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card icon="list" title="How it works">
        <ol className="ip-steps">
          <li>
            <b>Search.</b> Find rooms or hostels on the map by area, price and what's included.
          </li>
          <li>
            <b>Talk directly.</b> Chat or call the landlord or hostel in the app. Your number stays private.
          </li>
          <li>
            <b>Visit first.</b> See the place in person before you pay anything.
          </li>
          <li>
            <b>Pay safely.</b> Pay rent or fees with mobile money through our payment provider, Paystack, and get a receipt every time.
          </li>
        </ol>
      </Card>

      <Card icon="shield" title="Keeping it safe">
        <ul className="ip-list">
          <li>Landlords confirm their Ghana Card with us before they're marked as verified.</li>
          <li>Nobody may charge a viewing fee on AGENTX. Report anyone who asks and we act on it.</li>
          <li>Any listing can be reported from its page, and our team checks every report.</li>
          <li>Rent and fees go through Paystack straight to the landlord or hostel. AGENTX never sees your MoMo PIN or card number.</li>
        </ul>
      </Card>

      <Card icon="star" title="What people say">
        {!rate ? (
          <p className="ip-muted">Loading…</p>
        ) : rate.count ? (
          <div className="ip-rate">
            <div className="ip-score">
              <b>{rate.avg.toFixed(1)}</b>
              <span className="ip-stars" aria-label={rate.avg.toFixed(1) + ' out of 5 stars'}>
                {[1, 2, 3, 4, 5].map((s) => (
                  <Icon key={s} name="star" size={16} className={s <= Math.round(rate.avg) ? 'on' : ''} />
                ))}
              </span>
              <small>
                from {rate.count} rating{rate.count === 1 ? '' : 's'} in the app
              </small>
            </div>
            <div className="ip-bars">
              {rate.stars.map((n, i) => (
                <div key={i}>
                  <span>{5 - i}</span>
                  <i>
                    <em style={{ width: (n / rate.count) * 100 + '%' }} />
                  </i>
                  <small>{n}</small>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="ip-muted">
            We're new, so there aren't enough ratings to show yet. Once people have rated us in the app (Help &amp; contact → Rate AGENTX), the
            real score shows here. We never post made-up reviews.
          </p>
        )}
      </Card>

      <Card icon="file" title="The company">
        <Company />
      </Card>
    </>
  );
}

const FAQ = [
  [
    'Finding a room',
    [
      ['Does AGENTX charge me to find a room?', 'No. Searching, saving rooms and talking to landlords is free.'],
      [
        'Someone asked me for a viewing fee. Should I pay?',
        "No. Viewing fees aren't allowed on AGENTX. Don't pay, and report the room from its page or tell us. We look into every report.",
      ],
      [
        'How do I know a landlord is real?',
        "Landlords confirm their Ghana Card with us before they're marked as verified. Even so, always visit the room and meet the landlord before you pay anything.",
      ],
      ['Who sees my phone number?', 'Nobody, until you call someone. Chats and calls in the app keep your number private.'],
    ],
  ],
  [
    'Paying rent and fees',
    [
      [
        'How do I pay rent in the app?',
        'Open My rent and pay with mobile money. Our payment provider, Paystack, charges 1.95%, which is added on top, so your landlord gets the full rent. You get a receipt in the app.',
      ],
      [
        'Is it safe to pay on AGENTX?',
        "Payments are handled by Paystack. You approve each MoMo payment on your own phone, and AGENTX never sees your MoMo PIN or card number. The money goes straight to the landlord's or hostel's account.",
      ],
      [
        'My MoMo was charged but the app says the payment failed.',
        "Give it a little time. If Paystack confirms the payment, the app adds it by itself, even after it said it failed. If it didn't go through, the money goes back to your wallet. If nothing has changed after 24 hours, contact us with the payment reference.",
      ],
      ['Can I get my money back?', 'It depends on what you paid for. Our refunds page explains each case and how to ask.'],
    ],
  ],
  [
    'For landlords',
    [
      [
        'What does AGENTX cost a landlord?',
        "Your first month is free. After that it's GH₵49 a month, and you can pay for 1, 3, 6 or 12 months at a time. While your plan is paid, AGENTX takes nothing from rent paid in the app. If it isn't, AGENTX keeps 2% of rent paid in the app.",
      ],
      ['How do I get my rent?', 'Rent paid in the app goes through Paystack to the payout account (bank or mobile money) you set in the app.'],
      [
        'Why do you check my Ghana Card?',
        'So tenants know they are dealing with a real owner. It keeps fake listings and scams off AGENTX. Your card is only seen by our checking team.',
      ],
      ['Does my plan renew by itself?', "Only if you add a card. The card then pays each month until you turn it off in Your plan, and we remind you 3 days before. With MoMo nothing renews by itself: you approve every payment."],
    ],
  ],
  [
    'Hostels',
    [
      ['How do I join my hostel?', 'Go to AGENTX Hostels and tap Join, then enter your phone number and the code your hostel gave you.'],
      [
        'Does AGENTX take a cut of my hostel fees?',
        "No. Fees paid in the app go straight to your hostel. The payment provider's 1.95% is added on top. Cash paid at the office has no charge.",
      ],
      [
        'What does AGENTX cost a hostel?',
        'A price per bed each semester, shown on the Plan page before you pay. The semester your hostel joins in is free. You pay by MoMo, or add a card that pays each new semester until you turn it off.',
      ],
    ],
  ],
  [
    'Your account',
    [
      ['How do I delete my account?', 'In the app, open Account and tap Delete account. Your details, rooms and files are removed.'],
      [
        'What do you do with my information?',
        "We only use it to run AGENTX. We never sell it, and we follow Ghana's Data Protection Act, 2012 (Act 843). Our privacy policy has the details.",
      ],
    ],
  ],
];

function Faq() {
  return FAQ.map(([group, qs]) => (
    <Card key={group} title={group}>
      <div className="ip-faq">
        {qs.map(([q, a]) => (
          <details key={q}>
            <summary>
              {q}
              <Icon name="down" size={16} />
            </summary>
            <p>
              {a}
              {q === 'Can I get my money back?' && (
                <>
                  {' '}
                  <Link to="/refunds">Read the refunds policy</Link>.
                </>
              )}
            </p>
          </details>
        ))}
      </div>
    </Card>
  ));
}

// Terms and Privacy: one tab for each kind of account, the same words as in the app (lib/legal.js)
const SIDES = [
  ['renter', 'Renters', L.RENTER_TERMS, L.RENTER_PRIVACY],
  ['landlord', 'Landlords', L.LANDLORD_TERMS, L.LANDLORD_PRIVACY],
  ['student', 'Students', L.STUDENT_TERMS, L.STUDENT_PRIVACY],
  ['manager', 'Hostel managers', L.MANAGER_TERMS, L.MANAGER_PRIVACY],
];

function Legal({ kind }) {
  const [q, setQ] = useSearchParams();
  const side = SIDES.find((s) => s[0] === q.get('for')) || SIDES[0];
  const secs = kind === 'terms' ? side[2] : side[3];
  return (
    <>
      <div className="ip-tabs" role="tablist" aria-label="Who these are for">
        {SIDES.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={k === side[0]} className={k === side[0] ? 'on' : ''} onClick={() => setQ({ for: k }, { replace: true })}>
            {label}
          </button>
        ))}
      </div>
      <Card>
        <div className="ip-legal">
          {secs.map(([icon, h, p]) => (
            <div key={h}>
              <h3>
                <span className="ip-ic">
                  <Icon name={icon} size={16} />
                </span>
                {h}
              </h3>
              <p>{p}</p>
            </div>
          ))}
        </div>
        <p className="ip-muted">
          {BIZ.name} runs AGENTX. Last updated {L.LEGAL_DATE}. Questions? <Link to="/contact">Contact us</Link>.
        </p>
      </Card>
    </>
  );
}

function Refunds() {
  return (
    <>
      <Card icon="info" title="In short">
        <ul className="ip-list">
          <li>AGENTX sells services that work in the app as soon as you pay. There are no goods to deliver or return.</li>
          <li>With MoMo nothing renews by itself: you approve every payment on your phone. A plan renews by itself only if you added a card, and you can turn that off any time in the app.</li>
          <li>If you were charged twice, or paid and got nothing, you get all your money back.</li>
          <li>Ask within 14 days of paying, with the payment reference from your receipt.</li>
        </ul>
      </Card>

      <Card icon="cash" title="Rent paid to a landlord">
        <p>
          Rent you pay in the app goes through Paystack straight to your landlord's account. AGENTX doesn't hold it. Getting rent back, for
          example when you leave early, is between you and your landlord, under your tenancy agreement and Ghana's rent laws.
        </p>
        <p>
          If you paid the wrong amount, paid twice, or paid for the wrong room, tell us within 14 days. We'll contact the landlord and, where
          the money hasn't reached them yet, ask Paystack to return it. If a rent payment is returned, any AGENTX fee on it is returned too.
        </p>
      </Card>

      <Card icon="school" title="Hostel fees">
        <p>
          Fees paid in the app go straight to your hostel, and AGENTX takes nothing from them. Refunds of hostel fees follow your hostel's
          own rules, so talk to your hostel manager first. If you were charged twice or the payment doesn't show on your account, tell us and
          we'll sort it out with the hostel and Paystack.
        </p>
      </Card>

      <Card icon="calendar" title="AGENTX plans and extras">
        <p>This covers landlord plans, room boosts, SMS packs and hostel plans, which you pay to AGENTX.</p>
        <ul className="ip-list">
          <li>They start working as soon as Paystack confirms your payment.</li>
          <li>
            <b>Cancelling:</b> just don't pay again. If you added a card, turn off renewal or remove it in the app. What you paid for keeps working until the end of the time you
            paid for.
          </li>
          <li>
            <b>Full refund:</b> if you were charged twice, or you paid and it wasn't added to your account.
          </li>
          <li>
            <b>Paid by mistake:</b> tell us within 14 days. If you haven't used it yet, you get it all back. For a plan of several months,
            we refund the whole months you haven't started.
          </li>
          <li>Time already used, boost days already run and SMS already sent can't be refunded.</li>
        </ul>
      </Card>

      <Card icon="clock" title="Payments that failed or got stuck">
        <p>
          If your MoMo was charged but the app says the payment failed, wait a little. When Paystack confirms the payment, the app adds it
          by itself. If it didn't go through, the money goes back to your wallet, usually within 24 hours, though some networks take longer.
          If nothing has changed after 24 hours, contact us with the payment reference.
        </p>
      </Card>

      <Card icon="mail" title="How to ask for a refund">
        <ol className="ip-steps">
          <li>
            Email <a href={'mailto:' + BIZ.email}>{BIZ.email}</a> or use Live chat in the app (Help &amp; contact, {LIVE_SHORT}).
          </li>
          <li>Give us the payment reference (on your receipt), the phone number you paid from, and what went wrong.</li>
          <li>We reply within 2 working days and tell you what we can do.</li>
          <li>
            Approved refunds go back through Paystack to the same mobile money number or card you paid with, usually within 5 to 10 working
            days.
          </li>
        </ol>
      </Card>
    </>
  );
}

function Contact() {
  const liveOn = useLiveOpen(); // Live chat only in its hours; a short line in its place otherwise
  return (
    <>
      <div className="ip-grid two ip-ways">
        <a className="ip-way" href={'mailto:' + BIZ.email}>
          <span className="ip-ic">
            <Icon name="mail" size={20} />
          </span>
          <b>Email</b>
          <span>{BIZ.email}</span>
          <small>We reply within 2 working days.</small>
        </a>
        {liveOn ? (
          <Link className="ip-way" to="/sign-in?next=/help">
            <span className="ip-ic">
              <Icon name="chat" size={20} />
            </span>
            <b>Live chat</b>
            <span>Chat with our team in the app</span>
            <small>Sign in, then open Help &amp; contact → Live chat. Open {LIVE_SHORT}.</small>
          </Link>
        ) : (
          <div className="ip-way">
            <span className="ip-ic">
              <Icon name="clock" size={20} />
            </span>
            <b>Live chat is closed now</b>
            <small>Live chat is open {LIVE_SHORT} (Ghana time). Email us any time.</small>
          </div>
        )}
        {/* next to Live chat on bigger screens */}
        <div className="ip-way ip-report">
          <span className="ip-ic">
            <Icon name="flag" size={20} />
          </span>
          <b>Report a room or a person</b>
          <small>
            Open the room in the app and tap Report, or tell us on Live chat. Never pay a viewing fee or send money before you've seen a place.
          </small>
        </div>
        {BIZ.phone && (
          <a className="ip-way" href={'tel:' + BIZ.phone.replace(/\s/g, '')}>
            <span className="ip-ic">
              <Icon name="phone" size={20} />
            </span>
            <b>Phone</b>
            <span>{BIZ.phone}</span>
            <small>{BIZ.hours}</small>
          </a>
        )}
        {BIZ.address && (
          <div className="ip-way">
            <span className="ip-ic">
              <Icon name="pin" size={20} />
            </span>
            <b>Office</b>
            <span>{BIZ.address}</span>
            <small>{BIZ.hours}</small>
          </div>
        )}
      </div>
      <Card icon="file" title="The company">
        <Company />
        <p className="ip-muted">
          Before you write, our <Link to="/faq">questions and answers</Link> may already help.
        </p>
      </Card>
    </>
  );
}
