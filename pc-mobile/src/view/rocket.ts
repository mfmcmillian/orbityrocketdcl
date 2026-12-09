import {
  AdditiveBlending,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  PointLight,
  Quaternion,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector2,
  Vector3
} from 'three'
import type { Texture } from 'three'

/** Length of the rocket in field units. The model is built one unit long, nose towards +Y. */
export const ROCKET_LENGTH = 52
/** Where the exhaust leaves the engine, in model units. */
const NOZZLE_Y = -0.47

const Z = new Vector3(0, 0, 1)
const Y = new Vector3(0, 1, 0)

function softDot(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.25, 'rgba(255,255,255,0.55)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 128, 128)
  return new CanvasTexture(canvas)
}

/** The rocket: hull, nose, fins, porthole and engine, with a flame and a light that follow the throttle. */
export class Rocket {
  readonly group = new Group()
  readonly light = new PointLight(0xffa24a, 0, 420, 1.7)
  private model = new Group()
  private flame: Mesh
  private flameMaterial: ShaderMaterial
  private glow: Sprite
  private throttle = 0
  private bank = 0
  private turn = new Quaternion()
  private roll = new Quaternion()

  constructor(reflections: Texture) {
    const hull = new MeshStandardMaterial({
      color: 0xd6dae2,
      roughness: 0.3,
      metalness: 0.25,
      envMap: reflections,
      envMapIntensity: 0.6
    })
    const paint = new MeshStandardMaterial({
      color: 0xe32630,
      roughness: 0.35,
      metalness: 0.2,
      envMap: reflections,
      envMapIntensity: 0.8
    })
    const steel = new MeshStandardMaterial({
      color: 0x3a3f4a,
      roughness: 0.4,
      metalness: 0.9,
      envMap: reflections,
      side: DoubleSide
    })
    const glass = new MeshStandardMaterial({
      color: 0x06202f,
      roughness: 0.08,
      metalness: 0.3,
      envMap: reflections,
      emissive: 0x2fbfff,
      emissiveIntensity: 1.3
    })

    const profile = (points: number[][]) =>
      new LatheGeometry(
        points.map(([r, y]) => new Vector2(r, y)),
        40
      )
    const body = new Mesh(
      profile([
        [0.0, -0.37],
        [0.09, -0.37],
        [0.135, -0.3],
        [0.162, -0.16],
        [0.168, 0.0],
        [0.158, 0.12],
        [0.132, 0.23]
      ]),
      hull
    )
    const nose = new Mesh(
      profile([
        [0.132, 0.23],
        [0.108, 0.325],
        [0.074, 0.41],
        [0.036, 0.472],
        [0.0, 0.5]
      ]),
      paint
    )
    const band = new Mesh(new CylinderGeometry(0.166, 0.158, 0.04, 40, 1, true), paint)
    band.position.y = -0.2

    const nozzle = new Mesh(new CylinderGeometry(0.075, 0.115, 0.1, 28, 1, true), steel)
    nozzle.position.y = -0.42

    const finShape = new Shape()
    finShape.moveTo(0.12, -0.1)
    finShape.quadraticCurveTo(0.3, -0.26, 0.335, -0.5)
    finShape.lineTo(0.27, -0.44)
    finShape.lineTo(0.11, -0.36)
    finShape.closePath()
    const finGeometry = new ExtrudeGeometry(finShape, {
      depth: 0.028,
      bevelEnabled: true,
      bevelSize: 0.008,
      bevelThickness: 0.008,
      bevelSegments: 2
    })
    finGeometry.translate(0, 0, -0.014)
    for (let i = 0; i < 3; i++) {
      const fin = new Mesh(finGeometry, paint)
      fin.rotation.y = (i * Math.PI * 2) / 3 + Math.PI / 2
      this.model.add(fin)
    }

    const porthole = new Group()
    const frame = new Mesh(new TorusGeometry(0.058, 0.015, 12, 32), steel)
    const pane = new Mesh(new SphereGeometry(0.052, 24, 16), glass)
    pane.scale.z = 0.35
    porthole.add(frame, pane)
    porthole.position.set(0, 0.07, 0.158)
    porthole.rotation.x = -0.06

    this.flameMaterial = new ShaderMaterial({
      uniforms: { time: { value: 0 }, power: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float time;
        varying float vAlong;
        varying float vFacing;
        void main() {
          // 0 at the nozzle, 1 at the tip of the flame.
          vAlong = uv.y;
          vec3 p = position;
          float wobble = sin(time * 43.0 + vAlong * 9.0) * 0.012 * vAlong;
          p.x += wobble;
          p.z += cos(time * 37.0 + vAlong * 7.0) * 0.012 * vAlong;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vFacing = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float time;
        uniform float power;
        varying float vAlong;
        varying float vFacing;
        void main() {
          float flicker = 0.85 + 0.15 * sin(time * 61.0 + vAlong * 23.0);
          float body = pow(1.0 - vAlong, 1.4) * pow(vFacing, 0.8) * flicker;
          vec3 color = mix(vec3(1.0, 0.32, 0.05), vec3(1.0, 0.9, 0.45), pow(1.0 - vAlong, 2.0));
          color = mix(color, vec3(1.0), pow(1.0 - vAlong, 6.0));
          gl_FragColor = vec4(color * body * power * 3.2, 1.0);
        }`,
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
      side: DoubleSide
    })
    const flameGeometry = new ConeGeometry(0.085, 1, 20, 8, true)
    flameGeometry.rotateX(Math.PI)
    flameGeometry.translate(0, -0.5, 0)
    this.flame = new Mesh(flameGeometry, this.flameMaterial)
    this.flame.position.y = NOZZLE_Y + 0.03

    this.glow = new Sprite(
      new SpriteMaterial({
        map: softDot(),
        color: 0xff9a3c,
        opacity: 0.75,
        blending: AdditiveBlending,
        depthWrite: false
      })
    )
    this.glow.position.y = NOZZLE_Y - 0.06

    this.model.add(body, nose, band, nozzle, porthole, this.flame, this.glow)
    this.model.scale.setScalar(ROCKET_LENGTH)
    this.group.add(this.model)
    this.light.position.set(0, NOZZLE_Y * ROCKET_LENGTH - 14, 10)
    this.group.add(this.light)
  }

  /** World position of the engine exhaust, for the trail and sparks. */
  nozzle(target: Vector3): Vector3 {
    return this.group.localToWorld(target.set(0, NOZZLE_Y * ROCKET_LENGTH, 0))
  }

  /**
   * `heading` is the nose direction on the field (y down). `orbiting` is 1 or -1 while circling a planet
   * (the rules' direction) and 0 in open flight. `throttle` runs 0 to 1.
   */
  update(dt: number, time: number, x: number, y: number, heading: number, orbiting: number, throttle: number): void {
    this.group.position.set(x, -y, 0)
    // In orbit the hull rolls a sixth of a turn so one fin points away from the planet and none dig into it.
    this.bank += ((-orbiting * Math.PI) / 6 - this.bank) * Math.min(1, dt * 9)
    this.turn.setFromAxisAngle(Z, -heading - Math.PI / 2)
    this.roll.setFromAxisAngle(Y, this.bank)
    this.group.quaternion.copy(this.turn).multiply(this.roll)

    this.throttle += (throttle - this.throttle) * Math.min(1, dt * 10)
    const power = this.throttle
    this.flameMaterial.uniforms.time.value = time
    this.flameMaterial.uniforms.power.value = 0.55 + power * 0.6
    this.flame.scale.set(0.85 + power * 0.35, 0.34 + power * 0.75, 0.85 + power * 0.35)
    this.glow.scale.setScalar(0.24 + power * 0.34)
    this.light.intensity = (260 + power * 900) * (0.92 + 0.08 * Math.sin(time * 50))
  }
}
