import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'

import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { LoadingState } from '@/components/ui/loading'
import { SubmitButton } from '@/components/ui/submit-button'
import { useCurrentUser } from '@/features/auth/api'
import { toFormErrors } from '@/lib/errors'

import {
  canManageRole,
  FARM_ROLES,
  useAddMember,
  useChangeMemberRole,
  useMembers,
  useRemoveMember,
  type Farm,
  type FarmRole,
  type Membership,
} from './api'
import { setLastFarmId } from './lastFarm'

export function MembersSection({ farm }: { farm: Farm }) {
  const { t } = useTranslation()
  const members = useMembers(farm.id)
  const { data: me } = useCurrentUser()
  const change = useChangeMemberRole(farm.id)
  const remove = useRemoveMember(farm.id)
  const navigate = useNavigate()
  const actionError = toFormErrors(change.error ?? remove.error, t)
  const addableRoles = FARM_ROLES.filter((role) => canManageRole(farm.my_role, role))
  const ownerCount = members.data?.results.filter((m) => m.role === 'owner').length ?? 0

  function onRemove(member: Membership) {
    const isSelf = member.user.id === me?.id
    const message = isSelf
      ? t('members.confirmLeave', { farm: farm.name })
      : t('members.confirmRemove', { name: member.user.full_name || member.user.email })
    if (!window.confirm(message)) return
    change.reset()
    remove.mutate(member.id, {
      onSuccess: () => {
        if (isSelf) {
          setLastFarmId(null)
          navigate('/farms', { replace: true })
        }
      },
    })
  }

  return (
    <Card aria-labelledby="members-title">
      <CardHeader>
        <CardTitle id="members-title">{t('members.title')}</CardTitle>
        <CardDescription>{t('members.description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {members.isPending && <LoadingState shape="lines" label={t('common.loading')} />}
        {members.isError && <Alert variant="error">{t('errors.loadFailed')}</Alert>}
        {(change.isError || remove.isError) && (
          <Alert variant="error">{actionError.form ?? Object.values(actionError.fields)[0]}</Alert>
        )}

        {members.data && (
          <ul className="divide-y rounded-md border">
            {members.data.results.map((member) => {
              const isSelf = member.user.id === me?.id
              // The last owner can neither leave nor be removed (enforced by the API).
              const soleOwner = member.role === 'owner' && ownerCount === 1
              const canRemove = !soleOwner && (isSelf || canManageRole(farm.my_role, member.role))
              return (
                <li key={member.id} className="flex flex-wrap items-center gap-3 p-3">
                  <div className="min-w-0 basis-full sm:flex-1 sm:basis-auto">
                    <p className="truncate font-medium">
                      {member.user.full_name || member.user.email}
                      {isSelf && (
                        <span className="text-muted-foreground font-normal">
                          {' '}
                          ({t('members.you')})
                        </span>
                      )}
                    </p>
                    <p className="text-muted-foreground truncate text-xs">{member.user.email}</p>
                  </div>
                  {farm.my_role === 'owner' ? (
                    <label className="sr-only" htmlFor={`role-${member.id}`}>
                      {t('members.roleFor', { name: member.user.full_name || member.user.email })}
                    </label>
                  ) : null}
                  {farm.my_role === 'owner' ? (
                    <Select
                      id={`role-${member.id}`}
                      className="w-36"
                      value={member.role}
                      disabled={change.isPending}
                      onChange={(e) => {
                        remove.reset()
                        change.mutate({ id: member.id, role: e.target.value as FarmRole })
                      }}
                    >
                      {FARM_ROLES.map((role) => (
                        <option key={role} value={role}>
                          {t(`farmRoles.${role}`)}
                        </option>
                      ))}
                    </Select>
                  ) : (
                    <Badge variant="outline">{t(`farmRoles.${member.role}`)}</Badge>
                  )}
                  {canRemove && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={remove.isPending}
                      onClick={() => onRemove(member)}
                    >
                      {isSelf ? t('members.leave') : t('members.remove')}
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        {addableRoles.length > 0 && <AddMemberForm farmId={farm.id} roles={addableRoles} />}
      </CardContent>
    </Card>
  )
}

function AddMemberForm({ farmId, roles }: { farmId: number; roles: FarmRole[] }) {
  const { t } = useTranslation()
  const add = useAddMember(farmId)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<FarmRole>(roles.includes('worker') ? 'worker' : roles[0])
  const errors = toFormErrors(add.error, t)

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    add.mutate({ email: email.trim(), role }, { onSuccess: () => setEmail('') })
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-3 border-t pt-4">
      <h3 className="font-medium">{t('members.add.title')}</h3>
      <p className="text-muted-foreground text-xs">{t('members.add.hint')}</p>
      {errors.form && <Alert variant="error">{errors.form}</Alert>}
      {add.isSuccess && <Alert variant="success">{t('members.add.done')}</Alert>}
      <div className="grid gap-3 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
        <Field label={t('fields.email')} error={errors.fields.email}>
          <Input
            type="email"
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value)
              if (add.isSuccess) add.reset()
            }}
          />
        </Field>
        <Field label={t('members.role')} error={errors.fields.role}>
          <Select value={role} onChange={(e) => setRole(e.target.value as FarmRole)}>
            {roles.map((r) => (
              <option key={r} value={r}>
                {t(`farmRoles.${r}`)}
              </option>
            ))}
          </Select>
        </Field>
        <SubmitButton pending={add.isPending} pendingLabel={t('common.saving')}>
          {t('members.add.submit')}
        </SubmitButton>
      </div>
    </form>
  )
}
