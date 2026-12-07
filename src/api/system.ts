import { API_BASE } from '@/config'

async function systemPost(path: string): Promise<void> {
  const res = await fetch(`${API_BASE}${path}`, { method: 'POST' })
  if (!res.ok) {
    throw new Error(`${path}: ${res.status}`)
  }
}

// full factory reset
export function resetDevice(): Promise<void> {
  return systemPost('/system/reset')
}

// restart without wiping anything
export function restartDevice(): Promise<void> {
  return systemPost('/system/restart')
}

// suspend to RAM (sleep), power button wakes it
export function suspendDevice(): Promise<void> {
  return systemPost('/system/suspend')
}

// true until someone answers welcome back
export async function fetchKeptData(): Promise<boolean> {
  const res = await fetch(`${API_BASE}/system/kept`, { cache: 'no-store' })
  // older daemons don't have this route
  if (!res.ok) return false
  const body = (await res.json()) as { kept?: unknown }
  return body.kept === true
}

export function keepData(): Promise<void> {
  return systemPost('/system/keep')
}
