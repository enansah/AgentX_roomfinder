import { Icon, Modal, Segmented } from './ui.jsx';
import { ROOM_TYPES } from '../data/regions.js';
import { AGREEMENT_LENGTHS, METER, ROOM_SIZES, WASHROOM } from '../data/options.js';
import { EMPTY_FILTERS, countActive } from '../lib/filters.js';

const ANY = { v: '', label: 'Any' };
const BUDGET_PRESETS = { month: [300, 500, 800, 1200, 2000], year: [3600, 6000, 9600, 14400, 24000] };

export default function FilterSheet({ filters, setFilters, resultCount, onClose }) {
  const set = (key) => (v) => setFilters((f) => ({ ...f, [key]: v }));
  const active = countActive(filters);

  function setPeriod(period) {
    // Keep the same budget when switching between month and year.
    setFilters((f) => {
      if (f.period === period || !f.budget) return { ...f, period };
      const n = Number(f.budget);
      return { ...f, period, budget: String(period === 'year' ? n * 12 : Math.round(n / 12)) };
    });
  }

  return (
    <Modal
      title="Filters"
      onClose={onClose}
      size="lg"
      footer={
        <>
          <button
            className="btn btn-ghost"
            disabled={!active}
            onClick={() => setFilters((f) => ({ ...EMPTY_FILTERS, region: f.region, area: f.area }))}
          >
            Clear all
          </button>
          <button className="btn btn-primary grow" onClick={onClose}>
            Show {resultCount} room{resultCount === 1 ? '' : 's'}
          </button>
        </>
      }
    >
      <div className="filter-group">
        <h3><Icon name="cash" /> Budget</h3>
        <Segmented
          name="Budget period"
          value={filters.period}
          onChange={setPeriod}
          options={[{ v: 'month', label: 'Per month' }, { v: 'year', label: 'Per year' }]}
        />
        <div className="money-input">
          <span>Up to GH₵</span>
          <input
            inputMode="numeric"
            value={filters.budget}
            placeholder={filters.period === 'month' ? '300' : '4200'}
            onChange={(e) => set('budget')(e.target.value.replace(/\D/g, ''))}
            aria-label="Highest rent"
          />
          <span className="muted">/{filters.period}</span>
        </div>
        <div className="chip-row">
          {BUDGET_PRESETS[filters.period].map((p) => (
            <button key={p} className={`chip ${Number(filters.budget) === p ? 'active' : ''}`} onClick={() => set('budget')(String(p))}>
              GH₵{p.toLocaleString()}
            </button>
          ))}
        </div>
      </div>

      <div className="filter-group">
        <h3><Icon name="home" /> Room type</h3>
        <Segmented name="Room type" value={filters.type} onChange={set('type')} options={[ANY, ...ROOM_TYPES.map((t) => ({ v: t, label: t }))]} />
      </div>

      <div className="filter-group">
        <h3><Icon name="ruler" /> Room size</h3>
        <Segmented name="Room size" value={filters.size} onChange={set('size')} options={[ANY, ...ROOM_SIZES.map((s) => ({ v: s.v, label: `${s.label} · ${s.hint}` }))]} />
      </div>

      <div className="filter-group">
        <h3><Icon name="file" /> Tenancy agreement length</h3>
        <Segmented name="Agreement length" value={filters.agreement} onChange={set('agreement')} options={[ANY, ...AGREEMENT_LENGTHS.map((a) => ({ v: String(a.v), label: a.label }))]} />
      </div>

      <div className="filter-group">
        <h3><Icon name="water" /> Water</h3>
        <Segmented
          name="Water"
          value={filters.water}
          onChange={set('water')}
          options={[ANY, { v: 'any', label: 'Has running water' }, { v: 'inside', label: 'Tap in the room' }]}
        />
      </div>

      <div className="filter-group">
        <h3><Icon name="bolt" /> Electricity meter</h3>
        <Segmented name="Meter" value={filters.meter} onChange={set('meter')} options={[ANY, ...METER]} />
      </div>

      <div className="filter-group">
        <h3><Icon name="bath" /> Washroom</h3>
        <Segmented name="Washroom" value={filters.washroom} onChange={set('washroom')} options={[ANY, ...WASHROOM]} />
      </div>

      <div className="filter-group">
        <h3><Icon name="kitchen" /> Kitchen</h3>
        <Segmented
          name="Kitchen"
          value={filters.kitchen}
          onChange={set('kitchen')}
          options={[ANY, { v: 'any', label: 'Has a kitchen' }, { v: 'private', label: 'Private kitchen' }]}
        />
      </div>

      <div className="filter-group">
        <h3><Icon name="user" /> Landlord lives in the house</h3>
        <Segmented name="Landlord on premises" value={filters.landlord} onChange={set('landlord')} options={[ANY, { v: 'yes', label: 'Yes' }, { v: 'no', label: 'No' }]} />
      </div>

      <div className="filter-group">
        <h3><Icon name="pin" /> Close to (within 3 km)</h3>
        <Segmented
          name="Close to"
          value={filters.near}
          onChange={set('near')}
          options={[ANY, { v: 'hospital', label: 'Hospital' }, { v: 'school', label: 'School / university' }, { v: 'station', label: 'Trotro station' }, { v: 'market', label: 'Market' }]}
        />
      </div>

      <p className="muted small">Tip: you can also tap a room type in the colour key on the map.</p>
    </Modal>
  );
}
