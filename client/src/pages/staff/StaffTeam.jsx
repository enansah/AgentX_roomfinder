import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from '../../components/Icon.jsx';
import Dialog from '../../components/Dialog.jsx';
import { api } from '../../lib/api.js';
import { useToast } from '../../lib/toast.jsx';
import { staffInitials, staffWhen } from './staffUtil.js';
import StaffPay from './StaffPay.jsx';
import Sheet from '../../components/Sheet.jsx';

// manager areas the main manager can switch off for the other manager
const AREAS = [
  ['team', 'Team', 'Invite, remove and reset members'],
  ['money', 'Money and pay', 'Payments, staff pay and paying marketers'],
  ['marketers', 'All marketers', 'Off: only marketers they added'],
  ['chats', 'All live chats', 'Off: only chats they took part in'],
  ['log', "Everyone's log", 'Off: only their own actions'],
  ['ids', 'Landlord checks', "Review landlords' Ghana Card and selfie"],
];

const INV_LOOK = { sent: ['Sent', 'org'], joined: ['Joined', 'grn'], expired: ['Expired', 'grey'], cancelled: ['Cancelled', 'red'] };

// Team (manager only): numbers, invite a teammate, team members, pay and chat access, and invites
export default function StaffTeam({ me }) {
  const say = useToast();
  const [d, setD] = useState(null);
  const [form, setForm] = useState(null);
  const [just, setJust] = useState(null);
  const [ask, setAsk] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState(null); // the member whose pop-up is open

  const load = useCallback(
    () =>
      api('/staff/team')
        .then(setD)
        .catch((e) => say(e.message)),
    [say],
  );
  useEffect(() => {
    load();
  }, [load]);

  // send the invite (the code is emailed; while developing it shows here)
  const send = async () => {
    setBusy(true);
    try {
      const r = await api('/staff/invites', { method: 'POST', body: form });
      setForm(null);
      setJust(r);
      say('Invite sent. Code ' + r.code);
      load();
    } catch (e) {
      setForm({ ...form, error: e.message });
    } finally {
      setBusy(false);
    }
  };

  // resend or cancel an invite; remove, give back or reset a member
  const act = async (path, msg, body) => {
    try {
      const r = await api(path, { method: 'POST', body: body || {} });
      say(typeof msg === 'function' ? msg(r) : msg);
      load();
    } catch (e) {
      say(e.message);
    }
  };

  // the main manager turns one of the other manager's areas on or off
  const setArea = async (m, area, on) => {
    const perms = Object.fromEntries(AREAS.map(([a]) => [a, m.perms?.[a] !== false]));
    perms[area] = on;
    try {
      await api(`/staff/members/${m.id}/perms`, { method: 'POST', body: { perms } });
      say(m.name.split(' ')[0] + (on ? ' can now see ' : ' no longer sees ') + AREAS.find(([a]) => a === area)[1] + '.');
      load();
    } catch (e) {
      say(e.message);
    }
  };

  // chat access: who may answer people's chats (the manager always can)
  const chat = async (m, on) => {
    try {
      const r = await api(`/staff/members/${m.id}/chat`, { method: 'POST', body: { on } });
      say(
        r.on
          ? m.name.split(' ')[0] + ' can answer chats now.'
          : m.name.split(' ')[0] + ' no longer answers chats.' + (r.back ? ' Their open chats went back to Waiting.' : ''),
      );
      load();
    } catch (e) {
      say(e.message);
    }
  };

  // Landlord checks: which Support members may review landlords' Ghana Cards (managers always can)
  const ids = async (m, on) => {
    try {
      await api(`/staff/members/${m.id}/ids`, { method: 'POST', body: { on } });
      say(m.name.split(' ')[0] + (on ? ' can review landlord checks now.' : ' no longer reviews landlord checks.'));
      load();
    } catch (e) {
      say(e.message);
    }
  };

  if (!d) return null;
  const active = d.members.filter((m) => m.active);
  const waiting = d.invites.filter((i) => i.status === 'sent').length;
  // up to two managers at once
  const mgrs = active.filter((m) => m.role === 'manager');
  const full = mgrs.length >= 2;
  const FULL = 'AGENTX can have at most two managers.';

  return (
    <>
      <div className="sx-tk">
        <div className="card">
          <b className="c1">{active.length}</b>
          <small>Members</small>
        </div>
        <div className="card">
          <b className="c2">{active.filter((m) => m.online).length}</b>
          <small>Online now</small>
        </div>
        <div className="card">
          <b className="c3">{waiting}</b>
          <small>Invites waiting</small>
        </div>
      </div>

      {/* tablet and PC: inviting and the members on the left, pay and invites on the right; the count boxes stay at
          the top and each column scrolls on its own */}
      <div className="sx-two pin-cols">
        <div className="sx-col">
          {/* invite a teammate */}
          {!form ? (
            <button className="btn pri block" onClick={() => (setForm({ name: '', email: '', role: 'support', error: '' }), setJust(null))}>
              <Icon name="plus" size={18} /> Invite a teammate
            </button>
          ) : (
            <div className="card sx-inv">
              <div className="sx-inv-h">
                <b>Invite a teammate</b>
                <button className="ib gh" onClick={() => setForm(null)} aria-label="Close">
                  <Icon name="close" size={18} />
                </button>
              </div>
              <label className="sx-f">
                <span className="lbl">Their name (optional)</span>
                <input className="in" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ama Kyei" />
              </label>
              <label className="sx-f">
                <span className="lbl">Work email</span>
                <input
                  className="in"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  onKeyDown={(e) => e.key === 'Enter' && send()}
                  placeholder="ama@myagentxrent.com"
                />
              </label>
              <div className="sx-f">
                <span className="lbl">Role</span>
                <div className="segs">
                  <button className={'seg' + (form.role === 'support' ? ' on' : '')} onClick={() => setForm({ ...form, role: 'support', error: '' })}>
                    <Icon name="chat" size={16} />
                    Support team
                  </button>
                  <button
                    className={'seg' + (form.role === 'manager' ? ' on' : '') + (full ? ' off' : '')}
                    onClick={() => setForm({ ...form, role: full ? 'support' : 'manager', error: full ? FULL : '' })}
                  >
                    <Icon name="shield" size={16} />
                    Manager
                  </button>
                </div>
                <span className="hint">
                  {form.role === 'manager'
                    ? 'Can do everything you can: invite and remove Support members, pay, and see all chats.'
                    : 'Can check reports and use live chat. Cannot invite anyone.'}
                </span>
              </div>
              {full && (
                <span className="sx-onemgr">
                  {FULL} {mgrs.map((m) => m.name).join(' and ')} are the managers, so new people join as Support team.
                </span>
              )}
              {form.error && <span className="err">{form.error}</span>}
              <button className="btn pri block" onClick={send} disabled={busy}>
                {busy ? 'Please wait…' : 'Send invite by email'}
              </button>
              <span className="sx-fine">The code works once, only with this email, and expires in 7 days.</span>
            </div>
          )}

          {/* the invite just sent */}
          {just?.reset && (
            <div className="sx-just">
              <b>Reset link sent to {just.email}</b>
              <small>It works for 30 minutes. They were signed out everywhere.</small>
              {just.devLink && (
                <small>
                  Development: no email is sent yet. The link is <a href={just.devLink}>{just.devLink}</a>
                </small>
              )}
            </div>
          )}
          {just && !just.reset && (
            <div className="sx-just">
              <b>Invite sent to {just.email}</b>
              <span>
                Their code is <b>{just.code}</b>
              </span>
              <small>
                {just.dev ? 'Development: no email is sent yet. ' : ''}They tap "Set up your staff account" on the sign-in page and use this code with that
                email.
              </small>
            </div>
          )}

          <h3 className="h3">Team members</h3>
          <div className="card sx-mem">
            {d.members.map((m) => {
              const mine = String(m.id) === String(me.id);
              // the card itself is not a button, like the prototype: ⋮ → Show account opens a Support member's account,
              // and (for the main manager) ⋮ → What they see opens the other manager's access switches
              const canShow = m.active && !mine && m.role === 'support';
              const openIt = () => setPick(m);
              return (
                <div key={m.id} className={'sx-mrow' + (m.active ? '' : ' off')}>
                  <span className="sx-mav">
                    {m.photo ? <img className="av-img" src={m.photo} alt="" /> : staffInitials(m.name)}
                    <i className={!m.active ? 'gone' : m.online ? 'on' : ''} />
                  </span>
                  <span className="sx-mt">
                    <span>
                      <b>
                        {m.name}
                        {mine ? ' (you)' : ''}
                      </b>
                      <span className={'sx-role ' + (m.role === 'manager' ? 'mgr' : 'sup')}>{m.role === 'manager' ? 'Manager' : 'Support'}</span>
                    </span>
                    <small>{!m.active ? 'Access removed' : (m.online ? 'Online' : 'Away') + ' · ' + m.done + ' done this week'}</small>
                  </span>
                  {/* the second manager can step down from their own card; the main manager can't (AGENTX always keeps one) */}
                  {mine && m.role === 'manager' && !me.main && (
                    <MemberMenu
                      name={m.name}
                      items={[
                        {
                          label: 'Step down to Support',
                          icon: 'down',
                          onClick: () => (mgrs.length > 1 ? setAsk({ kind: 'down', m }) : say("You're the only manager.")),
                        },
                      ]}
                    />
                  )}
                  {/* the main manager: the other manager's Money switch right on their card (Money menu, Edit payout, support bonus),
                      and the rest of what they see from their ⋮ menu */}
                  {!mine && m.role === 'manager' && m.active && me.main && (
                    <label className="sx-chatsw sx-mmoney" title="Money menu, Edit payout and the support bonus">
                      <span>Money</span>
                      <input
                        type="checkbox"
                        checked={m.perms?.money !== false}
                        onChange={(e) => setArea(m, 'money', e.target.checked)}
                        aria-label={'Money access for ' + m.name}
                      />
                      <i aria-hidden="true" />
                    </label>
                  )}
                  {!mine && m.role === 'manager' && m.active && me.main && (
                    <MemberMenu name={m.name} items={[{ label: 'What they see', icon: 'shield', onClick: openIt }]} />
                  )}
                  {/* a Support member's Landlord checks switch, right on their card */}
                  {!mine && m.role === 'support' && m.active && (
                    <label className="sx-chatsw sx-mmoney sx-idsw" title="Review landlords' Ghana Card and selfie">
                      <span>ID checks</span>
                      <input type="checkbox" checked={!!m.id_checks} onChange={(e) => ids(m, e.target.checked)} aria-label={'Landlord checks for ' + m.name} />
                      <i aria-hidden="true" />
                    </label>
                  )}
                  {/* Support members and removed members: the actions in a ⋮ menu */}
                  {!mine && !(m.role === 'manager' && m.active) && (
                    <MemberMenu
                      name={m.name}
                      items={
                        m.active
                          ? [
                              ...(canShow ? [{ label: 'Show account', icon: 'user', onClick: openIt }] : []),
                              {
                                label: 'Make manager',
                                icon: 'shield',
                                onClick: () => (full ? say(FULL) : setAsk({ kind: 'promote', m })),
                              },
                              {
                                label: 'Reset password',
                                icon: 'lock',
                                onClick: () => setAsk({ kind: 'reset', m }),
                              },
                              {
                                label: 'Remove access',
                                icon: 'close',
                                danger: true,
                                onClick: () => setAsk({ kind: 'remove', m }),
                              },
                            ]
                          : [
                              {
                                label: 'Give back access',
                                icon: 'check',
                                onClick: () => act(`/staff/members/${m.id}/access`, m.name.split(' ')[0] + ' can sign in again.', { active: true }),
                              },
                              {
                                label: 'Delete for good',
                                icon: 'trash',
                                danger: true,
                                onClick: () => setAsk({ kind: 'delete', m }),
                              },
                            ]
                      }
                    />
                  )}
                </div>
              );
            })}
          </div>
          {d.members.length > 7 && <span className="sx-more">Showing 7 of {d.members.length}. Scroll the list to see everyone.</span>}
        </div>

        <div className="sx-col">
          <StaffPay chat={chat} locked={me.can?.money === false} open={pick?.role === 'support' ? pick.id : null} member={pick} onClose={() => setPick(null)} />

          <h3 className="h3">Invites</h3>
          {d.invites.length === 0 && <div className="card sx-none">No invites yet.</div>}
          {d.invites.map((iv) => {
            const [label, cls] = INV_LOOK[iv.status];
            const when =
              iv.status === 'joined'
                ? 'joined ' + staffWhen(iv.joined_at)
                : iv.status === 'sent'
                  ? 'expires in ' + Math.max(1, Math.ceil((new Date(iv.expires_at) - Date.now()) / 864e5)) + ' days'
                  : iv.status;
            return (
              <div key={iv.id} className="card sx-ivc">
                <div className="sx-ivc-h">
                  <span>
                    <b>{iv.email}</b>
                    <small>
                      {iv.role === 'manager' ? 'Manager' : 'Support team'} · code {iv.code} · {when}
                    </small>
                  </span>
                  <span className={'sx-st ' + cls}>{label}</span>
                </div>
                {iv.status === 'sent' && (
                  <div className="sx-ivc-b">
                    <button
                      className="btn sec sm"
                      onClick={() => act(`/staff/invites/${iv.id}/resend`, 'Invite emailed again to ' + iv.email + '. It now expires in 7 days.')}
                    >
                      Resend email
                    </button>
                    <button className="btn ghost sm" onClick={() => act(`/staff/invites/${iv.id}/cancel`, 'Invite cancelled. The code no longer works.')}>
                      Cancel invite
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* the main manager sets what the other manager sees: a pop-up from their ⋮ menu */}
      {pick?.role === 'manager' && me.main && (
        <Sheet title={'What ' + pick.name.split(' ')[0] + ' sees as manager'} className="sx-msheet" trap onClose={() => setPick(null)}>
          {(() => {
            const m = d.members.find((x) => x.id === pick.id) || pick;
            return (
              <div className="sx-mperm">
                <small>Only you, the main manager, can change this. It counts from their next tap.</small>
                {AREAS.map(([a, label, hint]) => (
                  <div key={a} className="pay-line">
                    <span className="pay-k">
                      <b>{label}</b>
                      <small>{hint}</small>
                    </span>
                    <label className="sx-chatsw">
                      <input
                        type="checkbox"
                        checked={m.perms?.[a] !== false}
                        onChange={(e) => setArea(m, a, e.target.checked)}
                        aria-label={label + ' for ' + m.name}
                      />
                      <i aria-hidden="true" />
                    </label>
                  </div>
                ))}
              </div>
            );
          })()}
        </Sheet>
      )}

      {/* ask before removing someone or resetting their password */}
      {ask?.kind === 'remove' && (
        <Dialog
          title={'Remove ' + ask.m.name.split(' ')[0] + '?'}
          okLabel="Remove"
          danger
          onCancel={() => setAsk(null)}
          onOk={() => (setAsk(null), act(`/staff/members/${ask.m.id}/access`, ask.m.name.split(' ')[0] + ' can no longer sign in.', { active: false }))}
        >
          They are signed out straight away and can no longer sign in. You can give their access back later.
        </Dialog>
      )}
      {ask?.kind === 'reset' && (
        <Dialog
          title={'Reset ' + ask.m.name.split(' ')[0] + "'s password?"}
          okLabel="Send reset link"
          onCancel={() => setAsk(null)}
          onOk={() => (
            setAsk(null),
            act(`/staff/members/${ask.m.id}/reset`, (r) => (setJust({ reset: true, ...r }), 'Reset link sent to ' + r.email + '. It works for 30 minutes.'))
          )}
        >
          We email them a link to set a new password. It works for 30 minutes, and they are signed out everywhere.
        </Dialog>
      )}
      {ask?.kind === 'promote' && (
        <Dialog
          title={'Make ' + ask.m.name.split(' ')[0] + ' a manager?'}
          okLabel="Make manager"
          onCancel={() => setAsk(null)}
          onOk={() => (setAsk(null), act(`/staff/members/${ask.m.id}/promote`, ask.m.name.split(' ')[0] + ' is now a manager.'))}
        >
          They can do everything you can, except remove you. AGENTX can have at most two managers.
        </Dialog>
      )}
      {ask?.kind === 'down' && (
        <Dialog
          title="Step down to Support team?"
          okLabel="Step down"
          danger
          onCancel={() => setAsk(null)}
          onOk={async () => {
            setAsk(null);
            try {
              await api('/staff/step-down', { method: 'POST' });
              say('You are now on the Support team.');
              window.location.reload(); // the site opens again with Support pages
            } catch (e) {
              say(e.message);
            }
          }}
        >
          You will no longer see Team or Money, or manage others. The other manager stays.
        </Dialog>
      )}
      {ask?.kind === 'delete' && (
        <DeleteMember m={ask.m} onClose={() => setAsk(null)} onDone={(n) => (setAsk(null), say(n + ' was deleted for good.'), load())} />
      )}
    </>
  );
}

// where the ⋮ menu goes: under the button, its right edge lined up with it; above it when there's no room below
// (the phone's bottom bar counts as no room); kept 8px on screen
function menuPlace(at, box) {
  const r = at.getBoundingClientRect();
  const bar = document.querySelector('.snav')?.getBoundingClientRect();
  const floor = bar && bar.height && bar.top > r.bottom ? bar.top : window.innerHeight;
  const left = Math.max(8, Math.min(r.right - box.width, window.innerWidth - box.width - 8));
  const below = r.bottom + 6;
  const top = below + box.height <= floor - 8 ? below : Math.max(8, r.top - 6 - box.height);
  return { left, top };
}

// a ⋮ button and its small menu (Team members, and the star choice on Ratings).
// `label`: what it's for (screen readers); `dot`: a small dot on ⋮ when a choice is on; an item with `on` shows a check. It sits on top of the page (so the scrolling list can't cut it off),
// closes on an outside tap, Esc, scrolling or picking an item, and works with the arrow keys.
export function MemberMenu({ name, items, label, dot }) {
  const [open, setOpen] = useState(false);
  const btn = useRef(null);
  const box = useRef(null);
  const [pos, setPos] = useState(null);
  const close = (focusBack) => {
    setOpen(false);
    setPos(null);
    if (focusBack) btn.current?.focus();
  };

  // place it by the button, then move the keyboard to the first item once it shows
  useLayoutEffect(() => {
    if (open && box.current) setPos(menuPlace(btn.current, box.current.getBoundingClientRect()));
  }, [open]);
  const shown = open && !!pos;
  useEffect(() => {
    if (shown) box.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [shown]);

  // outside tap, Esc, scroll or a new window size closes it
  useEffect(() => {
    if (!open) return;
    const down = (e) => !box.current?.contains(e.target) && !btn.current?.contains(e.target) && close(false);
    const key = (e) => e.key === 'Escape' && close(true);
    const shut = (e) => !box.current?.contains(e.target) && close(false);
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', shut, true);
    window.addEventListener('resize', shut);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', shut, true);
      window.removeEventListener('resize', shut);
    };
  }, [open]);

  // up and down arrows move between the items
  const arrows = (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const all = [...box.current.querySelectorAll('button')];
    const i = all.indexOf(document.activeElement);
    all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus();
  };

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={'ib gh sx-mdots' + (open ? ' open' : '') + (dot ? ' dot' : '')}
        aria-label={label || 'Actions for ' + name}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => (e.stopPropagation(), open ? close(false) : setOpen(true))}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <Icon name="dots" />
      </button>
      {open &&
        createPortal(
          <div
            ref={box}
            className="sx-menu"
            role="menu"
            aria-label={label || 'Actions for ' + name}
            style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden' }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => (e.stopPropagation(), arrows(e))}
          >
            {items.map((it) => (
              <button
                key={it.label}
                type="button"
                role={it.on === undefined ? 'menuitem' : 'menuitemradio'}
                aria-checked={it.on === undefined ? undefined : it.on}
                className={(it.danger ? 'danger' : '') + (it.on ? ' on' : '')}
                onClick={() => (close(true), it.onClick())}
              >
                {it.icon && <Icon name={it.icon} size={18} />}
                {it.label}
                {it.on && <Icon name="check" size={16} className="sx-mck" />}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}

// delete a removed member for good: type their name to confirm. Their details are wiped; history shows "Removed member".
function DeleteMember({ m, onClose, onDone }) {
  const [typed, setTyped] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const first = m.name.split(' ')[0];
  const ok = async () => {
    if (typed.trim().toLowerCase() !== m.name.trim().toLowerCase()) return setErr('Type ' + m.name + ' exactly as shown.');
    setErr('');
    setBusy(true);
    try {
      await api(`/staff/members/${m.id}/delete`, { method: 'POST', body: { name: typed.trim() } });
      onDone(m.name);
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  };
  return (
    <Dialog title={'Delete ' + first + ' for good?'} okLabel="Delete for good" danger busy={busy} onCancel={onClose} onOk={ok}>
      <span className="sx-delmsg">
        Their name, email, phone and photo are wiped and they leave this list. The activity log, chats and payments stay, shown as &quot;Removed member&quot;.
        This can&apos;t be undone. Their email can be invited again later.
      </span>
      <label className="sx-delf">
        <span className="lbl">
          Type <b>{m.name}</b> to confirm
        </span>
        <input
          className="in"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && ok()}
          placeholder={m.name}
          autoComplete="off"
        />
      </label>
      {err && <span className="err">{err}</span>}
    </Dialog>
  );
}
