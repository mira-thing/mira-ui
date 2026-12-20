import { useEffect, useState } from 'react'
import { fetchQueue, type QueueView } from '@/api/queue'

/** the daemon's full queue, null until it answers or if it can't */
export function useQueueView(key: string | null | undefined): QueueView | null {
  const [view, setView] = useState<QueueView | null>(null)
  if (key == null && view !== null) setView(null)
  useEffect(() => {
    if (key == null) return
    const ctl = new AbortController()
    fetchQueue(ctl.signal).then(setView, () => {
      if (!ctl.signal.aborted) setView(null)
    })
    return () => ctl.abort()
  }, [key])
  // keep the last answer while refetching so focus doesn't jump
  return key == null ? null : view
}
