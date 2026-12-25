import { memo, useState } from 'react'
import { Layer } from '@/input/router'
import { useKnobNav } from '@/input/useKnobNav'
import { accentVar, useTheme } from '@/theme/theme'
import { MarqueeSync } from '@/ui/TrackText'
import { MenuGrid, MenuLink, MenuSheet, MenuTile } from './MenuSheet'

interface Props {
  open: boolean
  onClose: () => void

  showLyrics: boolean
  onToggleLyrics: () => void

  karaokeLyrics: boolean
  onToggleKaraoke: () => void

  voiceMic: boolean
  onToggleVoiceMic: () => void

  currentDevice?: string
  onOpenDevices: () => void

  onOpenSettings: () => void
  /** back to home from anywhere */
  onGoHome: () => void
}

type Item = 'lyrics' | 'karaoke' | 'mic' | 'home' | 'devices' | 'settings'
const ITEMS: readonly Item[] = ['lyrics', 'karaoke', 'mic', 'home', 'devices', 'settings']

function MenuImpl({
  open,
  onClose,
  showLyrics,
  onToggleLyrics,
  karaokeLyrics,
  onToggleKaraoke,
  voiceMic,
  onToggleVoiceMic,
  currentDevice,
  onOpenDevices,
  onOpenSettings,
  onGoHome,
}: Props) {
  const theme = useTheme()
  const actions: Record<Item, () => void> = {
    lyrics: onToggleLyrics,
    karaoke: onToggleKaraoke,
    mic: onToggleVoiceMic,
    home: onGoHome,
    devices: onOpenDevices,
    settings: onOpenSettings,
  }
  const nav = useKnobNav({
    keys: ITEMS,
    onSelect: (item) => actions[item](),
    enabled: open,
    layer: Layer.modal,
  })

  // every open starts at the top
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    if (open) nav.setFocus(ITEMS[0])
  }

  return (
    <MenuSheet open={open} onClose={onClose} title="Quick access" style={accentVar(theme)}>
      <MarqueeSync paused={!open}>
        <MenuGrid columns={3}>
          <MenuTile
            icon="textLines"
            label="Show lyrics"
            on={showLyrics}
            {...nav.itemProps('lyrics')}
          />
          <MenuTile
            icon="lyrics"
            label="Karaoke"
            on={karaokeLyrics}
            {...nav.itemProps('karaoke')}
          />
          <MenuTile
            icon={voiceMic ? 'microphone' : 'microphoneOff'}
            label="Mic"
            on={voiceMic}
            {...nav.itemProps('mic')}
          />
        </MenuGrid>
        <MenuGrid columns={3}>
          <MenuLink icon="home" label="Home" detail="Your library" {...nav.itemProps('home')} />
          <MenuLink
            icon="speakerBox"
            label="Devices"
            detail={currentDevice ?? 'Switch'}
            {...nav.itemProps('devices')}
          />
          <MenuLink
            icon="gear"
            label="Settings"
            detail="Display, brightness, Bluetooth"
            {...nav.itemProps('settings')}
          />
        </MenuGrid>
      </MarqueeSync>
    </MenuSheet>
  )
}

export const Menu = memo(MenuImpl)
