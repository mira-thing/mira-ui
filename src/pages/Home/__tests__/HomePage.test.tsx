import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { hw, withRouter } from '@/__tests__/hardware'
import { NavigationContext, type Navigation } from '@/app/navigation'
import type { Overlays } from '@/hooks/useOverlays'
import { OverlayContext } from '@/overlays/overlayContext'
import { HomePage, type HomePageProps } from '../HomePage'
import { homeCards, type HomeCardsInput } from '../homeCards'

function setup(over: Partial<HomePageProps> = {}, { busy = false } = {}) {
  const nav: Navigation = {
    push: vi.fn(),
    pop: vi.fn(() => true),
    reset: vi.fn(),
    setFocusKey: vi.fn(),
  }
  const overlays = { open: vi.fn(), busy } as unknown as Overlays
  const wrapper = ({ children }: { children: ReactNode }) =>
    withRouter({
      children: (
        <OverlayContext.Provider value={overlays}>
          <NavigationContext.Provider value={nav}>{children}</NavigationContext.Provider>
        </OverlayContext.Provider>
      ),
    })
  const props: HomePageProps = {
    deviceName: null,
    deviceCount: 0,
    queueSummary: 'Nothing queued',
    btDeviceName: null,
    onOpenBar: vi.fn(),
    onBarFocus: vi.fn(),
    barFocusRequest: 0,
    ...over,
  }
  const view = render(<HomePage {...props} />, { wrapper })
  return { nav, overlays, props, view }
}

const card = (name: RegExp) => screen.getByRole('option', { name })

// a 250px drag left on the carousel
function swipeLeft() {
  const viewport = screen.getByRole('listbox').parentElement!
  const at = (x: number) => ({ identifier: 0, clientX: x, clientY: 100 })
  fireEvent.touchStart(viewport, { touches: [at(500)], changedTouches: [at(500)] })
  for (const x of [375, 250]) {
    fireEvent.touchMove(viewport, { touches: [at(x)], changedTouches: [at(x)] })
  }
  fireEvent.touchEnd(viewport, { touches: [], changedTouches: [at(250)] })
}

describe('homeCards', () => {
  const input: HomeCardsInput = {
    deviceName: null,
    deviceCount: 0,
    queueSummary: 'Nothing queued',
    btDeviceName: null,
  }

  it('names the device playing, else how many are in reach', () => {
    const devices = (over: Partial<HomeCardsInput>) =>
      homeCards({ ...input, ...over }).find((c) => c.key === 'devices')?.subtitle
    expect(devices({ deviceName: 'Pixel' })).toBe('Pixel')
    expect(devices({ deviceCount: 2 })).toBe('2 available')
    expect(devices({})).toBe('Open Spotify on your phone')
  })

  it('shows the queue summary it is given', () => {
    const queue = homeCards({ ...input, queueSummary: '3 up next' }).find((c) => c.key === 'queue')
    expect(queue?.subtitle).toBe('3 up next')
  })
})

describe('HomePage', () => {
  it('pushes playlists and queue as pages', () => {
    const { nav } = setup()
    fireEvent.click(card(/Playlists/))
    expect(nav.push).toHaveBeenLastCalledWith({ id: 'playlists' })
    fireEvent.click(card(/Queue/))
    expect(nav.push).toHaveBeenLastCalledWith({ id: 'queue' })
  })

  it('turns from the first card onto the bar, where a press opens the player', () => {
    const { props } = setup()
    hw.turn(-1)
    expect(props.onBarFocus).toHaveBeenLastCalledWith(true)
    const selected = screen
      .getAllByRole('option')
      .filter((o) => o.getAttribute('aria-selected') === 'true')
    expect(selected).toHaveLength(0)
    hw.press()
    expect(props.onOpenBar).toHaveBeenCalledTimes(1)
  })

  it('focuses a card on a swipe from the bar', () => {
    const { props } = setup()
    hw.turn(-1)
    expect(props.onBarFocus).toHaveBeenLastCalledWith(true)
    expect(screen.queryAllByRole('option', { selected: true })).toHaveLength(0)

    swipeLeft()

    expect(card(/Playlists/)).toHaveAttribute('aria-selected', 'true')
    expect(props.onBarFocus).toHaveBeenLastCalledWith(false)
  })

  it('focuses a card on a swipe from the bar reached on leaving the player', () => {
    const { props, view } = setup()
    view.rerender(<HomePage {...props} barFocusRequest={1} />)
    expect(props.onBarFocus).toHaveBeenLastCalledWith(true)

    swipeLeft()

    expect(card(/Playlists/)).toHaveAttribute('aria-selected', 'true')
    expect(props.onBarFocus).toHaveBeenLastCalledWith(false)
  })

  it('lands on the bar when asked, as on leaving the player', () => {
    const { props, view } = setup()
    expect(props.onBarFocus).toHaveBeenLastCalledWith(false)
    view.rerender(<HomePage {...props} barFocusRequest={1} />)
    expect(props.onBarFocus).toHaveBeenLastCalledWith(true)
  })

  it('opens devices, bluetooth and settings as overlays', () => {
    const { overlays } = setup()
    fireEvent.click(card(/Devices/))
    fireEvent.click(card(/Bluetooth/))
    fireEvent.click(card(/Settings/))
    expect(vi.mocked(overlays.open).mock.calls).toEqual([['deviceMenu'], ['btMenu'], ['settings']])
  })

  it('walks the cards with the knob', () => {
    const { nav } = setup()
    expect(card(/Playlists/)).toHaveAttribute('aria-selected', 'true')
    hw.turn(1)
    expect(card(/Queue/)).toHaveAttribute('aria-selected', 'true')
    hw.press()
    expect(nav.push).toHaveBeenCalledWith({ id: 'queue' })
  })

  it('lets the knob through while an overlay is up', () => {
    const { nav } = setup({}, { busy: true })
    hw.press()
    expect(nav.push).not.toHaveBeenCalled()
  })
})
