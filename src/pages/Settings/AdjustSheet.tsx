import { useState } from 'react'
import { useRouteBack } from '@/app/routeBack'
import { MenuSheet } from '@/components/Menu'
import { Layer } from '@/input/router'
import { useKnobScope } from '@/input/useKnobScope'
import { useOverlayState } from '@/overlays/overlayContext'
import { getSettings, updateSettings, useSettings } from '@/settings'
import { accentVar, useTheme } from '@/theme/theme'
import { NotchedSlider, Switch } from '@/ui/controls'
import { SLIDERS, stepSlider, type SliderKey } from './settingsRows'
import styles from './SettingsPage.module.scss'

export interface AdjustSheetProps {
  /** null closes the sheet */
  slider: SliderKey | null
  phoneVolume: boolean
  onClose: () => void
}

export function AdjustSheet({ slider, phoneVolume, onClose }: AdjustSheetProps) {
  const open = slider !== null
  // keep content while it slides out
  const [shown, setShown] = useState<SliderKey>(slider ?? 'display')
  if (slider && slider !== shown) setShown(slider)
  const def = SLIDERS[shown]
  const settings = useSettings()
  const theme = useTheme()
  const locked = shown === 'volume' && phoneVolume
  const auto = shown === 'brightness' && settings.autoBrightness

  // display size resizes this sheet, so only commit on release
  const [preview, setPreview] = useState<number | null>(null)
  const [previewFor, setPreviewFor] = useState(slider)
  if (slider !== previewFor) {
    setPreviewFor(slider)
    setPreview(null)
  }
  const value = preview ?? def.read(settings)

  const overlays = useOverlayState()
  useKnobScope({
    layer: Layer.modal,
    enabled: open && !overlays.busy,
    onStep: (dir) => {
      if (locked) return
      updateSettings(def.write(stepSlider(def, def.read(getSettings()), dir)))
    },
    onSelect: () => onClose(),
  })

  useRouteBack(() => {
    if (!open) return false
    onClose()
    return true
  })

  return (
    <MenuSheet open={open} onClose={onClose} title={def.label} style={accentVar(theme)}>
      <div className={styles.adjust}>
        <div className={`${styles.bigValue} ${auto ? styles.bigValueDim : ''}`}>
          {auto ? 'Auto' : locked ? 'Set by phone' : def.format(value)}
        </div>
        {shown === 'brightness' ? (
          <div className={styles.autoRow}>
            <span>Auto brightness</span>
            <Switch
              checked={settings.autoBrightness}
              label="Auto brightness"
              onChange={(on) => updateSettings({ autoBrightness: on })}
            />
          </div>
        ) : null}
        <NotchedSlider
          ariaLabel={def.label}
          value={value}
          min={def.min}
          max={def.max}
          step={def.step}
          disabled={locked}
          defaultValue={def.defaultValue}
          format={def.format}
          onChange={(v) => (shown === 'display' ? setPreview(v) : updateSettings(def.write(v)))}
          onCommit={(v) => {
            if (shown !== 'display') return
            setPreview(null)
            // dismissed mid-drag, so drop it instead of resizing the ui after it's gone
            if (open) updateSettings(def.write(v))
          }}
          onCancel={() => setPreview(null)}
        />
      </div>
    </MenuSheet>
  )
}
