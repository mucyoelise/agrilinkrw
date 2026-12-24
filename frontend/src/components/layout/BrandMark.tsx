/** Original AgriLink mark: a leaf over terraced hills. Decorative; pair with visible text. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false" className={className}>
      <rect width="32" height="32" rx="8" fill="#dff1df" />
      <path d="M5 24c4-3 8-3 11-1s7 2 11-1v5H5z" fill="#176b45" />
      <path
        d="M5 20c4-2.5 8-2.5 11-.8s7 1.6 11-.7"
        fill="none"
        stroke="#f5bd4f"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path d="M16 6c5 1.5 7 5.5 5.5 10-4.5.5-8-2-8.5-6.5C13 8 14.2 6.6 16 6z" fill="#45a66b" />
      <path
        d="M15 16c.5-3 2-5.5 4.5-7.5"
        fill="none"
        stroke="#123c2b"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  )
}
