import { describe, expect, it } from 'vitest'
import { presetForContext } from '@/presets'

describe('presetForContext', () => {
  it('names Liked Songs by its uri when Spotify sends no name', () => {
    expect(presetForContext('spotify:collection:tracks', '', false).label).toBe('Liked Songs')
    expect(presetForContext('spotify:user:someone:collection', '', false).label).toBe('Liked Songs')
  })
})
