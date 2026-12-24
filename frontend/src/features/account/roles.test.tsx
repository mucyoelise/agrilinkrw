import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import type { CurrentUser, RoleRequest } from '@/features/auth/api'
import type { AdminRoleRequest } from '@/features/monitoring/api'
import { makeFarm, makeUser } from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

const request = (overrides: Partial<RoleRequest> = {}): RoleRequest => ({
  id: 3,
  role: 'transporter',
  reason: '',
  status: 'pending',
  decision_note: '',
  created_at: '2026-12-24T08:00:00Z',
  decided_at: null,
  ...overrides,
})

const world = (user: Partial<CurrentUser> = {}, extra: Routes = {}): Routes => ({
  'GET /auth/me/': [200, makeUser({ portals: ['user'], ...user })],
  'GET /auth/me/role-requests/': [200, []],
  'GET /farms/': [200, paginated([])],
  'GET /locations/': [200, []],
  ...extra,
})

describe('my roles', () => {
  it('offers only roles I do not have, as a request', async () => {
    const user = userEvent.setup()
    let requests: RoleRequest[] = []
    const { calls } = mockApi(
      world(
        {},
        {
          'GET /auth/me/role-requests/': () => [200, requests],
          'POST /auth/me/role-requests/': () => {
            requests = [request()]
            return [201, requests[0]]
          },
          'PATCH /auth/me/': [200, makeUser()],
        },
      ),
    )
    renderRoute('/account')

    const card = await screen.findByRole('region', { name: 'Your roles' })
    expect(within(card).getByRole('list')).toHaveTextContent('Farmer')
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    const select = await within(card).findByLabelText('Ask for another role')
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Choose…', 'Buyer', 'Supplier', 'Transport company'])

    await user.selectOptions(select, 'Transport company')
    await user.type(within(card).getByLabelText(/Why do you need it/), 'New truck')
    await user.click(within(card).getByRole('button', { name: 'Send request' }))
    expect(await within(card).findByText(/Transport company role is waiting/)).toBeInTheDocument()
    expect(
      within(card).queryByRole('option', { name: 'Transport company' }),
    ).not.toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      role: 'transporter',
      reason: 'New truck',
    })

    // Saving the profile doesn't send roles at all.
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true))
    expect(calls.find((c) => c.method === 'PATCH')!.body).not.toHaveProperty('roles')
  })

  it('shows a rejection with its note and lets me ask again', async () => {
    mockApi(
      world(
        {},
        {
          'GET /auth/me/role-requests/': [
            200,
            [request({ status: 'rejected', decision_note: 'Send papers' })],
          ],
        },
      ),
    )
    renderRoute('/account')
    expect(await screen.findByText(/Send papers/)).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Transport company' })).toBeInTheDocument()
  })
})

describe('forms that need a role', () => {
  it.each([
    ['/farms/new', /need the Farmer role/, {}],
    [
      '/market/selling',
      /need the Farmer or Supplier role/,
      { 'GET /marketplace/me/profile/': 404 },
    ],
    [
      '/transport/provider',
      /need the Transport company role/,
      { 'GET /transport/me/provider/': 404 },
    ],
  ])('%s explains how to ask instead of showing the form', async (path, text, missing) => {
    const notFound = Object.fromEntries(Object.keys(missing).map((key) => [key, [404, {}]]))
    mockApi(world({ roles: ['buyer'] }, notFound as Routes))
    renderRoute(path)
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ask for this role' })).toHaveAttribute(
      'href',
      '/account#roles',
    )
    expect(within(screen.getByRole('main')).queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('still lets a farm owner without the role add a farm', async () => {
    mockApi(world({ roles: [] }, { 'GET /farms/': [200, paginated([makeFarm()])] }))
    renderRoute('/farms/new')
    expect(await screen.findByLabelText(/^Farm name/)).toBeInTheDocument()
  })
})

describe('role requests in the admin portal', () => {
  it('approves one and says the other roles stay', async () => {
    const user = userEvent.setup()
    const item: AdminRoleRequest = {
      ...request({ reason: 'New truck' }),
      person: {
        full_name: 'Eric Mugisha',
        email: 'eric@example.com',
        email_verified: true,
        phone_number: '',
      },
      current_roles: ['farmer'],
      decided_by: null,
    }
    let waiting = [item]
    const { calls } = mockApi({
      'GET /auth/me/': [200, makeUser({ is_system_admin: true, portals: ['system'] })],
      'GET /monitoring/role-requests/': () => [200, paginated(waiting)],
      'POST /monitoring/role-requests/3/decision/': () => {
        waiting = []
        return [200, { detail: 'Role added.' }]
      },
    })
    renderRoute('/system/registrations?kind=roles')

    expect(await screen.findByText('Now: Farmer')).toBeInTheDocument()
    await user.click(
      screen.getByRole('button', { name: 'Approve Transport company for Eric Mugisha' }),
    )
    await user.click(screen.getByRole('button', { name: 'Add the role' }))
    expect(
      await screen.findByText('Eric Mugisha now also has the Transport company role.'),
    ).toBeVisible()
    expect(await screen.findByText('No one is asking for another role.')).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({ decision: 'approve', note: '' })
  })
})
