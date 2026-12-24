import { usePageLoading } from '@/lib/pageLoading'

/** A thin line at the top while the next page is being downloaded. Decorative. */
export function PageProgress() {
  if (!usePageLoading()) return null
  return (
    <div
      aria-hidden="true"
      className="animate-appear bg-warning/25 fixed inset-x-0 top-0 z-50 h-1 overflow-hidden print:hidden"
    >
      <div className="animate-progress bg-warning h-full w-2/5 rounded-full motion-reduce:w-full" />
    </div>
  )
}
