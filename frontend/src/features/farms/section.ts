import type { Farm, FarmType } from './api'

/** The two farm areas of the user portal. A mixed farm belongs to both; its data is one set. */
export type FarmSection = 'crop' | 'livestock'

export const SECTION_TYPES: Record<FarmSection, FarmType[]> = {
  crop: ['crop', 'mixed'],
  livestock: ['livestock', 'mixed'],
}
export const SECTION_HOME: Record<FarmSection, string> = {
  crop: '/farm-management',
  livestock: '/livestock',
}

export const inSection = (section: FarmSection, farm: Pick<Farm, 'farm_type'>) =>
  SECTION_TYPES[section].includes(farm.farm_type)

export function sectionParam(search: string): FarmSection | null {
  const value = new URLSearchParams(search).get('section')
  return value === 'crop' || value === 'livestock' ? value : null
}

/** `?section=` for pages a mixed farm shares between both sections (overview, settings). */
export const sectionQuery = (farm: Pick<Farm, 'farm_type'>, section: FarmSection | null) =>
  farm.farm_type === 'mixed' && section ? `?section=${section}` : ''

/** The section a page of this farm belongs to. Old links to a mixed farm open Farm management. */
export function farmSection(farmType: FarmType, pathname: string, search: string): FarmSection {
  if (farmType !== 'mixed') return farmType
  if (/^\/farms\/\d+\/livestock(\/|$)/.test(pathname)) return 'livestock'
  if (/^\/farms\/\d+\/(plots|crops|activities)(\/|$)/.test(pathname)) return 'crop'
  return sectionParam(search) ?? 'crop'
}

export type Area = FarmSection | 'finance'

/** The menu area the current page belongs to, for the sidebar and the farm switcher. */
export function currentArea(pathname: string, search: string, farms: Farm[]): Area | null {
  if (/^\/farm-management\/?$/.test(pathname)) return 'crop'
  if (/^\/livestock\/?$/.test(pathname)) return 'livestock'
  if (/^\/finance\/?$/.test(pathname) || /^\/farms\/\d+\/finance(\/|$)/.test(pathname)) {
    return 'finance'
  }
  if (/^\/farms\/new\/?$/.test(pathname)) {
    const type = new URLSearchParams(search).get('type')
    return type === 'crop' || type === 'livestock' ? type : null
  }
  const id = Number(/^\/farms\/(\d+)(\/|$)/.exec(pathname)?.[1])
  const farm = farms.find((f) => f.id === id)
  return farm ? farmSection(farm.farm_type, pathname, search) : null
}
