import { useCallback, useEffect, useLayoutEffect, type ReactNode, type RefObject } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hardwareParams } from '@/__tests__/fixtures/hardware'
import { hw, withRouter } from '@/__tests__/hardware'
import { CheckinConsent } from '@/components/CheckinConsent'
import { PowerMenu } from '@/components/PowerMenu'
import { Screensaver } from '@/components/Screensaver'
import { SPONSOR_FADE_MS, SponsorScreen } from '@/components/SponsorScreen'
import { UpdateCard } from '@/components/UpdateCard'
import { useCheckinConsent } from '@/hooks/useCheckinConsent'
import { useHardwareButtons, type UseHardwareButtonsParams } from '@/hooks/useHardwareButtons'
import { useOverlays, type Overlays } from '@/hooks/useOverlays'
import { SPONSOR_AFTER_PLAY_MS, useSponsorGate } from '@/hooks/useSponsorGate'
import { activeStatus } from '@/__tests__/fixtures/observer'
import { OverlayContext } from '@/overlays/overlayContext'
import { __resetSettings } from '@/settings'
import type { ObserverStatus } from '@/api/types'

// the hardware hook sits in App with every overlay rendered under it
function Device({ p, children }: { p: UseHardwareButtonsParams; children?: ReactNode }) {
  const { volumeOverlay } = useHardwareButtons(p)
  return (
    <>
      {volumeOverlay.visible ? <div data-testid="volume" /> : null}
      {children}
    </>
  )
}

describe('knob owners over the hardware buttons', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))

  it('lets the consent card take the knob without touching the volume', () => {
    const p = hardwareParams()
    const onChoose = vi.fn()
    render(
      <Device p={p}>
        <CheckinConsent onChoose={onChoose} />
      </Device>,
      { wrapper: withRouter },
    )

    hw.turn(1)
    advance(200)
    expect(screen.getByText('No thanks')).toHaveClass('btnFocus')
    expect(screen.queryByTestId('volume')).not.toBeInTheDocument()
    expect(p.setVolume).not.toHaveBeenCalled()

    hw.press()
    expect(onChoose).toHaveBeenCalledWith('denied')
    expect(p.onPlayPause).not.toHaveBeenCalled()

    hw.back()
    expect(p.onBack).not.toHaveBeenCalled()
  })

  it('lets the update card take the knob without touching the volume', () => {
    const p = hardwareParams()
    const onSkip = vi.fn()
    render(
      <Device p={p}>
        <UpdateCard latest="1.1.0" onRemindLater={vi.fn()} onSkip={onSkip} />
      </Device>,
      { wrapper: withRouter },
    )

    hw.turn(1)
    advance(200)
    expect(p.setVolume).not.toHaveBeenCalled()
    hw.press()
    expect(onSkip).toHaveBeenCalledTimes(1)
    expect(p.onPlayPause).not.toHaveBeenCalled()
  })

  it('keeps the knob off the volume under a mandatory update card', () => {
    const p = hardwareParams()
    const onRemindLater = vi.fn()
    render(
      <Device p={p}>
        <UpdateCard latest="1.1.2" mandatory onRemindLater={onRemindLater} />
      </Device>,
      { wrapper: withRouter },
    )

    hw.turn(1)
    advance(200)
    expect(p.setVolume).not.toHaveBeenCalled()
    hw.press()
    expect(onRemindLater).toHaveBeenCalledTimes(1)
    expect(p.onPlayPause).not.toHaveBeenCalled()
  })

  describe('the sponsor screen', () => {
    function mountSponsor() {
      const p = hardwareParams()
      const onClose = vi.fn()
      render(
        <Device p={p}>
          <SponsorScreen onClose={onClose} />
        </Device>,
        { wrapper: withRouter },
      )
      return { p, onClose }
    }

    it('keeps the knob off the volume', () => {
      const { p, onClose } = mountSponsor()
      const dialog = screen.getByRole('dialog')
      expect(dialog.style.getPropertyValue('--sponsor-fade')).toBe(`${SPONSOR_FADE_MS}ms`)

      hw.turn(1)
      advance(200)
      hw.turn(-1)
      advance(200)
      expect(p.setVolume).not.toHaveBeenCalled()
      expect(screen.queryByTestId('volume')).not.toBeInTheDocument()

      advance(SPONSOR_FADE_MS)
      hw.press()
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(p.onPlayPause).not.toHaveBeenCalled()
    })

    it('swallows a tap that lands before its own effects run, with no openedAt', () => {
      advance(10_000)
      const onClose = vi.fn()
      function TapOnCommit() {
        useLayoutEffect(() => {
          document.querySelector<HTMLButtonElement>('button')?.click()
        }, [])
        return null
      }
      render(
        <>
          <SponsorScreen onClose={onClose} />
          <TapOnCommit />
        </>,
        { wrapper: withRouter },
      )
      expect(onClose).not.toHaveBeenCalled()

      advance(SPONSOR_FADE_MS)
      fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('swallows a press until the fade-in ends, then continues', () => {
      const { p, onClose } = mountSponsor()

      hw.press()
      advance(SPONSOR_FADE_MS - 1)
      hw.press()
      expect(onClose).not.toHaveBeenCalled()
      expect(p.onPlayPause).not.toHaveBeenCalled()

      advance(1)
      hw.press()
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(p.onPlayPause).not.toHaveBeenCalled()
    })

    it('still closes on a press after the wall clock steps backwards', () => {
      const { p, onClose } = mountSponsor()

      advance(SPONSOR_FADE_MS / 2)
      // NTP correcting the clock after boot; the monotonic clock doesn't follow
      vi.setSystemTime(Date.now() - 6 * 60 * 60 * 1000)
      advance(SPONSOR_FADE_MS)
      hw.press()
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(p.onPlayPause).not.toHaveBeenCalled()
    })

    it('ignores a Continue tap during the fade-in, then closes on one after it', () => {
      const { onClose } = mountSponsor()
      const tap = () => fireEvent.click(screen.getByRole('button', { name: 'Continue' }))

      tap()
      advance(SPONSOR_FADE_MS - 1)
      tap()
      expect(onClose).not.toHaveBeenCalled()

      advance(1)
      tap()
      expect(onClose).toHaveBeenCalledTimes(1)
    })

    it('moves focus to Continue and gives it back on close', () => {
      const Host = ({ open }: { open: boolean }) => (
        <>
          <button type="button">Outside</button>
          {open ? <SponsorScreen onClose={vi.fn()} /> : null}
        </>
      )
      const { rerender } = render(<Host open={false} />, { wrapper: withRouter })
      const outside = screen.getByRole('button', { name: 'Outside' })
      outside.focus()

      rerender(<Host open />)
      expect(screen.getByRole('button', { name: 'Continue' })).toHaveFocus()

      rerender(<Host open={false} />)
      expect(outside).toHaveFocus()
    })
  })

  describe('with the power menu and screensaver asked for over the sponsor', () => {
    interface Wired {
      overlays: Overlays
      power: () => void
      screensaver: () => void
    }

    // the two callbacks are wired the way App does
    function Layered({
      p,
      wiredRef,
    }: {
      p: UseHardwareButtonsParams
      wiredRef: RefObject<Wired | null>
    }) {
      const overlays = useOverlays()
      const power = () => {
        if (overlays.isOpen('screensaver')) {
          overlays.close('screensaver')
          return
        }
        overlays.toggle('powerMenu')
      }
      const screensaver = () => {
        overlays.close('powerMenu')
        overlays.openScreensaver('manual')
      }
      useEffect(() => {
        wiredRef.current = { overlays, power, screensaver }
      })
      return (
        <OverlayContext.Provider value={overlays}>
          <Device p={{ ...p, onTogglePowerMenu: power, onScreensaver: screensaver }}>
            <PowerMenu
              open={overlays.isOpen('powerMenu')}
              onClose={() => overlays.close('powerMenu')}
            />
            {overlays.isOpen('screensaver') ? (
              <div data-testid="screensaver">
                <Screensaver onClose={vi.fn()} onPlayPause={p.onPlayPause} utcOffsetMin={0} />
              </div>
            ) : null}
            {overlays.isOpen('sponsor') ? (
              <SponsorScreen
                onClose={() => overlays.close('sponsor')}
                openedAt={overlays.sponsorOpenedAt() ?? undefined}
              />
            ) : null}
          </Device>
        </OverlayContext.Provider>
      )
    }

    it('keeps the knob and press with the sponsor when the power menu or screensaver is asked for', () => {
      const p = hardwareParams()
      const wiredRef: RefObject<Wired | null> = { current: null }
      render(<Layered p={p} wiredRef={wiredRef} />, { wrapper: withRouter })
      act(() => wiredRef.current?.overlays.open('sponsor'))
      advance(SPONSOR_FADE_MS)

      act(() => wiredRef.current?.power())
      act(() => wiredRef.current?.screensaver())
      expect(screen.queryByTestId('screensaver')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Sleep/ })).not.toBeInTheDocument()

      hw.turn(1)
      advance(200)
      hw.turn(-1)
      advance(200)
      expect(p.setVolume).not.toHaveBeenCalled()

      hw.press()
      expect(screen.queryByRole('dialog', { name: /Enjoying/ })).not.toBeInTheDocument()
      expect(p.onPlayPause).not.toHaveBeenCalled()

      // the power menu query does find it once nothing covers it
      act(() => wiredRef.current?.power())
      expect(screen.getByRole('button', { name: /Sleep/ })).toBeInTheDocument()
    })
  })

  describe('consent and the sponsor, both due', () => {
    const status: ObserverStatus = { ...activeStatus, checkin_consent: 'unset' }

    // App's wiring: one busy for both asks, consent's pending state feeding the gate
    function Flow({ reconnecting }: { reconnecting: boolean }) {
      const overlays = useOverlays()
      const busy = overlays.busy || reconnecting
      const { open, close } = overlays
      const onAsk = useCallback(() => open('consent'), [open])
      const onAnswered = useCallback(() => close('consent'), [close])
      const { choose, pending } = useCheckinConsent({
        status,
        loading: false,
        open: overlays.isOpen('consent'),
        busy,
        updateCardOpen: overlays.isOpen('updateCard'),
        onAsk,
        onAnswered,
      })
      useSponsorGate({
        status,
        busy,
        consentOpen: overlays.isOpen('consent'),
        consentPending: pending,
        updateCardOpen: overlays.isOpen('updateCard'),
        shown: overlays.sponsorShown,
        onShow: () => open('sponsor'),
      })
      return (
        <OverlayContext.Provider value={overlays}>
          <Device p={hardwareParams()}>
            {overlays.isOpen('consent') && !busy ? <CheckinConsent onChoose={choose} /> : null}
            {overlays.isOpen('sponsor') ? (
              <SponsorScreen onClose={() => overlays.close('sponsor')} />
            ) : null}
          </Device>
        </OverlayContext.Provider>
      )
    }
    beforeEach(() => {
      window.localStorage.clear()
      __resetSettings()
    })

    it('opens consent first, then the sponsor, when both are due as a reconnect clears', () => {
      const { rerender } = render(<Flow reconnecting />, { wrapper: withRouter })
      advance(SPONSOR_AFTER_PLAY_MS)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      rerender(<Flow reconnecting={false} />)
      expect(screen.getByRole('dialog', { name: 'Device count' })).toBeInTheDocument()
      expect(screen.queryByRole('dialog', { name: /Enjoying/ })).not.toBeInTheDocument()

      hw.press()
      expect(screen.queryByRole('dialog', { name: 'Device count' })).not.toBeInTheDocument()
      expect(screen.getByRole('dialog', { name: /Enjoying/ })).toBeInTheDocument()
    })
  })

  it('hands the knob back to the volume once the consent card closes', () => {
    const p = hardwareParams()
    const { rerender } = render(
      <Device p={p}>
        <CheckinConsent onChoose={vi.fn()} />
      </Device>,
      { wrapper: withRouter },
    )

    hw.turn(1)
    advance(200)
    rerender(<Device p={p} />)
    hw.turn(1)
    advance(200)
    expect(p.setVolume).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('volume')).toBeInTheDocument()
  })

  it('plays or pauses on a knob press under the screensaver without closing it', () => {
    const p = hardwareParams()
    const onClose = vi.fn()
    render(
      <Device p={p}>
        <Screensaver onClose={onClose} onPlayPause={p.onPlayPause} utcOffsetMin={0} />
      </Device>,
      { wrapper: withRouter },
    )

    hw.press()
    expect(p.onPlayPause).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()
  })

  it('does not press a card button left under the screensaver', () => {
    const p = hardwareParams()
    const onRemindLater = vi.fn()
    const onClose = vi.fn()
    render(
      <Device p={p}>
        <UpdateCard latest="1.1.0" onRemindLater={onRemindLater} onSkip={vi.fn()} />
        <Screensaver onClose={onClose} onPlayPause={p.onPlayPause} utcOffsetMin={0} />
      </Device>,
      { wrapper: withRouter },
    )

    hw.press()
    expect(p.onPlayPause).toHaveBeenCalledTimes(1)
    expect(onRemindLater).not.toHaveBeenCalled()
  })

  describe('the sponsor timer firing under the update card', () => {
    // App's wiring: the gate takes its blockers from the real overlays
    function Stack({
      p,
      overlaysRef,
    }: {
      p: UseHardwareButtonsParams
      overlaysRef: RefObject<Overlays | null>
    }) {
      const overlays = useOverlays()
      useEffect(() => {
        overlaysRef.current = overlays
      })
      useSponsorGate({
        status: p.status,
        busy: overlays.busy,
        consentOpen: overlays.isOpen('consent'),
        consentPending: false,
        updateCardOpen: overlays.isOpen('updateCard'),
        shown: overlays.sponsorShown,
        onShow: () => overlays.open('sponsor'),
      })
      return (
        <OverlayContext.Provider value={overlays}>
          <Device p={p}>
            {overlays.isOpen('updateCard') ? (
              <UpdateCard
                latest="1.1.0"
                onRemindLater={overlays.remindLater}
                onSkip={() => overlays.close('updateCard')}
              />
            ) : null}
            {overlays.isOpen('sponsor') ? (
              <SponsorScreen onClose={() => overlays.close('sponsor')} />
            ) : null}
          </Device>
        </OverlayContext.Provider>
      )
    }

    beforeEach(() => window.localStorage.clear())

    it('leaves the card with the knob, then opens the sponsor once the card closes', () => {
      const p = hardwareParams()
      const overlaysRef: RefObject<Overlays | null> = { current: null }
      render(<Stack p={p} overlaysRef={overlaysRef} />, { wrapper: withRouter })
      act(() => overlaysRef.current?.open('updateCard'))

      advance(SPONSOR_AFTER_PLAY_MS)
      expect(screen.queryByRole('dialog', { name: /Enjoying/ })).not.toBeInTheDocument()

      hw.turn(1)
      advance(200)
      expect(screen.getByText('Skip this version')).toHaveClass('btnFocus')
      expect(p.setVolume).not.toHaveBeenCalled()
      expect(p.onPlayPause).not.toHaveBeenCalled()

      // the card's other button: Remind me later
      hw.turn(-1)
      advance(200)
      hw.press()
      expect(screen.queryByRole('dialog', { name: 'Update available' })).not.toBeInTheDocument()
      expect(screen.getByRole('dialog', { name: /Enjoying/ })).toBeInTheDocument()

      hw.turn(1)
      advance(200)
      expect(p.setVolume).not.toHaveBeenCalled()
      expect(p.onPlayPause).not.toHaveBeenCalled()
    })
  })
})
