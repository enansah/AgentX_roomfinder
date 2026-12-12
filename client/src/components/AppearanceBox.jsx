import { useEffect } from 'react';
import Icon from './Icon.jsx';
import { useTheme } from '../lib/theme.jsx';
import { useBack } from '../lib/back.js';

const THEMES = [
  ['auto', 'Automatic', 'Follows your phone'],
  ['light', 'Light', 'Always light'],
  ['dark', 'Dark', 'Always dark'],
];

// Appearance pop-up: pick Automatic, Light or Dark; the change shows straight away
export default function AppearanceBox({ onClose }) {
  // phone Back closes it
  useBack(onClose);
  const { pref, dark, setPref } = useTheme();

  // close with the Esc key
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="shr-bg" onClick={onClose}>
      <div className="shr-box ap-box" role="dialog" aria-modal="true" aria-label="Appearance" onClick={(e) => e.stopPropagation()}>
        <div className="shr-h">
          <span className="shr-hi">
            <Icon name={dark ? 'moon' : 'sun'} />
          </span>
          <b>Appearance</b>
          <button className="ib gh" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <span className="ap-lbl">Theme</span>
        <div className="ap-cards" role="group" aria-label="Theme">
          {THEMES.map(([k, label, note]) => (
            <button key={k} className={'ap-card' + (pref === k ? ' on' : '')} aria-pressed={pref === k} onClick={() => setPref(k)}>
              {/* small picture of the theme: light half, dark half, or both */}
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
      </div>
    </div>
  );
}
