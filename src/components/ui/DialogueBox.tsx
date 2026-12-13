import { useCallback, useEffect, useRef, useState } from 'react';
import { useGame } from '../../systems/store';
import { Portrait, SPEAKERS } from './Portraits';
import { useT } from '../../i18n/useT';
import { audio } from '../audio/audioEngine';
import { input } from '../../systems/input';
import { playerLook, useNet } from '../../systems/net/session';

const PITCH: Record<string, number> = { anett: 1.25, lumi: 1.6, pip: 1.05, olli: 0.7, koko: 0.9, kiki: 1.45, duck: 1.15, dragon: 1.35, kusut: 0.85, bruno: 0.62, koro: 0.72, tita: 1.4, rio: 1.1, mochi: 1.5, dara: 1.3, opal: 1.55, sena: 0.95 };

/** Speech bubble with portrait and typewriter text. Click / tap / Space / E advances. */
export function DialogueBox() {
  const dialogue = useGame((s) => s.dialogue);
  const advance = useGame((s) => s.advanceDialogue);
  const t = useT();
  const raw = dialogue ? dialogue.lines[dialogue.index] : null;
  // playing as Greg: the player's own lines show that hero, and everyone calls it by its name
  const online = useNet((s) => s.status === 'online');
  const look = useGame((s) => playerLook(s.save.mpChar, online));
  const asMonster = look !== 'anet';
  const monsterName = t.together.looks[look];
  const line = raw && asMonster ? { ...raw, text: raw.text.replace(/\bAnett?\b/g, monsterName) } : raw;
  const [shown, setShown] = useState(0);
  const lineKey = dialogue ? `${dialogue.index}-${line?.text}` : '';
  const shownRef = useRef(0);

  useEffect(() => {
    if (!line) return;
    setShown(0);
    shownRef.current = 0;
    const iv = setInterval(() => {
      shownRef.current += 1;
      setShown(shownRef.current);
      if (shownRef.current % 3 === 0) audio.sfx('talk', { pitch: (PITCH[line.speaker] ?? 1) * (0.9 + Math.random() * 0.2), volume: 0.6 });
      if (shownRef.current >= line.text.length) clearInterval(iv);
    }, 24);
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lineKey]);

  const next = useCallback(() => {
    if (!line) return;
    if (shownRef.current < line.text.length) {
      shownRef.current = line.text.length;
      setShown(line.text.length);
      return;
    }
    audio.sfx('click', { volume: 0.6 });
    advance();
  }, [line, advance]);

  useEffect(() => {
    if (!dialogue) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'Space' || e.code === 'KeyE' || e.code === 'Enter') {
        // consume so the same key press doesn't make Anett jump or re-open the conversation
        input.jumpPressed = false;
        input.interactPressed = false;
        next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dialogue, next]);

  if (!dialogue || !line) return null;
  const me = asMonster && line.speaker === 'anett';
  const sp = { ...SPEAKERS[line.speaker], name: me ? monsterName : t.dialogue.speakers[line.speaker] };
  return (
    <div
      className="dialogue"
      onPointerDown={(e) => {
        e.stopPropagation();
        input.jumpPressed = false;
        input.interactPressed = false;
        next();
      }}
    >
      <div className="portrait">
        {me ? <img src={`${import.meta.env.BASE_URL}portraits/${look}.webp`} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} /> : <Portrait speaker={line.speaker} />}
      </div>
      <div className="bubble">
        <div className="name" style={{ color: sp.color }}>
          {sp.name}
        </div>
        <div className="line">{line.text.slice(0, shown)}</div>
        {shown >= line.text.length && <div className="next">{dialogue.index + 1 < dialogue.lines.length ? t.dialogue.next : t.dialogue.ok}</div>}
      </div>
    </div>
  );
}
