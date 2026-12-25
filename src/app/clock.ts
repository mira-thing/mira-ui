import type { ReconnectReason } from '@/components/ReconnectBanner'
import type { BtTroubleHint } from '@/hooks/useBluetooth'
import type { ScreensaverBy } from '@/hooks/useOverlays'
import type { Route } from './routes'

/** same as the reconnect screen's No internet timeout */
export const CLOCK_PROLONGED_MS = 25000

export interface ClockInput {
  /** null while a dev screen is driving */
  route: Route | null
  openedBy: ScreensaverBy
  /** a screen that needs an answer is up */
  blocked: boolean
  trouble: BtTroubleHint
  deviceName: string | null
  /** a drop held over the player */
  dropReason: ReconnectReason | null
  prolonged: boolean
}

/** the auto clock only covers idle and playback, a manual one also covers drops */
export function clockAllowed({ route, openedBy, blocked }: ClockInput): boolean {
  if (!route || blocked) return false
  if (route.kind === 'idle' || route.kind === 'player') return true
  if (openedBy === 'auto') return false
  if (route.kind === 'spotify-unreachable') return true
  return (
    route.kind === 'offline' &&
    (route.screen === 'checking' || route.screen === 'reconnecting' || route.screen === 'tethering')
  )
}

/** these clear on their own, so the clock waits them out */
export function clockWaits(route: Route | null): boolean {
  return route?.kind === 'booting' || route?.kind === 'auth-pending'
}

/** changes with the problem so the timer restarts */
export function clockProblem(route: Route | null, dropReason: ReconnectReason | null) {
  if (!route) return null
  if (route.kind === 'offline') return `offline:${route.screen}`
  if (route.kind === 'spotify-unreachable') return route.kind
  if (route.kind === 'player' && dropReason) return `drop:${dropReason}`
  return null
}

/** pill text, null leaves it */
export function clockNotice(input: ClockInput): string | null {
  const { route, trouble, deviceName, dropReason, prolonged } = input
  if (!route) return null
  if (route.kind === 'spotify-unreachable') return "Can't reach Spotify"
  if (route.kind === 'player') {
    if (!dropReason) return null
    return prolonged ? 'Still reconnecting to Spotify...' : 'Reconnecting...'
  }
  if (route.kind !== 'offline') return null
  switch (route.screen) {
    case 'checking':
      return 'Checking connection...'
    case 'tethering':
      return 'Turn on hotspot'
    case 'reconnecting':
      if (trouble === 'bond-lost') return 'Pairing needed'
      if (trouble === 'hotspot-off') return 'Turn on hotspot'
      if (prolonged) return 'No internet'
      return deviceName ? `Reconnecting to ${deviceName}...` : 'Reconnecting...'
    default:
      return null
  }
}
