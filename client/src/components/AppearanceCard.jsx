import Icon from './Icon.jsx';
import { useTheme } from '../lib/theme.jsx';
import './appearance.css';

const THEMES = [
  ['auto', 'Automatic', 'Follows your phone'],
  ['light', 'Light', 'Always light'],
  ['dark', 'Dark', 'Always dark'],
];
const SIZES = [
  [false, 'n', 'Normal', 'Standard size'],
  [true, 'l', 'Large', 'Bigger text and buttons'],
];

// Appearance card inside a profile page: theme and text size on this device
export default function AppearanceCard({ className = 'card' }) {
  const { pref, setPref, textLg, setTextLg } = useTheme();
  return (
    <div className={className + ' ap-in'}>
      <div className="ap-in-h">
        <span className="ap-in-ic">
          <Icon name={pref === 'dark' ? 'moon' : 'sun'} />
        </span>
        <span>
          <b>Appearance</b>
          <small>How AGENTX looks on this device</small>
        </span>
      </div>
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
    </div>
  );
}
