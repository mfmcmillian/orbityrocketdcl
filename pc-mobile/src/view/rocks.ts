import { IcosahedronGeometry, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three'
import type { BufferGeometry, Scene, Texture } from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Rock } from '../rules'

const Z = new Vector3(0, 0, 1)
const X = new Vector3(1, 0, 0)
const SHAPES = 4

function hash(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed, 144665)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** Smooth noise in 0..1 over 3D space. */
function noise(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const zi = Math.floor(z)
  const ease = (t: number) => t * t * (3 - 2 * t)
  const u = ease(x - xi)
  const v = ease(y - yi)
  const w = ease(z - zi)
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t
  const corner = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz, seed)
  return lerp(
    lerp(lerp(corner(0, 0, 0), corner(1, 0, 0), u), lerp(corner(0, 1, 0), corner(1, 1, 0), u), v),
    lerp(lerp(corner(0, 0, 1), corner(1, 0, 1), u), lerp(corner(0, 1, 1), corner(1, 1, 1), u), v),
    w
  )
}

/**
 * A lumpy rock that fills the capsule the rules collide against: for a rock of radius 1 and half-length 1
 * it reaches 2 along x and 1 across, so what the player sees is what the rocket can hit.
 */
function rockGeometry(seed: number): BufferGeometry {
  const geometry = mergeVertices(new IcosahedronGeometry(1, 12))
  const position = geometry.getAttribute('position')
  const p = new Vector3()
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i)
    const lumps = noise(p.x * 1.3 + 9, p.y * 1.3 + 9, p.z * 1.3 + 9, seed) - 0.5
    const bumps = noise(p.x * 3.1 + 20, p.y * 3.1 + 20, p.z * 3.1 + 20, seed) - 0.5
    const grit = noise(p.x * 8 + 40, p.y * 8 + 40, p.z * 8 + 40, seed) - 0.5
    const swell = 0.9 + lumps * 0.34 + bumps * 0.16 + grit * 0.04
    const stretch = Math.max(-1, Math.min(1, p.x * 1.35))
    position.setXYZ(i, p.x * swell + stretch * 0.95, p.y * swell, p.z * swell * 0.9)
  }
  geometry.computeVertexNormals()
  return geometry
}

type Boulder = { mesh: Mesh; tumble: number; rate: number }

/** Draws the asteroids: each turns on the field as the rules say, and slowly rolls about its long axis. */
export class Rocks {
  private scene: Scene
  private shapes: BufferGeometry[]
  private material: MeshStandardMaterial
  /** Keyed by the rules' own rock objects: a new run reuses the ids for rocks of other sizes. */
  private boulders = new Map<Rock, Boulder>()
  private turn = new Quaternion()
  private roll = new Quaternion()

  constructor(scene: Scene, texture: Texture) {
    this.scene = scene
    this.shapes = Array.from({ length: SHAPES }, (_, i) => rockGeometry(i + 1))
    this.material = new MeshStandardMaterial({
      map: texture,
      bumpMap: texture,
      bumpScale: 2.5,
      color: 0xd9a274,
      roughness: 0.95,
      metalness: 0.05
    })
  }

  update(rocks: Rock[], dt: number): void {
    const alive = new Set(rocks)
    for (const rock of rocks) {
      let boulder = this.boulders.get(rock)
      if (!boulder) {
        const mesh = new Mesh(this.shapes[rock.id % SHAPES], this.material)
        mesh.scale.setScalar(rock.r)
        boulder = { mesh, tumble: rock.id * 1.7, rate: 0.25 + (rock.id % 5) * 0.08 }
        this.boulders.set(rock, boulder)
        this.scene.add(mesh)
      }
      boulder.tumble += boulder.rate * dt
      boulder.mesh.position.set(rock.x, -rock.y, 0)
      this.turn.setFromAxisAngle(Z, -rock.tilt)
      this.roll.setFromAxisAngle(X, boulder.tumble)
      boulder.mesh.quaternion.copy(this.turn).multiply(this.roll)
    }
    for (const [rock, boulder] of this.boulders) {
      if (alive.has(rock)) continue
      this.scene.remove(boulder.mesh)
      this.boulders.delete(rock)
    }
  }
}
