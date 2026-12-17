import { useEffect, useMemo, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import Sheet from '../../components/Sheet.jsx';
import { AI_EXAMPLES, FILTER_GROUPS, countText, parseAi, visibleRooms } from '../../lib/find.js';
import { useBack } from '../../lib/back.js';
import { api } from '../../lib/api.js';

// the regions in the order the prototype lists them
const REGION_ORDER = ['Western North', 'Ahafo', 'Bono East', 'Savannah', 'North East', 'Oti', 'Western', 'Eastern', 'Northern', 'Central', 'Ashanti', 'Bono', 'Volta', 'Upper West', 'Upper East', 'Greater Accra'];

// Esc closes a pop-up that doesn't use <Sheet>
function useEsc(onClose) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
}

// Where do you want to live?: towns in the chosen region, then all 16 regions with their room counts
export function RegionSheet({ rooms, place, count, onPick, onClose }) {
  const towns = place.region ? [...new Set(rooms.filter((r) => r.region === place.region).map((r) => r.area))] : [];
  return (
    <Sheet
      title="Where do you want to live?"
      onClose={onClose}
      foot={
        <>
          <button className="btn ghost" onClick={() => onPick('', '', true)}>
            All of Ghana
          </button>
          <button className="btn pri grow" onClick={onClose}>
            Show {count}
          </button>
        </>
      }
    >
      {towns.length > 0 && (
        <div className="rgs">
          <span className="lbl">Towns in {place.region}</span>
          <div className="segs">
            {towns.map((t) => (
              <button key={t} className={'seg' + (place.area === t ? ' on' : '')} onClick={() => onPick(place.region, place.area === t ? '' : t, true)}>
                {t}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="rgs">
        <span className="lbl">All 16 regions</span>
        <div className="rg-grid">
          {REGION_ORDER.map((n) => (
            <button key={n} className={'btn sm ' + (place.region === n ? 'pri' : 'sec')} onClick={() => onPick(n, '', true)}>
              {n} <small>{rooms.filter((r) => r.region === n).length}</small>
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

// Budget and Filters: teal band on top, a card per group, Clear all and Show N rooms
// Filters in three sections; each filter is one line showing its choice, tap it to pick from a short list
const SECTIONS = [
  ['The room', ['type']],
  ['In the house', ['water', 'washroom', 'kitchen', 'meter', 'landlord']],
  ['Around it', ['near']],
];

export function FilterSheet({ budget, f, setFilter, count, onClear, onClose }) {
  // phone Back closes it
  useBack(onClose);
  useEsc(onClose);
  const [open, setOpen] = useState(''); // the filter whose list is open (one at a time)
  const groups = budget ? FILTER_GROUPS.slice(0, 1) : []; // Budget keeps its own card; Filters use the sections below
  const byKey = (k) => FILTER_GROUPS.find((g) => g.key === k);
  // one filter: its line, and its choices under it when open
  const line = (g) => {
    const cur = f[g.key];
    const sel = g.opts.find((o) => o.v === cur);
    const on = open === g.key;
    return (
      <div key={g.key} className={'frow-w' + (on ? ' open' : '')}>
        <button className="frow" onClick={() => setOpen(on ? '' : g.key)} aria-expanded={on}>
          <span className="fgrp-ic">
            <Icon name={g.icon} size={16} />
          </span>
          <b>{g.title}</b>
          <span className={'frow-v' + (cur ? ' on' : '')}>{sel ? sel.label : 'Any'}</span>
          <Icon name="down" size={16} />
        </button>
        {on && (
          <div className="fopts" role="listbox" aria-label={g.title} ref={(n) => n?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}>
            {[{ v: '', label: 'Any' }, ...g.opts].map((o) => (
              <button
                key={o.v || 'any'}
                role="option"
                aria-selected={cur === o.v}
                className={'fopt' + (cur === o.v ? ' on' : '')}
                onClick={() => (setFilter(g.key, o.v), setOpen(''))}
              >
                {o.label}
                {cur === o.v && <Icon name="check" size={16} />}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div
        className={'sheet fpop' + (budget ? ' fpbud' : ' fpgrp')}
        role="dialog"
        aria-modal="true"
        aria-label={budget ? 'Budget' : 'Filters'}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="fp-band">
          <span className="fp-ic">
            <Icon name={budget ? 'cash' : 'filter'} />
          </span>
          <div className="fp-t">
            <h2>{budget ? 'Budget' : 'Filters'}</h2>
            <small>{count} match</small>
          </div>
          <button className="fp-x" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <div className="sheet-body">
          {!budget &&
            SECTIONS.map(([title, keys]) => (
              <section key={title} className="fsec">
                <h3>{title}</h3>
                <div className="fsec-card">{keys.map((k) => line(byKey(k)))}</div>
              </section>
            ))}
          {groups.map((g) => {
            const cur = f[g.key];
            const sel = g.key === 'budget' ? cur && { label: 'Up to ₵' + Number(cur).toLocaleString('en-GB') } : g.opts.find((o) => o.v === cur);
            return (
              <div key={g.key} className={'fgrp' + (g.key === 'budget' ? ' fbud' : g.key === 'near' ? ' fwide' : '')}>
                <div className="fgrp-h">
                  <span className="fgrp-ic">
                    <Icon name={g.icon} size={16} />
                  </span>
                  <b>{g.title}</b>
                  <span className={'fsel' + (cur ? ' on' : '')}>{sel ? sel.label : g.key === 'budget' ? 'All' : 'Any'}</span>
                </div>
                {/* budget: All, or type the most you'll pay a month */}
                {g.key === 'budget' ? (
                  <div className="fbud-row">
                    <button className={'seg' + (!cur ? ' on' : '')} onClick={() => setFilter('budget', '')}>
                      All
                    </button>
                    <label className="fbud-up">
                      <span>Up to</span>
                      <span className={'fbud-in' + (cur ? ' on' : '')}>
                        <i>₵</i>
                        <input
                          inputMode="numeric"
                          placeholder="1200"
                          value={cur}
                          onChange={(e) => setFilter('budget', e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 6))}
                          aria-label="Most you will pay a month, in cedis"
                        />
                      </span>
                    </label>
                  </div>
                ) : (
                  <div className="segs">
                    {[{ v: '', label: 'Any' }, ...g.opts].map((o) => (
                      <button key={o.v || 'any'} className={'seg' + (cur === o.v ? ' on' : '')} onClick={() => setFilter(g.key, o.v)}>
                        {o.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="sheet-foot fp-foot">
          <button className="btn ghost" onClick={onClear}>
            <Icon name="close" size={16} /> Clear all
          </button>
          <button className="btn pri grow" onClick={onClose}>
            <Icon name="search" size={16} /> Show {count}
          </button>
        </div>
      </div>
    </div>
  );
}

// List · N rooms: every matching room as a card, with Map to go back
export function ListSheet({ shown, all, count, placeText, row, onClear, onClose }) {
  // phone Back closes it
  useBack(onClose);
  useEsc(onClose);
  return (
    <div className="sheet-bg lst-bg" onClick={onClose}>
      <div className="sheet lst" role="dialog" aria-modal="true" aria-label="Rooms list" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <div>
            <h2>{count}</h2>
            <small className="muted-s">{placeText}</small>
          </div>
          <button className="btn sec sm" onClick={onClose}>
            <Icon name="map" size={16} /> Map
          </button>
        </div>
        <div className="lst-scroll">
          {all && !shown.length && (
            <div className="noroom">
              <b>No rooms match</b>Try a bigger budget or fewer filters.
              <div className="noroom-b">
                <button className="btn sec" onClick={onClear}>
                  Clear filters
                </button>
              </div>
            </div>
          )}
          {shown.map(row)}
        </div>
      </div>
    </div>
  );
}

// Describe your room: words in, filters out. The word rules show what they understood as you type; Show asks the free AI
// models (one taking over when another fails) to read it too, and uses whichever understood more. No AI: the rules alone.
export function AiSheet({ rooms, look, onApply, onClose }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [miss, setMiss] = useState(false); // neither the AI nor the rules found a filter in it
  const ai = useMemo(() => parseAi(text, rooms), [text, rooms]);
  const has = ai.chips.length > 0;
  const go = async () => {
    setBusy(true);
    const phrase = await api('/ai/find', { method: 'POST', body: { text, kind: 'rooms' } })
      .then((d) => d.phrase)
      .catch(() => null);
    setBusy(false);
    const smart = phrase ? parseAi(phrase, rooms) : null;
    const best = smart && smart.chips.length >= ai.chips.length ? smart : ai;
    if (!best.chips.length) return setMiss(true); // nothing understood: stay so they can say it differently
    onApply(best);
  };
  const n = useMemo(() => visibleRooms(rooms, { region: ai.region, area: ai.area, f: ai.f }).length, [ai, rooms]);
  return (
    <Sheet
      title="Describe your room"
      onClose={onClose}
      foot={
        <>
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn pri grow" onClick={go} disabled={!text.trim() || busy}>
            {busy ? (
              'Reading…'
            ) : (
              <>
                <Icon name="search" size={16} /> {has ? 'Show ' + countText(n) : 'Search'}
              </>
            )}
          </button>
        </>
      }
    >
      <span className="ai-sub">Say what you need in your own words. AGENTX picks the filters for you.</span>
      <textarea
        className="in ai-in"
        rows={3}
        value={text}
        onChange={(e) => (setText(e.target.value), setMiss(false))}
        placeholder="e.g. Single room in Madina under GHC 400 with water"
        aria-label="Describe the room you want"
      />
      {miss && <span className="err">I couldn&apos;t pick filters from that. Add the area, the room type or your budget.</span>}
      {has ? (
        <div className="ai-grp">
          <small className="ai-h">I UNDERSTOOD</small>
          <div className="segs">
            {ai.chips.map((c) => (
              <span key={c} className="chip on">
                <Icon name="check" size={16} /> {c}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="ai-grp">
          <small className="ai-h">TRY ONE OF THESE</small>
          {AI_EXAMPLES.map((e) => (
            <button key={e} className="ai-ex" onClick={() => setText(e)}>
              <Icon name="sparkle" size={16} />
              {e}
            </button>
          ))}
        </div>
      )}
      <div className="note">
        <Icon name="info" size={16} />
        <span>Type it the way you talk. AGENTX AI reads it and picks the filters for you.</span>
      </div>
    </Sheet>
  );
}
