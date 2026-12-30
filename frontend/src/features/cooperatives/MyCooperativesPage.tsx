import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { buttonVariants } from '@/components/ui/button-variants'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { LoadingState } from '@/components/ui/loading'
import { EmptyState, LoadError, Pager } from '@/components/ui/states'
import { useCurrentUser } from '@/features/auth/api'
import { DistrictSelect } from '@/features/transport/parts'
import { serverName } from '@/i18n/serverNames'
import { toFormErrors } from '@/lib/errors'

import {
  useCooperatives,
  useJoin,
  useLeave,
  useMyCooperatives,
  type Cooperative,
  type MyMembership,
} from './api'

/** My cooperatives, my requests and applications, and the search for others to join. */
export function MyCooperativesPage() {
  const { t } = useTranslation()
  const mine = useMyCooperatives()
  const { memberships = [], applications = [] } = mine.data ?? {}
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{t('coop.mine.title')}</h1>
          <p className="text-muted-foreground mt-1 text-sm">{t('coop.mine.description')}</p>
        </div>
        {!applications.some((a) => a.status === 'pending') && (
          <Link to="/cooperatives/new" className={buttonVariants({ variant: 'outline' })}>
            {t('coop.apply.title')}
          </Link>
        )}
      </div>
      {mine.isPending && <LoadingState label={t('common.loading')} />}
      {mine.isError && <LoadError onRetry={() => void mine.refetch()} />}
      {applications.map((application) => (
        <Alert key={application.id} variant={application.status === 'pending' ? 'info' : 'error'}>
          {t(`coop.application.${application.status}`, { name: application.name })}
          {application.decision_note && (
            <span className="block break-words">
              {t('coop.application.note', { note: application.decision_note })}
            </span>
          )}
        </Alert>
      ))}
      {mine.data && memberships.length === 0 && (
        <EmptyState title={t('coop.mine.emptyTitle')} body={t('coop.mine.emptyBody')} />
      )}
      {memberships.length > 0 && (
        <ul className="bg-card divide-y rounded-lg border shadow-sm">
          {memberships.map((membership) => (
            <MembershipRow key={membership.cooperative_id} membership={membership} />
          ))}
        </ul>
      )}
      <FindCooperatives />
    </div>
  )
}

function MembershipRow({ membership }: { membership: MyMembership }) {
  const { t } = useTranslation()
  const leave = useLeave()
  const { cooperative_id: id, name, status, role, suspended } = membership
  const open = status === 'active' && !suspended

  function onLeave() {
    const key = status === 'pending' ? 'confirmWithdraw' : 'confirmLeave'
    if (window.confirm(t(`coop.mine.${key}`, { name }))) leave.mutate(id)
  }

  return (
    <li className="space-y-2 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="text-base font-bold break-words">
            {open ? (
              <Link
                to={`/cooperatives/${id}`}
                className="text-primary underline underline-offset-4 hover:decoration-2"
              >
                {name}
              </Link>
            ) : (
              name
            )}
          </h2>
          <p className="text-muted-foreground">{membership.district}</p>
        </div>
        {suspended ? (
          <Badge variant="destructive">{t('coop.suspended')}</Badge>
        ) : (
          <Badge
            variant={
              status === 'active' ? 'success' : status === 'pending' ? 'warning' : 'destructive'
            }
          >
            {t(status === 'active' ? `coop.roles.${role}` : `coop.status.${status}`)}
          </Badge>
        )}
        {open && role === 'manager' && (
          <Link
            to={`/coop?coop=${id}`}
            aria-label={t('coop.mine.manageName', { name })}
            className={buttonVariants({ size: 'sm' })}
          >
            {t('coop.mine.manage')}
          </Link>
        )}
        {status !== 'rejected' && !suspended && (
          <Button
            variant="outline"
            size="sm"
            disabled={leave.isPending}
            aria-label={t(`coop.mine.${status === 'pending' ? 'withdraw' : 'leave'}Name`, { name })}
            onClick={onLeave}
          >
            {t(`coop.mine.${status === 'pending' ? 'withdraw' : 'leave'}`)}
          </Button>
        )}
      </div>
      {leave.isError && <Alert variant="error">{toFormErrors(leave.error, t).form}</Alert>}
    </li>
  )
}

function FindCooperatives() {
  const { t } = useTranslation()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('q') ?? '')
  const [district, setDistrict] = useState<number | null>(null)
  const [page, setPage] = useState(1)
  const search = params.get('q') ?? ''
  const found = useCooperatives({ district, q: search, page })

  function onSearch(event: FormEvent) {
    event.preventDefault()
    setPage(1)
    setParams(q.trim() ? { q: q.trim() } : {}, { replace: true })
  }

  return (
    <section aria-labelledby="find-title" className="space-y-4">
      <h2 id="find-title" className="text-lg font-bold">
        {t('coop.find.title')}
      </h2>
      <form
        role="search"
        onSubmit={onSearch}
        className="bg-card space-y-4 rounded-lg border p-4 shadow-sm"
      >
        <DistrictSelect
          label={t('coop.find.where')}
          value={district}
          onChange={(value) => {
            setDistrict(value)
            setPage(1)
          }}
        />
        <div className="flex flex-wrap items-end gap-3">
          <Field label={t('coop.find.name')} className="flex-1 basis-56">
            <Input type="search" maxLength={100} value={q} onChange={(e) => setQ(e.target.value)} />
          </Field>
          <Button type="submit">{t('market.search.submit')}</Button>
        </div>
      </form>
      {found.isPending && <LoadingState label={t('common.loading')} />}
      {found.isError && <LoadError onRetry={() => void found.refetch()} />}
      {found.data?.count === 0 && (
        <p className="text-muted-foreground text-sm">{t('coop.find.empty')}</p>
      )}
      {found.data && found.data.count > 0 && (
        <>
          <ul className="bg-card divide-y rounded-lg border shadow-sm">
            {found.data.results.map((cooperative) => (
              <FoundRow key={cooperative.id} cooperative={cooperative} />
            ))}
          </ul>
          <Pager page={page} count={found.data.count} pageSize={20} onPage={setPage} />
        </>
      )}
    </section>
  )
}

function FoundRow({ cooperative }: { cooperative: Cooperative }) {
  const { t } = useTranslation()
  const { data: user } = useCurrentUser()
  const join = useJoin(cooperative.id)
  const [open, setOpen] = useState(false)
  const [district, setDistrict] = useState<number | null>(null)
  const [missing, setMissing] = useState(false)
  const errors = toFormErrors(join.error, t)
  const { name } = cooperative

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    setMissing(!district)
    if (district) join.mutate(district, { onSuccess: () => setOpen(false) })
  }

  return (
    <li className="space-y-3 p-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <h3 className="text-base font-bold break-words">{name}</h3>
          <p className="text-muted-foreground">
            {cooperative.district.name}, {serverName(cooperative.district.province)}
          </p>
          {cooperative.description && (
            <p className="mt-1 max-w-prose break-words">{cooperative.description}</p>
          )}
        </div>
        {cooperative.my_status ? (
          <Badge variant={cooperative.my_status === 'active' ? 'success' : 'warning'}>
            {t(cooperative.my_status === 'active' ? 'coop.roles.member' : 'coop.status.pending')}
          </Badge>
        ) : (
          !open && (
            <Button
              variant="outline"
              aria-label={t('coop.join.actionName', { name })}
              onClick={() => setOpen(true)}
            >
              {t('coop.join.action')}
            </Button>
          )
        )}
      </div>
      {open && !cooperative.my_status && (
        <form onSubmit={onSubmit} noValidate className="max-w-xl space-y-3 rounded-md border p-3">
          {errors.form && <Alert variant="error">{errors.form}</Alert>}
          <DistrictSelect
            label={t('coop.join.district')}
            value={district}
            onChange={setDistrict}
            error={missing && !district ? t('errors.required') : errors.fields.district}
          />
          <p>{t('coop.join.privacy')}</p>
          {user && !user.phone_number && (
            <p className="text-muted-foreground">{t('coop.join.noPhone')}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={join.isPending}>
              {t('coop.join.submit')}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              {t('common.cancel')}
            </Button>
          </div>
        </form>
      )}
    </li>
  )
}
