import { useState } from 'react';
import Icon from '../../components/Icon.jsx';

// A password box with an eye button that shows or hides what was typed.
// Takes the same props as the input (value, onChange, autoComplete…). The button never submits and keeps the typing spot.
export default function PwInput(props) {
  const [show, setShow] = useState(false);
  return (
    <span className="sx-pw">
      <input {...props} className="in" type={show ? 'text' : 'password'} autoCapitalize="off" spellCheck={false} />
      <button
        type="button"
        className="sx-pw-eye"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setShow(!show)}
        aria-label={show ? 'Hide password' : 'Show password'}
        aria-pressed={show}
        title={show ? 'Hide password' : 'Show password'}
      >
        <Icon name={show ? 'eyeOff' : 'eye'} />
      </button>
    </span>
  );
}
