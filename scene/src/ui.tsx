import ReactEcs, { ReactEcsRenderer, UiEntity, Label } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { game, state, tap, pause, hide, restore, RETRY_DELAY } from './controller'
import { WIDTH, HEIGHT, TUNING } from './game'
import {
  viewport,
  iconPosition,
  beginIconGesture,
  endIconGesture,
  beginWindowGesture,
  endWindowGesture,
  toggleMaximize,
  maximized,
  WindowEdge
} from './window'

const c = (s: string) => Color4.fromHexString(s + 'ff')
const white = Color4.White()
const black = Color4.Black()
const gray = c('#c0c0c0')
const navy = c('#000080')
const space = c('#232327')
const mint = c('#bce9df')
const starColor = c('#4c4c58')
const panelColor = c('#17171c')
const panelEdge = c('#5a5a66')
const spark = c('#ffb64a')
const bevel = { top: white, left: white, right: c('#404040'), bottom: c('#404040') }
const grip = Color4.create(0.75, 0.75, 0.75, 0.01)
// Opaque for most of a streak's life so overlapping segments read as one line; only the tail fades.
const trailShades = Array.from({ length: 8 }, (_, i) => Color4.create(1, 1, 1, Math.min(1, 0.25 + i * 0.25)))
const stars = Array.from({ length: 36 }, (_, i) => ({
  x: (i * 139 + 19) % WIDTH,
  y: (i * 197 + 33) % HEIGHT,
  r: i % 5 === 0 ? 2 : 1
}))

// Sprite box sizes relative to the art drawn inside each image (see art/render_sprites.py).
const PLANET_BOX = 192 / 184
const RING_BOX = 256 / 234
const ROCK_BOX = 256 / 200
const ROCKET_SIZE = 62
const TRAIL_LENGTH = 102 / 128
const TRAIL_THICKNESS = 8 / 128

type TextAlign = 'middle-center' | 'middle-left'

function label(
  value: string,
  x: number,
  y: number,
  w: number,
  h = 28,
  size = 16,
  color = white,
  align: TextAlign = 'middle-center'
) {
  return (
    <Label
      value={value}
      fontSize={size}
      color={color}
      textAlign={align}
      textWrap="nowrap"
      uiTransform={{
        positionType: 'absolute',
        position: { left: x, top: y },
        width: w,
        height: h,
        pointerFilter: 'none'
      }}
    />
  )
}

function button(value: string, x: number, y: number, w: number, h: number, fn: () => void) {
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { left: x, top: y },
        width: w,
        height: h,
        borderWidth: 2,
        borderColor: bevel,
        pointerFilter: 'block'
      }}
      uiBackground={{ color: gray }}
      uiText={{ value, fontSize: 14, color: black, textAlign: 'middle-center' }}
      onMouseDown={fn}
    />
  )
}

function cover(key: string, x: number, y: number, w: number, h: number) {
  return (
    <UiEntity
      key={key}
      uiTransform={{
        positionType: 'absolute',
        position: { left: x, top: y },
        width: Math.max(0, w),
        height: Math.max(0, h),
        pointerFilter: 'none'
      }}
      uiBackground={{ color: gray }}
    />
  )
}

/**
 * uiTransform has no rotation, so an image is turned by spinning the texture coordinates of its quad.
 * Turns the picture clockwise on screen by `angle` radians. A `zoom` below 1 magnifies the picture across
 * its own vertical axis, which thickens a streak drawn along the x axis without lengthening it.
 */
function turnUVs(angle: number, zoom = 1): number[] {
  const cos = Math.cos(angle) / 2
  const sin = Math.sin(angle) / 2
  // Corner order: bottom-left, top-left, top-right, bottom-right.
  return [
    0.5 - cos + sin,
    0.5 - zoom * (sin + cos),
    0.5 - cos - sin,
    0.5 - zoom * (sin - cos),
    0.5 + cos - sin,
    0.5 + zoom * (sin + cos),
    0.5 + cos + sin,
    0.5 + zoom * (sin - cos)
  ]
}

/** A square image centred on a playfield point. `s` converts playfield units to pixels. */
function sprite(
  key: string,
  src: string,
  x: number,
  y: number,
  size: number,
  s: number,
  uvs?: number[],
  color?: Color4
) {
  return (
    <UiEntity
      key={key}
      uiTransform={{
        positionType: 'absolute',
        position: { left: (x - size / 2) * s, top: (y - size / 2) * s },
        width: size * s,
        height: size * s,
        pointerFilter: 'none'
      }}
      uiBackground={{
        textureMode: 'stretch',
        texture: { src: 'images/orbity/' + src + '.png', wrapMode: 'clamp' },
        uvs,
        color
      }}
    />
  )
}

function dot(key: string, x: number, y: number, size: number, s: number, color: Color4) {
  return (
    <UiEntity
      key={key}
      uiTransform={{
        positionType: 'absolute',
        position: { left: (x - size / 2) * s, top: (y - size / 2) * s },
        width: size * s,
        height: size * s,
        borderRadius: (size * s) / 2,
        pointerFilter: 'none'
      }}
      uiBackground={{ color }}
    />
  )
}

function playfield(s: number) {
  const camera = game.camera
  const onScreen = (x: number, y: number, half: number) =>
    y + half > 0 && y - half < HEIGHT && x + half > 0 && x - half < WIDTH
  const rocketY = game.pos.y - camera
  const flying = game.phase === 'orbit' || game.phase === 'flight'
  const trail = flying ? [...game.trail, { ...game.pos, age: 0 }] : game.trail

  return [
    ...stars.map((star, i) => {
      const y = (((star.y - camera * 0.25) % HEIGHT) + HEIGHT) % HEIGHT
      return dot('star' + i, star.x, y, star.r * 1.6, s, starColor)
    }),
    ...game.planets.map((p) => {
      const y = p.y - camera
      if (!onScreen(p.x, y, p.orbit * RING_BOX)) return null
      return [
        sprite('ring' + p.id, 'ring', p.x, y, p.orbit * 2 * RING_BOX, s),
        sprite('planet' + p.id, 'planet' + p.color, p.x, y, p.r * 2 * PLANET_BOX, s)
      ]
    }),
    ...game.rocks.map((rock) => {
      const y = rock.y - camera
      const size = (rock.half + rock.r) * 2 * ROCK_BOX
      return onScreen(rock.x, y, size / 2)
        ? sprite('rock' + rock.id, 'asteroid', rock.x, y, size, s, turnUVs(rock.tilt))
        : null
    }),
    ...trail.map((from, i) => {
      const to = trail[i + 1]
      if (!to) return null
      const length = Math.hypot(to.x - from.x, to.y - from.y)
      const x = (from.x + to.x) / 2
      const y = (from.y + to.y) / 2 - camera
      if (length < 0.5 || !onScreen(x, y, length)) return null
      const life = Math.max(0, 1 - from.age / TUNING.trailLife)
      const width = 3 + life * 8
      // Segments overlap a little so the joints between them stay closed.
      const box = (length + 6) / TRAIL_LENGTH
      const uvs = turnUVs(Math.atan2(to.y - from.y, to.x - from.x), Math.min(1, (TRAIL_THICKNESS * box) / width))
      return sprite('trail' + i, 'trail', x, y, box, s, uvs, trailShades[Math.min(7, Math.floor(life * 8))])
    }),
    // Kept mounted while hidden below the screen so the texture is ready for the first launch.
    flying || game.phase === 'ready'
      ? sprite('rocket', 'rocket', game.pos.x, rocketY, ROCKET_SIZE, s, turnUVs(game.heading + Math.PI / 2))
      : null,
    game.phase === 'dead' && game.deathAge < 0.8
      ? Array.from({ length: 12 }, (_, i) => {
          const a = (i * Math.PI) / 6
          const x = game.pos.x + Math.cos(a) * game.deathAge * 130
          const y = rocketY + Math.sin(a) * game.deathAge * 130
          return onScreen(x, y, 3) ? dot('fx' + i, x, y, 6, s, spark) : null
        })
      : null
  ]
}

function overlay(s: number) {
  // The crash burst plays first; the panel arrives when a tap can retry.
  const dead = game.phase === 'dead' && game.deathAge >= RETRY_DELAY
  if (!state.paused && !dead) return null
  return (
    <UiEntity
      uiTransform={{
        positionType: 'absolute',
        position: { left: 60 * s, top: 250 * s },
        width: 360 * s,
        height: 230 * s,
        borderWidth: 1,
        borderColor: panelEdge,
        pointerFilter: 'block'
      }}
      uiBackground={{ color: panelColor }}
      onMouseDown={() => {
        if (state.paused) state.paused = false
        else tap()
      }}
    >
      {label(state.paused ? 'PAUSED' : 'ROCKET LOST', 8 * s, 22 * s, 344 * s, 40 * s, 28 * s, mint)}
      {label(state.paused ? 'Take a breather.' : game.reason, 8 * s, 78 * s, 344 * s, 30 * s, 19 * s)}
      {label('Score ' + game.score + '   Best ' + game.best, 8 * s, 112 * s, 344 * s, 30 * s, 19 * s)}
      {label(state.paused ? 'TAP TO RESUME' : 'TAP TO RETRY', 8 * s, 168 * s, 344 * s, 40 * s, 23 * s, mint)}
    </UiEntity>
  )
}

function UI() {
  const v = viewport()
  const w = v.panelWidth
  const h = v.panelHeight
  if (!state.open) {
    const p = iconPosition()
    return (
      <UiEntity uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }}>
        <UiEntity
          uiTransform={{
            positionType: 'absolute',
            position: { left: p.x, top: p.y },
            width: 100,
            height: 94,
            pointerFilter: 'block'
          }}
          onMouseDown={() => beginIconGesture(restore)}
          onMouseUp={endIconGesture}
          uiBackground={{ color: navy }}
        >
          {sprite('icon', 'rocket', 50, 30, 60, 1)}
          {label('Orbity Rocket', 0, 64, 100, 24, 13)}
        </UiEntity>
      </UiEntity>
    )
  }

  const s = Math.max(0.05, Math.min((w - 20) / WIDTH, (h - 108) / HEIGHT))
  const fw = WIDTH * s
  const fh = HEIGHT * s
  const bx = (w - fw) / 2
  const by = 40
  const waiting = game.phase === 'ready' && !state.paused
  const edges: { e: WindowEdge; x: number; y: number; w: number; h: number }[] = [
    { e: 'n', x: 10, y: 0, w: w - 20, h: 5 },
    { e: 's', x: 10, y: h - 6, w: w - 20, h: 6 },
    { e: 'w', x: 0, y: 10, w: 6, h: h - 20 },
    { e: 'e', x: w - 6, y: 10, w: 6, h: h - 20 },
    { e: 'nw', x: 0, y: 0, w: 10, h: 10 },
    { e: 'ne', x: w - 10, y: 0, w: 10, h: 10 },
    { e: 'sw', x: 0, y: h - 10, w: 10, h: 10 },
    { e: 'se', x: w - 12, y: h - 12, w: 12, h: 12 }
  ]

  return (
    <UiEntity uiTransform={{ width: '100%', height: '100%', pointerFilter: 'none' }}>
      <UiEntity
        uiTransform={{
          positionType: 'absolute',
          position: { left: v.windowX, top: v.windowY },
          width: w,
          height: h,
          borderWidth: 2,
          borderColor: bevel
        }}
        uiBackground={{ color: gray }}
      >
        <UiEntity
          uiTransform={{
            positionType: 'absolute',
            position: { left: bx, top: by },
            width: fw,
            height: fh,
            overflow: 'hidden',
            pointerFilter: 'block'
          }}
          uiBackground={{ color: space }}
          onMouseDown={tap}
        >
          {playfield(s)}
          {label('BEST: ' + game.best, 14 * s, 12 * s, 150 * s, 30 * s, 18 * s, white, 'middle-left')}
          {label(String(Math.floor(game.shown)), 140 * s, 4 * s, 200 * s, 56 * s, 44 * s)}
          {waiting &&
            Math.floor(state.clock * 2) % 2 === 0 &&
            label('TAP TO BEGIN', 40 * s, 672 * s, 400 * s, 40 * s, 26 * s)}
          {waiting &&
            label('Launch where the nose points. Catch the next ring.', 20 * s, 712 * s, 440 * s, 26 * s, 15 * s, mint)}
          {overlay(s)}
        </UiEntity>
        {/* Sprites sliding in from above or below must never show over the window frame. */}
        {cover('cover-top', 0, 0, w - 4, by)}
        {cover('cover-bottom', 0, by + fh, w - 4, h - 4 - by - fh)}
        {cover('cover-left', 0, by, bx, fh)}
        {cover('cover-right', bx + fw, by, w - 4 - bx - fw, fh)}
        {button(state.paused ? 'Resume [F]' : 'Pause [F]', 12, h - 57, 110, 32, () => {
          if (state.paused) state.paused = false
          else pause()
        })}
        {label('Tap playfield / E to launch', 130, h - 56, w - 145, 30, 14, black)}
        {label('Best lasts for this session', 10, h - 24, w - 20, 18, 11, c('#404040'))}
        <UiEntity
          uiTransform={{ positionType: 'absolute', position: { left: 3, top: 3 }, width: w - 10, height: 30 }}
          uiBackground={{ color: navy }}
          onMouseDown={() => beginWindowGesture('move')}
          onMouseUp={endWindowGesture}
        />
        {label('Orbity Rocket', 10, 5, w - 115, 26, 16)}
        {button('_', w - 89, 6, 24, 23, hide)}
        {button(maximized ? '[-]' : '[ ]', w - 62, 6, 24, 23, toggleMaximize)}
        {button('X', w - 35, 6, 24, 23, hide)}
        {!maximized &&
          edges.map((r) => (
            <UiEntity
              key={r.e}
              uiTransform={{ positionType: 'absolute', position: { left: r.x, top: r.y }, width: r.w, height: r.h }}
              uiBackground={{ color: grip }}
              onMouseDown={() => beginWindowGesture(r.e)}
              onMouseUp={endWindowGesture}
            />
          ))}
      </UiEntity>
    </UiEntity>
  )
}

export function setupUi() {
  ReactEcsRenderer.setUiRenderer(UI)
}
