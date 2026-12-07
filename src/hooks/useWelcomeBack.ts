import { useCallback, useEffect, useState } from 'react'
import { fetchKeptData, keepData, resetDevice } from '@/api/system'

const RETRY_MS = 2000

export interface WelcomeBack {
  show: boolean
  onContinue: () => void
  onStartFresh: () => Promise<void>
}

/** asks once after a reflash that kept data. fetched directly, the socket status can miss it */
export function useWelcomeBack(): WelcomeBack {
  const [show, setShow] = useState(false)

  useEffect(() => {
    let cancelled = false
    let timer = 0
    const check = () => {
      fetchKeptData()
        .then((kept) => {
          if (!cancelled) setShow(kept)
        })
        .catch(() => {
          // the daemon isn't up yet
          if (!cancelled) timer = window.setTimeout(check, RETRY_MS)
        })
    }
    check()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [])

  // a failed clear just asks again next boot
  const onContinue = useCallback(() => {
    setShow(false)
    void keepData().catch(() => {})
  }, [])

  const onStartFresh = useCallback(async () => {
    // only clear local settings once the reset worked
    await resetDevice()
    try {
      window.localStorage.clear()
    } catch {
      // ignore
    }
  }, [])

  return { show, onContinue, onStartFresh }
}
