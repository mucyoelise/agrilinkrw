import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import type { ChatMessage } from '@/features/marketplace/api'
import { formatKigaliDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

/** The reactions the server accepts, with the key of their name. */
const REACTIONS = [
  ['👍', 'thumbsUp'],
  ['❤️', 'heart'],
  ['😂', 'laugh'],
  ['😮', 'surprised'],
  ['😢', 'sad'],
  ['🙏', 'thanks'],
] as const

const elementId = (messageId: number) => `message-${messageId}`

export function MessageBubble({
  message,
  onReact,
  onReply,
  onForward,
  children,
}: {
  message: ChatMessage
  /** Left out, like onReply, when nobody can write in the chat any more. */
  onReact?: (emoji: string | null) => void
  onReply?: () => void
  onForward: () => void
  /** Shown above the text, such as the product being asked about. */
  children?: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const actionsId = useId()
  const actions = useRef<HTMLDivElement>(null)
  const mine = message.reactions.find((r) => r.from_me)?.emoji
  const quoted = message.reply_to
  const author = (m: { from_me: boolean; sender: string }) =>
    m.from_me ? t('messages.you') : m.sender

  // The actions of the last message would otherwise open below the visible part.
  useEffect(() => {
    if (open) actions.current?.scrollIntoView?.({ block: 'nearest' })
  }, [open])

  function choose(action?: () => void) {
    setOpen(false)
    action?.()
  }

  return (
    <div
      id={elementId(message.id)}
      tabIndex={-1}
      className={cn(
        'flex max-w-[90%] min-w-0 flex-col gap-1 rounded-2xl sm:max-w-[75%]',
        message.from_me ? 'items-end' : 'items-start',
      )}
    >
      <div
        className={cn('flex max-w-full items-center gap-1', message.from_me && 'flex-row-reverse')}
      >
        <div
          className={cn(
            'min-w-0 space-y-2 rounded-2xl border px-3 py-2 text-sm',
            message.from_me ? 'bg-accent rounded-br-sm' : 'bg-card rounded-bl-sm',
          )}
        >
          {children}
          {message.forwarded && (
            <p className="text-muted-foreground text-xs italic">{t('messages.forwarded')}</p>
          )}
          {quoted && (
            <button
              type="button"
              onClick={() => {
                const original = document.getElementById(elementId(quoted.id))
                original?.scrollIntoView?.({ block: 'center' })
                original?.focus({ preventScroll: true })
              }}
              className="border-l-primary bg-background block w-full rounded-md border border-l-4 px-2 py-1 text-left"
            >
              <span className="sr-only">{t('messages.inReplyTo')} </span>
              <span className="text-primary block text-xs font-semibold">{author(quoted)}</span>
              <span className="text-muted-foreground line-clamp-2 break-words">{quoted.body}</span>
            </button>
          )}
          <p className="break-words whitespace-pre-line">
            <span className="sr-only">{author(message)}: </span>
            {message.body}
          </p>
          <p className="text-muted-foreground text-right text-xs">
            {formatKigaliDateTime(message.created_at, i18n.language)}
          </p>
        </div>
        <button
          type="button"
          aria-label={t('messages.actions')}
          aria-expanded={open}
          aria-controls={open ? actionsId : undefined}
          onClick={() => setOpen(!open)}
          className="text-muted-foreground hover:bg-accent hover:text-foreground flex size-9 shrink-0 items-center justify-center rounded-full text-lg"
        >
          ⋯
        </button>
      </div>

      {message.reactions.length > 0 && (
        <ul aria-label={t('messages.reactions.label')} className="flex gap-1">
          {message.reactions.map((reaction) => {
            const key = REACTIONS.find(([emoji]) => emoji === reaction.emoji)?.[1]
            return (
              <li
                key={String(reaction.from_me)}
                className="bg-card rounded-full border px-2 py-0.5 text-sm"
              >
                <span aria-hidden>{reaction.emoji}</span>
                <span className="sr-only">
                  {t(reaction.from_me ? 'messages.reactions.mine' : 'messages.reactions.theirs', {
                    name: key ? t(`messages.reactions.names.${key}`) : reaction.emoji,
                  })}
                </span>
              </li>
            )
          })}
        </ul>
      )}

      {open && (
        <div
          ref={actions}
          id={actionsId}
          role="group"
          aria-label={t('messages.actions')}
          onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
          className="bg-card max-w-full space-y-1 rounded-lg border p-1 shadow-sm"
        >
          {onReact && (
            <div className="flex gap-0.5">
              {REACTIONS.map(([emoji, key]) => (
                <button
                  key={emoji}
                  type="button"
                  aria-label={t(`messages.reactions.names.${key}`)}
                  aria-pressed={mine === emoji}
                  onClick={() => choose(() => onReact(mine === emoji ? null : emoji))}
                  className={cn(
                    'hover:bg-accent flex size-9 items-center justify-center rounded-md text-xl sm:size-10',
                    mine === emoji && 'bg-accent ring-primary ring-2',
                  )}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
          <div className="flex gap-1">
            {onReply && (
              <Button size="sm" variant="outline" onClick={() => choose(onReply)}>
                {t('messages.reply')}
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => choose(onForward)}>
              {t('messages.forward.action')}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
