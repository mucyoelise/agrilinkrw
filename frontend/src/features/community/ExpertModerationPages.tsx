import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { Field } from '@/components/ui/field'
import { Input, Textarea } from '@/components/ui/input'
import { LoadingState } from '@/components/ui/loading'
import { EmptyState, LoadError } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useCurrentUser } from '@/features/auth/api'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'
import { formatKigaliDateTime } from '@/lib/format'

import {
  useCommunityMe,
  useModerate,
  useModerationLog,
  useModerationQueue,
  useMyArticle,
  useMyArticles,
  useSaveArticle,
  type Language,
  type MyArticle,
  type QueueItem,
  type Topic,
} from './api'
import { AdviceNote, LanguageSelect, TopicPicker } from './parts'

// --- Experts: my articles ---------------------------------------------------------------------
export function MyArticlesPage() {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const me = useCommunityMe(Boolean(user))
  const expert = Boolean(me.data?.expert_field)
  const articles = useMyArticles(expert)

  if (me.isPending) return <LoadingState shape="page" label={t('common.loading')} />
  if (!expert) return <Alert variant="info">{t('community.expertsOnly')}</Alert>
  return (
    <div className="max-w-3xl space-y-5">
      <Link
        to="/community?tab=articles"
        className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
      >
        ← {t('community.title')}
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold">{t('community.myArticles')}</h1>
        <Link to="/community/my-articles/new" className={buttonVariants()}>
          {t('community.writeArticle')}
        </Link>
      </div>
      {articles.isPending && <LoadingState label={t('common.loading')} />}
      {articles.isError && <LoadError onRetry={() => void articles.refetch()} />}
      {articles.data?.count === 0 && (
        <EmptyState title={t('community.noArticles.title')} body={t('community.noArticles.body')} />
      )}
      {articles.data && articles.data.count > 0 && (
        <ul className="bg-card divide-y rounded-lg border shadow-sm">
          {articles.data.results.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2 p-3">
              <Link
                to={`/community/my-articles/${a.id}`}
                className="min-w-0 flex-1 font-medium break-words underline underline-offset-4 hover:decoration-2"
              >
                {a.title}
              </Link>
              {a.hidden ? (
                <Badge variant="destructive">{t('community.hiddenBadge')}</Badge>
              ) : (
                <Badge variant={a.status === 'published' ? 'success' : 'outline'}>
                  {t(`articleStatuses.${a.status}`)}
                </Badge>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function ArticleFormPage() {
  const { t } = useTranslation()
  const id = Number(useParams().articleId)
  const editing = Number.isInteger(id) && id > 0
  const article = useMyArticle(id)
  if (editing && article.isPending) return <LoadingState shape="form" label={t('common.loading')} />
  if (editing && article.isError) {
    return isApiError(article.error, 404) ? (
      <Alert variant="error">{t('community.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void article.refetch()} />
    )
  }
  return (
    <div className="max-w-3xl space-y-5">
      <Link
        to="/community/my-articles"
        className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
      >
        ← {t('community.myArticles')}
      </Link>
      <h1 className="text-2xl font-bold">
        {editing ? t('community.editArticle') : t('community.writeArticle')}
      </h1>
      <ArticleForm key={article.data?.id ?? 'new'} article={editing ? article.data : undefined} />
      <AdviceNote />
    </div>
  )
}

function ArticleForm({ article }: { article?: MyArticle }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const save = useSaveArticle()
  const [title, setTitle] = useState(article?.title ?? '')
  const [summary, setSummary] = useState(article?.summary ?? '')
  const [body, setBody] = useState(article?.body ?? '')
  const [topics, setTopics] = useState<Topic[]>(article?.topics ?? [])
  const [language, setLanguage] = useState<Language>(article?.language ?? 'en')
  const [local, setLocal] = useState<Record<string, string>>({})
  const errors = toFormErrors(save.error, t)
  const err = (f: string) => local[f] ?? errors.fields[f]

  if (article?.hidden) {
    return (
      <Alert variant="error">
        {t('community.hiddenByModerator', { reason: article.hidden_reason })}
      </Alert>
    )
  }

  function submit(status: 'draft' | 'published') {
    const missing: Record<string, string> = {}
    if (!title.trim()) missing.title = t('errors.required')
    if (!summary.trim()) missing.summary = t('errors.required')
    if (!body.trim()) missing.body = t('errors.required')
    if (topics.length === 0) missing.topics = t('community.form.topicRequired')
    setLocal(missing)
    if (Object.keys(missing).length > 0) return
    save.mutate(
      {
        id: article?.id,
        title: title.trim(),
        summary: summary.trim(),
        body: body.trim(),
        topics,
        language,
        status,
      },
      {
        onSuccess: (saved) => navigate(`/community/my-articles/${saved.id}`, { replace: !article }),
      },
    )
  }

  const published = article?.status === 'published'
  return (
    <form
      noValidate
      className="bg-card space-y-4 rounded-lg border p-4 shadow-sm"
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        submit(published ? 'published' : 'draft')
      }}
    >
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      {published && article && (
        <p className="text-sm">
          <Link
            to={`/community/articles/${article.id}`}
            className="text-primary underline underline-offset-4 hover:decoration-2"
          >
            {t('community.viewPublished')}
          </Link>
        </p>
      )}
      <Field label={t('community.form.title')} error={err('title')}>
        <Input maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label={t('community.form.summary')} error={err('summary')}>
        <Input maxLength={300} value={summary} onChange={(e) => setSummary(e.target.value)} />
      </Field>
      <Field
        label={t('community.form.body')}
        hint={t('community.form.bodyHint')}
        error={err('body')}
      >
        <Textarea
          rows={14}
          maxLength={20000}
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </Field>
      <TopicPicker value={topics} onChange={setTopics} error={err('topics')} />
      <div className="max-w-xs">
        <LanguageSelect value={language} onChange={setLanguage} />
      </div>
      {language === 'rw' && (
        <p className="text-muted-foreground text-sm">{t('community.form.rwReviewNote')}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {published ? (
          <>
            <SubmitButton pending={save.isPending} pendingLabel={t('common.saving')}>
              {t('common.saveChanges')}
            </SubmitButton>
            <Button variant="outline" disabled={save.isPending} onClick={() => submit('draft')}>
              {t('community.unpublish')}
            </Button>
          </>
        ) : (
          <>
            <Button disabled={save.isPending} onClick={() => submit('published')}>
              {t('community.publish')}
            </Button>
            <SubmitButton
              variant="outline"
              pending={save.isPending}
              pendingLabel={t('common.saving')}
            >
              {t('community.saveDraft')}
            </SubmitButton>
          </>
        )}
      </div>
    </form>
  )
}

// --- Moderators -------------------------------------------------------------------------------
export function ModerationPage() {
  const { t, i18n } = useTranslation()
  const { data: user } = useCurrentUser()
  const me = useCommunityMe(Boolean(user))
  const moderator = Boolean(me.data?.is_moderator)
  const queue = useModerationQueue(moderator)
  const log = useModerationLog(moderator)

  if (me.isPending) return <LoadingState shape="page" label={t('common.loading')} />
  if (!moderator) return <Alert variant="error">{t('community.moderation.staffOnly')}</Alert>
  return (
    <div className="max-w-4xl space-y-6">
      <Link
        to="/community"
        className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
      >
        ← {t('community.title')}
      </Link>
      <div>
        <h1 className="text-2xl font-bold">{t('community.moderation.title')}</h1>
        <p className="text-muted-foreground text-sm">{t('community.moderation.description')}</p>
      </div>
      <section aria-labelledby="queue-title" className="space-y-3">
        <h2 id="queue-title" className="font-bold">
          {t('community.moderation.queue')}
        </h2>
        {queue.isPending && <LoadingState label={t('common.loading')} />}
        {queue.isError && <LoadError onRetry={() => void queue.refetch()} />}
        {queue.data?.results.length === 0 && (
          <p className="text-muted-foreground text-sm">{t('community.moderation.empty')}</p>
        )}
        {queue.data && queue.data.results.length > 0 && (
          <ul className="space-y-3">
            {queue.data.results.map((item) => (
              <QueueCard key={`${item.kind}-${item.id}`} item={item} />
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="log-title" className="space-y-2">
        <h2 id="log-title" className="font-bold">
          {t('community.moderation.log')}
        </h2>
        {log.data && log.data.count === 0 && (
          <p className="text-muted-foreground text-sm">{t('community.moderation.noLog')}</p>
        )}
        {log.data && log.data.count > 0 && (
          <ol className="bg-card divide-y rounded-lg border text-sm shadow-sm">
            {log.data.results.map((e) => (
              <li key={e.id} className="flex flex-wrap justify-between gap-2 p-3">
                <span>
                  <span className="font-medium">{e.moderator}</span>:{' '}
                  {t(`moderationActions.${e.action}`)} · {t(`contentKinds.${e.kind}`)} #{e.item_id}
                  {e.reason && ` (${e.reason})`}
                </span>
                <span className="flex items-center gap-2">
                  {e.action === 'hide' && <RestoreButton kind={e.kind} id={e.item_id} />}
                  <span className="text-muted-foreground text-xs">
                    {formatKigaliDateTime(e.created_at, i18n.language)}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}

function RestoreButton({ kind, id }: { kind: QueueItem['kind']; id: number }) {
  const { t } = useTranslation()
  const moderate = useModerate()
  if (moderate.isSuccess) {
    return (
      <span className="text-muted-foreground text-xs">{t('community.moderation.restored')}</span>
    )
  }
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={moderate.isPending}
      onClick={() => {
        const reason = window.prompt(t('community.moderation.restorePrompt')) ?? undefined
        if (reason !== undefined) moderate.mutate({ kind, id, action: 'restore', reason })
      }}
    >
      {t('community.moderation.restore')}
    </Button>
  )
}

function itemLink(item: QueueItem): string {
  if (item.kind === 'article') return `/community/articles/${item.id}`
  return `/community/questions/${item.question_id ?? item.id}`
}

function QueueCard({ item }: { item: QueueItem }) {
  const { t } = useTranslation()
  const moderate = useModerate()
  const [reason, setReason] = useState('')
  const [local, setLocal] = useState<string | undefined>()
  const errors = toFormErrors(moderate.error, t)

  function act(action: 'hide' | 'dismiss' | 'restore') {
    if (action === 'hide' && reason.trim().length === 0) {
      setLocal(t('community.moderation.reasonRequired'))
      return
    }
    setLocal(undefined)
    moderate.mutate({ kind: item.kind, id: item.id, action, reason: reason.trim() })
  }

  return (
    <li className="bg-card space-y-2 rounded-lg border p-4 shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{t(`contentKinds.${item.kind}`)}</Badge>
        <Badge variant="warning">
          {t('community.moderation.reports', { count: item.open_reports })}
        </Badge>
        {item.hidden && <Badge variant="destructive">{t('community.hiddenBadge')}</Badge>}
        {item.language === 'rw' && <Badge variant="secondary">{t('languages.rw')}</Badge>}
      </div>
      <p className="font-medium break-words">{item.title}</p>
      {item.excerpt && item.excerpt !== item.title && (
        <p className="text-muted-foreground text-sm break-words whitespace-pre-line">
          {item.excerpt}
        </p>
      )}
      <p className="text-xs">
        {t('community.moderation.by', { name: item.author })} ·{' '}
        {!item.hidden && (
          <Link
            to={itemLink(item)}
            className="text-primary underline underline-offset-4 hover:decoration-2"
          >
            {t('community.moderation.open')}
          </Link>
        )}
      </p>
      <ul className="text-sm">
        {item.reports.map((r, i) => (
          <li key={i}>
            • {t(`reportReasons.${r.reason}`)}
            {r.note && `: ${r.note}`}
          </li>
        ))}
      </ul>
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      <Field
        label={t('community.moderation.reason')}
        hint={t('community.moderation.reasonHint')}
        error={local ?? errors.fields.reason}
      >
        <Textarea maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="destructive"
          disabled={moderate.isPending}
          onClick={() => act('hide')}
        >
          {t('community.moderation.hide')}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={moderate.isPending}
          onClick={() => act('dismiss')}
        >
          {t('community.moderation.dismiss')}
        </Button>
      </div>
    </li>
  )
}
