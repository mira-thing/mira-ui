import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hw, withRouter } from '@/__tests__/hardware'
import { WELCOME_LEAVE_MS, WelcomeBack } from '../WelcomeBack'

function setup(over: { onContinue?: () => void; onStartFresh?: () => Promise<void> } = {}) {
  const onContinue = over.onContinue ?? vi.fn()
  const onStartFresh = over.onStartFresh ?? vi.fn(async () => {})
  render(<WelcomeBack artUrl={null} onContinue={onContinue} onStartFresh={onStartFresh} />, {
    wrapper: withRouter,
  })
  return { onContinue, onStartFresh }
}

describe('WelcomeBack', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('continues once the exit animation has played', () => {
    const { onContinue } = setup()
    expect(screen.getByText('Welcome back to Mira')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Continue'))
    expect(onContinue).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(WELCOME_LEAVE_MS))
    expect(onContinue).toHaveBeenCalledTimes(1)
  })

  it('continues on a knob press by default', () => {
    const { onContinue } = setup()
    hw.press()
    act(() => vi.advanceTimersByTime(WELCOME_LEAVE_MS))
    expect(onContinue).toHaveBeenCalledTimes(1)
  })

  it('asks before starting fresh, and Back cancels', () => {
    const { onStartFresh } = setup()

    hw.turn(1)
    hw.press()
    expect(screen.getByText('Start fresh?')).toBeInTheDocument()

    // the confirm starts on the safe choice
    hw.press()
    expect(onStartFresh).not.toHaveBeenCalled()
    expect(screen.getByText('Welcome back to Mira')).toBeInTheDocument()

    hw.turn(1)
    hw.press()
    hw.back()
    expect(screen.getByText('Welcome back to Mira')).toBeInTheDocument()
    expect(onStartFresh).not.toHaveBeenCalled()
  })

  it('acts on a turn and press that land together', () => {
    const { onContinue } = setup()
    // no render between them, like two events in one frame
    act(() => {
      document.body.dispatchEvent(
        new WheelEvent('wheel', { deltaX: -60, bubbles: true, cancelable: true }),
      )
      document.body.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      )
    })
    expect(screen.getByText('Start fresh?')).toBeInTheDocument()
    expect(onContinue).not.toHaveBeenCalled()
  })

  it('erases on confirm, and lets you retry if the reset fails', async () => {
    const onStartFresh = vi.fn(() => Promise.reject(new Error('down')))
    setup({ onStartFresh })

    fireEvent.click(screen.getByText('Start fresh'))
    fireEvent.click(screen.getByText('Erase and restart'))
    expect(onStartFresh).toHaveBeenCalledTimes(1)
    await act(async () => {})
    expect(screen.getByText("Didn't reset, try again")).not.toBeDisabled()
  })

  it('keeps Back from reaching the screens underneath', () => {
    const below = vi.fn()
    window.addEventListener('keydown', below)
    setup()
    hw.back()
    window.removeEventListener('keydown', below)
    expect(below).not.toHaveBeenCalled()
    expect(screen.getByText('Welcome back to Mira')).toBeInTheDocument()
  })
})
