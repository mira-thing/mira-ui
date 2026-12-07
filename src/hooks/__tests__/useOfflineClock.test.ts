import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OFFLINE_CLOCK_MS, useOfflineClock, type UseOfflineClockParams } from '../useOfflineClock'

function setup(over: Partial<UseOfflineClockParams> = {}) {
  const onOpen = vi.fn()
  const base: UseOfflineClockParams = {
    enabled: true,
    problem: 'offline:reconnecting',
    canOpen: true,
    clockOpen: false,
    onOpen,
    ...over,
  }
  const hook = renderHook((p: UseOfflineClockParams) => useOfflineClock(p), { initialProps: base })
  return { onOpen, base, ...hook }
}

describe('useOfflineClock', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('opens the clock once a problem has lasted ten minutes', () => {
    const { onOpen } = setup()
    act(() => vi.advanceTimersByTime(OFFLINE_CLOCK_MS - 1))
    expect(onOpen).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('does nothing with the setting off', () => {
    const { onOpen } = setup({ enabled: false })
    act(() => vi.advanceTimersByTime(OFFLINE_CLOCK_MS * 2))
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('stays shut once closed by hand, until the problem clears and comes back', () => {
    const { onOpen, base, rerender } = setup()
    act(() => vi.advanceTimersByTime(OFFLINE_CLOCK_MS))
    rerender({ ...base, clockOpen: true })
    rerender({ ...base, clockOpen: false })
    act(() => vi.advanceTimersByTime(OFFLINE_CLOCK_MS * 2))
    expect(onOpen).toHaveBeenCalledTimes(1)

    rerender({ ...base, problem: null })
    rerender({ ...base })
    act(() => vi.advanceTimersByTime(OFFLINE_CLOCK_MS))
    expect(onOpen).toHaveBeenCalledTimes(2)
  })

  it('waits while the clock may not cover what is on screen', () => {
    const { onOpen, base, rerender } = setup({ canOpen: false })
    act(() => vi.advanceTimersByTime(OFFLINE_CLOCK_MS))
    expect(onOpen).not.toHaveBeenCalled()
    rerender({ ...base, canOpen: true })
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('restarts the wait when the problem changes', () => {
    const { onOpen, base, rerender } = setup()
    act(() => vi.advanceTimersByTime(OFFLINE_CLOCK_MS - 1000))
    rerender({ ...base, problem: 'spotify-unreachable' })
    act(() => vi.advanceTimersByTime(1000))
    expect(onOpen).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(OFFLINE_CLOCK_MS))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })
})
