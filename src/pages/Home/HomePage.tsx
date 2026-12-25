import { useEffect, useEffectEvent, useMemo, useRef } from 'react'
import { useNavigation } from '@/app/navigation'
import { showLibraryChip } from '@/pages/Playlists/libraryCache'
import { useKnobNav, type KnobNav } from '@/input/useKnobNav'
import { useOverlayState } from '@/overlays/overlayContext'
import { Card, Carousel } from '@/ui/Carousel'
import { Page } from '@/ui/Page'
import { homeCardKey, homeCards, type HomeCard, type HomeCardKey } from './homeCards'
import { useLastPlayed } from './useLastPlayed'
import styles from './HomePage.module.scss'

export interface HomePageProps {
  /** the device playing, when one is */
  deviceName: string | null
  deviceCount: number
  /** what the Queue card says is up next */
  queueSummary: string
  btDeviceName: string | null
  /** opens the player, or resumes when nothing plays */
  onOpenBar: () => void
  /** App draws the bar, so it needs to know */
  onBarFocus: (focused: boolean) => void
  /** bumped when leaving the player, focuses the bar */
  barFocusRequest: number
}

// the bar is one knob stop before the first card
type HomeKey = HomeCardKey | 'bar'

/** The root of the page stack: a carousel into everything else, under the player while it plays. */
export function HomePage({
  deviceName,
  deviceCount,
  queueSummary,
  btDeviceName,
  onOpenBar,
  onBarFocus,
  barFocusRequest,
}: HomePageProps) {
  const lastPlayed = useLastPlayed()
  const nav = useNavigation()
  const overlays = useOverlayState()

  const cards = useMemo(
    () => homeCards({ deviceName, deviceCount, queueSummary, btDeviceName, lastPlayed }),
    [deviceName, deviceCount, queueSummary, btDeviceName, lastPlayed],
  )
  const keys = useMemo<HomeKey[]>(() => ['bar', ...cards.map(homeCardKey)], [cards])

  const select = (key: HomeKey) => {
    switch (key) {
      case 'bar':
        return onOpenBar()
      case 'playlists':
        return nav.push({ id: 'playlists' })
      case 'recents':
        showLibraryChip('recents')
        return nav.push({ id: 'playlists' })
      case 'queue':
        return nav.push({ id: 'queue' })
      case 'devices':
        return overlays.open('deviceMenu')
      case 'bluetooth':
        return overlays.open('btMenu')
      case 'settings':
        return overlays.open('settings')
    }
  }
  // stands down under a sheet, as the player's swipes do, so the knob never moves cards behind it
  const knob = useKnobNav<HomeKey>({
    keys,
    defaultKey: 'playlists',
    onSelect: select,
    enabled: !overlays.busy,
  })
  const onBar = knob.focusKey === 'bar'
  useEffect(() => onBarFocus(onBar), [onBar, onBarFocus])
  useEffect(() => () => onBarFocus(false), [onBarFocus])

  const focusBar = useEffectEvent(() => knob.setFocus('bar'))
  const handledRequest = useRef(barFocusRequest)
  useEffect(() => {
    if (barFocusRequest === handledRequest.current) return
    handledRequest.current = barFocusRequest
    focusBar()
  }, [barFocusRequest])

  // no card focused while on the bar
  const cardNav: KnobNav<HomeCardKey> = {
    focusKey: onBar ? undefined : (knob.focusKey as HomeCardKey | undefined),
    focusIndex: Math.max(0, knob.focusIndex - 1),
    setFocus: knob.setFocus,
    itemProps: knob.itemProps,
    activate: knob.activate,
  }

  const renderCard = (card: HomeCard, { focused }: { focused: boolean }) => (
    <Card icon={card.icon} title={card.title} subtitle={card.subtitle} focused={focused} />
  )

  return (
    <Page className={styles.home}>
      <Carousel
        label="Home"
        items={cards}
        keyOf={homeCardKey}
        nav={cardNav}
        renderItem={renderCard}
      />
    </Page>
  )
}
