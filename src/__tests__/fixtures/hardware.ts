import { vi } from 'vitest'
import type { UseHardwareButtonsParams } from '@/hooks/useHardwareButtons'
import { activeStatus } from './observer'

/** Hardware-hook params with every callback a spy and the volume mid-range. */
export function hardwareParams(
  over: Partial<UseHardwareButtonsParams> = {},
): UseHardwareButtonsParams {
  return {
    status: { ...activeStatus, volume: 30000 },
    onPlayPause: vi.fn(),
    setVolume: vi.fn(),
    playContext: vi.fn(),
    inDJSet: false,
    djNarrating: false,
    onDJSignal: vi.fn(),
    onBack: vi.fn(),
    onTogglePowerMenu: vi.fn(),
    onScreensaver: vi.fn(),
    onOpenDebug: vi.fn(),
    notify: vi.fn(),
    ...over,
  }
}
