import { useEffect, useState, type ReactNode } from 'react'
import { createGroup, MarqueeSyncContext } from './marqueeSync'

/** keeps the marquees inside in step */
export function MarqueeSync({ children }: { children: ReactNode }) {
  const [group] = useState(createGroup)
  useEffect(() => () => group.stop(), [group])
  return <MarqueeSyncContext.Provider value={group}>{children}</MarqueeSyncContext.Provider>
}
