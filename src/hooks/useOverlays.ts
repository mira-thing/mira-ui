import { useCallback, useMemo, useRef, useState } from 'react'
import { isSponsorFading } from '@/components/SponsorScreen/fade'

export const SPONSOR_SHOWN_KEY = 'mira.sponsorShown'
const UPDATE_REMIND_MS = 24 * 60 * 60 * 1000

export type OverlayId =
  | 'screensaver'
  | 'consent'
  | 'updateCard'
  | 'report'
  | 'sponsor'
  | 'debug'
  | 'deviceMenu'
  | 'btMenu'
  | 'settings'
  | 'powerMenu'
  | 'menu'

/**
 * Back closes the first of these that is open. A fixed order rather than a
 * stack of open order: these open each other (menu opens settings, settings
 * opens debug), and this is the order a user can actually unwind them in.
 */
const BACK_ORDER: readonly OverlayId[] = [
  'screensaver',
  'consent',
  'updateCard',
  'report',
  'sponsor',
  'debug',
  'deviceMenu',
  'btMenu',
  'settings',
  'powerMenu',
  'menu',
]

/**
 * Overlays that do not count as "busy". Both are one-shot cards that decide
 * for themselves when to appear, and both gate that decision on `busy` — so
 * counting them would mean each one blocks its own reappearance.
 */
const NOT_BUSY: readonly OverlayId[] = ['consent', 'updateCard']

/** drawn beneath the sponsor screen, so they stay shut while it is up and can't take its input */
const UNDER_SPONSOR: readonly OverlayId[] = [
  'screensaver',
  'powerMenu',
  'settings',
  'deviceMenu',
  'btMenu',
  'menu',
]

/**
 * Every overlay but the report dialog, which has no flag: `isOpen` reads its
 * id instead, so a flag would be written and never looked at.
 */
export type FlagId = Exclude<OverlayId, 'report'>

export type ScreensaverBy = 'manual' | 'auto'

export interface UseOverlaysParams {
  /**
   * Dev screens force an overlay open without touching its state. Treated as
   * open everywhere here, so `busy` and back behave as they would for real.
   */
  forcedOpen?: Partial<Record<OverlayId, boolean>>
  /** fires after any close, for the dev screen to drop its own override */
  onClosed?: (id: OverlayId) => void
}

export interface Overlays {
  isOpen: (id: OverlayId) => boolean
  /** the report dialog opens through `openReport`, which carries its id */
  open: (id: FlagId) => void
  close: (id: OverlayId) => void
  /** flips the real state, ignoring any dev override on top of it */
  toggle: (id: FlagId) => void
  /** an overlay owns the screen: idle timers and one-shot cards stand down */
  busy: boolean
  /**
   * Closes the topmost overlay; false when there was nothing to close. Takes
   * the caller's own busy state, because the consent card is hidden while
   * anything else owns the screen and must not swallow back when it is.
   */
  goBack: (externallyBusy?: boolean) => boolean

  /** the support report dialog carries the id it is showing */
  reportId: string | null
  openReport: (id: string) => void

  /** an auto-opened screensaver yields to playback; a manual one stays */
  screensaverBy: ScreensaverBy
  openScreensaver: (by: ScreensaverBy) => void

  /** the sponsor screen is one-time, remembered across boots */
  sponsorShown: () => boolean
  /** `performance.now()` when the sponsor opened; null while it isn't up */
  sponsorOpenedAt: () => number | null
  /** the sponsor is still fading in, so Back and presses are meant for what is under it */
  sponsorFading: () => boolean
  /** earliest time the update card may come back, as an epoch ms */
  updateRemindAt: () => number
  remindLater: () => void
}

const NONE: Record<FlagId, boolean> = {
  screensaver: false,
  consent: false,
  updateCard: false,
  sponsor: false,
  debug: false,
  deviceMenu: false,
  btMenu: false,
  settings: false,
  powerMenu: false,
  menu: false,
}

/**
 * Every menu, sheet, dialog, and card that can cover the screen, plus the
 * order the back button unwinds them in. Owns opening, closing, and what a
 * close has to remember; deciding *when* to open one is the caller's job.
 */
export function useOverlays({ forcedOpen, onClosed }: UseOverlaysParams = {}): Overlays {
  // one state, so openScreensaver can set `by` in the same updater that checks the sponsor
  const [{ flags, screensaverBy }, setState] = useState<{
    flags: Record<FlagId, boolean>
    screensaverBy: ScreensaverBy
  }>({ flags: NONE, screensaverBy: 'manual' })
  const setFlags = useCallback(
    (update: (f: Record<FlagId, boolean>) => Record<FlagId, boolean>) =>
      setState((s) => {
        const next = update(s.flags)
        return next === s.flags ? s : { ...s, flags: next }
      }),
    [],
  )
  const [reportId, setReportId] = useState<string | null>(null)

  const sponsorShownRef = useRef(false)
  const sponsorShown = useCallback(() => {
    if (sponsorShownRef.current) return true
    try {
      return window.localStorage.getItem(SPONSOR_SHOWN_KEY) === '1'
    } catch {
      // no storage: treat it as shown rather than nagging every boot
      return true
    }
  }, [])

  const sponsorOpenedAtRef = useRef<number | null>(null)
  const sponsorOpenedAt = useCallback(() => sponsorOpenedAtRef.current, [])
  const sponsorFading = useCallback(() => {
    const at = sponsorOpenedAtRef.current
    return at !== null && isSponsorFading(at, performance.now())
  }, [])
  const sponsorForced = forcedOpen?.sponsor
  const coveredBySponsor = useCallback(
    (id: OverlayId, sponsorFlag: boolean) =>
      (sponsorForced ?? sponsorFlag) && UNDER_SPONSOR.includes(id),
    [sponsorForced],
  )

  const updateRemindAtRef = useRef(0)
  const updateRemindAt = useCallback(() => updateRemindAtRef.current, [])

  const isOpen = useCallback(
    (id: OverlayId) => forcedOpen?.[id] ?? (id === 'report' ? reportId !== null : flags[id]),
    [forcedOpen, flags, reportId],
  )

  const open = useCallback(
    (id: FlagId) => {
      if (id === 'sponsor' && sponsorOpenedAtRef.current === null) {
        sponsorOpenedAtRef.current = performance.now()
      }
      setFlags((f) => (coveredBySponsor(id, f.sponsor) ? f : { ...f, [id]: true }))
    },
    [coveredBySponsor, setFlags],
  )

  const close = useCallback(
    (id: OverlayId) => {
      if (id === 'report') {
        setReportId(null)
      } else {
        if (id === 'sponsor') {
          sponsorOpenedAtRef.current = null
          sponsorShownRef.current = true
          try {
            window.localStorage.setItem(SPONSOR_SHOWN_KEY, '1')
          } catch {
            // ignore
          }
        }
        setFlags((f) => ({ ...f, [id]: false }))
      }
      onClosed?.(id)
    },
    [onClosed, setFlags],
  )

  const toggle = useCallback(
    (id: FlagId) => {
      setFlags((f) => (!f[id] && coveredBySponsor(id, f.sponsor) ? f : { ...f, [id]: !f[id] }))
    },
    [coveredBySponsor, setFlags],
  )

  const openReport = useCallback((id: string) => setReportId(id), [])

  const openScreensaver = useCallback(
    (by: ScreensaverBy) => {
      setState((s) =>
        coveredBySponsor('screensaver', s.flags.sponsor)
          ? s
          : { flags: { ...s.flags, screensaver: true }, screensaverBy: by },
      )
    },
    [coveredBySponsor],
  )

  const remindLater = useCallback(() => {
    updateRemindAtRef.current = Date.now() + UPDATE_REMIND_MS
    close('updateCard')
  }, [close])

  const busy = BACK_ORDER.some((id) => !NOT_BUSY.includes(id) && isOpen(id))

  const goBack = useCallback(
    (externallyBusy = false) => {
      for (const id of BACK_ORDER) {
        if (!isOpen(id)) continue
        if (id === 'consent') {
          // hidden behind whatever owns the screen: let that one take the press
          if (busy || externallyBusy) continue
          // on screen, and it needs an explicit answer rather than a dismissal
          return true
        }
        // a Back in the fade-in is consumed, or it would pop the page the sponsor covers
        if (id === 'sponsor' && sponsorFading()) return true
        if (id === 'updateCard') remindLater()
        else close(id)
        return true
      }
      return false
    },
    [isOpen, busy, close, remindLater, sponsorFading],
  )

  return useMemo(
    () => ({
      isOpen,
      open,
      close,
      toggle,
      busy,
      goBack,
      reportId,
      openReport,
      screensaverBy,
      openScreensaver,
      sponsorShown,
      sponsorOpenedAt,
      sponsorFading,
      updateRemindAt,
      remindLater,
    }),
    [
      isOpen,
      open,
      close,
      toggle,
      busy,
      goBack,
      reportId,
      openReport,
      screensaverBy,
      openScreensaver,
      sponsorShown,
      sponsorOpenedAt,
      sponsorFading,
      updateRemindAt,
      remindLater,
    ],
  )
}
