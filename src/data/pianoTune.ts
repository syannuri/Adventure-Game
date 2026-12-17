/** The living-room piano's tune (a traditional twinkle-star melody): semitones above C5 and beats. */
export const TUNE: [number, number][] = (() => {
  const a: [number, number][] = [[0, 1], [0, 1], [7, 1], [7, 1], [9, 1], [9, 1], [7, 2], [5, 1], [5, 1], [4, 1], [4, 1], [2, 1], [2, 1], [0, 2]];
  const b: [number, number][] = [[7, 1], [7, 1], [5, 1], [5, 1], [4, 1], [4, 1], [2, 2]];
  return [...a, ...b, ...b, ...a, [-12, 2]];
})();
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
