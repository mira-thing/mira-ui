import { useMemo, useState } from 'react'
import { useNavigation } from '@/app/navigation'
import { useKnobNav } from '@/input/useKnobNav'
import { useOverlayState } from '@/overlays/overlayContext'
import { getSettings, updateSettings, useSettings, type Settings } from '@/settings'
import { accentVar, useTheme } from '@/theme/theme'
import { Switch } from '@/ui/controls'
import { Icon, type IconName } from '@/ui/icons'
import { KnobList, ListRow, type ListSection } from '@/ui/List'
import { Page, PageHeader } from '@/ui/Page'
import { AdjustSheet } from './AdjustSheet'
import {
  isSlider,
  isToggle,
  ORDER,
  SLIDERS,
  TOGGLES,
  type SettingKey,
  type SliderKey,
} from './settingsRows'
import styles from './SettingsPage.module.scss'

export const SETTINGS_ROW_PX = 88

interface Row {
  key: SettingKey
  icon: IconName
  label: string
  detail?: string
  value?: string
  /** set on toggle rows */
  on?: boolean
  link?: boolean
  disabled?: boolean
}

export interface SettingsPageProps {
  /** restores focus */
  restoreKey?: string
  /** the phone owns volume */
  phoneVolume: boolean
  /** the phone connected over Bluetooth, if any */
  btDeviceName: string | null
}

function buildRows(
  s: Settings,
  { phoneVolume, btDeviceName }: { phoneVolume: boolean; btDeviceName: string | null },
): Row[] {
  return ORDER.map((key): Row => {
    if (isSlider(key)) {
      const def = SLIDERS[key]
      if (key === 'brightness' && s.autoBrightness) {
        return { key, icon: def.icon, label: def.label, value: 'Auto' }
      }
      if (key === 'volume' && phoneVolume) {
        return { key, icon: def.icon, label: def.label, value: 'Set by phone', disabled: true }
      }
      return { key, icon: def.icon, label: def.label, value: def.format(def.read(s)) }
    }
    if (isToggle(key)) {
      const def = TOGGLES[key]
      return { key, icon: def.icon, label: def.label, detail: def.detail, on: def.read(s) }
    }
    return {
      key,
      icon: 'bluetooth',
      label: 'Bluetooth',
      value: btDeviceName ?? 'Pair a phone',
      link: true,
    }
  })
}

const rowKey = (row: Row) => row.key
const noop = () => {}

export function SettingsPage({ restoreKey, phoneVolume, btDeviceName }: SettingsPageProps) {
  const nav = useNavigation()
  const overlays = useOverlayState()
  const settings = useSettings()
  // same accent as quick access
  const theme = useTheme()
  const [adjusting, setAdjusting] = useState<SliderKey | null>(null)

  const rows = useMemo(
    () => buildRows(settings, { phoneVolume, btDeviceName }),
    [settings, phoneVolume, btDeviceName],
  )
  const sections = useMemo<ListSection<Row>[]>(() => [{ key: 'settings', items: rows }], [rows])
  const keys = useMemo(() => rows.map(rowKey), [rows])

  const select = (key: SettingKey) => {
    nav.setFocusKey(key)
    if (isSlider(key)) return setAdjusting(key)
    if (isToggle(key)) {
      const def = TOGGLES[key]
      return updateSettings(def.write(!def.read(getSettings())))
    }
    overlays.open('btMenu')
  }

  const knob = useKnobNav({
    keys,
    restoreKey,
    onSelect: select,
    disabled: (key) => key === 'volume' && phoneVolume,
    onFocus: nav.setFocusKey,
    enabled: !overlays.busy && adjusting === null,
  })

  return (
    <div className={styles.themed} style={accentVar(theme)}>
      <Page header={<PageHeader title="Settings" />}>
        <KnobList
          sections={sections}
          keyOf={rowKey}
          nav={knob}
          rowHeight={SETTINGS_ROW_PX}
          className={styles.list}
          renderRow={renderRow}
          empty={null}
        />
      </Page>
      <AdjustSheet
        slider={adjusting}
        phoneVolume={phoneVolume}
        onClose={() => setAdjusting(null)}
      />
    </div>
  )
}

// module level so memoised rows get a stable fn
function renderRow(row: Row, { focused, disabled }: { focused: boolean; disabled: boolean }) {
  const toggle = row.on !== undefined
  return (
    <ListRow
      size="lg"
      focused={focused}
      disabled={disabled || row.disabled}
      leading={
        <span className={`${styles.chip} ${row.on ? styles.chipOn : ''}`} aria-hidden>
          <Icon name={row.icon} size={24} />
        </span>
      }
      title={row.label}
      subtitle={row.detail}
      value={
        toggle ? undefined : (
          <span className={styles.value}>
            {row.value}
            {row.link ? <Icon name="chevronRight" size={20} /> : null}
          </span>
        )
      }
      trailing={
        toggle ? (
          // the row handles the tap
          <span className={styles.switch}>
            <Switch checked={!!row.on} label={row.label} onChange={noop} />
          </span>
        ) : undefined
      }
    />
  )
}
