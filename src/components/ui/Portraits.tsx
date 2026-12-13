/** Character portraits for the dialogue system. Anet uses her 3D render; the others are hand-authored SVG. */
import { useState } from 'react';
import type { DialogueLine } from '../../systems/store';
import { DragonPortrait, DuckPortrait } from './StickerArt';

const ANET_AVATAR = `${import.meta.env.BASE_URL}portraits/anet.webp`;

/** Anet's avatar: the 3D render (public/portraits/anet.webp), with the SVG drawing as a fallback. */
export function AnettPortrait() {
  const [failed, setFailed] = useState(false);
  if (failed) return <AnettPortraitSVG />;
  return <img className="portrait-img" src={ANET_AVATAR} alt="Anet" draggable={false} onError={() => setFailed(true)} />;
}

export const SPEAKERS: Record<DialogueLine['speaker'], { name: string; color: string }> = {
  anett: { name: 'Anet', color: '#d9661f' },
  lumi: { name: 'Lumi the Fairy', color: '#7b5cff' },
  pip: { name: 'Pip the Rabbit', color: '#2f8ad8' },
  olli: { name: 'Olli the Owl', color: '#9a6b4a' },
  koko: { name: 'Koko the Chef', color: '#b8692f' },
  kiki: { name: 'Kiki the Squirrel', color: '#d9772b' },
  duck: { name: 'Mama Duck', color: '#3a9ec7' },
  dragon: { name: 'Drako the Baby Dragon', color: '#7b5cff' },
  kusut: { name: 'Greg', color: '#7a3fb8' },
  bruno: { name: 'Mr Bruno Bear', color: '#b0452e' },
  koro: { name: 'Grandpa Koro', color: '#3f8f3a' },
  tita: { name: 'Tita the Hedgehog', color: '#c06a2a' },
  rio: { name: 'Coach Rio', color: '#d9661f' },
  mochi: { name: 'MC Mochi', color: '#e0458f' },
  dara: { name: 'Dara the Deer', color: '#3f8f3a' },
  opal: { name: 'Opal the Axolotl', color: '#d0458f' },
  sena: { name: 'Mr Sena the Fox', color: '#c0563f' },
};

/** Pak Sena: the racecourse's fox starter in a red tailcoat and a tall top hat with a rainbow band. */
export function SenaPortrait() {
  return (
    <svg viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#fde8d8" />
      <path d="M14 100 C16 80 30 74 50 74 C70 74 84 80 86 100Z" fill="#c0392b" />
      <path d="M42 74 L50 90 L58 74Z" fill="#ffffff" />
      <path d="M46 80 L50 84 L54 80 L50 77Z" fill="#ffd23f" />
      <path d="M22 30 L30 52 L40 40Z" fill="#ee8a3c" />
      <path d="M78 30 L70 52 L60 40Z" fill="#ee8a3c" />
      <path d="M26 35 L31 48 L37 41Z" fill="#3a241a" />
      <path d="M74 35 L69 48 L63 41Z" fill="#3a241a" />
      <path d="M24 46 C26 66 40 76 50 78 C60 76 74 66 76 46 C70 38 30 38 24 46Z" fill="#ee8a3c" />
      <path d="M34 62 C40 74 60 74 66 62 C60 66 40 66 34 62Z" fill="#fff2e0" />
      <path d="M50 58 C42 62 38 70 50 76 C62 70 58 62 50 58Z" fill="#fff2e0" />
      <circle cx="40" cy="52" r="3.6" fill="#2a1c18" />
      <circle cx="60" cy="52" r="3.6" fill="#2a1c18" />
      <circle cx="41.2" cy="50.8" r="1.2" fill="#fff" />
      <circle cx="61.2" cy="50.8" r="1.2" fill="#fff" />
      <ellipse cx="50" cy="63" rx="3.4" ry="2.4" fill="#2a1c18" />
      <path d="M45 68 Q50 72 55 68" stroke="#3a241a" strokeWidth="2" fill="none" strokeLinecap="round" />
      <rect x="31" y="34" width="38" height="5" rx="2" fill="#2a2238" />
      <rect x="37" y="8" width="26" height="28" rx="2" fill="#2a2238" />
      <rect x="37" y="27" width="26" height="2.2" fill="#ff6f91" />
      <rect x="37" y="29.2" width="26" height="2.2" fill="#ffd23f" />
      <rect x="37" y="31.4" width="26" height="2.2" fill="#4aa8ff" />
    </svg>
  );
}

/** Kak Dara: a friendly young deer with little antlers, a daisy crown and a leaf-green scarf. */
export function DaraPortrait() {
  return (
    <svg viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#e4f6d8" />
      <path d="M14 100 C16 82 30 76 50 76 C70 76 84 82 86 100Z" fill="#4fae6a" />
      <path d="M38 78 Q50 88 62 78 L60 84 Q50 92 40 84Z" fill="#2f7a3a" />
      <path d="M36 26 L30 10 M33 18 L24 14 M64 26 L70 10 M67 18 L76 14" stroke="#8a5a33" strokeWidth="3.4" strokeLinecap="round" fill="none" />
      <ellipse cx="24" cy="40" rx="11" ry="6" fill="#c98a52" transform="rotate(-25 24 40)" />
      <ellipse cx="76" cy="40" rx="11" ry="6" fill="#c98a52" transform="rotate(25 76 40)" />
      <ellipse cx="24" cy="40" rx="6" ry="3" fill="#f2c4a0" transform="rotate(-25 24 40)" />
      <ellipse cx="76" cy="40" rx="6" ry="3" fill="#f2c4a0" transform="rotate(25 76 40)" />
      <ellipse cx="50" cy="52" rx="23" ry="25" fill="#c98a52" />
      <ellipse cx="50" cy="64" rx="13" ry="10" fill="#f6dcc0" />
      <circle cx="40" cy="38" r="2.2" fill="#fff4e0" />
      <circle cx="58" cy="34" r="1.8" fill="#fff4e0" />
      <circle cx="41" cy="50" r="3.8" fill="#2a1c18" />
      <circle cx="59" cy="50" r="3.8" fill="#2a1c18" />
      <circle cx="42.3" cy="48.7" r="1.3" fill="#fff" />
      <circle cx="60.3" cy="48.7" r="1.3" fill="#fff" />
      <ellipse cx="50" cy="60" rx="3.6" ry="2.6" fill="#3a241a" />
      <path d="M44 66 Q50 71 56 66" stroke="#3a241a" strokeWidth="2" fill="none" strokeLinecap="round" />
      <ellipse cx="33" cy="60" rx="4.2" ry="2.4" fill="#ff9f8f" opacity="0.7" />
      <ellipse cx="67" cy="60" rx="4.2" ry="2.4" fill="#ff9f8f" opacity="0.7" />
      {[30, 40, 50, 60, 70].map((x, i) => (
        <g key={x} transform={`translate(${x} ${30 - Math.abs(i - 2) * 1.5})`}>
          {[0, 72, 144, 216, 288].map((a) => (
            <ellipse key={a} cx="0" cy="-3" rx="1.8" ry="3" fill="#ffffff" transform={`rotate(${a})`} />
          ))}
          <circle r="1.8" fill="#ffd23f" />
        </g>
      ))}
    </svg>
  );
}

/** Kak Opal: a pink axolotl with feathery gills and a glowing crystal on her head, keeper of the secret grotto. */
export function OpalPortrait() {
  return (
    <svg viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#2a2458" />
      {[12, 30, 76, 88, 20, 64].map((x, i) => (
        <circle key={i} cx={x} cy={[18, 10, 14, 30, 70, 8][i]} r={[1.6, 1.2, 1.8, 1.2, 1.4, 1][i]} fill="#9ff3ff" opacity="0.8" />
      ))}
      <path d="M14 100 C16 82 30 76 50 76 C70 76 84 82 86 100Z" fill="#ff9fc8" />
      <path d="M30 84 Q50 92 70 84" stroke="#ff7ab0" strokeWidth="3" fill="none" />
      {[-1, 1].map((s) => (
        <g key={s} fill="#ff6fae">
          <ellipse cx={50 + s * 33} cy="38" rx="9" ry="4" transform={`rotate(${s * -30} ${50 + s * 33} 38)`} />
          <ellipse cx={50 + s * 36} cy="50" rx="9" ry="4" />
          <ellipse cx={50 + s * 33} cy="62" rx="9" ry="4" transform={`rotate(${s * 30} ${50 + s * 33} 62)`} />
        </g>
      ))}
      <ellipse cx="50" cy="52" rx="28" ry="24" fill="#ffc4dd" />
      <ellipse cx="50" cy="62" rx="16" ry="9" fill="#ffe0ec" />
      <path d="M44 24 L50 12 L56 24 L50 30Z" fill="#7ff0ff" stroke="#c9fbff" strokeWidth="1.2" />
      <circle cx="38" cy="50" r="4.4" fill="#2a1c28" />
      <circle cx="62" cy="50" r="4.4" fill="#2a1c28" />
      <circle cx="39.5" cy="48.4" r="1.5" fill="#fff" />
      <circle cx="63.5" cy="48.4" r="1.5" fill="#fff" />
      <path d="M42 62 Q50 68 58 62" stroke="#a23a6a" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <ellipse cx="30" cy="60" rx="4.4" ry="2.4" fill="#ff7ab0" opacity="0.7" />
      <ellipse cx="70" cy="60" rx="4.4" ry="2.4" fill="#ff7ab0" opacity="0.7" />
    </svg>
  );
}

/** MC Mochi: a soft marshmallow-white bunny with a pink-and-white striped top hat and a lollipop microphone. */
export function MochiPortrait() {
  return (
    <svg viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#ffe3f2" />
      <path d="M14 100 C16 82 30 76 50 76 C70 76 84 82 86 100Z" fill="#ff6fae" />
      <path d="M44 76 L50 86 L56 76Z" fill="#ffffff" />
      <ellipse cx="36" cy="24" rx="7" ry="18" fill="#fff8f2" transform="rotate(-12 36 24)" />
      <ellipse cx="64" cy="24" rx="7" ry="18" fill="#fff8f2" transform="rotate(12 64 24)" />
      <ellipse cx="36" cy="24" rx="3.5" ry="12" fill="#ffc4e1" transform="rotate(-12 36 24)" />
      <ellipse cx="64" cy="24" rx="3.5" ry="12" fill="#ffc4e1" transform="rotate(12 64 24)" />
      <circle cx="50" cy="54" r="25" fill="#fff8f2" />
      <circle cx="41" cy="51" r="3.6" fill="#2a1c18" />
      <circle cx="59" cy="51" r="3.6" fill="#2a1c18" />
      <circle cx="42.2" cy="49.8" r="1.2" fill="#fff" />
      <circle cx="60.2" cy="49.8" r="1.2" fill="#fff" />
      <ellipse cx="50" cy="60" rx="3.4" ry="2.4" fill="#ff8fb3" />
      <path d="M43 65 Q50 72 57 65" stroke="#2a1c18" strokeWidth="2" fill="none" strokeLinecap="round" />
      <ellipse cx="33" cy="61" rx="4.5" ry="2.6" fill="#ff9fc4" opacity="0.8" />
      <ellipse cx="67" cy="61" rx="4.5" ry="2.6" fill="#ff9fc4" opacity="0.8" />
      <rect x="36" y="27" width="28" height="4" rx="2" fill="#e0458f" />
      <rect x="40" y="10" width="20" height="18" rx="2" fill="#ffffff" />
      <rect x="44" y="10" width="4" height="18" fill="#ff6fae" />
      <rect x="52" y="10" width="4" height="18" fill="#ff6fae" />
      <line x1="80" y1="96" x2="80" y2="70" stroke="#ffffff" strokeWidth="3" />
      <circle cx="80" cy="64" r="8" fill="#ffcf3a" />
      <path d="M74 64 Q80 58 86 64 Q80 70 74 64" fill="#ff6fae" />
    </svg>
  );
}

/** Grandpa Koro: an old green frog fisherman with a straw hat and round glasses. */
export function KoroPortrait() {
  return (
    <svg viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#d8f0ff" />
      <path d="M14 100 C16 82 30 76 50 76 C70 76 84 82 86 100Z" fill="#4aa8ff" />
      <ellipse cx="50" cy="58" rx="30" ry="22" fill="#7fcf5a" />
      <circle cx="35" cy="38" r="11" fill="#7fcf5a" />
      <circle cx="65" cy="38" r="11" fill="#7fcf5a" />
      <circle cx="35" cy="38" r="6.5" fill="#fff" />
      <circle cx="65" cy="38" r="6.5" fill="#fff" />
      <circle cx="36" cy="39" r="3.4" fill="#2a1c18" />
      <circle cx="64" cy="39" r="3.4" fill="#2a1c18" />
      <circle cx="35" cy="38" r="8.5" fill="none" stroke="#6b4428" strokeWidth="1.8" />
      <circle cx="65" cy="38" r="8.5" fill="none" stroke="#6b4428" strokeWidth="1.8" />
      <path d="M43.5 38 H56.5" stroke="#6b4428" strokeWidth="1.8" />
      <ellipse cx="50" cy="64" rx="18" ry="9" fill="#e6f7b0" />
      <path d="M38 60 Q50 70 62 60" stroke="#2a1c18" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <ellipse cx="28" cy="58" rx="4" ry="2.4" fill="#ff9e8f" opacity="0.6" />
      <ellipse cx="72" cy="58" rx="4" ry="2.4" fill="#ff9e8f" opacity="0.6" />
      <ellipse cx="50" cy="24" rx="34" ry="5" fill="#e8c46a" />
      <path d="M34 24 Q36 8 50 8 Q64 8 66 24Z" fill="#e8c46a" />
      <rect x="35" y="18" width="30" height="4" fill="#d9442e" />
    </svg>
  );
}

/** Tita the hedgehog: brown spines, a pink sun hat and a butterfly net. */
export function TitaPortrait() {
  return (
    <svg viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#fff3d6" />
      {Array.from({ length: 11 }, (_, k) => {
        const a = Math.PI + (k / 10) * Math.PI;
        const x = 50 + Math.cos(a) * 34;
        const y = 54 + Math.sin(a) * 30;
        return <path key={k} d={`M${50 + Math.cos(a - 0.2) * 22} ${54 + Math.sin(a - 0.2) * 20} L${x} ${y} L${50 + Math.cos(a + 0.2) * 22} ${54 + Math.sin(a + 0.2) * 20}Z`} fill="#8a6a52" />;
      })}
      <path d="M16 100 C18 84 32 78 50 78 C68 78 82 84 84 100Z" fill="#ffd23f" />
      <circle cx="50" cy="56" r="24" fill="#8a6a52" />
      <ellipse cx="50" cy="62" rx="18" ry="16" fill="#f0d4b4" />
      <ellipse cx="50" cy="66" rx="4" ry="3" fill="#2a1c18" />
      <circle cx="42" cy="56" r="3.2" fill="#2a1c18" />
      <circle cx="58" cy="56" r="3.2" fill="#2a1c18" />
      <circle cx="43" cy="55" r="1.1" fill="#fff" />
      <circle cx="59" cy="55" r="1.1" fill="#fff" />
      <path d="M44 71 Q50 75 56 71" stroke="#2a1c18" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <ellipse cx="36" cy="64" rx="3.6" ry="2.2" fill="#ff9e8f" opacity="0.7" />
      <ellipse cx="64" cy="64" rx="3.6" ry="2.2" fill="#ff9e8f" opacity="0.7" />
      <ellipse cx="50" cy="34" rx="28" ry="5" fill="#ff8fb3" />
      <path d="M36 34 Q38 20 50 20 Q62 20 64 34Z" fill="#ff8fb3" />
      <circle cx="62" cy="27" r="3.5" fill="#ffd23f" />
      <line x1="82" y1="96" x2="88" y2="38" stroke="#c8a25a" strokeWidth="3" />
      <circle cx="88" cy="30" r="9" fill="#c9f0ff" stroke="#fff" strokeWidth="2" opacity="0.85" />
    </svg>
  );
}

/** Coach Rio: an orange fox with a red sweatband and a yellow whistle. */
export function RioPortrait() {
  return (
    <svg viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#e2f6e4" />
      <path d="M14 100 C16 82 30 76 50 76 C70 76 84 82 86 100Z" fill="#2fbf8f" />
      <path d="M26 20 L36 44 L20 42Z" fill="#ee8a3c" />
      <path d="M74 20 L64 44 L80 42Z" fill="#ee8a3c" />
      <path d="M28 26 L34 40 L25 39Z" fill="#fff2e0" />
      <path d="M72 26 L66 40 L75 39Z" fill="#fff2e0" />
      <circle cx="50" cy="52" r="25" fill="#ee8a3c" />
      <path d="M30 56 Q50 90 70 56 Q60 62 50 62 Q40 62 30 56Z" fill="#fff2e0" />
      <ellipse cx="50" cy="66" rx="4.2" ry="3.2" fill="#2a1c18" />
      <circle cx="41" cy="50" r="3.4" fill="#2a1c18" />
      <circle cx="59" cy="50" r="3.4" fill="#2a1c18" />
      <circle cx="42" cy="49" r="1.1" fill="#fff" />
      <circle cx="60" cy="49" r="1.1" fill="#fff" />
      <path d="M44 72 Q50 77 56 72" stroke="#2a1c18" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <rect x="25" y="34" width="50" height="7" rx="3.5" fill="#ff5a6e" />
      <line x1="50" y1="77" x2="58" y2="88" stroke="#3b3b44" strokeWidth="1.5" />
      <rect x="55" y="86" width="9" height="5" rx="2" fill="#ffd23f" />
    </svg>
  );
}

/** Greg: a round, fuzzy purple monster with little yellow horns and big eyes (cheeky, not scary). */
export function KusutPortrait({ happy = false }: { happy?: boolean }) {
  return (
    <svg viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#efe4ff" />
      <path d="M30 30 L26 12 L38 26Z M70 30 L74 12 L62 26Z" fill="#ffd23f" stroke="#c99a10" strokeWidth="1.5" />
      <path d="M50 18 C28 18 14 34 14 56 C14 78 30 92 50 92 C70 92 86 78 86 56 C86 34 72 18 50 18Z" fill="#9a6be0" />
      <path d="M16 50 l-6 -3 l5 6 M84 50 l6 -3 l-5 6 M22 34 l-5 -6 l8 3 M78 34 l5 -6 l-8 3 M50 18 l-2 -6 l5 5" stroke="#9a6be0" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="38" cy="50" rx="10" ry="12" fill="#fff" />
      <ellipse cx="62" cy="50" rx="10" ry="12" fill="#fff" />
      <circle cx="40" cy="52" r="5.5" fill="#2b1b3a" />
      <circle cx="60" cy="52" r="5.5" fill="#2b1b3a" />
      <circle cx="42" cy="50" r="1.8" fill="#fff" />
      <circle cx="62" cy="50" r="1.8" fill="#fff" />
      {happy ? (
        <>
          <path d="M28 36 Q38 32 46 37 M54 37 Q62 32 72 36" stroke="#4b2a7a" strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M36 70 Q50 82 64 70" stroke="#4b2a7a" strokeWidth="4" fill="#ff8fb3" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path d="M28 34 L46 40 M72 34 L54 40" stroke="#4b2a7a" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M38 75 Q50 67 62 75" stroke="#4b2a7a" strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d="M44 72 L46 77 L48 72Z" fill="#fff" />
        </>
      )}
      <circle cx="28" cy="64" r="5" fill="#ff9fc8" opacity="0.6" />
      <circle cx="72" cy="64" r="5" fill="#ff9fc8" opacity="0.6" />
    </svg>
  );
}

/** Pak Bruno the bear, the festival host: top hat, bow tie and a microphone. */
export function BrunoPortrait() {
  return (
    <svg viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#fff1c9" />
      {/* red jacket and white shirt */}
      <path d="M14 100 C16 82 30 74 50 74 C70 74 84 82 86 100Z" fill="#d9442e" />
      <path d="M40 74 L50 92 L60 74Z" fill="#ffffff" />
      <path d="M42 78 L50 82 L42 86Z M58 78 L50 82 L58 86Z" fill="#ffd23f" />
      <circle cx="50" cy="82" r="2.6" fill="#e0a800" />
      {/* head */}
      <circle cx="30" cy="34" r="10" fill="#8a5a3a" />
      <circle cx="70" cy="34" r="10" fill="#8a5a3a" />
      <circle cx="30" cy="34" r="5" fill="#d9a77a" />
      <circle cx="70" cy="34" r="5" fill="#d9a77a" />
      <circle cx="50" cy="50" r="25" fill="#8a5a3a" />
      <ellipse cx="50" cy="60" rx="13" ry="10" fill="#e6c49a" />
      <ellipse cx="50" cy="54" rx="5" ry="3.6" fill="#2a160c" />
      <path d="M43 62 Q50 68 57 62" stroke="#2a160c" strokeWidth="2" fill="none" strokeLinecap="round" />
      <circle cx="40" cy="46" r="3.6" fill="#2a160c" />
      <circle cx="60" cy="46" r="3.6" fill="#2a160c" />
      <circle cx="41.2" cy="44.8" r="1.2" fill="#fff" />
      <circle cx="61.2" cy="44.8" r="1.2" fill="#fff" />
      <ellipse cx="32" cy="56" rx="4" ry="2.4" fill="#ff9e8f" opacity="0.6" />
      <ellipse cx="68" cy="56" rx="4" ry="2.4" fill="#ff9e8f" opacity="0.6" />
      {/* top hat */}
      <rect x="30" y="24" width="40" height="5" rx="2.5" fill="#2b2b33" />
      <rect x="37" y="4" width="26" height="22" rx="3" fill="#2b2b33" />
      <rect x="37" y="19" width="26" height="4" fill="#d9442e" />
      {/* microphone */}
      <rect x="76" y="66" width="5" height="22" rx="2.5" fill="#6b6680" transform="rotate(-20 78 77)" />
      <circle cx="82" cy="63" r="6" fill="#3b3b44" />
    </svg>
  );
}

/** Kiki the squirrel shopkeeper: orange fur, big fluffy tail, holding an acorn. */
export function KikiPortrait() {
  return (
    <svg viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#e8f6dc" />
      <path d="M70 100 C96 86 98 46 80 30 C70 22 60 30 66 42 C74 56 70 80 56 100Z" fill="#e08a3c" />
      <path d="M74 92 C90 80 90 52 80 40" stroke="#f3b87a" strokeWidth="5" fill="none" strokeLinecap="round" />
      <ellipse cx="44" cy="88" rx="22" ry="18" fill="#e08a3c" />
      <ellipse cx="44" cy="90" rx="12" ry="11" fill="#fbe2c2" />
      <circle cx="44" cy="54" r="22" fill="#e08a3c" />
      <path d="M26 40 L24 22 L36 34Z M62 40 L64 22 L52 34Z" fill="#e08a3c" />
      <path d="M28 37 L27 27 L34 34Z M60 37 L61 27 L54 34Z" fill="#ffb3a7" />
      <ellipse cx="44" cy="62" rx="12" ry="9" fill="#fbe2c2" />
      <circle cx="36" cy="52" r="4" fill="#2a160c" />
      <circle cx="52" cy="52" r="4" fill="#2a160c" />
      <circle cx="37.3" cy="50.7" r="1.3" fill="#fff" />
      <circle cx="53.3" cy="50.7" r="1.3" fill="#fff" />
      <ellipse cx="44" cy="59" rx="3" ry="2.2" fill="#6b3a26" />
      <path d="M39 64 Q44 68 49 64" stroke="#6b3a26" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <ellipse cx="30" cy="60" rx="4" ry="2.5" fill="#ff9e8f" opacity="0.7" />
      <ellipse cx="58" cy="60" rx="4" ry="2.5" fill="#ff9e8f" opacity="0.7" />
      <ellipse cx="44" cy="80" rx="7" ry="8" fill="#c8862c" />
      <path d="M37 76 Q44 70 51 76 L51 78 Q44 74 37 78Z" fill="#7a4a22" />
    </svg>
  );
}

/** Koko the gingerbread chef: cookie face with icing details and a tall chef's hat. */
export function KokoPortrait() {
  return (
    <svg viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#ffe1ef" />
      <circle cx="18" cy="20" r="2.4" fill="#ff8fbf" />
      <circle cx="84" cy="30" r="2" fill="#5ab8ff" />
      <circle cx="80" cy="82" r="2.4" fill="#ffd23f" />
      {/* body + arms */}
      <path d="M22 100 Q24 76 50 74 Q76 76 78 100Z" fill="#b8692f" />
      <path d="M30 88 Q35 84 40 88 Q45 92 50 88 Q55 84 60 88 Q65 92 70 88" stroke="#fffaf2" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <circle cx="50" cy="94" r="3" fill="#ff5fa2" />
      {/* head */}
      <circle cx="50" cy="54" r="24" fill="#b8692f" />
      <path d="M30 46 Q32 34 42 31" stroke="#c98a4e" strokeWidth="3" fill="none" opacity="0.6" />
      {/* chef hat */}
      <rect x="33" y="24" width="34" height="9" rx="3" fill="#ffffff" />
      <circle cx="40" cy="18" r="9" fill="#ffffff" />
      <circle cx="52" cy="13" r="10" fill="#ffffff" />
      <circle cx="62" cy="19" r="8" fill="#ffffff" />
      {/* face */}
      <path d="M39 45 Q42 43 45 45 M55 45 Q58 43 61 45" stroke="#fffaf2" strokeWidth="2" fill="none" strokeLinecap="round" />
      <circle cx="42" cy="52" r="3.6" fill="#2a160c" />
      <circle cx="58" cy="52" r="3.6" fill="#2a160c" />
      <circle cx="43.2" cy="50.8" r="1.2" fill="#fff" />
      <circle cx="59.2" cy="50.8" r="1.2" fill="#fff" />
      <ellipse cx="35" cy="60" rx="4" ry="2.6" fill="#ff8a9e" opacity="0.8" />
      <ellipse cx="65" cy="60" rx="4" ry="2.6" fill="#ff8a9e" opacity="0.8" />
      <path d="M42 62 Q50 69 58 62" stroke="#fffaf2" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}

function AnettPortraitSVG() {
  return (
    <svg viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#ffe8c8" />
      {/* long dark hair behind */}
      <path d="M18 46 Q16 16 50 14 Q84 16 82 46 Q86 78 80 100 L20 100 Q14 78 18 46Z" fill="#1f1714" />
      {/* striped T-shirt + mustard pinafore with straps and clips */}
      <path d="M12 100 Q16 82 50 80 Q84 82 88 100Z" fill="#fbf8f0" />
      <path d="M14 94 Q50 86 86 94 L87 98 Q50 90 13 98Z M18 87 Q50 80 82 87 L84 91 Q50 84 16 91Z" fill="#f6c33c" />
      <path d="M34 86 L36 100 L64 100 L66 86 Q50 90 34 86Z" fill="#c98b2c" />
      <rect x="31" y="80" width="6" height="12" rx="2" fill="#c98b2c" />
      <rect x="63" y="80" width="6" height="12" rx="2" fill="#c98b2c" />
      <circle cx="35" cy="90" r="2.2" fill="#d8d8de" />
      <circle cx="65" cy="90" r="2.2" fill="#d8d8de" />
      {/* backpack shoulder straps */}
      <rect x="24" y="82" width="6" height="18" rx="2" fill="#7f7a70" />
      <rect x="70" y="82" width="6" height="18" rx="2" fill="#7f7a70" />
      {/* face */}
      <ellipse cx="50" cy="52" rx="24" ry="26" fill="#f9dcc6" />
      {/* centre-part hair framing the face */}
      <path d="M50 16 Q24 18 22 50 Q24 70 28 78 Q26 54 34 36 Q42 24 50 22Z" fill="#1f1714" />
      <path d="M50 16 Q76 18 78 50 Q76 70 72 78 Q74 54 66 36 Q58 24 50 22Z" fill="#1f1714" />
      <path d="M50 16 L50 24" stroke="#5a4033" strokeWidth="1.2" />
      <path d="M30 30 Q38 20 48 19" stroke="#6b5040" strokeWidth="2" fill="none" opacity="0.7" />
      {/* brows, big dark-brown eyes */}
      <path d="M33 41 Q39 38 45 40 M55 40 Q61 38 67 41" stroke="#3b2a22" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <ellipse cx="40" cy="52" rx="6.6" ry="7.4" fill="#fff" />
      <ellipse cx="60" cy="52" rx="6.6" ry="7.4" fill="#fff" />
      <circle cx="40.4" cy="53" r="5.4" fill="#5c341a" />
      <circle cx="60.4" cy="53" r="5.4" fill="#5c341a" />
      <circle cx="40.4" cy="53.6" r="3.4" fill="#9a6238" opacity="0.6" />
      <circle cx="60.4" cy="53.6" r="3.4" fill="#9a6238" opacity="0.6" />
      <circle cx="40.4" cy="53" r="2.4" fill="#140804" />
      <circle cx="60.4" cy="53" r="2.4" fill="#140804" />
      <circle cx="38.6" cy="50.6" r="1.6" fill="#fff" />
      <circle cx="58.6" cy="50.6" r="1.6" fill="#fff" />
      <path d="M33 49 Q40 43 47 49 M53 49 Q60 43 67 49" stroke="#160f0c" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M33 49 L30.5 46.5 M67 49 L69.5 46.5" stroke="#160f0c" strokeWidth="1.5" strokeLinecap="round" />
      <ellipse cx="32" cy="62" rx="4.6" ry="2.8" fill="#ff9b8f" opacity="0.45" />
      <ellipse cx="68" cy="62" rx="4.6" ry="2.8" fill="#ff9b8f" opacity="0.45" />
      <ellipse cx="50" cy="61" rx="2.2" ry="1.6" fill="#efc2a6" />
      <path d="M44 67 Q50 71.5 56 67" stroke="#d2706f" strokeWidth="2.2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function LumiPortrait() {
  return (
    <svg viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#e9e1ff" />
      <path d="M10 60 Q0 30 26 40 Q34 52 30 62 Z" fill="#c8f4ff" opacity="0.8" />
      <path d="M90 60 Q100 30 74 40 Q66 52 70 62 Z" fill="#c8f4ff" opacity="0.8" />
      <path d="M22 100 Q30 76 50 76 Q70 76 78 100 Z" fill="#b8a2ff" />
      <circle cx="50" cy="20" r="11" fill="#ffa9d2" />
      <ellipse cx="50" cy="50" rx="24" ry="24" fill="#fde3d5" />
      <path d="M26 50 Q24 24 50 24 Q76 24 74 50 Q70 34 50 33 Q30 34 26 50" fill="#ffa9d2" />
      <path d="M46 12 L50 4 L54 12 L50 15 Z" fill="#ffe066" />
      <ellipse cx="41" cy="51" rx="4" ry="5" fill="#2a1840" />
      <ellipse cx="59" cy="51" rx="4" ry="5" fill="#2a1840" />
      <circle cx="42.5" cy="49" r="1.4" fill="#fff" />
      <circle cx="60.5" cy="49" r="1.4" fill="#fff" />
      <ellipse cx="33" cy="59" rx="4" ry="2.4" fill="#ff9fbf" opacity="0.6" />
      <ellipse cx="67" cy="59" rx="4" ry="2.4" fill="#ff9fbf" opacity="0.6" />
      <path d="M44 62 Q50 67 56 62" stroke="#b4485c" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function PipPortrait() {
  return (
    <svg viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#d8efff" />
      <ellipse cx="38" cy="22" rx="8" ry="22" fill="#e8cfb2" />
      <ellipse cx="62" cy="22" rx="8" ry="22" fill="#e8cfb2" />
      <ellipse cx="38" cy="24" rx="4" ry="16" fill="#ffc3cf" />
      <ellipse cx="62" cy="24" rx="4" ry="16" fill="#ffc3cf" />
      <ellipse cx="50" cy="96" rx="34" ry="22" fill="#e8cfb2" />
      <path d="M26 82 Q50 92 74 82 L74 88 Q50 98 26 88 Z" fill="#5aa8ff" />
      <ellipse cx="50" cy="58" rx="26" ry="24" fill="#e8cfb2" />
      <ellipse cx="50" cy="66" rx="13" ry="10" fill="#fbf1e4" />
      <ellipse cx="40" cy="54" rx="4.5" ry="5.5" fill="#2b1b14" />
      <ellipse cx="60" cy="54" rx="4.5" ry="5.5" fill="#2b1b14" />
      <circle cx="41.5" cy="52" r="1.5" fill="#fff" />
      <circle cx="61.5" cy="52" r="1.5" fill="#fff" />
      <ellipse cx="50" cy="62" rx="3.4" ry="2.6" fill="#ff8fa8" />
      <path d="M45 67 Q50 71 55 67" stroke="#8a5a40" strokeWidth="2" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function OlliPortrait() {
  return (
    <svg viewBox="0 0 100 100">
      <rect width="100" height="100" fill="#e1f5d6" />
      <path d="M26 30 L30 14 L38 26 Z" fill="#86593b" />
      <path d="M74 30 L70 14 L62 26 Z" fill="#86593b" />
      <ellipse cx="50" cy="96" rx="34" ry="26" fill="#9a6b4a" />
      <ellipse cx="50" cy="96" rx="22" ry="20" fill="#f1dcc0" />
      <ellipse cx="50" cy="50" rx="30" ry="27" fill="#9a6b4a" />
      <circle cx="38" cy="48" r="12" fill="#f1dcc0" />
      <circle cx="62" cy="48" r="12" fill="#f1dcc0" />
      <circle cx="38" cy="48" r="7" fill="#fff" />
      <circle cx="62" cy="48" r="7" fill="#fff" />
      <circle cx="38.5" cy="48.5" r="4.6" fill="#3a2414" />
      <circle cx="62.5" cy="48.5" r="4.6" fill="#3a2414" />
      <circle cx="40" cy="46.5" r="1.5" fill="#fff" />
      <circle cx="64" cy="46.5" r="1.5" fill="#fff" />
      <circle cx="38" cy="48" r="11" fill="none" stroke="#c79a3b" strokeWidth="2" />
      <circle cx="62" cy="48" r="11" fill="none" stroke="#c79a3b" strokeWidth="2" />
      <path d="M49 48 L51 48" stroke="#c79a3b" strokeWidth="2" />
      <path d="M46 58 L54 58 L50 66 Z" fill="#f5a742" />
    </svg>
  );
}

export function Portrait({ speaker }: { speaker: DialogueLine['speaker'] }) {
  switch (speaker) {
    case 'anett':
      return <AnettPortrait />;
    case 'lumi':
      return <LumiPortrait />;
    case 'pip':
      return <PipPortrait />;
    case 'olli':
      return <OlliPortrait />;
    case 'koko':
      return <KokoPortrait />;
    case 'kiki':
      return <KikiPortrait />;
    case 'duck':
      return <DuckPortrait />;
    case 'dragon':
      return <DragonPortrait />;
    case 'kusut':
      return <KusutPortrait />;
    case 'bruno':
      return <BrunoPortrait />;
    case 'koro':
      return <KoroPortrait />;
    case 'tita':
      return <TitaPortrait />;
    case 'rio':
      return <RioPortrait />;
    case 'mochi':
      return <MochiPortrait />;
    case 'dara':
      return <DaraPortrait />;
    case 'opal':
      return <OpalPortrait />;
    case 'sena':
      return <SenaPortrait />;
  }
}
