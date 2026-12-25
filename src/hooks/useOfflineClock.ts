import { useEffect, useEffectEvent, useRef } from 'react'
import { useDelayedFlag } from './useDelayedFlag'

export const OFFLINE_CLOCK_MS = 10 * 60_000

export interface UseOfflineClockParams {
  enabled: boolean
  /** from clockProblem */
  problem: string | null
  canOpen: boolean
  clockOpen: boolean
  onOpen: () => void
  onClose: () => void
}

/** opens the clock after 10 min without a connection, once per outage, and closes it after */
export function useOfflineClock({
  enabled,
  problem,
  canOpen,
  clockOpen,
  onOpen,
  onClose,
}: UseOfflineClockParams): void {
  const down = problem !== null
  const due = useDelayedFlag(enabled && down, OFFLINE_CLOCK_MS)
  const shown = useRef(false)
  const openedIt = useRef(false)
  const open = useEffectEvent(() => onOpen())
  const close = useEffectEvent(() => onClose())

  useEffect(() => {
    if (!clockOpen) openedIt.current = false
  }, [clockOpen])

  useEffect(() => {
    if (down) return
    shown.current = false
    if (!openedIt.current) return
    openedIt.current = false
    close()
  }, [down])

  useEffect(() => {
    if (!due || !down || shown.current) return
    if (!clockOpen && !canOpen) return
    shown.current = true
    if (clockOpen) return
    openedIt.current = true
    open()
  }, [due, down, clockOpen, canOpen])
}
