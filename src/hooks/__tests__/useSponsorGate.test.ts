import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { SPONSOR_AFTER_PLAY_MS, useSponsorGate, type UseSponsorGateParams } from '../useSponsorGate'
import { activeStatus } from '../../__tests__/fixtures/observer'
import type { ObserverStatus } from '@/api/types'

const idle: ObserverStatus = { active: false, message: 'no session' }

describe('useSponsorGate', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))

  function params(over: Partial<UseSponsorGateParams> = {}): UseSponsorGateParams {
    return {
      status: activeStatus,
      busy: false,
      consentOpen: false,
      consentPending: false,
      updateCardOpen: false,
      shown: () => false,
      onShow: vi.fn(),
      ...over,
    }
  }

  it('asks after three unbroken minutes of playback', () => {
    const onShow = vi.fn()
    renderHook(() => useSponsorGate(params({ onShow })))
    advance(SPONSOR_AFTER_PLAY_MS - 1)
    expect(onShow).not.toHaveBeenCalled()
    advance(1)
    expect(onShow).toHaveBeenCalledTimes(1)
  })

  it('never asks while nothing is playing', () => {
    const onShow = vi.fn()
    renderHook(() => useSponsorGate(params({ status: idle, onShow })))
    advance(SPONSOR_AFTER_PLAY_MS * 2)
    expect(onShow).not.toHaveBeenCalled()
  })

  it('never asks during first-boot setup', () => {
    const onShow = vi.fn()
    const settingUp = { ...activeStatus, setting_up: true }
    renderHook(() => useSponsorGate(params({ status: settingUp, onShow })))
    advance(SPONSOR_AFTER_PLAY_MS * 2)
    expect(onShow).not.toHaveBeenCalled()
  })

  it('never asks twice, including across boots', () => {
    const onShow = vi.fn()
    renderHook(() => useSponsorGate(params({ shown: () => true, onShow })))
    advance(SPONSOR_AFTER_PLAY_MS * 2)
    expect(onShow).not.toHaveBeenCalled()
  })

  it('still asks when a reflash clears the flag after playback started', () => {
    // the first active status can come over the socket before the poll carries the flash id
    let shown = true
    const onShow = vi.fn()
    renderHook(() => useSponsorGate(params({ shown: () => shown, onShow })))

    advance(2000)
    shown = false
    advance(SPONSOR_AFTER_PLAY_MS)
    expect(onShow).toHaveBeenCalledTimes(1)
  })

  it('drops the ask if it was shown while the timer was running', () => {
    // the power menu can open it by hand mid-countdown
    let shown = false
    const onShow = vi.fn()
    renderHook(() => useSponsorGate(params({ shown: () => shown, onShow })))

    advance(SPONSOR_AFTER_PLAY_MS - 1000)
    shown = true
    advance(1000)
    expect(onShow).not.toHaveBeenCalled()
  })

  it('keeps counting when overlays open and close mid-timer', () => {
    // every overlay open hands the hook fresh shown/onShow identities
    const onShow = vi.fn()
    const { rerender } = renderHook((p: UseSponsorGateParams) => useSponsorGate(p), {
      initialProps: params({ onShow }),
    })

    const slice = SPONSOR_AFTER_PLAY_MS / 6
    for (let i = 0; i < 6; i++) {
      advance(slice)
      rerender(params({ onShow }))
    }

    expect(onShow).toHaveBeenCalledTimes(1)
  })

  it('starts the three minutes over if playback stops', () => {
    const onShow = vi.fn()
    const { rerender } = renderHook((p: UseSponsorGateParams) => useSponsorGate(p), {
      initialProps: params({ onShow }),
    })

    advance(SPONSOR_AFTER_PLAY_MS - 1000)
    rerender(params({ status: idle, onShow }))
    advance(2000)
    expect(onShow).not.toHaveBeenCalled()

    rerender(params({ onShow }))
    advance(SPONSOR_AFTER_PLAY_MS - 1)
    expect(onShow).not.toHaveBeenCalled()
    advance(1)
    expect(onShow).toHaveBeenCalledTimes(1)
  })

  describe('when something else is on screen as the timer fires', () => {
    const blockers = {
      'the update card': { updateCardOpen: true },
      'the consent card': { consentOpen: true },
      'consent about to ask': { consentPending: true },
      'a busy overlay': { busy: true },
    } satisfies Record<string, Partial<UseSponsorGateParams>>

    function mountBlocked(blocked: Partial<UseSponsorGateParams>) {
      const onShow = vi.fn()
      const hook = renderHook((p: UseSponsorGateParams) => useSponsorGate(p), {
        initialProps: params({ onShow, ...blocked }),
      })
      advance(SPONSOR_AFTER_PLAY_MS)
      return { onShow, ...hook }
    }

    it.each(Object.entries(blockers))('waits for %s to close', (_, blocked) => {
      const { onShow, rerender } = mountBlocked(blocked)
      expect(onShow).not.toHaveBeenCalled()

      rerender(params({ onShow }))
      expect(onShow).toHaveBeenCalledTimes(1)
    })

    it('waits for both when two are up', () => {
      const { onShow, rerender } = mountBlocked({ busy: true, updateCardOpen: true })

      rerender(params({ onShow, updateCardOpen: true }))
      expect(onShow).not.toHaveBeenCalled()

      rerender(params({ onShow }))
      expect(onShow).toHaveBeenCalledTimes(1)
    })

    it('asks only once after the blocker clears', () => {
      const { onShow, rerender } = mountBlocked({ busy: true })

      rerender(params({ onShow }))
      rerender(params({ onShow, busy: true }))
      rerender(params({ onShow }))
      advance(SPONSOR_AFTER_PLAY_MS)
      expect(onShow).toHaveBeenCalledTimes(1)
    })

    it('drops the ask if playback stops while blocked', () => {
      const { onShow, rerender } = mountBlocked({ busy: true })

      rerender(params({ onShow, busy: true, status: idle }))
      rerender(params({ onShow, status: idle }))
      expect(onShow).not.toHaveBeenCalled()

      rerender(params({ onShow }))
      advance(SPONSOR_AFTER_PLAY_MS - 1)
      expect(onShow).not.toHaveBeenCalled()
    })

    it('drops the ask if the sponsor was shown by hand while blocked', () => {
      let shown = false
      const onShow = vi.fn()
      const { rerender } = renderHook((p: UseSponsorGateParams) => useSponsorGate(p), {
        initialProps: params({ onShow, busy: true, shown: () => shown }),
      })
      advance(SPONSOR_AFTER_PLAY_MS)

      shown = true
      rerender(params({ onShow, shown: () => shown }))
      expect(onShow).not.toHaveBeenCalled()
    })
  })
})
