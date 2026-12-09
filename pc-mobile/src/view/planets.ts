import {
  AdditiveBlending,
  BackSide,
  Color,
  FrontSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3
} from 'three'
import type { Scene } from 'three'
import type { Planet } from '../rules'
import type { Assets, PlanetSkin } from './assets'

const sphere = new SphereGeometry(1, 64, 40)
const quad = new PlaneGeometry(2, 2)
/** The ring quad is this much larger than the ring, leaving room for its glow. */
export const RING_PAD = 1.3
const HALO_SCALE = 1.28

const atmosphereVertex = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`

/** A thin bright edge on the lit side of the planet. */
const rimFragment = /* glsl */ `
  uniform vec3 color;
  uniform vec3 sun;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vec3 n = normalize(vNormal);
    float rim = pow(1.0 - max(dot(n, normalize(vView)), 0.0), 2.6);
    float lit = 0.2 + 0.8 * smoothstep(-0.25, 0.6, dot(n, sun));
    gl_FragColor = vec4(color * rim * lit * 1.5, 1.0);
  }`

/** The soft glow of air around the planet, drawn on the inside of a larger shell. */
const haloFragment = /* glsl */ `
  uniform vec3 color;
  uniform vec3 sun;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vec3 n = normalize(vNormal);
    float depth = max(-dot(n, normalize(vView)), 0.0);
    float glow = pow(smoothstep(0.0, ${Math.sqrt(1 - 1 / HALO_SCALE ** 2).toFixed(3)}, depth), 2.4);
    float lit = 0.3 + 0.7 * smoothstep(-0.6, 0.6, dot(normalize(n.xy + 1e-5), normalize(sun.xy)));
    gl_FragColor = vec4(color * glow * lit * 0.9, 1.0);
  }`

const ringVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`

/** A ring of dashes with a soft glow. `solid` turns it into the unbroken ring used for shockwaves. */
export const ringFragment = /* glsl */ `
  uniform vec3 color;
  uniform float dashes;
  uniform float turn;
  uniform float thickness;
  uniform float power;
  uniform float solid;
  varying vec2 vUv;
  void main() {
    float r = length(vUv);
    float off = abs(r - ${(1 / RING_PAD).toFixed(4)});
    float aa = fwidth(r) * 1.5;
    float band = 1.0 - smoothstep(thickness, thickness + aa, off);
    float glow = exp(-off * off / (thickness * thickness * 10.0)) * 0.18;
    float d = fract(atan(vUv.y, vUv.x) / 6.2831853 * dashes + turn);
    float dash = max(solid, smoothstep(0.0, 0.07, d) * (1.0 - smoothstep(0.56, 0.63, d)));
    gl_FragColor = vec4(color * (band + glow) * dash * power, 1.0);
  }`

export function ringMaterial(color: Color): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      color: { value: color },
      dashes: { value: 16 },
      turn: { value: 0 },
      thickness: { value: 0.02 },
      power: { value: 1 },
      solid: { value: 0 }
    },
    vertexShader: ringVertex,
    fragmentShader: ringFragment,
    blending: AdditiveBlending,
    depthWrite: false,
    transparent: true
  })
}

type Body = {
  group: Group
  globe: Mesh
  ring: Mesh
  ringMaterial: ShaderMaterial
  spin: number
  /** 1 while the rocket circles this planet, easing to 0 otherwise. */
  held: number
  /** Jumps to 1 on a catch and fades. */
  pulse: number
  skin: PlanetSkin
}

/** Draws each planet of the field: a textured globe with air around it and its ring of dashes. */
export class Planets {
  private scene: Scene
  /** Keyed by the rules' own planet objects: a new run reuses the ids for planets in other places. */
  private bodies = new Map<Planet, Body>()
  private surfaces = new Map<PlanetSkin, MeshStandardMaterial>()
  private rims = new Map<PlanetSkin, ShaderMaterial>()
  private halos = new Map<PlanetSkin, ShaderMaterial>()
  private assets: Assets
  /** Direction to the sun in view space, shared by every atmosphere. */
  readonly sun = new Vector3(0, 0, 1)

  constructor(scene: Scene, assets: Assets) {
    this.scene = scene
    this.assets = assets
    for (const skin of assets.skins.flat()) {
      this.surfaces.set(
        skin,
        new MeshStandardMaterial({
          map: skin.map,
          roughness: 0.9,
          metalness: 0,
          emissive: skin.glow ? 0xffffff : 0x000000,
          emissiveMap: skin.glow ?? null,
          emissiveIntensity: skin.glowStrength
        })
      )
      const air = (fragmentShader: string, inside: boolean) =>
        new ShaderMaterial({
          uniforms: { color: { value: skin.atmosphere }, sun: { value: this.sun } },
          vertexShader: atmosphereVertex,
          fragmentShader,
          blending: AdditiveBlending,
          side: inside ? BackSide : FrontSide,
          depthWrite: false,
          transparent: true
        })
      this.rims.set(skin, air(rimFragment, false))
      this.halos.set(skin, air(haloFragment, true))
    }
  }

  skinOf(planet: Planet): PlanetSkin {
    const skins = this.assets.skins[planet.size]
    // The first planet is always the red one; after that the skins vary without an obvious pattern.
    return planet.id === 0 ? skins[0] : skins[(Math.imul(planet.id, 2654435761) >>> 28) % skins.length]
  }

  private add(planet: Planet): Body {
    const skin = this.skinOf(planet)
    const group = new Group()
    group.position.set(planet.x, -planet.y, 0)

    const globe = new Mesh(sphere, this.surfaces.get(skin))
    globe.scale.setScalar(planet.r)
    globe.rotation.set(0.25, planet.id * 2.4, ((planet.id * 37) % 9) * 0.07 - 0.28)
    const rim = new Mesh(sphere, this.rims.get(skin))
    rim.scale.setScalar(planet.r * 1.012)
    const halo = new Mesh(sphere, this.halos.get(skin))
    halo.scale.setScalar(planet.r * HALO_SCALE)

    const material = ringMaterial(new Color(1, 1, 1))
    material.uniforms.dashes.value = Math.round((Math.PI * 2 * planet.orbit) / 21)
    material.uniforms.thickness.value = 1.25 / (planet.orbit * RING_PAD)
    const ring = new Mesh(quad, material)
    ring.scale.setScalar(planet.orbit * RING_PAD)
    ring.renderOrder = 2

    group.add(globe, rim, halo, ring)
    this.scene.add(group)
    const body = {
      group,
      globe,
      ring,
      ringMaterial: material,
      spin: 0.1 + ((planet.id * 13) % 7) * 0.02,
      held: 0,
      pulse: 0,
      skin
    }
    this.bodies.set(planet, body)
    return body
  }

  /** Marks a catch so the planet's ring flashes. */
  pulse(planet: Planet): void {
    const body = this.bodies.get(planet)
    if (body) body.pulse = 1
  }

  update(planets: Planet[], held: number, dt: number): void {
    const alive = new Set(planets)
    for (const planet of planets) {
      const body = this.bodies.get(planet) ?? this.add(planet)
      body.globe.rotateY(body.spin * dt)
      body.held += ((planet.id === held ? 1 : 0) - body.held) * Math.min(1, dt * 8)
      body.pulse = Math.max(0, body.pulse - dt * 2.2)
      const uniforms = body.ringMaterial.uniforms
      uniforms.turn.value += dt * (0.05 + body.held * 0.25)
      uniforms.power.value = 1.1 + body.held * 0.9 + body.pulse * 1.6
      const color = uniforms.color.value as Color
      color.setRGB(1, 1, 1).lerp(body.skin.atmosphere, 0.25 + body.held * 0.35)
      body.ring.scale.setScalar(planet.orbit * RING_PAD * (1 + body.pulse * 0.06))
    }
    for (const [planet, body] of this.bodies) {
      if (alive.has(planet)) continue
      this.scene.remove(body.group)
      body.ringMaterial.dispose()
      this.bodies.delete(planet)
    }
  }
}
