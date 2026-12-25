import { memo, useEffect, useRef, useState } from 'react'
import { BRAND_NAME } from '@/brand'
import { Layer } from '@/input/router'
import { useKnobScope } from '@/input/useKnobScope'
import { ThemeProvider } from '@/theme/ThemeProvider'
import styles from './WelcomeBack.module.scss'

// matches the .leaving animation
export const WELCOME_LEAVE_MS = 500

interface Props {
  /** last art before the flash, for the background */
  artUrl: string | null
  /** debug is up, so it gets the knob and Back */
  paused?: boolean
  onContinue: () => void
  onStartFresh: () => Promise<void>
}

type View = 'choose' | 'confirm' | 'resetting' | 'leaving'

function ChevronIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="m9 6 6 6-6 6"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function WelcomeBackImpl({ artUrl, paused = false, onContinue, onStartFresh }: Props) {
  const [view, setView] = useState<View>('choose')
  // 0 is the safe choice in both steps
  const [sel, setSelState] = useState<0 | 1>(0)
  // ref so a press right after a turn gets the new choice
  const selRef = useRef<0 | 1>(0)
  const setSel = (next: 0 | 1) => {
    selRef.current = next
    setSelState(next)
  }
  // knob and back can both fire before a render
  const viewRef = useRef<View>('choose')
  const go = (next: View) => {
    viewRef.current = next
    setView(next)
  }
  const leaveTimer = useRef(0)
  const [resetFailed, setResetFailed] = useState(false)

  useEffect(() => () => window.clearTimeout(leaveTimer.current), [])

  const choose = (option: 0 | 1) => {
    const current = viewRef.current
    if (current === 'choose') {
      if (option === 0) {
        go('leaving')
        leaveTimer.current = window.setTimeout(onContinue, WELCOME_LEAVE_MS)
      } else {
        go('confirm')
        setSel(0)
        setResetFailed(false)
      }
    } else if (current === 'confirm') {
      if (option === 0) {
        go('choose')
        setSel(0)
      } else {
        go('resetting')
        setResetFailed(false)
        onStartFresh().catch(() => {
          go('confirm')
          setResetFailed(true)
        })
      }
    }
  }

  // system layer, nothing under it gets the knob
  useKnobScope({
    layer: Layer.system,
    enabled: !paused,
    onStep: (dir) => setSel(dir > 0 ? 1 : 0),
    onSelect: () => choose(selRef.current),
  })

  // back only leaves the confirm step
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || paused) return
      e.preventDefault()
      e.stopPropagation()
      if (viewRef.current === 'confirm') choose(0)
    }
    window.addEventListener('keydown', onKeyDown, { capture: true })
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true })
  })

  const focus = (option: 0 | 1) => (sel === option ? styles.focused : '')
  const choosing = view === 'choose' || view === 'leaving'

  return (
    <div
      className={`${styles.container} ${view === 'leaving' ? styles.leaving : ''}`}
      role="dialog"
      aria-label="Welcome back"
    >
      <ThemeProvider art={artUrl ?? undefined} className={styles.ground}>
        <div className={styles.stage}>
          {choosing ? (
            <div className={styles.content} key="choose">
              <h1 className={`${styles.title} ${styles.rise}`}>Welcome back to {BRAND_NAME}</h1>
              <p className={`${styles.body} ${styles.rise}`}>
                Your Spotify sign-in and settings are still here.
              </p>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={`${styles.primary} ${styles.rise} ${focus(0)}`}
                  onClick={() => choose(0)}
                >
                  <span>Continue</span>
                  <ChevronIcon />
                </button>
                <button
                  type="button"
                  className={`${styles.quiet} ${styles.rise} ${focus(1)}`}
                  onClick={() => choose(1)}
                >
                  Start fresh
                </button>
              </div>
            </div>
          ) : (
            <div className={styles.content} key="confirm">
              <h1 className={`${styles.title} ${styles.rise}`}>Start fresh?</h1>
              <p className={`${styles.body} ${styles.rise}`}>
                This signs you out of Spotify and forgets your settings and paired phones, then
                restarts.
              </p>
              <div className={`${styles.confirmActions} ${styles.rise}`}>
                <button
                  type="button"
                  className={`${styles.choice} ${focus(0)}`}
                  onClick={() => choose(0)}
                  disabled={view === 'resetting'}
                >
                  Go back
                </button>
                <button
                  type="button"
                  className={`${styles.choice} ${styles.danger} ${focus(1)}`}
                  onClick={() => choose(1)}
                  disabled={view === 'resetting'}
                >
                  {view === 'resetting'
                    ? 'Resetting...'
                    : resetFailed
                      ? "Didn't reset, try again"
                      : 'Erase and restart'}
                </button>
              </div>
            </div>
          )}
        </div>
      </ThemeProvider>
    </div>
  )
}

export const WelcomeBack = memo(WelcomeBackImpl)
