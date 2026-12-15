import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import { createGroup, MarqueeSyncContext } from './marqueeGroup'

interface Props {
  children: ReactNode
  /** freezes every marquee inside where it is, and resumes them together */
  paused?: boolean
}

/** keeps the marquees inside in step */
export function MarqueeSync({ children, paused = false }: Props) {
  const [group] = useState(() => createGroup({ paused }))
  useLayoutEffect(() => group.setPaused(paused), [group, paused])
  useEffect(() => () => group.stop(), [group])
  return <MarqueeSyncContext.Provider value={group}>{children}</MarqueeSyncContext.Provider>
}
