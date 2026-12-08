/** Pak Bruno's Festival Passport: a stamp for each festival game, and the way on stage. */
import { useGame } from '../../systems/store';
import { ceremonyReady, ceremonyRequest, DAY_STAMPS, dayStampsDone, STAMPS } from '../../systems/festivalStamps';
import { useT } from '../../i18n/useT';
import { audio } from '../audio/audioEngine';
import { BrunoPortrait } from './Portraits';

export function PassportPanel({ onClose }: { onClose: () => void }) {
  const save = useGame((s) => s.save);
  const t = useT().bruno;
  const n = dayStampsDone(save);
  const ready = ceremonyReady(save);
  return (
    <div className="modal-bg" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal panel passport-modal">
        <div className="shop-head">
          <div className="shop-kiki">
            <BrunoPortrait />
          </div>
          <div>
            <h2>{t.passport}</h2>
            <div className="passport-count">{t.stampCount(n, DAY_STAMPS)}</div>
          </div>
        </div>
        {save.festChamp && <div className="passport-champ">{t.champBadge}</div>}
        <div className="passport-grid">
          {STAMPS.map((st) => {
            const done = st.done(save);
            const info = t.stamps[st.id];
            return (
              <div key={st.id} className={'passport-stamp' + (done ? ' done' : '') + (st.bonus ? ' bonus' : '')}>
                <div className="passport-ring">
                  <span className="passport-icon" aria-hidden>
                    {st.icon}
                  </span>
                  {done && <span className="passport-ink">{t.stamped}</span>}
                </div>
                <div className="name">{info.name}</div>
                {st.bonus && <div className="passport-bonus">{t.bonus}</div>}
                {!done && <div className="passport-hint">{info.hint}</div>}
              </div>
            );
          })}
        </div>
        {ready ? (
          <button
            className="btn big pink passport-go"
            onClick={() => {
              audio.sfx('achievement');
              ceremonyRequest.at = performance.now();
              onClose();
            }}
          >
            🎤 {t.goStage}
          </button>
        ) : (
          <button className="btn big yellow" onClick={onClose}>
            {t.close}
          </button>
        )}
      </div>
    </div>
  );
}
