import { useEffect } from 'react';
import Icon from '../../components/Icon.jsx';
import { useBack } from '../../lib/back.js';

// A hostel not on AGENTX yet, opened from the Find a hostel list: we have no beds or fees, so we point to Google Maps.
// Same frame as the hostel view: from the bottom on phones, from the right on tablets and PCs.
export default function GreyHostel({ g, near, gmap, onMap, onClaim, onClose }) {
  useBack(onClose);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="hs-modal-bg hs-view-bg" onClick={onClose}>
      <div className="hs-modal hs-view hs-gview" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={g.name}>
        <div className="hs-pubband">
          <span className="hs-logo lg">
            <Icon name="home" size={18} />
          </span>
          <span>
            <b>{g.name}</b>
            <small>Near {near}</small>
          </span>
          <button className="ib gh" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>

        <div className="hs-gv-note">
          <b>Not on AGENTX yet</b>
          <p>We don&apos;t have its beds, fees or photos. Search it on Google Maps for pictures, reviews and directions.</p>
          <small className="hs-unck">Location not checked</small>
        </div>

        <a className="btn hs-gv-go" href={gmap} target="_blank" rel="noreferrer">
          <Icon name="directions" size={18} /> Search on Google Maps
        </a>
        <button className="btn sec" onClick={onMap}>
          <Icon name="pin" size={18} /> See it on the map
        </button>
        <button className="hs-claim" onClick={onClaim}>
          Is this your hostel? <b>Claim it</b>
        </button>
      </div>
    </div>
  );
}
