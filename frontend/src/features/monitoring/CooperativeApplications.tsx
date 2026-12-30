import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { LoadingState } from '@/components/ui/loading'
import { LoadError, Pager } from '@/components/ui/states'
import { serverName } from '@/i18n/serverNames'
import { formatKigaliDateTime } from '@/lib/format'

import {
  useAdminCooperatives,
  useDecideCooperative,
  type AdminCooperative,
  type ApprovalStatus,
} from './api'
import { DecisionForm, type Decision } from './DecisionForm'
import { FilterSelect } from './SearchForm'

const STATUSES = ['pending', 'approved', 'rejected'] as const
const VARIANT = { pending: 'warning', approved: 'success', rejected: 'destructive' } as const

/** Applications to register a cooperative, inside the Registrations page. */
export function CooperativeApplications() {
  const { t } = useTranslation()
  const [status, setStatus] = useState<ApprovalStatus | ''>('pending')
  const [page, setPage] = useState(1)
  const [message, setMessage] = useState('')
  const list = useAdminCooperatives({ status, page })
  return (
    <div className="space-y-4">
      <p className="text-muted-foreground text-sm">{t('system.cooperatives.description')}</p>
      <FilterSelect
        label={t('system.cooperatives.status')}
        value={status}
        options={STATUSES.map((value) => [value, t(`system.status.${value}`)])}
        onChange={(value) => {
          setStatus(value as ApprovalStatus | '')
          setPage(1)
          setMessage('')
        }}
      />
      {message && <Alert variant="success">{message}</Alert>}
      {list.isPending && <LoadingState label={t('common.loading')} />}
      {list.isError && <LoadError onRetry={() => void list.refetch()} />}
      {list.data?.count === 0 && (
        <p className="bg-card text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">
          {t(`system.cooperatives.${status === 'pending' ? 'empty' : 'none'}`)}
        </p>
      )}
      {list.data && list.data.count > 0 && (
        <>
          <ul className="bg-card divide-y rounded-lg border shadow-sm">
            {list.data.results.map((item) => (
              <ApplicationRow
                key={item.id}
                item={item}
                onDone={(text) => {
                  setPage(1)
                  setMessage(text)
                }}
              />
            ))}
          </ul>
          <Pager page={page} count={list.data.count} pageSize={20} onPage={setPage} />
        </>
      )}
    </div>
  )
}

function ApplicationRow({
  item,
  onDone,
}: {
  item: AdminCooperative
  onDone: (message: string) => void
}) {
  const { t, i18n } = useTranslation()
  const decide = useDecideCooperative()
  const [decision, setDecision] = useState<Decision | null>(null)
  const { name, applicant } = item

  return (
    <li className="space-y-3 p-4 text-sm">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1 basis-64 space-y-1">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-bold break-words">
            {name}
            <Badge variant={VARIANT[item.status]}>{t(`system.status.${item.status}`)}</Badge>
            {item.suspended && <Badge variant="destructive">{t('coop.suspended')}</Badge>}
          </h2>
          <p className="break-words">
            {[item.address, item.district, item.province && serverName(item.province)]
              .filter(Boolean)
              .join(', ')}
          </p>
          {item.registration_number && (
            <p>{t('system.cooperatives.number', { number: item.registration_number })}</p>
          )}
          {item.description && (
            <p className="text-muted-foreground max-w-prose break-words">{item.description}</p>
          )}
          {applicant && (
            <p className="break-words">
              {t('system.cooperatives.applicant', {
                name: applicant.full_name || applicant.email,
              })}{' '}
              · {applicant.email}
              {applicant.phone_number && ` · ${applicant.phone_number}`}
            </p>
          )}
          <p className="text-muted-foreground text-xs">
            {t('system.cooperatives.applied', {
              date: formatKigaliDateTime(item.created_at, i18n.language),
            })}
            {item.decided_at &&
              ` · ${t('system.cooperatives.decided', {
                name: item.decided_by ?? t('system.reviews.unknown'),
                date: formatKigaliDateTime(item.decided_at, i18n.language),
              })}`}
          </p>
          {item.decision_note && <p className="break-words">{item.decision_note}</p>}
        </div>
        {item.status === 'pending' && !decision && (
          <div className="flex gap-2">
            {(['approve', 'reject'] as const).map((value) => (
              <Button
                key={value}
                variant={value === 'approve' ? 'default' : 'outline'}
                aria-label={t(`system.registrations.${value}Name`, { name })}
                onClick={() => {
                  decide.reset()
                  setDecision(value)
                }}
              >
                {t(`system.registrations.${value}`)}
              </Button>
            ))}
          </div>
        )}
      </div>
      {item.status === 'pending' && decision && (
        <DecisionForm
          decision={decision}
          confirmLabel={t(`system.cooperatives.confirm.${decision}`)}
          error={decide.error}
          pending={decide.isPending}
          onCancel={() => setDecision(null)}
          onSubmit={(note) =>
            decide.mutate(
              { id: item.id, decision, note },
              { onSuccess: () => onDone(t(`system.cooperatives.done.${decision}`, { name })) },
            )
          }
        />
      )}
    </li>
  )
}
