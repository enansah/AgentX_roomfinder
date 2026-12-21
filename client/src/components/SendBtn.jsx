import Icon from './Icon.jsx';

// The round send button beside a chat's typing box, like WhatsApp: a paper plane, or a tick when saving an edit
export default function SendBtn({ onClick, editing, disabled, className = '' }) {
  const label = editing ? 'Save' : 'Send';
  return (
    <button type="button" className={'btn pri msg-send send-ic ' + className} onClick={onClick} disabled={disabled} aria-label={label} title={label}>
      <Icon name={editing ? 'check' : 'send'} size={21} />
    </button>
  );
}
