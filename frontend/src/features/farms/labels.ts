import type { Farm } from './api'

export function farmLocationLabel(farm: Farm): string {
  return [farm.village, farm.cell, farm.sector, farm.district, farm.province]
    .filter((area): area is NonNullable<typeof area> => area !== null)
    .map((area) => area.name)
    .join(', ')
}
