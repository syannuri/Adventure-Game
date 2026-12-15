/**
 * Online play with friends ("Main Bersama").
 *
 * One player makes a room and gets a 4-digit code; up to three friends type the code to join.
 * The room maker (host) relays everything, so each game only keeps one connection open per friend.
 *
 * What is shared: where each Anet is and what she is doing (walking, jumping, riding, driving the
 * jeep), which world she is in, her outfit and the emotes. Quests, collectibles and acorns stay
 * each player's own; friends simply play in the same world side by side.
 *
 * There is no text chat on purpose (young players): only friendly emotes.
 */
import { champion } from '../raceHud';
import { create } from 'zustand';
import { makeTransport, type Link, type NetError, type Transport } from './transport';
import { useGame, type AnettEmote } from '../store';
import { player } from '../playerState';
import { patchSave } from '../festivalStamps';
import { jeepStyleOf } from '../jeepStyle';
import { partById } from '../../data/jeepParts';
import { tr } from '../../i18n';

const PROTOCOL = 1;
export const MAX_FRIENDS = 3;
const SEND_MS = 100;
/** a friend who has been silent this long is gone (tabs in the background send slowly) */
const SILENT_MS = 30000;

export type Animal = 'kelinci' | 'rubah' | 'beruang' | 'kucing' | 'panda' | 'katak';
export const ANIMALS: { id: Animal; emoji: string; color: string }[] = [
  { id: 'kelinci', emoji: '🐰', color: '#ff8fc8' },
  { id: 'rubah', emoji: '🦊', color: '#ff9f43' },
  { id: 'beruang', emoji: '🐻', color: '#b07a4f' },
  { id: 'kucing', emoji: '🐱', color: '#ffc23d' },
  { id: 'panda', emoji: '🐼', color: '#7d8bb0' },
  { id: 'katak', emoji: '🐸', color: '#5cc96b' },
];
export const animalInfo = (a: Animal | undefined) => ANIMALS.find((x) => x.id === a) ?? ANIMALS[0];

export type EmoteKey = 'wave' | 'heart' | 'dance' | 'party';
export const EMOTES: { id: EmoteKey; icon: string; anim: AnettEmote | null }[] = [
  { id: 'wave', icon: '👋', anim: 'wave' },
  { id: 'heart', icon: '❤️', anim: null },
  { id: 'dance', icon: '💃', anim: 'dance' },
  { id: 'party', icon: '🎉', anim: 'celebrate' },
];
export const emoteInfo = (e: string) => EMOTES.find((x) => x.id === e) ?? EMOTES[0];

/** how a player shows up: as Anet or Greg (internally 'kusut'); an old saved 'monster' falls back to the default */
export type Look = 'anet' | 'kusut';
export const LOOKS: Look[] = ['anet', 'kusut'];

export interface Friend {
  id: string;
  animal: Animal;
  char?: Look;
  eq: Record<string, string>;
  paint: string;
  /** the jeep's bonnet decoration and antenna flag (Kiki's garage) */
  jd?: { deco: string; flag: string };
  /** world key ("enchanted-forest", "enchanted-forest:night", ...) or null in the menus */
  world: string | null;
}

/** one movement sample from a friend */
export interface Sample {
  t: number;
  w: string | null;
  x: number;
  y: number;
  z: number;
  f: number;
  sp: number;
  air: boolean;
  vy: number;
  pose: string | null;
  ph: number;
  jeep: [number, number, number, number] | null;
  /** in a friends' jeep race: [race id, progress 0..1, finish time in s or -1] */
  rc?: [string, number, number] | null;
  /** wears the champion's crown */
  cr?: boolean;
}

/** the player's own friends' race status (written by the jeep race, sent with every update) */
export const netRace = { id: null as string | null, p: 0, ft: -1 };

/** an invitation to race that arrived from a friend */
export interface RaceInvite {
  from: string;
  rid: string;
  world: string;
  /** performance.now() when the race starts */
  startAt: number;
}
/** set by the jeep race: joins a friend's race */
export const netHooks = { joinRace: null as null | ((inv: RaceInvite) => void) };

/** live movement of each friend (not React state: it changes many times a second) */
export const remotes = new Map<string, { samples: Sample[]; lastAt: number; emote: { e: EmoteKey; at: number } | null }>();
/** the bubble over the player's own Anet after she sends an emote */
export const localEmote = { e: null as EmoteKey | null, at: 0 };

type Status = 'idle' | 'connecting' | 'online' | 'error';

interface NetState {
  status: Status;
  error: NetError | null;
  role: 'host' | 'guest' | null;
  code: string | null;
  myId: string | null;
  friends: Record<string, Friend>;
  invite: RaceInvite | null;
}

export const useNet = create<NetState>(() => ({ status: 'idle', error: null, role: null, code: null, myId: null, friends: {}, invite: null }));

// ------------------------------------------------------------------ messages
type Msg =
  | { k: 'hi'; v: number; animal: Animal; char: Look; eq: Record<string, string>; paint: string; jd?: { deco: string; flag: string } }
  | { k: 'welcome'; id: string; friends: Friend[] }
  | { k: 'full' }
  | { k: 'old' }
  | { k: 'roster'; friends: Friend[] }
  | { k: 'prof'; id: string; animal: Animal; char: Look; eq: Record<string, string>; paint: string; jd?: { deco: string; flag: string } }
  | ({ k: 'st'; id: string } & Omit<Sample, 't'>)
  | { k: 'emo'; id: string; e: EmoteKey }
  | { k: 'game'; id: string; d: GameMsg }
  | { k: 'bye'; id?: string };

type GameMsg = { t: 'race-invite'; rid: string; startIn: number; world: string };

let transport: Transport | null = null;
/** host: one link per friend id. guest: the link to the host under 'h' */
const links = new Map<string, Link>();
let sendTimer = 0;
let watchTimer = 0;
let unsubProfile: (() => void) | null = null;
let nextGuest = 1;

export function myAnimal(): Animal {
  return (useGame.getState().save.mpAnimal as Animal) ?? 'kelinci';
}
export function setMyAnimal(a: Animal) {
  patchSave({ mpAnimal: a });
  broadcastProfile();
}
/** who the player is: the choice from the menu, or (never chosen) Anet alone and Greg in a room */
export function playerLook(saved: string | undefined, online: boolean): Look {
  return LOOKS.includes(saved as Look) ? (saved as Look) : online ? 'kusut' : 'anet';
}
export function myLook(): Look {
  return playerLook(useGame.getState().save.mpChar, true);
}
export function setMyLook(c: Look) {
  patchSave({ mpChar: c });
  broadcastProfile();
}

function profile() {
  const save = useGame.getState().save;
  return {
    animal: myAnimal(),
    char: myLook(),
    eq: { ...save.equipped },
    paint: partById(jeepStyleOf(save).paint)?.color ?? '#ffc23d',
    jd: { deco: jeepStyleOf(save).deco, flag: jeepStyleOf(save).flag },
  };
}

export function worldKey(): string | null {
  const g = useGame.getState();
  if (g.screen !== 'playing' && g.screen !== 'complete') return null;
  if (!g.worldId) return null;
  return g.worldId + (g.night ? ':night' : g.kusut ? ':kusut' : '');
}

function setFriend(id: string, patch: Partial<Friend>) {
  const cur = useNet.getState().friends;
  const base: Friend = cur[id] ?? { id, animal: 'kelinci', eq: {}, paint: '#ffc23d', world: null };
  useNet.setState({ friends: { ...cur, [id]: { ...base, ...patch, id } } });
}
function removeFriend(id: string) {
  const cur = { ...useNet.getState().friends };
  delete cur[id];
  remotes.delete(id);
  useNet.setState({ friends: cur });
}

/** host: everyone in the room, including the host itself */
function roster(): Friend[] {
  const me: Friend = { id: 'h', ...profile(), world: worldKey() };
  return [me, ...Object.values(useNet.getState().friends)];
}

function broadcast(m: Msg, except?: string) {
  for (const [id, l] of links) if (id !== except) l.send(m);
}

// ------------------------------------------------------------------ incoming
function onSample(m: Extract<Msg, { k: 'st' }>) {
  const { id } = m;
  if (id === useNet.getState().myId) return;
  let r = remotes.get(id);
  if (!r) {
    r = { samples: [], lastAt: 0, emote: null };
    remotes.set(id, r);
  }
  const now = performance.now();
  r.lastAt = now;
  r.samples.push({ t: now, w: m.w, x: m.x, y: m.y, z: m.z, f: m.f, sp: m.sp, air: m.air, vy: m.vy, pose: m.pose, ph: m.ph, jeep: m.jeep, rc: m.rc ?? null, cr: !!m.cr });
  if (r.samples.length > 30) r.samples.splice(0, r.samples.length - 30);
  const f = useNet.getState().friends[id];
  if (f && f.world !== m.w) setFriend(id, { world: m.w });
}

function onEmote(id: string, e: EmoteKey) {
  if (id === useNet.getState().myId) return;
  let r = remotes.get(id);
  if (!r) {
    r = { samples: [], lastAt: performance.now(), emote: null };
    remotes.set(id, r);
  }
  r.emote = { e, at: performance.now() };
}

function onGame(id: string, d: GameMsg) {
  if (id === useNet.getState().myId || !d) return;
  if (d.t === 'race-invite') useNet.setState({ invite: { from: id, rid: d.rid, world: d.world, startAt: performance.now() + d.startIn } });
}

function hostOnLink(l: Link) {
  let id: string | null = null;
  /** the friend's look, to welcome it back after it went quiet for a while */
  let prof: Omit<Friend, 'id' | 'world'> | null = null;
  l.onData = (raw) => {
    const m = raw as Msg;
    if (!m || typeof m !== 'object') return;
    // a friend that was let go after going quiet (loading a world, phone locked) but is still
    // connected comes back in as soon as it speaks again
    if (id && !links.has(id) && prof && m.k !== 'bye' && links.size < MAX_FRIENDS) {
      links.set(id, l);
      setFriend(id, { ...prof, world: null });
      remotes.set(id, { samples: [], lastAt: performance.now(), emote: null });
      broadcast({ k: 'roster', friends: roster() });
    }
    if (m.k === 'hi') {
      // the friend asks again (its first hello may have been lost): just welcome it again
      if (id) {
        l.send({ k: 'welcome', id, friends: roster() } satisfies Msg);
        return;
      }
      if (m.v !== PROTOCOL) {
        l.send({ k: 'old' } satisfies Msg);
        return;
      }
      if (links.size >= MAX_FRIENDS) {
        l.send({ k: 'full' } satisfies Msg);
        window.setTimeout(() => l.close(), 500);
        return;
      }
      id = 'g' + nextGuest++;
      links.set(id, l);
      prof = { animal: m.animal, char: m.char, eq: m.eq, paint: m.paint, jd: m.jd };
      setFriend(id, { ...prof, world: null });
      remotes.set(id, { samples: [], lastAt: performance.now(), emote: null });
      l.send({ k: 'welcome', id, friends: roster() } satisfies Msg);
      broadcast({ k: 'roster', friends: roster() }, id);
      return;
    }
    if (!id) return;
    if (m.k === 'st' && m.id === id) {
      onSample(m);
      broadcast(m, id);
    } else if (m.k === 'emo' && m.id === id) {
      onEmote(id, m.e);
      broadcast(m, id);
    } else if (m.k === 'game' && m.id === id) {
      onGame(id, m.d);
      broadcast(m, id);
    } else if (m.k === 'prof' && m.id === id) {
      prof = { animal: m.animal, char: m.char, eq: m.eq, paint: m.paint, jd: m.jd };
      setFriend(id, prof);
      broadcast({ k: 'roster', friends: roster() });
    } else if (m.k === 'bye') l.onClose();
  };
  l.onClose = () => {
    if (!id || !links.has(id)) return;
    links.delete(id);
    removeFriend(id);
    broadcast({ k: 'roster', friends: roster() });
  };
}

function guestOnData(raw: unknown) {
  const m = raw as Msg;
  if (!m || typeof m !== 'object') return;
  const me = useNet.getState().myId;
  if (m.k === 'welcome' || m.k === 'roster') {
    const list = m.friends.filter((f) => f.id !== (m.k === 'welcome' ? m.id : me));
    const friends: Record<string, Friend> = {};
    for (const f of list) {
      friends[f.id] = { ...f, world: useNet.getState().friends[f.id]?.world ?? f.world };
      if (!remotes.has(f.id)) remotes.set(f.id, { samples: [], lastAt: performance.now(), emote: null });
    }
    for (const id of remotes.keys()) if (!friends[id]) remotes.delete(id);
    if (m.k === 'welcome') {
      useNet.setState({ myId: m.id, status: 'online', error: null, friends });
    } else useNet.setState({ friends });
  } else if (m.k === 'full' || m.k === 'old') {
    fail(m.k === 'full' ? 'full' : 'network');
  } else if (m.k === 'st') onSample(m);
  else if (m.k === 'emo') onEmote(m.id, m.e);
  else if (m.k === 'game') onGame(m.id, m.d);
  else if (m.k === 'bye') fail('lost');
}

// ------------------------------------------------------------------ outgoing
function sendState() {
  const id = useNet.getState().myId;
  if (!id || links.size === 0) return;
  const p = player.position;
  const v = player.vehicle;
  const driving = !!v && !!player.ride && useGame.getState().level.jeep.driving;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const m: Msg = {
    k: 'st',
    id,
    w: worldKey(),
    x: r2(p.x),
    y: r2(p.y),
    z: r2(p.z),
    f: r2(player.facing),
    sp: r2(player.speed),
    air: !player.grounded,
    vy: r2(player.velocity.y),
    pose: player.ride?.pose ?? (player.ride ? 'sit' : null),
    ph: r2(player.ride?.phase ?? 0),
    jeep: driving && v ? [r2(v.x), r2(v.y), r2(v.z), r2(v.heading)] : null,
    rc: netRace.id ? [netRace.id, Math.round(netRace.p * 1000) / 1000, r2(netRace.ft)] : null,
    cr: champion.crown || undefined,
  };
  broadcast(m);
}

function broadcastProfile() {
  const { status, role, myId } = useNet.getState();
  if (status !== 'online' || !myId) return;
  if (role === 'host') broadcast({ k: 'roster', friends: roster() });
  else broadcast({ k: 'prof', id: myId, ...profile() });
}

/** wave, heart, dance or party: Anet does it, a bubble pops over her head, friends see both */
export function sendEmote(e: EmoteKey) {
  const info = emoteInfo(e);
  const g = useGame.getState();
  if (info.anim && !player.ride && !g.dialogue) g.playEmote(info.anim, e === 'dance' ? 2.4 : 1.6);
  localEmote.e = e;
  localEmote.at = performance.now();
  const id = useNet.getState().myId;
  if (id) broadcast({ k: 'emo', id, e });
}

/** invite everyone in the room to a jeep race starting in `startIn` ms */
export function sendRaceInvite(rid: string, startIn: number) {
  const id = useNet.getState().myId;
  const world = worldKey();
  if (!id || !world) return;
  broadcast({ k: 'game', id, d: { t: 'race-invite', rid, startIn, world } });
}

/** my starting slot: every player in the room has a fixed place on the grid */
export function raceSlot(): number {
  const ids = [useNet.getState().myId ?? 'h', ...Object.keys(useNet.getState().friends)].sort();
  return Math.max(0, ids.indexOf(useNet.getState().myId ?? 'h'));
}

function startLoops() {
  window.clearInterval(sendTimer);
  window.clearInterval(watchTimer);
  sendTimer = window.setInterval(sendState, SEND_MS);
  let lastTick = performance.now();
  watchTimer = window.setInterval(() => {
    const now = performance.now();
    // this game itself was frozen (loading a world, tab in the background): the silence was ours,
    // not our friends', so give everyone a fresh start
    if (now - lastTick > 6000) for (const r of remotes.values()) r.lastAt = now;
    lastTick = now;
    const { role } = useNet.getState();
    for (const [id, r] of remotes) {
      if (now - r.lastAt < SILENT_MS) continue;
      if (role === 'host') links.get(id)?.onClose();
      else if (id === 'h') fail('lost');
    }
  }, 2000);
  // outfit / jeep paint changes reach friends
  unsubProfile?.();
  unsubProfile = useGame.subscribe((s, prev) => {
    if (s.save.equipped !== prev.save.equipped || s.save.jeepStyle !== prev.save.jeepStyle) broadcastProfile();
    if (s.screen !== prev.screen || s.worldId !== prev.worldId) sendState();
  });
}

function teardown() {
  window.clearInterval(sendTimer);
  window.clearInterval(watchTimer);
  unsubProfile?.();
  unsubProfile = null;
  const old = [...links.values()];
  links.clear();
  for (const l of old) {
    l.onData = () => {};
    l.onClose = () => {};
    try {
      l.send({ k: 'bye' } satisfies Msg);
    } catch {
      /* already gone */
    }
  }
  const t = transport;
  transport = null;
  // give the goodbye a moment to leave before the connection closes
  window.setTimeout(() => {
    for (const l of old) l.close();
    t?.destroy();
  }, 150);
  remotes.clear();
}

function fail(why: NetError) {
  teardown();
  useNet.setState({ status: 'error', error: why, friends: {}, myId: null });
}

// ------------------------------------------------------------------ public
/** make a room (`fixed` picks the code: tests only) */
export async function hostRoom(fixed?: string) {
  leaveRoom();
  useNet.setState({ status: 'connecting', error: null, role: 'host', friends: {}, code: null });
  for (let attempt = 0; attempt < 4; attempt++) {
    const code = fixed ?? String(1000 + Math.floor(Math.random() * 9000));
    const t = makeTransport();
    transport = t;
    try {
      await t.host(code, hostOnLink);
      if (transport !== t) return t.destroy(); // cancelled meanwhile
      nextGuest = 1;
      useNet.setState({ status: 'online', code, myId: 'h' });
      startLoops();
      return;
    } catch (e) {
      if (transport !== t) return;
      transport = null;
      if (e !== 'taken') {
        useNet.setState({ status: 'error', error: typeof e === 'string' ? (e as NetError) : 'server', role: null });
        return;
      }
    }
  }
  useNet.setState({ status: 'error', error: 'network', role: null });
}

export async function joinRoom(code: string) {
  leaveRoom();
  useNet.setState({ status: 'connecting', error: null, role: 'guest', friends: {}, code, myId: null });
  const t = makeTransport();
  transport = t;
  try {
    const l = await t.join(code);
    if (transport !== t) {
      l.close();
      return;
    }
    links.set('h', l);
    l.onData = guestOnData;
    l.onClose = () => {
      if (useNet.getState().status !== 'idle') fail('lost');
    };
    // say hello (again every second until the host answers: the first may arrive before it listens)
    const hello = () => l.send({ k: 'hi', v: PROTOCOL, ...profile() } satisfies Msg);
    hello();
    const helloTimer = window.setInterval(() => {
      if (transport !== t || useNet.getState().myId) return window.clearInterval(helloTimer);
      hello();
    }, 1000);
    startLoops();
    // no answer at all means something went wrong
    window.setTimeout(() => {
      window.clearInterval(helloTimer);
      if (transport === t && !useNet.getState().myId) fail('network');
    }, 12000);
  } catch (e) {
    if (transport !== t) return;
    transport = null;
    useNet.setState({ status: 'error', error: typeof e === 'string' ? (e as NetError) : 'server', role: null });
  }
}

export function leaveRoom() {
  if (transport || links.size) teardown();
  useNet.setState({ status: 'idle', error: null, role: null, code: null, myId: null, friends: {}, invite: null });
}

/** the display name of a friend ("Kelinci", "Fox", ...) */
export function friendName(f: { animal: Animal }) {
  return tr().together.animals[f.animal] ?? f.animal;
}

// little toasts when friends come and go
useNet.subscribe((s, prev) => {
  if (s.status !== 'online' || prev.status !== 'online') return;
  const add = (title: string, text: string, icon: string) => {
    const id = 1e6 + Math.floor(Math.random() * 1e9);
    useGame.setState((g) => ({ toasts: [...g.toasts, { id, title, text, icon }] }));
    window.setTimeout(() => useGame.getState().dismissToast(id), 3200);
  };
  for (const id of Object.keys(s.friends))
    if (!prev.friends[id]) add(tr().together.title, tr().together.joined(friendName(s.friends[id])), animalInfo(s.friends[id].animal).emoji);
  for (const id of Object.keys(prev.friends))
    if (!s.friends[id]) add(tr().together.title, tr().together.left(friendName(prev.friends[id])), '👋');
});

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    if (useNet.getState().status === 'online') teardown();
  });
  // test hook
  (window as unknown as { __anettNet: unknown }).__anettNet = { useNet, remotes, hostRoom, joinRoom, leaveRoom, sendEmote, localEmote, setMyAnimal, setMyLook };
}
