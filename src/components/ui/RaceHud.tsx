/** Leaf race overlay: the 3-2-1 countdown, then time, bubbles and a little race track bar. */
import { useRaceHud } from '../../systems/raceHud';
import { useMatchHud } from '../../systems/matchHud';
import { useT } from '../../i18n/useT';

export function RaceHud() {
  const hud = useRaceHud((s) => s.hud);
  const t = useT().race;
  const inMatch = useMatchHud((s) => !!s.hud);
  if (!hud) return null;
  if (hud.phase === 'count')
    return (
      <div className="race-count passthrough">
        {hud.count > 0 ? hud.count : t.go}
        {hud.friends && hud.count > 3 && <small className="race-ready">{t.getReady}</small>}
      </div>
    );
  if (hud.simple)
    return (
      <div className="race-box passthrough">
        <div className="race-line">{hud.simple}</div>
      </div>
    );
  if (hud.rope) {
    const r = hud.rope;
    return (
      <div className="race-box rope-box passthrough">
        <div className="race-line">
          ➰ {r.n} / {r.goal} · {'❤️'.repeat(Math.max(0, r.hearts))}
          {'🤍'.repeat(Math.max(0, 3 - r.hearts))}
        </div>
        <div className="rope-others">
          {r.others.map((o, i) => (
            <span key={i} className={o.hearts > 0 ? '' : 'out'}>
              {o.icon} {o.hearts > 0 ? '❤️'.repeat(o.hearts) : '💤'}
            </span>
          ))}
        </div>
      </div>
    );
  }
  const ahead = hud.me >= hud.duck;
  return (
    <div className={inMatch ? 'race-box low passthrough' : 'race-box passthrough'}>
      <div className="race-line">
        ⏱ {hud.time} {t.sec} · {hud.countIcon ?? '🫧'} {hud.n} / {hud.total}
        {hud.place && <> · {hud.place}</>}
      </div>
      <div className="race-track">
        <span className="race-flag">🏁</span>
        {hud.rivals ? (
          hud.rivals.map((r, i) => (
            <span key={i} className="race-duck" style={{ left: `${r.p * 100}%` }}>
              {r.icon}
            </span>
          ))
        ) : (
          <span className="race-duck" style={{ left: `${hud.duck * 100}%` }}>
            {hud.rivalIcon ?? (inMatch ? '👾' : '🦆')}
          </span>
        )}
        <span className="race-leaf" style={{ left: `${hud.me * 100}%` }}>
          {hud.meIcon ?? '🍃'}
        </span>
      </div>
      <div className={ahead ? 'race-ahead' : 'race-behind'}>{ahead ? t.ahead : hud.behindText ? hud.behindText : hud.friends ? t.behindFriend : inMatch || hud.kusut ? t.behindKusut : t.behind}</div>
    </div>
  );
}
