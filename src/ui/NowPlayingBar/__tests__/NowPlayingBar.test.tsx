import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NowPlayingBar, type NowPlayingBarProps } from '../NowPlayingBar'

function setup(over: Partial<NowPlayingBarProps> = {}) {
  const props: NowPlayingBarProps = {
    title: 'Song',
    artist: 'Artist',
    art: '',
    isPaused: false,
    utcOffsetMin: null,
    onOpen: vi.fn(),
    onPlayPause: vi.fn(),
    ...over,
  }
  render(<NowPlayingBar {...props} />)
  return props
}

describe('NowPlayingBar', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the track on one line and opens the player from anywhere but the button', () => {
    const { onOpen, onPlayPause } = setup()
    expect(screen.getByTestId('now-playing-bar')).toHaveTextContent('Song·Artist')
    fireEvent.click(screen.getByText('Artist'))
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onPlayPause).not.toHaveBeenCalled()
  })

  it('plays and pauses from its button', () => {
    const { onPlayPause, onOpen } = setup({ isPaused: true })
    fireEvent.click(screen.getByRole('button', { name: 'Play' }))
    expect(onPlayPause).toHaveBeenCalledTimes(1)
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('says nothing is playing, with no artist, while idle', () => {
    setup({ title: null })
    expect(screen.getByTestId('now-playing-bar')).toHaveTextContent('Nothing playing')
    expect(screen.queryByText('Artist')).not.toBeInTheDocument()
  })

  it('says what it is told while idle, such as reconnecting', () => {
    setup({ title: null, idleTitle: 'Reconnecting...' })
    expect(screen.getByTestId('now-playing-bar')).toHaveTextContent('Reconnecting...')
  })

  it('keeps the time, turning over on the minute', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 10, 14, 21, 4, 30))
    setup()
    const clock = screen.getByTestId('bar-clock')
    expect(clock).toHaveTextContent('9:04PM')
    act(() => vi.advanceTimersByTime(29_000))
    expect(clock).toHaveTextContent('9:04PM')
    act(() => vi.advanceTimersByTime(1_000))
    expect(clock).toHaveTextContent('9:05PM')
  })
})
