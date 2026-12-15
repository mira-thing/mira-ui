import { useEffect, useState } from 'react'
import { useBluetooth, type BtTroubleHint, type Carriers, type PairingPrompt } from './useBluetooth'
import { useKnownDevices } from './useKnownDevices'
import type { KnownBluetoothDevice } from '@/api/types'

export interface Connectivity {
  /** null until the daemon has said either way */
  online: boolean | null
  /** which physical links are up */
  carriers: Carriers | null
  pairing: PairingPrompt | null
  trouble: BtTroubleHint
  /** false while the time is a pre power-off guess */
  clockSynced: boolean | null
  setDiscoverable: (enable: boolean) => Promise<void>
  /** any phone has been paired, whether or not it is here now */
  hasKnownDevice: boolean
  btConnectedDevice: KnownBluetoothDevice | null
  topKnownDeviceName: string | null
  /** kept across boots, so a drop isn't mistaken for first setup */
  wasOnline: boolean
}

export const WAS_ONLINE_KEY = 'mira.wasOnline'

// a pc restart reboots us too, that's a drop not a first setup
function readWasOnline(): boolean {
  try {
    return window.localStorage.getItem(WAS_ONLINE_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Everything the screens need to know about reaching the outside world,
 * gathered from bluetooth and the paired-device list. Reports state only —
 * which screen that state calls for is `resolveOfflineScreen`'s job.
 */
export function useConnectivity(): Connectivity {
  const { online, carriers, pairing, trouble, clockSynced, setDiscoverable } = useBluetooth()
  const { devices: knownDevices } = useKnownDevices(true)

  const [wasOnline, setWasOnline] = useState(readWasOnline)
  if (online === true && !wasOnline) setWasOnline(true)

  useEffect(() => {
    if (!wasOnline) return
    try {
      window.localStorage.setItem(WAS_ONLINE_KEY, '1')
    } catch {
      // ignore
    }
  }, [wasOnline])

  return {
    online,
    carriers,
    pairing,
    trouble,
    clockSynced,
    setDiscoverable,
    hasKnownDevice: (knownDevices?.length ?? 0) > 0,
    btConnectedDevice: knownDevices?.find((d) => d.connected) ?? null,
    topKnownDeviceName: knownDevices?.[0]?.name ?? null,
    wasOnline,
  }
}
