import { act, render, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { hw, withRouter } from '@/__tests__/hardware'
import { server } from '@/__tests__/msw-server'
import { ReconnectingScreen } from '../ReconnectingScreen'

const status = () => screen.getByRole('status')
const draw = (props: Parameters<typeof ReconnectingScreen>[0]) =>
  render(<ReconnectingScreen {...props} />, { wrapper: withRouter })

describe('ReconnectingScreen', () => {
  afterEach(() => vi.useRealTimers())

  it('offers another connection on a knob press', () => {
    const onSetUpOther = vi.fn()
    draw({ deviceName: 'Pixel 7', carriers: { usb: false, bt: false }, onSetUpOther })
    hw.press()
    expect(onSetUpOther).toHaveBeenCalledTimes(1)
  })

  it('talks about the computer over USB, not the phone paired last', () => {
    draw({ deviceName: 'Pixel 7', carriers: { usb: true, bt: false } })
    expect(status()).not.toHaveTextContent('Pixel 7')
  })

  it('turns into No internet with Restart after a while', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    draw({ deviceName: 'Pixel 7', carriers: { usb: false, bt: false }, onSetUpOther: vi.fn() })
    act(() => vi.advanceTimersByTime(25_000))
    expect(screen.getByRole('button', { name: 'Restart' })).toBeInTheDocument()
  })

  it('restarts on a knob press, the first choice once it has escalated', async () => {
    const restart = vi.fn(() => HttpResponse.json({}))
    server.use(http.post('*/system/restart', restart))
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    draw({ deviceName: 'Pixel 7', carriers: { usb: false, bt: false }, onSetUpOther: vi.fn() })
    act(() => vi.advanceTimersByTime(25_000))
    vi.useRealTimers()
    hw.press()
    await waitFor(() => expect(restart).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('button', { name: 'Restarting...' })).toBeInTheDocument()
  })

  it('just waits while checking, with nothing to press', () => {
    draw({ phase: 'checking', onSetUpOther: vi.fn() })
    expect(screen.queryByRole('button')).toBeNull()
  })
})
