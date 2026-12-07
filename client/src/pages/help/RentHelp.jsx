import { useNavigate } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { useToast } from '../../lib/toast.jsx';

// Rent Control's phone number and website: fill these in before going live (the buttons switch on by themselves)
export const RENT_CONTROL = { phone: '', site: '' };

// Rent help: Rent Control, the Rent Fund and staying safe (tenants at /help, landlords at /landlord/help)
export default function RentHelp() {
  const nav = useNavigate();
  const say = useToast();
  const back = () => (window.history.length > 1 ? nav(-1) : nav('/'));
  const call = () => (RENT_CONTROL.phone ? (window.location.href = 'tel:' + RENT_CONTROL.phone) : say('The Rent Control number is coming soon.'));

  return (
    <div className="page-in rh">
      <div className="helphead">
        <button className="ib gh" onClick={back} aria-label="Back" title="Back">
          <Icon name="back" />
        </button>
        <h1 className="h1">Rent help</h1>
      </div>

      {/* Rent Control Department */}
      <div className="card rh-card">
        <div className="rh-top">
          <span className="rh-ic">
            <Icon name="scale" />
          </span>
          <div>
            <b>Rent Control Department</b>
            <div className="rh-sub">The government office for rent problems between tenants and landlords.</div>
          </div>
        </div>
        <ul className="rh-list">
          <li>Complaints about rent, rent advance and eviction</li>
          <li>Disputes between tenants and landlords</li>
          <li>Advice on your rights before you sign or pay</li>
        </ul>
        <button className="btn sec block rh-btn" onClick={call}>
          <Icon name="phone" /> Call Rent Control <span className="badge grey">{RENT_CONTROL.phone || 'Coming soon'}</span>
        </button>
        <a
          className={'btn sec block rh-btn' + (RENT_CONTROL.site ? '' : ' off')}
          href={RENT_CONTROL.site || undefined}
          target="_blank"
          rel="noreferrer"
          aria-disabled={!RENT_CONTROL.site}
          onClick={(e) => !RENT_CONTROL.site && e.preventDefault()}
        >
          <Icon name="globe" /> Visit their website <span className="badge grey">{RENT_CONTROL.site ? 'Open' : 'Coming soon'}</span>
        </a>
      </div>

      {/* Rent Fund */}
      <div className="card rh-card">
        <div className="rh-top">
          <span className="rh-ic or">
            <Icon name="cash" />
          </span>
          <div>
            <b>Rent Fund</b>
            <div className="rh-sub">Help for tenants who can't pay the rent advance in one go.</div>
          </div>
        </div>
        <div className="note">
          <Icon name="info" size={16} />
          <span>Who can apply and how to apply show here once Rent Control confirms them.</span>
        </div>
        <button className="btn sec block rh-btn" onClick={call}>
          <Icon name="phone" /> Ask about the Rent Fund
        </button>
      </div>

      {/* stay safe */}
      <div className="card rh-card">
        <div className="rh-top c">
          <span className="rh-ic">
            <Icon name="shield" />
          </span>
          <b>Stay safe</b>
        </div>
        <ul className="rh-list">
          <li>Never pay anyone to "show" you a room. AGENTX has no agents.</li>
          <li>See the room and read the tenancy agreement before you pay.</li>
          <li>The Rent Act limits rent advance to 6 months.</li>
          <li>Get a receipt for every payment.</li>
          <li>Report any listing that looks wrong.</li>
        </ul>
      </div>
    </div>
  );
}
