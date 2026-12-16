/**
 * What Anet can do in her house: sit on the sofa, the dining chairs, the desk chair and the porch
 * bench; turn the TV on and watch a cartoon; go to sleep in her bed (in her pyjamas); take a shower or
 * a bubble bath (in a towel); change clothes at the wardrobe (play clothes, pyjamas, kimono, towel);
 * paint each room's walls and change the bed sheet. She stays put until the button is pressed again
 * or the stick is pushed.
 */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from '../../../systems/store';
import { cameraState, player } from '../../../systems/playerState';
import { input } from '../../../systems/input';
import { registerInteractable, rideAction } from '../../gameplay/interaction/interactions';
import { audio } from '../../audio/audioEngine';
import { spawnBurst } from '../../effects/Bursts';
import { writeSave } from '../../../systems/save';
import { tr } from '../../../i18n';
import { OUTFITS, outfitOf, type OutfitId } from '../../characters/Anett/outfits';
import { BED, DEFAULT_WALLS, F2, FENCE_Z, YARD, HOME, HOME_Y, PAINT_SPOTS, SEATS, SHEET_BASKET, SHEET_COLORS, toLocal, toWorld, toWorldHeading, TV, WALL_COLORS, WARDROBE, type Seat } from './houseLayout';
import { house } from './houseState';

const g = () => useGame.getState();
function toast(title: string, text: string, icon: string, ms = 2600) {
  useGame.setState((s) => ({ toasts: [...s.toasts, { id: Date.now() + Math.random(), title, text, icon }] }));
  const id = useGame.getState().toasts.at(-1)!.id;
  window.setTimeout(() => useGame.getState().dismissToast(id), ms);
}

function saveHome(patch: Partial<NonNullable<ReturnType<typeof g>['save']['home']>>) {
  const s = { ...g().save, home: { ...g().save.home, ...patch } };
  writeSave(s);
  useGame.setState({ save: s });
}
export function wearOutfit(id: OutfitId) {
  const eq = { ...g().save.equipped };
  if (id === 'main') delete eq.outfit;
  else eq.outfit = id;
  const s = { ...g().save, equipped: eq };
  writeSave(s);
  useGame.setState({ save: s });
}
const currentOutfit = () => outfitOf(g().save.equipped);

/** which floor Anet is on (1 or 2), from her height */
const floorOf = (y: number) => (y - HOME_Y > F2 - 0.6 ? 2 : 1);
const near = (lx: number, lz: number, floor: 1 | 2) => {
  const w = toWorld(lx, lz);
  return { x: w.x, z: w.z, floor };
};

let seat: Seat | null = null;
/** the outfit she had on before the bath or bed changed it (put back when she gets up) */
let before: OutfitId | null = null;

function sitDown(s: Seat) {
  if (house.act) return;
  seat = s;
  house.act = s.kind;
  house.t = 0;
  // the camera swings round: behind her at the sofa/desk/bath, in front of her (a little to the side)
  // where a wall or the kitchen counter would be behind her
  const front = s.kind === 'bed' || s.kind === 'bench' || s.kind === 'dining';
  cameraState.yaw = toWorldHeading(s.facing) + (front ? 0.55 : Math.PI);
  if (s.kind === 'bench') cameraState.pitch = Math.min(cameraState.pitch, 0.22);
  if (s.kind === 'bed') {
    before = currentOutfit();
    if (before !== 'piyama') wearOutfit('piyama');
    toast('🌙', tr().home.sleepStart, '😴', 3200);
    audio.sfx('magic', { volume: 0.5, pitch: 0.8 });
  } else if (s.kind === 'shower' || s.kind === 'tub') {
    before = currentOutfit();
    if (before !== 'handuk') wearOutfit('handuk');
    if (s.kind === 'shower') house.shower = true;
    toast(s.kind === 'shower' ? '🚿' : '🛁', s.kind === 'shower' ? tr().home.showerStart : tr().home.tubStart, '🫧', 3000);
    audio.sfx('splash', { volume: 0.6 });
  } else {
    audio.sfx('pop', { pitch: 0.9 });
    if (s.kind === 'sofa' && house.tv) toast('📺', tr().home.tvStart, '😄', 2200);
  }
  rideAction.current = {
    label: () => (s.kind === 'bed' ? tr().home.wakeUp : s.kind === 'shower' || s.kind === 'tub' ? tr().home.getOut : tr().home.standUp),
    verb: 'touch',
    onPress: standUp,
  };
}

function standUp() {
  const s = seat;
  if (!s) return;
  const t = house.t;
  seat = null;
  house.act = null;
  house.shower = false;
  rideAction.current = null;
  player.ride = null;
  const w = toWorld(s.px, s.pz);
  const y = HOME_Y + (s.floor === 2 ? F2 : s.kind === 'bench' ? 0.2 : 0.12);
  player.teleport(w.x, y, w.z, toWorldHeading(s.facing));
  if (s.kind === 'bed') {
    if (t > 3) {
      toast('☀️', tr().home.wake, '🌸', 3000);
      saveHome({ slept: (g().save.home?.slept ?? 0) + 1 });
      audio.sfx('star', { pitch: 1.2 });
    }
    if (before && before !== 'piyama') wearOutfit(before);
  } else if (s.kind === 'shower' || s.kind === 'tub') {
    if (t > 2) {
      toast('✨', tr().home.showerDone, '🌼', 2400);
      spawnBurst(w.x, y + 1, w.z, '#bfe8ff', 14, { speed: 1.2, up: 1.5, life: 0.8 });
    }
    if (before && before !== 'handuk') wearOutfit(before);
  }
  before = null;
}

/** "Zzz" over the bed while she sleeps */
function Zzz() {
  const ref = useRef<THREE.Group>(null!);
  const tex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d')!;
    x.fillStyle = '#ffffff';
    x.font = 'bold 52px sans-serif';
    x.textAlign = 'center';
    x.fillText('z', 32, 48);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  const mats = useMemo(() => [0, 1, 2].map(() => new THREE.SpriteMaterial({ map: tex, color: '#cfe4ff', transparent: true, depthWrite: false })), [tex]);
  useFrame(({ clock }) => {
    const on = house.act === 'bed' && house.t > 1;
    ref.current.visible = on;
    if (!on) return;
    const w = toWorld(BED.x, BED.z - 0.8);
    ref.current.position.set(w.x, HOME_Y + F2 + 1.1, w.z);
    ref.current.children.forEach((s, i) => {
      const k = (clock.elapsedTime * 0.45 + i / 3) % 1;
      s.position.set(Math.sin(k * 6) * 0.2 + k * 0.4, k * 1.2, 0);
      s.scale.setScalar(0.22 + k * 0.32);
      ((s as THREE.Sprite).material as THREE.SpriteMaterial).opacity = Math.sin(k * Math.PI);
    });
  });
  return (
    <group ref={ref} visible={false}>
      {mats.map((m, i) => (
        <sprite key={i} material={m} />
      ))}
    </group>
  );
}

export function HouseLife() {
  useEffect(() => {
    const onFloor = (f: 1 | 2) => () => !house.act && !player.ride && floorOf(player.position.y) === f && player.position.y - HOME_Y < 6.5;
    const offs = [
      ...SEATS.map((s) => {
        const p = near(s.px, s.pz, s.floor);
        return registerInteractable({
          id: `home-${s.id}`,
          x: p.x,
          z: p.z,
          radius: s.kind === 'bench' || s.kind === 'bed' || s.kind === 'tub' ? 1.4 : 1.0,
          approach: 0.6,
          label: () => tr().home[s.kind],
          verb: 'touch',
          enabled: onFloor(s.floor),
          onInteract: () => sitDown(s),
        });
      }),
      (() => {
        const p = near(TV.px, TV.pz, 1);
        return registerInteractable({
          id: 'home-tv',
          x: p.x,
          z: p.z,
          radius: 1.3,
          approach: 0.6,
          label: () => (house.tv ? tr().home.tvOff : tr().home.tvOn),
          verb: 'touch',
          enabled: onFloor(1),
          onInteract: () => {
            house.tv = !house.tv;
            audio.sfx(house.tv ? 'magic' : 'tap', { volume: 0.6, pitch: 1.3 });
            if (house.tv) toast('📺', tr().home.tvStart, '🐰', 2200);
          },
        });
      })(),
      (() => {
        const p = near(WARDROBE.px, WARDROBE.pz, 2);
        const next = () => OUTFITS[(OUTFITS.findIndex((o) => o.id === currentOutfit()) + 1) % OUTFITS.length];
        return registerInteractable({
          id: 'home-wardrobe',
          x: p.x,
          z: p.z,
          radius: 1.4,
          approach: 0.6,
          label: () => tr().home.wardrobe(`${next().icon} ${tr().home.outfit[next().id]}`),
          verb: 'open',
          enabled: onFloor(2),
          onInteract: () => {
            const o = next();
            wearOutfit(o.id);
            audio.sfx('star', { pitch: 1.3 });
            spawnBurst(player.position.x, player.position.y + 0.9, player.position.z, o.id === 'kimono' ? '#ff8fb8' : o.id === 'piyama' ? '#8fb6ff' : '#ffd34d', 18, { speed: 1.6, up: 1.4, life: 0.8 });
            toast(o.icon, tr().home.dressed(tr().home.outfit[o.id]), '✨', 2200);
          },
        });
      })(),
      ...PAINT_SPOTS.map((s) => {
        const floor = s.y > 1 ? 2 : 1;
        const p = near(s.x, s.z, floor as 1 | 2);
        return registerInteractable({
          id: `home-paint-${s.room}`,
          x: p.x,
          z: p.z,
          radius: 1.2,
          approach: 0.6,
          label: () => tr().home.paint,
          verb: 'touch',
          enabled: onFloor(floor as 1 | 2),
          onInteract: () => {
            const walls = { ...DEFAULT_WALLS, ...g().save.home?.walls };
            const i = WALL_COLORS.indexOf(walls[s.room]);
            walls[s.room] = WALL_COLORS[(i + 1) % WALL_COLORS.length];
            saveHome({ walls });
            audio.sfx('pop', { pitch: 1.4 });
            spawnBurst(p.x, player.position.y + 1.2, p.z, walls[s.room], 16, { speed: 1.4, up: 1.6, life: 0.8 });
            toast('🎨', tr().home.painted, '🖌️', 1600);
          },
        });
      }),
      (() => {
        const p = near(SHEET_BASKET.px, SHEET_BASKET.pz, 2);
        return registerInteractable({
          id: 'home-sheet',
          x: p.x,
          z: p.z,
          radius: 0.9,
          approach: 0.5,
          label: () => tr().home.sheet,
          verb: 'touch',
          enabled: onFloor(2),
          onInteract: () => {
            const cur = g().save.home?.sheet ?? SHEET_COLORS[0];
            const next = SHEET_COLORS[(SHEET_COLORS.indexOf(cur) + 1) % SHEET_COLORS.length];
            saveHome({ sheet: next });
            audio.sfx('pop', { pitch: 1.2 });
            toast('🛏️', tr().home.sheetDone, '✨', 1600);
          },
        });
      })(),
    ];
    (window as unknown as { __anettHouse: unknown }).__anettHouse = { house, SEATS, sitDown, standUp, wearOutfit, toWorld, toLocal, HOME, HOME_Y };
    return () => {
      offs.forEach((o) => o());
      if (house.act) {
        seat = null;
        house.act = null;
        house.shower = false;
        player.ride = null;
        rideAction.current = null;
      }
      house.tv = false;
    };
  }, []);

  const st = useRef({ welcomed: false });
  useFrame((_, raw) => {
    const gs = g();
    // first visit: a little welcome
    if (!st.current.welcomed) {
      const l = toLocal(player.position.x, player.position.z);
      if (Math.abs(l.x) < YARD.x1 && l.z > YARD.z0 && l.z < FENCE_Z) {
        st.current.welcomed = true;
        if (!gs.save.home?.visited) {
          saveHome({ visited: true });
          toast('🏡', tr().home.welcome, '💖', 5200);
          audio.sfx('star', { pitch: 1.1 });
        }
      }
    }
    if (!house.act || !seat) return;
    if (gs.paused || gs.screen !== 'playing') return;
    const dt = Math.min(raw, 1 / 20);
    house.t += dt;
    // pushing the stick gets her up (after a moment, so the press that sat her down does not)
    if (house.t > 0.8 && Math.hypot(input.move.x, input.move.y) > 0.5 && !gs.dialogue) {
      standUp();
      return;
    }
    const w = toWorld(seat.x, seat.z);
    const pose = seat.kind === 'bed' ? 'sleep' : seat.kind === 'shower' ? 'shower' : seat.kind === 'tub' ? 'bathe' : seat.kind === 'sofa' && house.tv ? 'watch' : 'sitChair';
    player.ride = { x: w.x, y: HOME_Y + seat.y, z: w.z, facing: toWorldHeading(seat.facing), pose, tilt: seat.kind === 'bed' ? -Math.PI / 2 : undefined };
    if (seat.kind === 'shower' && Math.random() < dt * 4) spawnBurst(w.x, HOME_Y + seat.y + 1.5, w.z, '#ffffff', 2, { speed: 0.5, up: 0.6, life: 0.6 });
    if (seat.kind === 'tub' && Math.random() < dt * 2) spawnBurst(w.x, HOME_Y + F2 + 0.6, w.z + 0.3, '#ffffff', 2, { speed: 0.4, up: 0.8, life: 0.8 });
  });
  return <Zzz />;
}
