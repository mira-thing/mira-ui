import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGroup, MARQUEE_MIN_CYCLE_MS, sharedCycleMs } from '../marqueeGroup'

function frames() {
  const queue: FrameRequestCallback[] = []
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => queue.push(cb))
  return {
    queue,
    run: () => {
      const cbs = queue.splice(0)
      for (const cb of cbs) cb(0)
    },
  }
}

const wrap = () => document.createElement('div')
const duration = (el: HTMLElement) => el.style.getPropertyValue('--marquee-duration')

describe('marquee sync', () => {
  afterEach(() => vi.restoreAllMocks())

  it('gives everyone the cycle the longest would take alone, never under the minimum', () => {
    expect(sharedCycleMs([20])).toBe(MARQUEE_MIN_CYCLE_MS)
    expect(sharedCycleMs([40, 300])).toBe(sharedCycleMs([300]))
  })

  it('runs every moving member on one duration, each over its own distance, from one frame', () => {
    const f = frames()
    const group = createGroup()
    const short = wrap()
    const long = wrap()
    const still = wrap()
    group.set(1, { overflow: 60, els: { wrap: short } })
    group.set(2, { overflow: 240, els: { wrap: long } })
    group.set(3, { overflow: 0, els: { wrap: still } })

    // nothing moves until the frame starts them together
    expect(f.queue).toHaveLength(1)
    expect(short.hasAttribute('data-run')).toBe(false)
    f.run()
    expect(duration(short)).toBe(`${(sharedCycleMs([240]) / 1000).toFixed(2)}s`)
    expect(duration(long)).toBe(duration(short))
    expect(short.style.getPropertyValue('--marquee-distance')).toBe('-60px')
    expect(long.style.getPropertyValue('--marquee-distance')).toBe('-240px')
    expect(short.hasAttribute('data-run') && long.hasAttribute('data-run')).toBe(true)
    expect(still.hasAttribute('data-run')).toBe(false)
  })

  it('restarts all of them together when one changes', () => {
    const f = frames()
    const group = createGroup()
    const a = wrap()
    group.set(1, { overflow: 60, els: { wrap: a } })
    f.run()
    const before = duration(a)

    // a longer member grows the cycle and restarts the rest
    const restarts: string[] = []
    new MutationObserver((m) => m.forEach((r) => restarts.push(r.attributeName ?? ''))).observe(a, {
      attributes: true,
      attributeFilter: ['data-run'],
    })
    group.set(2, { overflow: 400, els: { wrap: wrap() } })
    f.run()
    expect(duration(a)).not.toBe(before)
    expect(a.hasAttribute('data-run')).toBe(true)
    return Promise.resolve().then(() => expect(restarts).toEqual(['data-run', 'data-run']))
  })

  it('pauses and resumes every member together without reading layout', () => {
    const f = frames()
    const group = createGroup()
    const a = wrap()
    const b = wrap()
    group.set(1, { overflow: 60, els: { wrap: a } })
    group.set(2, { overflow: 240, els: { wrap: b } })
    f.run()

    const reads = [
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get'),
      vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get'),
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get'),
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect'),
    ]
    group.setPaused(true)
    for (const el of [a, b]) {
      expect(el.hasAttribute('data-paused')).toBe(true)
      expect(el.hasAttribute('data-run')).toBe(true)
    }
    expect(f.queue).toHaveLength(0)
    for (const read of reads) expect(read).not.toHaveBeenCalled()

    group.setPaused(false)
    expect(a.hasAttribute('data-paused') || b.hasAttribute('data-paused')).toBe(false)
    expect(a.hasAttribute('data-run') && b.hasAttribute('data-run')).toBe(true)
  })

  it('a member joining while paused starts paused', () => {
    const f = frames()
    const group = createGroup({ paused: true })
    const a = wrap()
    group.set(1, { overflow: 60, els: { wrap: a } })
    f.run()
    expect(a.hasAttribute('data-run')).toBe(true)
    expect(a.hasAttribute('data-paused')).toBe(true)
  })
})
