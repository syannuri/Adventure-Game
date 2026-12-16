/** At the bathroom mirror: pick a ribbon (pita) and a hair clip (jepit). Anet and her reflection stay in view beside it. */
import { useGame } from '../../systems/store';
import { writeSave } from '../../systems/save';
import { useT } from '../../i18n/useT';
import { audio } from '../audio/audioEngine';
import { sparkleBurst } from './sparkleBurst';
import { HAIR_BOWS, HAIR_CLIPS, type HairBow } from '../../data/hairPieces';
import { house } from '../worlds/EnchantedForest/houseState';

function BowArt({ bow }: { bow: HairBow }) {
  return (
    <svg viewBox="0 0 60 60">
      <defs>
        <pattern id={`dots-${bow.id}`} width="9" height="9" patternUnits="userSpaceOnUse">
          <rect width="9" height="9" fill={bow.color} />
          <circle cx="4.5" cy="4.5" r="2" fill="#ffffff" />
        </pattern>
      </defs>
      <path d="M27 31 L18 50 L23 48 L25 53 L30 34 Z M33 31 L42 50 L37 48 L35 53 L30 34 Z" fill={bow.tail} />
      <path d="M30 28 C20 14 6 16 7 28 C8 40 22 40 30 30 Z M30 28 C40 14 54 16 53 28 C52 40 38 40 30 30 Z" fill={bow.dots ? `url(#dots-${bow.id})` : bow.color} stroke={bow.tail} strokeWidth="1.5" />
      <ellipse cx="30" cy="29" rx="5.5" ry="6.5" fill={bow.tail} />
    </svg>
  );
}

function wear(slot: 'hairBow' | 'hairClip', id: string | null) {
  const s = useGame.getState().save;
  const equipped = { ...s.equipped };
  if (id) equipped[slot] = id;
  else delete equipped[slot];
  const save = { ...s, equipped };
  writeSave(save);
  useGame.setState({ save });
  // a proud little twirl at the mirror to show it off
  if (id && house.act === 'comb') house.t = Math.floor(house.t / 9) * 9 + 7.3;
}

export function HairPanel({ onClose }: { onClose: () => void }) {
  const equipped = useGame((s) => s.save.equipped);
  const t = useT().home.hair;
  const pick = (slot: 'hairBow' | 'hairClip', id: string | null, colors: string[], e: React.MouseEvent) => {
    wear(slot, id);
    if (id) {
      audio.sfx('star', { pitch: 1.5 });
      sparkleBurst(e.clientX, e.clientY, [...colors, '#ffffff', '#ffe27a']);
    } else audio.sfx('pop');
  };
  const none = (slot: 'hairBow' | 'hairClip') => (
    <button className={'shop-item garage-item hair-item' + (!equipped[slot] ? ' wearing' : '')} onClick={(e) => pick(slot, null, [], e)}>
      <div className="art">
        <div className="garage-emoji hair-none">✖</div>
      </div>
      <div className="name">{t.none}</div>
    </button>
  );
  return (
    <div className="garage-panel hair-panel panel">
      <div className="garage-head">
        <div className="kilau-face" aria-hidden>
          🪞
        </div>
        <div>
          <h2>{t.title}</h2>
        </div>
      </div>
      <p className="garage-hello">{t.hello}</p>
      <h3 className="hair-sec">🎀 {t.bows}</h3>
      <div className="garage-grid hair-grid">
        {none('hairBow')}
        {HAIR_BOWS.map((b) => (
          <button key={b.id} className={'shop-item garage-item hair-item' + (equipped.hairBow === b.id ? ' wearing' : '')} onClick={(e) => pick('hairBow', b.id, [b.color, b.tail], e)}>
            <div className="art">
              <BowArt bow={b} />
            </div>
            <div className="name">{t.items[b.id]}</div>
          </button>
        ))}
      </div>
      <h3 className="hair-sec">✨ {t.clips}</h3>
      <div className="garage-grid hair-grid">
        {none('hairClip')}
        {HAIR_CLIPS.map((c) => (
          <button key={c.id} className={'shop-item garage-item hair-item' + (equipped.hairClip === c.id ? ' wearing' : '')} onClick={(e) => pick('hairClip', c.id, [c.color], e)}>
            <div className="art">
              <div className="garage-emoji" style={{ background: c.color + '44' }}>
                {c.icon}
              </div>
            </div>
            <div className="name">{t.items[c.id]}</div>
          </button>
        ))}
      </div>
      <button className="btn big yellow" onClick={onClose}>
        {t.done}
      </button>
    </div>
  );
}
