import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { useNavigation } from '@/app/navigation'
import {
  LIKED_SONGS_URI,
  type LibraryItem,
  type LibraryKind,
  type LibraryPlaylist,
  type RecentTrack,
} from '@/api/library'
import { usePagedList, type UsePagedList } from '@/hooks/pagedCache'
import { useKnobNav, type KnobNav } from '@/input/useKnobNav'
import { useOverlayState } from '@/overlays/overlayContext'
import { useLibraryPlay } from '@/pages/Playlist/useLibraryPlay'
import { Artwork } from '@/ui/Artwork'
import { Button } from '@/ui/Button'
import { EmptyState } from '@/ui/EmptyState'
import { KnobList, LG_ART_PX, LG_ROW_PX, ListRow, type ListSection } from '@/ui/List'
import { Page, PageHeader } from '@/ui/Page'
import { accentVar, useTheme } from '@/theme/theme'
import { formatTime } from '@/utils/time'
import { ItemRow } from './ItemRow'
import {
  isMoreKey,
  itemsCache,
  moreKey,
  PLAYLISTS_KEY,
  playlistsCache,
  RECENTS_KEY,
  recentsCache,
  sessionLibraryChip,
  showLibraryChip,
  songCount,
  type LibraryChip,
} from './libraryCache'
import { LibraryBody, MoreRow, RETRY_KEY } from './LibraryStates'
import libraryStyles from './LibraryStates.module.scss'
import styles from './PlaylistsPage.module.scss'

const CHIPS: readonly { chip: LibraryChip; label: string }[] = [
  { chip: 'playlists', label: 'Playlists' },
  { chip: 'albums', label: 'Albums' },
  { chip: 'artists', label: 'Artists' },
  { chip: 'podcasts', label: 'Podcasts' },
  { chip: 'recents', label: 'Recents' },
]
const chipKey = (chip: LibraryChip) => `chip:${chip}`
const CHIP_KEYS = CHIPS.map((c) => chipKey(c.chip))

export interface PlaylistsPageProps {
  /** the row focused when the page was last covered */
  restoreKey?: string
  /** a device is active, so recents can play */
  deviceActive?: boolean
}

export function PlaylistsPage({ restoreKey, deviceActive = true }: PlaylistsPageProps) {
  const nav = useNavigation()
  const [chip, setChipState] = useState<LibraryChip>(sessionLibraryChip)
  const setChip = (next: LibraryChip) => {
    showLibraryChip(next)
    // keep focus on the chip
    nav.setFocusKey(chipKey(next))
    setChipState(next)
  }
  const common = { chip, setChip, restoreKey }
  switch (chip) {
    case 'playlists':
      return <PlaylistsList key={chip} {...common} />
    case 'recents':
      return <RecentsList key={chip} {...common} deviceActive={deviceActive} />
    default:
      return <ItemsList key={chip} {...common} kind={chip} />
  }
}

interface ChipProps {
  chip: LibraryChip
  setChip: (chip: LibraryChip) => void
  restoreKey?: string
}

type Row<T> =
  { kind: 'item'; key: string; item: T } | { kind: 'more'; key: string; failed: boolean }

function rowKey<T>(row: Row<T>): string {
  return row.key
}

interface ChipListConfig<T> {
  list: UsePagedList<T, unknown>
  itemKey: (item: T, index: number) => string
  renderItem: (item: T, focused: boolean) => ReactNode
  onItem: (item: T, key: string) => void
  disabled?: (item: T) => boolean
  subtitle: string
  loadingLabel: string
  errorTitle: string
  empty: ReactNode
}

function ChipList<T>({ chip, setChip, restoreKey, ...cfg }: ChipProps & ChipListConfig<T>) {
  const nav = useNavigation()
  const overlays = useOverlayState()
  const { list } = cfg
  const { items, error, failedFirst, hasTail, nextOffset } = list

  const rows = useMemo<Row<T>[]>(() => {
    const out: Row<T>[] = items.map((item, i) => ({
      kind: 'item',
      key: cfg.itemKey(item, i),
      item,
    }))
    if (hasTail) out.push({ kind: 'more', key: moreKey(nextOffset), failed: !!error })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps -- itemKey is fixed per chip
  }, [items, hasTail, error, nextOffset])
  const sections = useMemo<ListSection<Row<T>>[]>(() => [{ key: chip, items: rows }], [chip, rows])
  const byKey = useMemo(() => new Map(rows.map((r) => [r.key, r])), [rows])
  // empty until loaded so focus starts on the first row, not a chip
  const keys = useMemo(() => {
    if (failedFirst) return [...CHIP_KEYS, RETRY_KEY]
    if (!list.loaded) return []
    return [...CHIP_KEYS, ...rows.map((r) => r.key)]
  }, [failedFirst, list.loaded, rows])

  const select = (key: string) => {
    const picked = CHIPS.find((c) => chipKey(c.chip) === key)
    if (picked) return setChip(picked.chip)
    if (key === RETRY_KEY || isMoreKey(key)) return list.retry()
    const row = byKey.get(key)
    if (row?.kind !== 'item') return
    // saved here as well: a tap pushes in the same tick, before the focus effect could report it
    nav.setFocusKey(key)
    cfg.onItem(row.item, key)
  }
  const firstRow = rows[0]?.key ?? (list.loaded ? chipKey(chip) : undefined)
  const lastRow = items.length ? rows[items.length - 1].key : undefined
  const knob = useKnobNav({
    keys,
    defaultKey: failedFirst ? RETRY_KEY : restoreKey && isMoreKey(restoreKey) ? lastRow : firstRow,
    restoreKey,
    onSelect: select,
    disabled: (key) => {
      if (isMoreKey(key)) return !error
      const row = byKey.get(key)
      return row?.kind === 'item' && !!cfg.disabled?.(row.item)
    },
    onFocus: nav.setFocusKey,
    enabled: !overlays.busy,
  })

  const { renderItem } = cfg
  const renderRow = useCallback(
    (row: Row<T>, { focused }: { focused: boolean }) =>
      row.kind === 'more' ? (
        <MoreRow failed={row.failed} focused={focused} />
      ) : (
        renderItem(row.item, focused)
      ),
    [renderItem],
  )

  return (
    <Page
      header={
        <PageHeader
          title="Library"
          subtitle={cfg.subtitle}
          trailing={<Chips current={chip} knob={knob} />}
        />
      }
    >
      <LibraryBody
        list={list}
        loadingLabel={cfg.loadingLabel}
        errorTitle={cfg.errorTitle}
        retry={knob.itemProps(RETRY_KEY)}
      >
        <KnobList<Row<T>, string>
          sections={sections}
          keyOf={rowKey}
          nav={knob}
          rowHeight={LG_ROW_PX}
          className={libraryStyles.listInset}
          onEndReached={list.loadMore}
          renderRow={renderRow}
          empty={cfg.empty}
        />
      </LibraryBody>
    </Page>
  )
}

function Chips({ current, knob }: { current: LibraryChip; knob: KnobNav<string> }) {
  const theme = useTheme()
  return (
    <div className={styles.chips} role="group" aria-label="Library" style={accentVar(theme)}>
      {CHIPS.map(({ chip, label }) => (
        <Button
          key={chip}
          aria-pressed={chip === current}
          variant="ghost"
          className={`${styles.chip} ${chip === current ? styles.chipOn : ''}`}
          {...knob.itemProps(chipKey(chip))}
        >
          {label}
        </Button>
      ))}
    </div>
  )
}

function PlaylistsList(props: ChipProps) {
  const nav = useNavigation()
  const list = usePagedList(playlistsCache, PLAYLISTS_KEY)
  const { items, loaded, nextOffset } = list
  // spotify counts deleted playlists too, take out the ones we skipped
  const read = nextOffset ?? list.total
  const total = loaded ? list.total - Math.max(0, read - items.length) : null
  return (
    <ChipList<LibraryPlaylist>
      {...props}
      list={list as UsePagedList<LibraryPlaylist, unknown>}
      itemKey={(p) => p.uri}
      renderItem={renderPlaylist}
      onItem={(p) => nav.push({ id: 'playlist', params: { uri: p.uri, name: p.name } })}
      subtitle={total === null ? 'Your library' : `${total} in your library`}
      loadingLabel="Loading playlists..."
      errorTitle="Couldn't load your playlists"
      empty={
        <EmptyState
          size="page"
          icon="playlist"
          title="No playlists yet"
          body="Playlists you make or follow in Spotify show up here."
        />
      }
    />
  )
}

const ITEM_NOUN: Record<LibraryKind, [string, string]> = {
  albums: ['album', 'albums'],
  artists: ['artist', 'artists'],
  podcasts: ['podcast', 'podcasts'],
}

function ItemsList({ kind, ...props }: ChipProps & { kind: LibraryKind }) {
  const nav = useNavigation()
  const list = usePagedList(itemsCache, kind)
  const [one, many] = ITEM_NOUN[kind]
  const total = list.loaded ? list.total : null
  return (
    <ChipList<LibraryItem>
      {...props}
      list={list as UsePagedList<LibraryItem, unknown>}
      itemKey={(it) => it.uri}
      renderItem={renderItem}
      onItem={(it) => nav.push({ id: it.type, params: { uri: it.uri, name: it.name } })}
      subtitle={
        total === null
          ? 'Your library'
          : `${total.toLocaleString('en-US')} ${total === 1 ? one : many}`
      }
      loadingLabel={`Loading ${many}...`}
      errorTitle={`Couldn't load your ${many}`}
      empty={
        <EmptyState
          size="page"
          icon="playlist"
          title={`No ${many} yet`}
          body={`${many[0].toUpperCase()}${many.slice(1)} you save in Spotify show up here.`}
        />
      }
    />
  )
}

// refetch every open
function RecentsList(props: ChipProps & { deviceActive: boolean }) {
  const [fresh] = useState(() => {
    recentsCache.clear()
    return true
  })
  return fresh ? <RecentsListBody {...props} /> : null
}

function RecentsListBody({ deviceActive, ...props }: ChipProps & { deviceActive: boolean }) {
  const list = usePagedList(recentsCache, RECENTS_KEY)
  const play = useLibraryPlay(deviceActive)
  return (
    <ChipList<RecentTrack>
      {...props}
      list={list as UsePagedList<RecentTrack, unknown>}
      // same song can show twice, key by position
      itemKey={(t, i) => `${i}:${t.uri}`}
      renderItem={renderRecent}
      // plays from its album at that song
      onItem={(t) => t.context_uri && play({ uri: t.context_uri, skipToUri: t.uri })}
      disabled={(t) => !t.context_uri}
      subtitle="Recently played"
      loadingLabel="Loading your history..."
      errorTitle="Couldn't load your history"
      empty={<EmptyState size="page" icon="playlist" title="Nothing played yet" />}
    />
  )
}

const renderPlaylist = (p: LibraryPlaylist, focused: boolean) => (
  <PlaylistRow playlist={p} focused={focused} />
)
const renderItem = (it: LibraryItem, focused: boolean) => <ItemRow item={it} focused={focused} />
const renderRecent = (t: RecentTrack, focused: boolean) => <RecentRow track={t} focused={focused} />

function PlaylistRow({ playlist, focused }: { playlist: LibraryPlaylist; focused: boolean }) {
  const liked = playlist.uri === LIKED_SONGS_URI
  return (
    <ListRow
      size="lg"
      leading={
        <Artwork
          src={playlist.image_url || undefined}
          size={LG_ART_PX}
          radius="sm"
          crossfade={false}
          fallback={liked ? 'liked' : 'playlist'}
        />
      }
      title={playlist.name}
      subtitle={playlist.owner || undefined}
      value={playlist.track_count !== null ? songCount(playlist.track_count) : undefined}
      focused={focused}
    />
  )
}

function RecentRow({ track, focused }: { track: RecentTrack; focused: boolean }) {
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
      value={track.duration_ms ? formatTime(track.duration_ms) : undefined}
      focused={focused}
      disabled={!track.context_uri}
    />
  )
}
