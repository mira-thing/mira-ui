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
}

/** opens the clock after 10 min of a problem, once per problem */
export function useOfflineClock({
  enabled,
  problem,
  canOpen,
  clockOpen,
  onOpen,
}: UseOfflineClockParams): void {
  const due = useDelayedFlag(enabled && problem !== null, OFFLINE_CLOCK_MS, problem ?? undefined)
  const shownFor = useRef<string | null>(null)
  const open = useEffectEvent(() => onOpen())

  useEffect(() => {
    if (problem === null) shownFor.current = null
  }, [problem])

  useEffect(() => {
    if (!due || problem === null || clockOpen || !canOpen) return
    if (shownFor.current === problem) return
    shownFor.current = problem
    open()
  }, [due, problem, clockOpen, canOpen])
}
