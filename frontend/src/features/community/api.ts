import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { toQuery } from '@/features/farms/records'
import { api, type Paginated } from '@/lib/api'

export const TOPICS = [
  'crops',
  'soil',
  'pests',
  'livestock',
  'animal_health',
  'post_harvest',
  'markets',
  'equipment',
  'farm_business',
  'climate',
  'other',
] as const
export type Topic = (typeof TOPICS)[number]
export type Language = 'en' | 'rw'
export type ExpertField = 'agronomist' | 'veterinarian' | 'extension' | 'other'
export type Author = { name: string; expert_field: ExpertField | null }
export type ContentKind = 'article' | 'question' | 'answer'

export type ArticleSummary = {
  id: number
  title: string
  summary: string
  topics: Topic[]
  language: Language
  language_reviewed: boolean
  author: Author
  mine: boolean
  published_at: string | null
  updated_at: string
}
export type Article = ArticleSummary & { body: string }
export type MyArticle = Article & {
  status: 'draft' | 'published'
  hidden: boolean
  hidden_reason: string
}
export type ArticleInput = {
  title: string
  summary: string
  body: string
  topics: Topic[]
  language: Language
  status: 'draft' | 'published'
}

export type Answer = {
  id: number
  body: string
  language: Language
  author: Author
  mine: boolean
  created_at: string
  updated_at: string
}
export type QuestionSummary = {
  id: number
  title: string
  topics: Topic[]
  language: Language
  author: Author
  mine: boolean
  answer_count: number
  created_at: string
  last_activity_at: string
}
export type Question = QuestionSummary & { body: string; answers: Answer[] }

export type CommunityMe = {
  is_moderator: boolean
  expert_field: ExpertField | null
  open_reports: number | null
}

export type QueueItem = {
  kind: ContentKind
  id: number
  question_id: number | null
  title: string
  excerpt: string
  author: string
  language: Language
  hidden: boolean
  hidden_reason: string
  open_reports: number
  reports: { reason: string; note: string; created_at: string }[]
}
export type LogEntry = {
  id: number
  action: 'hide' | 'restore' | 'dismiss' | 'language_reviewed'
  kind: ContentKind
  item_id: number
  moderator: string
  reason: string
  created_at: string
}

export type ListFilters = { q?: string; topic?: string; language?: string; page?: number }

export const communityKeys = {
  all: ['community'] as const,
  me: ['community', 'me'] as const,
  articles: (query: string) => ['community', 'articles', query] as const,
  article: (id: number) => ['community', 'article', id] as const,
  myArticles: ['community', 'my-articles'] as const,
  myArticle: (id: number) => ['community', 'my-article', id] as const,
  questions: (query: string) => ['community', 'questions', query] as const,
  question: (id: number) => ['community', 'question', id] as const,
  queue: ['community', 'queue'] as const,
  log: ['community', 'log'] as const,
}

function useCommunityMutation<TInput, TResult>(fn: (input: TInput) => Promise<TResult>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: communityKeys.all }),
  })
}

export function useCommunityMe(enabled: boolean) {
  return useQuery({
    queryKey: communityKeys.me,
    queryFn: () => api.get<CommunityMe>('/community/me/'),
    enabled,
    refetchInterval: 120_000,
  })
}

export function useArticles(filters: ListFilters) {
  const query = toQuery({ ...filters })
  return useQuery({
    queryKey: communityKeys.articles(query),
    queryFn: () => api.get<Paginated<ArticleSummary>>(`/community/articles/${query}`),
    placeholderData: (previous) => previous,
  })
}

export function useArticle(id: number) {
  return useQuery({
    queryKey: communityKeys.article(id),
    queryFn: () => api.get<Article>(`/community/articles/${id}/`),
    enabled: Number.isInteger(id) && id > 0,
  })
}

export function useMyArticles(enabled: boolean) {
  return useQuery({
    queryKey: communityKeys.myArticles,
    queryFn: () => api.get<Paginated<MyArticle>>('/community/me/articles/?page_size=100'),
    enabled,
  })
}

export function useMyArticle(id: number) {
  return useQuery({
    queryKey: communityKeys.myArticle(id),
    queryFn: () => api.get<MyArticle>(`/community/me/articles/${id}/`),
    enabled: Number.isInteger(id) && id > 0,
  })
}

export function useSaveArticle() {
  return useCommunityMutation(({ id, ...input }: ArticleInput & { id?: number }) =>
    id
      ? api.patch<MyArticle>(`/community/me/articles/${id}/`, input)
      : api.post<MyArticle>('/community/me/articles/', input),
  )
}

export function useQuestions(filters: ListFilters & { unanswered?: boolean }) {
  const query = toQuery({ ...filters, unanswered: filters.unanswered ? 1 : undefined })
  return useQuery({
    queryKey: communityKeys.questions(query),
    queryFn: () => api.get<Paginated<QuestionSummary>>(`/community/questions/${query}`),
    placeholderData: (previous) => previous,
  })
}

export function useQuestion(id: number) {
  return useQuery({
    queryKey: communityKeys.question(id),
    queryFn: () => api.get<Question>(`/community/questions/${id}/`),
    enabled: Number.isInteger(id) && id > 0,
  })
}

export function useAsk() {
  return useCommunityMutation(
    (input: { title: string; body: string; topics: Topic[]; language: Language }) =>
      api.post<Question>('/community/questions/', input),
  )
}

export function useAnswer(questionId: number) {
  return useCommunityMutation((input: { body: string; language: Language }) =>
    api.post<Question>(`/community/questions/${questionId}/answers/`, input),
  )
}

export function useReport() {
  return useMutation({
    mutationFn: ({
      kind,
      id,
      ...body
    }: {
      kind: ContentKind
      id: number
      reason: string
      note: string
    }) => api.post<{ id: number; status: string }>(`/community/${kind}s/${id}/report/`, body),
  })
}

export function useModerationQueue(enabled: boolean) {
  return useQuery({
    queryKey: communityKeys.queue,
    queryFn: () => api.get<{ results: QueueItem[] }>('/community/moderation/queue/'),
    enabled,
  })
}

export function useModerationLog(enabled: boolean) {
  return useQuery({
    queryKey: communityKeys.log,
    queryFn: () => api.get<Paginated<LogEntry>>('/community/moderation/log/?page_size=50'),
    enabled,
  })
}

export function useModerate() {
  return useCommunityMutation(
    ({ kind, id, ...body }: { kind: ContentKind; id: number; action: string; reason: string }) =>
      api.post<{ item: QueueItem }>(`/community/moderation/${kind}/${id}/`, body),
  )
}
