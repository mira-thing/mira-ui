import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { hw, REVERSAL_GAP_MS, withRouter } from '@/__tests__/hardware'
import { server } from '@/__tests__/msw-server'
import type { QueueEntry, QueueView } from '@/api/queue'
import type { KnobStep } from '@/input/knob'
import type { QueueTrack } from '@/api/types'
import type { Overlays } from '@/hooks/useOverlays'
import { NotifyContext } from '@/notify/notifyContext'
import { OverlayContext } from '@/overlays/overlayContext'
import { QueuePage, type QueuePageProps } from '../QueuePage'

const now = { title: 'Now Song', artist: 'Now Artist', art: 'https://art/now', djFallback: false }

const track = (n: number, over: Partial<QueueTrack> = {}): QueueTrack => ({
  uri: `spotify:track:t${n}`,
  track_id: `t${n}`,
  name: `Song ${n}`,
  artist: `Artist ${n}`,
  album: `Album ${n}`,
  image_url: `https://art/${n}`,
  ...over,
})

function setup(props: Partial<QueuePageProps> = {}, { busy = false } = {}) {
  const overlays = { busy } as unknown as Overlays
  const notify = vi.fn()
  const wrapper = ({ children }: { children: ReactNode }) =>
    withRouter({
      children: (
        <NotifyContext.Provider value={notify}>
          <OverlayContext.Provider value={overlays}>{children}</OverlayContext.Provider>
        </NotifyContext.Provider>
      ),
    })
  const ui = (p: Partial<QueuePageProps>) => (
    <QueuePage nowPlaying={now} upNext={[]} {...props} {...p} />
  )
  const view = render(ui({}), { wrapper })
  return { ...view, notify, update: (p: Partial<QueuePageProps>) => view.rerender(ui(p)) }
}

const entry = (n: number, provider = 'context'): QueueEntry => ({
  ...track(n),
  uid: `u${n}`,
  provider,
})

// serves GET /player/queue and records the jumps
function serveQueue(views: QueueView[], { skipStatus = 200 } = {}) {
  const fetched: number[] = []
  const skips: unknown[] = []
  server.use(
    http.get('*/player/queue', () => {
      fetched.push(fetched.length)
      return HttpResponse.json(views[Math.min(fetched.length - 1, views.length - 1)])
    }),
    http.post('*/player/queue/skip', async ({ request }) => {
      skips.push(await request.json())
      return new HttpResponse(null, { status: skipStatus })
    }),
  )
  return { fetched, skips }
}

const view = (queued: QueueEntry[], next: QueueEntry[]): QueueView => ({
  current: null,
  queued,
  next,
})

const rows = () => screen.queryAllByRole('option')
const focused = () => rows().find((r) => r.getAttribute('aria-selected') === 'true')

describe('QueuePage', () => {
  it('lists the tracks up next from the status, leaving what plays now to the bar', () => {
    setup({ upNext: [track(1), track(2)] })

    expect(screen.getByRole('heading', { name: 'Queue' })).toBeInTheDocument()
    expect(screen.queryByText('Now Song')).not.toBeInTheDocument()
    expect(screen.getByText('2 up next')).toBeInTheDocument()
    expect(rows().map((r) => r.textContent)).toEqual(['Song 1Artist 1', 'Song 2Artist 2'])
    expect(rows()[0].querySelector('img')).toHaveAttribute('src', 'https://art/1')
  })

  it('reads as the next few, not the whole queue, once the daemon caps it', () => {
    setup({ upNext: Array.from({ length: 10 }, (_, i) => track(i)) })
    expect(screen.getByText('10+ up next')).toBeInTheDocument()
  })

  it('follows the queue as tracks change', () => {
    const { update } = setup({ upNext: [track(1), track(2)] })

    update({
      nowPlaying: { ...now, title: 'Song 1', artist: 'Artist 1' },
      upNext: [track(2), track(3), track(4)],
    })

    expect(rows().map((r) => r.textContent)).toEqual([
      'Song 2Artist 2',
      'Song 3Artist 3',
      'Song 4Artist 4',
    ])
    expect(screen.getByText('3 up next')).toBeInTheDocument()
  })

  it('lists a track queued twice as two rows the knob can reach', () => {
    setup({ upNext: [track(1), track(1), track(2)] })

    expect(rows()).toHaveLength(3)
    hw.turn(1)
    expect(rows()[1]).toHaveAttribute('aria-selected', 'true')
    expect(rows()[0]).toHaveAttribute('aria-selected', 'false')
  })

  it('falls back for a track with no art or artist', () => {
    setup({ upNext: [track(1, { image_url: '', artist: '', name: '' })] })
    expect(rows()[0]).toHaveTextContent(/^Unknown track$/)
  })

  it('says nothing is queued while a track plays alone', () => {
    setup({ upNext: [] })
    expect(screen.getAllByText('Nothing queued')).toHaveLength(2)
    expect(rows()).toHaveLength(0)
  })

  it('says nothing is playing, and drops a stale queue, when idle', () => {
    setup({ nowPlaying: null, upNext: [track(1)] })
    expect(screen.getAllByText('Nothing playing')).toHaveLength(2)
    expect(rows()).toHaveLength(0)
  })

  it('walks the rows with the knob, clamped at the ends', () => {
    vi.useFakeTimers()
    try {
      const advance = (ms: number) => act(() => vi.advanceTimersByTime(ms))
      const turn = (n: number, dir: KnobStep) => {
        hw.turnSteps(n, dir, { advance })
        advance(REVERSAL_GAP_MS)
      }
      setup({ upNext: [track(1), track(2), track(3)] })

      expect(focused()).toHaveTextContent('Song 1')
      turn(1, -1)
      expect(focused()).toHaveTextContent('Song 1')
      turn(5, 1)
      expect(focused()).toHaveTextContent('Song 3')
      turn(1, -1)
      expect(focused()).toHaveTextContent('Song 2')
    } finally {
      vi.useRealTimers()
    }
  })

  it('focuses a tapped row', () => {
    setup({ upNext: [track(1), track(2)] })
    fireEvent.click(rows()[1])
    expect(focused()).toHaveTextContent('Song 2')
  })

  it('leaves the knob alone while an overlay is up', () => {
    setup({ upNext: [track(1), track(2)] }, { busy: true })
    hw.turn(1)
    expect(focused()).toHaveTextContent('Song 1')
  })

  describe('the full queue', () => {
    it("lists what the user queued first, tagged, then the rest past the status's ten", async () => {
      const next = Array.from({ length: 12 }, (_, i) => entry(i + 2))
      serveQueue([view([entry(1, 'queue')], next)])
      setup({ upNext: [track(1)], queueKey: 'a' })

      await waitFor(() => expect(screen.getByText('13 up next')).toBeInTheDocument())
      expect(rows()[0]).toHaveTextContent('Song 1')
      expect(rows()[0]).toHaveTextContent('Queued')
      expect(rows()[1]).not.toHaveTextContent('Queued')
    })

    it('jumps to a picked row by its uri and uid', async () => {
      const { skips } = serveQueue([view([], [entry(1), entry(2)])])
      setup({ upNext: [track(1), track(2)], queueKey: 'a' })
      await waitFor(() => expect(rows()[0]).toHaveTextContent('Song 1'))

      fireEvent.click(rows()[1])
      await waitFor(() => expect(skips).toEqual([{ uri: 'spotify:track:t2', uid: 'u2' }]))
    })

    it('says so when the jump fails', async () => {
      serveQueue([view([], [entry(1)])], { skipStatus: 500 })
      const { notify } = setup({ upNext: [track(1)], queueKey: 'a' })
      await waitFor(() => expect(rows()).toHaveLength(1))

      hw.press()
      await waitFor(() =>
        expect(notify).toHaveBeenCalledWith("Couldn't skip to that track", { variant: 'error' }),
      )
    })

    it('refetches as the queue moves', async () => {
      const { fetched } = serveQueue([view([], [entry(1), entry(2)]), view([], [entry(2)])])
      const { update } = setup({ upNext: [track(1), track(2)], queueKey: 'a' })
      await waitFor(() => expect(rows()).toHaveLength(2))

      update({ upNext: [track(2)], queueKey: 'b' })
      await waitFor(() => expect(rows()).toHaveLength(1))
      expect(fetched).toHaveLength(2)
    })

    it('falls back to the status tracks when the daemon cannot list the queue', async () => {
      const { skips } = serveQueue([])
      server.use(http.get('*/player/queue', () => new HttpResponse(null, { status: 404 })))
      setup({ upNext: [track(1), track(2)], queueKey: 'a' })
      await act(() => new Promise((r) => setTimeout(r, 20)))

      expect(rows().map((r) => r.textContent)).toEqual(['Song 1Artist 1', 'Song 2Artist 2'])
      fireEvent.click(rows()[1])
      await act(() => new Promise((r) => setTimeout(r, 20)))
      expect(skips).toEqual([])
    })
  })
})
