/** The jeep's look from Kiki's garage: read it, buy parts with acorns, put them on. */
import { useGame } from './store';
import { writeSave } from './save';
import { DEFAULT_JEEP, JEEP_PARTS, partById, type JeepStyle } from '../data/jeepParts';

const FREE = JEEP_PARTS.filter((p) => p.price === 0).map((p) => p.id);

export function jeepStyleOf(save: { jeepStyle?: Partial<JeepStyle> }): JeepStyle {
  const s = save.jeepStyle ?? {};
  return {
    paint: s.paint ?? DEFAULT_JEEP.paint,
    deco: s.deco ?? DEFAULT_JEEP.deco,
    horn: s.horn ?? DEFAULT_JEEP.horn,
    flag: s.flag ?? DEFAULT_JEEP.flag,
    owned: [...new Set([...FREE, ...(s.owned ?? [])])],
  };
}

function store(style: JeepStyle, acorns?: number) {
  const g = useGame.getState();
  const save = { ...g.save, jeepStyle: style, ...(acorns !== undefined ? { acorns } : {}) };
  writeSave(save);
  useGame.setState({ save });
}

/** buy a part (and put it on straight away); false if it is owned already or there are not enough acorns */
export function buyJeepPart(id: string) {
  const part = partById(id);
  const g = useGame.getState();
  const style = jeepStyleOf(g.save);
  const acorns = g.save.acorns ?? 0;
  if (!part || style.owned.includes(id) || acorns < part.price) return false;
  store({ ...style, owned: [...style.owned, id], [part.slot]: id }, acorns - part.price);
  return true;
}

export function equipJeepPart(id: string) {
  const part = partById(id);
  const style = jeepStyleOf(useGame.getState().save);
  if (!part || !style.owned.includes(id)) return;
  store({ ...style, [part.slot]: id });
}
