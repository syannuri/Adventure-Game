# Anet: The Magical Adventure

A 3D adventure game for children aged 5–10, built with **React + TypeScript + Three.js (React Three Fiber)**.
It runs in the browser on computers, tablets and phones.

<p align="center">
  <img src="docs/screenshots/menu.jpg" alt="The home screen: Anet on the meadow with the five world islands floating in 3D" width="100%">
</p>

Anet is a seven-year-old girl who finds a magical map in her grandmother's treasure box. The map leads to five
secret lands. Each land has a mission, friendly creatures, puzzles and a Magic Star. Collect all five stars to open
the legendary Crystal Castle.

> **Languages:** Bahasa Indonesia (default) and English. Switch with the **ID / EN** button on the main menu or in Settings.
>
> **Current status: World 1 (Enchanted Forest), World 2 (Candy Village) and World 3 (Crystal Cave) are playable.**
> Worlds 4–5 are shown on the map as "Coming soon". See [Status](#status) for what's done, what's a placeholder and what's next.

---

## Screenshots

| | |
| --- | --- |
| ![The Magic Map](docs/screenshots/worldmap.jpg) **The Magic Map**: five worlds; three are playable now. | ![Lumi's glade](docs/screenshots/glade.jpg) **Enchanted Forest**: Anet waves in Lumi's glade. |
| ![Talking to Lumi](docs/screenshots/dialogue.jpg) **Meeting Lumi**: speech bubbles with portraits and simple, friendly language. | ![Magic garden](docs/screenshots/garden.jpg) **Magic garden**: plant, water and grow a sunflower, a berry bush and a rainbow flower. |
| ![Tree house](docs/screenshots/treehouse.jpg) **Tree house**: built step by step with twigs and acorns, with a ladder, lights and a swing. | ![Leaf race](docs/screenshots/race.jpg) **Leaf race**: ride a big leaf down the stream and pop the bubbles. |
| ![Rainbow](docs/screenshots/rainbow.jpg) **After the rain**: find the seven colours to make the rainbow bright. | ![Picnic](docs/screenshots/picnic.jpg) **Picnic**: give every friend their favourite food. |
| ![Greg](docs/screenshots/grumble.jpg) **Greg's Great Forest Match**: tug of war against the cheeky monster. | ![Night forest](docs/screenshots/night.jpg) **Night forest**: fireflies and lanterns for Lumi's Light Party. |
| ![Candy Village](docs/screenshots/candy.jpg) **World 2: Candy Village**: Koko's cupcake bakery and the chocolate river. | ![Crystal Cave](docs/screenshots/cave.jpg) **World 3: Crystal Cave**: the Heart Crystal shines again. |

<p align="center">
  <img src="docs/screenshots/phone.jpg" alt="Playing on a phone with the touch controls" width="260"><br>
  <em>On a phone: virtual joystick, jump, action and emote buttons, and a compact HUD.</em>
</p>

## Play online

**https://syannuri.github.io/Adventure-Game/**

Every push to `main` builds the game and publishes it to the `gh-pages` branch (`.github/workflows/deploy.yml`).
If the site does not appear, enable it once: repository **Settings → Pages → Source: Deploy from a branch →
`gh-pages` / `(root)`**.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build on http://localhost:4173
```

Requirements: Node 18+ (developed on Node 22). Runs in any modern browser with WebGL 2.

## Controls

| Action | Keyboard / mouse | Touch (phone / tablet) |
| --- | --- | --- |
| Move | WASD or arrow keys | Virtual joystick (bottom left) |
| Run | Hold Shift, or press R to switch running on/off | Push the joystick further: a little = walk, far = run (the ring turns orange) |
| Jump | Space | Jump button |
| Talk / interact | E (or Enter) | Action button (pulses when something is nearby) |
| Look around | Drag with the mouse, wheel to zoom | Drag anywhere on the screen, pinch to zoom |
| Camera back behind the hero | C | 🎥 button |
| Wave / dance | F / G | 👋 / ♪ buttons |
| Next dialogue line | Space, E, Enter or click | Tap the speech bubble |
| Pause | Esc or P, or the pause button | Pause button |

## World 1 – Enchanted Forest

**Mission:** help Lumi the fairy find her lost magic wand.

1. Follow the glowing path stones to Lumi in the middle of the forest and talk to her.
2. Find the **5 Wishing Stars**. They're hidden on top of giant mushrooms (jump from one to the next), on tall
   tree stumps, by the duck pond, in the flower meadow and on the stepping rocks. Pip the rabbit gives hints.
3. When all five are found, a cinematic shows a beam of light near the waterfall. The wand is there, locked
   in magic vines.
4. **Colour flower puzzle:** touch the three magic flowers to change their colour (red → yellow → blue) until
   each matches the gem above it on the old stone. Matching flowers glow; when all three match, the vines melt away.
5. Pick up the wand (Anet carries it in her hand) and bring it back to Lumi.
6. Finale: the forest sparkles, Anet celebrates and the **Level Complete** screen awards the Magic Star.

Optional extras: 22 golden acorns, 3 hidden treasure chests (Olli the owl gives hints), and achievements.

### More to do in the Enchanted Forest

The forest is full of side activities. All of them are optional, and most give golden acorns and a badge.

**Side quest – hide-and-seek with Pip's little brothers:**
- Talk to Pip and he asks for help: three little bunnies (pink, green and yellow scarves) are hiding behind a bush, in
  the fallen log and behind the giant lantern tree.
- The closer Anet gets, the louder and faster they giggle, and their ears peek out. Pip gives a hint for the next one.
- Each found bunny hops out and follows Anet in a line. Bring all three back to Pip for the *Bunny Buddy* badge.
- A small 🐰 chip beside the counters shows "Pip's little brothers n / 3".

**Party Field: the Giant Spinning Rope (party game):**
- A path south of the glade leads to a round, sandy field with flags. Pak Bruno hosts the forest party games there.
- A long, soft rainbow rope sweeps round and round just above the sand from a mushroom post in the middle. Anet and
  three animals (bunny, bear, frog) stand in the ring and jump when it comes. Every rope cleared counts one jump.
- The rope gets a little faster each turn. A bump costs a heart (three hearts) and just gives a small hop backwards.
  The animals trip now and then; when their hearts are gone they sit at the edge and cheer.
- Jump 20 times for the *Rope Jumper* badge and 5 acorns (first time). The best score is saved.

**Taman Rimba (Wildwood Park): three forest games in a new clearing:**
- A trail leaves the owl's path and runs west through the hills, under a leafy arch, into a big sunny clearing.
- *Fern Lake (Telaga Pakis), fishing with Grandpa Koro the frog:* walk to the end of the pier and cast. The float
  bobs, gives a few tiny nibbles, then goes under with a big splash and a "!" — press quickly to pull the fish in.
  Too soon and it swims off, too late and it gets away. Eight forest fish (Leaf Fish, Moss Carp, Acorn Crab, Mushroom
  Fish, Rainbow Trout, Blossom Puffer, Moon Fish and the glowing Firefly Fish, which bites more at night) fill the fish
  album with the biggest of each. A new kind gives acorns; the full album gives the *Master Angler* badge.
- *Butterfly Meadow, bug catching with Tita the hedgehog:* butterflies, ladybirds, dragonflies and beetles flutter from
  flower to flower. With Tita's net, catch 8 bugs in 75 seconds (walk up and press the button; running at them makes
  them fly off). Every bug goes in the bug album and flies free again. Winning gives the *Bug Catcher* badge.
- *The Root Run, an obstacle course with Coach Rio the fox:* stumps that get higher, a bouncy mushroom up to a tall
  stump (a checkpoint), a log beam and stepping stones over a mud pit. Falling in is just a "splash!" back to the last
  deck. The clock runs to the finish arch; the best time is saved with a medal (🥇 25 s, 🥈 40 s). The first finish
  gives the *Root Runner* badge.

**The Giant Tree (Pohon Raksasa): a climbing race up the oldest tree in the forest.** Walk north from Taman Rimba,
past the Root Run, into a mossy clearing. A huge tree rises 35 m there, with bunting round it, a crowd of forest
animals cheering and birds circling its crown. Touch the green stump button: Kak Dara the deer starts the race
after a 3-2-1 countdown. Pads spiral round the trunk from balcony to balcony, and every floor has its own trick:

1. *Mushroom Steps*: a warm-up.
2. *Bouncy Mushrooms*: purple mushrooms throw you high.
3. *Crumbly Leaves*: they fall a moment after you land, then come back.
4. *Spider Webs*: springy webs bounce you up, but dodge the little spiders bobbing on their threads.
5. *Spinning Branches*: jump over the leafy branches sweeping each pad.
6. *Rolling Acorns*: jump over the acorns and pine cones rolling across.
7. *Flying Leaves*: leaves carried by butterflies bob up and down, so time your jumps.
8. *Root Swing*: jump to catch a swinging root rope; it carries you across the gap to the next pad.

- Five climbers race at once: you; the hero you are not playing (Greg or Anet); Bibo the bunny; Fino the fox; and
  Lompi the frog.
- The animals slip back to a balcony now and then. The HUD shows your place.
- The balcony flags save your place, and a fall only takes you back to the last one.
- Ring the golden bell on the deck under the crown to finish. A dandelion floats you back down.
- Score: 100 per floor, 25 per red berry (24 in all), a time bonus of 800 − 4 × seconds, and 200 for a climb with
  no bumps and no falls.
- Stars: ★ for reaching the top, ★★ from 1400 points, ★★★ from 1900. The best climb and place are saved for each hero.
- Badges: *Treetop*, *Treetop Champion* (first place), *Berry Picker* (all 24 berries) and *Night Star*.
- **Night Race (Lomba Malam):** start the race in the night forest. Lanterns glow on the balconies, fireflies
  replace the berries, the obstacles move about a third faster and the animals climb harder. Winning the night
  race gives the *Night Star* badge. Night records are saved apart from day records.
- **Champion board:** a wooden board at the foot of the tree shows the best score, stars and place of Anet and
  Greg (and their night records, too).
- The Candy Tower and the Giant Tree share the same climbing engine (`src/components/gameplay/climb/ClimbTower.tsx`).

**Mud Circuit (jeep race):** a long earth loop (about 250 m, nearly twice the old one) in its own clearing south
of the jeep road, through a tyre arch. Greg races Anet over two laps through six flag gates. On the way round:
- **Turbo pads:** glowing blue chevrons on the road shoot the jeep forward for a moment, with sparks.
- **Mud puddles** (three) slow the jeep, make it slip and spray mud; **earth jumps** and a **big earth hill**.
- **Creek jump:** a ramp ends at a creek across the road. Hit it fast (the turbo pad just before helps) to fly
  over; too slow and the jeep splashes down and wades across. Three **golden rings** float over the jump:
  catch all six in one race (both laps) for the *Ring Jumper* badge (+3 acorns).
- **Hollow log:** the road runs through a giant hollow log lit by glowing mushrooms and fireflies.
- **Bumpy roots:** a stretch of tree roots across the road that bounces the jeep.
- **Cone slalom:** orange cones across the road get knocked flying (they pop back up a little later).
- **Hairpin:** a tight U-turn marked with red chevron boards.

**Rainbow Racecourse (Pacuan Kuda Pelangi): a horse race on Kilau, Anet's own white unicorn.** A lane leaves
the forest north of the stream, through the hills, to a big grassy clearing with an oval sand racecourse
(about 180 m round): white rails, red-and-white furlong poles, flowery hedges across the turf, a rainbow arch
over the chequered finish line with a winning post and a judges' box, a grandstand with a striped roof, flags,
bunting and a crowd of forest animals who clap and jump when the horses gallop past, a live standings board,
flower beds and a fountain in the infield, and a parade ring where the other horses walk before a race.
- **Kilau** waits in front of her red stable (hay bales, a water trough, a bucket of carrots, a weathervane):
  a pearly white unicorn with a spiral golden horn, a pastel rainbow mane and tail, golden hooves, fluffy socks,
  a star on her flank and a pink saddle. Touch her to climb on and ride her anywhere in the forest: push to
  trot, push further or hold run to gallop, jump to leap. Hoof beats, a happy whinny and sparkles follow her.
- **Pak Sena** the fox starter (top hat, red tailcoat, flag) starts the races: two laps against five animal
  riders in racing silks on their own horses (Cinnamon, Midnight, Cocoa, Cloud, Honey). Everyone starts in the
  stalls of the starting gate; the padded doors spring open on "Go!" and the gate rolls off into the infield.
- **Hedges:** Kilau always hops over, but press jump just before a hedge for a *perfect jump* and a burst of
  speed; without it she slows down. **Rainbow horseshoes** float over the turf for a sprint. The other riders
  keep the race close (they ease off when far ahead and push on when far behind).
- The HUD shows the time, the lap, Anet's place and everyone's progress. Badges: *Unicorn Friend* (first ride)
  and *Racecourse Champion* (first win, +5 acorns); the best time is saved.

Warning signs stand before each challenge. Greg brakes for sharp bends, uses the turbo pads too and flies over the
creek in his kart. Hay bales line the bends and animals cheer on the infield. The record board and the friends'
race flag stand at the start; the longer track started a fresh record board.

The forest itself is about a third bigger than before, so the places to play sit further apart, with more room
between the trees.

**Kiki's shop (spend golden acorns):**
- Golden acorns now go into Anet's pouch and are kept between games (shown as 👜 next to the acorn counter).
- Kiki the squirrel has a little stall beside the path into the glade. The first visit comes with a welcome gift of
  5 acorns. Finding Pip's brothers gives 5 more.
- Things to buy:
  - hair: star clip, big pink bow, flower crown, acorn cap
  - face: heart glasses
  - backpack: star charm, or a pink, sky-blue or mint backpack
- Bought items are worn right away on the 3D model. Each one can be worn or taken off again, and they are saved.
  New badge: *Stylish Explorer*.

**Lily-pad hop:** on the west side of the pond, jump from lily pad to lily pad to a little island with a golden lotus
(+5 acorns, *Lily Hopper* badge). Missing a pad is just a splash: Anet pops back onto the nearest shore.

**Bring the ducklings home:** Mama Duck waits on the south shore of the pond. Her four ducklings are lost in the
forest and peep louder as Anet gets close. Found ducklings waddle along behind Anet. Bring all four back and the
family goes swimming with Papa Duck (+5 acorns, *Duck Helper* badge).

**Animal sticker book:** the first time Anet walks up close to an animal, a camera flash takes its picture for the
sticker book. Animals: fairy, rabbit, owl, squirrel, duck, duckling, butterfly and bunny in the forest, plus the
gingerbread chef in Candy Village. Open the book from the main menu (top right) or the pause menu. Each animal shows
its name in both Bahasa Indonesia and English. Filling the book unlocks *Sticker Collector*.

**Spring mushroom:** under the giant lantern tree in the east stands a wobbly blue mushroom. Landing on it bounces
Anet high up onto a leafy branch, where a glowing lantern treasure waits (+5 acorns, *Spring Jumper* badge).

**Anet's magic garden:** in a clearing east of the glade there are three raised beds: a sunflower, a berry bush and a
rainbow flower. Plant a seed, take the watering can from the tree stump and water it. When done, put the can back on the
stump (it also goes back by itself if Anet wanders far away with it). The can is filled at the pond
and holds water for three plants. A watered plant grows one step (seed, sprout, bud, bloom) after a short wait, shown
by a ring of green dots, and then it is thirsty again (a blue drop floats above it). The garden is saved and keeps
growing while Anet is away. A blooming plant can be picked for +3 acorns and planted again. A bee visits the
flowers and goes in the sticker book. Badges: *Little Gardener* (first bloom) and *Rainbow Garden* (all three).

**Leaf race on the stream:** a little stream runs from a spring in the north-west hills down into the pond (Anet can
wade through it). At the top a duck waits beside a big leaf. Hop on and race the duck to the pond. A 3-2-1 countdown
starts the race. Then steer left and right to pop 12 bubbles and push forward to go faster. Bumping one of the mossy
rocks only slows the leaf down. The race bar shows the time, the bubbles, and where the duck and the leaf are. At the
finish Anet hops onto the bank and says her time; a new best time is saved. The first race gives +5 acorns. Badges:
*Leaf Racer* (beat the duck) and *Bubble Catcher* (all 12 bubbles in one race).

**Anet's tree house:** at the south end of the main path (behind the start) stands a big oak with a plan board. The
tree house is built in four steps with twig bundles and golden acorns from the pouch:

1. floor and ladder (2 twigs, 5 acorns)
2. a little house with a red roof (3 twigs, 8 acorns)
3. railing, a flag and fairy lights (2 twigs, 5 acorns)
4. a swing (6 acorns)

The 7 twig bundles, tied with a pink ribbon, lie around the forest. The next part is always shown as a see-through
blueprint. Anet climbs the ladder rung by rung like a real climber (hands reaching for the rungs, opposite foot
stepping up, a wooden creak per rung) and steps off onto the deck; going down she faces the ladder. She also
swings on the swing. Progress is saved, and the HUD shows what the
next part still needs. Badges: *Tree House Builder* and *Swing High*.

**Picnic for the forest friends:** a checked blanket and an empty basket wait in a clearing in the east. Anet finds
the picnic food lying around the forest: a carrot, bread, a walnut, an apple, and honey once Greg is a friend.
A soft beam of light marks each one. Back at the blanket the friends arrive: Pip, a duck, Kiki and Olli, and
Greg after his chapter. Each has a thought bubble showing the food they like. Pick a food up from the blanket
and give it to the right friend. A wrong food is never a failure: the friend kindly describes what they would like,
and the food goes back. When everyone has eaten there is a dance party (+5 acorns the first time, *Picnic Host*
badge).

**Rain and the rainbow (daytime):** about a minute after arriving, a gentle rain shower passes over the forest. The
sky turns grey, the light dims, rain falls with a soft rain sound and puddles form on the paths. When it stops,
the camera looks up at a big rainbow in the sky, but its colours are pale: seven colour drops fell into the
forest. Find red, orange, yellow, green, blue, indigo and violet; each one is named when it is found and lights up
its band of the rainbow (+5 acorns the first time, *Rainbow Hunter* badge). Jumping into puddles makes a big
splash: five different puddles give the *Puddle Jumper* badge.

**Olli's animal riddles:** Olli asks three riddles, for example "I am white and round, I swim on the pond and say
quack quack!". Walking up to the right animal answers each one: the duck, the butterfly, the squirrel. Solving all
three gives +5 acorns and the *Clever Explorer* badge. The HUD shows the riddle number while one is open.

**The secret cave behind the waterfall:** a dark arch with a soft blue glow hides behind the forest waterfall.
Walking through the falling water (with a splash) fades into the *Glimmer Grotto*, a crystal cave lit by
glowing mushrooms. Opal the axolotl naps in the cave pool and asks for help: five sleeping crystals stand
around the walls. Touching each one wakes it with its own musical note. When all five glow, they play a
melody together, the big geode in the middle cracks open, a starry sky appears on the ceiling, and a light
beam shines on a treasure chest (+12 acorns, *Secret Cave Explorer* badge). Afterwards the crystals stay lit
and still play their notes. Walk back through the shimmering curtain to return to the forest.

### After finishing World 1

**Night forest:** the Enchanted Forest card on the world map gets a *🌙 Night forest*
button.
- The forest at night: moonlight, a starry sky, glowing lantern trees and green fireflies everywhere.
- Lumi's Light Party: catch 10 fireflies in a jar and light the 5 lantern posts beside the paths. Then go back to
  Lumi and set the fireflies free in a glowing finale (*Light Bringer* badge).
- All the side quests can be played at night too.

**Greg, the messy monster:** the Enchanted Forest card also gets a *👾 Greg*
button. Greg is a round, fuzzy purple monster: cheeky, never scary.
1. **Trouble:** Greg put thorny bushes on three paths and took Lumi's bells. Anet has Lumi's wand: its light
   shrinks each thorny bush away.
2. **Chase:** Greg hides around the forest (the map marker shows where). Catch him four times; each time he
   gives back a bell and vanishes in a puff of purple smoke.
3. **The Great Forest Match** in the flower meadow, three games:
   - a leaf race down the stream against Greg
   - catching fireflies (whoever catches more in 30 seconds)
   - tug of war (press Space / E or tap *PULL!* quickly)

   Win two games to be champion. A score board shows the games won. Losing the match means a friendly rematch, and
   Greg gets a little slower every time Anet loses a game, so every child wins in the end.
4. **Friends:** Greg only made a mess because he was lonely. He becomes everyone's friend and there is a party.
   Badges: *Forest Champion* and *Monster Friend*; Greg goes in the sticker book.

## World 2 – Candy Village

**Mission:** help Koko the gingerbread chef find the missing candy ingredients so he can bake the Rainbow Cake.

1. Walk up the cream path to the giant cupcake bakery and talk to Koko.
2. Find the **5 ingredients** (Pip the rabbit came along and gives hints):
   - the strawberry, in the strawberry field
   - the chocolate, on the cookie bridge over the chocolate river
   - the honey, on top of the donut tower (jump from donut to donut)
   - the sugar crystals, on the big cake across the river (climb the marshmallows)
   - the mint leaf, in the candy-cane garden

   The chocolate river is shallow, so Anet can also wade through it.
3. Bring them back to Koko.
4. **Candy sorting puzzle:** pick up a candy from the stands (it floats above Anet's head) and put it in the jar with
   the same colour and shape: pink hearts, yellow stars, blue gumballs.
   - A wrong jar is never a failure: the candy hops back and Anet says which jar it needs.
   - The jar that matches the carried candy glows.
5. The candy machine bakes the **Rainbow Cake**, and the party finale awards the Magic Star.

Optional extras: 20 peppermints, 3 gift boxes, and new achievements (Candy Hero, Sorting Star, Donut Hopper,
Peppermint Collector). **Play** on the main menu continues with the first world that isn't finished yet.
Progress (completed worlds, Magic Stars, achievements, best scores, settings) is saved in browser storage.

**Candy Play Zone (Zona Main Permen): three party challenges with MC Mochi.** A sprinkle path leaves the village
to the west, under a rainbow arch on candy-cane pillars, onto a lilac party lawn with balloons. MC Mochi, a
marshmallow bunny with a striped top hat and a lollipop microphone, hosts. A bunny, a kitty and a mouse play every
game alongside Anet. The games are original, in the spirit of the party game zones in multiplayer life games:
- *Jelly Drop:* touch the pink button. 37 wobbly jelly tiles float over a strawberry-syrup pool. A tile wobbles
  as soon as someone stands on it and drops a moment later, and more tiles crumble as time goes on. Keep hopping
  to fresh tiles: stay up for 45 seconds, or be the last one standing. Falling in is just a "plop!" onto the rim.
- *True-or-False Candy Quiz:* talk to Mochi. A sentence appears on the big board ("Bees make honey.",
  "Carrots grow on tall trees."). Run to the green ✔ half of the stage if it is true, or the red ✘ half if it is
  false, before the 7-second timer ends. Eight questions from twenty; 6 right wins. The best score is saved.
- *Gumball Dodge:* touch the blue button by the candy-cane arena. Giant gumballs roll in from the fence, faster
  and more often. Run aside or jump over them. A bump is a little hop back and costs one of three hearts. Last
  40 seconds to win.
- Each first win gives a badge (*Jelly Jumper*, *Candy Quiz Whiz*, *Gumball Dodger*) and 6 acorns.

**Candy Tower (Menara Permen): a 3D climbing challenge.** North of the Candy Play Zone stands a seven-floor
layer cake about 30 m tall. Touch the yellow button at its foot, and MC Mochi starts the climb after a 3-2-1
countdown. Candy pads spiral round the cake from balcony to balcony, and every floor has its own trick:

1. *Cookie Steps*: a warm-up.
2. *Bouncy Jelly*: green jelly throws you high.
3. *Crumbly Wafers*: they crumble a moment after you land, then come back.
4. *Sliding Donuts*: they slide to and fro and carry you along.
5. *Spinning Canes*: jump over the candy canes sweeping each pad.
6. *Rolling Gumballs*: jump over the gumballs rolling across.
7. *Licorice Swing*: catch a swinging licorice rope and ride it across to the next pad.

- The flag on each balcony turns green and saves your place. A fall only takes you back to the last balcony,
  and a bump just pushes you a little.
- The camera swings round to look in at the tower while you climb.
- The hero you are not playing (Greg or Anet) climbs too, as a rival.
- Ring the golden bell on the summit to finish. A cotton-candy cloud floats you back down.
- Score: 100 per floor, 25 per striped mint (21 in all), a time bonus of 700 − 4 × seconds, and 200 for
  a climb with no bumps and no falls. ★ for reaching the top, ★★ from 1250 points, ★★★ from 1700.
  The best climb is saved for each hero, and a champion board at the foot of the cake shows Anet's and Greg's records.
- Badges: *Tower Top*, *Smooth Climber* (no bumps, no falls) and *Mint Hunter* (all 21 mints).

**Slide Park (Taman Seluncur): three long slides.** A cream path leaves the village to the east, under a sign
arch, to a minty lawn with a striped candy tower. A glass lift with a gumdrop car takes Anet up to the round deck
under a cupcake roof (and back down). From the deck three slides, each 70 to 90 m long, wind down to their own
little soda pools. Every slide mixes **open chutes** (with rolled white lips) and **closed see-through tubes**
(candy glass with coloured rings):
- *Spiral Pelangi* (pink): out over the edge, then twice round a giant lollipop pole, half of it in a tube.
- *Terowongan Cokelat* (chocolate): a long zigzag down the hill, almost all of it inside a tube.
- *Naga Permen* (blue and yellow, the longest): a steep drop, a tube, bumpy waves, a second tube and a last
  spiral round another lollipop pole.

Anet sits with her arms up: she speeds up on the steep parts, slides up the outer wall in the bends, flies off
the end and lands with a splash. Candy-cane posts hold the chutes up. Each ride shows its time and top speed;
going down all three gives the *Slide Master* badge and 3 acorns.

**A busy village:** the candy folk are out and about. Villagers stroll the paths and wave or say hello to the
hero (by name) when you walk past, with a speech bubble. Around the village:
two friends turn a skipping rope (jump in and keep jumping to count your streak), two ride a seesaw,
a carousel turns with riders and a music-box tune (step on it to ride along), a little band plays drum, horn
and sings on a stage, two friends dance, a family has a picnic with cake, a fisher sits by the chocolate river
(a chocolate fish jumps now and then), a kid flies a kite, two friends play catch, and a balloon cart sells
balloons.

## World 3 – Crystal Cave

**Mission:** help Drako the baby dragon light up his cave again.

1. Walk down the glowing path to the dark Heart Crystal and talk to Drako. He is sad and can't fly.
2. Find the **5 little crystals** (Pip the rabbit gives hints):
   - on the tall stone pillars in the east (jump from pillar to pillar)
   - on the shore of the glowing lake in the west
   - in the glowing mushroom grove in the south-east
   - on the high ledge in the north-east
   - at the end of the path in the north
3. Bring them back. Drako sets them around the Heart Crystal.
4. **Light-beam puzzle:** a sunbeam falls through a hole in the roof onto a prism. Touch each of the three mirror
   crystals to turn it a quarter turn. The beam shows how far it gets, and a mirror lights up when it sends the
   light on to the next one. When all three face the right way, the beam reaches the Heart Crystal.
5. The whole cave lights up, Drako flies again, and the Magic Star is awarded.

Optional extras: 20 gems, 3 treasure chests, bats and Drako for the sticker book, and new achievements (Crystal
Keeper, Light Master, Gem Collector, Pillar Climber).

## Features in this build

**Focus HUD:** while racing (leaf race, jeep race), climbing a tower, playing a Taman Rimba game or a match
against Greg, the screen belongs to the action: the mission panel, hints and side chips hide, the counters shrink
to one small row, the map gets smaller, the timer box sits compactly at the top and notifications become one
small pill under it (gone after about 2.5 seconds). Outside activities the HUD is a little smaller too, no more
than two notifications show at once (one on phones) and none stays longer than about 4 seconds.

- **Anet (HD):** a sculpted, fully textured 3D model made from the main-menu cover illustration
  [`docs/anet-cover-source.png`](docs/anet-cover-source.png): long straight dark hair with a centre part, fair skin,
  big dark-brown eyes, a yellow-and-white striped T-shirt, a mustard corduroy pinafore dress with
  metal clips and pockets, pink socks, tan hiking boots with pink laces, plus her khaki adventure backpack.
  - Pipeline: an A-pose turnaround image (Krea, Nano Banana Pro) → image-to-3D (Krea, Tripo H3.1) →
    simplify and auto-skin to the game's joint rig ([`tools/anet-rig`](tools/anet-rig/README.md)).
  - The file `public/models/anet.glb` is about 1 MB (meshopt + WebP).
  - The procedural model is the fallback: it shows while the HD model loads, if loading fails, or
    with `?procedural` in the URL. One shared rig, so she moves the same way in every scene.
  - Face: eyelids that blink and squint when she smiles, and a mouth that opens when she talks,
    laughs or is surprised. Both are driven by the same expression values as the procedural face.
    Use `?view=face&face=closed` (or `face=open`) to review them.
- **Animation system:** an animation state machine with a blend tree (idle ↔ walk ↔ run, by speed), jump/fall
  blending by vertical velocity, landing squash, and damped joint blending between all states. It also has an
  upper-body overlay layer for collecting. All 13 required animations are in: idle breathing, eye blinking,
  looking around, walk, run, jump, land, wave, dance, celebrate, surprise, collect and talk (NPC interaction).
  **Natural jump:** a real jump has stages, as people do:
  1. a split-second crouch for anticipation (knees bend, arms swing back; shorter while running so speed isn't lost)
  2. push-off with the body stretched and the arms swinging forward and up
  3. knees drawn up a little at the top
  4. legs reaching for the ground with the arms out for balance on the way down
  5. a soft landing where the knees bend to absorb the fall (deeper after a higher fall)

  A running jump becomes a long stride through the air, with the arms swinging opposite to the legs.
- **Movement and physics:** camera-relative movement, acceleration, coyote time, jump buffering, gravity, ground
  and platform detection, landing detection, and circle collisions against trees, rocks, the pond and buildings.
- **Third-person camera:** smooth follow, mouse/touch orbit, zoom and collision with trees. It is built to stay calm:
  - It only eases round behind the hero while she runs forward, so walking left, right or back never sends it circling.
  - A small hop does not bob it up and down.
  - It pulls in quickly when a tree is in the way and eases back out slowly.
  - On a climbing tower it swings round the tower only once you are up on it.
  - C (or the 🎥 button) brings it back behind the hero.
  - Settings: *Camera turn* (slow / medium / fast) sets how fast dragging and auto-follow turn it. *Camera*
    (follows / fixed) picks between easing round behind the hero and a fixed camera that only moves when you drag it.
- **Landing marker:** while the hero is in the air, a soft glowing ring shows where the jump will come down. It follows
  the jump arc onto pads and balconies.
  - Cinematics: world intro fly-in, wand reveal shot and finale orbit.
- **Enchanted Forest:** height-mapped terrain with painted paths, instanced giant trees with wind sway, glowing
  hero trees with lanterns, a waterfall cascading into a pond, lily pads, ducks, butterflies, a bird flock,
  fireflies, a mushroom house, a glowing mushroom ring, magical path stones that brighten as stars are found,
  grass, flowers and a flower meadow.
- **NPCs:** Lumi the fairy (iridescent wings, sad → happy expression), Pip the rabbit, Olli the owl, Kiki the
  squirrel, the duck family, Koko the gingerbread chef, Drako the baby dragon and Greg the fuzzy monster, plus
  ambient bunnies, butterflies, bees and bats. They have idle and talking animations and face Anet when she's near.
- **Dialogue:** speech bubbles with SVG character portraits, typewriter text and voice "chirps".
- **Living main menu:** a painted golden-hour sky appears instantly. A moment later a **3D layer** fades in over it:
  - the five worlds float as little animated 3D islands: the forest with swaying trees and a waterfall, the
    candy village with spinning lollipops and a cupcake house, the crystal cave with glowing crystals, the ocean
    with a swimming turtle, and the sky castle with waving flags
  - they fly in one after another; locked worlds wear a golden padlock, finished ones a spinning star
  - tapping an island makes it bounce with sparkles and shows its name
  - a trail of fairy dust links the worlds in order, and Lumi flies loops along it with a sparkly tail
  - 3D clouds drift past, a flock of birds crosses the sky, and butterflies and petals drift over the meadow
  - everything moves with a gentle 3D parallax that follows the mouse or finger
  - phones get their own island layout around Anet
  - without WebGL (or with `?flat`) the painted menu with its 2D islands stays

  Also on the menu: Anet hops and talks when tapped, a "next adventure" card, a pulsing Play button that continues
  with the first unfinished world, and the Magic Stars collected so far.
- **UI:** animated main menu with 3D scene, storybook opening cinematic ("Anet discovers the map"), world
  select map, character introduction, settings (music volume, sound volume, graphics quality), pause menu, HUD
  (star, acorn and treasure counters, a one-line mission objective, rotating minimap with objective marker),
  achievement toasts, idle hints, loading screen and the level complete screen.
  - Side activities in progress (garden, tree house, picnic, rain, ducklings, riddles…) appear as small chips on
    the left, each an icon plus a short count. Tap a chip to read its full text for a few seconds. This keeps the
    mission panel small.
- **Audio:** an original soundtrack and sound effects, synthesized at runtime with the Web Audio API: menu,
  forest, candy, cave and victory music, sparkle and collect sounds, footsteps (grass, dirt, wood), jump and land
  sounds, dialogue chirps, splashes, a camera shutter for stickers, and ambience: a waterfall that gets louder
  near the falls, wind, rain, and random birdsong.
- **Graphics:** PBR materials, image-based lighting from procedural light-formers, soft directional shadows that
  follow the player, atmospheric fog, bloom, vignette, neutral tone mapping, a gradient sky with sun glow and
  clouds, water shaders and particle systems. A **"Fast" graphics mode** is the default on touch devices: no
  post-processing, lower resolution, fewer grass and flower instances, and no tree shadows.
- **Fits iPhone and iPad, upright or sideways.**
  - The home screen places the 3D islands differently for phones held upright, phones held sideways, 4:3
    tablets held sideways and wide screens.
  - The world map shows two worlds per row on phones held upright.
  - Menu buttons are bigger on iPads held upright.
  - When the game is added to the Home Screen, it fills the whole screen. iOS reports the height minus the
    status bar there, which used to leave an empty band at the bottom; `systems/fullHeight.ts` measures the real
    height. This is not applied in iPad Split View.
- **Child-friendly:** no violence, no scary enemies, no punishment and no "game over": a game that is lost can
  always be tried again (and gets a little easier). No monetization. The language is positive and hints appear
  when a child seems stuck.

## Project structure

```
src/
  App.tsx                     screen routing, menus and overlays (the 3D engine loads on demand)
  GameView.tsx                WebGL canvas, worlds, post-processing and the in-game UI
  main.tsx, styles.css
  systems/                    game-wide state and engine-agnostic systems
    store.ts                  Zustand game state (screens, level progress, dialogue, cinematics, achievements)
    save.ts                   localStorage persistence (fails safely)
    input.ts                  unified keyboard + touch input
    physics.ts                height-field ground, platforms, circle colliders, camera ray checks
    playerState.ts            per-frame player and camera data (and "rides": leaf, ladder, swing)
    raceHud.ts, matchHud.ts   overlay state for the leaf race and Greg's match
    animalSpots.ts            where the animals are (sticker book, riddles)
  data/                       worlds, dialogue (per world), achievements, stickers, cosmetics, HUD per world
  i18n/                       languages: id.ts (Bahasa Indonesia), en.ts (English), useT() hook
  utils/math.ts
  components/
    characters/
      Anett/
        AnettModel.tsx        procedural rigged character (joint hierarchy; fallback model)
        AnettHD.tsx           sculpted GLB model skinned to the same joints (public/models/anet.glb)
        AnettAnimations.ts    pose library (locomotion, jump stages, climbing, emotes)
        AnettAnimator.ts      state machine + blend tree + damping + blinking
        AnettController.tsx   movement, jumping, collisions, emotes, rides
      npc/                    Fairy (Lumi), Rabbit (Pip), Owl (Olli), Squirrel (Kiki), Duck, Gingerbread (Koko),
                              Dragon (Drako), Kusut (Greg)
    worlds/
      EnchantedForest/        layout.ts (map data, stream), Terrain, Sky, Trees, Vegetation, Water, Props, Critters
      CandyVillage/           layout.ts, CandyTerrain (ground + chocolate river), CandyProps, candyTextures
      CrystalCave/            layout.ts, CaveScene (floor, dome, crystals, glowing lake, pillars, bats)
      shared/Lights.tsx       sun + rim light used by every world
      MenuScene/              3D layer of the home screen (Menu3D) and the character review scene
    gameplay/
      interaction/            interactable registry + proximity/approach system
      collectibles/           Wishing Stars, acorns, chests, candy and crystal pickups, the wand
      missions/               one mission per world (Forest, Night, Kusut, Candy, Cave) + objectives and hints
      puzzles/                colour flowers, singing flowers, candy sorting, light beam
      sidequests/             bunnies, ducklings, lily pads, spring mushroom, riddles, garden, leaf race,
                              tree house, picnic, rain and rainbow
      shop/                   Kiki's shop
      stickers/               the sticker camera
    camera/FollowCamera.tsx
    ui/                       menus, menu backdrop, HUD + minimap, dialogue, story intro, touch controls,
                              shop, sticker book, race and match overlays, level complete
    audio/audioEngine.ts      procedural music + SFX + ambience
    effects/                  bloom/post FX, particle bursts, wind shader, generated textures
```

## Architecture notes

- **Rendering vs. game state.** React state (Zustand) holds things that change rarely: screen, quest stage,
  collected items, dialogue. Values that change every frame (player position, camera) live in plain mutable
  objects (`systems/playerState.ts`), so the game doesn't re-render React at 60 fps.
- **Worlds are data plus components.** Each world has a `layout.ts` (height function, positions, collectibles)
  and a `build…Physics()` that registers its colliders. To add a world:
  1. Add a folder under `worlds/` and a mission under `gameplay/missions/`.
  2. Add its HUD entry (counters, minimap, objective, hints) in `data/worldHud.ts`.
  3. Set `built: true` in `data/worlds.ts` and route to it in `GameView.tsx`.
- **Swapping in real art.** `AnettModel` exposes the same joint names a Mixamo/Blender rig would use (hips, spine,
  neck, shoulders, elbows, legs, knees). A GLB model can replace it. Map its bones in `applyPose`, or use GLTF
  clips with an `AnimationMixer` and keep the controller and state machine as they are.
- **Debug helpers.** `window.__anett` exposes the store, player and input for automated tests. Add `?capture` to
  the URL to keep the WebGL drawing buffer for screenshots, and `?flat` to keep the painted (2D) home screen
  without its 3D layer.
  - **Character review mode:** `?view=face`, `?view=front`, `?view=side` or `?view=back` hides the menus and shows
    Anet standing still from that angle, for comparing with the reference image.
  - Add `&pose=surprise` (or `celebrate`, `wave`, `dance`, `talk`, `jump`, `climb`, …) to review a pose or facial
    expression.
- **Rides.** Activities that carry Anet (the leaf race, the ladder, the swing, tug of war) set `player.ride` with a
  position, facing and optional pose; the controller then skips walking physics and plays that pose.

## Testing

Every feature was verified by driving the production build in headless Chromium with Playwright:

- **Scripted playthroughs** of all three worlds (World 1 from the story intro to the Level Complete screen), the
  night forest, and Greg's chapter, including a lost game and the rematch.
- **Every side activity:**
  - hide-and-seek, singing flowers, the shop, lily pads, ducklings, the spring mushroom and riddles
  - the garden, the leaf race, the tree house (ladder and swing), the picnic, and the rain and rainbow
- Each script checks the saved progress, badges and acorns, and that there are no console or page errors.
- **Screenshots** at desktop (1280×720), landscape phone (844×390) and portrait phone (390×844, touch controls)
  were checked for layout problems, such as the HUD overlapping the joystick.
- Character poses (jump stages, climbing, emotes) were reviewed from the side with `?view=side&pose=…`.
- `npm run build` (TypeScript strict mode + Vite) passes.

Not yet verified: real mobile devices and frame rate on real GPUs. The test container only has software WebGL,
which is far too slow (around 1 frame per second) to judge smoothness or performance.

## Status

| Area | Status |
| --- | --- |
| World 1 – Enchanted Forest | ✅ Playable from start to finish, with many side activities |
| Night forest and Greg's chapter | ✅ Playable after finishing World 1 |
| World 2 – Candy Village | ✅ Playable from start to finish (Koko the chef, 5 ingredients, candy sorting puzzle) |
| World 3 – Crystal Cave | ✅ Playable from start to finish (Drako the baby dragon, 5 crystals, light-beam puzzle) |
| Anet character + animations | ✅ Sculpted HD model (GLB, auto-skinned), procedural model as fallback |
| NPCs | ✅ Procedural models (fairy, rabbit, owl, squirrel, ducks, gingerbread chef, baby dragon, Greg) |
| Dialogue, quests, collectibles, achievements, saving | ✅ |
| Menus (with the 3D home screen), HUD, minimap, settings, pause, level complete | ✅ |
| Kiki's shop (cosmetics) and the animal sticker book | ✅ |
| Keyboard + touch controls | ✅ (touch verified only in device emulation) |
| Music and SFX | ✅ Original, synthesized at runtime (placeholder for recorded audio) |
| Puzzles | ✅ Colour flowers, singing flowers (memory), candy sorting, light-beam mirrors |
| Cloud creature NPC | ⏳ Planned for World 5 |
| Worlds 4–5 (Ocean Kingdom, Sky Castle) | ⏳ Not built – shown as "Coming soon" |
| Crystal Castle finale | ⏳ Not built |
| Native Android / iOS builds | ⏳ Not set up – the web build works in mobile browsers; wrap with Capacitor later |

## Roadmap

1. World 4 – Ocean Kingdom (swimming movement, rescue the baby sea turtle).
2. World 5 – Sky Castle (floating islands, rainbow bridges, Crystal Castle finale).
3. Real blend-shape facial animation for the HD model (it now has blinking/squinting eyelids and an opening mouth).
4. Recorded music and voice lines; Capacitor packaging for Android and iOS.
