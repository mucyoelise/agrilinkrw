import { serverName } from '@/i18n/serverNames'

import type { Farm } from './api'

export function farmLocationLabel(farm: Farm): string {
  return [farm.village, farm.cell, farm.sector, farm.district, farm.province]
    .filter((area): area is NonNullable<typeof area> => area !== null)
    .map((area) => serverName(area.name))
    .join(', ')
}
