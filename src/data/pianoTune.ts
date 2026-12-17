/** The living-room piano's tune (a traditional twinkle-star melody): semitones above C5 and beats. */
export const TUNE: [number, number][] = (() => {
  const a: [number, number][] = [[0, 1], [0, 1], [7, 1], [7, 1], [9, 1], [9, 1], [7, 2], [5, 1], [5, 1], [4, 1], [4, 1], [2, 1], [2, 1], [0, 2]];
  const b: [number, number][] = [[7, 1], [7, 1], [5, 1], [5, 1], [4, 1], [4, 1], [2, 2]];
  return [...a, ...b, ...b, ...a, [-12, 2]];
})();
const r = (a: [number, number][], n: number) => Array.from({ length: n }, () => a).flat();
/**
 * The songs on the piano: all traditional or long public-domain tunes (folk melodies, and a bit of
 * Beethoven), kept within the panel's keys. Each note is [semitones above C5, beats].
 */
export const SONGS: { id: 'twinkle' | 'lamb' | 'joy' | 'row'; icon: string; notes: [number, number][] }[] = [
  { id: 'twinkle', icon: '⭐', notes: TUNE },
  {
    id: 'lamb',
    icon: '🐑',
    notes: [
      [4, 1], [2, 1], [0, 1], [2, 1], [4, 1], [4, 1], [4, 2],
      [2, 1], [2, 1], [2, 2], [4, 1], [7, 1], [7, 2],
      [4, 1], [2, 1], [0, 1], [2, 1], [4, 1], [4, 1], [4, 1], [4, 1],
      [2, 1], [2, 1], [4, 1], [2, 1], [0, 3],
    ],
  },
  {
    id: 'joy',
    icon: '🎉',
    notes: [
      [4, 1], [4, 1], [5, 1], [7, 1], [7, 1], [5, 1], [4, 1], [2, 1], [0, 1], [0, 1], [2, 1], [4, 1], [4, 1.5], [2, 0.5], [2, 2],
      [4, 1], [4, 1], [5, 1], [7, 1], [7, 1], [5, 1], [4, 1], [2, 1], [0, 1], [0, 1], [2, 1], [4, 1], [2, 1.5], [0, 0.5], [0, 2],
    ],
  },
  {
    id: 'row',
    icon: '🛶',
    notes: [
      [0, 1.5], [0, 1.5], [0, 1], [2, 0.5], [4, 1.5],
      [4, 1], [2, 0.5], [4, 1], [5, 0.5], [7, 3],
      ...r([[12, 0.5]], 3), ...r([[7, 0.5]], 3), ...r([[4, 0.5]], 3), ...r([[0, 0.5]], 3),
      [7, 1], [5, 0.5], [4, 1], [2, 0.5], [0, 3],
    ],
  },
];
/** one beat, in seconds */
export const BEAT = 0.42;

/** the piano's keys, left to right: a low C, then C D E F G A B C (semitones above C5), each a colour */
export const PIANO_KEYS: { semi: number; name: string; color: string }[] = [
  { semi: -12, name: 'do', color: '#c3a6ff' },
  { semi: 0, name: 'do', color: '#ff6b6b' },
  { semi: 2, name: 're', color: '#ff9f43' },
  { semi: 4, name: 'mi', color: '#ffd34d' },
  { semi: 5, name: 'fa', color: '#69db7c' },
  { semi: 7, name: 'sol', color: '#4dabf7' },
  { semi: 9, name: 'la', color: '#845ef7' },
  { semi: 11, name: 'si', color: '#f783ac' },
  { semi: 12, name: 'do', color: '#ff6b6b' },
];
