import { Icon } from './ui.jsx';
import { TYPE_COLORS } from '../data/regions.js';
import { METER, WASHROOM, labelOf } from '../data/options.js';
import { directionsUrl, distanceKm, formatDistance, money } from '../lib/geo.js';
import { coverSrc } from '../lib/photo.js';

// Small facts shown on every card, so rooms are easy to compare.
export function KeyFacts({ l }) {
  return (
    <ul className="key-facts">
      <li><Icon name="bolt" size={14} />{labelOf(METER, l.meter)}</li>
      <li><Icon name="bath" size={14} />{labelOf(WASHROOM, l.washroom)}</li>
      {l.water !== 'none' && <li><Icon name="water" size={14} />{l.water === 'inside' ? 'Water inside' : 'Water'}</li>}
    </ul>
  );
}

function SaveButton({ saved, onToggle, className = '' }) {
  return (
    <button
      className={`save-btn ${saved ? 'on' : ''} ${className}`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      aria-label={saved ? 'Remove from saved' : 'Save room'}
      aria-pressed={saved}
    >
      <Icon name="heart" size={18} filled={saved} />
    </button>
  );
}

// A room in the list.
export function RoomRow({ l, userPos, saved, onToggleSave, onOpen }) {
  const away = userPos ? formatDistance(distanceKm(userPos, l)) : null;
  return (
    <article className="room-row" onClick={onOpen} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onOpen()}>
      <div className="room-row-photo">
        <img src={coverSrc(l)} alt="" loading="lazy" width="104" height="104" />
        <SaveButton saved={saved} onToggle={onToggleSave} />
      </div>
      <div className="room-row-body">
        <div className="price-line">
          <strong>{money(l.price)}</strong><span>/month</span>
        </div>
        <div className="type-line">
          <i className="dot" style={{ background: TYPE_COLORS[l.type] }} />
          {l.type} · {l.area}
        </div>
        <KeyFacts l={l} />
        <div className="meta-line">
          {away ? <><Icon name="locate" size={13} /> {away} away</> : <><Icon name="pin" size={13} /> {l.region}</>}
          {!l.sample && <span className="badge badge-accent">Yours</span>}
        </div>
      </div>
    </article>
  );
}

// The card that pops up over the map when a pin is tapped.
export function RoomPreview({ l, userPos, saved, onToggleSave, onOpen, onClose }) {
  const away = userPos ? formatDistance(distanceKm(userPos, l)) : null;
  return (
    <article className="room-preview" aria-label={`${l.type} in ${l.area}`}>
      <button className="icon-btn ghost sm close-btn" onClick={onClose} aria-label="Close">
        <Icon name="close" size={16} />
      </button>
      <div className="room-preview-main" onClick={onOpen}>
        <img src={coverSrc(l)} alt="" width="112" height="112" />
        <div>
          <div className="price-line">
            <strong>{money(l.price)}</strong><span>/month</span>
          </div>
          <div className="muted small">{money(l.price * 12)} per year</div>
          <div className="type-line">
            <i className="dot" style={{ background: TYPE_COLORS[l.type] }} />
            {l.type} · {l.area}
          </div>
          <KeyFacts l={l} />
          {away && <div className="meta-line"><Icon name="locate" size={13} /> {away} away</div>}
        </div>
      </div>
      <div className="btn-row">
        <button className="btn btn-primary grow" onClick={onOpen}>View room</button>
        <a className="btn btn-secondary" href={directionsUrl(l.lat, l.lng)} target="_blank" rel="noreferrer" aria-label="Directions">
          <Icon name="directions" />
        </a>
        <SaveButton saved={saved} onToggle={onToggleSave} className="btn btn-secondary" />
      </div>
    </article>
  );
}
