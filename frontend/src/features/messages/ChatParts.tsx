import { useEffect, useRef, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/input'
import { SubmitButton } from '@/components/ui/submit-button'
import type { ListingUnit, Photo } from '@/features/marketplace/api'
import { PhotoBox, Price } from '@/features/marketplace/parts'
import { formatKigaliDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

export type ChatProduct = {
  id: number
  title: string
  price_rwf: string
  unit: ListingUnit
  photo: Photo | null
  /** Unpublished products have no public page to open. */
  isPublic: boolean
}

/** The frame both a new and an existing chat share. */
export function ChatFrame({
  label,
  back,
  header,
  children,
}: {
  label: string
  back: string
  header: ReactNode
  children: ReactNode
}) {
  const { t } = useTranslation()
  return (
    <section
      aria-label={label}
      className="bg-card flex h-[calc(100dvh-15rem)] min-h-96 flex-col overflow-hidden rounded-lg border shadow-sm sm:h-[calc(100dvh-13rem)]"
    >
      <header className="flex items-center gap-3 border-b p-3">
        <Link
          to={back}
          aria-label={t('messages.back')}
          className="hover:bg-accent flex size-10 shrink-0 items-center justify-center rounded-md text-xl lg:hidden"
        >
          ←
        </Link>
        {header}
      </header>
      {children}
    </section>
  )
}

/** The scrolling conversation. It follows new items unless the reader scrolled up. */
export function ChatLog({
  follow,
  newestFromMe,
  children,
}: {
  /** Changes whenever there is something new to scroll to. */
  follow: string
  newestFromMe: boolean
  children: ReactNode
}) {
  const { t } = useTranslation()
  const scroller = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)
  useEffect(() => {
    const box = scroller.current
    if (box && (atEnd.current || newestFromMe)) box.scrollTop = box.scrollHeight
  }, [follow, newestFromMe])

  return (
    <div
      ref={scroller}
      role="log"
      aria-label={t('messages.conversation')}
      tabIndex={0}
      onScroll={(e) => {
        const box = e.currentTarget
        atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 80
      }}
      className="bg-background flex-1 overflow-y-auto p-4"
    >
      <ol className="space-y-3">{children}</ol>
    </div>
  )
}

/** One entry of the conversation: mine on the right, theirs on the left. */
export function ChatEntry({ fromMe, children }: { fromMe: boolean; children: ReactNode }) {
  return <li className={cn('flex', fromMe ? 'justify-end' : 'justify-start')}>{children}</li>
}

export function MessageBubble({
  message,
  children,
}: {
  message: { from_me: boolean; sender: string; body: string; created_at: string }
  /** Shown above the text, such as the product being asked about. */
  children?: ReactNode
}) {
  const { t, i18n } = useTranslation()
  return (
    <div
      className={cn(
        'max-w-[85%] space-y-2 rounded-2xl border px-3 py-2 text-sm sm:max-w-[70%]',
        message.from_me ? 'bg-accent rounded-br-sm' : 'bg-card rounded-bl-sm',
      )}
    >
      {children}
      <p className="break-words whitespace-pre-line">
        <span className="sr-only">{message.from_me ? t('messages.you') : message.sender}: </span>
        {message.body}
      </p>
      <p className="text-muted-foreground text-right text-xs">
        {formatKigaliDateTime(message.created_at, i18n.language)}
      </p>
    </div>
  )
}

/** The product a chat is about, quoted like a message being replied to. */
export function ProductQuote({ product, note }: { product: ChatProduct; note?: string | null }) {
  const { t } = useTranslation()
  const content = (
    <>
      <PhotoBox photo={product.photo ?? undefined} alt="" className="size-14 shrink-0 text-2xl" />
      <span className="min-w-0">
        <span className="text-muted-foreground block text-xs">{t('messages.aboutProduct')}</span>
        <span className="block font-semibold break-words">{product.title}</span>
        <span className="block text-sm">
          <Price price={product.price_rwf} unit={product.unit} />
        </span>
        {note && <span className="block text-sm">{note}</span>}
      </span>
    </>
  )
  const className =
    'border-l-primary bg-background flex items-center gap-3 rounded-md border border-l-4 p-2'
  return product.isPublic ? (
    <Link
      to={`/market/listings/${product.id}`}
      className={cn(className, 'hover:border-primary transition-colors')}
    >
      {content}
    </Link>
  ) : (
    <div className={className}>{content}</div>
  )
}

/** Text box with Send. Enter sends, Shift+Enter starts a new line. */
export function Composer({
  value,
  onChange,
  onSend,
  pending,
}: {
  value: string
  onChange: (value: string) => void
  onSend: () => void
  pending: boolean
}) {
  const { t } = useTranslation()
  function submit(event: FormEvent) {
    event.preventDefault()
    if (value.trim() && !pending) onSend()
  }
  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    submit(event)
  }
  return (
    <form onSubmit={submit} noValidate className="flex items-end gap-2">
      <Textarea
        aria-label={t('messages.write')}
        placeholder={t('messages.write')}
        rows={value.includes('\n') || value.length > 80 ? 3 : 1}
        maxLength={2000}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        className="min-h-11 flex-1 resize-none py-2.5"
      />
      <SubmitButton
        pending={pending}
        pendingLabel={t('common.sending')}
        disabled={!value.trim() || pending}
        className="h-11"
      >
        {t('messages.send')}
      </SubmitButton>
    </form>
  )
}

/** The empty conversation of a new chat, with questions to start from. */
export function Starters({
  hint,
  options,
  onPick,
}: {
  hint: string
  options: string[]
  onPick: (text: string) => void
}) {
  return (
    <div className="bg-background flex-1 space-y-4 overflow-y-auto p-4">
      <p className="text-muted-foreground text-center text-sm">{hint}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {options.map((text) => (
          <Button key={text} size="sm" variant="outline" onClick={() => onPick(text)}>
            {text}
          </Button>
        ))}
      </div>
    </div>
  )
}
