import Icon from './Icon.jsx';
import DropCard from './DropCard.jsx';
import { useTheme, THEME_NAMES } from '../lib/theme.jsx';

const THEMES = [
  ['auto', 'Automatic', 'Follows your phone'],
  ['light', 'Light', 'Always light'],
  ['dark', 'Dark', 'Always dark'],
];
const SIZES = [
  [false, 'n', 'Normal', 'Standard size'],
  [true, 'l', 'Large', 'Bigger text and buttons'],
];

// Appearance in a profile or account page: theme and text size on this device. Closed it shows the theme in use;
// tapping the heading drops the choices down (DropCard.jsx).
// row: a line in a settings list (the landlord and tenant Account page) instead of a card of its own
export default function AppearanceCard({ className = 'card', row = false }) {
  const { pref, dark, setPref, textLg, setTextLg } = useTheme();
  return (
    <DropCard
      icon={dark ? 'moon' : 'sun'}
      title="Appearance"
      sub={THEME_NAMES[pref]}
      subOpen={row ? THEME_NAMES[pref] : 'How AGENTX looks on this device'}
      className={className}
      row={row}
    >
      <span className="ap-lbl">Theme</span>
      <div className="ap-cards" role="group" aria-label="Theme">
        {THEMES.map(([k, label, note]) => (
          <button key={k} className={'ap-card' + (pref === k ? ' on' : '')} aria-pressed={pref === k} onClick={() => setPref(k)}>
            <span className={'ap-prev ' + k} aria-hidden="true">
              <i className="ap-l">
                <u />
                <u />
              </i>
              <i className="ap-d">
                <u />
                <u />
              </i>
            </span>
            <b>{label}</b>
            <small>{note}</small>
            <span className="ap-tick">
              <Icon name="check" size={16} />
            </span>
          </button>
        ))}
      </div>
      <span className="ap-lbl">Text size</span>
      <div className="ap-cards two" role="group" aria-label="Text size">
        {SIZES.map(([on, k, label, note]) => (
          <button key={k} className={'ap-card' + (textLg === on ? ' on' : '')} aria-pressed={textLg === on} onClick={() => setTextLg(on)}>
            <span className={'ap-aa ' + k} aria-hidden="true">
              Aa
            </span>
            <b>{label}</b>
            <small>{note}</small>
            <span className="ap-tick">
              <Icon name="check" size={16} />
            </span>
          </button>
        ))}
      </div>
    </DropCard>
  );
}
