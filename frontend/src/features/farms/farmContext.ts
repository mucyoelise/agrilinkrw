import { useOutletContext } from 'react-router'

import type { Farm } from './api'
import type { FarmSection } from './section'

export type FarmContext = {
  farm: Farm
  canEdit: boolean
  canSeeFinance: boolean
  /** Mixed farm opened from one section: show only that side. Null shows the whole farm. */
  view: FarmSection | null
}

/** The farm loaded by FarmLayout. The API re-authorizes every request; this is for display. */
export function useFarmContext(): FarmContext {
  return useOutletContext<FarmContext>()
}
