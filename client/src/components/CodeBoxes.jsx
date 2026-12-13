// The 6-digit SMS code: six boxes with a dot in each; a typed number takes the dot's place.
// One hidden input sits over the boxes, so typing, pasting and the phone's code suggestion all work.
export default function CodeBoxes({ value, onChange, onKeyDown, autoFocus = true }) {
  const d = String(value || '').slice(0, 6);
  return (
    <div className="otp">
      <input
        className="otp-in"
        type="text"
        inputMode="numeric"
        maxLength={6}
        value={d}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
        onKeyDown={onKeyDown}
        aria-label="6-digit code"
        autoComplete="one-time-code"
        autoFocus={autoFocus}
      />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={'otp-box' + (d[i] ? ' full' : '') + (i === d.length ? ' next' : '')} aria-hidden="true">
          {d[i] || ''}
        </span>
      ))}
    </div>
  );
}
