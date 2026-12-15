import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { AuthScreen } from '@/components/AuthScreen'
import { BootSplash } from '@/components/BootSplash'
import { CheckinConsent } from '@/components/CheckinConsent'
import { ConnectionChooser } from '@/components/ConnectionChooser'
import { NeedsNetwork } from '@/components/NeedsNetwork'
import { ReportDialog } from '@/components/ReportDialog'
import { PcConnect } from '@/components/PcConnect'
import type { ReconnectReason } from '@/components/ReconnectBanner'
import { ReconnectingScreen } from '@/components/ReconnectingScreen'
import { Screensaver } from '@/components/Screensaver'
import { SponsorScreen } from '@/components/SponsorScreen'
import { UpdateCard } from '@/components/UpdateCard'
import { WelcomeBack } from '@/components/WelcomeBack'
import { DebugScreen } from '@/components/DebugScreen'
import { InputRouter } from '@/input/InputRouter'
import { NavigationContext, type Navigation } from '@/app/navigation'
import { LEAVE_FALLBACK_MS, PageShell } from '@/app/PageShell'
import { getBrowsedContext } from '@/app/browsedContext'
import { createRouteBack, RouteBackContext } from '@/app/routeBack'
import { resolveRoute, type Route } from '@/app/routes'
import { CLOCK_PROLONGED_MS, clockAllowed, clockNotice, clockProblem } from '@/app/clock'
import { usePages, type PageEntry, type PageId } from '@/app/usePages'
import {
  DEV_SCREENS_ENABLED,
  forcedPageOf,
  useDevScreen,
  type DevForcedScreen,
} from '@/dev/devContext'
import { makeMockStatus, MOCK_NARRATION, type MockStatusKind } from '@/dev/mockStatus'
import { useAuth } from '@/hooks/useAuth'
import { useConnectDevices } from '@/hooks/useConnectDevices'
import { useCheckinConsent } from '@/hooks/useCheckinConsent'
import { useConnectivity } from '@/hooks/useConnectivity'
import { useControls } from '@/hooks/useControls'
import { useDelayedFlag } from '@/hooks/useDelayedFlag'
import { useDiscoverableWhilePairing } from '@/hooks/useDiscoverableWhilePairing'
import { useDeviceSwitch } from '@/hooks/useDeviceSwitch'
import { useHardwareButtons } from '@/hooks/useHardwareButtons'
import { useIdleScreensaver } from '@/hooks/useIdleScreensaver'
import { useFlashReset } from '@/hooks/useFlashReset'
import { useLastArtUrl } from '@/hooks/useLastArtUrl'
import { isDJContext, presentTrack, useDJNarration } from '@/hooks/useDJNarration'
import { useNotify } from '@/notify/notifyContext'
import { useObserver } from '@/hooks/useObserver'
import { useOfflineScreen } from '@/hooks/useOfflineScreen'
import { useOverlays, type OverlayId } from '@/hooks/useOverlays'
import { OverlayContext, useOverlayState } from '@/overlays/overlayContext'
import { OverlayHost } from '@/overlays/OverlayHost'
import { AuthPage } from '@/pages/Auth/AuthPage'
import { BootPage } from '@/pages/Boot/BootPage'
import { HomePage } from '@/pages/Home/HomePage'
import { OfflinePage } from '@/pages/Offline/OfflinePage'
import { PlayerPage } from '@/pages/Player/PlayerPage'
import { PlaylistPage } from '@/pages/Playlist/PlaylistPage'
import { PlaylistsPage } from '@/pages/Playlists/PlaylistsPage'
import { SettingsPage } from '@/pages/Settings/SettingsPage'
import { QueuePage } from '@/pages/Queue/QueuePage'
import { queueKeyOf, queueViewSummary, upNextSummary } from '@/pages/Queue/upNext'
import { useQueueView } from '@/pages/Queue/useQueueView'
import { UiKitPage } from '@/pages/UiKit/UiKitPage'
import { artSizeFor } from '@/pages/Player/playerLayout'
import { usePlayerControls } from '@/hooks/usePlayerControls'
import { usePrefetch } from '@/hooks/usePrefetch'
import { useTrackScene } from '@/hooks/useTrackScene'
import { resolveDropReason, useHeldStatus } from '@/hooks/useReconnect'
import { useSponsorGate } from '@/hooks/useSponsorGate'
import { useUpdateNotice } from '@/hooks/useUpdateNotice'
import { useUtcOffset } from '@/hooks/useUtcOffset'
import { useOfflineClock } from '@/hooks/useOfflineClock'
import { useWelcomeBack } from '@/hooks/useWelcomeBack'
import { resumeLastDevice } from '@/api/client'
import type { ObserverStatus, ObserverStatusActive, QueueTrack } from '@/api/types'
import { initSettings, useSettings } from '@/settings'
import { NowPlayingBar } from '@/ui/NowPlayingBar'
import styles from './App.module.scss'

const IDLE_STATUS: ObserverStatus = { active: false, message: 'no session' }
const NO_TRACKS: readonly QueueTrack[] = []
// dev screens that draw the page stack with nothing over it
const SHOWS_HOME = new Set<DevForcedScreen>([
  'idle',
  'playing-lyrics',
  'playing-no-lyrics',
  'playing-no-art',
  'dj-narrating',
])

/**
 * Owns the overlay stack and the input router so every screen below can reach them, and
 * nothing else.
 * The dev-screen override lives here because it is what `useOverlays` needs to
 * treat a forced menu as open.
 */
export default function App() {
  const { forced, setForced } = useDevScreen()

  // a forced screen shows its overlay without touching the real state
  const forcedOpen = useMemo(
    () => ({
      menu: forced === 'menu' || undefined,
      powerMenu: forced === 'power-menu' || undefined,
      btMenu: forced === 'bluetooth-menu' || undefined,
    }),
    [forced],
  )
  // closing a forced menu has to drop the override too, or it springs back
  const onOverlayClosed = useCallback(
    (id: OverlayId) => {
      if (
        (id === 'menu' && forced === 'menu') ||
        (id === 'powerMenu' && forced === 'power-menu') ||
        (id === 'btMenu' && forced === 'bluetooth-menu')
      ) {
        setForced('playing-lyrics')
      }
    },
    [forced, setForced],
  )
  const overlays = useOverlays({ forcedOpen, onClosed: onOverlayClosed })

  // outside the pages so it animates in once
  const welcome = useWelcomeBack()
  // no status yet, so this is what played before the flash
  const lastArtUrl = useLastArtUrl(null)
  const forcedWelcome = forced === 'welcome-back'
  const showWelcome = welcome.show || forcedWelcome

  return (
    <OverlayContext.Provider value={overlays}>
      <InputRouter>
        <AppContent welcomeUp={showWelcome} />
        {showWelcome ? (
          <WelcomeBack
            artUrl={lastArtUrl}
            onContinue={forcedWelcome ? () => setForced(null) : welcome.onContinue}
            onStartFresh={forcedWelcome ? async () => {} : welcome.onStartFresh}
          />
        ) : null}
      </InputRouter>
    </OverlayContext.Provider>
  )
}

// the player's first raster outlasts most of a fade-in, so it slides in already opaque
const SLIDE_IN_PAGES: readonly PageId[] = ['player']

function AppContent({ welcomeUp }: { welcomeUp: boolean }) {
  const auth = useAuth()
  const {
    status: realStatus,
    loading,
    connected,
    setupProgress,
    narration: seenNarration,
  } = useObserver()
  const notify = useNotify()
  const { forced, setForced, homeRequests = 0 } = useDevScreen()
  const overlays = useOverlayState()
  // `overlays` itself is a new object on every open and close; these three are
  // not, so anything that ends up in a dep array is built from them
  const { open: openOverlay, close: closeOverlay, openScreensaver } = overlays

  const { play, pause, next, prev, seek, playContext, setVolume, setShuffle, djSignal, setRepeat } =
    useControls()
  usePrefetch(realStatus)
  const {
    online,
    carriers,
    pairing: realPairing,
    trouble: btTrouble,
    clockSynced,
    setDiscoverable,
    hasKnownDevice,
    btConnectedDevice,
    topKnownDeviceName,
    wasOnline,
  } = useConnectivity()
  const connectDevices = useConnectDevices()

  const closeDeviceMenu = useCallback(() => overlays.close('deviceMenu'), [overlays])
  const onPickDevice = useDeviceSwitch({
    status: realStatus,
    notify,
    onPicked: closeDeviceMenu,
  })

  const settings = useSettings()
  const showLyricsReal = settings.showLyrics

  // get settings from the daemon
  useEffect(() => {
    void initSettings()
  }, [])

  // Cold-boot rescue: fall through from BootSplash to NeedsNetwork after
  // BOOT_STUCK_MS without an online signal, so the user gets actionable
  // instructions instead of staring at a splash forever.
  const BOOT_STUCK_MS = 12000
  const bootStuck = useDelayedFlag(true, BOOT_STUCK_MS)

  // if something goes wrong change the text to try restarting
  // TODO: maybe not needed at this point since some further changes while developing the bluetooth flow showed this was not an issue as i thought
  const LOAD_STUCK_MS = 30000
  const loadStuck = useDelayedFlag(true, LOAD_STUCK_MS)

  const mockKind: MockStatusKind =
    forced === 'playing-no-art' ? 'no-art' : forced === 'dj-narrating' ? 'dj' : 'track'
  const mockStatus = useMemo<ObserverStatusActive>(() => makeMockStatus(mockKind), [mockKind])
  const forcedPage = forcedPageOf(forced)

  // the forced screens that show the player in the page shell, over the mock status
  const forcedPlaying =
    forced === 'playing-lyrics' ||
    forced === 'playing-no-lyrics' ||
    forced === 'playing-no-art' ||
    forced === 'dj-narrating' ||
    forced === 'pairing' ||
    forced === 'menu' ||
    forced === 'power-menu' ||
    forced === 'bluetooth-menu' ||
    forced === 'reconnect-banner' ||
    forcedPage !== null
  const status = forcedPlaying ? mockStatus : forced === 'idle' ? IDLE_STATUS : realStatus

  const SPOTIFY_STUCK_MS = 60000
  const playerStartingUp = status != null && !status.active && status.message === 'starting up'
  const splashOnlineStuck = playerStartingUp && online === true && !auth.url
  const spotifyStuck = useDelayedFlag(splashOnlineStuck, SPOTIFY_STUCK_MS)

  // hold the last now-playing through any small drops in network
  const heldStatus = useHeldStatus(realStatus)

  // small drops while the phone is still reachable
  const dropReason = resolveDropReason({
    suppressed: !!forced,
    held: heldStatus,
    status: realStatus,
    online,
    connected,
  })
  const reconnecting = dropReason !== null

  const offline = useOfflineScreen({
    suppressed: !!forced,
    online,
    carriers,
    btConnectedDevice,
    hasKnownDevice,
    wasOnline,
    heldStatus,
    bootStuck,
    reconnecting,
  })
  const offlineScreen = offline.screen

  const showLyrics = forced === 'playing-no-lyrics' ? false : showLyricsReal
  const pairing =
    forced === 'pairing' ? { address: 'AB:CD:EF:01:23:45', passkey: '123456' } : realPairing

  // an overlay owns the screen, or something that is not an overlay does
  // welcome back blocks everything under it
  const overlayBusy =
    overlays.busy || welcomeUp || !!forced || auth.required || reconnecting || !!pairing

  const openConsent = useCallback(() => openOverlay('consent'), [openOverlay])
  const openSponsor = useCallback(() => openOverlay('sponsor'), [openOverlay])
  const openUpdateCard = useCallback(() => openOverlay('updateCard'), [openOverlay])
  const closeUpdateCard = useCallback(() => closeOverlay('updateCard'), [closeOverlay])
  const closeConsent = useCallback(() => closeOverlay('consent'), [closeOverlay])
  const openScreensaverAuto = useCallback(() => openScreensaver('auto'), [openScreensaver])
  const closeScreensaver = useCallback(() => closeOverlay('screensaver'), [closeOverlay])

  useIdleScreensaver({
    open: overlays.isOpen('screensaver'),
    openedBy: overlays.screensaverBy,
    busy: overlayBusy,
    consentOpen: overlays.isOpen('consent'),
    updateCardOpen: overlays.isOpen('updateCard'),
    loading,
    status: realStatus,
    onOpen: openScreensaverAuto,
    onClose: closeScreensaver,
  })

  // discoverable while the Bluetooth pairing screen is up
  const pairingScreenShown = forced === 'needs-network' || offlineScreen === 'bluetooth'
  useDiscoverableWhilePairing({
    pairingScreenShown,
    btMenuOpen: overlays.isOpen('btMenu'),
    setDiscoverable,
  })

  const closePowerMenu = useCallback(() => overlays.close('powerMenu'), [overlays])

  // what's on screen, for the clock
  const route = forced
    ? null
    : resolveRoute({
        offlineScreen,
        auth,
        status,
        setupProgress,
        loading,
        online,
        reconnecting,
        playerStartingUp,
        spotifyStuck,
        splashOnlineStuck,
        loadStuck,
      })

  const problem = clockProblem(route, dropReason)
  const problemProlonged = useDelayedFlag(
    problem !== null,
    CLOCK_PROLONGED_MS,
    problem ?? undefined,
  )
  const clock = {
    route,
    openedBy: overlays.screensaverBy,
    blocked:
      welcomeUp ||
      !!pairing ||
      overlays.isOpen('consent') ||
      overlays.isOpen('updateCard') ||
      overlays.isOpen('sponsor') ||
      overlays.isOpen('debug') ||
      overlays.isOpen('report'),
    trouble: btTrouble,
    deviceName: topKnownDeviceName,
    dropReason,
    prolonged: problemProlonged,
  }
  const canOpenClock = clockAllowed({ ...clock, openedBy: 'manual' })
  const clockFits = clockAllowed(clock)

  const onOpenScreensaver = () => {
    if (!canOpenClock) return
    closePowerMenu()
    overlays.openScreensaver('manual')
  }

  // anything that needs an answer beats the clock
  const screensaverOpen = overlays.isOpen('screensaver')
  useOfflineClock({
    enabled: settings.clockWhenOffline,
    problem,
    canOpen: canOpenClock,
    clockOpen: screensaverOpen,
    onOpen: () => overlays.openScreensaver('manual'),
  })
  useEffect(() => {
    if (screensaverOpen && !clockFits) closeScreensaver()
  }, [screensaverOpen, clockFits, closeScreensaver])

  // remembered across boots: the screensaver needs both on a cold start
  const lastArtUrl = useLastArtUrl(realStatus)
  const utcOffsetMin = useUtcOffset(realStatus)

  useFlashReset(realStatus)
  const { choose: chooseConsent, pending: consentPending } = useCheckinConsent({
    status: realStatus,
    loading,
    open: overlays.isOpen('consent'),
    busy: overlayBusy,
    updateCardOpen: overlays.isOpen('updateCard'),
    onAsk: openConsent,
    onAnswered: closeConsent,
  })

  useSponsorGate({
    status: realStatus,
    busy: overlayBusy,
    consentOpen: overlays.isOpen('consent'),
    consentPending,
    updateCardOpen: overlays.isOpen('updateCard'),
    shown: overlays.sponsorShown,
    onShow: openSponsor,
  })

  const {
    version: latestVersion,
    highlights: latestHighlights,
    mandatory: updateMandatory,
    skip: skipVersion,
  } = useUpdateNotice({
    status: realStatus,
    loading,
    open: overlays.isOpen('updateCard'),
    consentOpen: overlays.isOpen('consent'),
    busy: overlayBusy,
    remindAt: overlays.updateRemindAt(),
    onShow: openUpdateCard,
    onDismiss: closeUpdateCard,
  })

  const pages = usePages()
  const [routeBack] = useState(createRouteBack)
  const playingRef = useRef(false)
  const rootOnly = pages.depth === 1
  const pushRootPage = pages.push

  // double back only counts if the first back left the player
  const currentPageId = pages.current.id
  const backLeftPlayer = useRef(false)

  // leaving the player lands on the bar
  const [barFocused, setBarFocused] = useState(false)
  const [barFocusRequest, setBarFocusRequest] = useState(0)
  const [lastPageId, setLastPageId] = useState(currentPageId)
  if (lastPageId !== currentPageId) {
    setLastPageId(currentPageId)
    if (lastPageId === 'player' && currentPageId === 'home') setBarFocusRequest((n) => n + 1)
  }

  // hardware back button
  const goBack = useCallback(() => {
    backLeftPlayer.current = false
    if (overlays.goBack(overlayBusy)) return
    backLeftPlayer.current = !overlayBusy && currentPageId === 'player'
    if (offline.active && offline.method !== 'chooser') {
      offline.setMethod('chooser')
      return
    }
    // back out of the chooser the reconnecting screen pushed us into
    if (offline.active && offline.setupOverride) {
      offline.setSetupOverride(false)
      return
    }
    if (routeBack.run()) return
    // a forced page is what is showing, so Back leaves it for the player beneath
    if (forcedPage !== null) {
      setForced('playing-lyrics')
      return
    }
    // Home is the root, so Back has nowhere to pop to; while a track plays it returns to the player
    if (!overlayBusy && playingRef.current && rootOnly) pushRootPage({ id: 'player' })
  }, [
    overlays,
    overlayBusy,
    offline,
    routeBack,
    forcedPage,
    setForced,
    rootOnly,
    pushRootPage,
    currentPageId,
  ])

  const controls = usePlayerControls({
    status: status && status.active ? status : null,
    play,
    pause,
    next,
    prev,
    seek,
    setShuffle,
    djSignal,
    setRepeat,
    onCommandError: (message) => notify(message, { variant: 'error' }),
  })

  const savableStatus = status && status.active ? status : reconnecting ? heldStatus : null
  const scene = useTrackScene(savableStatus, controls.transitioning, controls.trackTransition)
  // resolved here so the hook stays unconditional
  const isDJ = isDJContext(savableStatus)
  // owns the DJ hold
  const liveNarration = useDJNarration(savableStatus, seenNarration)
  const narration = forced === 'dj-narrating' ? MOCK_NARRATION : liveNarration
  const statusActive = status?.active === true
  const onPlayPauseActive = controls.onPlayPause
  const resumeLast = useCallback(() => {
    void resumeLastDevice().catch(() => {
      notify('Nothing to resume. Start playback on a device', { variant: 'info' })
    })
  }, [notify])
  const onHardwarePlayPause = useCallback(() => {
    if (statusActive) onPlayPauseActive()
    else resumeLast()
  }, [statusActive, onPlayPauseActive, resumeLast])

  const openDebug = useCallback(() => openOverlay('debug'), [openOverlay])

  const openQueueShortcut = () => {
    const fromPlayer = backLeftPlayer.current
    backLeftPlayer.current = false
    if (!fromPlayer) return goBack()
    if (overlayBusy || forcedPage !== null || pages.current.id === 'queue') return
    pages.push({ id: 'queue' })
  }

  const hardware = useHardwareButtons({
    status: status && status.active ? status : null,
    onPlayPause: onHardwarePlayPause,
    setVolume,
    playContext,
    inDJSet: isDJ,
    djNarrating: narration.narrating,
    onDJSignal: controls.onDJSignal,
    onBack: goBack,
    browsedContext: getBrowsedContext,
    onBackDouble: openQueueShortcut,
    onTogglePowerMenu: () => {
      if (overlays.isOpen('screensaver')) {
        overlays.close('screensaver')
        return
      }
      overlays.toggle('powerMenu')
    },
    onScreensaver: onOpenScreensaver,
    onOpenDebug: openDebug,
    notify,
  })

  // home and the player share one shell, so moving between them never remounts it
  const shellShown = route
    ? route.kind === 'idle' || route.kind === 'player'
    : forced === 'idle' || forcedPlaying
  const playing = shellShown && (route ? route.kind === 'player' : forcedPlaying) && !!savableStatus

  // the player keeps drawing its last status while it leaves, theme included
  const playerStatus = useHeldStatus(savableStatus)
  // full queue for the home card, only while home is on top
  const homeQueue = useQueueView(
    pages.current.id === 'home' && playing && playerStatus ? queueKeyOf(playerStatus) : null,
  )
  const playerLeft = useDelayedFlag(!playing, LEAVE_FALLBACK_MS)

  // playback starting on home brings the player up; from deeper, it waits on home's card
  const shellWasShown = useRef(false)
  const wasPlaying = useRef(false)
  const { push: pushPage, drop: dropPage } = pages
  const depth = pages.depth
  useLayoutEffect(() => {
    // a shell only now appearing has no page to animate away from
    const silent = !shellWasShown.current
    shellWasShown.current = shellShown
    const started = playing && !wasPlaying.current
    wasPlaying.current = playing
    playingRef.current = playing
    // on every pass, so a player pushed in the tick playback stopped goes too
    if (!playing) dropPage('player')
    else if (started && depth === 1) pushPage({ id: 'player' }, { silent })
  }, [playing, shellShown, depth, pushPage, dropPage])

  // dev: any other forced screen hides home, so going home swaps it for the player's mock status
  const seenHomeRequests = useRef(homeRequests)
  const { reset: resetPages } = pages
  useEffect(() => {
    if (homeRequests === seenHomeRequests.current) return
    seenHomeRequests.current = homeRequests
    if (forced && !SHOWS_HOME.has(forced)) setForced('playing-lyrics')
    resetPages()
  }, [homeRequests, forced, setForced, resetPages])

  // dev: a forced page isn't in the stack, so leaving it forward first puts it there
  const forcedFocusKey = useRef<string | undefined>(undefined)
  const { setFocusKey } = pages
  const navigation = useMemo<Navigation>(
    () => ({
      push: (route) => {
        if (forcedPage !== null) {
          setForced('playing-lyrics')
          resetPages()
          pushPage(forcedPage, { silent: true })
          if (forcedFocusKey.current !== undefined) setFocusKey(forcedFocusKey.current)
          forcedFocusKey.current = undefined
        }
        pushPage(route)
      },
      pop: pages.pop,
      reset: resetPages,
      setFocusKey: (key) => {
        if (forcedPage !== null) forcedFocusKey.current = key
        else setFocusKey(key)
      },
    }),
    [forcedPage, setForced, resetPages, pushPage, pages.pop, setFocusKey],
  )

  // ambient screensaver background
  let screensaverArt: string | null = null
  if (overlays.isOpen('screensaver') || forced === 'screensaver') {
    screensaverArt = savableStatus?.track_image || lastArtUrl
  }
  // an idle screensaver closes the moment music starts, so only a manual one gets the pill
  const screensaverPill = overlays.screensaverBy === 'manual'
  const screensaverTrack = screensaverPill ? (savableStatus?.track_name ?? null) : null
  const screensaverArtist = screensaverPill ? (savableStatus?.track_artist ?? null) : null

  const globalOverlays = (
    <OverlayHost
      volumeOverlay={hardware.volumeOverlay}
      online={online}
      connectDevices={connectDevices}
      onPickDevice={onPickDevice}
      pairing={pairing}
      busy={overlayBusy}
      onChooseConsent={chooseConsent}
      update={{
        latest: latestVersion,
        highlights: latestHighlights,
        mandatory: updateMandatory,
        onSkip: skipVersion,
      }}
    />
  )

  const screensaver = overlays.isOpen('screensaver') ? (
    <Screensaver
      artUrl={screensaverArt}
      trackName={screensaverTrack}
      trackArtist={screensaverArtist}
      utcOffsetMin={utcOffsetMin}
      notice={screensaverPill ? clockNotice(clock) : null}
      timeUnsure={clockSynced === false}
      onClose={closeScreensaver}
      onPlayPause={onHardwarePlayPause}
    />
  ) : null

  return (
    <>
      {renderRoute()}
      {screensaver}
    </>
  )

  function renderRoute() {
    if (forced === 'connection-chooser') {
      return (
        <div className={styles.app}>
          <ConnectionChooser
            onPickPc={() => setForced('pc-connect')}
            onPickBluetooth={() => setForced('needs-network')}
          />
          {globalOverlays}
        </div>
      )
    }
    if (forced === 'pc-connect') {
      return (
        <div className={styles.app}>
          <PcConnect />
          {globalOverlays}
        </div>
      )
    }
    if (forced === 'needs-network') {
      return (
        <div className={styles.app}>
          <NeedsNetwork />
          {globalOverlays}
        </div>
      )
    }
    if (forced === 'starting') {
      return (
        <div className={styles.app}>
          <BootSplash caption="starting up" />
          {globalOverlays}
        </div>
      )
    }
    if (forced === 'setting-up') {
      return (
        <div className={styles.app}>
          <BootSplash caption="setting things up" progress={47} />
          {globalOverlays}
        </div>
      )
    }
    if (forced === 'boot-splash') {
      return (
        <div className={styles.app}>
          <BootSplash />
          {globalOverlays}
        </div>
      )
    }
    if (forced === 'sponsor') {
      return (
        <div className={styles.app}>
          <SponsorScreen onClose={() => setForced(null)} />
        </div>
      )
    }
    if (forced === 'screensaver' || (forced && forced.startsWith('clock-'))) {
      // real clockNotice text
      const reconnecting: Route = { kind: 'offline', screen: 'reconnecting' }
      const devNotice =
        forced === 'clock-reconnecting' || forced === 'clock-no-internet'
          ? clockNotice({
              route: reconnecting,
              openedBy: 'manual',
              blocked: false,
              trouble: null,
              deviceName: 'Pixel 7',
              dropReason: null,
              prolonged: forced === 'clock-no-internet',
            })
          : null
      return (
        <div className={styles.app}>
          <Screensaver
            artUrl={screensaverArt || mockStatus.track_image}
            trackName={screensaverTrack || mockStatus.track_name}
            trackArtist={screensaverArtist || mockStatus.track_artist}
            utcOffsetMin={utcOffsetMin}
            notice={devNotice}
            timeUnsure={forced === 'clock-time-off'}
            onClose={() => setForced(null)}
            onPlayPause={onHardwarePlayPause}
          />
        </div>
      )
    }
    if (forced === 'consent') {
      return (
        <div className={styles.app}>
          <CheckinConsent onChoose={() => setForced(null)} />
        </div>
      )
    }
    if (forced === 'update-card') {
      return (
        <div className={styles.app}>
          <UpdateCard
            latest="1.1.0"
            highlights={[
              'Clock screensaver (double-press power)',
              'Setup progress bar',
              'Bluetooth pairing fixes',
            ]}
            onRemindLater={() => setForced(null)}
            onSkip={() => setForced(null)}
          />
        </div>
      )
    }
    if (forced === 'debug') {
      return (
        <div className={styles.app}>
          <DebugScreen open onClose={() => setForced(null)} onReport={overlays.openReport} />
          {overlays.reportId ? (
            <ReportDialog id={overlays.reportId} onDismiss={() => overlays.close('report')} />
          ) : null}
        </div>
      )
    }
    if (forced === 'auth') {
      return (
        <>
          <AuthScreen url="https://accounts.spotify.com/authorize?response_type=code&client_id=dev-mock&redirect_uri=https%3A%2F%2Fexample.com%2Fcb&scope=user-read-private" />
          {globalOverlays}
        </>
      )
    }
    if (forced === 'reconnecting') {
      return (
        <div className={styles.app}>
          <ReconnectingScreen
            artUrl={lastArtUrl}
            deviceName="Kaz’s S24"
            carriers={{ usb: false, bt: false }}
            onSetUpOther={() => {}}
          />
          {globalOverlays}
        </div>
      )
    }
    if (forced === 'no-internet') {
      return (
        <div className={styles.app}>
          <ReconnectingScreen
            artUrl={lastArtUrl}
            phase="no-internet"
            deviceName="Kaz’s S24"
            carriers={{ usb: false, bt: false }}
            onSetUpOther={() => {}}
          />
          {globalOverlays}
        </div>
      )
    }
    if (
      forced === 'spotify-unreachable' ||
      forced === 'bt-pairing-needed' ||
      forced === 'bt-hotspot-off' ||
      forced === 'reconnecting-usb'
    ) {
      return (
        <div className={styles.app}>
          <ReconnectingScreen
            artUrl={lastArtUrl}
            phase={forced === 'spotify-unreachable' ? 'spotify-unreachable' : 'reconnecting'}
            deviceName="Kaz’s S24"
            carriers={{ usb: forced === 'reconnecting-usb', bt: forced === 'bt-hotspot-off' }}
            trouble={
              forced === 'bt-pairing-needed'
                ? 'bond-lost'
                : forced === 'bt-hotspot-off'
                  ? 'hotspot-off'
                  : null
            }
            onSetUpOther={() => {}}
          />
          {globalOverlays}
        </div>
      )
    }
    if (forced === 'checking') {
      return (
        <div className={styles.app}>
          <ReconnectingScreen artUrl={lastArtUrl} phase="checking" />
          {globalOverlays}
        </div>
      )
    }

    if (route) {
      switch (route.kind) {
        case 'offline':
          return (
            <div className={styles.app}>
              <OfflinePage
                screen={route.screen}
                deviceName={topKnownDeviceName}
                carriers={carriers}
                trouble={btTrouble}
                onSetUpOther={() => offline.setSetupOverride(true)}
                onPickMethod={offline.setMethod}
                artUrl={lastArtUrl}
              />
              {globalOverlays}
            </div>
          )
        case 'auth':
          return (
            <>
              <AuthPage url={route.url} />
              {globalOverlays}
            </>
          )
        case 'spotify-unreachable':
          return (
            <div className={styles.app}>
              <ReconnectingScreen artUrl={lastArtUrl} phase="spotify-unreachable" />
              {globalOverlays}
            </div>
          )
        case 'auth-pending':
          return (
            <>
              <AuthPage stuck={route.stuck} />
              {globalOverlays}
            </>
          )
        case 'booting':
          return (
            <div className={styles.app}>
              <BootPage phase="starting" stuck={route.stuck} />
              {globalOverlays}
            </div>
          )
        case 'setting-up':
          return (
            <div className={styles.app}>
              <BootPage phase="setting-up" progress={route.progress} />
              {globalOverlays}
            </div>
          )
        case 'idle':
        case 'player':
          break
      }
    }

    // noti over the player on a network drops
    const bannerReason: ReconnectReason | null =
      forced === 'reconnect-banner' ? 'offline' : reconnecting ? dropReason : null

    // the theme follows what the player presents, so the DJ keeps the album's colours
    const presentedStatus = playerStatus ? (scene.status ?? playerStatus) : null
    const presented = presentedStatus ? presentTrack(presentedStatus, narration) : null
    const shown = playing ? presented : null
    const theme = playerLeft ? null : presented
    const upNext = playing ? (presentedStatus?.next_tracks ?? NO_TRACKS) : NO_TRACKS
    const liveTrack = playing ? playerStatus : null

    const openFromBar = shown ? () => pages.push({ id: 'player' }) : resumeLast

    const renderPage = (entry: PageEntry) => {
      switch (entry.id) {
        case 'home':
          return (
            <HomePage
              onOpenBar={openFromBar}
              onBarFocus={setBarFocused}
              barFocusRequest={barFocusRequest}
              deviceName={playing ? (playerStatus?.device_name ?? null) : null}
              deviceCount={connectDevices.length}
              queueSummary={
                homeQueue
                  ? queueViewSummary([...homeQueue.queued, ...homeQueue.next])
                  : upNextSummary(upNext)
              }
            />
          )
        case 'player':
          return playerStatus ? (
            <PlayerPage
              status={playerStatus}
              live={statusActive}
              controls={controls}
              scene={scene}
              narration={narration}
              showLyrics={showLyrics}
              bannerReason={bannerReason}
              carriers={carriers}
              pairing={pairing}
              seek={seek}
              notify={notify}
            />
          ) : null
        case 'playlists':
          return <PlaylistsPage restoreKey={entry.focusKey} deviceActive={statusActive} />
        case 'playlist':
        case 'album':
        case 'artist':
        case 'show':
          return (
            <PlaylistPage
              key={`${entry.id}:${entry.params.uri}`}
              kind={entry.id}
              uri={entry.params.uri}
              name={entry.params.name}
              restoreKey={entry.focusKey}
              deviceActive={statusActive}
              playing={
                liveTrack
                  ? {
                      uri: liveTrack.track_uri,
                      uid: liveTrack.track_uid,
                      contextUri: liveTrack.context_uri,
                    }
                  : null
              }
            />
          )
        case 'queue':
          return (
            <QueuePage
              nowPlaying={shown}
              upNext={upNext}
              queueKey={liveTrack ? queueKeyOf(liveTrack) : null}
            />
          )
        case 'settings':
          return (
            <SettingsPage
              restoreKey={entry.focusKey}
              phoneVolume={statusActive && status?.volume_disabled === true}
              btDeviceName={btConnectedDevice?.name ?? null}
            />
          )
        case 'ui-kit':
          return DEV_SCREENS_ENABLED ? <UiKitPage /> : null
      }
    }

    // not on the player, it has its own
    const footer =
      forcedPage === null && pages.current.id !== 'player' ? (
        <NowPlayingBar
          title={shown?.title ?? null}
          idleTitle={connected ? undefined : 'Reconnecting...'}
          artist={shown?.artist}
          art={shown?.art}
          fallback={shown?.djFallback ? 'dj' : 'none'}
          isPaused={statusActive ? controls.isPaused : true}
          utcOffsetMin={utcOffsetMin}
          onOpen={openFromBar}
          onPlayPause={onHardwarePlayPause}
          focused={barFocused && pages.current.id === 'home' && !overlayBusy}
        />
      ) : null

    return (
      <RouteBackContext.Provider value={routeBack}>
        <NavigationContext.Provider value={navigation}>
          <PageShell
            root={pages.root}
            current={pages.current}
            previous={pages.previous}
            forcedPage={forcedPage}
            onBack={pages.pop}
            renderPage={renderPage}
            overlays={globalOverlays}
            footer={footer}
            theme={theme ? { art: theme.art, narrating: theme.djFallback } : undefined}
            paintKey={String(artSizeFor(settings.uiScalePct))}
            slideIn={SLIDE_IN_PAGES}
          />
        </NavigationContext.Provider>
      </RouteBackContext.Provider>
    )
  }
}
