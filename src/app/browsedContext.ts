import { useEffect } from 'react'
import { usePageActive } from './pageActive'

/** what a held preset saves instead of what's playing */
export interface BrowsedContext {
  uri: string
  name: string
}

let current: BrowsedContext | null = null

export function getBrowsedContext(): BrowsedContext | null {
  return current
}

export function useBrowsedContext(context: BrowsedContext | null): void {
  const active = usePageActive()
  const uri = context?.uri
  const name = context?.name
  useEffect(() => {
    if (!active || !uri) return
    const mine = { uri, name: name ?? '' }
    current = mine
    return () => {
      if (current === mine) current = null
    }
  }, [active, uri, name])
}
