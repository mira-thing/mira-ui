import { memo, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useUiScale } from '@/uiScale'
import { MarqueeSyncContext } from './marqueeSync'
import styles from './Marquee.module.scss'

interface Props {
  text: string
  className?: string
}

const SLIDE_PX_PER_SEC = 35
const SLIDE_PHASE_RATIO = 0.32

let nextSyncId = 1

function MarqueeImpl({ text, className }: Props) {
  const wrapRef = useRef<HTMLSpanElement | null>(null)
  const innerRef = useRef<HTMLSpanElement | null>(null)
  const [animate, setAnimate] = useState(false)
  // in a sync group the group runs it
  const group = useContext(MarqueeSyncContext)
  const [syncId] = useState(() => nextSyncId++)
  // NoLyricsView's container is a shrinkable percentage width, so the overflow distance
  // measured below changes with the display size
  const uiScale = useUiScale()

  useLayoutEffect(() => {
    const wrap = wrapRef.current
    const inner = innerRef.current
    if (!wrap || !inner) return

    wrap.style.removeProperty('--marquee-distance')
    wrap.style.removeProperty('--marquee-duration')

    const overflow = inner.offsetWidth - wrap.clientWidth
    if (group) {
      group.set(syncId, { overflow: overflow > 4 ? overflow : 0, els: { wrap } })
      setAnimate(overflow > 4)
      return
    }
    if (overflow > 4) {
      const duration = Math.max(6, overflow / (SLIDE_PX_PER_SEC * SLIDE_PHASE_RATIO))
      wrap.style.setProperty('--marquee-distance', `-${overflow}px`)
      wrap.style.setProperty('--marquee-duration', `${duration.toFixed(1)}s`)
      setAnimate(true)
    } else {
      setAnimate(false)
    }
  }, [text, uiScale, group, syncId])

  useEffect(() => {
    if (!group) return
    return () => group.remove(syncId)
  }, [group, syncId])

  return (
    <span
      ref={wrapRef}
      className={`${styles.wrap} ${animate ? (group ? styles.synced : styles.animating) : ''} ${className ?? ''}`}
    >
      <span className={styles.maskRight}>
        <span ref={innerRef} className={styles.inner} dir="auto">
          {text}
        </span>
      </span>
    </span>
  )
}

export const Marquee = memo(MarqueeImpl)
