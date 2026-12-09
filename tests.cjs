const fs = require('fs')
const ts = require('./scene/node_modules/typescript')
const assert = require('node:assert/strict')

const mod = { exports: {} }
const source = fs.readFileSync('./scene/src/game.ts', 'utf8')
const options = { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }
new Function('exports', 'module', ts.transpileModule(source, options).outputText)(mod.exports, mod)
const { Game, TUNING, WIDTH, HEIGHT, touchesRock } = mod.exports

const STEP = 1 / 120
const copy = (game) => Object.assign(Object.create(Game.prototype), structuredClone({ ...game }))
const run = (game, seconds) => {
  for (let i = 0; i < Math.round(seconds / STEP); i++) game.update(STEP)
  return game
}
const fly = (game) => {
  for (let i = 0; i < 1000 && game.phase === 'flight'; i++) game.update(STEP)
  return game
}
const begin = (seed = 1) => {
  const game = new Game()
  game.reset(seed)
  game.start()
  return fly(game)
}
/** Outcome of launching after waiting `wait` seconds in the current orbit. */
const shot = (game, wait) => {
  const trial = run(copy(game), wait)
  trial.launch()
  return fly(trial)
}
/** Seconds per orbit during which a launch reaches a higher planet, and the middle of the widest such window. */
const windows = (game) => {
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

// The first tap flies the rocket up from below the screen into the first ring.
{
  const game = new Game()
  assert.equal(game.phase, 'ready')
  assert.ok(game.pos.y > HEIGHT, 'rocket waits below the screen')
  game.launch()
  assert.equal(game.phase, 'ready', 'launch does nothing before the run starts')
  game.start()
  fly(game)
  assert.equal(game.phase, 'orbit')
  assert.equal(game.planet, 0)
  assert.equal(game.score, 2)
  assert.equal(game.direction, 1)
}

// A launch leaves along the orbit tangent, in a straight line, at flight speed.
{
  const game = run(begin(), 0.4)
  const heading = game.tangent()
  const from = { ...game.pos }
  game.launch()
  game.update(STEP)
  assert.equal(game.phase, 'flight')
  assert.ok(Math.abs(game.pos.x - from.x - Math.cos(heading) * TUNING.flightSpeed * STEP) < 1e-6)
  assert.ok(Math.abs(game.pos.y - from.y - Math.sin(heading) * TUNING.flightSpeed * STEP) < 1e-6)
  assert.ok(Math.abs(game.heading - heading) < 1e-9)
}

// Entering a ring catches the rocket, scores the height climbed and settles it onto the ring.
{
  const game = run(begin(), 0.4)
  const start = game.current()
  const { widest, aim } = windows(game)
  assert.ok(widest > 0.05, 'the second planet is reachable')
  Object.assign(game, shot(game, aim))
  const planet = game.current()
  assert.equal(game.phase, 'orbit')
  assert.ok(planet.id > start.id)
  assert.equal(game.score, 2 + Math.round((start.y - planet.y) / TUNING.pointHeight))
  assert.equal(game.best, game.score)
  run(game, 1)
  assert.ok(Math.abs(Math.hypot(game.pos.x - planet.x, game.pos.y - planet.y) - planet.orbit) < 0.5)
  assert.ok(Math.abs(planet.y - game.camera - TUNING.anchor) < 2, 'camera rests the orbited planet low on screen')
  assert.equal(Math.floor(game.shown), game.score, 'displayed score has counted up')
}

// One long frame must not carry the rocket through a rock or a ring.
{
  const game = begin()
  game.phase = 'flight'
  game.planet = -1
  game.planets = [{ id: 5, x: 240, y: 100, r: 30, orbit: 40, color: 0 }]
  game.pos = { x: 240, y: 400 }
  game.velocity = { x: 0, y: -TUNING.flightSpeed }
  game.rocks = []
  game.update(0.5)
  assert.equal(game.phase, 'orbit')
  assert.equal(game.planet, 5)

  const crash = begin()
  crash.phase = 'flight'
  crash.planets = [{ id: 5, x: 240, y: -900, r: 30, orbit: 40, color: 0 }]
  crash.pos = { x: 240, y: 400 }
  crash.velocity = { x: 0, y: -TUNING.flightSpeed }
  crash.rocks = [{ id: 9, x: 240, y: 250, r: 30, half: 30, tilt: 0, spin: 0 }]
  assert.ok(touchesRock({ x: 290, y: 250 }, crash.rocks[0]))
  assert.ok(!touchesRock({ x: 240, y: 290 }, crash.rocks[0]))
  crash.update(0.5)
  assert.equal(crash.phase, 'dead')
  assert.equal(crash.reason, 'Asteroid impact')
}

// Missing everything loses the rocket; best survives the retry and the score starts over.
{
  const game = run(begin(), 0.4)
  game.angle = Math.PI / 2
  game.direction = 1
  game.launch()
  fly(game)
  assert.equal(game.phase, 'dead')
  assert.equal(game.reason, 'Lost in space')
  assert.equal(game.best, 2)
  game.reset(2)
  assert.equal(game.best, 2)
  assert.equal(game.score, 0)
  assert.equal(game.phase, 'ready')
}

// Generated fields: rings stay on screen, never overlap, and no rock can ever touch a ring as it turns.
for (let seed = 1; seed <= 200; seed++) {
  const game = new Game()
  game.reset(seed)
  game.camera = -5000
  game.extend()
  assert.ok(game.planets.length > 15)
  for (const planet of game.planets) {
    const reach = planet.orbit + TUNING.magnet
    assert.ok(planet.x - reach > 0 && planet.x + reach < WIDTH)
    for (const other of game.planets) {
      if (other.id <= planet.id) continue
      assert.ok(Math.hypot(planet.x - other.x, planet.y - other.y) > reach + other.orbit + TUNING.magnet + 60)
    }
    for (const rock of game.rocks) {
      const sweep = rock.half + rock.r
      assert.ok(Math.hypot(planet.x - rock.x, planet.y - rock.y) > reach + sweep + 10)
    }
  }
}

// A run can always continue: every orbit has a launch window that reaches a higher planet.
let narrowest = Infinity
for (let seed = 1; seed <= 12; seed++) {
  const game = run(begin(seed), 0.4)
  for (let hop = 0; hop < 10; hop++) {
    const { widest, aim } = windows(game)
    narrowest = Math.min(narrowest, widest)
    assert.ok(widest >= 0.05, `seed ${seed} hop ${hop}: launch window is only ${Math.round(widest * 1000)} ms`)
    Object.assign(game, shot(game, aim))
    assert.ok(game.pos.y - game.camera >= TUNING.lead - 1, 'rocket stays below the top of the screen')
    run(game, 0.4)
  }
}

console.log(
  `PASS: fly-in, tangent launch, ring capture, height score, no tunnelling, retry, 200 generated fields, ` +
    `120 hops (narrowest launch window ${Math.round(narrowest * 1000)} ms)`
)
