import Icon from './Icon.jsx';

// The x inside a search box: shows once something is typed, empties the box and keeps the cursor there
export default function ClearX({ value, onClear }) {
  if (!value) return null;
  return (
    <button type="button" className="q-x" onMouseDown={(e) => e.preventDefault()} onClick={onClear} aria-label="Clear search" title="Clear">
      <Icon name="close" size={14} />
    </button>
  );
}
