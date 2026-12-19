import { useState } from 'react';
import Icon from './Icon.jsx';
import LegalBox from './LegalBox.jsx';

// A "Terms & privacy" card on an account page: this account's own terms of use and privacy policy, in a pop-up.
// who: 'manager', 'student', 'marketer' or 'staff' (landlords and renters have theirs in Account)
// sub: a short line under the heading, with an icon, like the staff profile's other cards
export default function LegalCard({ who, className = 'card', sub = '' }) {
  const [open, setOpen] = useState('');
  return (
    <div className={className + ' lgc'}>
      <div className="acc-legal">
        {sub ? (
          <div className="ap-in-h">
            <span className="ap-in-ic">
              <Icon name="file" />
            </span>
            <span>
              <b>Terms & privacy</b>
              <small>{sub}</small>
            </span>
          </div>
        ) : (
          <b>Terms & privacy</b>
        )}
        <button type="button" onClick={() => setOpen('terms')}>
          <span className="lg-si">
            <Icon name="file" size={16} />
          </span>
          <b>Terms of use</b>
          <Icon name="next" />
        </button>
        <button type="button" onClick={() => setOpen('privacy')}>
          <span className="lg-si">
            <Icon name="shield" size={16} />
          </span>
          <b>Privacy policy</b>
          <Icon name="next" />
        </button>
      </div>
      {open && <LegalBox start={open} who={who} onClose={() => setOpen('')} />}
    </div>
  );
}
