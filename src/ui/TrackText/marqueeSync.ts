import { createContext } from 'react'

/** px/s for the longest text, same as the css marquee */
export const MARQUEE_PX_PER_SEC = 35
/** keyframes 12% to 44% */
export const MARQUEE_SLIDE_RATIO = 0.32
/** so short overflows don't flicker */
export const MARQUEE_MIN_CYCLE_MS = 6000

export interface MarqueeEls {
  wrap: HTMLElement
}

interface Member {
  overflow: number
  els: MarqueeEls
}

export interface MarqueeGroup {
  set: (id: number, member: Member) => void
  remove: (id: number) => void
}

export const MarqueeSyncContext = createContext<MarqueeGroup | null>(null)

/** the longest member's cycle */
export function sharedCycleMs(overflows: readonly number[]): number {
  const longest = Math.max(0, ...overflows)
  const ms = (longest / (MARQUEE_PX_PER_SEC * MARQUEE_SLIDE_RATIO)) * 1000
  return Math.max(MARQUEE_MIN_CYCLE_MS, ms)
}

const setPausedAttr = (wrap: HTMLElement, paused: boolean) => {
  if (paused) wrap.setAttribute('data-paused', '')
  else wrap.removeAttribute('data-paused')
}

/** one duration, one start frame, so they all slide and land together */
export function createGroup(opts: { paused?: boolean } = {}): MarqueeGroup & {
  stop: () => void
  setPaused: (paused: boolean) => void
} {
  const members = new Map<number, Member>()
  let frame = 0
  let paused = opts.paused ?? false

  const start = () => {
    frame = 0
    const all = [...members.values()]
    const moving = all.filter((m) => m.overflow > 0)
    const cycle = sharedCycleMs(moving.map((m) => m.overflow))
    for (const { overflow, els } of all) {
      els.wrap.removeAttribute('data-run')
      els.wrap.style.setProperty('--marquee-distance', `-${overflow}px`)
      els.wrap.style.setProperty('--marquee-duration', `${(cycle / 1000).toFixed(2)}s`)
    }
    if (moving.length === 0) return
    // reflow with animations off, then all on at once
    void moving[0].els.wrap.offsetWidth
    for (const { els } of moving) els.wrap.setAttribute('data-run', '')
  }

  // start once every member has reported
  const schedule = () => {
    if (frame) return
    frame = window.requestAnimationFrame(start)
  }

  return {
    set(id, member) {
      members.set(id, member)
      setPausedAttr(member.els.wrap, paused)
      schedule()
    },
    setPaused(next) {
      if (next === paused) return
      paused = next
      for (const { els } of members.values()) setPausedAttr(els.wrap, paused)
    },
    remove(id) {
      const gone = members.get(id)
      gone?.els.wrap.removeAttribute('data-run')
      gone?.els.wrap.removeAttribute('data-paused')
      members.delete(id)
      schedule()
    },
    stop() {
      if (frame) window.cancelAnimationFrame(frame)
      frame = 0
      for (const { els } of members.values()) {
        els.wrap.removeAttribute('data-run')
        els.wrap.removeAttribute('data-paused')
      }
    },
  }
}
