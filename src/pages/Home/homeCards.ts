import type { IconName } from '@/ui/icons'

export type HomeCardKey = 'playlists' | 'queue' | 'devices' | 'bluetooth' | 'settings'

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
  /** the phone connected over Bluetooth, if any */
  btDeviceName: string | null
}

export function homeCards({
  deviceName,
  deviceCount,
  queueSummary,
  btDeviceName,
}: HomeCardsInput): HomeCard[] {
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
      key: 'bluetooth',
      icon: 'bluetoothLarge',
      title: 'Bluetooth',
      subtitle: btDeviceName ?? 'Pair a phone',
    },
    {
      key: 'settings',
      icon: 'sliders',
      title: 'Settings',
      subtitle: 'Display, lyrics, brightness',
    },
  ]
}

export const homeCardKey = (card: HomeCard) => card.key
