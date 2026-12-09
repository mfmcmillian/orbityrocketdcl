import { describe, expect, test } from 'vitest'
import { Game, HEIGHT, TUNING, WIDTH, touchesRock } from './rules'
import type { GameEvent, Planet } from './rules'

const STEP = 1 / 120
const copy = (game: Game): Game => Object.assign(Object.create(Game.prototype), structuredClone({ ...game }))
const run = (game: Game, seconds: number): Game => {
  for (let i = 0; i < Math.round(seconds / STEP); i++) game.update(STEP)
  return game
}
const fly = (game: Game): Game => {
  for (let i = 0; i < 1000 && game.phase === 'flight'; i++) game.update(STEP)
  return game
}
const begin = (seed = 1): Game => {
  const game = new Game()
  game.reset(seed)
  game.start()
  return fly(game)
}
/** Outcome of launching after waiting `wait` seconds in the current orbit. */
const shot = (game: Game, wait: number): Game => {
  const trial = run(copy(game), wait)
  trial.launch()
  return fly(trial)
}
/** Seconds per orbit during which a launch reaches a higher planet, and the middle of the widest such window. */
const windows = (game: Game) => {
  const samples = 240
  const period = (Math.PI * 2) / game.orbitSpeed()
  const good = Array.from({ length: samples }, (_, i) => {
    const result = shot(game, (i / samples) * period)
    return result.phase === 'orbit' && result.planet > game.planet
  })
  let best = { start: -1, length: 0 }
  for (let i = 0; i < samples; i++) {
    if (!good[i] || good[(i + samples - 1) % samples]) continue
    let length = 0
    while (length < samples && good[(i + length) % samples]) length++
    if (length > best.length) best = { start: i, length }
  }
  return { widest: (best.length / samples) * period, aim: ((best.start + best.length / 2) / samples) * period }
}
const types = (events: GameEvent[]) => events.map((e) => e.type)
const planetAt = (id: number, y: number): Planet => ({ id, x: 240, y, r: 30, orbit: 40, size: 0 })

describe('a run', () => {
  test('the first tap flies the rocket up from below the screen into the first ring', () => {
    const game = new Game()
    expect(game.phase).toBe('ready')
    expect(game.pos.y).toBeGreaterThan(HEIGHT)
    game.launch()
    expect(game.phase).toBe('ready')
    game.start()
    fly(game)
    expect(game.phase).toBe('orbit')
    expect(game.planet).toBe(0)
    expect(game.score).toBe(2)
    expect(game.direction).toBe(1)
    expect(types(game.events)).toEqual(['start', 'capture'])
  })

  test('a launch leaves along the orbit tangent, in a straight line, at flight speed', () => {
    const game = run(begin(), 0.4)
    const heading = game.tangent()
    const from = { ...game.pos }
    game.launch()
    game.update(STEP)
    expect(game.phase).toBe('flight')
    expect(game.pos.x - from.x).toBeCloseTo(Math.cos(heading) * TUNING.flightSpeed * STEP, 6)
    expect(game.pos.y - from.y).toBeCloseTo(Math.sin(heading) * TUNING.flightSpeed * STEP, 6)
    expect(game.heading).toBeCloseTo(heading, 9)
  })

  test('entering a ring catches the rocket, scores the height climbed and settles it onto the ring', () => {
    const game = run(begin(), 0.4)
    const start = game.current()!
    const { widest, aim } = windows(game)
    expect(widest).toBeGreaterThan(0.05)
    game.events = []
    Object.assign(game, shot(game, aim))
    const planet = game.current()!
    expect(game.phase).toBe('orbit')
    expect(planet.id).toBeGreaterThan(start.id)
    const gained = Math.round((start.y - planet.y) / TUNING.pointHeight)
    expect(game.score).toBe(2 + gained)
    expect(game.best).toBe(game.score)
    expect(game.events.at(-1)).toMatchObject({ type: 'capture', gained, skipped: planet.id - start.id - 1 })
    run(game, 1)
    expect(Math.hypot(game.pos.x - planet.x, game.pos.y - planet.y)).toBeCloseTo(planet.orbit, 0)
    expect(Math.abs(planet.y - game.camera - TUNING.anchor)).toBeLessThan(2)
    expect(Math.floor(game.shown)).toBe(game.score)
  })

  test('one long frame cannot carry the rocket through a ring or a rock', () => {
    const game = begin()
    game.phase = 'flight'
    game.planet = -1
    game.planets = [planetAt(5, 100)]
    game.pos = { x: 240, y: 400 }
    game.velocity = { x: 0, y: -TUNING.flightSpeed }
    game.rocks = []
    game.update(0.5)
    expect(game.phase).toBe('orbit')
    expect(game.planet).toBe(5)

    const crash = begin()
    crash.phase = 'flight'
    crash.planets = [planetAt(5, -900)]
    crash.pos = { x: 240, y: 400 }
    crash.velocity = { x: 0, y: -TUNING.flightSpeed }
    crash.rocks = [{ id: 9, x: 240, y: 250, r: 30, half: 30, tilt: 0, spin: 0 }]
    expect(touchesRock({ x: 290, y: 250 }, crash.rocks[0])).toBe(true)
    expect(touchesRock({ x: 240, y: 290 }, crash.rocks[0])).toBe(false)
    crash.update(0.5)
    expect(crash.phase).toBe('dead')
    expect(crash.reason).toBe('Asteroid impact')
    expect(crash.events.at(-1)).toMatchObject({ type: 'death', rock: { id: 9 } })
  })

  test('skimming past a rock is reported once, after passing it, as a close call', () => {
    const game = begin()
    game.events = []
    game.phase = 'flight'
    game.planets = [planetAt(5, -900)]
    game.pos = { x: 240, y: 400 }
    game.velocity = { x: 0, y: -TUNING.flightSpeed }
    game.rocks = [{ id: 9, x: 240 + 30 + 30 + TUNING.graze - 4, y: 250, r: 30, half: 30, tilt: 0, spin: 0 }]
    run(game, 0.3)
    expect(game.phase).toBe('flight')
    expect(types(game.events)).toEqual(['graze'])
  })

  test('a close call that ends in a crash is not announced', () => {
    const game = begin()
    game.events = []
    game.phase = 'flight'
    game.planets = [planetAt(5, -900)]
    game.pos = { x: 240, y: 400 }
    game.velocity = { x: 0, y: -TUNING.flightSpeed }
    game.rocks = [{ id: 9, x: 240, y: 250, r: 30, half: 30, tilt: 0, spin: 0 }]
    run(game, 0.3)
    expect(types(game.events)).toEqual(['death'])
  })

  test('missing everything loses the rocket; best survives the retry and the score starts over', () => {
    const game = run(begin(), 0.4)
    game.angle = Math.PI / 2
    game.direction = 1
    game.launch()
    fly(game)
    expect(game.phase).toBe('dead')
    expect(game.reason).toBe('Lost in space')
    expect(game.best).toBe(2)
    game.reset(2)
    expect(game.best).toBe(2)
    expect(game.score).toBe(0)
    expect(game.phase).toBe('ready')
    expect(game.events).toEqual([])
  })

  test('on a wide screen the rocket is lost only once it leaves the screen', () => {
    const narrow = run(begin(), 0.4)
    const wide = copy(narrow)
    wide.margin = { side: 400, below: 60, above: 0 }
    for (const game of [narrow, wide]) {
      game.angle = Math.PI / 2
      game.direction = 1
      game.launch()
      fly(game)
      expect(game.phase).toBe('dead')
    }
    expect(narrow.pos.x).toBeGreaterThan(-40)
    expect(wide.pos.x).toBeLessThan(-400)
  })
})

describe('generated fields', () => {
  test('rings stay on the field, never overlap, and no rock can touch a ring as it turns', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const game = new Game()
      game.reset(seed)
      game.camera = -5000
      game.extend()
      expect(game.planets.length).toBeGreaterThan(15)
      for (const planet of game.planets) {
        const reach = planet.orbit + TUNING.magnet
        expect(planet.x - reach > 0 && planet.x + reach < WIDTH).toBe(true)
        for (const other of game.planets) {
          if (other.id <= planet.id) continue
          const gap = Math.hypot(planet.x - other.x, planet.y - other.y) - reach - other.orbit - TUNING.magnet
          expect(gap).toBeGreaterThan(60)
        }
        for (const rock of game.rocks) {
          const gap = Math.hypot(planet.x - rock.x, planet.y - rock.y) - reach - rock.half - rock.r
          expect(gap).toBeGreaterThan(10)
        }
      }
    }
  })

  test('a run can always continue: every orbit has a launch window that reaches a higher planet', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const game = run(begin(seed), 0.4)
      for (let hop = 0; hop < 10; hop++) {
        const { widest, aim } = windows(game)
        expect(widest, `seed ${seed} hop ${hop}`).toBeGreaterThanOrEqual(0.05)
        Object.assign(game, shot(game, aim))
        expect(game.pos.y - game.camera).toBeGreaterThanOrEqual(TUNING.lead - 1)
        run(game, 0.4)
      }
    }
    // Simulates thousands of trial shots: seconds of work on a slow machine.
  }, 60_000)
})
