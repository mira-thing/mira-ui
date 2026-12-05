import { memo, useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { BRAND_NAME } from '@/brand'
import { Layer } from '@/input/router'
import { useKnobScope } from '@/input/useKnobScope'
import { Icon } from '@/ui/icons'
import { useUiScale } from '@/uiScale'
import { SPONSOR_FADE_MS, isSponsorFading } from './fade'
import styles from './SponsorScreen.module.scss'

export const SPONSOR_URL = 'https://github.com/mira-thing/mira-releases#support'

interface Props {
  onClose: () => void
  /** `performance.now()` when it opened; defaults to mount time */
  openedAt?: number
}

function SponsorScreenImpl({ onClose, openedAt }: Props) {
  const zoom = useUiScale()
  const qrSize = zoom > 1 ? Math.round(220 / zoom) : 220

  const titleId = useId()

  const [mountedAt] = useState(() => performance.now())
  const continueRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const before = document.activeElement
    continueRef.current?.focus({ preventScroll: true })
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [])

  // a press or tap inside the fade-in was meant for what is underneath
  const dismiss = () => {
    if (!isSponsorFading(openedAt ?? mountedAt, performance.now())) onClose()
  }

  // opens by itself over any page, so the knob must not fall through to the volume
  useKnobScope({
    layer: Layer.modal,
    enabled: true,
    onStep: () => true,
    onSelect: () => {
      dismiss()
      return true
    },
  })

  return (
    <div
      className={styles.container}
      style={{ '--sponsor-fade': `${SPONSOR_FADE_MS}ms` } as CSSProperties}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div className={styles.main}>
        <div className={styles.card}>
          <div className={styles.qrWrap}>
            <QRCodeSVG
              value={SPONSOR_URL}
              size={qrSize}
              bgColor="#ffffff"
              fgColor="#000000"
              level="M"
              marginSize={2}
            />
          </div>
          <div className={styles.text}>
            <div className={styles.titleRow}>
              <span id={titleId} className={styles.title}>
                Enjoying {BRAND_NAME}?
              </span>
              <span className={styles.heart} aria-hidden>
                <Icon name="heart" size={36} />
              </span>
            </div>
            <p className={styles.body}>
              {BRAND_NAME} is free, open source, and made by two people in their spare time. If it
              brought your Car Thing back to life, you can help keep it going.
            </p>
            <p className={styles.perks}>
              Sponsors get <strong>early access to betas</strong> and{' '}
              <strong>access to the dev chat</strong>.
            </p>
            <div className={styles.fallback}>
              <div className={styles.fallbackLabel}>Scan the QR or visit</div>
              <div className={styles.fallbackUrl}>
                github.com/
                <wbr />
                mira-thing/
                <wbr />
                mira-releases#support
              </div>
            </div>
            <div className={styles.note}>
              Don't worry, this is the only place we ever ask. Enjoy {BRAND_NAME}.
            </div>
          </div>
        </div>
      </div>
      <div className={styles.dismissWrap}>
        <button ref={continueRef} type="button" className={styles.dismiss} onClick={dismiss}>
          Continue
        </button>
      </div>
    </div>
  )
}

export const SponsorScreen = memo(SponsorScreenImpl)
