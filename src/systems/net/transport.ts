/**
 * How two games find each other for online play.
 *
 * The game is a static site (no server of its own), so players connect directly, browser to
 * browser, over WebRTC (PeerJS). The free PeerJS broker is only used to introduce the two
 * browsers; game data then flows between them directly.
 *
 * `?mp=local` swaps in a BroadcastChannel transport: two tabs of the same browser can play
 * together without any network (used by the automated tests).
 */

/** One open connection to another player. */
export interface Link {
  send(m: unknown): void;
  close(): void;
  onData: (m: unknown) => void;
  onClose: () => void;
}

export type NetError = 'notfound' | 'taken' | 'network' | 'full' | 'lost';

export interface Transport {
  /** claim a room code and accept friends (rejects with 'taken' or 'network') */
  host(code: string, onLink: (l: Link) => void): Promise<void>;
  /** connect to the friend hosting this room code (rejects with 'notfound' or 'network') */
  join(code: string): Promise<Link>;
  destroy(): void;
}

const PREFIX = 'anet-magical-adventure-room-';

export function makeTransport(): Transport {
  const local = typeof location !== 'undefined' && new URLSearchParams(location.search).get('mp') === 'local';
  return local ? localTransport() : peerTransport();
}

// ------------------------------------------------------------------ PeerJS (WebRTC)
interface PjsConn {
  open: boolean;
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

function peerTransport(): Transport {
  let peer: PjsPeer | null = null;
  const load = async () => (await import('peerjs')).Peer as unknown as new (...a: unknown[]) => PjsPeer;
  return {
    async host(code, onLink) {
      const Peer = await load();
      return new Promise<void>((resolve, reject) => {
        const p = new Peer(PREFIX + code, { debug: 0 });
        peer = p;
        let opened = false;
        p.on('open', () => {
          opened = true;
          resolve();
        });
        p.on('error', (e: { type?: string }) => {
          if (opened) return;
          p.destroy();
          reject(e?.type === 'unavailable-id' ? 'taken' : 'network');
        });
        p.on('connection', (c: PjsConn) => c.on('open', () => onLink(wrapConn(c))));
        // losing the broker only stops new friends from joining; reconnect quietly
        p.on('disconnected', () => {
          if (!p.destroyed) window.setTimeout(() => !p.destroyed && p.reconnect(), 1500);
        });
      });
    },
    async join(code) {
      const Peer = await load();
      return new Promise<Link>((resolve, reject) => {
        const p = new Peer({ debug: 0 });
        peer = p;
        let done = false;
        const fail = (why: NetError) => {
          if (done) return;
          done = true;
          window.clearTimeout(timer);
          p.destroy();
          reject(why);
        };
        const timer = window.setTimeout(() => fail('notfound'), 15000);
        p.on('open', () => {
          const c = p.connect(PREFIX + code, { serialization: 'json', reliable: true });
          c.on('open', () => {
            if (done) return;
            done = true;
            window.clearTimeout(timer);
            resolve(wrapConn(c));
          });
        });
        p.on('error', (e: { type?: string }) => fail(e?.type === 'peer-unavailable' ? 'notfound' : 'network'));
      });
    },
    destroy() {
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
