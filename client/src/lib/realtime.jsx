import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './auth.jsx';
import { api } from './api.js';
import { lazyPage } from './lazyPage.js';
// the call window loads only when a call starts
const CallWindow = lazy(lazyPage(() => import('../components/CallWindow.jsx')));

const LiveContext = createContext(null);

// Free public STUN servers find a path between two phones. Some mobile networks block the direct path, so before
// each call the server also hands out short-lived passwords for a TURN relay (Cloudflare's) that carries the voice instead.
const ICE = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
const CONNECT_SECS = 25; // a call that hasn't connected by then shows "Could not connect"

// The live connection for signed-in users: new messages, unread count, typing, who is online, and calls.
// ns: a second connection in its own socket space instead ("/hg": a student chatting with a hostel as a guest);
// nobody: the heading when a call isn't answered; nobodyNote: the line under it (else the usual one)
export function LiveProvider({ children, ns, nobody = 'Landlord unavailable', nobodyNote }) {
  const { user, setUser } = useAuth();
  const [socket, setSocket] = useState(null);
  const [unread, setUnread] = useState(0);
  const [call, setCall] = useState(null);
  const callRef = useRef(null);
  const pc = useRef(null);
  const mic = useRef(null);
  const audio = useRef(null);
  const tick = useRef(null);
  const queue = useRef(Promise.resolve());
  const ice = useRef({ list: ICE, until: 0 });
  const connectT = useRef(null);
  callRef.current = call;

  // count unread messages across my chats
  const refreshUnread = useCallback(() => {
    if (ns) return;
    if (!user) return setUnread(0);
    api('/chats')
      .then((d) => setUnread(d.chats.reduce((n, c) => n + c.unread, 0)))
      .catch(() => {});
  }, [user]);

  // connect while signed in; reconnects on its own after a network drop
  useEffect(() => {
    if (!user && !ns) return setSocket(null);
    // the socket code loads only once someone is signed in
    let s = null;
    let gone = false;
    import('socket.io-client').then(({ io }) => {
      if (gone) return;
      s = ns ? io(ns, { withCredentials: true }) : io({ withCredentials: true });
      setSocket(s);
    });
    refreshUnread();
    return () => {
      gone = true;
      s?.disconnect();
    };
  }, [user, ns, refreshUnread]);

  // new messages from others bump the unread count (the chat page marks them read)
  useEffect(() => {
    if (!socket || ns) return;
    const onMsg = (m) => String(m.sender_id) !== String(user?.id) && setUnread((n) => n + 1);
    socket.on('msg', onMsg);
    return () => socket.off('msg', onMsg);
  }, [socket, user, ns]);

  // this device was signed out from another one (Your devices)
  useEffect(() => {
    if (!socket || ns) return;
    const out = () => setUser(null);
    socket.on('signedout', out);
    return () => socket.off('signedout', out);
  }, [socket, ns, setUser]);

  // stop the microphone, the voice link and the timers
  const hangUp = useCallback(() => {
    clearInterval(tick.current);
    clearTimeout(connectT.current);
    pc.current?.close();
    pc.current = null;
    mic.current?.getTracks().forEach((t) => t.stop());
    mic.current = null;
  }, []);

  const patch = (p) => setCall((c) => (c ? { ...c, ...p } : c));
  const ended = useCallback(() => {
    hangUp();
    patch({ live: false, phase: 'Call ended', ending: true });
    setTimeout(() => setCall((c) => (c?.ending ? null : c)), 900);
  }, [hangUp]);

  // the servers a call connects through, kept until shortly before the relay passwords run out
  const loadIce = useCallback(async () => {
    if (ice.current.until > Date.now()) return;
    try {
      const d = await api('/calls/ice');
      if (Array.isArray(d.iceServers) && d.iceServers.length) ice.current = { list: d.iceServers, until: Date.now() + (d.ttl || 600) * 1000 };
    } catch {
      // the free STUN servers still work on most Wi-Fi
    }
  }, []);

  // the call never connected (the network blocked every path): say so, with Try again
  const noPath = useCallback(
    (callId) => {
      if (callRef.current?.callId !== callId || callRef.current?.live) return;
      socket?.emit('call:end', { callId });
      hangUp();
      patch({ off: true, offWhy: 'net', phase: 'Could not connect', incoming: false });
    },
    [socket, hangUp],
  );

  // the voice link: sends network paths and the offer/answer through the socket, plays the other voice
  const link = useCallback(
    (callId) => {
      const p = new RTCPeerConnection({ iceServers: ice.current.list });
      pc.current = p;
      clearTimeout(connectT.current);
      connectT.current = setTimeout(() => noPath(callId), CONNECT_SECS * 1000);
      mic.current.getTracks().forEach((t) => p.addTrack(t, mic.current));
      p.onicecandidate = (e) => e.candidate && socket.emit('call:signal', { callId, data: { ice: e.candidate } });
      p.ontrack = (e) => {
        if (audio.current) {
          audio.current.srcObject = e.streams[0];
          audio.current.play().catch(() => {});
        }
      };
      p.onconnectionstatechange = () => {
        if (p.connectionState === 'connected' && !callRef.current?.live) {
          clearTimeout(connectT.current);
          patch({ live: true, secs: 0 });
          tick.current = setInterval(() => setCall((c) => (c && c.live ? { ...c, secs: c.secs + 1 } : c)), 1000);
        }
        if (p.connectionState === 'failed') {
          if (!callRef.current?.live) return noPath(callId);
          socket.emit('call:end', { callId });
          ended();
        }
      };
      return p;
    },
    [socket, ended, noPath],
  );

  // the microphone, or a clear message when it is blocked
  const getMic = async () => {
    try {
      mic.current = await navigator.mediaDevices.getUserMedia({ audio: true });
      return true;
    } catch {
      return false;
    }
  };

  // call the other person in a chat (free, over the internet)
  const startCall = useCallback(
    async ({ chatId, who, sub }) => {
      if (!socket || callRef.current) return;
      hangUp();
      setCall({ chatId, who, sub, out: true, phase: 'Connecting over the internet…', live: false, off: false, secs: 0, muted: false, speaker: false, size: 'card' });
      if (!(await getMic())) return patch({ off: true, offWhy: 'mic', phase: 'Could not connect' });
      await loadIce();
      socket.emit('call:start', { chatId }, (r) => {
        // the server said why (e.g. too many calls): show its words, and free the microphone
        if (r?.error) return (hangUp(), patch({ off: true, offWhy: 'error', phase: 'Could not connect', note: r.error }));
        if (r?.off) {
          hangUp();
          return offWith('offline');
        }
        patch({ callId: r.callId, phase: 'Ringing…' });
      });
    },
    [socket, hangUp, loadIce],
  );

  // the free call could not connect: say why, with Try again
  const offWith = useCallback(
    (why) => {
      const none = /offline|declined|noanswer/.test(why);
      patch({ off: true, offWhy: why, phase: none ? nobody : 'Could not connect', note: none ? nobodyNote : undefined });
    },
    [nobody, nobodyNote],
  );

  // call events from the server
  useEffect(() => {
    if (!socket) return;
    const on = {
      'call:incoming': (c) => {
        if (callRef.current) return socket.emit('call:decline', { callId: c.callId });
        navigator.vibrate?.([400, 200, 400]);
        setCall({ callId: c.callId, chatId: c.chatId, who: c.from, sub: c.room, incoming: true, phase: 'Incoming call…', live: false, off: false, secs: 0, muted: false, speaker: false, size: 'card' });
      },
      // the landlord answered: the caller sends the offer
      'call:answered': async ({ callId }) => {
        if (callRef.current?.callId !== callId) return;
        patch({ phase: 'Connecting…' });
        const p = link(callId);
        await p.setLocalDescription(await p.createOffer());
        socket.emit('call:signal', { callId, data: { sdp: p.localDescription } });
      },
      // handled one after another, so a network path never arrives before the offer it belongs to
      'call:signal': ({ callId, data }) => {
        queue.current = queue.current.then(async () => {
          if (callRef.current?.callId !== callId) return;
          const p = pc.current || link(callId);
          if (data.sdp) {
            await p.setRemoteDescription(data.sdp);
            if (data.sdp.type === 'offer') {
              await p.setLocalDescription(await p.createAnswer());
              socket.emit('call:signal', { callId, data: { sdp: p.localDescription } });
            }
          } else if (data.ice) await p.addIceCandidate(data.ice).catch(() => {});
        }).catch(() => {});
      },
      'call:end': ({ callId, reason }) => {
        const c = callRef.current;
        if (!c || c.callId !== callId) return;
        if (c.out && !c.live && (reason === 'declined' || reason === 'noanswer')) {
          hangUp();
          return offWith(reason);
        }
        if (reason === 'elsewhere') {
          hangUp();
          return setCall(null);
        }
        ended();
      },
    };
    Object.entries(on).forEach(([k, f]) => socket.on(k, f));
    return () => Object.entries(on).forEach(([k, f]) => socket.off(k, f));
  }, [socket, link, ended, hangUp, offWith]);

  // buttons in the call window
  const actions = {
    answer: async () => {
      const c = callRef.current;
      if (!(await getMic())) {
        socket.emit('call:decline', { callId: c.callId });
        return patch({ incoming: false, off: true, offWhy: 'mic', phase: 'Could not connect' });
      }
      patch({ incoming: false, phase: 'Connecting…' });
      await loadIce();
      if (callRef.current?.callId !== c.callId) return;
      socket.emit('call:answer', { callId: c.callId });
    },
    decline: () => {
      socket.emit('call:decline', { callId: callRef.current.callId });
      hangUp();
      setCall(null);
    },
    end: () => {
      const c = callRef.current;
      if (c?.callId) socket.emit('call:end', { callId: c.callId });
      ended();
    },
    close: () => {
      hangUp();
      setCall(null);
    },
    retry: () => {
      const c = callRef.current;
      setCall(null);
      setTimeout(() => startCall({ chatId: c.chatId, who: c.who, sub: c.sub }), 0);
    },
    mute: () => {
      const m = !callRef.current.muted;
      mic.current?.getAudioTracks().forEach((t) => (t.enabled = !m));
      patch({ muted: m });
    },
    speaker: () => {
      const s = !callRef.current.speaker;
      if (audio.current) audio.current.volume = s ? 1 : 0.8;
      patch({ speaker: s });
    },
    size: (size) => patch({ size }),
  };

  return (
    <LiveContext.Provider value={{ socket, unread, refreshUnread, startCall, inCall: !!call }}>
      {children}
      <audio ref={audio} autoPlay playsInline hidden />
      {call && (
        <Suspense fallback={null}>
          <CallWindow call={call} {...actions} />
        </Suspense>
      )}
    </LiveContext.Provider>
  );
}

export const useLive = () => useContext(LiveContext) || {};

// listen to one live event while a page is open
export function useLiveEvent(event, fn) {
  const { socket } = useLive();
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!socket) return;
    const h = (d) => ref.current(d);
    socket.on(event, h);
    return () => socket.off(event, h);
  }, [socket, event]);
}

// "online", "last seen today at 14:02", "last seen 3 Dec"
export function seenText(online, lastSeen) {
  if (online) return 'online';
  if (!lastSeen) return 'offline';
  const d = new Date(lastSeen);
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  if (days <= 0) return 'last seen today at ' + time;
  if (days === 1) return 'last seen yesterday at ' + time;
  return 'last seen ' + d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}
