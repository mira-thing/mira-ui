import { memo } from 'react'
import { useMinuteClock } from '@/hooks/useMinuteClock'
import { Artwork, type ArtworkFallback } from '@/ui/Artwork'
import { PlayPauseButton } from '@/ui/Button'
import { Surface } from '@/ui/Surface'
import { clockParts } from '@/utils/clock'
import styles from './NowPlayingBar.module.scss'

/** keep in sync with --footer-reserve */
export const NOW_PLAYING_BAR_RESERVE_PX = 84

export interface NowPlayingBarProps {
  /** null = nothing playing, the bar resumes */
  title: string | null
  idleTitle?: string
  artist?: string
  art?: string
  fallback?: ArtworkFallback
  isPaused: boolean
  /** null uses the browser's zone */
  utcOffsetMin: number | null
  onOpen: () => void
  onPlayPause: () => void
  /** knob is on it (home only) */
  focused?: boolean
}

export function NowPlayingBar({
  title,
  idleTitle = 'Nothing playing',
  artist,
  art,
  fallback = 'none',
  isPaused,
  utcOffsetMin,
  onOpen,
  onPlayPause,
  focused = false,
}: NowPlayingBarProps) {
  return (
    <Surface
      variant="bar"
      focused={focused}
      className={`${styles.bar} ${focused ? styles.focused : ''}`}
      data-testid="now-playing-bar"
    >
      {/* one tap target except the button */}
      <button type="button" className={styles.open} onClick={onOpen} tabIndex={-1}>
        <Artwork
          src={art || undefined}
          size={56}
          radius="sm"
          fallback={fallback}
          crossfade={false}
        />
        <span className={styles.text}>
          <span className={styles.title}>{title ?? idleTitle}</span>
          {title && artist ? (
            <>
              <span className={styles.dot} aria-hidden>
                ·
              </span>
              <span className={styles.artist}>{artist}</span>
            </>
          ) : null}
        </span>
      </button>
      <BarClock utcOffsetMin={utcOffsetMin} />
      <PlayPauseButton isPaused={isPaused} onPress={onPlayPause} size="bar" />
    </Surface>
  )
}

/** only this leaf re-renders on the minute */
const BarClock = memo(function BarClock({ utcOffsetMin }: { utcOffsetMin: number | null }) {
  const { time, ampm } = clockParts(useMinuteClock(utcOffsetMin))
  return (
    <span className={styles.clock} data-testid="bar-clock">
      {time}
      <span className={styles.ampm}>{ampm}</span>
    </span>
  )
})
