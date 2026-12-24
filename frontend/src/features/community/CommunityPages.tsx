import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { Field } from '@/components/ui/field'
import { Input, Select, Textarea } from '@/components/ui/input'
import { LoadingState } from '@/components/ui/loading'
import { EmptyState, LoadError } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import { useCurrentUser } from '@/features/auth/api'
import { isApiError } from '@/lib/api'
import { toFormErrors } from '@/lib/errors'
import { cn } from '@/lib/utils'

import {
  TOPICS,
  useAnswer,
  useArticle,
  useArticles,
  useAsk,
  useCommunityMe,
  useModerate,
  useQuestion,
  useQuestions,
  type Language,
  type Topic,
} from './api'
import {
  AdviceNote,
  AuthorLine,
  LanguageSelect,
  PlainText,
  ReportButton,
  TopicChips,
  TopicPicker,
} from './parts'

export function CommunityPage() {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const me = useCommunityMe(Boolean(user)).data
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'articles' ? 'articles' : 'questions'
  const filters = {
    q: params.get('q') ?? undefined,
    topic: params.get('topic') ?? undefined,
    language: params.get('language') ?? undefined,
  }
  const [q, setQ] = useState(filters.q ?? '')

  function update(next: Record<string, string | null>) {
    const merged = new URLSearchParams(params)
    for (const [k, v] of Object.entries(next)) {
      if (v) merged.set(k, v)
      else merged.delete(k)
    }
    setParams(merged, { replace: true })
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('community.title')}</h1>
          <p className="text-muted-foreground text-sm">{t('community.description')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {user && (
            <Link to="/community/ask" className={buttonVariants()}>
              {t('community.ask')}
            </Link>
          )}
          {me?.expert_field && (
            <Link to="/community/my-articles" className={buttonVariants({ variant: 'outline' })}>
              {t('community.myArticles')}
            </Link>
          )}
          {me?.is_moderator && (
            <Link to="/community/moderation" className={buttonVariants({ variant: 'outline' })}>
              {t('community.moderation.title')}
              {(me.open_reports ?? 0) > 0 && ` (${me.open_reports})`}
            </Link>
          )}
        </div>
      </div>
      <div
        role="tablist"
        aria-label={t('community.title')}
        className="bg-muted flex w-fit rounded-md p-1"
      >
        {(['questions', 'articles'] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => update({ tab: value === 'questions' ? null : value })}
            className={cn(
              'min-h-9 rounded px-3 text-sm font-medium',
              tab === value ? 'bg-card shadow-sm' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {t(`community.tabs.${value}`)}
          </button>
        ))}
      </div>
      <form
        role="search"
        className="bg-card grid gap-3 rounded-lg border p-3 shadow-sm sm:grid-cols-[1fr_auto_auto_auto]"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          update({ q: q.trim() || null })
        }}
      >
        <Input
          type="search"
          aria-label={t('community.search')}
          placeholder={t('community.search')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select
          aria-label={t('community.form.topics')}
          value={filters.topic ?? ''}
          onChange={(e) => update({ topic: e.target.value || null })}
        >
          <option value="">{t('community.allTopics')}</option>
          {TOPICS.map((topic) => (
            <option key={topic} value={topic}>
              {t(`topics.${topic}`)}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t('community.form.language')}
          value={filters.language ?? ''}
          onChange={(e) => update({ language: e.target.value || null })}
        >
          <option value="">{t('community.allLanguages')}</option>
          <option value="en">{t('languages.en')}</option>
          <option value="rw">{t('languages.rw')}</option>
        </Select>
        <button type="submit" className={buttonVariants({ variant: 'outline' })}>
          {t('community.searchButton')}
        </button>
      </form>
      {tab === 'questions' ? <QuestionList filters={filters} /> : <ArticleList filters={filters} />}
      <AdviceNote />
    </div>
  )
}

type Filters = { q?: string; topic?: string; language?: string }

function QuestionList({ filters }: { filters: Filters }) {
  const { t } = useTranslation()
  const questions = useQuestions(filters)
  if (questions.isPending) return <LoadingState label={t('common.loading')} />
  if (questions.isError) return <LoadError onRetry={() => void questions.refetch()} />
  if (questions.data.count === 0) {
    return (
      <EmptyState
        title={t('community.emptyQuestions.title')}
        body={t('community.emptyQuestions.body')}
      />
    )
  }
  return (
    <ul className="bg-card divide-y rounded-lg border shadow-sm">
      {questions.data.results.map((q) => (
        <li key={q.id} className="space-y-1 p-3">
          <Link
            to={`/community/questions/${q.id}`}
            className="font-medium break-words underline underline-offset-4 hover:decoration-2"
          >
            {q.title}
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <TopicChips topics={q.topics} language={q.language} />
            <span className="text-muted-foreground text-xs">
              {t('community.answerCount', { count: q.answer_count })}
            </span>
          </div>
          <AuthorLine author={q.author} date={q.last_activity_at} />
        </li>
      ))}
    </ul>
  )
}

function ArticleList({ filters }: { filters: Filters }) {
  const { t } = useTranslation()
  const articles = useArticles(filters)
  if (articles.isPending) return <LoadingState label={t('common.loading')} />
  if (articles.isError) return <LoadError onRetry={() => void articles.refetch()} />
  if (articles.data.count === 0) {
    return (
      <EmptyState
        title={t('community.emptyArticles.title')}
        body={t('community.emptyArticles.body')}
      />
    )
  }
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {articles.data.results.map((a) => (
        <li key={a.id} className="bg-card space-y-2 rounded-lg border p-4 shadow-sm">
          <Link
            to={`/community/articles/${a.id}`}
            className="font-semibold break-words underline underline-offset-4 hover:decoration-2"
          >
            {a.title}
          </Link>
          <p className="text-sm">{a.summary}</p>
          <TopicChips topics={a.topics} language={a.language} />
          <AuthorLine author={a.author} date={a.published_at} />
        </li>
      ))}
    </ul>
  )
}

export function ArticlePage() {
  const { t } = useTranslation()
  const id = Number(useParams().articleId)
  const article = useArticle(id)
  if (article.isPending) return <LoadingState shape="detail" label={t('common.loading')} />
  if (article.isError) {
    return isApiError(article.error, 404) ? (
      <Alert variant="error">{t('community.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void article.refetch()} />
    )
  }
  const a = article.data
  return (
    <article className="max-w-3xl space-y-4">
      <Link
        to="/community?tab=articles"
        className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
      >
        ← {t('community.title')}
      </Link>
      <h1 className="text-2xl font-bold break-words">{a.title}</h1>
      <AuthorLine author={a.author} date={a.published_at} />
      <div className="flex flex-wrap items-center gap-2">
        <TopicChips topics={a.topics} language={a.language} />
        {a.language === 'rw' && (
          <span className="text-muted-foreground text-xs">
            {t(a.language_reviewed ? 'community.rwReviewed' : 'community.rwNotReviewed')}
          </span>
        )}
      </div>
      <p className="text-lg">{a.summary}</p>
      <PlainText text={a.body} />
      {a.language === 'rw' && !a.language_reviewed && <LanguageReviewButton id={a.id} />}
      <ReportButton kind="article" id={a.id} mine={a.mine} />
      <AdviceNote />
    </article>
  )
}

/** Moderators only: confirm a native speaker reviewed this Kinyarwanda article. */
function LanguageReviewButton({ id }: { id: number }) {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const me = useCommunityMe(Boolean(user)).data
  const moderate = useModerate()
  if (!me?.is_moderator) return null
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={moderate.isPending}
      onClick={() =>
        moderate.mutate({ kind: 'article', id, action: 'language_reviewed', reason: '' })
      }
    >
      {t('community.moderation.markRwReviewed')}
    </Button>
  )
}

export function QuestionPage() {
  const { t } = useTranslation()
  const id = Number(useParams().questionId)
  const question = useQuestion(id)
  if (question.isPending) return <LoadingState shape="detail" label={t('common.loading')} />
  if (question.isError) {
    return isApiError(question.error, 404) ? (
      <Alert variant="error">{t('community.notFound')}</Alert>
    ) : (
      <LoadError onRetry={() => void question.refetch()} />
    )
  }
  const q = question.data
  return (
    <div className="max-w-3xl space-y-5">
      <Link
        to="/community"
        className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
      >
        ← {t('community.title')}
      </Link>
      <div className="bg-card space-y-2 rounded-lg border p-4 shadow-sm">
        <h1 className="text-xl font-semibold break-words">{q.title}</h1>
        <AuthorLine author={q.author} date={q.created_at} />
        <TopicChips topics={q.topics} language={q.language} />
        <PlainText text={q.body} />
        <ReportButton kind="question" id={q.id} mine={q.mine} />
      </div>
      <section aria-labelledby="answers-title" className="space-y-3">
        <h2 id="answers-title" className="font-bold">
          {t('community.answerCount', { count: q.answer_count })}
        </h2>
        {q.answers.length > 0 && (
          <ol className="space-y-3">
            {q.answers.map((a) => (
              <li
                key={a.id}
                className={cn(
                  'bg-card space-y-2 rounded-lg border p-3',
                  a.author.expert_field && 'border-success/60',
                )}
              >
                <AuthorLine author={a.author} date={a.created_at} />
                <PlainText text={a.body} />
                <ReportButton kind="answer" id={a.id} mine={a.mine} />
              </li>
            ))}
          </ol>
        )}
        <AnswerForm questionId={q.id} />
      </section>
      <AdviceNote />
    </div>
  )
}

function SignInPrompt({ messageKey }: { messageKey: string }) {
  const { t } = useTranslation()
  const location = useLocation()
  const next = encodeURIComponent(location.pathname)
  return (
    <div className="bg-card space-y-2 rounded-lg border p-4 text-sm shadow-sm">
      <p>{t(messageKey)}</p>
      <Link to={`/login?next=${next}`} className={buttonVariants({ size: 'sm' })}>
        {t('nav.signIn')}
      </Link>
    </div>
  )
}

function AnswerForm({ questionId }: { questionId: number }) {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const send = useAnswer(questionId)
  const [body, setBody] = useState('')
  const [language, setLanguage] = useState<Language>('en')
  const [local, setLocal] = useState<string | undefined>()
  const errors = toFormErrors(send.error, t)
  if (!user) return <SignInPrompt messageKey="community.signInToAnswer" />
  if (!user.email_verified) return <Alert variant="info">{t('community.confirmEmail')}</Alert>

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!body.trim()) {
      setLocal(t('errors.required'))
      return
    }
    setLocal(undefined)
    send.mutate({ body: body.trim(), language }, { onSuccess: () => setBody('') })
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      className="bg-card space-y-3 rounded-lg border p-4 shadow-sm"
    >
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      <Field
        label={t('community.yourAnswer')}
        hint={t('community.answerHint')}
        error={local ?? errors.fields.body}
      >
        <Textarea maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} />
      </Field>
      <div className="max-w-xs">
        <LanguageSelect value={language} onChange={setLanguage} />
      </div>
      <SubmitButton pending={send.isPending} pendingLabel={t('common.sending')}>
        {t('community.postAnswer')}
      </SubmitButton>
    </form>
  )
}

export function AskPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data: user } = useCurrentUser()
  const ask = useAsk()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [topics, setTopics] = useState<Topic[]>([])
  const [language, setLanguage] = useState<Language>('en')
  const [local, setLocal] = useState<Record<string, string>>({})
  const errors = toFormErrors(ask.error, t)
  const err = (f: string) => local[f] ?? errors.fields[f]

  function submit(event: FormEvent) {
    event.preventDefault()
    const missing: Record<string, string> = {}
    if (!title.trim()) missing.title = t('errors.required')
    if (!body.trim()) missing.body = t('errors.required')
    if (topics.length === 0) missing.topics = t('community.form.topicRequired')
    setLocal(missing)
    if (Object.keys(missing).length > 0) return
    ask.mutate(
      { title: title.trim(), body: body.trim(), topics, language },
      { onSuccess: (q) => navigate(`/community/questions/${q.id}`) },
    )
  }

  return (
    <div className="max-w-3xl space-y-5">
      <Link
        to="/community"
        className="text-primary text-sm underline underline-offset-4 hover:decoration-2"
      >
        ← {t('community.title')}
      </Link>
      <h1 className="text-2xl font-bold">{t('community.ask')}</h1>
      {user && !user.email_verified ? (
        <Alert variant="info">{t('community.confirmEmail')}</Alert>
      ) : (
        <form
          onSubmit={submit}
          noValidate
          className="bg-card space-y-4 rounded-lg border p-4 shadow-sm"
        >
          {errors.form && <Alert variant="error">{errors.form}</Alert>}
          <Field label={t('community.form.title')} error={err('title')}>
            <Input maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field
            label={t('community.form.details')}
            hint={t('community.form.detailsHint')}
            error={err('body')}
          >
            <Textarea maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} />
          </Field>
          <TopicPicker value={topics} onChange={setTopics} error={err('topics')} />
          <div className="max-w-xs">
            <LanguageSelect value={language} onChange={setLanguage} />
          </div>
          <SubmitButton pending={ask.isPending} pendingLabel={t('common.sending')}>
            {t('community.postQuestion')}
          </SubmitButton>
        </form>
      )}
      <AdviceNote />
    </div>
  )
}
