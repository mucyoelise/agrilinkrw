import { getStored, setStored } from '@/lib/storage'

const KEY = 'agrilink.lastFarmId'

/** Convenience only: the server re-checks membership on every request. */
export function getLastFarmId(): number | null {
  const value = Number(getStored(KEY))
  return Number.isInteger(value) && value > 0 ? value : null
}

export function setLastFarmId(id: number | null): void {
  setStored(KEY, id === null ? null : String(id))
}
