import { describe, expect, it } from 'vitest'
import { clockAllowed, clockNotice, clockProblem, type ClockInput } from '../clock'
import type { Route } from '../routes'

function input(route: Route | null, over: Partial<ClockInput> = {}): ClockInput {
  return {
    route,
    openedBy: 'manual',
    blocked: false,
    trouble: null,
    deviceName: null,
    dropReason: null,
    prolonged: false,
    ...over,
  }
}

const offline = (screen: Extract<Route, { kind: 'offline' }>['screen']): Route => ({
  kind: 'offline',
  screen,
})

describe('clockAllowed', () => {
  it('sits over idle, playback and the problems that fix themselves', () => {
    for (const route of [
      { kind: 'idle' },
      { kind: 'player' },
      { kind: 'spotify-unreachable' },
      offline('checking'),
      offline('reconnecting'),
      offline('tethering'),
    ] as Route[]) {
      expect(clockAllowed(input(route))).toBe(true)
    }
  })

  it('never covers boot, setup, sign-in or the first-time guides', () => {
    for (const route of [
      { kind: 'booting', stuck: false },
      { kind: 'setting-up', progress: 10 },
      { kind: 'auth', url: 'https://example.com' },
      { kind: 'auth-pending', stuck: false },
      offline('chooser'),
      offline('pc'),
      offline('bluetooth'),
    ] as Route[]) {
      expect(clockAllowed(input(route))).toBe(false)
    }
  })

  it('gives way to anything that wants an answer, and to dev screens', () => {
    expect(clockAllowed(input({ kind: 'idle' }, { blocked: true }))).toBe(false)
    expect(clockAllowed(input(null))).toBe(false)
  })

  it('lets any problem take over from the idle one', () => {
    expect(clockAllowed(input({ kind: 'idle' }, { openedBy: 'auto' }))).toBe(true)
    expect(clockAllowed(input(offline('checking'), { openedBy: 'auto' }))).toBe(false)
    expect(clockAllowed(input({ kind: 'spotify-unreachable' }, { openedBy: 'auto' }))).toBe(false)
  })
})

describe('clockNotice', () => {
  it('stays out of the way when nothing is wrong', () => {
    expect(clockNotice(input({ kind: 'idle' }))).toBeNull()
    expect(clockNotice(input({ kind: 'player' }))).toBeNull()
  })
})

describe('clockProblem', () => {
  it('changes with the problem so the prolonged wait restarts', () => {
    expect(clockProblem({ kind: 'idle' }, null)).toBeNull()
    expect(clockProblem(offline('checking'), null)).not.toBe(
      clockProblem(offline('reconnecting'), null),
    )
    expect(clockProblem({ kind: 'player' }, null)).toBeNull()
    expect(clockProblem({ kind: 'player' }, 'offline')).toBe('drop:offline')
  })
})
