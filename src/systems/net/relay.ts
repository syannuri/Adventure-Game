/**
 * Backup route for Play Together: when the two browsers cannot reach each other directly (a router
 * that keeps devices on the same Wi-Fi apart, or a network that blocks the PeerJS broker), game
 * messages travel through a free public MQTT relay over a secure WebSocket instead.
 *
 * Only a tiny part of MQTT 3.1.1 is needed (connect, subscribe, publish at QoS 0, ping), so it is
 * written here rather than pulling in a full client library.
 */

/** public brokers that accept anonymous browser clients; the host listens on all of them */
const PUBLIC = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
/** `?mqtt=ws://host:port` points at a private broker instead (used by the tests) */
export function brokers(): string[] {
  const own = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('mqtt') : null;
  return own ? [own] : PUBLIC;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

function str(s: string): number[] {
  const b = enc.encode(s);
  return [b.length >> 8, b.length & 255, ...b];
}

function packet(type: number, body: number[]): Uint8Array {
  const len: number[] = [];
  let n = body.length;
  do {
    let d = n % 128;
    n = Math.floor(n / 128);
    if (n > 0) d |= 128;
    len.push(d);
  } while (n > 0);
  return new Uint8Array([type, ...len, ...body]);
}

export class Mqtt {
  private ws: WebSocket | null = null;
  private buf = new Uint8Array(0);
  private subs = new Map<string, (text: string) => void>();
  private ping = 0;
  private nextId = 1;
  closed = false;
  onLost: () => void = () => {};

  constructor(readonly url: string) {}

  /** resolves once the broker accepted us (rejects after `ms`) */
  connect(ms = 8000): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (ok) resolve();
        else {
          this.close();
          reject(new Error('mqtt connect failed'));
        }
      };
      const timer = window.setTimeout(() => done(false), ms);
      let ws: WebSocket;
      try {
        ws = new WebSocket(this.url, 'mqtt');
      } catch {
        return done(false);
      }
      this.ws = ws;
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => {
        const id = 'anet' + Math.random().toString(36).slice(2, 14);
        // protocol "MQTT" level 4, clean session, keep-alive 60 s
        ws.send(packet(0x10, [...str('MQTT'), 4, 0x02, 0, 60, ...str(id)]));
      };
      ws.onmessage = (e) => {
        const chunk = new Uint8Array(e.data as ArrayBuffer);
        const all = new Uint8Array(this.buf.length + chunk.length);
        all.set(this.buf);
        all.set(chunk, this.buf.length);
        this.buf = all;
        this.drain((type, body, flags) => {
          if (type === 0x20) {
            if (body[1] === 0) {
              this.ping = window.setInterval(() => this.raw(new Uint8Array([0xc0, 0])), 25000);
              done(true);
            } else done(false);
          } else if (type === 0x30) {
            const tl = (body[0] << 8) | body[1];
            const topic = dec.decode(body.subarray(2, 2 + tl));
            const qos = (flags >> 1) & 3;
            const text = dec.decode(body.subarray(2 + tl + (qos ? 2 : 0)));
            this.subs.get(topic)?.(text);
          }
        });
      };
      ws.onerror = () => done(false);
      ws.onclose = () => {
        done(false);
        if (!this.closed) {
          this.closed = true;
          window.clearInterval(this.ping);
          this.onLost();
        }
      };
    });
  }

  /** split the received bytes into whole MQTT packets */
  private drain(fn: (type: number, body: Uint8Array, flags: number) => void) {
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      let len = 0;
      let mul = 1;
      let i = 1;
      for (; ; i++) {
        if (i >= b.length) return;
        len += (b[i] & 127) * mul;
        mul *= 128;
        if (!(b[i] & 128)) break;
        if (i > 4) return this.close();
      }
      const start = i + 1;
      if (b.length < start + len) return;
      const type = b[0] & 0xf0;
      fn(type, b.subarray(start, start + len), b[0] & 15);
      this.buf = b.slice(start + len);
    }
  }

  private raw(p: Uint8Array) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(p);
  }

  subscribe(topic: string, cb: (text: string) => void) {
    this.subs.set(topic, cb);
    const id = this.nextId++ & 0xffff || 1;
    this.raw(packet(0x82, [id >> 8, id & 255, ...str(topic), 0]));
  }

  publish(topic: string, text: string) {
    this.raw(packet(0x30, [...str(topic), ...enc.encode(text)]));
  }

  get open() {
    return !this.closed && !!this.ws && this.ws.readyState === WebSocket.OPEN;
  }

  close() {
    if (this.closed && !this.ws) return;
    this.closed = true;
    window.clearInterval(this.ping);
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      try {
        if (ws.readyState === WebSocket.OPEN) ws.send(new Uint8Array([0xe0, 0]));
        ws.close();
      } catch {
        /* already gone */
      }
    }
  }
}

/** connect to the first broker that answers (all are tried at once) */
export function firstBroker(urls = brokers()): Promise<Mqtt> {
  return new Promise((resolve, reject) => {
    let left = urls.length;
    let won = false;
    for (const u of urls) {
      const m = new Mqtt(u);
      m.connect().then(
        () => {
          if (won) return m.close();
          won = true;
          resolve(m);
        },
        () => {
          if (--left === 0 && !won) reject(new Error('no broker'));
        },
      );
    }
  });
}
