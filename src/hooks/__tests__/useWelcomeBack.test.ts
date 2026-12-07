import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, describe, expect, it } from 'vitest'
import { server } from '@/__tests__/msw-server'
import { useWelcomeBack } from '../useWelcomeBack'

describe('useWelcomeBack', () => {
  afterEach(() => localStorage.clear())

  it('asks when the daemon says the reflash kept the data', async () => {
    server.use(http.get('*/system/kept', () => HttpResponse.json({ kept: true })))
    const { result } = renderHook(() => useWelcomeBack())
    await waitFor(() => expect(result.current.show).toBe(true))
  })

  it('clears local settings only once the reset goes through', async () => {
    localStorage.setItem('kept', '1')
    server.use(http.post('*/system/reset', () => new HttpResponse(null, { status: 500 })))
    const { result } = renderHook(() => useWelcomeBack())
    await act(() => expect(result.current.onStartFresh()).rejects.toThrow())
    expect(localStorage.getItem('kept')).toBe('1')

    server.use(http.post('*/system/reset', () => HttpResponse.json({})))
    await act(() => result.current.onStartFresh())
    expect(localStorage.getItem('kept')).toBeNull()
  })
})
