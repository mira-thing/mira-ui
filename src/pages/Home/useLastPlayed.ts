import { useEffect, useState } from 'react'
import { fetchRecents } from '@/api/library'
import { usePageActive } from '@/app/pageActive'

/** refetched each time home is on top */
export function useLastPlayed(): string | null {
  const active = usePageActive()
  const [name, setName] = useState<string | null>(null)
  useEffect(() => {
    if (!active) return
    let live = true
    // ask for a few, the first can be a non-track the daemon drops
    fetchRecents(0, 5)
      .then((page) => {
        if (live && page.items[0]) setName(page.items[0].name)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [active])
  return name
}
