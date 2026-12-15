import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { useState } from 'react'
import App from '../App'
import { DevScreenContext, type DevForcedScreen } from '@/dev/devContext'
import { server } from './msw-server'
import { activeStatus, baseWire } from './fixtures/observer'
import { hw } from './hardware'
import {
  libraryHandlers,
  makePlaylists,
  makeTracks,
  playerHandlers,
  type LibraryRequests,
  type PlayerRequests,
} from './fixtures/library'
import { clearLibraryCache } from '@/pages/Playlists/libraryCache'

const busState = vi.hoisted(() => ({
  listeners: [] as Array<(evt: { type: string; data: unknown }) => void>,
}))

vi.mock('@/api/eventBus', () => ({
  subscribeEvents: (fn: (evt: { type: string; data: unknown }) => void) => {
    busState.listeners.push(fn)
    return () => {
      const i = busState.listeners.indexOf(fn)
      if (i >= 0) busState.listeners.splice(i, 1)
    }
  },
  subscribeConnection: (fn: (c: boolean) => void) => {
    fn(true)
    return () => {}
  },
}))

function pushEvent(type: string, data: unknown) {
  act(() => {
    for (const fn of [...busState.listeners]) fn({ type, data })
  })
}

// the page on top: neither covered nor still fading in or out
function currentPage(container: HTMLElement): HTMLElement | null {
  return container.querySelector('.shell > .page:not(.pageInactive):not(.pageCovered)')
}
const homeHeading = () => screen.getByRole('listbox', { name: 'Home' })
const bar = () => screen.getByTestId('now-playing-bar')
const playerView = (container: HTMLElement) => container.querySelector<HTMLElement>('.appPlaying')

function quietPlayerApis() {
  server.use(
    ...libraryHandlers(makePlaylists(3)),
    http.get('*/connect/devices', () => HttpResponse.json([])),
    http.get('*/player/saved', () => HttpResponse.json({ saved: false })),
    http.get('*/lyrics/*', () => HttpResponse.json({ lines: [] })),
  )
}

// the screens App can land on are covered by resolveRoute's unit tests; this
// checks the wiring between the live daemon state and those screens
describe('App', () => {
  it('walks from the boot splash to idle to the player', async () => {
    server.use(
      http.get('*/connect/devices', () => HttpResponse.json([])),
      http.get('*/player/saved', () => HttpResponse.json({ saved: false })),
      http.get('*/lyrics/*', () => HttpResponse.json({ lines: [] })),
    )

    render(<App />)

    // nothing resolved yet
    expect(screen.getByText('starting up')).toBeInTheDocument()

    // the daemon answers with no active device
    await waitFor(() => expect(screen.getByText('Nothing playing')).toBeInTheDocument())

    // a device starts playing. both view layers stay mounted so the lyrics
    // toggle can cross-fade, so the track appears in each of them
    pushEvent('observer_track_changed', baseWire)
    await waitFor(() => expect(screen.getAllByText('Song').length).toBeGreaterThan(0))
    expect(screen.getAllByText('Artist').length).toBeGreaterThan(0)
    expect(screen.queryByText('Nothing playing')).not.toBeInTheDocument()
  })

  it('keeps a manual screensaver up without remounting when playback starts', async () => {
    server.use(
      http.get('*/connect/devices', () => HttpResponse.json([])),
      http.get('*/player/saved', () => HttpResponse.json({ saved: false })),
      http.get('*/lyrics/*', () => HttpResponse.json({ lines: [] })),
    )

    render(<App />)
    await waitFor(() => expect(screen.getByText('Nothing playing')).toBeInTheDocument())

    // power double press
    for (let i = 0; i < 2; i++) {
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM' }))
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyM' }))
      })
    }
    const saver = document.querySelector('.scrim')?.parentElement
    expect(saver).toBeTruthy()

    pushEvent('observer_track_changed', baseWire)
    await waitFor(() => expect(screen.getAllByText('Song').length).toBeGreaterThan(0))
    expect(saver!.isConnected).toBe(true)
    expect(saver!.textContent).toContain('Song')
    expect(document.querySelector('.shell')?.contains(saver!)).toBe(false)
  })

  it('plays from the screensaver on a knob press without closing it', async () => {
    const resume = vi.fn(() => HttpResponse.json({}))
    server.use(
      http.get('*/connect/devices', () => HttpResponse.json([])),
      http.post('*/player/resume_last', resume),
    )

    render(<App />)
    await waitFor(() => expect(screen.getByText('Nothing playing')).toBeInTheDocument())

    for (let i = 0; i < 2; i++) {
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM' }))
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyM' }))
      })
    }
    const saver = document.querySelector('.scrim')?.parentElement
    expect(saver).toBeTruthy()

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    })
    await waitFor(() => expect(resume).toHaveBeenCalledTimes(1))
    expect(saver!.isConnected).toBe(true)
  })

  it('holds the boot splash while the daemon reports itself starting up', async () => {
    server.use(
      http.get('*/observer/status', () =>
        HttpResponse.json({ active: false, message: 'starting up' }),
      ),
      http.get('*/connect/devices', () => HttpResponse.json([])),
    )

    render(<App />)

    await waitFor(() => expect(screen.getByText('starting up')).toBeInTheDocument())
    expect(screen.queryByText('Nothing playing')).not.toBeInTheDocument()
  })

  it('shows the auth screen once the daemon hands back a login url', async () => {
    server.use(
      http.get('*/auth/status', () =>
        HttpResponse.json({ required: true, url: 'https://accounts.spotify.com/authorize?x=1' }),
      ),
      http.get('*/connect/devices', () => HttpResponse.json([])),
    )

    render(<App />)

    await waitFor(() => expect(screen.getByText('waiting for sign-in...')).toBeInTheDocument())
    expect(screen.getByText('accounts.spotify.com/authorize?x=1')).toBeInTheDocument()
  })

  it('welcomes back a reflash that kept the data, ahead of home, until continue', async () => {
    let kept = true
    const keep = vi.fn(() => {
      kept = false
      return HttpResponse.json({})
    })
    quietPlayerApis()
    server.use(
      http.get('*/system/kept', () => HttpResponse.json({ kept })),
      http.post('*/system/keep', keep),
    )

    const { container } = render(<App />)
    await waitFor(() => expect(screen.getByText('Welcome back to Mira')).toBeInTheDocument())
    // home is up underneath, the knob stays on the question
    await waitFor(() => expect(currentPage(container)).toContainElement(homeHeading()))
    hw.turn(1)
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true')

    // the clock never opens under the question
    for (let i = 0; i < 2; i++) {
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM' }))
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyM' }))
      })
    }
    expect(document.querySelector('.scrim')).toBeNull()

    fireEvent.click(screen.getByText('Continue'))
    await waitFor(() => expect(screen.queryByText('Welcome back to Mira')).not.toBeInTheDocument())
    expect(keep).toHaveBeenCalledTimes(1)
  })

  describe('home and the page stack', () => {
    async function renderIdle() {
      quietPlayerApis()
      const view = render(<App />)
      await waitFor(() => expect(currentPage(view.container)).toContainElement(homeHeading()))
      return view
    }

    it('shows home when nothing is playing, with its cards over the bar', async () => {
      await renderIdle()

      expect(bar()).toHaveTextContent('Nothing playing')
      const cards = screen.getAllByRole('option').map((o) => o.textContent)
      expect(cards).toEqual([
        expect.stringContaining('Library'),
        expect.stringContaining('Recents'),
        expect.stringContaining('Queue'),
        expect.stringContaining('Devices'),
        expect.stringContaining('Settings'),
      ])
    })

    it('resumes the last device from the bar while nothing plays', async () => {
      const resume = vi.fn(() => HttpResponse.json({}))
      server.use(http.post('*/player/resume_last', resume))
      await renderIdle()

      fireEvent.click(within(bar()).getByRole('button', { name: 'Play' }))
      await waitFor(() => expect(resume).toHaveBeenCalledTimes(1))
      fireEvent.click(within(bar()).getByText('Nothing playing'))
      await waitFor(() => expect(resume).toHaveBeenCalledTimes(2))
    })

    it('pushes the player over home when playback starts, in the same shell', async () => {
      const { container } = await renderIdle()
      const shell = container.querySelector('.shell')

      pushEvent('observer_track_changed', baseWire)
      await waitFor(() => expect(currentPage(container)).toContainElement(playerView(container)))
      expect(container.querySelector('.shell')).toBe(shell)
      await waitFor(() =>
        expect(homeHeading().closest('.shell > .page')).toHaveClass('pageCovered'),
      )
    })

    it('lands back on home from the player, which offers the way back', async () => {
      const { container } = await renderIdle()
      pushEvent('observer_track_changed', baseWire)
      await waitFor(() => expect(currentPage(container)).toContainElement(playerView(container)))

      hw.back()
      await waitFor(() => expect(currentPage(container)).toContainElement(homeHeading()))
      expect(bar()).toHaveTextContent('Song')

      fireEvent.click(within(bar()).getByText('Song'))
      await waitFor(() => expect(currentPage(container)).toContainElement(playerView(container)))
      expect(screen.queryByTestId('now-playing-bar')).not.toBeInTheDocument()
    })

    it('takes Back on home to the player while a track plays, once per press', async () => {
      const { container } = await renderIdle()
      pushEvent('observer_track_changed', baseWire)
      await waitFor(() => expect(currentPage(container)).toContainElement(playerView(container)))
      hw.back()
      await waitFor(() => expect(currentPage(container)).toContainElement(homeHeading()))

      hw.back()
      await waitFor(() => expect(currentPage(container)).toContainElement(playerView(container)))
      hw.back()
      await waitFor(() => expect(currentPage(container)).toContainElement(homeHeading()))
      // a held button repeats; it must not swap home and the player back and forth
      act(() => {
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', repeat: true, bubbles: true }),
        )
      })
      expect(currentPage(container)).toContainElement(homeHeading())
    })

    it('opens the queue on a double Back from the player, and only from there', async () => {
      const { container } = await renderIdle()
      // on home a quick double Back is just Back
      hw.backTwice()
      expect(currentPage(container)).toContainElement(homeHeading())

      pushEvent('observer_track_changed', baseWire)
      await waitFor(() => expect(currentPage(container)).toContainElement(playerView(container)))
      hw.backTwice()
      const queue = await screen.findByRole('heading', { name: 'Queue' })
      await waitFor(() => expect(currentPage(container)).toContainElement(queue))

      hw.back()
      await waitFor(() => expect(currentPage(container)).toContainElement(homeHeading()))
    })

    it('lands on the bar after Back from the player, so a press goes straight back', async () => {
      const { container } = await renderIdle()
      pushEvent('observer_track_changed', baseWire)
      await waitFor(() => expect(currentPage(container)).toContainElement(playerView(container)))

      hw.back()
      await waitFor(() => expect(currentPage(container)).toContainElement(homeHeading()))
      await waitFor(() => expect(bar()).toHaveClass('focused'))
      hw.press()
      await waitFor(() => expect(currentPage(container)).toContainElement(playerView(container)))
    })

    it('counts the whole queue on the home card, not just the ten the status carries', async () => {
      const entry = (n: number) => ({
        uri: `spotify:track:n${n}`,
        track_id: `n${n}`,
        name: `Next ${n}`,
        artist: '',
        album: '',
        image_url: '',
        provider: 'context',
      })
      server.use(
        http.get('*/player/queue', () =>
          HttpResponse.json({
            current: entry(0),
            queued: [],
            next: Array.from({ length: 30 }, (_, i) => entry(i + 1)),
          }),
        ),
      )
      const { container } = await renderIdle()
      pushEvent('observer_track_changed', {
        ...baseWire,
        NextTracks: Array.from({ length: 10 }, (_, i) => entry(i + 1)),
      })
      await waitFor(() => expect(currentPage(container)).toContainElement(playerView(container)))
      hw.back()
      await waitFor(() =>
        expect(screen.getByRole('option', { name: /Queue/ })).toHaveTextContent('30 up next'),
      )
    })

    it('goes home from Quick access on the player', async () => {
      const { container } = await renderIdle()
      pushEvent('observer_track_changed', baseWire)
      await waitFor(() => expect(currentPage(container)).toContainElement(playerView(container)))

      fireEvent.click(screen.getByRole('button', { name: 'More' }))
      fireEvent.click(await screen.findByText('Home'))
      await waitFor(() => expect(currentPage(container)).toContainElement(homeHeading()))
    })

    it('leaves Back on home alone with nothing playing', async () => {
      const { container } = await renderIdle()
      hw.back()
      expect(currentPage(container)).toContainElement(homeHeading())
      expect(playerView(container)).not.toBeInTheDocument()
    })

    it('leaves a deeper page alone when playback starts', async () => {
      const { container } = await renderIdle()
      fireEvent.click(screen.getByRole('option', { name: /Library/ }))
      const playlists = await screen.findByRole('heading', { name: 'Library' })
      await waitFor(() => expect(currentPage(container)).toContainElement(playlists))

      pushEvent('observer_track_changed', baseWire)
      await waitFor(() => expect(bar()).toHaveTextContent('Song'))
      expect(currentPage(container)).toContainElement(playlists)
      expect(playerView(container)).not.toBeInTheDocument()

      hw.back()
      await waitFor(() => expect(currentPage(container)).toContainElement(homeHeading()))
      expect(bar()).toHaveTextContent('Song')
    })

    it('lands on home once playback stops under the player', async () => {
      const { container } = await renderIdle()
      pushEvent('observer_track_changed', baseWire)
      await waitFor(() => expect(currentPage(container)).toContainElement(playerView(container)))

      pushEvent('observer_inactive', null)
      await waitFor(() => expect(currentPage(container)).toContainElement(homeHeading()))
      expect(screen.getByText('Nothing playing')).toBeInTheDocument()
      await waitFor(() => expect(playerView(container)).not.toBeInTheDocument())
    })

    it('opens the queue from home, follows it live, and backs out to home', async () => {
      const queued = (n: number) => ({
        uri: `spotify:track:q${n}`,
        track_id: `q${n}`,
        name: `Queued ${n}`,
        artist: `Artist ${n}`,
        album: '',
        image_url: '',
      })
      const { container } = await renderIdle()
      pushEvent('observer_track_changed', { ...baseWire, NextTracks: [queued(1), queued(2)] })
      await waitFor(() => expect(currentPage(container)).toContainElement(playerView(container)))
      hw.back()
      await waitFor(() => expect(currentPage(container)).toContainElement(homeHeading()))

      fireEvent.click(screen.getByRole('option', { name: /Queue.*2 up next/ }))
      const queue = await screen.findByRole('heading', { name: 'Queue' })
      await waitFor(() => expect(currentPage(container)).toContainElement(queue))
      expect(bar()).toHaveTextContent('Song')
      expect(screen.getByRole('option', { name: /Queued 2/ })).toBeInTheDocument()

      pushEvent('observer_state_changed', {
        ...baseWire,
        TrackName: 'Queued 1',
        NextTracks: [queued(2), queued(3)],
      })
      await waitFor(() => expect(bar()).toHaveTextContent('Queued 1'))
      const rows = within(currentPage(container)!).getAllByRole('option')
      expect(rows.map((r) => r.textContent)).toEqual(['Queued 2Artist 2', 'Queued 3Artist 3'])

      hw.back()
      await waitFor(() => expect(currentPage(container)).toContainElement(homeHeading()))
    })

    describe('into the playlists', () => {
      const playlists = makePlaylists(4)
      const mix = playlists[2]
      let library: LibraryRequests
      let player: PlayerRequests

      async function openPlaylists() {
        clearLibraryCache()
        library = { playlists: [], playlist: [] }
        player = { play: [], queue: [] }
        const view = await renderIdle()
        server.use(
          ...libraryHandlers(playlists, { [mix.uri]: makeTracks(3) }, library),
          ...playerHandlers(player),
        )
        fireEvent.click(screen.getByRole('option', { name: /Library/ }))
        await waitFor(() => expect(currentPage(view.container)).toHaveTextContent('Playlist 2'))
        return view
      }

      it('comes back from a playlist to the row it opened, without fetching again', async () => {
        const { container } = await openPlaylists()
        fireEvent.click(screen.getByRole('option', { name: /Playlist 2/ }))
        const heading = await screen.findByRole('heading', { name: 'Playlist 2' })
        await waitFor(() => expect(currentPage(container)).toContainElement(heading))
        await waitFor(() => expect(currentPage(container)).toHaveTextContent('Track 0'))

        hw.back()
        await waitFor(() =>
          expect(currentPage(container)).toContainElement(
            screen.getByRole('heading', { name: 'Library' }),
          ),
        )
        expect(screen.getByRole('option', { name: /Playlist 2/, selected: true })).toBeVisible()
        expect(library.playlists).toHaveLength(1)
      })

      it('plays from a track and shows the player over the playlist', async () => {
        const { container } = await openPlaylists()
        pushEvent('observer_track_changed', baseWire)
        await waitFor(() => expect(screen.getAllByText('Song').length).toBeGreaterThan(0))

        fireEvent.click(screen.getByRole('option', { name: /Playlist 2/ }))
        await waitFor(() => expect(currentPage(container)).toHaveTextContent('Track 1'))
        fireEvent.click(screen.getByRole('option', { name: /Track 1/ }).querySelector('button')!)
        fireEvent.click(screen.getByRole('button', { name: 'Play from here' }))

        await waitFor(() =>
          expect(player.play).toEqual([
            { uri: mix.uri, skip_to_uri: 'spotify:track:t1', skip_to_uid: 'uid1' },
          ]),
        )
        await waitFor(() => expect(currentPage(container)).toContainElement(playerView(container)))
        hw.back()
        await waitFor(() =>
          expect(currentPage(container)).toContainElement(
            screen.getByRole('heading', { name: 'Playlist 2' }),
          ),
        )
      })
    })

    it('opens the devices sheet from its card', async () => {
      await renderIdle()

      fireEvent.click(screen.getByRole('option', { name: /Devices/ }))
      expect(
        await screen.findByText('No active devices to select from for playback'),
      ).toBeInTheDocument()
    })
  })

  describe('over a forced dev screen', () => {
    function renderForced(forced: DevForcedScreen) {
      server.use(
        http.get('*/connect/devices', () => HttpResponse.json([])),
        http.get('*/player/saved', () => HttpResponse.json({ saved: false })),
        http.get('*/lyrics/*', () => HttpResponse.json({ lines: [] })),
      )
      const setForced = vi.fn()
      const view = render(
        <DevScreenContext.Provider value={{ forced, setForced }}>
          <App />
        </DevScreenContext.Provider>,
      )
      return { ...view, setForced }
    }

    it('renders the player and every overlay inside the page shell', async () => {
      const { container } = renderForced('menu')

      const dialog = await screen.findByRole('dialog')
      const shell = container.querySelector('.shell')
      expect(shell?.querySelector('.app.appPlaying')).toBeInTheDocument()
      expect(shell?.contains(dialog)).toBe(true)
    })

    // closing only the real flag would leave the forced one holding it open
    it.each(['menu', 'power-menu', 'bluetooth-menu'] as const)(
      'drops the override when back closes a forced %s',
      async (forced) => {
        const { setForced } = renderForced(forced)
        await screen.findAllByText('Reka')

        hw.back()
        expect(setForced).toHaveBeenCalledWith('playing-lyrics')
      },
    )

    it('themes the shell idle for a track with no art', async () => {
      const { container } = renderForced('playing-no-art')
      await screen.findAllByText('Reka')

      expect(container.querySelector<HTMLElement>('.shell')?.dataset.theme).toBe('idle')
    })

    it('presents the DJ over a DJ set while it talks', async () => {
      renderForced('dj-narrating')

      expect((await screen.findAllByText('DJ X')).length).toBeGreaterThan(0)
      expect(screen.queryByText('Reka')).not.toBeInTheDocument()
    })

    it('opens a playlist from a forced playlists page, and Back returns to its row', async () => {
      clearLibraryCache()
      server.use(
        ...libraryHandlers(makePlaylists(4), { [makePlaylists(3)[2].uri]: makeTracks(2) }),
        http.get('*/connect/devices', () => HttpResponse.json([])),
        http.get('*/player/saved', () => HttpResponse.json({ saved: false })),
        http.get('*/lyrics/*', () => HttpResponse.json({ lines: [] })),
      )
      function Harness() {
        const [forced, setForced] = useState<DevForcedScreen>('playlists')
        return (
          <DevScreenContext.Provider value={{ forced, setForced }}>
            <App />
          </DevScreenContext.Provider>
        )
      }
      const { container } = render(<Harness />)
      fireEvent.click(await screen.findByRole('option', { name: /Playlist 2/ }))
      const heading = await screen.findByRole('heading', { name: 'Playlist 2' })
      await waitFor(() => expect(currentPage(container)).toContainElement(heading))

      hw.back()
      await waitFor(() =>
        expect(currentPage(container)).toContainElement(
          screen.getByRole('heading', { name: 'Library' }),
        ),
      )
      expect(screen.getByRole('option', { name: /Playlist 2/, selected: true })).toBeVisible()
    })

    it('renders a forced ui-kit as a page in the shell, over the covered home', async () => {
      const { container } = renderForced('ui-kit')

      const heading = await screen.findByRole('heading', { name: 'UI kit' })
      const shell = container.querySelector<HTMLElement>('.shell')!
      expect(shell.contains(heading)).toBe(true)
      expect(homeHeading().closest('.shell > .page')).toHaveClass('pageCovered')
    })

    it('leaves a forced ui-kit for the player on back, once its dialog is closed', async () => {
      const { setForced } = renderForced('ui-kit')
      fireEvent.click(await screen.findByRole('button', { name: 'Glass' }))

      hw.back()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(setForced).not.toHaveBeenCalled()

      hw.back()
      expect(setForced).toHaveBeenCalledWith('playing-lyrics')
    })

    it('backs out of a forced player onto home, and no further', async () => {
      const { container, setForced } = renderForced('playing-lyrics')
      await screen.findAllByText('Reka')

      hw.back()
      await waitFor(() => expect(currentPage(container)).toContainElement(homeHeading()))
      hw.back()
      expect(setForced).not.toHaveBeenCalled()
      expect(currentPage(container)).toContainElement(homeHeading())
    })

    it('pops to home from the dev menu, dropping a forced page or screen', async () => {
      quietPlayerApis()
      const setForced = vi.fn()
      const ui = (forced: DevForcedScreen, homeRequests: number) => (
        <DevScreenContext.Provider value={{ forced, setForced, homeRequests }}>
          <App />
        </DevScreenContext.Provider>
      )
      const { container, rerender } = render(ui('playing-lyrics', 0))
      await waitFor(() => expect(currentPage(container)).toContainElement(playerView(container)))

      rerender(ui('playing-lyrics', 1))
      await waitFor(() => expect(currentPage(container)).toContainElement(homeHeading()))
      expect(setForced).not.toHaveBeenCalled()

      rerender(ui('queue', 1))
      await screen.findByRole('heading', { name: 'Queue' })
      rerender(ui('queue', 2))
      expect(setForced).toHaveBeenCalledWith('playing-lyrics')

      setForced.mockClear()
      rerender(ui('auth', 2))
      rerender(ui('auth', 3))
      expect(setForced).toHaveBeenCalledWith('playing-lyrics')
    })

    it('shows home for a forced idle screen, whatever is really playing', async () => {
      server.use(http.get('*/observer/status', () => HttpResponse.json(activeStatus)))
      const { container } = renderForced('idle')

      await waitFor(() => expect(currentPage(container)).toContainElement(homeHeading()))
      expect(screen.getByText('Nothing playing')).toBeInTheDocument()
    })
  })
})
