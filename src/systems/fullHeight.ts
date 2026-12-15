/**
 * Make the game fill exactly the part of the screen that can be seen on iPhone / iPad.
 *
 * - Home-screen app (standalone, black-translucent status bar): iOS reports the screen height minus
 *   the status bar, so everything sized to "100%" stops short and leaves an empty band at the
 *   bottom. Use the real full-screen height (not in iPad Split View / Stage Manager).
 * - Safari: the browser bars come and go (and settle a moment after loading or turning the device),
 *   and "100vh" counts the hidden bars too. Use the visible height, measured again after every
 *   change, and scroll back to the top (iOS can leave the page shifted after a rotation).
 *
 * The height goes to the layout as --app-h with the class `ios-full`.
 */
import { isIOS, isStandalone } from './fullscreen';

export function installFullHeight() {
  if (typeof window === 'undefined' || !isIOS()) return;
  const root = document.documentElement;
  const standalone = isStandalone();
  const set = (h: number) => {
    root.style.setProperty('--app-h', `${Math.round(h)}px`);
    root.classList.add('ios-full');
  };
  const update = () => {
    if (standalone) {
      const long = Math.max(screen.width, screen.height);
      const short = Math.min(screen.width, screen.height);
      const landscape = window.innerWidth > window.innerHeight;
      const fullW = landscape ? long : short;
      const fullH = landscape ? short : long;
      // only when the app fills the whole screen width (not a split-view window)
      if (Math.abs(window.innerWidth - fullW) > 2 || fullH <= window.innerHeight) set(window.innerHeight);
      else set(fullH);
      return;
    }
    set(window.innerHeight);
    if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
  };
  // the bars settle a little later than the events say: look again a few times
  const soon = () => {
    update();
    for (const ms of [120, 400, 900]) window.setTimeout(update, ms);
  };
  update();
  window.addEventListener('resize', soon);
  window.addEventListener('orientationchange', soon);
  window.addEventListener('pageshow', soon);
  window.visualViewport?.addEventListener('resize', update);
  document.addEventListener('fullscreenchange', soon);
  document.addEventListener('webkitfullscreenchange', soon);
  window.addEventListener('load', soon);
}
