/**
 * Full screen on phones and tablets.
 *
 * iPad Safari (and Android) can hide the browser bars with the Fullscreen API, but only from a tap,
 * so the first tap anywhere asks for it. iPhone Safari has no such API for pages: there the only
 * way is "Add to Home Screen" (the menu shows a hint, see IosHomeHint).
 */
import { useSyncExternalStore } from 'react';

type FsDoc = Document & { webkitFullscreenElement?: Element | null; webkitFullscreenEnabled?: boolean; webkitExitFullscreen?: () => void };
type FsEl = HTMLElement & { webkitRequestFullscreen?: (o?: unknown) => void };

const doc = () => document as FsDoc;

export const isIOS = () => typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
export const isIPhone = () => typeof navigator !== 'undefined' && /iPhone|iPod/.test(navigator.userAgent);
export const isStandalone = () => !!(navigator as Navigator & { standalone?: boolean }).standalone || !!window.matchMedia?.('(display-mode: standalone), (display-mode: fullscreen)').matches;

export function canFullscreen(): boolean {
  if (typeof document === 'undefined' || isStandalone()) return false;
  const el = document.documentElement as FsEl;
  return !!(el.requestFullscreen || el.webkitRequestFullscreen) && (doc().fullscreenEnabled ?? doc().webkitFullscreenEnabled ?? true) !== false;
}

export const isFullscreen = () => !!(doc().fullscreenElement || doc().webkitFullscreenElement);

export function enterFullscreen() {
  const el = document.documentElement as FsEl;
  try {
    if (el.requestFullscreen) void el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    else el.webkitRequestFullscreen?.();
  } catch {
    /* not allowed here (for example inside another page) */
  }
}

export function exitFullscreen() {
  try {
    if (document.exitFullscreen) void document.exitFullscreen().catch(() => {});
    else doc().webkitExitFullscreen?.();
  } catch {
    /* already out */
  }
}

function subscribe(fn: () => void) {
  document.addEventListener('fullscreenchange', fn);
  document.addEventListener('webkitfullscreenchange', fn);
  return () => {
    document.removeEventListener('fullscreenchange', fn);
    document.removeEventListener('webkitfullscreenchange', fn);
  };
}

export function useFullscreen() {
  return useSyncExternalStore(subscribe, isFullscreen, () => false);
}

/** touch screens: the first tap anywhere also switches to full screen */
export function installAutoFullscreen() {
  if (typeof window === 'undefined' || !canFullscreen()) return;
  if (!window.matchMedia?.('(pointer: coarse)').matches) return;
  const go = () => {
    window.removeEventListener('touchend', go, true);
    window.removeEventListener('click', go, true);
    if (!isFullscreen()) enterFullscreen();
  };
  window.addEventListener('touchend', go, true);
  window.addEventListener('click', go, true);
}
