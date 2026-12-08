/** Kiki's garage panel: decorate the jeep with golden acorns. The jeep stays in view beside it. */
import { useState } from 'react';
import { useGame } from '../../systems/store';
import { JEEP_PARTS, JEEP_SLOTS, type JeepPart, type JeepSlot } from '../../data/jeepParts';
import { buyJeepPart, equipJeepPart, jeepStyleOf } from '../../systems/jeepStyle';
import { useT } from '../../i18n/useT';
import { audio, type SfxName } from '../audio/audioEngine';
import { KikiPortrait } from './Portraits';
import { sparkleBurst } from './sparkleBurst';

const HORN_SFX: Record<string, SfxName> = { 'horn-tin': 'horn', 'horn-duck': 'hornDuck', 'horn-tune': 'hornTune', 'horn-moo': 'hornMoo' };
const TAB_ICON: Record<JeepSlot, string> = { paint: '🎨', deco: '🌸', horn: '📯', flag: '🚩' };

function PartArt({ part }: { part: JeepPart }) {
  if (part.slot === 'paint')
    return (
      <svg viewBox="0 0 60 60">
        {/* a little jeep in this colour */}
        <rect x="8" y="24" width="44" height="16" rx="5" fill={part.color} />
        <rect x="30" y="17" width="18" height="9" rx="3" fill={part.color} />
        <path d="M16 24 L18 12 M44 24 L42 12 M18 12 L42 12" stroke="#ffffff" strokeWidth="3" fill="none" strokeLinecap="round" />
        <circle cx="18" cy="42" r="7" fill="#2b2b33" />
        <circle cx="42" cy="42" r="7" fill="#2b2b33" />
        <circle cx="18" cy="42" r="3" fill="#f4f4f6" />
        <circle cx="42" cy="42" r="3" fill="#f4f4f6" />
      </svg>
    );
  if (part.slot === 'flag') {
    const stripes =
      part.id === 'flag-rainbow' ? ['#ff5a5a', '#ffd23f', '#7be07a', '#4aa8ff'] : part.id === 'flag-checker' ? null : [part.id === 'flag-blue' ? '#4aa8ff' : part.id === 'flag-star' ? '#ffd23f' : '#ff7fb0'];
    return (
      <svg viewBox="0 0 60 60">
        <rect x="14" y="8" width="3" height="46" rx="1.5" fill="#6b6680" />
        {stripes
          ? stripes.map((c, i) => <rect key={c} x="17" y={10 + (i * 24) / stripes.length} width="30" height={24 / stripes.length + 0.5} fill={c} />)
          : [0, 1, 2, 3, 4, 5, 6, 7].map((i) => <rect key={i} x={17 + (i % 4) * 7.5} y={i < 4 ? 10 : 22} width="7.5" height="12" fill={(i + Math.floor(i / 4)) % 2 ? '#ffffff' : '#2b2b33'} />)}
        {part.id === 'flag-star' && <path d="m32 13 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8Z" fill="#ffffff" />}
      </svg>
    );
  }
  return (
    <div className="garage-emoji" style={{ background: part.color + '33' }}>
      {part.icon}
    </div>
  );
}

export function GaragePanel({ onClose }: { onClose: () => void }) {
  const save = useGame((s) => s.save);
  const t = useT().garage;
  const [tab, setTab] = useState<JeepSlot>('paint');
  const style = jeepStyleOf(save);
  const acorns = save.acorns ?? 0;
  const parts = JEEP_PARTS.filter((p) => p.slot === tab);

  const hear = (id: string) => audio.sfx(HORN_SFX[id] ?? 'horn');

  return (
    <div className="garage-panel panel">
      <div className="garage-head">
        <div className="shop-kiki">
          <KikiPortrait />
        </div>
        <div>
          <h2>{t.title}</h2>
          <div className="shop-pouch">
            <span className="acorn" aria-hidden />
            {t.pouch}: <b>{acorns}</b>
          </div>
        </div>
      </div>
      <p className="garage-hello">{t.hello}</p>
      <div className="garage-tabs">
        {JEEP_SLOTS.map((s) => (
          <button
            key={s}
            className={'garage-tab' + (s === tab ? ' on' : '')}
            onClick={() => {
              audio.sfx('click');
              setTab(s);
            }}
          >
            <span aria-hidden>{TAB_ICON[s]}</span> {t.tabs[s]}
          </button>
        ))}
      </div>
      <div className="garage-grid">
        {parts.map((part) => {
          const owned = style.owned.includes(part.id);
          const on = style[part.slot] === part.id;
          const short = part.price - acorns;
          return (
            <div key={part.id} className={'shop-item garage-item' + (on ? ' wearing' : '')}>
              <div className="art">
                <PartArt part={part} />
              </div>
              <div className="name">{t.items[part.id]}</div>
              {part.slot === 'horn' && (
                <button className="garage-listen" onClick={() => hear(part.id)}>
                  🔊 {t.listen}
                </button>
              )}
              {!owned && (
                <button
                  className={'btn shop-btn' + (short > 0 ? ' disabled' : ' yellow')}
                  disabled={short > 0}
                  onClick={(e) => {
                    if (buyJeepPart(part.id)) {
                      audio.sfx('star', { pitch: 1.1 });
                      if (part.slot === 'horn') window.setTimeout(() => hear(part.id), 250);
                      sparkleBurst(e.clientX, e.clientY, [part.color, '#ffffff', '#ffe27a']);
                    }
                  }}
                >
                  {short > 0 ? (
                    t.need(short)
                  ) : (
                    <>
                      {t.buy} <span className="acorn" aria-hidden /> {part.price}
                    </>
                  )}
                </button>
              )}
              {owned && !on && (
                <button
                  className="btn shop-btn teal"
                  onClick={() => {
                    equipJeepPart(part.id);
                    if (part.slot === 'horn') hear(part.id);
                    else audio.sfx('pop');
                  }}
                >
                  {t.use}
                </button>
              )}
              {owned && on && <span className="garage-on">{t.using}</span>}
            </div>
          );
        })}
      </div>
      <button className="btn big yellow" onClick={onClose}>
        {t.done}
      </button>
    </div>
  );
}
