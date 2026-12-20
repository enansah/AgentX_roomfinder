import Icon from './Icon.jsx';
import { PHOTO_WARN } from '../lib/photoCheck.js';

// A note on a photo that looks dark or blurry, with Retake and Keep anyway.
// A photo too dark or blurry to use was not added: only Retake and Remove.
export default function PhotoWarn({ kind, src, onRetake, onKeep, onRemove }) {
  const w = PHOTO_WARN[kind];
  if (!w) return null;
  return (
    <div className={'pw-card' + (w.block ? ' block' : '')} role={w.block ? 'alert' : 'status'}>
      {src ? <img src={src} alt="" /> : <Icon name="camera" />}
      <span className="pw-t">
        <b>{w.title}</b>
        <small>{w.tip}</small>
      </span>
      <span className="pw-b">
        <button type="button" className="btn pri sm" onClick={onRetake}>
          <Icon name="camera" size={15} /> Retake
        </button>
        {w.block ? (
          <button type="button" className="btn ghost sm" onClick={onRemove}>
            Remove
          </button>
        ) : (
          <button type="button" className="btn ghost sm" onClick={onKeep}>
            Keep anyway
          </button>
        )}
      </span>
    </div>
  );
}

// the small mark on the photo itself
export const PhotoWarnDot = () => (
  <span className="pw-dot" aria-label="This photo could be better">
    !
  </span>
);
