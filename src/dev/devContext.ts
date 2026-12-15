import { createContext, useContext } from 'react'
import type { PageRoute } from '@/app/usePages'

export const DEV_SCREENS_ENABLED = import.meta.env.DEV || import.meta.env.VITE_DEV_SCREENS === '1'

export type DevForcedScreen =
  | null
  | 'connection-chooser'
  | 'pc-connect'
  | 'needs-network'
  | 'starting'
  | 'setting-up'
  | 'boot-splash'
  | 'auth'
  | 'idle'
  | 'playing-lyrics'
  | 'playing-no-lyrics'
  | 'playing-no-art'
  | 'dj-narrating'
  | 'pairing'
  | 'menu'
  | 'power-menu'
  | 'bluetooth-menu'
  | 'settings'
  | 'reconnecting'
  | 'reconnecting-usb'
  | 'spotify-unreachable'
  | 'bt-pairing-needed'
  | 'bt-hotspot-off'
  | 'no-internet'
  | 'checking'
  | 'reconnect-banner'
  | 'debug'
  | 'sponsor'
  | 'screensaver'
  | 'clock-reconnecting'
  | 'clock-no-internet'
  | 'clock-time-off'
  | 'consent'
  | 'update-card'
  | 'welcome-back'
  | 'ui-kit'
  | 'playlists'
  | 'queue'

// dev screens that are a page in the stack, rendered over the mock status
const FORCED_PAGES: Partial<Record<Exclude<DevForcedScreen, null>, PageRoute>> = {
  'ui-kit': { id: 'ui-kit' },
  playlists: { id: 'playlists' },
  queue: { id: 'queue' },
  settings: { id: 'settings' },
}

export function forcedPageOf(forced: DevForcedScreen): PageRoute | null {
  return (forced && FORCED_PAGES[forced]) ?? null
}

export interface DevScreenCtx {
  forced: DevForcedScreen
  setForced: (s: DevForcedScreen) => void
  /** bumped by the dev menu's Home button; App pops to home on each change */
  homeRequests?: number
  goHome?: () => void
}

export const DevScreenContext = createContext<DevScreenCtx>({
  forced: null,
  setForced: () => {},
})

export function useDevScreen(): DevScreenCtx {
  return useContext(DevScreenContext)
}
