import { typePhone } from '../lib/phone.js';

// Phone number input with the Ghana flag in front. Spaces are added as the user types.
export default function PhoneField({ value, onChange, autoFocus, label = 'Phone number', hint = "We send a code to check it's yours." }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <span className="phone-in">
        <span className="phone-flag" aria-hidden="true">
          <i className="gh-flag" />
          GH
        </span>
        <input
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder="024 455 6677"
          value={value}
          onChange={(e) => onChange(typePhone(e.target.value))}
          autoFocus={autoFocus}
        />
      </span>
      {hint && <small className="field-hint">{hint}</small>}
    </label>
  );
}
