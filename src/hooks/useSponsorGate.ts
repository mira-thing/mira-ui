import { useEffect, useEffectEvent, useRef } from 'react'
import type { ObserverStatus } from '@/api/types'

/** long enough that the thing is clearly working before we ask for anything */
export const SPONSOR_AFTER_PLAY_MS = 3 * 60 * 1000

export interface UseSponsorGateParams {
  status: ObserverStatus | null
  /** something else owns the screen */
  busy: boolean
  consentOpen: boolean
  /** consent is due to ask, whether or not it is blocked right now */
  consentPending: boolean
  updateCardOpen: boolean
  /** already shown, on this boot or an earlier one */
  shown: () => boolean
  onShow: () => void
}

/**
 * Shows the sponsor screen once, ever, and only after three unbroken minutes
 * of playback — so the ask lands on someone whose device is working, not on
 * someone still setting it up or watching a boot splash. If another overlay
 * is up when the time comes, it waits for that to close, and consent goes first.
 */
export function useSponsorGate({
  status,
  busy,
  consentOpen,
  consentPending,
  updateCardOpen,
  shown,
  onShow,
}: UseSponsorGateParams): void {
  const playing = status?.active === true
  const settingUp = status?.setting_up === true

  // the one place the two one-shot asks exclude each other: consent goes first
  const clear = !busy && !consentOpen && !consentPending && !updateCardOpen
  // the three minutes are up and the ask is waiting for the screen to clear
  const due = useRef(false)

  // effect events, so the callers' identities stay out of the dep arrays below:
  // a caller that rebuilds them on every overlay open would restart the timer
  const isShown = useEffectEvent(() => shown())
  const show = useEffectEvent(() => onShow())
  const askIfDue = useEffectEvent(() => {
    if (!due.current || !clear) return
    due.current = false
    if (!isShown()) show()
  })

  useEffect(() => {
    if (!playing || settingUp) return
    const t = window.setTimeout(() => {
      due.current = true
      askIfDue()
    }, SPONSOR_AFTER_PLAY_MS)
    return () => {
      window.clearTimeout(t)
      due.current = false
    }
  }, [playing, settingUp])

  useEffect(() => askIfDue(), [clear])
}
