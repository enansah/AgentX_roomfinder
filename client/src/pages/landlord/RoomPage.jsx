import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import Dialog from '../../components/Dialog.jsx';
import ShareBox from '../../components/ShareBox.jsx';
import { AgreementSheet, RoomBody } from '../../components/RoomDetail.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { money } from '../../lib/rooms.js';

// Room page: the landlord's own listing as tenants see it, with Remove and Edit room details at the bottom.
// Opens over My rooms: full screen on phones, a panel on the right on tablets and PCs.
export default function RoomPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const say = useToast();
  const { onRemoved } = useOutletContext() || {};
  const [r, setR] = useState(null); // the room (null while loading)
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [sheet, setSheet] = useState(''); // 'agreement' | 'share' | 'remove'
  const [busy, setBusy] = useState(false);

  const close = useCallback(() => nav('/landlord/rooms'), [nav]);

  // load the room when the page opens
  useEffect(() => {
    setR(null);
    setError('');
    api('/landlord/rooms/' + id)
      .then((d) => setR(d.room))
      .catch((e) => setError(e.message));
  }, [id]);

  // Esc closes the page (when no pop-up is open)
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !sheet && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet, close]);

  // copy the GPS address so tenants can paste it into a map
  const copyGps = async () => {
    try {
      await navigator.clipboard.writeText(r.gps_address);
    } catch {}
    setCopied(true);
  };

  // take the room off the map after the landlord says yes
  const remove = async () => {
    setBusy(true);
    try {
      await api('/landlord/rooms/' + id, { method: 'DELETE' });
      onRemoved?.(id);
      say('Room removed.');
      close();
    } catch (e) {
      say(e.message);
      setBusy(false);
    }
  };

  return (
    <>
      {/* dark cover over My rooms on tablets and PCs; tap it to close */}
      <div className="rp-scrim" onClick={close} aria-hidden="true" />

      <div className="rp" role="dialog" aria-label="Room page">
        {/* top bar: back, area, save, share */}
        <div className="rp-top">
          <button className="ib gh" onClick={close} aria-label="Back">
            <Icon name="back" />
          </button>
          <b className="rp-area">{r?.area || 'Room'}</b>
          <button className="ib gh" onClick={() => say('Saving rooms comes with the tenant pages.')} aria-label="Save room" disabled={!r}>
            <Icon name="heart" />
          </button>
          <button className="ib" onClick={() => setSheet('share')} aria-label="Share room" disabled={!r}>
            <Icon name="share" />
          </button>
        </div>

        {/* loading and error states */}
        {!r && !error && <p className="muted rp-msg">Loading the room…</p>}
        {error && (
          <div className="empty rp-msg">
            <span className="empty-ic">
              <Icon name="door" size={26} />
            </span>
            <b>{error}</b>
            <span>It may have been removed.</span>
            <button className="btn sec" onClick={close}>
              Back to My rooms
            </button>
          </div>
        )}

        {/* hidden by the AGENTX team after a report */}
        {r?.hidden_at && (
          <div className="rp-hid" role="status">
            <Icon name="shield" size={18} />
            <span>
              <b>Hidden after a report</b>
              Tenants can't see this room ({String(r.hidden_reason || 'a report').toLowerCase()}). Chat with us on the Help page and send proof to get it back.
            </span>
          </div>
        )}

        {r && <RoomBody r={r} mine helpTo="/landlord/help" copied={copied} copyGps={copyGps} openAgreement={() => setSheet('agreement')} />}

        {/* bottom buttons */}
        {r && (
          <div className="rp-foot">
            <button className="btn ghost red" onClick={() => setSheet('remove')}>
              <Icon name="trash" size={16} /> Remove
            </button>
            <Link className="btn pri grow" to={`/landlord/rooms/${id}/edit`}>
              <Icon name="edit" size={16} /> Edit room details
            </Link>
          </div>
        )}
      </div>

      {/* pop-ups */}
      {sheet === 'agreement' && <AgreementSheet r={r} mine onClose={() => setSheet('')} />}
      {sheet === 'share' && (
        <ShareBox
          title="Share this room"
          text={`${r.type} in ${r.area} · ${money(r.price)} a month, on AGENTX.`}
          url={`${window.location.origin}/rooms/${r.id}`}
          onClose={() => setSheet('')}
        />
      )}
      {sheet === 'remove' && (
        <Dialog title="Remove this room?" okLabel="Remove" danger busy={busy} onCancel={() => setSheet('')} onOk={remove}>
          {r.type} in {r.area} comes off the map. Tenants can no longer find it.
        </Dialog>
      )}
    </>
  );
}
