import { act, render, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { useContext, useEffect, useLayoutEffect, type ReactNode, type RefObject } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  libraryHandlers,
  likedSongs,
  makePlaylists,
  makeTracks,
} from '@/__tests__/fixtures/library'
import { hardwareParams } from '@/__tests__/fixtures/hardware'
import { hw, withRouter } from '@/__tests__/hardware'
import { server } from '@/__tests__/msw-server'
import type { LibraryPlaylist, LibraryTrack } from '@/api/library'
import type { QueueTrack } from '@/api/types'
import { NavigationContext, type Navigation } from '@/app/navigation'
import { createRouteBack, RouteBackContext } from '@/app/routeBack'
import { SPONSOR_FADE_MS, SponsorScreen } from '@/components/SponsorScreen'
import { useHardwareButtons, type UseHardwareButtonsParams } from '@/hooks/useHardwareButtons'
import { useOverlays, type Overlays } from '@/hooks/useOverlays'
import { NotifyContext } from '@/notify/notifyContext'
import { OverlayContext } from '@/overlays/overlayContext'
import { PlaylistPage } from '@/pages/Playlist/PlaylistPage'
import { clearLibraryCache } from '@/pages/Playlists/libraryCache'
import { PlaylistsPage } from '@/pages/Playlists/PlaylistsPage'
import { QueuePage } from '@/pages/Queue/QueuePage'

// Knob steps stay off the volume under every page state and the sponsor screen.

const TOTAL = 4594

// the sponsor branch of OverlayHost: the screen sits beside the page, outside any page wrapper
function Device({
  p,
  overlaysRef,
  nav,
  routeBack,
  afterSponsor,
  children,
}: {
  p: UseHardwareButtonsParams
  overlaysRef: RefObject<Overlays | null>
  nav: Navigation
  routeBack: ReturnType<typeof createRouteBack>
  afterSponsor?: ReactNode
  children: ReactNode
}) {
  const overlays = useOverlays()
  // App's goBack, as far as a page can see it
  const onBack = () => {
    if (overlays.goBack()) return
    if (routeBack.run()) return
    nav.pop()
  }
  const { volumeOverlay } = useHardwareButtons({ ...p, onBack })
  useEffect(() => {
    overlaysRef.current = overlays
  })
  return (
    <OverlayContext.Provider value={overlays}>
      {volumeOverlay.visible ? <div data-testid="volume" /> : null}
      {children}
      {overlays.isOpen('sponsor') ? (
        <SponsorScreen
          onClose={() => overlays.close('sponsor')}
          openedAt={overlays.sponsorOpenedAt() ?? undefined}
        />
      ) : null}
      {afterSponsor}
    </OverlayContext.Provider>
  )
}

function mount(page: ReactNode, { afterSponsor }: { afterSponsor?: ReactNode } = {}) {
  const p = hardwareParams()
  const overlaysRef: RefObject<Overlays | null> = { current: null }
  const nav: Navigation = {
    push: vi.fn(),
    pop: vi.fn(() => true),
    reset: vi.fn(),
    setFocusKey: vi.fn(),
  }
  const routeBack = createRouteBack()
  const wrapper = ({ children }: { children: ReactNode }) =>
    withRouter({
      children: (
        <NotifyContext.Provider value={vi.fn()}>
          <RouteBackContext.Provider value={routeBack}>
            <NavigationContext.Provider value={nav}>{children}</NavigationContext.Provider>
          </RouteBackContext.Provider>
        </NotifyContext.Provider>
      ),
    })
  render(
    <Device
      p={p}
      overlaysRef={overlaysRef}
      nav={nav}
      routeBack={routeBack}
      afterSponsor={afterSponsor}
    >
      {page}
    </Device>,
    { wrapper },
  )
  // the same call useSponsorGate makes once the device has been active for three minutes
  const openSponsor = ({ settle = true } = {}) => {
    act(() => overlaysRef.current?.open('sponsor'))
    expect(screen.getByRole('dialog', { name: /Enjoying/ })).toBeInTheDocument()
    // a press inside the fade-in is swallowed, so let it finish
    if (settle) act(() => vi.advanceTimersByTime(SPONSOR_FADE_MS))
  }
  return { p, nav, overlaysRef, openSponsor }
}

// Date and performance only, so the step filter and the fade see time pass while msw still runs
const turn = (n: number, dir: 1 | -1 = 1) =>
  hw.turnSteps(n, dir, { advance: (ms) => vi.advanceTimersByTime(ms) })

// the send is throttled on a real timer, so give it time to fire before calling it clean
async function expectNoVolume(p: UseHardwareButtonsParams) {
  expect(screen.queryByTestId('volume')).not.toBeInTheDocument()
  await act(() => new Promise((resolve) => setTimeout(resolve, 150)))
  expect(p.setVolume).not.toHaveBeenCalled()
}

async function turnBothWaysOffVolume(p: UseHardwareButtonsParams, n: number) {
  turn(n)
  turn(n, -1)
  await expectNoVolume(p)
}

const focusedRow = () => screen.getByRole('option', { selected: true })
const focusedText = () => screen.queryByRole('option', { selected: true })?.textContent ?? null

// opens the sponsor over the page and returns the focus it left behind
async function turnUnderSponsor(
  { p, openSponsor }: ReturnType<typeof mount>,
  n: number,
  { focus = true } = {},
): Promise<string | null> {
  const before = focusedText()
  openSponsor()
  await turnBothWaysOffVolume(p, n)
  // with no rows there is nothing to hold focus, so the comparison would be null against null
  if (focus) expect(focusedText()).toBe(before)
  return before
}

// pages past `holdFrom` wait on `gate`, so a test can step while the next page is in flight
function playlistHandlers(
  playlist: LibraryPlaylist,
  all: readonly LibraryTrack[],
  { holdFrom = Infinity, gate = Promise.resolve(), served = [] as number[] } = {},
) {
  return [
    http.get('*/library/playlist', async ({ request }) => {
      const url = new URL(request.url)
      const offset = Number(url.searchParams.get('offset') ?? 0)
      const limit = Number(url.searchParams.get('limit') ?? 50)
      if (offset >= holdFrom) await gate
      served.push(offset)
      const tracks = all.slice(offset, offset + limit)
      const next = offset + tracks.length
      return HttpResponse.json({
        ...playlist,
        track_count: all.length,
        tracks,
        total: all.length,
        next_offset: next < all.length ? next : null,
      })
    }),
  ]
}

const playlistPage = (playlist: LibraryPlaylist) => (
  <PlaylistPage uri={playlist.uri} name={playlist.name} deviceActive />
)

describe('knob ownership while a page is showing', () => {
  beforeEach(() => {
    clearLibraryCache()
    vi.useFakeTimers({ toFake: ['Date', 'performance'] })
  })
  afterEach(() => vi.useRealTimers())

  describe('PlaylistPage', () => {
    it('keeps every step off the volume through paging and under the sponsor screen', async () => {
      let release: () => void = () => {}
      const gate = new Promise<void>((resolve) => {
        release = resolve
      })
      const served: number[] = []
      server.use(...playlistHandlers(likedSongs, makeTracks(TOTAL), { holdFrom: 50, gate, served }))
      const page = mount(playlistPage(likedSongs))
      const { p } = page
      await waitFor(() => expect(screen.getByText('Track 0')).toBeInTheDocument())

      // Play, Shuffle, 50 tracks, then the loading row with the next page in flight
      turn(60)
      expect(screen.getByText('Loading more...')).toBeInTheDocument()
      release()
      await waitFor(() => expect(served).toHaveLength(2))
      turn(60)
      await expectNoVolume(p)

      const before = await turnUnderSponsor(page, 100)
      expect(screen.getByRole('dialog')).toBeInTheDocument()

      hw.press()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      turn(1, -1)
      expect(focusedText()).not.toBe(before)
      await expectNoVolume(p)
    })

    it('keeps the steps off the volume while the first page loads', async () => {
      server.use(
        ...playlistHandlers(likedSongs, makeTracks(5), {
          holdFrom: 0,
          gate: new Promise(() => {}),
        }),
      )
      const { p } = mount(playlistPage(likedSongs))
      expect(screen.getByRole('status')).toHaveTextContent('Loading tracks...')

      await turnBothWaysOffVolume(p, 5)
    })

    it('keeps the steps off the volume on an empty playlist', async () => {
      server.use(...playlistHandlers(likedSongs, []))
      const { p } = mount(playlistPage(likedSongs))
      await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())

      await turnBothWaysOffVolume(p, 5)
    })

    it('keeps the steps off the volume after a failed first page', async () => {
      server.use(http.get('*/library/playlist', () => new HttpResponse(null, { status: 500 })))
      const { p } = mount(playlistPage(likedSongs))
      await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())

      await turnBothWaysOffVolume(p, 5)
    })

    it('stays on the last row, off the volume, once every page is in', async () => {
      server.use(...playlistHandlers(likedSongs, makeTracks(3)))
      const { p } = mount(playlistPage(likedSongs))
      await waitFor(() => expect(screen.getByText('Track 2')).toBeInTheDocument())

      turn(20)
      expect(focusedRow()).toHaveTextContent('Track 2')
      await expectNoVolume(p)
    })
  })

  describe('PlaylistsPage', () => {
    it('keeps the steps off the volume under the sponsor screen', async () => {
      server.use(...libraryHandlers(makePlaylists(6)))
      const page = mount(<PlaylistsPage />)
      await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(6))

      turn(3)
      await turnUnderSponsor(page, 10)
    })
  })

  describe('QueuePage', () => {
    const now = { title: 'Now', artist: 'Artist', art: '', djFallback: false }
    const track = (n: number): QueueTrack => ({
      uri: `spotify:track:t${n}`,
      track_id: `t${n}`,
      name: `Song ${n}`,
      artist: `Artist ${n}`,
      album: `Album ${n}`,
      image_url: '',
    })

    it('keeps the steps off the volume under the sponsor screen', async () => {
      const page = mount(<QueuePage nowPlaying={now} upNext={[track(1), track(2), track(3)]} />)

      turn(1)
      await turnUnderSponsor(page, 10)
    })

    it('keeps the steps off the volume under the sponsor screen with nothing queued', async () => {
      await turnUnderSponsor(mount(<QueuePage nowPlaying={null} upNext={[]} />), 10, {
        focus: false,
      })
    })

    it('keeps a step between the sponsor commit and passive effects off the volume', async () => {
      const wheel = new WheelEvent('wheel', { deltaX: -60, bubbles: true, cancelable: true })
      // sits after the sponsor, so its layout effect runs in the commit that mounts it
      function Probe() {
        // reading the context re-renders it with the sponsor, whose scope is not yet registered
        const overlays = useContext(OverlayContext)
        const open = overlays?.isOpen('sponsor')
        useLayoutEffect(() => {
          if (open) document.body.dispatchEvent(wheel)
        }, [open])
        return null
      }
      const { p, overlaysRef } = mount(
        <QueuePage nowPlaying={now} upNext={[track(1), track(2)]} />,
        { afterSponsor: <Probe /> },
      )

      // a timer, like useSponsorGate: the commit is not inside a discrete event
      setTimeout(() => act(() => overlaysRef.current?.open('sponsor')), 0)
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)))

      expect(wheel.defaultPrevented).toBe(true)
      await expectNoVolume(p)
    })

    it('does not pop the page on a Back during the sponsor fade-in', () => {
      const { nav, openSponsor } = mount(
        <QueuePage nowPlaying={now} upNext={[track(1), track(2)]} />,
      )
      openSponsor({ settle: false })

      hw.back()
      expect(screen.getByRole('dialog', { name: /Enjoying/ })).toBeInTheDocument()
      expect(nav.pop).not.toHaveBeenCalled()

      act(() => vi.advanceTimersByTime(SPONSOR_FADE_MS))
      hw.back()
      expect(screen.queryByRole('dialog', { name: /Enjoying/ })).not.toBeInTheDocument()
      expect(nav.pop).not.toHaveBeenCalled()
    })
  })
})
