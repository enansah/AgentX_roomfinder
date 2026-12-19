import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { ChatList } from '../../components/MessagesSheet.jsx';
import ChatPage from './ChatPage.jsx';

// Room chats. Tablets on their side and computers (900px and wider): the list on the left, the open chat on the
// right ("Pick a chat" when none is open). Narrower: the chat on its own, as before (the list is in Messages & help).
const WIDE = '(min-width: 900px)';
function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const ch = () => setWide(mq.matches);
    mq.addEventListener('change', ch);
    return () => mq.removeEventListener('change', ch);
  }, []);
  return wide;
}

export default function ChatsPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const wide = useWide();
  // a phone with no chat picked: the chats list on its own page
  if (!wide && id) return <ChatPage key={id} />;
  const open = (c) => nav('/chats/' + c.id, { replace: !!id }); // switching chats doesn't pile up Back steps
  const home = () => nav(-1);

  return (
    <div className="lc-two">
      <aside className={'lc-side' + (wide ? '' : ' alone')}>
        <div className="lc-side-h">
          <button className="ib gh" onClick={home} aria-label="Back">
            <Icon name="back" />
          </button>
          <b>Chats</b>
        </div>
        <div className="lc-side-l">
          <ChatList
            onOpen={open}
            active={id}
            empty={<p className="muted lc-side-none">No chats yet. When you message a landlord, or a renter messages you about a room, it shows here.</p>}
          />
        </div>
      </aside>
      {wide &&
        (id ? (
          <ChatPage key={id} />
        ) : (
          <div className="lc-pick">
            <span className="lc-pick-ic">
              <Icon name="chatPen" size={30} />
            </span>
            <b>Pick a chat</b>
            <small>Choose a chat on the left to read and reply.</small>
          </div>
        ))}
    </div>
  );
}
