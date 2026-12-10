import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { hw, REVERSAL_GAP_MS, withRouter } from '@/__tests__/hardware'
import type { KnobStep } from '@/input/knob'
import { Layer } from '@/input/router'
import { useKnobScope } from '@/input/useKnobScope'
import { Menu } from '../Menu'

const baseProps = () => ({
  open: true,
  onClose: vi.fn(),
  showLyrics: true,
  onToggleLyrics: vi.fn(),
  karaokeLyrics: true,
  onToggleKaraoke: vi.fn(),
  voiceMic: true,
  onToggleVoiceMic: vi.fn(),
  onOpenDevices: vi.fn(),
  onOpenSettings: vi.fn(),
  onGoHome: vi.fn(),
})

describe('Menu', () => {
  it('hides the dialog from assistive tech when open=false', () => {
    const { container } = render(<Menu {...baseProps()} open={false} />)
    const root = container.firstElementChild
    expect(root).toHaveAttribute('aria-hidden', 'true')
  })

  it('renders the Show Lyrics row when open, and no longer the reset row', () => {
    render(<Menu {...baseProps()} />)
    expect(screen.getByText('Show lyrics')).toBeInTheDocument()
    expect(screen.queryByText('Reset device')).toBeNull()
  })

  it('fires onToggleLyrics when the Show Lyrics row is clicked', () => {
    const props = baseProps()
    render(<Menu {...props} />)
    fireEvent.click(screen.getByText('Show lyrics'))
    expect(props.onToggleLyrics).toHaveBeenCalledTimes(1)
  })

  it('fires onToggleKaraoke when the Karaoke Lyrics row is clicked', () => {
    const props = baseProps()
    render(<Menu {...props} />)
    fireEvent.click(screen.getByText('Karaoke'))
    expect(props.onToggleKaraoke).toHaveBeenCalledTimes(1)
  })

  it('fires onToggleVoiceMic when the Mic row is clicked', () => {
    const props = baseProps()
    render(<Menu {...props} />)
    fireEvent.click(screen.getByText('Mic'))
    expect(props.onToggleVoiceMic).toHaveBeenCalledTimes(1)
  })

  it('fires onOpenSettings when the Settings row is clicked', () => {
    const props = baseProps()
    render(<Menu {...props} />)
    fireEvent.click(screen.getByText('Settings'))
    expect(props.onOpenSettings).toHaveBeenCalledTimes(1)
  })

  it('goes home from the Home link', () => {
    const props = baseProps()
    render(<Menu {...props} />)
    fireEvent.click(screen.getByText('Home'))
    expect(props.onGoHome).toHaveBeenCalledTimes(1)
  })

  describe('link marquees', () => {
    afterEach(() => vi.restoreAllMocks())

    it('pauses the link marquees while closed and runs them while open', () => {
      const queue: FrameRequestCallback[] = []
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => queue.push(cb))
      // every detail's text (dir="auto") is wider than its wrap
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (
        this: HTMLElement,
      ) {
        return this.hasAttribute('dir') ? 300 : 100
      })
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(100)
      const flush = () => act(() => queue.splice(0).forEach((cb) => cb(0)))
      const wraps = () => [...document.querySelectorAll('.synced')]

      const props = baseProps()
      const { rerender } = render(<Menu {...props} open={false} />)
      flush()
      expect(wraps()).toHaveLength(3)
      expect(wraps().every((w) => w.hasAttribute('data-run'))).toBe(true)
      expect(wraps().every((w) => w.hasAttribute('data-paused'))).toBe(true)

      rerender(<Menu {...props} open={true} />)
      expect(wraps().every((w) => w.hasAttribute('data-run'))).toBe(true)
      expect(wraps().some((w) => w.hasAttribute('data-paused'))).toBe(false)

      rerender(<Menu {...props} open={false} />)
      expect(wraps().every((w) => w.hasAttribute('data-paused'))).toBe(true)
    })
  })

  describe('with the knob', () => {
    beforeEach(() => vi.useFakeTimers())
    afterEach(() => vi.useRealTimers())

    const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))
    const turn = (n: number, dir: KnobStep) => {
      hw.turnSteps(n, dir, { advance })
      advance(REVERSAL_GAP_MS)
    }
    const focused = () => document.querySelector('.focused')?.textContent

    // the player's volume sits under the menu
    function Volume({ onStep }: { onStep: () => void }) {
      useKnobScope({ layer: Layer.base, enabled: true, onStep, onSelect: () => true })
      return null
    }

    function setup(open = true) {
      const props = { ...baseProps(), open }
      const volume = vi.fn()
      const ui = (o: boolean) => (
        <>
          <Volume onStep={volume} />
          <Menu {...props} open={o} />
        </>
      )
      const r = render(ui(open), { wrapper: withRouter })
      return { props, volume, setOpen: (o: boolean) => r.rerender(ui(o)) }
    }

    it('walks the tiles then the links, and presses the focused one', () => {
      const { props, volume } = setup()
      expect(focused()).toMatch(/^Show lyrics/)
      turn(3, 1)
      expect(focused()).toMatch(/^Home/)
      turn(1, 1)
      expect(focused()).toMatch(/^Devices/)
      hw.press()
      expect(props.onOpenDevices).toHaveBeenCalledTimes(1)
      expect(volume).not.toHaveBeenCalled()
    })

    it('starts at the top again on every open', () => {
      const { setOpen } = setup()
      turn(5, 1)
      expect(focused()).toMatch(/^Settings/)
      setOpen(false)
      setOpen(true)
      expect(focused()).toMatch(/^Show lyrics/)
    })

    it('leaves the knob to the player while closed', () => {
      const { props, volume } = setup(false)
      turn(1, 1)
      hw.press()
      expect(volume).toHaveBeenCalled()
      expect(props.onToggleLyrics).not.toHaveBeenCalled()
    })
  })
})
