import { useEffect } from 'react';
import Icon from './Icon.jsx';
import { useToast } from '../lib/toast.jsx';
import { useBack } from '../lib/back.js';

// Share pop-up: the message and link, with WhatsApp, Copy link and (where the phone supports it) More
export default function ShareBox({ title, text, url, onClose }) {
  // phone Back closes it
  useBack(onClose);
  const say = useToast();

  // close with the Esc key
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {}
    onClose();
    say('Link copied.');
  };
  const more = () => {
    navigator.share({ title, text, url }).catch(() => {});
    onClose();
  };

  return (
    <div className="shr-bg" onClick={onClose}>
      <div className="shr-box" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="shr-h">
          <span className="shr-hi">
            <Icon name="share" />
          </span>
          <b>{title}</b>
          <button className="ib gh" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <p className="shr-t">{text}</p>
        <span className="shr-link">{url}</span>
        <div className="shr-opts">
          <a className="shr-o" href={'https://wa.me/?text=' + encodeURIComponent(text + ' ' + url)} target="_blank" rel="noreferrer" onClick={onClose}>
            <span className="shr-oi wa">
              <Icon name="chat" />
            </span>
            WhatsApp
          </a>
          <button className="shr-o" onClick={copy}>
            <span className="shr-oi">
              <Icon name="copy" />
            </span>
            Copy link
          </button>
          {typeof navigator.share === 'function' && (
            <button className="shr-o" onClick={more}>
              <span className="shr-oi">
                <Icon name="share" />
              </span>
              More
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
