import type { LibraryItem } from '@/api/library'
import { Artwork } from '@/ui/Artwork'
import { LG_ART_PX, ListRow } from '@/ui/List'

export function ItemRow({ item, focused }: { item: LibraryItem; focused: boolean }) {
  return (
    <ListRow
      size="lg"
      leading={
        <Artwork src={item.image_url || undefined} size={LG_ART_PX} radius="sm" crossfade={false} />
      }
      title={item.name}
      subtitle={item.subtitle}
      focused={focused}
    />
  )
}
