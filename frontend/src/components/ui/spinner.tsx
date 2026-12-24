import { cn } from '@/lib/utils'

/** For actions in progress, such as inside a button. Pages use `LoadingState` instead. */
export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent',
        className,
      )}
    />
  )
}

/** An action in progress with its text, such as an upload. */
export function InlineProgress({ label }: { label: string }) {
  return (
    <div role="status" className="text-muted-foreground flex items-center gap-3 py-4">
      <Spinner />
      <span>{label}</span>
    </div>
  )
}
