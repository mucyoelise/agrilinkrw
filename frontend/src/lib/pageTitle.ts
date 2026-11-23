export const APP_NAME = 'AgriLink Rwanda'

/** "<page heading> · AgriLink Rwanda" (WCAG 2.4.2 Page Titled). */
export function pageTitle(heading: string | null | undefined): string {
  const text = heading?.replace(/\s+/g, ' ').trim()
  return text ? `${text} · ${APP_NAME}` : APP_NAME
}
