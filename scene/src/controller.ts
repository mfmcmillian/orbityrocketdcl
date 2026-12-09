import { inputSystem, InputAction, PointerEventType } from '@dcl/sdk/ecs'
import { Game } from './game'
import { updateWindow, isWindowDragging } from './window'

const STEP = 1 / 120
/** Seconds after a crash before a tap starts the next run. */
export const RETRY_DELAY = 0.4

export const game = new Game()
export const state = { open: true, paused: false, clock: 0 }
let accumulator = 0
let run = 1

export function tap() {
  if (!state.open || state.paused || isWindowDragging()) return
  if (game.phase === 'ready') game.start()
  else if (game.phase === 'dead') {
    if (game.deathAge < RETRY_DELAY) return
    game.reset(++run)
    game.start()
  } else game.launch()
}

export function pause() {
  if (game.phase !== 'ready' && game.phase !== 'dead') state.paused = !state.paused
}

export function hide() {
  state.open = false
  state.paused = true
  accumulator = 0
}

export function restore() {
  state.open = true
}

export function update(dt: number) {
  updateWindow(dt)
  if (!state.open) return
  state.clock += dt
  if (inputSystem.isTriggered(InputAction.IA_PRIMARY, PointerEventType.PET_DOWN)) tap()
  if (inputSystem.isTriggered(InputAction.IA_SECONDARY, PointerEventType.PET_DOWN)) pause()
  if (state.paused || isWindowDragging()) {
    accumulator = 0
    return
  }
  accumulator += Math.min(dt, 0.1)
  while (accumulator >= STEP) {
    game.update(STEP)
    accumulator -= STEP
  }
}
