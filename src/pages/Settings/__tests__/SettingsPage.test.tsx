import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hw, withRouter } from '@/__tests__/hardware'
import { NavigationContext, type Navigation } from '@/app/navigation'
import type { Overlays } from '@/hooks/useOverlays'
import { OverlayContext } from '@/overlays/overlayContext'
import { __resetSettings, getSettings } from '@/settings'
import { SettingsPage, type SettingsPageProps } from '../SettingsPage'

beforeEach(() => {
  localStorage.clear()
  __resetSettings()
})

afterEach(() => {
  vi.useRealTimers()
})

function setup(over: Partial<SettingsPageProps> = {}) {
  const nav: Navigation = {
    push: vi.fn(),
    pop: vi.fn(() => true),
    reset: vi.fn(),
    setFocusKey: vi.fn(),
  }
  const overlays = { open: vi.fn(), busy: false } as unknown as Overlays
  const wrapper = ({ children }: { children: ReactNode }) =>
    withRouter({
      children: (
        <OverlayContext.Provider value={overlays}>
          <NavigationContext.Provider value={nav}>{children}</NavigationContext.Provider>
        </OverlayContext.Provider>
      ),
    })
  render(<SettingsPage phoneVolume={false} btDeviceName={null} {...over} />, { wrapper })
  return { nav, overlays }
}

const rows = () => screen.getAllByRole('option')
const row = (name: RegExp) => screen.getByRole('option', { name })

describe('SettingsPage', () => {
  it('lists only its own settings, each with its value; lyrics and the mic stay in Quick access', () => {
    setup({ btDeviceName: 'Pixel 7' })
    expect(rows().map((r) => r.textContent)).toEqual([
      'Display size100%',
      'BrightnessAuto',
      'Volume per turn2%',
      'Lyric sync0 ms',
      'Clock when offlineAfter 10 minutes without a connection',
      'BluetoothPixel 7',
    ])
  })

  it('flips a toggle on a knob press', () => {
    vi.useFakeTimers()
    setup()
    hw.turnSteps(4, 1, { advance: (ms) => vi.advanceTimersByTime(ms) })
    expect(row(/Clock when offline/)).toHaveAttribute('aria-selected', 'true')
    hw.press()
    expect(getSettings().clockWhenOffline).toBe(true)
    fireEvent.click(screen.getByRole('switch', { name: 'Clock when offline' }))
    expect(getSettings().clockWhenOffline).toBe(false)
  })

  it('opens a slider in the adjust sheet, and Bluetooth as its own screen', () => {
    const { overlays } = setup()
    fireEvent.click(row(/Lyric sync/))
    expect(screen.getByRole('dialog', { name: 'Lyric sync' })).toBeInTheDocument()
    hw.press()
    fireEvent.click(row(/Bluetooth/))
    expect(overlays.open).toHaveBeenCalledWith('btMenu')
  })

  it('says the phone sets the volume, and keeps that row off the knob', () => {
    setup({ phoneVolume: true })
    expect(row(/Volume per turn/)).toHaveTextContent('Set by phone')
    fireEvent.click(row(/Volume per turn/))
    expect(screen.queryByRole('dialog', { name: 'Volume per turn' })).toBeNull()
  })
})
