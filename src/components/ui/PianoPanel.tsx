/**
 * At the living-room piano: big colourful keys along the bottom of the screen. Listen (Anet plays the
 * twinkle-star song and the keys light up), follow the song (press the glowing key and the tune moves
 * on), or play freely. Anet's hands and the floating notes in the room follow each press.
 */
import { useEffect, useRef, useState } from 'react';
import { useGame } from '../../systems/store';
import { writeSave } from '../../systems/save';
import { useT } from '../../i18n/useT';
import { audio } from '../audio/audioEngine';
import { sparkleBurst } from './sparkleBurst';
import { PIANO_KEYS, SONGS } from '../../data/pianoTune';
import { house } from '../worlds/EnchantedForest/houseState';

type Mode = 'listen' | 'follow' | 'free';

export function PianoPanel({ onClose }: { onClose: () => void }) {
  const t = useT().home.pianoPanel;
  const [mode, setModeState] = useState<Mode>(house.piano.mode);
  const [song, setSongState] = useState(house.piano.song);
  const TUNE = SONGS[song].notes;
  const songRef = useRef(song);
  const [step, setStep] = useState(0);
  const [won, setWon] = useState(false);
  const [lit, setLit] = useState<number | null>(null);
  const [pressed, setPressed] = useState<number | null>(null);
  const [wrong, setWrong] = useState<number | null>(null);
  const keysRef = useRef<HTMLDivElement>(null);
  const stepRef = useRef(0);
  const modeRef = useRef<Mode>(mode);

  const setMode = (m: Mode) => {
    modeRef.current = m;
    house.piano.mode = m;
    house.piano.lit = null;
    house.piano.queue.length = 0;
    // listening starts the song from the top
    if (m === 'listen') house.t = 0;
    stepRef.current = 0;
    setStep(0);
    setWon(false);
    setModeState(m);
    audio.sfx('click');
  };

  const pickSong = (i: number) => {
    songRef.current = i;
    house.piano.song = i;
    setSongState(i);
    // the same mode, from the top of the new song
    setMode(modeRef.current === 'free' ? 'listen' : modeRef.current);
  };

  // while listening, light the key Anet is playing
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const p = house.piano;
      setLit(modeRef.current === 'listen' && p.lit !== null && performance.now() - p.litAt < 380 ? p.lit : null);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const play = (i: number, at?: { x: number; y: number }) => {
    const key = PIANO_KEYS[i];
    const m = modeRef.current;
    if (m === 'listen') {
      // pressing a key while listening switches to free play
      setMode('free');
    }
    audio.sfx('note', { pitch: Math.pow(2, key.semi / 12), volume: 0.85 });
    house.piano.queue.push(key.semi);
    setPressed(i);
    window.setTimeout(() => setPressed((p) => (p === i ? null : p)), 160);
    if (modeRef.current !== 'follow') return;
    const tune = SONGS[songRef.current].notes;
    const want = tune[stepRef.current]?.[0];
    if (key.semi !== want) {
      setWrong(i);
      window.setTimeout(() => setWrong((w) => (w === i ? null : w)), 300);
      return;
    }
    if (at) sparkleBurst(at.x, at.y, [key.color, '#ffffff']);
    const next = stepRef.current + 1;
    stepRef.current = next;
    setStep(next);
    if (next >= tune.length) {
      setWon(true);
      audio.sfx('star', { pitch: 1.3 });
      const r = keysRef.current?.getBoundingClientRect();
      if (r) sparkleBurst(r.left + r.width / 2, r.top, ['#ffd34d', '#ff8fb1', '#7cc8f2', '#ffffff']);
      const s = useGame.getState().save;
      const save = { ...s, home: { ...s.home, songs: (s.home?.songs ?? 0) + 1 } };
      writeSave(save);
      useGame.setState({ save });
    }
  };

  // keys 1-9 play the keys (caught before the emote keys)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const m = /^Digit([1-9])$/.exec(e.code) ?? /^Numpad([1-9])$/.exec(e.code);
      if (!m || e.repeat) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      play(Number(m[1]) - 1);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const want = mode === 'follow' && !won ? TUNE[step]?.[0] : null;
  const hello = mode === 'listen' ? t.helloListen(t.songs[SONGS[song].id]) : mode === 'follow' ? t.helloFollow : t.helloFree;
  return (
    <div className="piano-panel panel">
      <div className="piano-top">
        <h2>🎹 {t.title}</h2>
        <div className="piano-modes">
          {(['listen', 'follow', 'free'] as Mode[]).map((m) => (
            <button key={m} className={'piano-mode' + (mode === m ? ' on' : '')} onClick={() => setMode(m)}>
              {t[m]}
            </button>
          ))}
        </div>
        <button className="piano-done" onClick={onClose}>
          {t.done}
        </button>
      </div>
      <div className="piano-songs">
        {SONGS.map((sg, i) => (
          <button key={sg.id} className={'piano-song' + (song === i ? ' on' : '')} onClick={() => pickSong(i)}>
            {sg.icon} {t.songs[sg.id]}
          </button>
        ))}
      </div>
      <p className="piano-hello">{won ? t.great : hello}</p>
      {mode === 'follow' && (
        <div className="piano-progress" aria-hidden>
          <div style={{ width: `${(step / TUNE.length) * 100}%` }} />
          <span>{won ? '🌟' : `${step}/${TUNE.length}`}</span>
        </div>
      )}
      <div className="piano-keys" ref={keysRef}>
        {PIANO_KEYS.map((k, i) => {
          const glow = want === k.semi || lit === k.semi;
          return (
            <button
              key={i}
              className={'piano-key' + (glow ? ' glow' : '') + (pressed === i ? ' down' : '') + (wrong === i ? ' wrong' : '')}
              style={{ ['--key' as string]: k.color }}
              onPointerDown={(e) => {
                e.preventDefault();
                play(i, { x: e.clientX, y: e.clientY });
              }}
            >
              <span className="piano-name">{k.name}</span>
              <span className="piano-num">{i + 1}</span>
            </button>
          );
        })}
      </div>
      {won ? (
        <button className="piano-again" onClick={() => setMode('follow')}>
          {t.again} ⭐
        </button>
      ) : (
        <p className="piano-hint">{t.keysHint}</p>
      )}
    </div>
  );
}
