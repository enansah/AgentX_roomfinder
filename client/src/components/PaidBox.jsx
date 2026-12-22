import Icon from './Icon.jsx';
import { money2 } from '../lib/plan.js';

// a payment went through: what was added, the amount and its reference, until the payer taps Done
export default function PaidBox({ paid, onDone, className = 'btn grow lpp-go' }) {
  return (
    <div className="pf-box" role="status">
      <span className="pf-ic ok">
        <Icon name="check" />
      </span>
      <b>Payment approved</b>
      <span>{paid.text}</span>
      <small className="pf-ref">
        {money2(paid.total)} paid · Ref {paid.ref}
      </small>
      <div className="pf-acts">
        <button className={className} onClick={onDone} autoFocus>
          Done
        </button>
      </div>
    </div>
  );
}
