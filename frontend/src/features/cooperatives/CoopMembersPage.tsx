import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { LoadingState } from '@/components/ui/spinner'
import { EmptyState, LoadError, Pager } from '@/components/ui/states'
import { SearchForm } from '@/features/monitoring/SearchForm'
import { toFormErrors } from '@/lib/errors'
import { formatKigaliDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  useChangeRole,
  useCoopMembers,
  useDecideRequest,
  useRemoveCoopMember,
  type CoopMember,
} from './api'
import { useCoopId } from './coopContext'

const TABS = ['active', 'pending'] as const

export function CoopMembersPage() {
  const { t, i18n } = useTranslation()
  const id = useCoopId()
  const [params, setParams] = useSearchParams()
  const status = params.get('status') === 'pending' ? 'pending' : 'active'
  const q = params.get('q') ?? ''
  const page = Math.max(1, Number(params.get('page')) || 1)
  const members = useCoopMembers(id, { status, q, page })
  const decide = useDecideRequest(id)
  const change = useChangeRole(id)
  const remove = useRemoveCoopMember(id)
  const actions = [decide, change, remove]
  const failed = actions.find((action) => action.isError)
  const busy = actions.some((action) => action.isPending)

  function update(next: Record<string, string>) {
    const merged = new URLSearchParams(params)
    merged.delete('page')
    for (const [key, value] of Object.entries(next)) {
      if (value) merged.set(key, value)
      else merged.delete(key)
    }
    setParams(merged, { replace: true })
  }

  /** One message at a time: forget the previous result before a new action. */
  function run(action: () => void) {
    actions.forEach((a) => a.reset())
    action()
  }

  const nameOf = (member: CoopMember) => member.name || t('coop.members.noName')

  function onRemove(member: CoopMember) {
    if (window.confirm(t('coop.members.confirmRemove', { name: nameOf(member) }))) {
      run(() => remove.mutate(member.id))
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t('coop.members.title')}</h1>
        <p className="text-muted-foreground mt-1 text-sm">{t('coop.portal.privacy')}</p>
      </div>
      <div className="bg-muted flex w-fit rounded-md p-1">
        {TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            aria-pressed={status === tab}
            className={cn(
              'min-h-9 rounded-sm px-3 text-sm font-medium',
              status === tab ? 'bg-card shadow-xs' : 'text-muted-foreground',
            )}
            onClick={() => run(() => update({ status: tab === 'active' ? '' : tab }))}
          >
            {t(tab === 'active' ? 'coop.members.title' : 'coop.members.requests')}
          </button>
        ))}
      </div>
      <SearchForm
        initial={q}
        label={t('coop.members.search')}
        onSearch={(value) => update({ q: value })}
      />
      {failed && <Alert variant="error">{toFormErrors(failed.error, t).form}</Alert>}
      {members.isPending && <LoadingState label={t('common.loading')} />}
      {members.isError && <LoadError onRetry={() => void members.refetch()} />}
      {members.data?.count === 0 && (
        <EmptyState
          title={t(
            q
              ? 'coop.members.noMatch'
              : status === 'pending'
                ? 'coop.members.noRequests'
                : 'coop.members.none',
          )}
        />
      )}
      {members.data && members.data.count > 0 && (
        <>
          <ul className="bg-card divide-y rounded-lg border shadow-sm">
            {members.data.results.map((member) => {
              const name = nameOf(member)
              const nextRole = member.role === 'manager' ? 'member' : 'manager'
              return (
                <li key={member.id} className="flex flex-wrap items-center gap-3 p-4 text-sm">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="flex flex-wrap items-center gap-2 text-base font-bold break-words">
                      {name}
                      {member.role === 'manager' && (
                        <Badge variant="success">{t('coop.roles.manager')}</Badge>
                      )}
                      {member.is_me && <Badge variant="outline">{t('coop.members.you')}</Badge>}
                    </p>
                    <p>
                      {member.phone_number || t('coop.members.noPhone')} · {member.district}
                    </p>
                    {status === 'pending' && (
                      <p className="text-muted-foreground text-xs">
                        {t('coop.members.asked', {
                          date: formatKigaliDateTime(member.requested_at, i18n.language),
                        })}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {status === 'pending' ? (
                      (['approve', 'reject'] as const).map((decision) => (
                        <Button
                          key={decision}
                          size="sm"
                          variant={decision === 'approve' ? 'default' : 'outline'}
                          disabled={busy}
                          aria-label={t(`coop.members.${decision}Name`, { name })}
                          onClick={() => run(() => decide.mutate({ member: member.id, decision }))}
                        >
                          {t(`coop.members.${decision}`)}
                        </Button>
                      ))
                    ) : (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          aria-label={t(`coop.members.make.${nextRole}Name`, { name })}
                          onClick={() =>
                            run(() => change.mutate({ member: member.id, role: nextRole }))
                          }
                        >
                          {t(`coop.members.make.${nextRole}`)}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          aria-label={t('coop.members.removeName', { name })}
                          onClick={() => onRemove(member)}
                        >
                          {t('coop.members.remove')}
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
          <Pager
            page={page}
            count={members.data.count}
            pageSize={20}
            onPage={(next) => update({ page: String(next) })}
          />
        </>
      )}
    </div>
  )
}
