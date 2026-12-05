import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { Artwork } from '../Artwork'
import { isArtworkLoaded, loadArtwork } from '@/hooks/useColorExtract'

vi.mock('@/hooks/useColorExtract', () => ({ loadArtwork: vi.fn(), isArtworkLoaded: vi.fn() }))

describe('Artwork', () => {
  beforeEach(() => {
    vi.mocked(loadArtwork).mockResolvedValue(null)
    vi.mocked(isArtworkLoaded).mockReturnValue(false)
  })

  it('swaps an already decoded cover in on the render that brings it, never dimmed', () => {
    vi.mocked(loadArtwork).mockReturnValue(new Promise(() => {}))
    const { container, rerender } = render(<Artwork src="/a.jpg" />)
    const art = container.firstElementChild as HTMLElement
    vi.mocked(isArtworkLoaded).mockImplementation((url) => url === '/b.jpg')
    rerender(<Artwork src="/b.jpg" />)
    expect(container.querySelector('[aria-hidden="false"] img')?.getAttribute('src')).toBe('/b.jpg')
    expect(art.className).not.toMatch(/pending/)
  })

  it('keeps the image until its replacement loads and ignores old covers', async () => {
    const ready: ((image: HTMLImageElement | null) => void)[] = []
    vi.mocked(loadArtwork).mockImplementation(() => new Promise((resolve) => ready.push(resolve)))
    const { container, rerender } = render(<Artwork src="/a.jpg" />)
    const shown = () => container.querySelector('[aria-hidden="false"] img')?.getAttribute('src')
    rerender(<Artwork src="/b.jpg" />)
    expect(shown()).toBe('/a.jpg')
    rerender(<Artwork src="/c.jpg" />)
    await act(async () => ready[0](new Image()))
    expect(shown()).toBe('/a.jpg')
    await act(async () => ready[1](new Image()))
    expect(shown()).toBe('/c.jpg')
    expect(container.querySelector('img[src="/a.jpg"]')).not.toBeNull() // outgoing fade layer
  })

  it('dims the old cover while waiting and still tries a cover whose preload failed', async () => {
    let settle!: (image: HTMLImageElement | null) => void
    vi.mocked(loadArtwork).mockImplementation(() => new Promise((resolve) => (settle = resolve)))
    const { container, rerender } = render(<Artwork src="/a.jpg" />)
    const art = container.firstElementChild as HTMLElement
    const shown = () => container.querySelector('[aria-hidden="false"] img')?.getAttribute('src')
    rerender(<Artwork src="/b.jpg" />)
    expect(shown()).toBe('/a.jpg')
    expect(art.className).toMatch(/pending/)
    await act(async () => settle(null))
    expect(shown()).toBe('/b.jpg')
    expect(art.className).not.toMatch(/pending/)
  })

  it('shows the DJ mark instead of an empty box when the fallback is dj', () => {
    render(<Artwork src="" fallback="dj" />)
    // both crossfade layers render the fallback, so the mark is present twice
    expect(screen.getAllByRole('img', { name: 'DJ' }).length).toBeGreaterThan(0)
  })

  it('does not show the DJ mark by default', () => {
    render(<Artwork src="" />)
    expect(screen.queryByRole('img', { name: 'DJ' })).toBeNull()
  })

  it('renders the artwork when a src is given, even with a fallback set', () => {
    // narration suppresses src at the call site, so a src here means real artwork
    const { container } = render(<Artwork src="https://x/art.jpg" alt="cover" fallback="dj" />)
    expect(container.querySelector('img[src="https://x/art.jpg"]')).not.toBeNull()
  })

  it('shows the liked and playlist fallbacks', () => {
    render(<Artwork src="" fallback="liked" crossfade={false} />)
    render(<Artwork src="" fallback="playlist" crossfade={false} />)
    expect(screen.getByRole('img', { name: 'Liked Songs' })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Playlist' })).toBeInTheDocument()
  })

  it('mounts one layer without crossfade and swaps the image in place', () => {
    const { container, rerender } = render(<Artwork src="https://x/a.jpg" crossfade={false} />)
    expect(container.querySelectorAll('img')).toHaveLength(1)
    rerender(<Artwork src="https://x/b.jpg" crossfade={false} />)
    const imgs = container.querySelectorAll('img')
    expect(imgs).toHaveLength(1)
    expect(imgs[0].getAttribute('src')).toBe('https://x/b.jpg')
  })

  it('mounts two layers by default', async () => {
    const { container, rerender } = render(<Artwork src="https://x/a.jpg" />)
    await act(async () => rerender(<Artwork src="https://x/b.jpg" />))
    expect(container.querySelectorAll('img')).toHaveLength(2)
  })

  describe('a host that sends no CORS headers', () => {
    const img = (c: HTMLElement) => c.querySelector('img')

    it('loads with CORS and leaves the image alone when that works', () => {
      const { container } = render(<Artwork src="https://x/ok.jpg" crossfade={false} />)
      fireEvent.load(img(container)!)
      expect(img(container)).toHaveAttribute('crossorigin', 'anonymous')
      expect(img(container)).toBeVisible()
    })

    it('retries the same src once without crossOrigin', () => {
      const { container } = render(
        <Artwork src="https://x/retry.jpg" crossfade={false} fallback="playlist" />,
      )
      const first = img(container)!
      fireEvent.error(first)
      const retry = img(container)!
      expect(retry).not.toBe(first)
      expect(retry).toHaveAttribute('src', 'https://x/retry.jpg')
      expect(retry).not.toHaveAttribute('crossorigin')
      expect(screen.queryByRole('img', { name: 'Playlist' })).toBeNull()
    })

    it('shows the fallback when the retry fails too', () => {
      const { container } = render(
        <Artwork src="https://x/gone.jpg" crossfade={false} fallback="playlist" />,
      )
      fireEvent.error(img(container)!)
      fireEvent.error(img(container)!)
      expect(img(container)).toBeNull()
      expect(screen.getByRole('img', { name: 'Playlist' })).toBeInTheDocument()
    })

    it('starts over with CORS for the next src', () => {
      const { container, rerender } = render(
        <Artwork src="https://x/first.jpg" crossfade={false} />,
      )
      fireEvent.error(img(container)!)
      fireEvent.error(img(container)!)
      rerender(<Artwork src="https://x/next.jpg" crossfade={false} />)
      expect(img(container)).toHaveAttribute('crossorigin', 'anonymous')
    })

    it('starts a remounted row on the plain load once its src needed one', () => {
      const first = render(<Artwork src="https://x/remount.jpg" crossfade={false} />)
      fireEvent.error(img(first.container)!)
      first.unmount()
      const again = render(<Artwork src="https://x/remount.jpg" crossfade={false} />)
      expect(img(again.container)).not.toHaveAttribute('crossorigin')
    })

    it('retries inside the crossfade layers as well', async () => {
      const { container } = render(<Artwork src="https://x/fade.jpg" fallback="dj" />)
      fireEvent.error(img(container)!)
      expect(img(container)).not.toHaveAttribute('crossorigin')
      fireEvent.error(img(container)!)
      expect(screen.getAllByRole('img', { name: 'DJ' }).length).toBeGreaterThan(0)
    })
  })
})
