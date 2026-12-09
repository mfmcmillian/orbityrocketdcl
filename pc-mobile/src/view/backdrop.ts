import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  SphereGeometry
} from 'three'
import type { Scene, Texture } from 'three'
import { WIDTH } from '../rules'

const STAR_COUNT = 1600
/** Stars repeat every `STAR_SPAN` units of climb, so the field never runs out. */
const STAR_SPAN = 4400

/** Far-off worlds drift past behind the play area, one every `WORLD_GAP` units of climb. */
const WORLD_GAP = 4200
const WORLD_DEPTH = -3800

/** The nebula painted behind everything, the star field in front of it, and a few distant worlds. */
export class Backdrop {
  private nebula: ShaderMaterial
  private stars: ShaderMaterial
  private nebulae: Texture[]
  private sector = 0
  private worlds: Mesh[] = []
  private blend = 1

  constructor(scene: Scene, nebulae: Texture[], surfaces: Texture[]) {
    this.nebulae = nebulae
    this.nebula = new ShaderMaterial({
      uniforms: {
        texA: { value: nebulae[0] },
        texB: { value: nebulae[0] },
        blend: { value: 0 },
        aspect: { value: 1 },
        scroll: { value: 0 }
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 1.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D texA;
        uniform sampler2D texB;
        uniform float blend;
        uniform float aspect;
        uniform float scroll;
        varying vec2 vUv;
        void main() {
          vec2 uv = vUv - 0.5;
          if (aspect > 1.0) uv.y /= aspect; else uv.x *= aspect;
          uv = uv * 0.86 + 0.5;
          uv.y += scroll;
          vec3 color = mix(texture2D(texA, uv).rgb, texture2D(texB, uv).rgb, blend);
          gl_FragColor = vec4(color * 0.85, 1.0);
        }`,
      depthTest: false,
      depthWrite: false
    })
    const sky = new Mesh(new PlaneGeometry(2, 2), this.nebula)
    sky.frustumCulled = false
    sky.renderOrder = -1000
    scene.add(sky)

    const position = new Float32Array(STAR_COUNT * 3)
    const look = new Float32Array(STAR_COUNT * 3)
    const tint = new Float32Array(STAR_COUNT * 3)
    let seed = 7
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      return seed / 4294967296
    }
    for (let i = 0; i < STAR_COUNT; i++) {
      position[i * 3] = WIDTH / 2 + (random() - 0.5) * 5200
      position[i * 3 + 1] = random() * STAR_SPAN
      position[i * 3 + 2] = -260 - random() ** 1.6 * 2500
      const bright = random() ** 5
      look[i * 3] = 1.2 + random() * 1.6 + bright * 2.6
      look[i * 3 + 1] = random() * 6.283
      look[i * 3 + 2] = 0.45 + random() * 0.5 + bright * 2.4
      const warm = random()
      tint[i * 3] = 0.75 + warm * 0.25
      tint[i * 3 + 1] = 0.82 + (1 - Math.abs(warm - 0.5) * 2) * 0.18
      tint[i * 3 + 2] = 1 - warm * 0.3
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(position, 3))
    geometry.setAttribute('look', new BufferAttribute(look, 3))
    geometry.setAttribute('tint', new BufferAttribute(tint, 3))

    this.stars = new ShaderMaterial({
      uniforms: { climb: { value: 0 }, time: { value: 0 }, pixelRatio: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec3 look;
        attribute vec3 tint;
        uniform float climb;
        uniform float time;
        uniform float pixelRatio;
        varying vec3 vColor;
        void main() {
          vec3 p = position;
          p.y = climb + mod(p.y - climb, ${STAR_SPAN.toFixed(1)}) - ${(STAR_SPAN / 2).toFixed(1)};
          float twinkle = 0.8 + 0.2 * sin(time * 1.9 + look.y);
          vColor = tint * look.z * twinkle;
          gl_PointSize = look.x * pixelRatio;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(vColor * smoothstep(1.0, 0.1, d), 1.0);
        }`,
      blending: AdditiveBlending,
      depthWrite: false
    })
    // Not marked transparent, so the stars are drawn before every solid object and never show through one.
    const points = new Points(geometry, this.stars)
    points.frustumCulled = false
    points.renderOrder = -900
    scene.add(points)

    const globe = new SphereGeometry(1, 48, 32)
    surfaces.forEach((map, i) => {
      // Huge, dim and off to the sides, so they read as scenery rather than somewhere to land.
      const world = new Mesh(
        globe,
        new MeshStandardMaterial({ map, color: 0x66708c, emissive: 0x070d1f, roughness: 1, metalness: 0 })
      )
      world.scale.setScalar(760 + ((i * 197) % 420))
      const side = i % 2 ? 1 : -1
      world.position.set(
        WIDTH / 2 + side * (2700 + ((i * 353) % 700)),
        i * WORLD_GAP + 1500,
        WORLD_DEPTH - ((i * 131) % 600)
      )
      world.rotation.set(0.3, i * 1.9, 0.35 - i * 0.2)
      this.worlds.push(world)
      scene.add(world)
    })
  }

  resize(aspect: number, pixelRatio: number): void {
    this.nebula.uniforms.aspect.value = aspect
    this.stars.uniforms.pixelRatio.value = pixelRatio
  }

  /** Cross-fades to the nebula of another sector. */
  setSector(sector: number): void {
    const next = ((sector % this.nebulae.length) + this.nebulae.length) % this.nebulae.length
    if (next === this.sector) return
    this.nebula.uniforms.texA.value = this.nebula.uniforms.texB.value
    this.nebula.uniforms.texB.value = this.nebulae[next]
    this.sector = next
    this.blend = 0
  }

  update(dt: number, time: number, climb: number): void {
    this.blend = Math.min(1, this.blend + dt / 2.5)
    this.nebula.uniforms.blend.value = this.blend * this.blend * (3 - 2 * this.blend)
    this.nebula.uniforms.scroll.value = climb * 0.00006
    this.stars.uniforms.climb.value = climb
    const span = this.worlds.length * WORLD_GAP
    for (const world of this.worlds) {
      // The far worlds pass slowly; one that has dropped out of sight comes round again above.
      if (world.position.y < climb - span / 2) world.position.y += span
      if (world.position.y > climb + span / 2) world.position.y -= span
      world.rotateY(dt * 0.02)
    }
    this.stars.uniforms.time.value = time
  }
}
