import { memo, useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { restartDevice } from '@/api/system'
import { BT_DEVICE_NAME } from '@/brand'
import type { BtTroubleHint, Carriers } from '@/hooks/useBluetooth'
import { useKnobNav } from '@/input/useKnobNav'
import { accentVar, useTheme } from '@/theme/theme'
import { ThemeProvider } from '@/theme/ThemeProvider'
import { Icon, type IconName } from '@/ui/icons'
import styles from './ReconnectingScreen.module.scss'

type Phase = 'checking' | 'reconnecting' | 'no-internet' | 'spotify-unreachable'

interface Props {
  // 'checking'    = brief grace while a link is still handshaking
  // 'reconnecting'= a known phone/USB is offline we are actively retrying
  // 'no-internet' = show the prolonged "lost connection + Restart" view
  // 'spotify-unreachable' = the link is up (pings work) but no answer from spotify
  phase?: Phase
  // the phone we are paging (priority device), if known
  deviceName?: string | null
  // physical links that are up, for cause-aware messaging
  carriers?: Carriers | null
  // hotspot off/phone deleted the pair
  trouble?: BtTroubleHint
  // escape into the connection chooser to set up a different phone/PC
  onSetUpOther?: () => void
  /** last album art, for the background */
  artUrl?: string | null
}

// how long Reconnecting runs before escalating to "No internet" + Restart
const PROLONGED_MS = 25000

type Action = 'restart' | 'other'

interface View {
  icon: IconName
  title: string
  body: string
  /** still retrying, so the chip pulses */
  trying: boolean
}

function viewOf(
  phase: Phase,
  prolonged: boolean,
  deviceName: string | null | undefined,
  carriers: Carriers | null | undefined,
  trouble: BtTroubleHint,
): View {
  const name = deviceName?.trim() || 'your phone'
  const Name = name.charAt(0).toUpperCase() + name.slice(1)
  // usb means a computer, not the last phone
  const viaUsb = carriers?.usb === true && carriers.bt !== true
  const checking = phase === 'checking'

  if (trouble === 'bond-lost' && !checking) {
    return {
      icon: 'bluetooth',
      title: 'Pairing needed',
      body: `${Name} no longer remembers ${BT_DEVICE_NAME}. Forget ${BT_DEVICE_NAME} in your phone's Bluetooth settings, then pair again.`,
      trying: false,
    }
  }
  if (trouble === 'hotspot-off' && !checking) {
    return {
      icon: 'devicePhone',
      title: 'Turn on hotspot',
      body: `Connected to ${name}, but internet sharing is off. Turn on Personal Hotspot (iPhone) or Bluetooth tethering (Android) and it connects on its own.`,
      trying: true,
    }
  }
  if (checking) {
    return {
      icon: 'globe',
      title: 'Checking connection...',
      body: 'Finishing the connection, one moment.',
      trying: true,
    }
  }
  if (phase === 'spotify-unreachable') {
    return {
      icon: 'warning',
      title: "Can't reach Spotify",
      body: `The connection works, but Spotify isn't responding. Turn internet sharing off and on again on your phone or computer, or restart ${BT_DEVICE_NAME}.`,
      trying: false,
    }
  }
  // the daemon never stops paging, so keep pulsing
  if (prolonged) {
    return {
      icon: 'globeOff',
      title: 'No internet',
      body: causeMessage(deviceName, carriers),
      trying: true,
    }
  }
  if (viaUsb) {
    return {
      icon: 'computer',
      title: 'Reconnecting...',
      body: `${BT_DEVICE_NAME} is getting back online through your computer.`,
      trying: true,
    }
  }
  if (deviceName) {
    return {
      icon: 'devicePhone',
      title: `Reconnecting to ${name}...`,
      body: `Bring ${name} back in range and ${BT_DEVICE_NAME} reconnects on its own.`,
      trying: true,
    }
  }
  return {
    icon: 'globe',
    title: 'Reconnecting...',
    body: `${BT_DEVICE_NAME} is trying to get back online.`,
    trying: true,
  }
}

// Offline status view
function ReconnectingScreenImpl({
  phase = 'reconnecting',
  deviceName,
  carriers,
  trouble = null,
  onSetUpOther,
  artUrl,
}: Props) {
  const [timedOut, setTimedOut] = useState(false)
  const [restarting, setRestarting] = useState(false)

  useEffect(() => {
    if (phase !== 'reconnecting') return
    const t = window.setTimeout(() => setTimedOut(true), PROLONGED_MS)
    return () => window.clearTimeout(t)
  }, [phase])

  const checking = phase === 'checking'
  const prolonged = phase === 'no-internet' || phase === 'spotify-unreachable' || timedOut
  const view = viewOf(phase, prolonged, deviceName, carriers, trouble)

  const onRestart = () => {
    if (restarting) return
    setRestarting(true)
    restartDevice().catch(() => setRestarting(false))
  }

  const actions: Action[] = checking
    ? []
    : [...(prolonged ? (['restart'] as const) : []), ...(onSetUpOther ? (['other'] as const) : [])]
  const knob = useKnobNav<Action>({
    keys: actions,
    onSelect: (a) => (a === 'restart' ? onRestart() : onSetUpOther?.()),
  })
  const focusRestart = useEffectEvent(() => knob.setFocus('restart'))
  useEffect(() => {
    if (prolonged) focusRestart()
  }, [prolonged])

  return (
    <ThemeProvider art={artUrl ?? undefined} remember className={styles.container}>
      <Stage view={view}>
        {actions.length ? (
          <div className={styles.actions}>
            {actions.includes('restart') ? (
              <button
                type="button"
                className={`${styles.primary} ${knob.focusKey === 'restart' ? styles.focused : ''}`}
                onClick={() => knob.itemProps('restart').onClick()}
              >
                {restarting ? 'Restarting...' : 'Restart'}
              </button>
            ) : null}
            {actions.includes('other') ? (
              <button
                type="button"
                className={`${styles.secondary} ${knob.focusKey === 'other' ? styles.focused : ''}`}
                onClick={() => knob.itemProps('other').onClick()}
              >
                Set up a different connection
              </button>
            ) : null}
          </div>
        ) : null}
      </Stage>
    </ThemeProvider>
  )
}

// inside the provider so it gets the album accent
function Stage({ view, children }: { view: View; children: ReactNode }) {
  const theme = useTheme()
  return (
    <div className={styles.stage} style={accentVar(theme)} role="status">
      <span className={`${styles.chip} ${view.trying ? styles.trying : ''}`} aria-hidden>
        <Icon name={view.icon} size={44} />
      </span>
      <h1 className={styles.title}>{view.title}</h1>
      <p className={styles.body}>{view.body}</p>
      {children}
    </div>
  )
}

// a more cause aware "why there's no internet" line
function causeMessage(
  deviceName: string | null | undefined,
  carriers: Carriers | null | undefined,
) {
  const name = deviceName?.trim()
  if (carriers?.usb && !carriers.bt) {
    return "USB is connected but your computer isn't sharing internet."
  }
  if (name) {
    return `Still trying to reach ${name}. Make sure it's nearby and Bluetooth tethering is on.`
  }
  return 'Still trying to get back online. Check your phone or USB cable.'
}

export const ReconnectingScreen = memo(ReconnectingScreenImpl)
