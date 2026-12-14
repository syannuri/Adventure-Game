/** Caring for Kilau at her stable: brush, carrot, braid, ribbon and saddle-cloth colours. Kilau stays in view beside it. */
import { useGame } from '../../systems/store';
import { useT } from '../../i18n/useT';
import { audio } from '../audio/audioEngine';
import { sparkleBurst } from './sparkleBurst';
import { CARE_KINDS, CLOTHS, doCare, kilauStyleOf, RIBBONS, setStyle, startLead, useKilauCare, type CareKind } from '../gameplay/sidequests/horse/KilauCare';

const ICON: Record<CareKind, string> = { brush: '🪮', feed: '🥕', braid: '🎀', bath: '🫧' };

export function KilauPanel({ onClose }: { onClose: () => void }) {
  const save = useGame((s) => s.save);
  const busy = useKilauCare((s) => s.busy);
  const t = useT().kilauCare;
  const style = kilauStyleOf(save);
  const cared = save.kilauCared ?? [];
  return (
    <div className="garage-panel kilau-panel panel">
      <div className="garage-head">
        <div className="kilau-face" aria-hidden>
          🦄
        </div>
        <div>
          <h2>{t.title}</h2>
          <div className="kilau-hearts" aria-label={t.hearts}>
            {CARE_KINDS.map((k) => (
              <span key={k} className={cared.includes(k) ? 'on' : ''}>
                {cared.includes(k) ? '💖' : '🤍'}
              </span>
            ))}
          </div>
        </div>
      </div>
      <p className="garage-hello">{busy ? t.busy[busy] : t.hello}</p>
      <div className="kilau-acts">
        {CARE_KINDS.map((k) => (
          <button
            key={k}
            className={'kilau-act' + (busy === k ? ' on' : '')}
            disabled={!!busy}
            onClick={(e) => {
              doCare(k);
              sparkleBurst(e.clientX, e.clientY, ['#ff8fc8', '#ffffff', '#ffe27a']);
            }}
          >
            <span className="kilau-act-icon" aria-hidden>
              {ICON[k]}
            </span>
            {k === 'braid' && style.braid ? t.unbraid : t[k]}
          </button>
        ))}
      </div>
      <button
        className="kilau-act kilau-walk"
        disabled={!!busy}
        onClick={() => {
          audio.sfx('click');
          startLead();
          onClose();
        }}
      >
        <span className="kilau-act-icon" aria-hidden>
          🌼
        </span>
        {t.walk}
      </button>
      <h3 className="kilau-sub">🎀 {t.ribbon}</h3>
      <div className="kilau-swatches">
        {RIBBONS.map((c) => (
          <button
            key={c}
            className={'kilau-swatch' + (style.ribbon === c ? ' on' : '')}
            style={{ background: c }}
            aria-label={c}
            onClick={() => setStyle({ ribbon: c })}
          />
        ))}
      </div>
      <h3 className="kilau-sub">🐴 {t.cloth}</h3>
      <div className="kilau-swatches">
        {CLOTHS.map((c) => (
          <button
            key={c}
            className={'kilau-swatch cloth' + (style.cloth === c ? ' on' : '')}
            style={{ background: c }}
            aria-label={c}
            onClick={() => setStyle({ cloth: c })}
          />
        ))}
      </div>
      <button
        className="btn big yellow"
        onClick={() => {
          audio.sfx('click');
          onClose();
        }}
      >
        {t.done}
      </button>
    </div>
  );
}
