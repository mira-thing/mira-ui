import {
  fetchLibraryContents,
  fetchPlaylist,
  fetchPlaylists,
  LibraryError,
  type ContentsKind,
  type LibraryContents,
  type LibraryPlaylist,
  type LibraryTrack,
} from '@/api/library'
import { createPagedCache } from '@/hooks/pagedCache'

const PAGE = 50
/** the playlists list's one key in `playlistsCache` */
export const PLAYLISTS_KEY = 'library'

export const playlistsCache = createPagedCache<LibraryPlaylist>({
  fetchPage: (_key, offset, limit) => fetchPlaylists(offset, limit),
  limit: PAGE,
  dedupeBy: (p) => p.uri,
})

/** Keyed by playlist uri; a handful, so Back from the player finds the tracks it came from. */
export const playlistCache = createPagedCache<LibraryTrack, LibraryPlaylist>({
  fetchPage: async (uri, offset, limit) => {
    const { playlist, ...page } = await fetchPlaylist(uri, offset, limit)
    return { ...page, meta: playlist }
  },
  limit: PAGE,
  dedupeBy: (t) => t.uid,
  maxEntries: 8,
})

/** keyed by `contentsKey` */
export const contentsCache = createPagedCache<LibraryTrack, LibraryContents>({
  fetchPage: async (key, offset, limit) => {
    const [kind, uri] = splitContentsKey(key)
    const { contents, ...page } = await fetchLibraryContents(kind, uri, offset, limit)
    return { ...page, meta: contents }
  },
  limit: PAGE,
  dedupeBy: (t) => t.uid || t.uri,
  maxEntries: 8,
})

export const contentsKey = (kind: ContentsKind, uri: string) => `${kind}|${uri}`
function splitContentsKey(key: string): [ContentsKind, string] {
  const at = key.indexOf('|')
  return [key.slice(0, at) as ContentsKind, key.slice(at + 1)]
}

/** Drops everything cached, for tests. */
export function clearLibraryCache(): void {
  playlistsCache.clear()
  playlistCache.clear()
  contentsCache.clear()
}

/** What to tell the user about a failed library request. */
export function libraryErrorText(err: unknown): string {
  const status = err instanceof LibraryError ? err.status : -1
  switch (status) {
    case 0:
      return "Can't reach the player service"
    case 404:
      return 'Not found'
    case 429:
      return 'Spotify is busy. Try again in a moment'
    case 503:
      return 'Spotify is still starting up'
    default:
      return 'Something went wrong'
  }
}

export function songCount(count: number): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? 'song' : 'songs'}`
}

/** The trailing loading-more row's key; it changes with each page, so focus on it moves on when the page lands. */
export const moreKey = (nextOffset: number | null) => `__more:${nextOffset ?? 'end'}`
export const isMoreKey = (key: string) => key.startsWith('__more:')
