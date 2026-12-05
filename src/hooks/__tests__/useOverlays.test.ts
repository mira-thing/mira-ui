import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { SPONSOR_FADE_MS } from '@/components/SponsorScreen'
import { useOverlays, type OverlayId, type UseOverlaysParams } from '../useOverlays'

const render = (params: UseOverlaysParams = {}) => renderHook(() => useOverlays(params))

describe('useOverlays', () => {
  beforeEach(() => window.localStorage.clear())

  it('opens and closes by id', () => {
    const { result } = render()
    expect(result.current.isOpen('menu')).toBe(false)

    act(() => result.current.open('menu'))
    expect(result.current.isOpen('menu')).toBe(true)

    act(() => result.current.close('menu'))
    expect(result.current.isOpen('menu')).toBe(false)
  })

  it('toggles the real state, not what a dev screen forced on top of it', () => {
    const { result } = render({ forcedOpen: { powerMenu: true } })
    expect(result.current.isOpen('powerMenu')).toBe(true)

    // the hardware key flips the underlying state; the override still wins
    act(() => result.current.toggle('powerMenu'))
    expect(result.current.isOpen('powerMenu')).toBe(true)

    act(() => result.current.toggle('powerMenu'))
    expect(result.current.isOpen('powerMenu')).toBe(true)
  })

  describe('busy', () => {
    it('is false with nothing up', () => {
      expect(render().result.current.busy).toBe(false)
    })

    it('is true while an overlay owns the screen', () => {
      const { result } = render()
      act(() => result.current.open('settings'))
      expect(result.current.busy).toBe(true)
    })

    // both cards gate their own appearance on busy, so counting them would
    // mean each one blocks itself from coming back
    it.each(['consent', 'updateCard'] as const)('does not count the %s card', (id) => {
      const { result } = render()
      act(() => result.current.open(id))
      expect(result.current.isOpen(id)).toBe(true)
      expect(result.current.busy).toBe(false)
    })
  })

  describe('goBack', () => {
    it('reports nothing to close on an empty stack', () => {
      const { result } = render()
      let handled = true
      act(() => {
        handled = result.current.goBack()
      })
      expect(handled).toBe(false)
    })

    it('closes the topmost overlay and leaves the rest alone', () => {
      const { result } = render()
      act(() => {
        result.current.open('menu')
        result.current.open('settings')
      })

      act(() => void result.current.goBack())
      expect(result.current.isOpen('settings')).toBe(false)
      expect(result.current.isOpen('menu')).toBe(true)

      act(() => void result.current.goBack())
      expect(result.current.isOpen('menu')).toBe(false)
    })

    it('unwinds in a fixed order regardless of the order they opened', () => {
      const order: OverlayId[] = ['screensaver', 'report', 'debug', 'btMenu', 'powerMenu']
      const { result } = render()
      act(() => {
        result.current.open('powerMenu')
        result.current.open('btMenu')
        result.current.open('debug')
        result.current.openReport('r-1')
        result.current.open('screensaver')
      })

      for (const id of order) {
        expect(result.current.isOpen(id)).toBe(true)
        act(() => void result.current.goBack())
        expect(result.current.isOpen(id)).toBe(false)
      }
    })

    it('is swallowed by the consent card, which needs an answer', () => {
      const { result } = render()
      act(() => result.current.open('consent'))

      let handled = false
      act(() => {
        handled = result.current.goBack()
      })
      expect(handled).toBe(true)
      expect(result.current.isOpen('consent')).toBe(true)
    })

    // the host hides the card while anything else owns the screen, so claiming
    // the press here would wedge the button against an overlay nobody can see
    it('falls past a consent card that another overlay is covering', () => {
      const { result } = render()
      act(() => {
        result.current.open('consent')
        result.current.open('menu')
      })

      let handled = false
      act(() => {
        handled = result.current.goBack()
      })
      expect(handled).toBe(true)
      expect(result.current.isOpen('menu')).toBe(false)
      expect(result.current.isOpen('consent')).toBe(true)
    })

    it('falls past it for a caller that is busy for its own reasons', () => {
      const { result } = render()
      act(() => result.current.open('consent'))

      let handled = false
      act(() => {
        handled = result.current.goBack(true)
      })
      expect(handled).toBe(false)
      expect(result.current.isOpen('consent')).toBe(true)
    })

    describe('the sponsor fade-in', () => {
      beforeEach(() => vi.useFakeTimers())
      afterEach(() => vi.useRealTimers())

      it('swallows Back during the sponsor fade-in, then closes it', () => {
        const { result } = render()
        act(() => result.current.open('sponsor'))

        let handled = false
        act(() => {
          handled = result.current.goBack()
        })
        expect(handled).toBe(true)
        expect(result.current.isOpen('sponsor')).toBe(true)

        act(() => vi.advanceTimersByTime(SPONSOR_FADE_MS))
        act(() => {
          handled = result.current.goBack()
        })
        expect(handled).toBe(true)
        expect(result.current.isOpen('sponsor')).toBe(false)
      })

      it('times the fade on a clock the wall clock cannot move', () => {
        const { result } = render()
        act(() => result.current.open('sponsor'))
        vi.setSystemTime(Date.now() - 6 * 60 * 60 * 1000)
        act(() => vi.advanceTimersByTime(SPONSOR_FADE_MS))
        expect(result.current.sponsorFading()).toBe(false)
      })

      it('leaves close() unguarded for programmatic callers', () => {
        const { result } = render()
        act(() => result.current.open('sponsor'))
        act(() => result.current.close('sponsor'))
        expect(result.current.isOpen('sponsor')).toBe(false)
        expect(result.current.sponsorOpenedAt()).toBeNull()
      })
    })

    it('treats a forced-open overlay as really open', () => {
      const { result } = render({ forcedOpen: { menu: true } })
      expect(result.current.busy).toBe(true)

      let handled = false
      act(() => {
        handled = result.current.goBack()
      })
      expect(handled).toBe(true)
    })
  })

  describe('surfaces that draw under the sponsor', () => {
    const under = ['screensaver', 'powerMenu', 'settings', 'deviceMenu', 'btMenu', 'menu'] as const

    it('keeps surfaces that draw under the sponsor from opening over it', () => {
      const { result } = render()
      act(() => result.current.open('sponsor'))

      for (const id of under) {
        act(() => result.current.open(id))
        expect(result.current.isOpen(id)).toBe(false)
        act(() => result.current.toggle(id))
        expect(result.current.isOpen(id)).toBe(false)
      }
      act(() => result.current.openScreensaver('auto'))
      expect(result.current.isOpen('screensaver')).toBe(false)
      expect(result.current.screensaverBy).toBe('manual')

      act(() => result.current.open('debug'))
      expect(result.current.isOpen('debug')).toBe(true)

      act(() => result.current.close('debug'))
      act(() => result.current.close('sponsor'))
      for (const id of under) {
        act(() => result.current.open(id))
        expect(result.current.isOpen(id)).toBe(true)
        act(() => result.current.close(id))
      }
      act(() => result.current.openScreensaver('auto'))
      expect(result.current.isOpen('screensaver')).toBe(true)
      expect(result.current.screensaverBy).toBe('auto')
    })

    it('still lets a toggle close one that was open before the sponsor', () => {
      const { result } = render()
      act(() => result.current.open('powerMenu'))
      act(() => result.current.open('sponsor'))
      act(() => result.current.toggle('powerMenu'))
      expect(result.current.isOpen('powerMenu')).toBe(false)
    })

    it('treats a dev-forced sponsor the same way', () => {
      const { result } = render({ forcedOpen: { sponsor: true } })
      for (const id of under) {
        act(() => result.current.open(id))
        expect(result.current.isOpen(id)).toBe(false)
        act(() => result.current.toggle(id))
        expect(result.current.isOpen(id)).toBe(false)
      }
      act(() => result.current.openScreensaver('auto'))
      expect(result.current.isOpen('screensaver')).toBe(false)
    })

    it('blocks them when the sponsor was opened by toggle', () => {
      const { result } = render()
      act(() => result.current.toggle('sponsor'))
      expect(result.current.isOpen('sponsor')).toBe(true)

      for (const id of under) {
        act(() => result.current.open(id))
        expect(result.current.isOpen(id)).toBe(false)
        act(() => result.current.toggle(id))
        expect(result.current.isOpen(id)).toBe(false)
      }
      act(() => result.current.openScreensaver('auto'))
      expect(result.current.isOpen('screensaver')).toBe(false)
    })

    it('blocks them when the sponsor opens in the same batch', () => {
      const { result } = render()
      for (const id of under) {
        act(() => {
          result.current.open('sponsor')
          result.current.open(id)
        })
        expect(result.current.isOpen('sponsor')).toBe(true)
        expect(result.current.isOpen(id)).toBe(false)
        act(() => result.current.close('sponsor'))
      }
    })

    it('blocks a toggle in the same batch as the sponsor opening', () => {
      const { result } = render()
      act(() => {
        result.current.toggle('sponsor')
        result.current.toggle('menu')
      })
      expect(result.current.isOpen('menu')).toBe(false)
    })

    it('blocks a screensaver opened in the same batch as the sponsor', () => {
      const { result } = render()
      act(() => {
        result.current.open('sponsor')
        result.current.openScreensaver('auto')
      })
      expect(result.current.isOpen('screensaver')).toBe(false)
      expect(result.current.screensaverBy).toBe('manual')
    })

    it('lets them open again once a toggled sponsor is toggled shut', () => {
      const { result } = render()
      act(() => result.current.toggle('sponsor'))
      act(() => result.current.toggle('sponsor'))
      act(() => result.current.open('menu'))
      expect(result.current.isOpen('menu')).toBe(true)
    })
  })

  describe('closing remembers what it has to', () => {
    it('marks the sponsor screen shown, across boots', () => {
      const { result } = render()
      expect(result.current.sponsorShown()).toBe(false)

      act(() => result.current.close('sponsor'))
      expect(result.current.sponsorShown()).toBe(true)
      expect(window.localStorage.getItem('mira.sponsorShown')).toBe('1')

      // a later boot reads it back
      expect(render().result.current.sponsorShown()).toBe(true)
    })

    it('asks again when a reflash clears the flag after mount', () => {
      window.localStorage.setItem('mira.sponsorShown', '1')
      const { result } = render()
      expect(result.current.sponsorShown()).toBe(true)

      window.localStorage.removeItem('mira.sponsorShown')
      expect(result.current.sponsorShown()).toBe(false)
    })

    it('holds the update card off for a day when back dismisses it', () => {
      vi.useFakeTimers()
      vi.setSystemTime(1_000_000)
      try {
        const { result } = render()
        act(() => result.current.open('updateCard'))
        expect(result.current.updateRemindAt()).toBe(0)

        act(() => void result.current.goBack())
        expect(result.current.isOpen('updateCard')).toBe(false)
        expect(result.current.updateRemindAt()).toBe(1_000_000 + 24 * 60 * 60 * 1000)
      } finally {
        vi.useRealTimers()
      }
    })

    it('does not hold off when the card is closed some other way', () => {
      const { result } = render()
      act(() => result.current.open('updateCard'))
      act(() => result.current.close('updateCard'))
      expect(result.current.updateRemindAt()).toBe(0)
    })

    it('tells the caller which overlay closed', () => {
      const onClosed = vi.fn()
      const { result } = render({ onClosed })
      act(() => result.current.open('powerMenu'))
      act(() => void result.current.goBack())
      expect(onClosed).toHaveBeenCalledWith('powerMenu')
    })
  })

  it('carries the id the report dialog is showing', () => {
    const { result } = render()
    expect(result.current.isOpen('report')).toBe(false)

    act(() => result.current.openReport('report-42'))
    expect(result.current.reportId).toBe('report-42')
    expect(result.current.isOpen('report')).toBe(true)

    act(() => result.current.close('report'))
    expect(result.current.reportId).toBeNull()
  })

  it('keeps a stable identity so the back handler is not rebuilt each render', () => {
    // App feeds goBack to the hardware keys; an unstable one tears the
    // listeners down on every render
    const params: UseOverlaysParams = { forcedOpen: {}, onClosed: vi.fn() }
    const { result, rerender } = renderHook(() => useOverlays(params))
    const first = result.current
    rerender()
    expect(result.current).toBe(first)
  })

  it('remembers whether the screensaver was opened by hand or by the idle timer', () => {
    const { result } = render()
    expect(result.current.screensaverBy).toBe('manual')

    act(() => result.current.openScreensaver('auto'))
    expect(result.current.isOpen('screensaver')).toBe(true)
    expect(result.current.screensaverBy).toBe('auto')
  })
})
