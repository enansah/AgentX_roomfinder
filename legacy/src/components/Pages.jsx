import { EmptyState, Icon, SectionTitle } from './ui.jsx';
import { RoomRow } from './RoomCard.jsx';
import { RENT_CONTROL, RENT_FUND } from '../data/rentControl.js';

export function SavedPage({ rooms, userPos, saved, onToggleSave, onOpen, onExplore }) {
  return (
    <div className="page-inner">
      <h2 className="page-title">Saved rooms</h2>
      {rooms.length === 0 ? (
        <EmptyState
          icon="heart"
          title="Nothing saved yet"
          action={<button className="btn btn-primary" onClick={onExplore}><Icon name="search" /> Find rooms</button>}
        >
          Tap the heart on a room to keep it here and compare later.
        </EmptyState>
      ) : (
        <div className="rows">
          {rooms.map((l) => (
            <RoomRow key={l.id} l={l} userPos={userPos} saved={saved.has(l.id)} onToggleSave={() => onToggleSave(l.id)} onOpen={() => onOpen(l.id)} />
          ))}
        </div>
      )}
    </div>
  );
}

function ContactButton({ href, icon, label, missing }) {
  if (!href) {
    return (
      <button className="btn btn-secondary block" disabled title="Not added yet">
        <Icon name={icon} /> {label} <span className="badge">{missing}</span>
      </button>
    );
  }
  return (
    <a className="btn btn-secondary block" href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noreferrer">
      <Icon name={icon} /> {label}
    </a>
  );
}

function TodoBox({ children }) {
  return (
    <div className="todo-box">
      <Icon name="info" size={16} />
      <span>{children}</span>
    </div>
  );
}

export function RentHelpPage() {
  const fundReady = RENT_FUND.about || RENT_FUND.whoCanApply.length || RENT_FUND.howToApply.length;
  return (
    <div className="page-inner">
      <h2 className="page-title">Rent help</h2>

      <section className="card info-card">
        <div className="info-card-head">
          <span className="hero-icon"><Icon name="scale" size={22} /></span>
          <div>
            <h3>Rent Control Department</h3>
            <p className="muted">The government office for rent problems between tenants and landlords.</p>
          </div>
        </div>
        <ul className="plain-list">
          <li>Complaints about rent, rent advance and eviction</li>
          <li>Disputes between tenants and landlords</li>
          <li>Advice on your rights before you sign or pay</li>
        </ul>
        <div className="btn-stack">
          <ContactButton href={RENT_CONTROL.phone && `tel:${RENT_CONTROL.phone.replace(/\s/g, '')}`} icon="phone" label="Call Rent Control" missing="Number not added yet" />
          <ContactButton href={RENT_CONTROL.website} icon="globe" label="Visit their website" missing="Link not added yet" />
        </div>
        {RENT_CONTROL.offices && <p className="muted small">{RENT_CONTROL.offices}</p>}
      </section>

      <section className="card info-card">
        <div className="info-card-head">
          <span className="hero-icon accent"><Icon name="cash" size={22} /></span>
          <div>
            <h3>Rent Fund</h3>
            <p className="muted">Help for tenants who can't pay the rent advance in one go.</p>
          </div>
        </div>
        {fundReady ? (
          <>
            {RENT_FUND.about && <p>{RENT_FUND.about}</p>}
            {RENT_FUND.whoCanApply.length > 0 && (
              <>
                <SectionTitle>Who can apply</SectionTitle>
                <ul className="plain-list">{RENT_FUND.whoCanApply.map((x) => <li key={x}>{x}</li>)}</ul>
              </>
            )}
            {RENT_FUND.howToApply.length > 0 && (
              <>
                <SectionTitle>How to apply</SectionTitle>
                <ol className="plain-list numbered">{RENT_FUND.howToApply.map((x) => <li key={x}>{x}</li>)}</ol>
              </>
            )}
          </>
        ) : (
          <TodoBox>Details about who can apply and how are coming soon. Contact the Rent Control Department to ask about it now.</TodoBox>
        )}
        <ContactButton href={RENT_CONTROL.phone && `tel:${RENT_CONTROL.phone.replace(/\s/g, '')}`} icon="phone" label="Ask about the Rent Fund" missing="Number not added yet" />
      </section>

      <section className="card info-card">
        <div className="info-card-head">
          <span className="hero-icon"><Icon name="shield" size={22} /></span>
          <div>
            <h3>Stay safe</h3>
            <p className="muted">Simple rules that protect your money.</p>
          </div>
        </div>
        <ul className="plain-list">
          <li>AGENTX has no agents. Don't pay anyone a "viewing fee".</li>
          <li>Visit the room before you pay. Check the GPS address matches.</li>
          <li>Read and sign a tenancy agreement, and get a receipt for every payment.</li>
          <li>Ghana's Rent Act limits rent advance to 6 months. Ask Rent Control if a landlord asks for more.</li>
          <li>See something wrong? Use "Report this listing" on the room's page.</li>
        </ul>
      </section>
    </div>
  );
}
