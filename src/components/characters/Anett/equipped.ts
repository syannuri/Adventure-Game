import { createContext, useContext } from 'react';
import { useGame } from '../../../systems/store';

/**
 * What a rendered Anet is wearing. The player's own Anet reads the save; a friend's Anet (online
 * play) is wrapped in this context with the friend's outfit instead.
 */
export const EquippedContext = createContext<Record<string, string> | null>(null);

export function useEquipped(): Record<string, string> {
  const override = useContext(EquippedContext);
  const own = useGame((s) => s.save.equipped);
  return override ?? own;
}
