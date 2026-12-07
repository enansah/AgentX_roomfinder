import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import { LANDLORD_TERMS, LANDLORD_PRIVACY, RENTER_TERMS, RENTER_PRIVACY, LEGAL_DATE } from '../lib/legal.js';

// Terms of use and Privacy policy pop-up, with a tab for each. start: 'terms' or 'privacy'; who: 'landlord' or 'renter'
export default function LegalBox({ start = 'terms', who = 'landlord', onClose }) {
  const [tab, setTab] = useState(start);
  const renter = who === 'renter';
  const secs = tab === 'terms' ? (renter ? RENTER_TERMS : LANDLORD_TERMS) : renter ? RENTER_PRIVACY : LANDLORD_PRIVACY;
  const title = tab === 'terms' ? 'Terms of use' : 'Privacy policy';

  // close with the Esc key
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="lg-bg" onClick={onClose}>
      <div className="lg-box" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="lg-h">
          <div>
            <small>{renter ? 'For renters' : 'For landlords'}</small>
            <b>{title}</b>
          </div>
          <button className="ib gh" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <div className="lg-tabs" role="tablist">
          {[
            ['terms', 'Terms of use'],
            ['privacy', 'Privacy policy'],
          ].map(([k, label]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={'lg-tab' + (tab === k ? ' on' : '')} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>
        <div className="lg-body">
          {secs.map(([icon, h, p]) => (
            <div key={h} className="lg-sec">
              <b className="lg-sh">
                <span className="lg-si">
                  <Icon name={icon} size={16} />
                </span>
                {h}
              </b>
              <p>{p}</p>
            </div>
          ))}
          <p className="lg-note">Written in plain words. A lawyer checks the final version before launch. Last updated {LEGAL_DATE}.</p>
        </div>
      </div>
    </div>
  );
}
