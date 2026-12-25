import { API_BASE } from '@/config'
import { readJson } from './client'
import type { QueueTrack } from './types'

export interface QueueEntry extends QueueTrack {
  /** tells duplicate tracks apart */
  uid?: string
  /** 'queue' if the user queued it, else 'context' or 'autoplay' */
  provider: string
}

export interface QueueView {
  current: QueueEntry | null
  context_uri?: string
  context_name?: string
  queued: QueueEntry[]
  next: QueueEntry[]
}

/** daemon cap */
export const QUEUE_VIEW_CAP = 80

export async function fetchQueue(signal?: AbortSignal): Promise<QueueView> {
  const res = await fetch(`${API_BASE}/player/queue`, { signal, cache: 'no-store' })
  if (!res.ok) throw new Error(`player/queue ${res.status}`)
  const body = (await readJson(res)) as Partial<QueueView> | null
  if (!Array.isArray(body?.queued) || !Array.isArray(body?.next)) {
    throw new Error('player/queue: not a queue')
  }
  return body as QueueView
}

export async function skipToQueued(uri: string, uid?: string): Promise<void> {
  const res = await fetch(`${API_BASE}/player/queue/skip`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(uid ? { uri, uid } : { uri }),
  })
  if (!res.ok) throw new Error(`player/queue/skip ${res.status}`)
}
