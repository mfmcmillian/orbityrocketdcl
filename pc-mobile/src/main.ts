import '@fontsource/orbitron/latin-700.css'
import '@fontsource/orbitron/latin-900.css'
import '@fontsource/rajdhani/latin-500.css'
import '@fontsource/rajdhani/latin-600.css'
import './style.css'
import { Sound } from './audio'
import { Hud } from './hud'
import type { Screen } from './hud'
import { Game } from './rules'
import type { GameEvent } from './rules'
import { loadAssets } from './view/assets'
import { SECTOR_LENGTH, View } from './view/view'

const STEP = 1 / 120
/** How long the crash plays before the result appears, and before a tap may start the next run. */
const RESULT_DELAY = 0.8
const RETRY_DELAY = 1.1
const SECTORS = ['Azure Drift', 'Crimson Reach', 'Emerald Veil']

const store = {
  read(key: string): string | null {
    try {
      return localStorage.getItem('orbity-rocket.' + key)
    } catch {
      return null
    }
  },
  write(key: string, value: string): void {
    try {
      localStorage.setItem('orbity-rocket.' + key, value)
    } catch {
      // Private browsing: the best score simply lasts for this visit.
    }
  }
}

const game = new Game()
const sound = new Sound()
const canvas = document.getElementById('stage') as HTMLCanvasElement
const app = document.getElementById('app') as HTMLElement

let view: View | undefined
let screen: Screen = 'loading'
let paused = false
let pending = 0
let sector = 0
let launches = 0
let record = false
let bestBefore = 0

const hud = new Hud({
  pause: () => setPaused(true),
  resume: () => setPaused(false),
  restart: () => {
    setPaused(false)
    begin()
  },
  retry: () => tap(),
  sound: () => toggleSound()
})

function setScreen(next: Screen): void {
  screen = next
  hud.setScreen(next)
  sound.setPlaying(next === 'playing')
}

function setPaused(next: boolean): void {
  if (next === paused || (next && screen !== 'playing')) return
  paused = next
  hud.setPaused(paused)
  sound.setActive(!paused)
  if (!paused) sound.click()
}

function toggleSound(): void {
  sound.unlock()
  sound.setMuted(!sound.muted)
  hud.setMuted(sound.muted)
  store.write('muted', sound.muted ? '1' : '0')
  sound.click()
}

/** Starts a fresh run on a newly generated field. */
function begin(): void {
  game.reset((Math.random() * 4294967296) >>> 0 || 1)
  game.start()
  sector = 0
  record = false
  bestBefore = game.best
  setScreen('playing')
}

/** The one action of the game: start, leave orbit, or fly again. */
function tap(): void {
  if (!view || screen === 'loading' || screen === 'failed') return
  sound.unlock()
  if (paused) return setPaused(false)
  if (screen === 'title') begin()
  else if (game.phase === 'dead') {
    if (game.deathAge >= RETRY_DELAY) begin()
  } else game.launch()
}

function react(events: GameEvent[]): void {
  for (const event of events) {
    if (event.type === 'start' || event.type === 'launch') {
      sound.launch()
      if (event.type === 'launch') launches++
    } else if (event.type === 'capture') {
      const { planet, gained, skipped } = event
      sound.capture(game.hops, skipped > 0)
      if (gained > 0) {
        const at = view!.project(planet.x, planet.y - planet.orbit - 18)
        hud.popup('+' + gained, at.x, at.y, 'points')
        hud.bumpScore()
        if (skipped > 0) hud.popup(skipped > 1 ? `Skip ×${skipped}` : 'Skip', at.x, at.y + 30, 'bonus')
      }
      if (game.score > bestBefore && bestBefore > 0 && !record) {
        record = true
        hud.announce('New best')
      }
      const reached = Math.floor(game.score / SECTOR_LENGTH)
      if (reached > sector) {
        sector = reached
        hud.announce(`Sector ${sector + 1} · ${SECTORS[sector % SECTORS.length]}`)
      }
    } else if (event.type === 'graze') {
      sound.graze()
      const at = view!.project(game.pos.x, game.pos.y - 34)
      hud.popup('Close call', at.x, at.y, 'warning')
    } else if (event.type === 'death') {
      if (event.rock) sound.crash()
      else sound.fade()
      store.write('best', String(game.best))
    }
  }
}

/** Advances the game by `dt` seconds and draws it. */
function frame(dt: number): void {
  if (!view) return
  if (!paused) {
    pending += Math.min(dt, 0.1)
    while (pending >= STEP) {
      game.update(STEP)
      pending -= STEP
    }
  }
  const events = game.events.splice(0)
  react(events)
  view.handle(game, events)
  view.update(game, paused ? 0 : dt)
  view.render()

  hud.setScore(Math.floor(game.shown))
  hud.setBest(game.best)
  hud.setHint(game.phase === 'orbit' && launches < 2)
  sound.setThrust(paused || screen !== 'playing' ? 0 : game.phase === 'flight' ? 1 : game.phase === 'orbit' ? 0.22 : 0)
  if (screen === 'playing' && game.phase === 'dead' && game.deathAge >= RESULT_DELAY) {
    hud.showResult(game.score, game.best, game.score > bestBefore && game.score > 0, game.reason)
    setScreen('over')
  }
}

function resize(): void {
  if (!view) return
  game.margin = view.resize(window.innerWidth, window.innerHeight)
  game.extend()
}

function isButton(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('button') !== null
}

app.addEventListener('pointerdown', (event) => {
  if (isButton(event.target) || (event.pointerType === 'mouse' && event.button !== 0)) return
  event.preventDefault()
  tap()
})
// Some phones only allow sound to start when the finger lifts.
app.addEventListener('pointerup', () => sound.unlock())
app.addEventListener('contextmenu', (event) => event.preventDefault())

window.addEventListener('keydown', (event) => {
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
  if (event.code === 'Space' || event.code === 'Enter' || event.code === 'KeyE' || event.code === 'ArrowUp') {
    if (isButton(document.activeElement) && event.code !== 'KeyE' && event.code !== 'ArrowUp') return
    event.preventDefault()
    tap()
  } else if (event.code === 'KeyP' || event.code === 'Escape') {
    setPaused(!paused)
  } else if (event.code === 'KeyM') {
    toggleSound()
  }
})

window.addEventListener('resize', resize)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (screen === 'playing' && game.phase !== 'dead') setPaused(true)
    sound.setActive(false)
  } else if (!paused) sound.setActive(true)
})

let last = 0
let manual = false
function loop(now: number): void {
  requestAnimationFrame(loop)
  const dt = last ? (now - last) / 1000 : 0
  last = now
  if (!manual) frame(dt)
}

async function boot(): Promise<void> {
  game.best = Number(store.read('best')) || 0
  sound.muted = store.read('muted') === '1'
  hud.setMuted(sound.muted)
  hud.setBest(game.best)
  try {
    const assets = await loadAssets((fraction) => hud.setProgress(fraction))
    view = new View(canvas, assets)
  } catch (error) {
    console.error(error)
    const offline = error instanceof Error && error.message.startsWith('Could not load')
    hud.fail(
      offline
        ? 'Some of the game could not be downloaded. Check your connection and try again.'
        : 'This browser could not start 3D graphics. Try another browser, or turn on hardware acceleration.'
    )
    return
  }
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    hud.fail('The graphics driver stopped. Reload to carry on.')
    view = undefined
  })
  resize()
  setScreen('title')
  requestAnimationFrame(loop)

  if (import.meta.env.DEV) {
    // A handle for scripted checks: drive frames by hand and read the rules' state.
    Object.assign(window, {
      orbity: {
        game,
        view,
        sound,
        tap,
        frame,
        setManual: (on: boolean) => {
          manual = on
          view!.adaptive = !on
        }
      }
    })
  }
}

void boot()
