import { createContext, useContext, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useArtworkColors, type RGB } from '@/hooks/useColorExtract'
import { deriveRoles, IDLE_ROLES, type ThemeRoles } from './seed'

export type ThemeSource = 'album' | 'idle'

export interface Theme {
  source: ThemeSource
  /** the album's palette, accent first; empty when idle */
  palette: RGB[]
  roles: ThemeRoles
}

export interface ThemeInput {
  /** the presented art, so `presentTrack(...).art` */
  art?: string
  /** the DJ is talking: its art is blank, but the album's colours stay */
  narrating?: boolean
  /** no readable art: last album's colours, else gray */
  remember?: boolean
}

const PALETTE_KEY = 'mira.lastPalette'
// nothing played yet
const GRAY_PALETTE: RGB[] = [
  [150, 156, 168],
  [96, 102, 114],
  [124, 130, 142],
]
let remembered: RGB[] | null | undefined

function loadPalette(): RGB[] | null {
  if (remembered !== undefined) return remembered
  try {
    const raw = JSON.parse(window.localStorage.getItem(PALETTE_KEY) ?? 'null') as unknown
    remembered = Array.isArray(raw) && raw.length > 0 ? (raw as RGB[]) : null
  } catch {
    remembered = null
  }
  return remembered
}

/** tests only, so each starts before anything has played */
export function __resetPalette() {
  remembered = undefined
  try {
    window.localStorage.removeItem(PALETTE_KEY)
  } catch {
    // ignore
  }
}

function savePalette(palette: RGB[]) {
  if (remembered === palette) return
  remembered = palette
  try {
    window.localStorage.setItem(PALETTE_KEY, JSON.stringify(palette))
  } catch {
    // ignore
  }
}

const NO_PALETTE: RGB[] = []
// a recolour restyles every node on Chrome 69, so a new track's cover and title paint first
const RECOLOR_LAG_MS = 300
export const IDLE_THEME: Theme = { source: 'idle', palette: NO_PALETTE, roles: IDLE_ROLES }

export const ThemeContext = createContext<Theme>(IDLE_THEME)

export function useTheme(): Theme {
  return useContext(ThemeContext)
}

/**
 * The album look while there is art, idle when there is none. The last album palette is
 * held while the DJ talks and while the next cover is still being sampled. One album gives way
 * to the next a beat after its cover shows.
 */
export function useThemeSource({ art, narrating = false, remember = false }: ThemeInput): Theme {
  const { palette, pending } = useArtworkColors(art || undefined)
  const [held, setHeld] = useState<RGB[] | null>(palette)
  const live = palette ?? (narrating || pending ? held : null)
  if (live !== held) setHeld(live)
  const shown = live ?? (remember ? (loadPalette() ?? GRAY_PALETTE) : null)
  const [applied, setApplied] = useState(shown)
  const lagging = !!(shown && applied && shown !== applied)
  if (shown !== applied && !lagging) setApplied(shown)
  useEffect(() => {
    if (!lagging) return
    const timer = window.setTimeout(() => setApplied(shown), RECOLOR_LAG_MS)
    return () => window.clearTimeout(timer)
  }, [lagging, shown])
  useEffect(() => {
    if (palette) savePalette(palette)
  }, [palette])
  return useMemo(
    () =>
      applied ? { source: 'album', palette: applied, roles: deriveRoles(applied) } : IDLE_THEME,
    [applied],
  )
}

function triplet([r, g, b]: RGB): string {
  return `${r}, ${g}, ${b}`
}

/** Written on each surface, as a triplet so its styles can write `rgba(var(--theme-tint), a)`. */
export function tintVar({ roles }: Theme): CSSProperties {
  return { '--theme-tint': triplet(roles.tint) } as CSSProperties
}

/** Written on a surface that shows on states, for `rgb(var(--theme-accent))` */
export function accentVar({ roles }: Theme): CSSProperties {
  return { '--theme-accent': triplet(roles.accent) } as CSSProperties
}

/** The fill of the player's background depth shade. */
export function depthFill({ roles }: Theme): string {
  return `rgb(${triplet(roles.depth)})`
}
