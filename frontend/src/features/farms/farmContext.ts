import { useOutletContext } from 'react-router'

import type { Farm } from './api'

export type FarmContext = { farm: Farm; canEdit: boolean; canSeeFinance: boolean }

/** The farm loaded by FarmLayout. The API re-authorizes every request; this is for display. */
export function useFarmContext(): FarmContext {
  return useOutletContext<FarmContext>()
}
