import { Color, Mesh, Scene, Texture } from 'three'
import { describe, expect, it } from 'vitest'
import { Game } from '../rules'
import type { Assets, PlanetSkin } from './assets'
import { Planets, RING_PAD } from './planets'
import { Rocks } from './rocks'

const skin = (): PlanetSkin => ({ map: new Texture(), glowStrength: 0, atmosphere: new Color(1, 1, 1) })
const assets: Assets = {
  skins: [
    [skin(), skin()],
    [skin(), skin()]
  ],
  rock: new Texture(),
  nebulae: []
}

/** Flies far enough up the field that planets and rocks from the start have been dropped and new ones built. */
function climb(game: Game): void {
  game.start()
  for (let i = 0; i < 2400 && game.phase !== 'dead'; i++) {
    game.update(1 / 120)
    if (game.phase !== 'orbit') continue
    const trial = Object.assign(Object.create(Game.prototype) as Game, structuredClone({ ...game }))
    trial.launch()
    for (let k = 0; k < 600 && trial.phase === 'flight'; k++) trial.update(1 / 120)
    if (trial.phase === 'orbit' && trial.planet > game.planet) game.launch()
  }
}

describe('the drawn field', () => {
  it('draws every planet and ring where the rules have it, run after run', () => {
    const scene = new Scene()
    const planets = new Planets(scene, assets)
    const game = new Game()

    const check = () => {
      planets.update(game.planets, game.planet, 0)
      expect(scene.children).toHaveLength(game.planets.length)
      for (const planet of game.planets) {
        const drawn = scene.children.filter((group) => group.position.x === planet.x && group.position.y === -planet.y)
        expect(drawn).toHaveLength(1)
        const [globe, , , ring] = drawn[0].children
        expect(globe.scale.x).toBeCloseTo(planet.r)
        expect(ring.scale.x).toBeCloseTo(planet.orbit * RING_PAD)
      }
    }

    // The title screen shows one field; each run then starts on a new one that reuses the same planet ids.
    for (const seed of [1, 77, 4242]) {
      game.reset(seed)
      check()
    }
    climb(game)
    expect(game.hops).toBeGreaterThan(2)
    check()
    game.reset(9)
    check()
  })

  it('draws every asteroid at the size the rocket collides with, run after run', () => {
    const scene = new Scene()
    const rocks = new Rocks(scene, assets.rock)
    const game = new Game()

    const check = () => {
      rocks.update(game.rocks, 0)
      expect(game.rocks.length).toBeGreaterThan(0)
      expect(scene.children).toHaveLength(game.rocks.length)
      for (const rock of game.rocks) {
        const drawn = scene.children.filter((mesh) => mesh.position.x === rock.x && mesh.position.y === -rock.y)
        expect(drawn).toHaveLength(1)
        expect(drawn[0]).toBeInstanceOf(Mesh)
        expect(drawn[0].scale.x).toBeCloseTo(rock.r)
      }
    }

    for (const seed of [1, 77, 4242]) {
      game.reset(seed)
      check()
    }
    climb(game)
    check()
    game.reset(9)
    check()
  })
})
