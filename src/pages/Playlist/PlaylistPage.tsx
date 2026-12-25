import { useEffect, useMemo, useRef, useState } from 'react'
import {
  LIKED_SONGS_URI,
  type ContentsKind,
  type LibraryContents,
  type LibraryItem,
  type LibraryPlaylist,
  type LibraryTrack,
} from '@/api/library'
import { useBrowsedContext } from '@/app/browsedContext'
import { useNavigation } from '@/app/navigation'
import { usePagedList, type PagedCache } from '@/hooks/pagedCache'
import { useControls } from '@/hooks/useControls'
import { useQueueActions } from '@/hooks/useQueueActions'
import { useKnobNav } from '@/input/useKnobNav'
import { useNotify } from '@/notify/notifyContext'
import { useOverlayState } from '@/overlays/overlayContext'
import {
  contentsCache,
  contentsKey,
  isMoreKey,
  moreKey,
  playlistCache,
  songCount,
} from '@/pages/Playlists/libraryCache'
import { ItemRow } from '@/pages/Playlists/ItemRow'
import { LibraryBody, MoreRow, RETRY_KEY } from '@/pages/Playlists/LibraryStates'
import libraryStyles from '@/pages/Playlists/LibraryStates.module.scss'
import { Artwork } from '@/ui/Artwork'
import { Button } from '@/ui/Button'
import { EmptyState } from '@/ui/EmptyState'
import { KnobList, LG_ART_PX, LG_ROW_PX, ListRow, type ListSection } from '@/ui/List'
import { Page, PageHeader } from '@/ui/Page'
import { formatTime } from '@/utils/time'
import { TrackSheet } from './TrackSheet'
import { isPlayingContext, isPlayingRow, type PlayingTrack } from './playingRow'
import { useLibraryPlay } from './useLibraryPlay'
import styles from './PlaylistPage.module.scss'

const HEADER_ART_PX = 64

type Row =
  | { kind: 'track'; key: string; track: LibraryTrack; active: boolean }
  | { kind: 'release'; key: string; release: LibraryItem }
  | { kind: 'more'; key: string; failed: boolean }

export type TrackListKind = 'playlist' | ContentsKind

type Meta = LibraryPlaylist | LibraryContents

function subtitleOf(
  kind: TrackListKind,
  meta: Meta | null | undefined,
  total: number | null,
): string {
  if (!meta) return ''
  if (kind === 'playlist') {
    const pl = meta as LibraryPlaylist
    return [pl.owner, pl.track_count !== null ? songCount(pl.track_count) : null]
      .filter(Boolean)
      .join(' · ')
  }
  const c = meta as LibraryContents
  if (kind === 'album')
    return [c.subtitle, total !== null ? songCount(total) : null].filter(Boolean).join(' · ')
  if (kind === 'show') {
    const eps =
      total !== null
        ? `${total.toLocaleString('en-US')} ${total === 1 ? 'episode' : 'episodes'}`
        : null
    return [c.subtitle, eps].filter(Boolean).join(' · ')
  }
  return c.subtitle
}

const rowKey = (row: Row) => row.key

export interface PlaylistPageProps {
  /** defaults to playlist */
  kind?: TrackListKind
  uri: string
  /** from the list, so the header has a title before the playlist loads */
  name: string
  restoreKey?: string
  /** a device is playing, so a play has somewhere to go */
  deviceActive: boolean
  /** marks the playing row */
  playing?: PlayingTrack | null
}

/** One playlist: its header with Play and Shuffle, then its tracks, each opening a small sheet. */
export function PlaylistPage({
  kind = 'playlist',
  uri,
  name,
  restoreKey,
  deviceActive,
  playing,
}: PlaylistPageProps) {
  const nav = useNavigation()
  const notify = useNotify()
  const { setShuffle } = useControls()
  const overlays = useOverlayState()
  const queue = useQueueActions()
  const play = useLibraryPlay(deviceActive)
  // kind is fixed per page
  const list = usePagedList<LibraryTrack, Meta>(
    (kind === 'playlist' ? playlistCache : contentsCache) as PagedCache<LibraryTrack, Meta>,
    kind === 'playlist' ? uri : contentsKey(kind, uri),
  )
  const { items, loaded, error, meta, failedFirst, hasTail, nextOffset } = list
  const releases =
    kind === 'artist' ? (meta as LibraryContents | null | undefined)?.releases : undefined
  // no shuffle for shows
  const actions = kind === 'show' ? ['play'] : ['play', 'shuffle']
  // a held preset saves this page
  useBrowsedContext({ uri, name: meta?.name || name })
  const [sheetTrack, setSheetTrack] = useState<LibraryTrack | null>(null)

  // primitives so a new status object doesn't rebuild every row
  const playingUri = playing?.uri
  const playingUid = playing?.uid
  const playingContext = playing?.contextUri
  const rows = useMemo<Row[]>(() => {
    const now = playingUri
      ? { uri: playingUri, uid: playingUid, contextUri: playingContext ?? '' }
      : null
    // a playlist can hold the same track twice; uid tells the copies apart
    const out: Row[] = items.map((track, i) => ({
      kind: 'track',
      key: track.uid ? `u:${track.uid}` : `i:${i}`,
      track,
      active: isPlayingRow(track, uri, now),
    }))
    if (hasTail) out.push({ kind: 'more', key: moreKey(nextOffset), failed: !!error })
    // releases go under top tracks
    for (const release of releases ?? [])
      out.push({ kind: 'release', key: `r:${release.uri}`, release })
    return out
  }, [items, hasTail, error, nextOffset, uri, playingUri, playingUid, playingContext, releases])
  const sections = useMemo<ListSection<Row>[]>(() => [{ key: 'tracks', items: rows }], [rows])
  const keys = useMemo(() => {
    if (failedFirst) return [...actions, RETRY_KEY]
    // empty until the first page settles, so a restored focus isn't spent on the header buttons
    if (!loaded) return []
    return [...actions, ...rows.map(rowKey)]
    // eslint-disable-next-line react-hooks/exhaustive-deps -- kind is fixed per page
  }, [failedFirst, loaded, rows])
  const releasesByKey = useMemo(() => {
    const map = new Map<string, LibraryItem>()
    for (const row of rows) if (row.kind === 'release') map.set(row.key, row.release)
    return map
  }, [rows])
  const tracksByKey = useMemo(() => {
    const map = new Map<string, LibraryTrack>()
    for (const row of rows) if (row.kind === 'track') map.set(row.key, row.track)
    return map
  }, [rows])

  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const select = (key: string) => {
    // already playing from here, turn shuffle on instead of restarting the song
    if (
      key === 'shuffle' &&
      deviceActive &&
      playing &&
      !playing.paused &&
      isPlayingContext(uri, playing.contextUri)
    ) {
      void setShuffle(true).then(
        () => {
          if (mounted.current) nav.push({ id: 'player' })
        },
        () => notify("Couldn't turn on shuffle", { variant: 'error' }),
      )
      return
    }
    if (key === 'play' || key === 'shuffle') {
      return play({ uri, shuffle: key === 'shuffle' })
    }
    if (key === RETRY_KEY || isMoreKey(key)) return list.retry()
    const release = releasesByKey.get(key)
    if (release) {
      nav.setFocusKey(key)
      return nav.push({ id: 'album', params: { uri: release.uri, name: release.name } })
    }
    const track = tracksByKey.get(key)
    if (!track) return
    nav.setFocusKey(key)
    setSheetTrack(track)
  }
  // a saved tail key is gone once its page lands; focus the last real row instead of Play
  const lastKey = items.length ? rows[items.length - 1].key : undefined
  const knob = useKnobNav({
    keys,
    defaultKey: restoreKey && isMoreKey(restoreKey) ? lastKey : undefined,
    restoreKey,
    onSelect: select,
    disabled: (key) => (isMoreKey(key) && !error) || tracksByKey.get(key)?.playable === false,
    onFocus: nav.setFocusKey,
    enabled: !overlays.busy && sheetTrack === null,
  })

  const closeSheet = () => setSheetTrack(null)
  const playFromHere = (track: LibraryTrack) => {
    closeSheet()
    play({
      uri,
      skipToUri: track.uri,
      skipToUid: track.uid,
      shuffle: kind === 'show' ? false : undefined,
    })
  }
  const addToQueue = (track: LibraryTrack) => {
    closeSheet()
    void queue.add(track.uri, track.name)
  }

  const title = meta?.name || name
  const subtitle = subtitleOf(kind, meta, loaded ? list.total : null)

  const header = (
    <div className={styles.header}>
      <Artwork
        src={meta?.image_url || undefined}
        size={HEADER_ART_PX}
        radius="sm"
        crossfade={false}
        fallback={uri === LIKED_SONGS_URI ? 'liked' : kind === 'playlist' ? 'playlist' : 'none'}
      />
      <div className={styles.headerText}>
        <PageHeader
          title={title}
          subtitle={subtitle || undefined}
          trailing={
            <div className={styles.actions}>
              <Button variant="primary" icon="play" {...knob.itemProps('play')}>
                Play
              </Button>
              {actions.includes('shuffle') ? (
                <Button icon="shuffle" {...knob.itemProps('shuffle')}>
                  Shuffle
                </Button>
              ) : null}
            </div>
          }
        />
      </div>
    </div>
  )

  const body = (
    <LibraryBody
      list={list}
      loadingLabel="Loading tracks..."
      errorTitle={`Couldn't load this ${kind}`}
      retry={knob.itemProps(RETRY_KEY)}
    >
      <KnobList<Row, string>
        sections={sections}
        keyOf={rowKey}
        nav={knob}
        rowHeight={LG_ROW_PX}
        className={libraryStyles.listInset}
        onEndReached={list.loadMore}
        renderRow={renderRow}
        empty={
          <EmptyState
            size="page"
            icon="playlist"
            title={kind === 'show' ? 'No episodes yet' : `This ${kind} is empty`}
          />
        }
      />
    </LibraryBody>
  )

  return (
    <>
      <Page header={header}>{body}</Page>
      <TrackSheet
        track={sheetTrack}
        onClose={closeSheet}
        onPlayFromHere={playFromHere}
        onAddToQueue={addToQueue}
      />
    </>
  )
}

// module-level, so the list's memoised rows see the same function on every render
function renderRow(row: Row, { focused, disabled }: { focused: boolean; disabled: boolean }) {
  if (row.kind === 'more') return <MoreRow failed={row.failed} focused={focused} />
  if (row.kind === 'release') return <ItemRow item={row.release} focused={focused} />
  return <TrackRow track={row.track} focused={focused} disabled={disabled} active={row.active} />
}

function TrackRow({
  track,
  focused,
  disabled,
  active,
}: {
  track: LibraryTrack
  focused: boolean
  disabled: boolean
  active: boolean
}) {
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
      title={track.name}
      subtitle={track.artist}
      value={formatTime(track.duration_ms)}
      focused={focused}
      disabled={disabled}
      active={active}
    />
  )
}
