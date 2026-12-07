import type { QueueEntry } from '@/api/queue'
import { QUEUE_VIEW_CAP } from '@/api/queue'
import type { QueueTrack } from '@/api/types'
import { isNarrationUri } from '@/hooks/useDJNarration'

// status frame caps next_tracks at this
const UP_NEXT_CAP = 10

export type UpNextTrack = QueueTrack & Partial<Pick<QueueEntry, 'uid' | 'provider'>>

export interface UpNextItem {
  /** uid, else uri + repeat index, stable as the queue moves */
  key: string
  track: UpNextTrack
}

// DJ narration rides in the queue but is not a track to show
const isTrack = (t: QueueTrack) => !isNarrationUri(t.uri)

/** The rows of the Up next list. */
export function upNextItems(tracks: readonly UpNextTrack[]): UpNextItem[] {
  const seen = new Map<string, number>()
  return tracks.filter(isTrack).map((track) => {
    if (track.uid) return { key: `u:${track.uid}`, track }
    const nth = seen.get(track.uri) ?? 0
    seen.set(track.uri, nth + 1)
    return { key: `${track.uri}#${nth}`, track }
  })
}

/** How much is up next, as Home's card and the queue's header say it. */
export function upNextSummary(tracks: readonly QueueTrack[], cap = UP_NEXT_CAP): string {
  const count = tracks.filter(isTrack).length
  if (count === 0) return 'Nothing queued'
  // a full page from the daemon may have more behind it
  if (tracks.length >= cap) return `${count}+ up next`
  return `${count} up next`
}

export function queueViewSummary(tracks: readonly QueueTrack[]): string {
  return upNextSummary(tracks, QUEUE_VIEW_CAP)
}

export const upNextKey = (item: UpNextItem) => item.key

/** changes when the queue moves */
export function queueKeyOf(status: {
  track_uri: string
  track_uid?: string
  shuffle: boolean
  next_tracks?: readonly QueueTrack[]
}): string {
  const next = (status.next_tracks ?? []).map((t) => t.uri).join(',')
  return `${status.track_uri}|${status.track_uid ?? ''}|${status.shuffle}|${next}`
}
