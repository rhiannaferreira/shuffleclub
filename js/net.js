// Shuffle Club online tables.
// Two browsers talk directly (WebRTC data channel via PeerJS); the free PeerJS
// broker only introduces them. The host's device runs the game and sends state;
// the guest sends taps. The API mirrors the small "room" interface the games use:
//   const table = await ShuffleNet.join('speed-abcd', { role: 'host' | 'guest' })
//   table.emit(topic, data) -> Promise
//   table.on(topic, fn({peer, sameTab, data})) -> unsubscribe
//   table.onPeers(fn({peers, joined, left})) -> unsubscribe
//   table.leave() -> Promise
(() => {
  const PREFIX = 'shuffleclub-v1-';
  const CONNECT_TIMEOUT = 20000;
  const GUEST_TRIES = 2;

  // Two phones on different networks (home wifi vs mobile data, most carriers) usually can't
  // reach each other directly, so a TURN relay has to carry the game. PeerJS's built-in relay
  // is often down, so we also use the Open Relay Project's public relay. Its servers take
  // time-limited logins signed with a shared secret that the project publishes for free use.
  const RELAY_HOST = 'staticauth.openrelay.metered.ca';
  const RELAY_SECRET = 'openrelayprojectsecret';
  async function relayLogin() {
    const username = Math.floor(Date.now() / 1000 + 24 * 3600) + ':shuffleclub';
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(RELAY_SECRET), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(username)));
    return { username, credential: btoa(String.fromCharCode(...sig)) };
  }
  async function iceServers() {
    const list = [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
      { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }
    ];
    try {
      const login = await relayLogin();
      list.push({
        urls: ['turn:' + RELAY_HOST + ':80', 'turn:' + RELAY_HOST + ':80?transport=tcp',
               'turn:' + RELAY_HOST + ':443', 'turns:' + RELAY_HOST + ':443?transport=tcp'],
        ...login
      });
    } catch (e) { /* no WebCrypto (plain http): direct and PeerJS relay only */ }
    return list;
  }

  // Tests (or a self-hosted broker) can set window.SHUFFLE_PEER_OPTS before this loads.
  const peerOpts = async () => Object.assign({ debug: 0, config: { iceServers: await iceServers() } }, window.SHUFFLE_PEER_OPTS || {});

  // Error.code tells the page what went wrong: 'no-table', 'taken', 'network', 'broker'.
  const netError = (code, msg) => Object.assign(new Error(msg || code), { code });
  const codeFor = err => {
    const t = err && err.type;
    if (t === 'peer-unavailable') return 'no-table';
    if (t === 'unavailable-id') return 'taken';
    if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') return 'broker';
    return (err && err.code) || 'network';
  };

  function makeTable(peer, role) {
    const conns = new Map(); // peer id -> DataConnection
    const topicSubs = new Map();
    const peerSubs = new Set();
    let closed = false;

    const info = id => ({ peer: id, sameTab: false, kind: 'viewer' });
    const notifyPeers = (joined, left) => {
      const ch = { peers: [...conns.keys()].map(info), joined: joined.map(info), left: left.map(info) };
      peerSubs.forEach(fn => { try { fn(ch); } catch (e) { console.error(e); } });
    };
    const deliver = (from, raw) => {
      if (!raw || typeof raw !== 'object' || typeof raw.t !== 'string') return;
      const subs = topicSubs.get(raw.t);
      if (subs) subs.forEach(fn => { try { fn({ peer: from, sameTab: false, data: raw.d }); } catch (e) { console.error(e); } });
    };

    function attach(conn) {
      const add = () => {
        if (closed) { conn.close(); return; }
        conns.set(conn.peer, conn);
        notifyPeers([conn.peer], []);
      };
      conn.on('data', d => deliver(conn.peer, d));
      const drop = () => {
        if (conns.get(conn.peer) !== conn) return;
        conns.delete(conn.peer);
        notifyPeers([], [conn.peer]);
      };
      conn.on('close', drop);
      conn.on('error', drop);
      if (conn.open) add(); else conn.on('open', add);
    }

    // Keep the host reachable if the phone briefly loses the broker, e.g. while the host
    // switches to Messages to send the code (phones pause background tabs).
    const revive = () => { if (!closed && !peer.destroyed && peer.disconnected) { try { peer.reconnect(); } catch (e) {} } };
    peer.on('disconnected', () => setTimeout(revive, 500));
    const onVisible = () => { if (document.visibilityState === 'visible') revive(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', revive);
    const reviveTimer = setInterval(revive, 5000);
    if (role === 'host') peer.on('connection', attach);

    return {
      attach,
      emit(topic, data) {
        if (closed) return Promise.reject(new Error('closed'));
        const msg = { t: topic, d: data };
        conns.forEach(c => { if (c.open) { try { c.send(msg); } catch (e) {} } });
        return Promise.resolve();
      },
      on(topic, fn) {
        if (!topicSubs.has(topic)) topicSubs.set(topic, new Set());
        topicSubs.get(topic).add(fn);
        return () => topicSubs.get(topic).delete(fn);
      },
      onPeers(fn) {
        peerSubs.add(fn);
        if (conns.size) fn({ peers: [...conns.keys()].map(info), joined: [...conns.keys()].map(info), left: [] });
        return () => peerSubs.delete(fn);
      },
      leave() {
        closed = true;
        clearInterval(reviveTimer);
        document.removeEventListener('visibilitychange', onVisible);
        window.removeEventListener('online', revive);
        conns.forEach(c => { try { c.close(); } catch (e) {} });
        conns.clear(); topicSubs.clear(); peerSubs.clear();
        try { peer.destroy(); } catch (e) {}
        return Promise.resolve();
      }
    };
  }

  function open(name, role) {
    const hostId = PREFIX + String(name).toLowerCase().replace(/[^a-z0-9-]/g, '');
    return peerOpts().then(opts => new Promise((resolve, reject) => {
      const peer = role === 'host' ? new window.Peer(hostId, opts) : new window.Peer(opts);
      let settled = false;
      const fail = err => {
        if (settled) return; settled = true; clearTimeout(timer);
        try { peer.destroy(); } catch (e) {}
        reject(netError(codeFor(err), err && err.message));
      };
      const timer = setTimeout(() => fail(netError(peer.open ? 'network' : 'broker', 'timeout')), CONNECT_TIMEOUT);
      peer.on('error', err => fail(err));

      peer.on('open', () => {
        const table = makeTable(peer, role);
        if (role === 'host') { settled = true; clearTimeout(timer); resolve(table); return; }
        const conn = peer.connect(hostId, { reliable: true, serialization: 'json' });
        conn.on('open', () => {
          if (settled) return; settled = true; clearTimeout(timer);
          table.attach(conn);
          resolve(table);
        });
        conn.on('error', fail);
        conn.on('close', () => fail(netError('network', 'closed')));
      });
    }));
  }

  async function join(name, opts = {}) {
    if (!window.Peer) throw netError('broker', 'Online play could not load.');
    const role = opts.role === 'host' ? 'host' : 'guest';
    if (role === 'host') return open(name, role);
    // A guest gets a second go: the first try often loses a race with a waking host phone.
    let last;
    for (let i = 0; i < GUEST_TRIES; i++) {
      try { return await open(name, role); } catch (e) { last = e; if (e.code !== 'network') break; }
    }
    throw last;
  }

  window.ShuffleNet = { join, available: () => !!window.Peer };
})();
