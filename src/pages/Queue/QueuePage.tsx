import { useMemo, useRef } from 'react'
import { skipToQueued } from '@/api/queue'
import type { QueueTrack } from '@/api/types'
import type { TrackPresentation } from '@/hooks/useDJNarration'
import { useKnobNav } from '@/input/useKnobNav'
import { useNotify } from '@/notify/notifyContext'
import { useOverlayState } from '@/overlays/overlayContext'
import { Artwork } from '@/ui/Artwork'
import { EmptyState } from '@/ui/EmptyState'
import { KnobList, LG_ART_PX, LG_ROW_PX, ListRow } from '@/ui/List'
import { Page, PageHeader } from '@/ui/Page'
import { queueViewSummary, upNextItems, upNextKey, upNextSummary, type UpNextItem } from './upNext'
import { useQueueView } from './useQueueView'
import styles from './QueuePage.module.scss'

export interface QueuePageProps {
  /** what the player is presenting, or null when nothing plays */
  nowPlaying: TrackPresentation | null
  /** the tracks after the current one, as the daemon reports them; empty when nothing plays */
  upNext: readonly QueueTrack[]
  /** refetch key for the full queue, upNext alone without it */
  queueKey?: string | null
}

function UpNextRow({ track }: UpNextItem, { focused }: { focused: boolean }) {
  return (
    <ListRow
      size="lg"
      leading={
        <Artwork
          src={track.image_url || undefined}
          size={LG_ART_PX}
          radius="sm"
          crossfade={false}
        />
      }
      title={track.name || 'Unknown track'}
      subtitle={track.artist || undefined}
      value={track.provider === 'queue' ? 'Queued' : undefined}
      focused={focused}
    />
  )
}

export function QueuePage({ nowPlaying, upNext, queueKey }: QueuePageProps) {
  const overlays = useOverlayState()
  const notify = useNotify()
  const view = useQueueView(nowPlaying ? queueKey : null)
  // user queued first, then the context
  const tracks = useMemo(() => (view ? [...view.queued, ...view.next] : upNext), [view, upNext])
  const items = useMemo(() => upNextItems(tracks), [tracks])
  const sections = useMemo(() => [{ key: 'up-next', items }], [items])
  const keys = useMemo(() => items.map(upNextKey), [items])
  const byKey = useMemo(() => new Map(items.map((it) => [it.key, it.track])), [items])
  const jumping = useRef(false)

  const jump = (key: string) => {
    const track = byKey.get(key)
    if (!track || jumping.current) return
    jumping.current = true
    skipToQueued(track.uri, track.uid)
      .catch(() => notify("Couldn't skip to that track", { variant: 'error' }))
      .finally(() => {
        jumping.current = false
      })
  }
  // an empty list still keeps the knob off the volume
  const nav = useKnobNav({ keys, onSelect: view ? jump : () => {}, enabled: !overlays.busy })

  // now playing is in the bar
  const header = (
    <PageHeader
      title="Queue"
      subtitle={
        nowPlaying ? (view ? queueViewSummary(tracks) : upNextSummary(upNext)) : 'Nothing playing'
      }
    />
  )

  if (!nowPlaying) {
    return (
      <Page header={header}>
        <EmptyState
          size="page"
          icon="queue"
          title="Nothing playing"
          body="Start something on Spotify to see what's up next."
        />
      </Page>
    )
  }

  return (
    <Page header={header}>
      <div className={styles.upNext}>
        <KnobList
          className={styles.list}
          sections={sections}
          keyOf={upNextKey}
          nav={nav}
          rowHeight={LG_ROW_PX}
          renderRow={UpNextRow}
          empty={
            <EmptyState
              size="page"
              icon="queue"
              title="Nothing queued"
              body="Tracks you add to the queue show up here."
            />
          }
        />
      </div>
    </Page>
  )
}
