import { LIKED_SONGS_URI, type LibraryTrack } from '@/api/library'

export interface PlayingTrack {
  uri: string
  uid?: string
  contextUri: string
  paused?: boolean
}

// liked songs plays as the account's collection uri
const isCollection = (uri: string) => /^spotify:user:[^:]+:collection$/.test(uri)

/** counts liked songs under either uri */
export function isPlayingContext(
  playlistUri: string,
  contextUri: string | null | undefined,
): boolean {
  if (!contextUri) return false
  return contextUri === playlistUri || (playlistUri === LIKED_SONGS_URI && isCollection(contextUri))
}

export function isPlayingRow(
  track: LibraryTrack,
  playlistUri: string,
  playing: PlayingTrack | null | undefined,
): boolean {
  if (!playing || track.uri !== playing.uri) return false
  if (!isPlayingContext(playlistUri, playing.contextUri)) return false
  // no uid on either side, so every copy lights up
  return !playing.uid || !track.uid || track.uid === playing.uid
}
