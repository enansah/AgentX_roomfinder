import Icon from './Icon.jsx';
import './renewCard.css';

// "Never miss a plan payment": offers automatic payment on the landlord's Home and the hostel's Overview (optional)
export default function AutoPayCard({ text, btn = '', onSetUp, onLater }) {
  return (
    <div className="card lh-auto">
      {/* a small drawn bank card */}
      <span className="lh-auto-art" aria-hidden="true">
        <span className="lh-auto-card">
          <i />
          <em>•••• ••••</em>
        </span>
        <span className="lh-auto-ok">
          <Icon name="check" size={14} />
        </span>
      </span>
      <span className="lh-auto-t">
        <span className="lh-auto-tag">Optional</span>
        <b>Never miss a plan payment</b>
        <small>{text}</small>
      </span>
      <div className="lh-auto-b">
        <button className={'btn ' + btn} onClick={onSetUp}>
          Set up <Icon name="arrow" size={16} />
        </button>
        <button className="btn lh-auto-no" onClick={onLater}>
          Not now
        </button>
      </div>
    </div>
  );
}
