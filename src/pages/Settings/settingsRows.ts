import {
  BRIGHTNESS_MAX,
  BRIGHTNESS_MIN,
  UI_SCALE_MAX,
  UI_SCALE_MIN,
  UI_SCALE_STEP,
  VOLUME_STEP_MAX,
  VOLUME_STEP_MIN,
  type Settings,
} from '@/settings'
import { OFFLINE_CLOCK_MS } from '@/hooks/useOfflineClock'
import type { IconName } from '@/ui/icons'

export type SliderKey = 'display' | 'brightness' | 'volume' | 'lyricSync'
export type ToggleKey = 'clockOffline'
export type LinkKey = 'bluetooth'
export type SettingKey = SliderKey | ToggleKey | LinkKey

export const OFFSET_MIN = -500
export const OFFSET_MAX = 500
export const OFFSET_STEP = 50

export function fmtOffset(ms: number): string {
  if (ms === 0) return '0 ms'
  return `${ms > 0 ? '+' : ''}${ms} ms`
}

export interface SliderDef {
  label: string
  icon: IconName
  min: number
  max: number
  step: number
  defaultValue: number
  read: (s: Settings) => number
  write: (v: number) => Partial<Settings>
  format: (v: number) => string
}

export const SLIDERS: Record<SliderKey, SliderDef> = {
  display: {
    label: 'Display size',
    icon: 'displaySize',
    min: UI_SCALE_MIN,
    max: UI_SCALE_MAX,
    step: UI_SCALE_STEP,
    defaultValue: 100,
    read: (s) => s.uiScalePct,
    write: (v) => ({ uiScalePct: v }),
    format: (v) => `${v}%`,
  },
  brightness: {
    label: 'Brightness',
    icon: 'sun',
    min: BRIGHTNESS_MIN,
    max: BRIGHTNESS_MAX,
    step: 1,
    defaultValue: 5,
    read: (s) => s.brightness,
    // a hand on the slider means manual
    write: (v) => ({ brightness: v, autoBrightness: false }),
    format: (v) => `${v * 10}%`,
  },
  volume: {
    label: 'Volume per turn',
    icon: 'speaker',
    min: VOLUME_STEP_MIN,
    max: VOLUME_STEP_MAX,
    step: 1,
    defaultValue: 2,
    read: (s) => s.volumeStepPct,
    write: (v) => ({ volumeStepPct: v }),
    format: (v) => `${v}%`,
  },
  lyricSync: {
    label: 'Lyric sync',
    icon: 'sliders',
    min: OFFSET_MIN,
    max: OFFSET_MAX,
    step: OFFSET_STEP,
    defaultValue: 0,
    read: (s) => s.lyricOffsetMs,
    write: (v) => ({ lyricOffsetMs: v }),
    format: fmtOffset,
  },
}

export interface ToggleDef {
  label: string
  icon: IconName
  detail?: string
  read: (s: Settings) => boolean
  write: (on: boolean) => Partial<Settings>
}

export const TOGGLES: Record<ToggleKey, ToggleDef> = {
  clockOffline: {
    label: 'Clock when offline',
    icon: 'clock',
    detail: `After ${OFFLINE_CLOCK_MS / 60_000} minutes without a connection`,
    read: (s) => s.clockWhenOffline,
    write: (on) => ({ clockWhenOffline: on }),
  },
}

/** knob order. lyrics, karaoke and mic are in quick access */
export const ORDER: readonly SettingKey[] = [
  'display',
  'brightness',
  'volume',
  'lyricSync',
  'clockOffline',
  'bluetooth',
]

export const isSlider = (k: SettingKey): k is SliderKey => k in SLIDERS
export const isToggle = (k: SettingKey): k is ToggleKey => k in TOGGLES

export function stepSlider(def: SliderDef, value: number, dir: 1 | -1): number {
  return Math.max(def.min, Math.min(def.max, value + dir * def.step))
}
