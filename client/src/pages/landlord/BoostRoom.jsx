import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import PaySheet from '../../components/PaySheet.jsx';

// Boost this room: the MoMo pay sheet over My rooms
export default function BoostRoom() {
  const { id } = useParams();
  const nav = useNavigate();
  const { rooms, reload } = useOutletContext();
  const room = rooms?.find((r) => String(r.id) === id);
  if (!room) return null;
  return <PaySheet kind="boost" room={room} onClose={() => nav('/landlord/rooms')} onPaid={reload} />;
}
