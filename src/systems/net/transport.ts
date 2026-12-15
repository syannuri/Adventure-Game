/**
 * How two games find each other for online play.
 *
 * The game is a static site (no server of its own), so players connect directly, browser to
 * browser, over WebRTC (PeerJS). The free PeerJS broker is only used to introduce the two
 * browsers; game data then flows between them directly.
 *
 * `?mp=local` swaps in a BroadcastChannel transport: two tabs of the same browser can play
 * together without any network (used by the automated tests).
 *
 * When the direct route fails (routers that keep devices on one Wi-Fi apart, networks that block
 * the broker), messages go through a public MQTT relay instead (see relay.ts).
 */
import { brokers, Mqtt, firstBroker } from './relay';

/** One open connection to another player. */
export interface Link {
  send(m: unknown): void;
  close(): void;
  onData: (m: unknown) => void;
  onClose: () => void;
}

export type NetError = 'notfound' | 'taken' | 'network' | 'full' | 'lost' | 'server';

export interface Transport {
  /** claim a room code and accept friends (rejects with 'taken' or 'network') */
  host(code: string, onLink: (l: Link) => void): Promise<void>;
  /** connect to the friend hosting this room code (rejects with 'notfound' or 'network') */
  join(code: string): Promise<Link>;
  destroy(): void;
}

const PREFIX = 'anet-magical-adventure-room-';

/** a short diary of the last connection steps (window.__anettNetLog), to see why a join failed */
export const netLog: string[] = [];
function note(t: string) {
  netLog.push(`${(performance.now() / 1000).toFixed(1)} ${t}`);
  if (netLog.length > 60) netLog.shift();
}
if (typeof window !== 'undefined') (window as unknown as { __anettNetLog: string[] }).__anettNetLog = netLog;

export function makeTransport(): Transport {
  // ?mp=local (same-browser tabs), ?mp=p2p (direct only), ?mp=relay (relay only): for tests
  const mode = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('mp') : null;
  if (mode === 'local') return localTransport();
  if (mode === 'p2p') return peerTransport();
  if (mode === 'relay') return relayTransport();
  return bothTransport();
}

// ------------------------------------------------------------------ direct first, relay as backup
/** a friend waits this long for the direct route before also trying the relay */
const RELAY_AFTER_MS = 5000;

function bothTransport(): Transport {
  const p2p = peerTransport();
  const relay = relayTransport();
  return {
    host(code, onLink) {
      // open the room on both routes; the direct one decides whether the code is free
      const r = relay.host(code, onLink).then(
        () => true,
        () => false,
      );
      return p2p.host(code, onLink).then(
        () => {},
        async (e) => {
          if (e === 'taken') {
            relay.destroy();
            throw e;
          }
          // the PeerJS broker is out of reach: the room still works through the relay
          if (await r) {
            note('host: relay only');
            return;
          }
          throw e;
        },
      );
    },
    join(code) {
      return new Promise<Link>((resolve, reject) => {
        let won = false;
        const fails: NetError[] = [];
        const lose = (why: NetError) => {
          fails.push(why);
          if (fails.length < 2 || won) return;
          won = true;
          reject(fails.includes('notfound') ? 'notfound' : fails.includes('network') ? 'network' : fails[0]);
        };
        const win = (l: Link, other: Transport, via: string) => {
          if (won) return l.close();
          won = true;
          note('join: connected via ' + via);
          other.destroy();
          resolve(l);
        };
        let relayStarted = false;
        const startRelay = () => {
          if (relayStarted || won) return;
          relayStarted = true;
          relay.join(code).then((l) => win(l, p2p, 'relay'), (e) => lose(e as NetError));
        };
        p2p.join(code).then(
          (l) => win(l, relay, 'direct'),
          (e) => {
            startRelay();
            lose(e as NetError);
          },
        );
        window.setTimeout(startRelay, RELAY_AFTER_MS);
      });
    },
    destroy() {
      p2p.destroy();
      relay.destroy();
    },
  };
}

// ------------------------------------------------------------------ public MQTT relay
const TOPIC = 'anet-magical-adventure/v1/';
/** how long a friend keeps knocking on the relay before giving up */
const RELAY_JOIN_MS = 30000;

interface RelayMsg {
  /** guest id (guest -> host) */
  f?: string;
  /** control: open / ack / close */
  x?: 'open' | 'ack' | 'close';
  /** game message */
  m?: unknown;
}

function relayTransport(): Transport {
  const clients: Mqtt[] = [];
  let stopped = false;
  return {
    async host(code, onLink) {
      const room = TOPIC + code + '/h';
      const links = new Map<string, Link>();
      const results = await Promise.all(
        brokers().map(async (u) => {
          const m = new Mqtt(u);
          try {
            await m.connect();
          } catch {
            return false;
          }
          if (stopped) {
            m.close();
            return false;
          }
          clients.push(m);
          m.onLost = () => {
            note('host: relay lost ' + u);
            for (const [gid, l] of links) if (gid.startsWith(u + '|')) l.onClose();
          };
          m.subscribe(room, (text) => {
            let r: RelayMsg;
            try {
              r = JSON.parse(text);
            } catch {
              return;
            }
            if (!r.f || typeof r.f !== 'string') return;
            const key = u + '|' + r.f;
            const out = TOPIC + code + '/g/' + r.f;
            let l = links.get(key);
            if (r.x === 'open') {
              m.publish(out, JSON.stringify({ x: 'ack' }));
              if (l) return;
              note('host: friend via relay');
              let closed = false;
              l = {
                send: (msg) => !closed && m.publish(out, JSON.stringify({ m: msg })),
                close: () => {
                  if (closed) return;
                  closed = true;
                  m.publish(out, JSON.stringify({ x: 'close' }));
                  links.delete(key);
                },
                onData: () => {},
                onClose: () => {},
              };
              links.set(key, l);
              onLink(l);
            } else if (r.x === 'close') {
              if (l) {
                links.delete(key);
                l.onClose();
              }
            } else if (l && 'm' in r) l.onData(r.m);
          });
          note('host: relay ready ' + u.split('/')[2]);
          return true;
        }),
      );
      if (!results.some(Boolean)) {
        note('host: relay unreachable');
        throw 'server';
      }
    },
    async join(code) {
      const me = Math.random().toString(36).slice(2, 12);
      const inbox = TOPIC + code + '/g/' + me;
      const room = TOPIC + code + '/h';
      let m: Mqtt;
      try {
        m = await firstBroker();
      } catch {
        note('join: relay unreachable');
        throw 'server';
      }
      if (stopped) {
        m.close();
        throw 'network';
      }
      clients.push(m);
      note('join: relay broker ' + m.url.split('/')[2]);
      return new Promise<Link>((resolve, reject) => {
        let linked = false;
        let closed = false;
        const link: Link = {
          send: (msg) => !closed && m.publish(room, JSON.stringify({ f: me, m: msg })),
          close: () => {
            if (closed) return;
            closed = true;
            m.publish(room, JSON.stringify({ f: me, x: 'close' }));
            window.setTimeout(() => m.close(), 300);
          },
          onData: () => {},
          onClose: () => {},
        };
        const end = () => {
          if (closed) return;
          closed = true;
          link.onClose();
        };
        m.onLost = () => {
          if (linked) end();
        };
        m.subscribe(inbox, (text) => {
          let r: RelayMsg;
          try {
            r = JSON.parse(text);
          } catch {
            return;
          }
          if (r.x === 'ack' && !linked) {
            linked = true;
            window.clearInterval(knock);
            window.clearTimeout(give);
            note('join: relay open');
            resolve(link);
          } else if (r.x === 'close') end();
          else if (linked && 'm' in r) link.onData(r.m);
        });
        const hello = () => {
          if (stopped) {
            window.clearInterval(knock);
            window.clearTimeout(give);
            return;
          }
          m.publish(room, JSON.stringify({ f: me, x: 'open' }));
        };
        const knock = window.setInterval(hello, 1000);
        window.setTimeout(hello, 150);
        const give = window.setTimeout(() => {
          window.clearInterval(knock);
          if (linked) return;
          note('join: relay no answer');
          m.close();
          reject('notfound');
        }, RELAY_JOIN_MS);
      });
    },
    destroy() {
      stopped = true;
      for (const c of clients.splice(0)) c.close();
    },
  };
}

// ------------------------------------------------------------------ PeerJS (WebRTC)
interface PjsConn {
  open: boolean;
  peerConnection?: RTCPeerConnection | null;
  send(d: unknown): void;
  close(): void;
  on(ev: string, fn: (...a: unknown[]) => void): void;
}
interface PjsPeer {
  on(ev: string, fn: (...a: never[]) => void): void;
  connect(id: string, opts?: object): PjsConn;
  destroy(): void;
  reconnect(): void;
  destroyed: boolean;
  disconnected: boolean;
  open?: boolean;
}

/**
 * Where the browsers meet, and how they reach each other. Several STUN servers find each player's
 * public address; the TURN relays (also over TCP, which gets through stricter networks such as
 * mobile data or school wifi) carry the game when the two cannot connect directly.
 * `?mpserver=host:port` points at a private PeerJS broker (used by the tests).
 */
function peerOptions(): Record<string, unknown> {
  const o: Record<string, unknown> = {
    debug: 0,
    config: {
      iceServers: [
        { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
        {
          urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478', 'turn:eu-0.turn.peerjs.com:3478?transport=tcp', 'turn:us-0.turn.peerjs.com:3478?transport=tcp'],
          username: 'peerjs',
          credential: 'peerjsp',
        },
        // a second free relay on the web ports (80/443) that almost every network lets through
        {
          urls: ['turn:openrelay.metered.ca:80', 'turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'],
          username: 'openrelayproject',
          credential: 'openrelayproject',
        },
      ],
      sdpSemantics: 'unified-plan',
    },
  };
  const srv = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('mpserver') : null;
  if (srv) {
    const [host, port] = srv.split(':');
    Object.assign(o, { host, port: Number(port) || 9000, path: '/', secure: false, config: { iceServers: [] } });
  }
  return o;
}

function wrapConn(c: PjsConn): Link {
  let closed = false;
  const l: Link = {
    send: (m) => {
      if (c.open) c.send(m);
    },
    close: () => c.close(),
    onData: () => {},
    onClose: () => {},
  };
  const end = () => {
    if (closed) return;
    closed = true;
    l.onClose();
  };
  c.on('data', (d) => l.onData(d));
  c.on('close', end);
  c.on('error', end);
  return l;
}

/** how long a friend keeps looking for a room before giving up (the host may be in another app, sharing the code) */
const JOIN_TOTAL_MS = 35000;
/** one try at opening the connection to the host */
const ATTEMPT_MS = 12000;

function peerTransport(): Transport {
  let peer: PjsPeer | null = null;
  let onVisible: (() => void) | null = null;
  const load = async () => (await import('peerjs')).Peer as unknown as new (...a: unknown[]) => PjsPeer;
  return {
    async host(code, onLink) {
      const Peer = await load();
      return new Promise<void>((resolve, reject) => {
        const p = new Peer(PREFIX + code, peerOptions());
        peer = p;
        let opened = false;
        // the meeting server never answered (blocked network, or the game runs inside a page
        // that may not talk to other sites)
        const slow = window.setTimeout(() => {
          if (opened) return;
          note('host: broker timeout');
          opened = true;
          p.destroy();
          reject('server');
        }, 15000);
        p.on('open', () => {
          note('host: broker open');
          window.clearTimeout(slow);
          opened = true;
          resolve();
        });
        p.on('error', (e: { type?: string }) => {
          note('host: peer error ' + e?.type);
          if (opened) return;
          opened = true;
          window.clearTimeout(slow);
          p.destroy();
          reject(e?.type === 'unavailable-id' ? 'taken' : 'server');
        });
        p.on('connection', (c: PjsConn) => {
          note('host: friend knocking');
          let linked = false;
          const go = () => {
            if (linked) return;
            linked = true;
            onLink(wrapConn(c));
          };
          c.on('open', go);
          if (c.open) go();
        });
        // losing the broker (the phone locked, the tab in the background while the code is shared)
        // only stops new friends from joining: keep reconnecting until it is back
        const retry = () => {
          if (p.destroyed || !p.disconnected) return;
          try {
            p.reconnect();
          } catch {
            /* not ready to reconnect yet */
          }
        };
        p.on('disconnected', () => {
          const tick = () => {
            if (p.destroyed || !p.disconnected) return;
            retry();
            window.setTimeout(tick, 3000);
          };
          window.setTimeout(tick, 800);
        });
        onVisible = () => document.visibilityState === 'visible' && retry();
        document.addEventListener('visibilitychange', onVisible);
      });
    },
    async join(code) {
      const Peer = await load();
      return new Promise<Link>((resolve, reject) => {
        const p = new Peer(peerOptions());
        peer = p;
        let done = false;
        let missing = false;
        let brokerSeen = false;
        let attempt: { c: PjsConn; timer: number } | null = null;
        const t0 = performance.now();
        const fail = (why: NetError) => {
          if (done) return;
          done = true;
          window.clearTimeout(overall);
          if (attempt) window.clearTimeout(attempt.timer);
          p.destroy();
          reject(why);
        };
        // keep trying until time runs out: a room that is "not found" may just have its host
        // away for a moment, and a connection that stalls often works on the next try
        const overall = window.setTimeout(() => fail(missing ? 'notfound' : brokerSeen ? 'network' : 'server'), JOIN_TOTAL_MS);
        const again = (wait: number) => {
          if (done) return;
          if (attempt) {
            window.clearTimeout(attempt.timer);
            try {
              attempt.c.close();
            } catch {
              /* already closed */
            }
            attempt = null;
          }
          if (performance.now() - t0 + wait > JOIN_TOTAL_MS) return fail(missing ? 'notfound' : brokerSeen ? 'network' : 'server');
          window.setTimeout(tryOnce, wait);
        };
        const tryOnce = () => {
          if (done || p.destroyed) return;
          if (p.disconnected) {
            try {
              p.reconnect();
            } catch {
              /* try again below */
            }
            return again(1500);
          }
          note('join: connect');
          const c = p.connect(PREFIX + code, { serialization: 'json', reliable: true });
          const me = {
            c,
            timer: window.setTimeout(() => {
              note('join: attempt timed out');
              again(0);
            }, ATTEMPT_MS),
          };
          attempt = me;
          c.on('open', () => {
            if (done || attempt !== me) return;
            note('join: open');
            done = true;
            window.clearTimeout(overall);
            window.clearTimeout(me.timer);
            resolve(wrapConn(c));
          });
          c.on('error', (e) => {
            note('join: conn error ' + String((e as { type?: string })?.type ?? e));
            if (attempt === me) again(1000);
          });
          // the browsers could not find a way to each other: try again (perhaps through a relay)
          window.setTimeout(() => {
            const pc = c.peerConnection;
            if (!pc) return;
            pc.addEventListener('iceconnectionstatechange', () => {
              note('join: ice ' + pc.iceConnectionState);
              if (attempt === me && pc.iceConnectionState === 'failed') again(500);
            });
          }, 0);
        };
        p.on('open', () => {
          note('join: broker open');
          brokerSeen = true;
          tryOnce();
        });
        p.on('error', (e: { type?: string }) => {
          note('join: peer error ' + e?.type);
          if (done) return;
          if (e?.type === 'peer-unavailable') {
            // no room with that code (yet): look again in a moment
            missing = true;
            again(2500);
          } else if (e?.type === 'network' || e?.type === 'server-error' || e?.type === 'socket-error' || e?.type === 'socket-closed') {
            again(2000);
          } else fail(brokerSeen ? 'network' : 'server');
        });
      });
    },
    destroy() {
      if (onVisible) document.removeEventListener('visibilitychange', onVisible);
      onVisible = null;
      peer?.destroy();
      peer = null;
    },
  };
}

// ------------------------------------------------------------------ same-browser tabs (tests)
interface LocalMsg {
  k: 'probe' | 'probe-ack' | 'connect' | 'accept' | 'msg' | 'close';
  from?: string;
  to?: string;
  m?: unknown;
}

function localTransport(): Transport {
  let ch: BroadcastChannel | null = null;
  const me = 'p' + Math.random().toString(36).slice(2, 9);
  const link = (send: (k: LocalMsg['k'], m?: unknown) => void): Link => ({
    send: (m) => send('msg', m),
    close: () => send('close'),
    onData: () => {},
    onClose: () => {},
  });
  return {
    host(code, onLink) {
      return new Promise<void>((resolve, reject) => {
        const c = new BroadcastChannel('anet-mp-' + code);
        ch = c;
        let hosting = false;
        let taken = false;
        const links = new Map<string, Link>();
        c.onmessage = (ev: MessageEvent<LocalMsg>) => {
          const d = ev.data;
          if (d.k === 'probe-ack') taken = true;
          if (!hosting) return;
          if (d.k === 'probe') return c.postMessage({ k: 'probe-ack' });
          if (d.k === 'connect' && d.from) {
            const id = d.from;
            const l = link((k, m) => c.postMessage({ k, from: 'host', to: id, m }));
            links.set(id, l);
            c.postMessage({ k: 'accept', from: 'host', to: id });
            onLink(l);
            return;
          }
          if (d.to !== 'host' || !d.from) return;
          const l = links.get(d.from);
          if (!l) return;
          if (d.k === 'msg') l.onData(d.m);
          else if (d.k === 'close') {
            links.delete(d.from);
            l.onClose();
          }
        };
        c.postMessage({ k: 'probe' });
        window.setTimeout(() => {
          if (taken) {
            c.close();
            ch = null;
            reject('taken');
          } else {
            hosting = true;
            resolve();
          }
        }, 300);
      });
    },
    join(code) {
      return new Promise<Link>((resolve, reject) => {
        const c = new BroadcastChannel('anet-mp-' + code);
        ch = c;
        let l: Link | null = null;
        const timer = window.setTimeout(() => {
          if (l) return;
          c.close();
          ch = null;
          reject('notfound');
        }, 2000);
        c.onmessage = (ev: MessageEvent<LocalMsg>) => {
          const d = ev.data;
          if (d.to !== me) return;
          if (d.k === 'accept' && !l) {
            window.clearTimeout(timer);
            l = link((k, m) => c.postMessage({ k, from: me, to: 'host', m }));
            resolve(l);
          } else if (d.k === 'msg') l?.onData(d.m);
          else if (d.k === 'close') l?.onClose();
        };
        c.postMessage({ k: 'connect', from: me });
      });
    },
    destroy() {
      ch?.close();
      ch = null;
    },
  };
}
