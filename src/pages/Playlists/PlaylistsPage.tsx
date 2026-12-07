import { useMemo } from 'react'
import { useNavigation } from '@/app/navigation'
import { LIKED_SONGS_URI, type LibraryPlaylist } from '@/api/library'
import { usePagedList } from '@/hooks/pagedCache'
import { useKnobNav } from '@/input/useKnobNav'
import { useOverlayState } from '@/overlays/overlayContext'
import { Artwork } from '@/ui/Artwork'
import { EmptyState } from '@/ui/EmptyState'
import { KnobList, LG_ART_PX, LG_ROW_PX, ListRow, type ListSection } from '@/ui/List'
import { Page, PageHeader } from '@/ui/Page'
import { isMoreKey, moreKey, PLAYLISTS_KEY, playlistsCache, songCount } from './libraryCache'
import { LibraryBody, MoreRow, RETRY_KEY } from './LibraryStates'
import libraryStyles from './LibraryStates.module.scss'

type Row =
  { kind: 'playlist'; playlist: LibraryPlaylist } | { kind: 'more'; key: string; failed: boolean }

const rowKey = (row: Row) => (row.kind === 'playlist' ? row.playlist.uri : row.key)

export interface PlaylistsPageProps {
  /** the row focused when the page was last covered */
  restoreKey?: string
}

/** The user's playlists, Liked Songs first; kept for the session so Back lands where it left. */
export function PlaylistsPage({ restoreKey }: PlaylistsPageProps) {
  const nav = useNavigation()
  const overlays = useOverlayState()
  const list = usePagedList(playlistsCache, PLAYLISTS_KEY)
  const { items, loaded, error, failedFirst, hasTail, nextOffset } = list

  const sections = useMemo<ListSection<Row>[]>(() => {
    const rows: Row[] = items.map((playlist) => ({ kind: 'playlist', playlist }))
    if (hasTail) rows.push({ kind: 'more', key: moreKey(nextOffset), failed: !!error })
    return [{ key: 'playlists', items: rows }]
  }, [items, hasTail, error, nextOffset])
  const keys = useMemo(
    () => (failedFirst ? [RETRY_KEY] : sections[0].items.map(rowKey)),
    [failedFirst, sections],
  )

  const select = (key: string) => {
    if (key === RETRY_KEY || isMoreKey(key)) return list.retry()
    const playlist = items.find((p) => p.uri === key)
    if (!playlist) return
    // saved here as well: a tap pushes in the same tick, before the focus effect could report it
    nav.setFocusKey(key)
    nav.push({ id: 'playlist', params: { uri: playlist.uri, name: playlist.name } })
  }
  // a saved tail key is gone once its page lands; focus the last real row instead of the top
  const lastKey = items.length ? items[items.length - 1].uri : undefined
  const knob = useKnobNav({
    keys,
    defaultKey: restoreKey && isMoreKey(restoreKey) ? lastKey : undefined,
    restoreKey,
    onSelect: select,
    disabled: (key) => isMoreKey(key) && !error,
    onFocus: nav.setFocusKey,
    enabled: !overlays.busy,
  })

  // spotify counts deleted playlists too, take out the ones we skipped
  const read = nextOffset ?? list.total
  const total = loaded ? list.total - Math.max(0, read - items.length) : null
  const subtitle = total === null ? 'Your library' : `${total} in your library`

  return (
    <Page header={<PageHeader title="Playlists" subtitle={subtitle} />}>
      <LibraryBody
        list={list}
        loadingLabel="Loading playlists..."
        errorTitle="Couldn't load your playlists"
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
              title="No playlists yet"
              body="Playlists you make or follow in Spotify show up here."
            />
          }
        />
      </LibraryBody>
    </Page>
  )
}

// module-level, so the list's memoised rows see the same function on every render
function renderRow(row: Row, { focused }: { focused: boolean }) {
  return row.kind === 'more' ? (
    <MoreRow failed={row.failed} focused={focused} />
  ) : (
    <PlaylistRow playlist={row.playlist} focused={focused} />
  )
}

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
