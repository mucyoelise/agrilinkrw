import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useLocation } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadError } from '@/components/ui/states'
import { SubmitButton } from '@/components/ui/submit-button'
import {
  meKey,
  PLATFORM_ROLES,
  useMyRoleRequests,
  useRequestRole,
  type CurrentUser,
  type PlatformRole,
} from '@/features/auth/api'
import { toFormErrors } from '@/lib/errors'

/** The roles I have, and asking for one more. Roles can't be changed or removed here. */
export function RolesCard({ user }: { user: CurrentUser }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const requests = useMyRoleRequests()
  const ask = useRequestRole()
  const [role, setRole] = useState<PlatformRole | ''>('')
  const [reason, setReason] = useState('')
  const [tried, setTried] = useState(false)
  const errors = toFormErrors(ask.error, t)
  const label = (value: PlatformRole) => t(`roles.${value}.label`)

  // Newest request per role; an old rejection no longer matters once a newer request exists.
  const latest = PLATFORM_ROLES.filter((value) => !user.roles.includes(value)).flatMap(
    (value) => requests.data?.find((request) => request.role === value) ?? [],
  )
  const waiting = latest.filter((request) => request.status === 'pending')
  const rejected = latest.filter((request) => request.status === 'rejected')
  const available = PLATFORM_ROLES.filter(
    (value) => !user.roles.includes(value) && !waiting.some((request) => request.role === value),
  )

  // An approval since the last visit: refresh my roles and portals.
  const approved = latest.some((request) => request.status === 'approved')
  const loadedAt = requests.dataUpdatedAt
  useEffect(() => {
    if (approved) void queryClient.invalidateQueries({ queryKey: meKey })
  }, [approved, loadedAt, queryClient])

  // Links such as "Ask for this role" point here; the router doesn't scroll to anchors itself.
  const { hash } = useLocation()
  const card = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (hash === '#roles') card.current?.scrollIntoView?.()
  }, [hash])

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    setTried(true)
    if (!role) return
    ask.mutate(
      { role, reason: reason.trim() },
      {
        onSuccess: () => {
          setRole('')
          setReason('')
          setTried(false)
        },
      },
    )
  }

  return (
    <Card ref={card} id="roles" aria-labelledby="roles-title" className="scroll-mt-6">
      <CardHeader>
        <CardTitle id="roles-title">{t('roleRequests.title')}</CardTitle>
        <CardDescription>{t('roleRequests.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {user.roles.length > 0 ? (
          <ul aria-label={t('roleRequests.title')} className="flex flex-wrap gap-2">
            {user.roles.map((value) => (
              <li key={value}>
                <Badge variant="success">{label(value)}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">{t('roleRequests.none')}</p>
        )}
        {requests.isError && <LoadError onRetry={() => void requests.refetch()} />}
        {waiting.map((request) => (
          <Alert key={request.id} variant="info">
            {t('roleRequests.waiting', { role: label(request.role) })}
          </Alert>
        ))}
        {rejected.map((request) => (
          <Alert key={request.id} variant="error">
            {t('roleRequests.rejected', { role: label(request.role) })}
            {request.decision_note && (
              <span className="block break-words">
                {t('roleRequests.note', { note: request.decision_note })}
              </span>
            )}
          </Alert>
        ))}
        {requests.data && available.length > 0 && (
          <form onSubmit={onSubmit} noValidate className="space-y-4 border-t pt-4">
            {errors.form && <Alert variant="error">{errors.form}</Alert>}
            <Field
              label={t('roleRequests.role')}
              error={tried && !role ? t('errors.required') : errors.fields.role}
            >
              <Select value={role} onChange={(e) => setRole(e.target.value as PlatformRole | '')}>
                <option value="">{t('common.choose')}</option>
                {available.map((value) => (
                  <option key={value} value={value}>
                    {label(value)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label={t('roleRequests.reason')}
              optional={t('common.optional')}
              hint={t('roleRequests.reasonHint')}
              error={errors.fields.reason}
            >
              <Textarea
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </Field>
            <SubmitButton pending={ask.isPending} pendingLabel={t('common.saving')}>
              {t('roleRequests.submit')}
            </SubmitButton>
          </form>
        )}
      </CardContent>
    </Card>
  )
}
