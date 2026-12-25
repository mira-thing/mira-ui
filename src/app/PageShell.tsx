import { useEffect, useRef, useState, type ReactNode, type TransitionEvent } from 'react'
import { usePanelPaintCache } from '@/components/AmbientGround'
import type { ThemeInput } from '@/theme/theme'
import { ThemeProvider } from '@/theme/ThemeProvider'
import { useUiScale } from '@/uiScale'
import { PageActiveContext } from './pageActive'
import { useRouteBack } from './routeBack'
import type { BaseRoute, PageEntry, PageRoute } from './usePages'
import styles from './PageShell.module.scss'

// past the 300ms fade, for when transitionend never comes (display off, tab hidden)
export const LEAVE_FALLBACK_MS = 350
const FORCED_KEY = -1

export interface PageShellProps<R extends BaseRoute = PageRoute> {
  /** the bottom of the stack; stays mounted, hidden, while a page covers it */
  root: PageEntry<R>
  current: PageEntry<R>
  /** the entry that last left the top; animated out, then unmounted. Null swaps without a transition */
  previous: PageEntry<R> | null
  /** dev: shown in place of the stack, swapped in without a transition */
  forcedPage?: R | null
  /** pops the stack; Back reaches it only after every page's own handler declines */
  onBack?: () => boolean
  renderPage: (entry: PageEntry<R>) => ReactNode
  /** drawn over every page, inside the shell's own container */
  overlays?: ReactNode
  /** one node under the pages so it doesn't remount on navigation */
  footer?: ReactNode
  /** what the shell's theme follows; idle without art */
  theme?: ThemeInput
  /** re-rasterises the glass panels when it changes; the page id is deliberately not in it */
  paintKey?: string
  /** pages that slide in fully opaque over a page that hides at once; they still fade out as they leave */
  slideIn?: readonly R['id'][]
}

/**
 * Renders the current page, plus the one it replaced while that one animates out, plus the
 * root, which never unmounts. An entering page mounts inactive and turns active a frame later.
 * Its root is the themed root: the ambient ground and the glass paint cache span every page.
 */
export function PageShell<R extends BaseRoute = PageRoute>({
  root,
  current,
  previous,
  forcedPage = null,
  onBack,
  renderPage,
  overlays,
  footer = null,
  theme,
  paintKey = '',
  slideIn = [],
}: PageShellProps<R>) {
  const rootRef = useRef<HTMLDivElement>(null)
  const uiScale = useUiScale()
  usePanelPaintCache(rootRef, paintKey, uiScale)
  useRouteBack(() => forcedPage === null && (onBack?.() ?? false))
  const shown: PageEntry<R> = forcedPage === null ? current : { ...forcedPage, key: FORCED_KEY }
  const [enteredKey, setEnteredKey] = useState(shown.key)
  // a shell mounting mid-stack has nothing to animate out
  const [leftKey, setLeftKey] = useState(previous?.key ?? null)

  // a silent change has nothing leaving, so the new top shows at once
  if (forcedPage === null && previous === null && shown.key !== enteredKey) setEnteredKey(shown.key)
  // a forced page drops whatever was leaving, so un-forcing has nothing stale to animate
  if (forcedPage !== null && previous && previous.key !== leftKey) setLeftKey(previous.key)

  const entering = forcedPage === null && shown.key !== enteredKey
  const slidesIn = entering && slideIn.includes(shown.id)
  // the page a slide-in covers hides at once, so it has no fade to wait out
  if (slidesIn && previous && previous.key !== leftKey) setLeftKey(previous.key)
  const leaving = forcedPage === null && previous && previous.key !== leftKey ? previous : null
  const leavingKey = leaving?.key ?? null

  useEffect(() => {
    if (!entering) return
    const frame = window.requestAnimationFrame(() => setEnteredKey(shown.key))
    return () => window.cancelAnimationFrame(frame)
  }, [entering, shown.key])

  useEffect(() => {
    if (leavingKey === null) return
    const timer = window.setTimeout(() => setLeftKey(leavingKey), LEAVE_FALLBACK_MS)
    return () => window.clearTimeout(timer)
  }, [leavingKey])

  const onLeft = (e: TransitionEvent<HTMLDivElement>) => {
    // a page's own children transition too, and their events bubble up here
    if (e.target !== e.currentTarget || e.propertyName !== 'opacity') return
    setLeftKey(leavingKey)
  }

  // root first, then by key, so a node never moves (which would cut its transition short)
  const above = (leaving ? [leaving, shown] : [shown]).filter((e) => e.key !== root.key)
  const mounted = [root, ...above.sort((a, b) => a.key - b.key)]

  return (
    <ThemeProvider
      {...theme}
      ref={rootRef}
      className={[styles.shell, footer ? styles.withFooter : ''].filter(Boolean).join(' ')}
    >
      {mounted.map((entry) => {
        const isCurrent = entry.key === shown.key
        const isLeaving = entry.key === leavingKey
        const inactive = !isCurrent || entering
        const covered = !isCurrent && !isLeaving
        return (
          <div
            key={entry.key}
            className={[
              styles.page,
              inactive ? styles.pageInactive : '',
              covered ? styles.pageCovered : '',
              isCurrent && slidesIn ? styles.pageSlideIn : '',
              !isCurrent && slidesIn ? styles.pageUnderSlideIn : '',
            ]
              .filter(Boolean)
              .join(' ')}
            onTransitionEnd={isLeaving ? onLeft : undefined}
          >
            <PageActiveContext.Provider value={isCurrent}>
              {renderPage(entry)}
            </PageActiveContext.Provider>
          </div>
        )
      })}
      {footer ? <div className={styles.footer}>{footer}</div> : null}
      {overlays}
    </ThemeProvider>
  )
}
