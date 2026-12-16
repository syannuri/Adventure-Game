/** The names, icons and short descriptions of the Enchanted Forest's places (for the signposts and the map). */
import { useGame } from '../../../systems/store';
import { PLACE_POS, type PlaceId } from './layout';

interface PlaceText {
  icon: string;
  color: string;
  id: [string, string];
  en: [string, string];
}

export const PLACE_TEXT: Record<PlaceId, PlaceText> = {
  heart: { icon: '🧚', color: '#b8a2ff', id: ['Tengah Hutan', 'Rumah peri Lumi, tempat semua jalan bertemu.'], en: ['Forest Heart', 'Where Lumi the fairy lives and all the paths meet.'] },
  shop: { icon: '🐿️', color: '#ffb36b', id: ['Toko Kiki', 'Tukar biji ek dengan barang lucu di toko Kiki.'], en: ["Kiki's Shop", 'Trade acorns for fun things at Kiki the squirrel’s stall.'] },
  garden: { icon: '🌻', color: '#ffd23f', id: ['Kebun Ajaib', 'Tanam dan siram tanaman ajaib.'], en: ['Magic Garden', 'Plant and water the magic plants.'] },
  pond: { icon: '🪷', color: '#7fd0e0', id: ['Kolam Teratai', 'Kolam bebek dengan air terjun dan daun teratai.'], en: ['Lotus Pond', 'The duck pond, with a waterfall and lily pads.'] },
  treehouse: { icon: '🏠', color: '#e0625a', id: ['Rumah Pohon', 'Bangun rumah pohon di pohon ek besar.'], en: ['Tree House', 'Build a tree house in the big oak.'] },
  garage: { icon: '🚙', color: '#5ab8ff', id: ['Garasi Jeep', 'Jeep Anet menunggu di sini.'], en: ['Jeep Garage', "Anet's jeep waits here."] },
  picnic: { icon: '🧺', color: '#ff8fb3', id: ['Tempat Piknik', 'Tikar piknik di bawah pepohonan.'], en: ['Picnic Spot', 'A picnic blanket under the trees.'] },
  party: { icon: '🎉', color: '#ff9f43', id: ['Lapangan Pesta', 'Main Lompat Tali Raksasa bersama Pak Bruno.'], en: ['Party Field', 'Play the Giant Spinning Rope with Mr Bruno.'] },
  wild: { icon: '🌿', color: '#6fbf55', id: ['Taman Rimba', 'Taman besar dengan tiga permainan hutan.'], en: ['Wildwood Park', 'A big park with three forest games.'] },
  lake: { icon: '🎣', color: '#4aa8ff', id: ['Telaga Pakis', 'Memancing bersama Kakek Koro.'], en: ['Fern Lake', 'Go fishing with Grandpa Koro.'] },
  bugs: { icon: '🦋', color: '#a6e07a', id: ['Padang Kupu-Kupu', 'Tangkap serangga bersama Tita.'], en: ['Butterfly Meadow', 'Catch bugs with Tita.'] },
  roots: { icon: '🏃', color: '#c08a56', id: ['Lari Akar', 'Lintasan rintangan di atas lumpur.'], en: ['Root Run', 'An obstacle course over the mud.'] },
  giant: { icon: '🌲', color: '#2f9a4a', id: ['Pohon Raksasa', 'Panjat pohon tertinggi di hutan!'], en: ['Giant Tree', 'Climb the tallest tree in the forest!'] },
  valley: { icon: '🎪', color: '#ff6f91', id: ['Lembah Ceria', 'Festival hutan dengan banyak permainan.'], en: ['Happy Valley', 'The forest festival, full of games.'] },
  circuit: { icon: '🏁', color: '#8a6040', id: ['Sirkuit Lumpur', 'Balapan jeep melawan Si Kusut.'], en: ['Mud Circuit', 'Race your jeep against Si Kusut.'] },
  racecourse: { icon: '🏇', color: '#ff7ac8', id: ['Pacuan Kuda Pelangi', 'Lomba kuda bersama Kilau.'], en: ['Rainbow Horse Race', 'Race the horses with Kilau.'] },
  stable: { icon: '🦄', color: '#c0563f', id: ['Kandang Kilau', 'Rumah Kilau si unicorn putih.'], en: ["Kilau's Stable", 'Home of Kilau, the white unicorn.'] },
  bath: { icon: '🛁', color: '#8fe6ff', id: ['Pemandian Kilau', 'Mandikan Kilau di sungai kecil.'], en: ["Kilau's Bath", 'Give Kilau a bath in the brook.'] },
  apples: { icon: '🍎', color: '#ff5a4e', id: ['Padang Bunga Apel', 'Petik apel bersama Kilau.'], en: ['Apple Meadow', 'Pick apples with Kilau.'] },
  agility: { icon: '🎯', color: '#ffcf3f', id: ['Lomba Ketangkasan', 'Liuk-liuk di antara tiang bersama Kilau.'], en: ['Agility Course', 'Weave through the poles with Kilau.'] },
  camp: { icon: '🏕️', color: '#ff7a2f', id: ['Bumi Perkemahan', 'Tenda, api unggun, dan marshmallow.'], en: ['Campground', 'Tents, a campfire and marshmallows.'] },
  canoe: { icon: '🛶', color: '#3fb7e0', id: ['Kolam Kano', 'Dayung kano bersama Kwek si bebek.'], en: ['Canoe Pond', 'Paddle the canoe with Kwek the duckling.'] },
  hill: { icon: '🔭', color: '#8fcf62', id: ['Bukit Teropong', 'Lihat bintang dari puncak bukit.'], en: ['Telescope Hill', 'Watch the stars from the hilltop.'] },
  home: { icon: '🏡', color: '#e0605e', id: ['Rumah Anet', 'Rumah besar Anet: duduk, tidur, mandi, dan ganti baju.'], en: ["Anet's House", "Anet's big house: sit, sleep, bathe and change clothes."] },
  lowlake: { icon: '🌊', color: '#5fc8e8', id: ['Telaga Bawah', 'Ujung Sungai Jeram, tujuan lomba kano.'], en: ['Lower Lake', 'The end of the rapids river and the canoe run.'] },
};

const lang = () => (useGame.getState().save.settings.language === 'en' ? 'en' : 'id');
export const placeName = (id: PlaceId) => PLACE_TEXT[id][lang()][0];
export const placeDesc = (id: PlaceId) => PLACE_TEXT[id][lang()][1];

export const FOREST_PLACES = (Object.keys(PLACE_POS) as PlaceId[]).map((id) => ({
  id,
  x: PLACE_POS[id].x,
  z: PLACE_POS[id].z,
  icon: PLACE_TEXT[id].icon,
  color: PLACE_TEXT[id].color,
  name: () => placeName(id),
  desc: () => placeDesc(id),
}));
