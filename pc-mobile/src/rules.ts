/**
 * The rules of Orbity Rocket, with no rendering. Play happens on a flat field `WIDTH` wide that climbs
 * forever; `y` grows downward, so climbing means `y` falling. The 3D view draws this field and reads `events`.
 */

export type Point = { x: number; y: number }
/** `r` is the body radius, `orbit` the radius of the ring the rocket circles on. `size` is 0 small, 1 large. */
export type Planet = Point & { id: number; r: number; orbit: number; size: number }
/** A long rock: a segment of half-length `half` along `tilt`, thickened by `r`. It turns at `spin` rad/s. */
export type Rock = Point & { id: number; r: number; half: number; tilt: number; spin: number }
export type Phase = 'ready' | 'orbit' | 'flight' | 'dead'

export type GameEvent =
  | { type: 'start' }
  | { type: 'launch' }
  /** `gained` is the score added; `skipped` counts the planets flown past to get here. */
  | { type: 'capture'; planet: Planet; gained: number; skipped: number }
  | { type: 'graze'; rock: Rock }
  | { type: 'death'; reason: string; rock?: Rock }

export const WIDTH = 480
export const HEIGHT = 760

export const TUNING = {
  flightSpeed: 1100,
  /** Orbit speed in rad/s: starts at `orbitSpeed` and gains `orbitRamp` per planet reached, up to `orbitSpeedMax`. */
  orbitSpeed: 4.4,
  orbitRamp: 0.04,
  orbitSpeedMax: 5.2,
  /** Gap between a planet's surface and its ring. */
  ringGap: 10,
  /** The rocket is caught this far outside the ring, then eases onto it. */
  magnet: 14,
  /** Where the orbited planet rests in the HEIGHT-tall window, and how close to its top the rocket may fly. */
  anchor: HEIGHT * 0.8,
  lead: HEIGHT * 0.2,
  cameraRate: 7,
  /** Height climbed per point. */
  pointHeight: 72,
  scoreRate: 28,
  maxFlight: 3.5,
  /** Passing a rock closer than this, without touching it, counts as a close call. */
  graze: 20
}

const TAU = Math.PI * 2

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = dx * dx + dy * dy
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length))
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t)
}

export function rockEnds(rock: Rock): [Point, Point] {
  const dx = Math.cos(rock.tilt) * rock.half
  const dy = Math.sin(rock.tilt) * rock.half
  return [
    { x: rock.x - dx, y: rock.y - dy },
    { x: rock.x + dx, y: rock.y + dy }
  ]
}

export function touchesRock(p: Point, rock: Rock, margin = 0): boolean {
  const [a, b] = rockEnds(rock)
  return distanceToSegment(p, a, b) <= rock.r + margin
}

export class Game {
  planets: Planet[] = []
  rocks: Rock[] = []
  pos: Point = { x: 0, y: 0 }
  velocity: Point = { x: 0, y: 0 }
  phase: Phase = 'ready'
  /** Id of the planet being orbited, or the one just left while in flight. -1 before the first catch. */
  planet = -1
  angle = 0
  direction = 1
  radius = 0
  /** Where the nose points. Eases onto the orbit tangent after a catch. */
  heading = -Math.PI / 2
  /** Top of the HEIGHT-tall window the rules keep the action in. */
  camera = 0
  score = 0
  /** The score as displayed: counts up towards `score`. */
  shown = 0
  best = 0
  hops = 0
  flightAge = 0
  deathAge = 0
  reason = ''
  seed = 1
  /** How far past the window the screen really shows. The rocket is lost only once it leaves the screen. */
  margin = { side: 24, below: 60, above: 0 }
  /** What happened since the view last looked. The view empties it. */
  events: GameEvent[] = []
  private baseY = 0
  /** Rocks the rocket has come close to this run: false while it is still beside one, true once reported. */
  private grazed = new Map<number, boolean>()

  constructor() {
    this.reset()
  }

  random(): number {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }

  reset(seed = 1): void {
    const first: Planet = { id: 0, x: WIDTH / 2, y: TUNING.anchor, r: 38, orbit: 38 + TUNING.ringGap, size: 0 }
    this.seed = seed
    this.planets = [first]
    this.rocks = []
    this.events = []
    this.grazed.clear()
    this.phase = 'ready'
    this.planet = -1
    this.direction = 1
    this.camera = 0
    this.score = 0
    this.shown = 0
    this.hops = 0
    this.flightAge = 0
    this.deathAge = 0
    this.reason = ''
    this.baseY = first.y + 2 * TUNING.pointHeight
    this.pos = { x: first.x - 14, y: HEIGHT + this.margin.below }
    this.velocity = { x: 0, y: 0 }
    this.heading = -Math.PI / 2
    this.extend()
  }

  /** Sends the rocket up from below the screen into the first planet's ring. */
  start(): void {
    if (this.phase !== 'ready') return
    this.phase = 'flight'
    this.flightAge = 0
    this.pos.y = HEIGHT + this.margin.below
    this.velocity = { x: 0, y: -TUNING.flightSpeed }
    this.events.push({ type: 'start' })
  }

  /** Leaves the ring in a straight line along the orbit tangent. */
  launch(): void {
    if (this.phase !== 'orbit') return
    this.heading = this.tangent()
    this.velocity = { x: Math.cos(this.heading) * TUNING.flightSpeed, y: Math.sin(this.heading) * TUNING.flightSpeed }
    this.phase = 'flight'
    this.flightAge = 0
    this.events.push({ type: 'launch' })
  }

  tangent(): number {
    return this.angle + (this.direction * Math.PI) / 2
  }

  orbitSpeed(): number {
    return Math.min(TUNING.orbitSpeedMax, TUNING.orbitSpeed + this.hops * TUNING.orbitRamp)
  }

  current(): Planet | undefined {
    return this.planets.find((p) => p.id === this.planet)
  }

  update(dt: number): void {
    for (const rock of this.rocks) rock.tilt += rock.spin * dt
    if (this.phase === 'dead') this.deathAge += dt
    if (this.phase === 'ready' || this.phase === 'dead') return

    this.shown = Math.min(this.score, this.shown + dt * TUNING.scoreRate)

    if (this.phase === 'orbit') this.orbit(dt)
    else this.fly(dt)

    this.follow(dt)
    this.extend()
    const floor = this.camera + HEIGHT + this.margin.below + 200
    this.planets = this.planets.filter((p) => p.id === this.planet || p.y < floor)
    this.rocks = this.rocks.filter((rock) => rock.y < floor)
  }

  private orbit(dt: number): void {
    const planet = this.current()
    if (!planet) return
    this.angle += dt * this.direction * this.orbitSpeed()
    this.radius += (planet.orbit - this.radius) * Math.min(1, dt * 14)
    this.pos = { x: planet.x + Math.cos(this.angle) * this.radius, y: planet.y + Math.sin(this.angle) * this.radius }
    const turn = ((((this.tangent() - this.heading) % TAU) + TAU + Math.PI) % TAU) - Math.PI
    this.heading += turn * Math.min(1, dt * 24)
  }

  private fly(dt: number): void {
    this.flightAge += dt
    // Small steps so a fast rocket cannot pass through a ring or a rock between frames.
    const steps = Math.max(1, Math.ceil((TUNING.flightSpeed * dt) / 4))
    for (let i = 0; i < steps; i++) {
      this.pos = { x: this.pos.x + (this.velocity.x * dt) / steps, y: this.pos.y + (this.velocity.y * dt) / steps }
      for (const rock of this.rocks) {
        if (touchesRock(this.pos, rock)) return this.die('Asteroid impact', rock)
        // A close call is only announced once the rocket is safely past the rock.
        const near = touchesRock(this.pos, rock, TUNING.graze)
        if (near && !this.grazed.has(rock.id)) this.grazed.set(rock.id, false)
        else if (!near && this.grazed.get(rock.id) === false) {
          this.grazed.set(rock.id, true)
          this.events.push({ type: 'graze', rock })
        }
      }
      const planet = this.planets.find(
        (p) => p.id !== this.planet && Math.hypot(this.pos.x - p.x, this.pos.y - p.y) <= p.orbit + TUNING.magnet
      )
      if (planet) return this.capture(planet)
    }
    const { side, below } = this.margin
    const offScreen = this.pos.x < -side || this.pos.x > WIDTH + side || this.pos.y > this.camera + HEIGHT + below + 20
    if (offScreen || this.flightAge > TUNING.maxFlight) this.die('Lost in space')
  }

  private capture(planet: Planet): void {
    const dx = this.pos.x - planet.x
    const dy = this.pos.y - planet.y
    const skipped = this.planet < 0 ? 0 : Math.max(0, planet.id - this.planet - 1)
    this.angle = Math.atan2(dy, dx)
    this.radius = Math.hypot(dx, dy)
    // Keep circling the way the rocket was already passing the planet.
    this.direction = dx * this.velocity.y - dy * this.velocity.x >= 0 ? 1 : -1
    this.planet = planet.id
    this.phase = 'orbit'
    const reached = Math.round((this.baseY - planet.y) / TUNING.pointHeight)
    const gained = Math.max(0, reached - this.score)
    if (gained > 0) {
      this.score = reached
      this.best = Math.max(this.best, this.score)
      this.hops++
    }
    this.events.push({ type: 'capture', planet, gained, skipped: gained > 0 ? skipped : 0 })
  }

  private die(reason: string, rock?: Rock): void {
    this.phase = 'dead'
    this.reason = reason
    this.deathAge = 0
    this.shown = this.score
    this.events.push({ type: 'death', reason, rock })
  }

  private follow(dt: number): void {
    const planet = this.phase === 'orbit' ? this.current() : undefined
    if (planet) this.camera += (planet.y - TUNING.anchor - this.camera) * (1 - Math.exp(-TUNING.cameraRate * dt))
    else if (this.phase === 'flight') this.camera = Math.min(this.camera, this.pos.y - TUNING.lead)
  }

  /** Builds the field past the top of the screen: planets zigzag upward, each with a rock on the far side. */
  extend(): void {
    while (this.planets[this.planets.length - 1].y > this.camera - this.margin.above - HEIGHT) {
      const prev = this.planets[this.planets.length - 1]
      const id = prev.id + 1
      const size = id % 2
      const r = size === 1 ? 48 + this.random() * 12 : 30 + this.random() * 14
      const x = prev.x <= WIDTH / 2 ? 280 + this.random() * 80 : 120 + this.random() * 80
      const y = prev.y - 250 - this.random() * 80
      this.planets.push({ id, x, y, r, orbit: r + TUNING.ringGap, size })
      if (prev.id > 0) this.placeRock(prev)
    }
  }

  private placeRock(beside: Planet): void {
    const near = this.planets.filter((p) => Math.abs(p.id - beside.id) <= 1)
    for (let attempt = 0; attempt < 8; attempt++) {
      const r = 28 + this.random() * 8
      const x = beside.x > WIDTH / 2 ? 80 + this.random() * 70 : 330 + this.random() * 70
      const y = beside.y - 60 + this.random() * 120
      const tilt = this.random() * Math.PI
      const spin = (0.15 + this.random() * 0.3) * (this.random() < 0.5 ? -1 : 1)
      // The rock sweeps a circle of radius 2r as it turns; that circle must stay clear of every ring.
      const clear = near.every((p) => Math.hypot(p.x - x, p.y - y) >= p.orbit + TUNING.magnet + 2 * r + 16)
      if (clear) {
        this.rocks.push({ id: beside.id, x, y, r, half: r, tilt, spin })
        return
      }
    }
  }
}
