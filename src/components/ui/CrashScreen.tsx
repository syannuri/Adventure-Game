/**
 * Last safety net: if something breaks while drawing the game, show a friendly page with a reload
 * button (and the error, small, for whoever fixes it) instead of a blank screen.
 */
import { Component, type ReactNode } from 'react';

const TEXT = {
  id: { title: 'Ups, ada yang tersandung!', body: 'Ketuk Muat ulang untuk melanjutkan petualangan. Bintang dan koleksimu tetap aman.', reload: '🔄 Muat ulang' },
  en: { title: 'Oops, something tripped!', body: 'Tap Reload to carry on. Your stars and collection are safe.', reload: '🔄 Reload' },
};

export class CrashScreen extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) {
    return { error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) };
  }
  componentDidCatch(e: unknown) {
    console.error('game crashed', e);
    document.getElementById('splash')?.classList.add('gone');
  }
  render() {
    if (!this.state.error) return this.props.children;
    const t = document.documentElement.lang === 'en' ? TEXT.en : TEXT.id;
    return (
      <div className="gl-lost">
        <div className="panel">
          <div className="gl-lost-ic" aria-hidden>
            🙈
          </div>
          <b className="crash-title">{t.title}</b>
          <p>{t.body}</p>
          <button className="btn yellow" onClick={() => location.reload()}>
            {t.reload}
          </button>
          <small className="tg-diag">{this.state.error.slice(0, 200)}</small>
        </div>
      </div>
    );
  }
}
