import type { IconName } from '@/ui/icons'

export type HomeCardKey = 'playlists' | 'queue' | 'devices' | 'settings'

export interface HomeCard {
  key: HomeCardKey
  icon: IconName
  title: string
  subtitle: string
}

export interface HomeCardsInput {
  /** the device playing, when one is */
  deviceName: string | null
  /** Spotify Connect devices in reach */
  deviceCount: number
  /** what the Queue card says is up next */
  queueSummary: string
}

export function homeCards({ deviceName, deviceCount, queueSummary }: HomeCardsInput): HomeCard[] {
  const devices =
    deviceName ?? (deviceCount > 0 ? `${deviceCount} available` : 'Open Spotify on your phone')
  return [
    { key: 'playlists', icon: 'playlist', title: 'Playlists', subtitle: 'Your library' },
    {
      key: 'queue',
      icon: 'queue',
      title: 'Queue',
      subtitle: queueSummary,
    },
    { key: 'devices', icon: 'computer', title: 'Devices', subtitle: devices },
    {
      key: 'settings',
      icon: 'sliders',
      title: 'Settings',
      subtitle: 'Display, Bluetooth',
    },
  ]
}

export const homeCardKey = (card: HomeCard) => card.key
