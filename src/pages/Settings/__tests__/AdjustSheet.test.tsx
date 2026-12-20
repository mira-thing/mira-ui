import { fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hw, withRouter } from '@/__tests__/hardware'
import type { Overlays } from '@/hooks/useOverlays'
import { OverlayContext } from '@/overlays/overlayContext'
import { __resetSettings, getSettings, updateSettings } from '@/settings'
import { AdjustSheet, type AdjustSheetProps } from '../AdjustSheet'

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers()
  __resetSettings()
})

afterEach(() => {
  vi.useRealTimers()
})

// jsdom gives every element a zero-sized rect and no pointer capture
function stubBar(el: HTMLElement, left = 100, width = 300): void {
  el.getBoundingClientRect = () =>
    ({
      left,
      width,
      right: left + width,
      top: 0,
      bottom: 40,
      height: 40,
      x: left,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect
  el.setPointerCapture = () => undefined
  el.releasePointerCapture = () => undefined
  el.hasPointerCapture = () => false
}

function setup(over: Partial<AdjustSheetProps> = {}) {
  const props: AdjustSheetProps = {
    slider: 'display',
    phoneVolume: false,
    onClose: vi.fn(),
    ...over,
  }
  const overlays = { busy: false } as unknown as Overlays
  const wrapper = ({ children }: { children: ReactNode }) =>
    withRouter({
      children: <OverlayContext.Provider value={overlays}>{children}</OverlayContext.Provider>,
    })
  const view = render(<AdjustSheet {...props} />, { wrapper })
  return { ...view, props }
}

describe('AdjustSheet', () => {
  it('turns the setting with the knob and closes on a press', () => {
    const { props } = setup({ slider: 'volume' })
    expect(getSettings().volumeStepPct).toBe(2)
    hw.turn(1)
    expect(getSettings().volumeStepPct).toBe(3)
    hw.press()
    expect(props.onClose).toHaveBeenCalledTimes(1)
  })

  it('takes brightness off auto once the knob turns it', () => {
    setup({ slider: 'brightness' })
    expect(getSettings().autoBrightness).toBe(true)
    hw.turn(1)
    expect(getSettings()).toMatchObject({ autoBrightness: false, brightness: 6 })
  })

  it('leaves the volume step alone while the phone owns the volume', () => {
    setup({ slider: 'volume', phoneVolume: true })
    hw.turn(1)
    expect(getSettings().volumeStepPct).toBe(2)
    expect(screen.getByText('Set by phone')).toBeInTheDocument()
  })

  // resizing mid-drag moves the sheet under the finger
  it('previews a display size drag and only commits on release', () => {
    setup()
    const slider = screen.getByRole('slider', { name: 'Display size' })
    stubBar(slider)

    fireEvent.pointerDown(slider, { clientX: 400, pointerId: 1 })
    expect(slider).toHaveAttribute('aria-valuenow', '115')
    expect(getSettings().uiScalePct).toBe(100)

    fireEvent.pointerMove(slider, { clientX: 340, pointerId: 1 })
    expect(getSettings().uiScalePct).toBe(100)
    fireEvent.pointerUp(slider, { clientX: 340, pointerId: 1 })
    expect(getSettings().uiScalePct).toBe(110)
    expect(slider).toHaveAttribute('aria-valuenow', '110')
  })

  it('abandons a cancelled drag', () => {
    setup()
    const slider = screen.getByRole('slider', { name: 'Display size' })
    stubBar(slider)
    fireEvent.pointerDown(slider, { clientX: 400, pointerId: 1 })
    fireEvent.pointerCancel(slider, { clientX: 400, pointerId: 1 })
    expect(getSettings().uiScalePct).toBe(100)
    expect(slider).toHaveAttribute('aria-valuenow', '100')
  })

  it('drops the drag when the sheet closes mid-gesture', () => {
    const { rerender, props } = setup()
    const slider = screen.getByRole('slider', { name: 'Display size' })
    stubBar(slider)
    fireEvent.pointerDown(slider, { clientX: 400, pointerId: 1 })
    rerender(<AdjustSheet {...props} slider={null} />)
    fireEvent.pointerUp(slider, { clientX: 400, pointerId: 1 })
    expect(getSettings().uiScalePct).toBe(100)
  })

  it('applies a +/- step at once', () => {
    updateSettings({ uiScalePct: 100 })
    setup()
    fireEvent.click(screen.getByRole('button', { name: 'Display size up' }))
    expect(getSettings().uiScalePct).toBe(105)
  })
})
