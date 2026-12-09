import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderMaterial
} from 'three'
import type { Scene } from 'three'
import { RING_PAD, ringMaterial } from './planets'

const TRAIL_SAMPLES = 120
const TRAIL_LIFE = 0.42
const TRAIL_WIDTH = 8.5

/** The ribbon of exhaust the rocket leaves behind. */
export class Trail {
  private samples: { x: number; y: number; born: number; power: number }[] = []
  private position = new Float32Array(TRAIL_SAMPLES * 2 * 3)
  /** Per vertex: life left (1 new, 0 gone), which edge of the ribbon it is (-1 or 1), and brightness. */
  private shade = new Float32Array(TRAIL_SAMPLES * 2 * 3)
  private geometry = new BufferGeometry()

  constructor(scene: Scene) {
    const index: number[] = []
    for (let i = 0; i < TRAIL_SAMPLES - 1; i++) {
      const a = i * 2
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    this.geometry.setIndex(index)
    this.geometry.setAttribute('position', new BufferAttribute(this.position, 3).setUsage(DynamicDrawUsage))
    this.geometry.setAttribute('shade', new BufferAttribute(this.shade, 3).setUsage(DynamicDrawUsage))
    this.geometry.setDrawRange(0, 0)
    const material = new ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec3 shade;
        varying vec3 vShade;
        void main() {
          vShade = shade;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vShade;
        void main() {
          float life = vShade.x;
          float core = 1.0 - abs(vShade.y);
          vec3 color = mix(vec3(1.0, 0.36, 0.05), vec3(1.0, 0.84, 0.25), sqrt(life));
          color = mix(color, vec3(1.0, 0.97, 0.8), pow(core, 3.0) * life);
          gl_FragColor = vec4(color * smoothstep(0.0, 0.55, core) * life * vShade.z * 1.9, 1.0);
        }`,
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
      side: DoubleSide
    })
    const mesh = new Mesh(this.geometry, material)
    mesh.frustumCulled = false
    mesh.renderOrder = 3
    scene.add(mesh)
  }

  clear(): void {
    this.samples.length = 0
    this.geometry.setDrawRange(0, 0)
  }

  /** Adds the engine's position at `time`, burning at `power` (0 to 1); at 0 the ribbon is left to burn out. */
  update(time: number, x: number, y: number, power: number): void {
    const samples = this.samples
    const last = samples[samples.length - 1]
    if (power > 0 && (!last || Math.hypot(x - last.x, y - last.y) > 2.5)) samples.push({ x, y, born: time, power })
    while (samples.length && (time - samples[0].born > TRAIL_LIFE || samples.length > TRAIL_SAMPLES)) samples.shift()

    const count = samples.length
    for (let i = 0; i < count; i++) {
      const before = samples[Math.max(0, i - 1)]
      const after = samples[Math.min(count - 1, i + 1)]
      const dx = after.x - before.x
      const dy = after.y - before.y
      const length = Math.hypot(dx, dy) || 1
      const life = Math.max(0, 1 - (time - samples[i].born) / TRAIL_LIFE)
      const { power } = samples[i]
      const half = TRAIL_WIDTH * (0.25 + 0.75 * life ** 0.7) * (0.5 + 0.5 * power)
      const nx = (-dy / length) * half
      const ny = (dx / length) * half
      this.position.set([samples[i].x + nx, samples[i].y + ny, -2, samples[i].x - nx, samples[i].y - ny, -2], i * 6)
      this.shade.set([life, -1, power, life, 1, power], i * 6)
    }
    this.geometry.getAttribute('position').needsUpdate = true
    this.geometry.getAttribute('shade').needsUpdate = true
    this.geometry.setDrawRange(0, Math.max(0, count - 1) * 6)
  }
}

const MAX_PARTICLES = 1400

/** Glowing sparks: exhaust, catch bursts, explosions. */
export class Sparks {
  private count = 0
  private position = new Float32Array(MAX_PARTICLES * 3)
  private velocity = new Float32Array(MAX_PARTICLES * 3)
  /** rgb and brightness. */
  private color = new Float32Array(MAX_PARTICLES * 4)
  private tint = new Float32Array(MAX_PARTICLES * 3)
  private size = new Float32Array(MAX_PARTICLES)
  private girth = new Float32Array(MAX_PARTICLES)
  private age = new Float32Array(MAX_PARTICLES)
  private life = new Float32Array(MAX_PARTICLES)
  private drag = new Float32Array(MAX_PARTICLES)
  private geometry = new BufferGeometry()
  private material: ShaderMaterial

  constructor(scene: Scene) {
    this.geometry.setAttribute('position', new BufferAttribute(this.position, 3).setUsage(DynamicDrawUsage))
    this.geometry.setAttribute('glow', new BufferAttribute(this.color, 4).setUsage(DynamicDrawUsage))
    this.geometry.setAttribute('size', new BufferAttribute(this.size, 1).setUsage(DynamicDrawUsage))
    this.geometry.setDrawRange(0, 0)
    this.material = new ShaderMaterial({
      uniforms: { scale: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 glow;
        attribute float size;
        uniform float scale;
        varying vec4 vGlow;
        void main() {
          vGlow = glow;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * scale / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vGlow;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float disc = smoothstep(1.0, 0.0, d);
          gl_FragColor = vec4(vGlow.rgb * vGlow.a * disc * disc, 1.0);
        }`,
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true
    })
    const points = new Points(this.geometry, this.material)
    points.frustumCulled = false
    points.renderOrder = 4
    scene.add(points)
  }

  /** `scale` converts a size in field units to pixels at distance 1: viewport height / (2 tan(fov / 2)). */
  resize(scale: number): void {
    this.material.uniforms.scale.value = scale
  }

  emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    color: Color,
    size: number,
    life: number,
    drag = 1.5
  ): void {
    if (this.count === MAX_PARTICLES) return
    const i = this.count++
    this.position.set([x, y, z], i * 3)
    this.velocity.set([vx, vy, vz], i * 3)
    this.tint.set([color.r, color.g, color.b], i * 3)
    this.girth[i] = size
    this.age[i] = 0
    this.life[i] = life
    this.drag[i] = drag
  }

  /** Throws `count` sparks outward from a point; `ring` starts them on a circle of that radius. */
  burst(x: number, y: number, count: number, speed: number, color: Color, size: number, life: number, ring = 0): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const s = speed * (0.25 + Math.random() * 0.75)
      const lift = (Math.random() - 0.5) * s * 0.6
      this.emit(
        x + Math.cos(a) * ring,
        y + Math.sin(a) * ring,
        0,
        Math.cos(a) * s,
        Math.sin(a) * s,
        lift,
        color,
        size * (0.5 + Math.random()),
        life * (0.5 + Math.random() * 0.5)
      )
    }
  }

  update(dt: number): void {
    for (let i = 0; i < this.count;) {
      this.age[i] += dt
      if (this.age[i] >= this.life[i]) {
        this.swap(i, --this.count)
        continue
      }
      const slow = Math.exp(-this.drag[i] * dt)
      for (let k = 0; k < 3; k++) {
        this.velocity[i * 3 + k] *= slow
        this.position[i * 3 + k] += this.velocity[i * 3 + k] * dt
      }
      const left = 1 - this.age[i] / this.life[i]
      this.color.set([this.tint[i * 3], this.tint[i * 3 + 1], this.tint[i * 3 + 2], left * left * 1.5], i * 4)
      this.size[i] = this.girth[i] * (0.4 + 0.6 * left)
      i++
    }
    this.geometry.getAttribute('position').needsUpdate = true
    this.geometry.getAttribute('glow').needsUpdate = true
    this.geometry.getAttribute('size').needsUpdate = true
    this.geometry.setDrawRange(0, this.count)
  }

  private swap(to: number, from: number): void {
    if (to === from) return
    for (let k = 0; k < 3; k++) {
      this.position[to * 3 + k] = this.position[from * 3 + k]
      this.velocity[to * 3 + k] = this.velocity[from * 3 + k]
      this.tint[to * 3 + k] = this.tint[from * 3 + k]
    }
    this.girth[to] = this.girth[from]
    this.age[to] = this.age[from]
    this.life[to] = this.life[from]
    this.drag[to] = this.drag[from]
  }
}

type Wave = { mesh: Mesh; material: ShaderMaterial; age: number; life: number; from: number; to: number; power: number }

/** Rings of light that spread from a catch or an explosion. */
export class Shockwaves {
  private waves: Wave[] = []

  constructor(scene: Scene, count = 6) {
    const quad = new PlaneGeometry(2, 2)
    for (let i = 0; i < count; i++) {
      const material = ringMaterial(new Color())
      material.uniforms.solid.value = 1
      const mesh = new Mesh(quad, material)
      mesh.visible = false
      mesh.renderOrder = 5
      scene.add(mesh)
      this.waves.push({ mesh, material, age: 1, life: 1, from: 0, to: 0, power: 0 })
    }
  }

  spawn(x: number, y: number, from: number, to: number, color: Color, life: number, power: number): void {
    const wave = this.waves.find((w) => !w.mesh.visible) ?? this.waves[0]
    wave.mesh.position.set(x, y, 1)
    wave.mesh.visible = true
    ;(wave.material.uniforms.color.value as Color).copy(color)
    Object.assign(wave, { age: 0, life, from, to, power })
  }

  update(dt: number): void {
    for (const wave of this.waves) {
      if (!wave.mesh.visible) continue
      wave.age += dt
      const t = wave.age / wave.life
      if (t >= 1) {
        wave.mesh.visible = false
        continue
      }
      const radius = wave.from + (wave.to - wave.from) * (1 - (1 - t) ** 3)
      wave.mesh.scale.setScalar(radius * RING_PAD)
      wave.material.uniforms.thickness.value = (1.2 + 5 * (1 - t)) / (radius * RING_PAD)
      wave.material.uniforms.power.value = wave.power * (1 - t) ** 2
    }
  }
}
