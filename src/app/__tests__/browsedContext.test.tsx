import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, it } from 'vitest'
import { getBrowsedContext, useBrowsedContext, type BrowsedContext } from '../browsedContext'
import { PageActiveContext } from '../pageActive'

describe('useBrowsedContext', () => {
  it('names what the page on top shows, and lets go when it is covered or leaves', () => {
    let active = true
    const wrapper = ({ children }: { children: ReactNode }) => (
      <PageActiveContext.Provider value={active}>{children}</PageActiveContext.Provider>
    )
    const ctx: BrowsedContext = { uri: 'spotify:playlist:a', name: 'A' }
    const { rerender, unmount } = renderHook(() => useBrowsedContext(ctx), { wrapper })
    expect(getBrowsedContext()).toEqual(ctx)

    active = false
    rerender()
    expect(getBrowsedContext()).toBeNull()

    active = true
    rerender()
    expect(getBrowsedContext()).toEqual(ctx)
    unmount()
    expect(getBrowsedContext()).toBeNull()
  })
})
