import Icon from '../components/Icon.jsx';

// Stand-in for pages we haven't built yet, so every button already goes somewhere
export default function ComingNext({ title, note }) {
  return (
    <div className="page-in">
      <div className="empty">
        <span className="empty-ic">
          <Icon name="door" size={26} />
        </span>
        <b>{title}</b>
        <span>{note || 'This page is coming in a later step.'}</span>
      </div>
    </div>
  );
}
