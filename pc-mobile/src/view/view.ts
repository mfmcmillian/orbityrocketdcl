import {
  ACESFilmicToneMapping,
  Color,
  DirectionalLight,
  HalfFloatType,
  HemisphereLight,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { HEIGHT, WIDTH } from '../rules'
import type { Game, GameEvent } from '../rules'
import type { Assets } from './assets'
import { Backdrop } from './backdrop'
import { Shockwaves, Sparks, Trail } from './effects'
import { Planets } from './planets'
import { Rocket } from './rocket'
import { Rocks } from './rocks'

const FOV = 40
/** The camera sits below the middle of the screen and looks up the field, so the way ahead recedes. */
const TILT = 0.55
/** Points climbed per sector; each sector has its own nebula. */
export const SECTOR_LENGTH = 30
/** The part of the rules' window that must stay on screen: from just under the lowest orbit to its top. */
const NEAR_EDGE = HEIGHT - 26
const FAR_EDGE = 0
const SIDE_ROOM = 14

const SUN = new Vector3(-0.6, 0.45, 0.66).normalize()
const EMBER = new Color(1, 0.42, 0.1)
const FLARE = new Color(1, 0.85, 0.45)
const WHITE = new Color(1, 1, 1)
const SCARLET = new Color(1, 0.16, 0.06)

/** Lens finish applied to the whole picture: colour fringing towards the corners, a vignette and fine grain. */
const LensShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, fringe: { value: 0.004 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform float fringe;
    varying vec2 vUv;
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453);
    }
    void main() {
      vec2 c = vUv - 0.5;
      float d = dot(c, c);
      vec2 shift = c * d * fringe;
      vec3 color = vec3(
        texture2D(tDiffuse, vUv + shift).r,
        texture2D(tDiffuse, vUv).g,
        texture2D(tDiffuse, vUv - shift).b
      );
      color *= 1.0 - 0.55 * smoothstep(0.12, 0.6, d);
      color += (hash(gl_FragCoord.xy) - 0.5) * 0.006;
      gl_FragColor = vec4(max(color, 0.0), 1.0);
    }`
}

/** Draws the game in 3D. It reads the rules' state every frame and never changes it. */
export class View {
  readonly renderer: WebGLRenderer
  /** Lower the picture's resolution when frames run long. Off for scripted captures. */
  adaptive = true
  private scene = new Scene()
  private camera = new PerspectiveCamera(FOV, 1, 20, 9000)
  private composer: EffectComposer
  private bloom: UnrealBloomPass
  private lens: ShaderPass
  private backdrop: Backdrop
  private planets: Planets
  private rocks: Rocks
  private rocket: Rocket
  private trail: Trail
  private sparks: Sparks
  private waves: Shockwaves
  private size = new Vector2(1, 1)
  private pixelRatio = 1
  private maxPixelRatio = 1
  private distance = 1200
  /** How far below the top of the rules' window the camera looks. */
  private focus = HEIGHT / 2
  private time = 0
  private shake = 0
  private kick = 0
  private flash = 0
  private sway = 0
  private exhaust = 0
  private slow = 0
  private frameMs = 16
  private scratch = new Vector3()
  private target = new Vector3()

  constructor(canvas: HTMLCanvasElement, assets: Assets) {
    this.renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    this.renderer.toneMapping = ACESFilmicToneMapping

    const touch = matchMedia('(pointer: coarse)').matches
    this.maxPixelRatio = Math.min(window.devicePixelRatio || 1, touch ? 1.75 : 2)
    this.pixelRatio = this.maxPixelRatio

    const pmrem = new PMREMGenerator(this.renderer)
    const reflections = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    pmrem.dispose()

    const sun = new DirectionalLight(0xfff0dc, 3.6)
    sun.position.copy(SUN)
    this.scene.add(sun, new HemisphereLight(0x6f8cff, 0x2a1638, 0.45))

    this.backdrop = new Backdrop(
      this.scene,
      assets.nebulae,
      assets.skins.flat().map((skin) => skin.map)
    )
    this.planets = new Planets(this.scene, assets)
    this.rocks = new Rocks(this.scene, assets.rock)
    this.trail = new Trail(this.scene)
    this.rocket = new Rocket(reflections)
    this.rocket.group.visible = false
    this.scene.add(this.rocket.group)
    this.sparks = new Sparks(this.scene)
    this.waves = new Shockwaves(this.scene)

    const buffer = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: touch ? 0 : 4 })
    this.composer = new EffectComposer(this.renderer, buffer)
    this.bloom = new UnrealBloomPass(new Vector2(1, 1), 0.4, 0.5, 1)
    this.lens = new ShaderPass(LensShader)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.composer.addPass(this.bloom)
    this.composer.addPass(this.lens)
    this.composer.addPass(new OutputPass())
  }

  /**
   * Fits the field to the screen and returns how far past the rules' window the screen shows, in field
   * units: to each side at mid-height, below the window, and above it.
   */
  resize(width: number, height: number): { side: number; below: number; above: number } {
    this.size.set(width, height)
    this.applyResolution()
    this.camera.aspect = width / height

    // Move in until the near edge of the play area fills the screen, sideways or top to bottom, whichever
    // comes first, and rest that edge on the bottom of the screen. Spare room shows more of the way ahead.
    this.distance = 1200
    this.focus = HEIGHT / 2
    for (let i = 0; i < 24; i++) {
      this.aim(0, 0, FOV)
      const near = this.scratch.set(WIDTH / 2, -NEAR_EDGE, 0).project(this.camera).y
      const far = this.scratch.set(WIDTH / 2, -FAR_EDGE, 0).project(this.camera).y
      const corner = Math.abs(this.scratch.set(-SIDE_ROOM, -NEAR_EDGE, 0).project(this.camera).x)
      const zoom = Math.min(1.94 / (far - near), 1 / corner)
      this.distance /= zoom ** 0.7
      // On a tall screen, lift the action off the bottom edge, where thumbs are.
      const rest = -0.97 + Math.max(0, Math.min(0.26, 1.94 - (far - near)))
      this.focus -= (((near - rest) * (NEAR_EDGE - FAR_EDGE)) / (far - near)) * 0.7
    }
    this.aim(0, 0, FOV)

    const centre = this.ground(0, 0)
    const edge = this.ground(1, 0)
    const bottom = this.ground(0, -1)
    const top = this.ground(0, 1)
    return {
      side: Math.max(24, Math.min(560, edge.x - centre.x - WIDTH / 2)),
      below: Math.max(40, -bottom.y - HEIGHT),
      above: Math.max(0, Math.min(2200, top.y))
    }
  }

  /** Where a field point appears on screen, in CSS pixels. */
  project(x: number, y: number): { x: number; y: number } {
    this.scratch.set(x, -y, 0).project(this.camera)
    return { x: ((this.scratch.x + 1) / 2) * this.size.x, y: ((1 - this.scratch.y) / 2) * this.size.y }
  }

  handle(game: Game, events: GameEvent[]): void {
    const x = game.pos.x
    const y = -game.pos.y
    for (const event of events) {
      if (event.type === 'start') {
        this.trail.clear()
        this.kick = 1
      } else if (event.type === 'launch') {
        this.kick = 1
        this.shake = Math.max(this.shake, 0.18)
        this.sparks.burst(x, y, 16, 190, FLARE, 7, 0.5)
      } else if (event.type === 'capture') {
        const { planet } = event
        const color = this.planets.skinOf(planet).atmosphere
        this.planets.pulse(planet.id)
        this.waves.spawn(planet.x, -planet.y, planet.orbit, planet.orbit + 46 + event.gained * 4, color, 0.55, 1.7)
        this.sparks.burst(planet.x, -planet.y, 22 + Math.min(30, event.gained * 5), 150, color, 6, 0.8, planet.orbit)
        this.sparks.burst(x, y, 10, 120, WHITE, 5, 0.4)
        this.shake = Math.max(this.shake, 0.12 + Math.min(0.2, event.skipped * 0.1))
      } else if (event.type === 'graze') {
        this.shake = Math.max(this.shake, 0.4)
        this.sparks.burst(x, y, 18, 260, FLARE, 5, 0.45)
      } else if (event.type === 'death' && !event.rock) {
        // Out of reach of every planet: the engine gives out with a puff rather than a bang.
        this.shake = Math.max(this.shake, 0.3)
        this.sparks.burst(x, y, 36, 150, EMBER, 9, 1.1)
        this.sparks.burst(x, y, 14, 90, WHITE, 6, 0.7)
        this.waves.spawn(x, y, 6, 70, EMBER, 0.5, 2.5)
      } else if (event.type === 'death') {
        this.shake = 1
        this.flash = 1
        this.slow = 0.5
        this.sparks.burst(x, y, 80, 520, FLARE, 7, 1.1)
        this.sparks.burst(x, y, 60, 300, EMBER, 8, 1.5)
        this.sparks.burst(x, y, 40, 760, WHITE, 4.5, 0.6)
        this.sparks.burst(x, y, 26, 120, SCARLET, 11, 1.8)
        this.waves.spawn(x, y, 8, 170, FLARE, 0.6, 3)
        this.waves.spawn(x, y, 4, 90, WHITE, 0.35, 3.5)
      }
    }
  }

  update(game: Game, realDt: number): void {
    // A crash plays its first moments in slow motion.
    this.slow = Math.max(0, this.slow - realDt)
    const dt = realDt * (this.slow > 0 ? 0.35 : 1)
    this.time += dt
    this.measure(realDt)

    const flying = game.phase === 'flight'
    const alive = flying || game.phase === 'orbit'

    this.planets.update(game.planets, game.phase === 'orbit' ? game.planet : -1, dt)
    this.rocks.update(game.rocks, dt)

    this.rocket.group.visible = alive
    if (alive) {
      const orbiting = flying ? 0 : game.direction
      this.rocket.update(dt, this.time, game.pos.x, game.pos.y, game.heading, orbiting, flying ? 1 : 0.2)
      this.rocket.group.updateMatrixWorld()
      const nozzle = this.rocket.nozzle(this.scratch)
      this.trail.update(this.time, nozzle.x, nozzle.y, flying ? 1 : 0.45)
      this.exhaust += dt * (flying ? 110 : 34)
      const back = game.heading + Math.PI
      while (this.exhaust >= 1) {
        this.exhaust--
        const spread = back + (Math.random() - 0.5) * 0.7
        const speed = 60 + Math.random() * 150
        this.sparks.emit(
          nozzle.x,
          nozzle.y,
          (Math.random() - 0.5) * 4,
          Math.cos(spread) * speed,
          -Math.sin(spread) * speed,
          (Math.random() - 0.5) * 40,
          Math.random() < 0.3 ? FLARE : EMBER,
          3 + Math.random() * 4,
          0.25 + Math.random() * 0.35,
          2.5
        )
      }
    } else {
      this.trail.update(this.time, 0, 0, 0)
    }
    this.sparks.update(dt)
    this.waves.update(dt)

    this.shake = Math.max(0, this.shake - realDt * 1.9)
    this.kick = Math.max(0, this.kick - realDt * 2.4)
    this.flash = Math.max(0, this.flash - realDt * 3)
    const lateral = alive ? (game.pos.x - WIDTH / 2) * 0.12 : Math.sin(this.time * 0.25) * 10
    this.sway += (lateral - this.sway) * Math.min(1, realDt * 3)
    this.aim(this.sway, game.camera, FOV + this.kick * this.kick * 2.2)
    const tremor = this.shake * this.shake * 16
    this.camera.position.x += Math.sin(this.time * 91) * tremor
    this.camera.position.y += Math.cos(this.time * 77) * tremor
    this.camera.rotateZ(Math.sin(this.time * 63) * tremor * 0.0016 - this.sway * 0.0006)

    this.camera.updateMatrixWorld()
    this.planets.sun.copy(SUN).transformDirection(this.camera.matrixWorldInverse)
    this.backdrop.setSector(Math.floor(game.score / SECTOR_LENGTH))
    this.backdrop.update(dt, this.time, this.target.y)
    this.renderer.toneMappingExposure = 1 + this.flash * 0.45
    this.lens.uniforms.time.value = this.time % 10
    this.lens.uniforms.fringe.value = 0.004 + this.shake * 0.05
  }

  render(): void {
    this.composer.render()
  }

  /** Points the camera at the rules' window, whose top is at field height `top`. */
  private aim(sway: number, top: number, fov: number): void {
    this.target.set(WIDTH / 2 + sway, -(top + this.focus), 0)
    this.camera.fov = fov
    this.camera.position.set(
      this.target.x,
      this.target.y - Math.sin(TILT) * this.distance,
      Math.cos(TILT) * this.distance
    )
    this.camera.up.set(0, 1, 0)
    this.camera.lookAt(this.target)
    this.camera.updateProjectionMatrix()
    this.camera.updateMatrixWorld()
  }

  /** The field point under a screen position given in clip space (-1..1), with y up. */
  private ground(clipX: number, clipY: number): { x: number; y: number } {
    const from = this.camera.position
    const ray = new Vector3(clipX, clipY, 0.5).unproject(this.camera).sub(from)
    if (ray.z > -1e-6) return { x: from.x + ray.x * 1e6, y: from.y + ray.y * 1e6 }
    const t = -from.z / ray.z
    return { x: from.x + ray.x * t, y: from.y + ray.y * t }
  }

  private applyResolution(): void {
    const { x: width, y: height } = this.size
    this.renderer.setPixelRatio(this.pixelRatio)
    this.renderer.setSize(width, height, false)
    this.composer.setPixelRatio(this.pixelRatio)
    this.composer.setSize(width, height)
    this.backdrop.resize(width / height, this.pixelRatio)
    this.sparks.resize((height * this.pixelRatio) / (2 * Math.tan((FOV * Math.PI) / 360)))
  }

  private measure(dt: number): void {
    // One long frame, such as a shader compiling, is not a reason to drop resolution; a slow stretch is.
    this.frameMs += (Math.min(dt * 1000, 50) - this.frameMs) * 0.03
    if (!this.adaptive || this.frameMs < 24 || this.pixelRatio <= 1) return
    this.pixelRatio = Math.max(1, this.pixelRatio - 0.25)
    this.frameMs = 16
    this.applyResolution()
  }
}
