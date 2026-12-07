import { describe, expect, it } from 'vitest'
import { LIKED_SONGS_URI, type LibraryTrack } from '@/api/library'
import { isPlayingRow } from '../playingRow'

const track = (uri: string, uid?: string): LibraryTrack => ({
  uri,
  uid,
  name: 'Song',
  artist: 'Artist',
  album: 'Album',
  image_url: '',
  duration_ms: 1000,
  playable: true,
})

const mix = 'spotify:playlist:37i9dQZF1DXcBWIGoYBM5M'

describe('isPlayingRow', () => {
  it('matches the playing track only from this playlist', () => {
    const playing = { uri: 'spotify:track:a', contextUri: mix }
    expect(isPlayingRow(track('spotify:track:a'), mix, playing)).toBe(true)
    expect(isPlayingRow(track('spotify:track:b'), mix, playing)).toBe(false)
    expect(isPlayingRow(track('spotify:track:a'), 'spotify:playlist:other', playing)).toBe(false)
    expect(isPlayingRow(track('spotify:track:a'), mix, null)).toBe(false)
  })

  it('tells two copies apart by uid, and lights both when a side has none', () => {
    const playing = { uri: 'spotify:track:a', uid: 'u2', contextUri: mix }
    expect(isPlayingRow(track('spotify:track:a', 'u1'), mix, playing)).toBe(false)
    expect(isPlayingRow(track('spotify:track:a', 'u2'), mix, playing)).toBe(true)
    expect(isPlayingRow(track('spotify:track:a'), mix, playing)).toBe(true)
    expect(isPlayingRow(track('spotify:track:a', 'u1'), mix, { ...playing, uid: undefined })).toBe(
      true,
    )
  })

  it("matches Liked Songs playing as the account's collection", () => {
    const playing = { uri: 'spotify:track:a', contextUri: 'spotify:user:someone:collection' }
    expect(isPlayingRow(track('spotify:track:a'), LIKED_SONGS_URI, playing)).toBe(true)
    expect(isPlayingRow(track('spotify:track:a'), mix, playing)).toBe(false)
  })
})
