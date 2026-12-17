/**
 * Everything that needs the 3D engine: the WebGL canvas, the worlds, post-processing and the
 * in-game UI (HUD, dialogue, touch controls, pause, level complete).
 * Loaded on demand when a world starts, so the main menu stays tiny and fast.
 */
import { Suspense, lazy, useEffect, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame } from './systems/store';
import { useT } from './i18n/useT';
import { MenuScene } from './components/worlds/MenuScene/MenuScene';
import { HUD } from './components/ui/HUD';
import { DialogueBox } from './components/ui/DialogueBox';
import { TouchControls, useIsTouch } from './components/ui/TouchControls';
import { PauseMenu } from './components/ui/Menus';
import { LevelComplete } from './components/ui/LevelComplete';
import { ControlsCard } from './components/ui/ControlsCard';
import { cameraState, player } from './systems/playerState';
import { input } from './systems/input';
import { groundHeightAt } from './systems/physics';
import { audio } from './components/audio/audioEngine';
import { interactables } from './components/gameplay/interaction/interactions';
import { RemotePlayers } from './components/gameplay/multiplayer/RemotePlayers';
import { FriendsHud } from './components/ui/FriendsHud';
import { PhotoMode } from './components/ui/PhotoMode';
import { preloadAnettHD } from './components/characters/Anett/AnettHD';
import './systems/safeShaders';

// start downloading the sculpted Anet model as soon as the 3D engine loads
preloadAnettHD();
// and Anet's dialogue avatar, so the first speech bubble shows it right away
if (typeof Image !== 'undefined') new Image().src = `${import.meta.env.BASE_URL}portraits/anet.webp`;

/** `?capture` keeps the drawing buffer so automated screenshots never catch an empty frame. */
const CAPTURE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('capture');

const EnchantedForest = lazy(() => import('./components/worlds/EnchantedForest/EnchantedForest').then((m) => ({ default: m.EnchantedForest })));
const CandyVillage = lazy(() => import('./components/worlds/CandyVillage/CandyVillage').then((m) => ({ default: m.CandyVillage })));
const CrystalCave = lazy(() => import('./components/worlds/CrystalCave/CrystalCave').then((m) => ({ default: m.CrystalCave })));
const PostFX = lazy(() => import('./components/effects/PostFX'));

/** Bloom etc. start a moment after the first frame so the world appears immediately. */
function DeferredPostFX({ quality, inWorld }: { quality: 'high' | 'low'; inWorld: boolean }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setReady(true), 900);
    return () => window.clearTimeout(id);
  }, []);
  if (!ready) return null;
  return (
    <Suspense fallback={null}>
      <PostFX quality={quality} ao={inWorld} />
    </Suspense>
  );
}

/** shown while the browser has taken the 3D view away (memory ran short on a phone or tablet) */
function GlLost() {
  const t = useT();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setSlow(true), 4000);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <div className="gl-lost">
      <div className="panel">
        <div className="gl-lost-ic" aria-hidden>
          🌙
        </div>
        <p>{t.glLost.text}</p>
        {slow && (
          <button className="btn yellow" onClick={() => location.reload()}>
            {t.glLost.reload}
          </button>
        )}
      </div>
    </div>
  );
}

export default function GameView({ review = false }: { review?: boolean }) {
  const [glLost, setGlLost] = useState(false);
  const screen = useGame((s) => s.screen);
  const runId = useGame((s) => s.runId);
  const overlay = useGame((s) => s.overlay);
  const paused = useGame((s) => s.paused);
  const photo = overlay === 'photo';
  const quality = useGame((s) => s.save.settings.quality);
  const dialogue = useGame((s) => s.dialogue);
  const cinematic = useGame((s) => s.cinematic);
  const isTouch = useIsTouch();
  const worldId = useGame((s) => s.worldId);
  const inWorld = screen === 'playing' || screen === 'complete';
  const playing = screen === 'playing';

  // debug / automated-test hook
  useEffect(() => {
    const w = window as unknown as { __anett: Record<string, unknown> };
    w.__anett = { ...(w.__anett ?? {}), useGame, player, input, groundHeightAt, cameraState, audio, interactables };
  }, []);

  return (
    <>
      <Canvas
        shadows={{ type: THREE.PCFShadowMap }}
        dpr={quality === 'high' ? [1, 1.75] : [0.7, 1]}
        gl={{ antialias: quality === 'low', powerPreference: 'high-performance', preserveDrawingBuffer: CAPTURE }}
        camera={{ fov: 55, near: 0.1, far: 900, position: [0, 3, 8] }}
        className="game-canvas"
        style={{ position: 'fixed', inset: 0 }}
        onCreated={({ gl, scene, camera }) => {
          gl.toneMapping = THREE.NeutralToneMapping;
          // Safari stops the 3D view when the device runs short of memory: say so (instead of a
          // silent blank screen), let the browser bring it back, or offer to reload
          const el = gl.domElement;
          el.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setGlLost(true);
          });
          el.addEventListener('webglcontextrestored', () => setGlLost(false));
          (window as unknown as { __anettScene: unknown }).__anettScene = { scene, gl, camera };
        }}
      >
        <Suspense fallback={null}>
          {review ? <MenuScene /> : inWorld ? worldId === 'candy-village' ? <CandyVillage key={runId} /> : worldId === 'crystal-cave' ? <CrystalCave key={runId} /> : <EnchantedForest key={runId} /> : null}
          {inWorld && !review && (
            <Suspense fallback={null}>
              <RemotePlayers />
            </Suspense>
          )}
          <DeferredPostFX quality={quality} inWorld={inWorld} />
        </Suspense>
      </Canvas>

      {glLost && <GlLost />}
      {!review && (
        <div className="ui-layer passthrough">
          <div className="passthrough" style={{ position: 'absolute', inset: 0 }}>
            {playing && !photo && <HUD />}
            {playing && !photo && <DialogueBox />}
            {playing && !paused && !photo && <FriendsHud />}
            {playing && !dialogue && !paused && !photo && (!cinematic || cinematic.kind === 'finale') && <ControlsCard isTouch={isTouch} />}
            {playing && isTouch && !dialogue && !photo && (!cinematic || cinematic.kind === 'finale') && !paused && <TouchControls />}
            {playing && photo && !paused && <PhotoMode />}
            {screen === 'complete' && <LevelComplete />}
            {paused && playing && !overlay && <PauseMenu />}
          </div>
        </div>
      )}
    </>
  );
}
