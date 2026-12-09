# Orbity Rocket 3D

The PC and mobile version of Orbity Rocket: the same sling-from-planet-to-planet game as the smart
wearable in `../scene`, rebuilt as a 3D game that runs in any modern browser on a computer or a phone.

## How to play

One action does everything.

- **Start:** click, tap, or press Space. The rocket flies up into the first planet's ring and circles it.
- **Launch:** click, tap, or press Space again. The rocket leaves in a straight line where its nose points.
- **Catch:** fly into another planet's ring to be caught. The score is the height climbed, so skipping
  planets pays more.
- **Lose:** hit an asteroid, or miss every ring and drift out of reach.

P or Esc pauses, M mutes. The best score and the mute setting are kept in the browser.

## Run it

Needs Node 20 or newer.

```bash
cd pc-mobile
npm install
npm run start    # then open the address it prints
```

Other commands:

```bash
npm test         # checks of the game rules and of where the field is drawn
npm run build    # type-check, then build the game into dist/
npm run preview  # serve the built game
```

`dist/` is a plain static site with relative paths, so it can be hosted from any folder on any web host.

## How it is put together

| Path | What it holds |
| --- | --- |
| `src/rules.ts` | The rules, with no rendering: orbits, launches, catches, scoring, the generated field. `TUNING` at the top sets flight and orbit speed, ring size and scoring. |
| `src/rules.test.ts` | Tests of the rules, including that every generated field can be climbed. |
| `src/view/` | The 3D picture (three.js): planets, rings, rocket, asteroids, exhaust, sparks, the nebula and stars, and the camera. It only reads the rules. |
| `src/hud.ts`, `src/style.css`, `index.html` | Score, buttons, menus. |
| `src/audio.ts` | Sound. |
| `src/main.ts` | Input, the game loop, and wiring the parts together. |

The rules started as a copy of `../scene/src/game.ts` and the two are now separate, so a change to one
version does not change the other.

## Where the art and sound come from

- **Planet surfaces, the asteroid rock, the three nebulae and the app icon** were made with image
  generation. The originals are in `art/source/`. `python3 art/prepare_textures.py` (needs Pillow and
  numpy) turns them into the files in `public/textures/` and `public/icons/`: it makes the planet maps
  wrap around a globe, picks out the glowing parts of the lava and alien planets, and resizes everything.
- **The rocket and the asteroids** are modelled in code (`src/view/rocket.ts`, `src/view/rocks.ts`).
  The asteroid shape matches what the rules collide against, so what you see is what you can hit.
- **Sound effects and music** are synthesised in the browser (`src/audio.ts`); no audio files are loaded.

The rocket model, the sound effects and the music are stand-ins: they are the pieces meant to be replaced
with Meshy models and ElevenLabs audio.
