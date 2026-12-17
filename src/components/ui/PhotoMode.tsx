/**
 * Photo mode: every button on screen hides so the world can be framed freely (drag to move the
 * camera, pinch or the wheel to zoom, Anet can still walk with the keys). The shutter grabs the
 * 3D view right after it is drawn; the photo pops up as a little print that can be saved.
 */
import { useEffect, useState } from 'react';
import { addAfterEffect } from '@react-three/fiber';
import { useGame } from '../../systems/store';
import { useT } from '../../i18n/useT';
import { audio } from '../audio/audioEngine';

function canvas() {
  return (window as unknown as { __anettScene?: { gl: { domElement: HTMLCanvasElement } } }).__anettScene?.gl.domElement ?? null;
}

/** the next frame's picture, as a JPEG data URL */
function snap(): Promise<string | null> {
  return new Promise((resolve) => {
    let done = false;
    const off = addAfterEffect(() => {
      if (done) return;
      done = true;
      off();
      try {
        resolve(canvas()?.toDataURL('image/jpeg', 0.92) ?? null);
      } catch {
        resolve(null);
      }
    });
  });
}

async function savePhoto(url: string) {
  const name = `anet-foto-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.jpg`;
  // phones: the share sheet (Save Image); elsewhere a download
  try {
    const blob = await (await fetch(url)).blob();
    const file = new File([blob], name, { type: 'image/jpeg' });
    const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
    if (matchMedia('(pointer: coarse)').matches && nav.canShare?.({ files: [file] })) {
      await nav.share({ files: [file] });
      return true;
    }
  } catch {
    /* fall back to a download */
  }
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return true;
}

export function PhotoMode() {
  const t = useT().photo;
  const setOverlay = useGame((s) => s.setOverlay);
  const [shot, setShot] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const [saved, setSaved] = useState(false);

  const shoot = async () => {
    audio.sfx('click', { pitch: 1.6 });
    const url = await snap();
    setFlash(true);
    window.setTimeout(() => setFlash(false), 260);
    if (url) {
      setSaved(false);
      setShot(url);
    }
  };
  const close = () => {
    audio.sfx('click');
    setOverlay(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' || e.code === 'KeyV') {
        e.stopImmediatePropagation();
        setOverlay(null);
      } else if (e.code === 'Enter' || e.code === 'KeyX') void shoot();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <div className="photo-frame" aria-hidden>
        <i className="tl" />
        <i className="tr" />
        <i className="bl" />
        <i className="br" />
      </div>
      {flash && <div className="photo-flash" />}
      {!shot && <p className="photo-hint">{t.hint}</p>}
      <button className="photo-close" onClick={close} aria-label={t.close}>
        ✕
      </button>
      <button className="photo-shutter" onClick={() => void shoot()} aria-label={t.shoot}>
        <span />
      </button>
      {shot && (
        <div className="photo-print">
          <img src={shot} alt="" />
          <div className="photo-print-row">
            <button
              className="photo-save"
              onClick={async () => {
                await savePhoto(shot);
                setSaved(true);
                audio.sfx('star', { pitch: 1.4 });
              }}
            >
              {saved ? t.saved : `💾 ${t.save}`}
            </button>
            <button className="photo-x" onClick={() => setShot(null)} aria-label={t.close}>
              ✕
            </button>
          </div>
        </div>
      )}
    </>
  );
}
