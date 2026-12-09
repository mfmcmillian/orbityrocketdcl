export type Screen = 'loading' | 'title' | 'playing' | 'over' | 'failed'

const element = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

/** Everything drawn over the 3D picture: score, buttons, menus and the short messages that pop up in play. */
export class Hud {
  private app = element('app')
  private score = element('score')
  private best = element('best')
  private popups = element('popups')
  private banner = element('banner')
  private shownScore = -1
  private shownBest = -1
  private bannerTimer = 0

  constructor(actions: {
    pause: () => void
    resume: () => void
    restart: () => void
    retry: () => void
    sound: () => void
  }) {
    const bind = (id: string, action: () => void) =>
      element(id).addEventListener('click', (event) => {
        event.stopPropagation()
        ;(event.currentTarget as HTMLElement).blur()
        action()
      })
    bind('pause', actions.pause)
    bind('resume', actions.resume)
    bind('restart', actions.restart)
    bind('retry', actions.retry)
    bind('sound', actions.sound)
    bind('reload', () => location.reload())
  }

  setScreen(screen: Screen): void {
    this.app.dataset.screen = screen
  }

  setPaused(paused: boolean): void {
    this.app.toggleAttribute('data-paused', paused)
  }

  setProgress(fraction: number): void {
    const percent = Math.round(fraction * 100)
    element('progress').style.width = percent + '%'
    element('progress').parentElement!.setAttribute('aria-valuenow', String(percent))
  }

  setScore(score: number): void {
    if (score === this.shownScore) return
    this.shownScore = score
    this.score.textContent = String(score)
  }

  /** Makes the score jump when points arrive. */
  bumpScore(): void {
    this.score.classList.remove('bump')
    void this.score.offsetWidth
    this.score.classList.add('bump')
  }

  setBest(best: number): void {
    if (best === this.shownBest) return
    this.shownBest = best
    this.best.textContent = String(best)
  }

  setMuted(muted: boolean): void {
    const button = element('sound')
    button.setAttribute('aria-pressed', String(muted))
    button.setAttribute('aria-label', muted ? 'Turn sound on' : 'Mute sound')
  }

  setHint(visible: boolean): void {
    this.app.toggleAttribute('data-hint', visible)
  }

  showResult(score: number, best: number, record: boolean, reason: string): void {
    element('final').textContent = String(score)
    element('final-best').textContent = String(best)
    element('reason').textContent = reason
    element('record').hidden = !record
    this.setScreen('over')
  }

  fail(message: string): void {
    element('failure').textContent = message
    this.setScreen('failed')
  }

  /** A short message that rises from a point on screen and fades. */
  popup(text: string, x: number, y: number, kind: 'points' | 'bonus' | 'warning'): void {
    const node = document.createElement('span')
    node.className = 'popup ' + kind
    node.textContent = text
    node.style.left = x + 'px'
    node.style.top = y + 'px'
    this.popups.append(node)
    node.addEventListener('animationend', () => node.remove())
  }

  /** A line of text across the upper screen, such as the name of a new sector. */
  announce(text: string): void {
    this.banner.textContent = text
    this.banner.classList.remove('show')
    void this.banner.offsetWidth
    this.banner.classList.add('show')
    clearTimeout(this.bannerTimer)
    this.bannerTimer = window.setTimeout(() => this.banner.classList.remove('show'), 2600)
  }
}
