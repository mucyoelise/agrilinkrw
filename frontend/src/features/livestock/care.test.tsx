import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { TODAY, makeAnimal, makeBatch, makeDashboard, makeFarm, makeUser } from '@/test/fixtures'
import type { Reminder } from '@/features/livestock/care'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

function farmRoutes(role: 'owner' | 'worker' = 'owner'): Routes {
  const farm = makeFarm({ my_role: role, farm_type: 'livestock' })
  return {
    'GET /auth/me/': [200, makeUser({ id: 1 })],
    'GET /farms/?page_size=100': [200, paginated([farm])],
    'GET /farms/10/': [200, farm],
  }
}

const emptyCareSummary = {
  date_from: '2026-10-23',
  date_to: TODAY,
  production: [],
  feed: [],
  health_events: 0,
  costs: null,
}

const animalRoutes = (
  role: 'owner' | 'worker' = 'owner',
  sex: 'female' | 'male' = 'female',
): Routes => ({
  ...farmRoutes(role),
  'GET /farms/10/animals/21/': [200, makeAnimal({ sex })],
  'GET /farms/10/animals/21/movements/?page_size=100': [200, paginated([makeAnimal().arrival])],
  'GET /farms/10/care-summary/?animal=21': [200, emptyCareSummary],
  'GET /farms/10/health-records/?animal=21&page_size=100': [200, paginated([])],
  'GET /farms/10/breeding-records/?animal=21&page_size=100': [200, paginated([])],
  'GET /farms/10/animals/?status=all&sex=male&species=1&page_size=100': [200, paginated([])],
})

describe('animal care', () => {
  it('records a vaccination with a next-due date and a cost', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...animalRoutes(),
      'POST /farms/10/health-records/': (body) => [201, { id: 1, ...(body as object) }],
    })
    renderRoute('/farms/10/livestock/animals/21')

    const form = await screen.findByRole('form', { name: 'Record a health event' })
    await user.selectOptions(within(form).getByLabelText('Type'), 'vaccination')
    await user.type(
      within(form).getByLabelText('Vaccine, medicine or condition'),
      'Lumpy skin vaccine',
    )
    await user.clear(within(form).getByLabelText('Date'))
    await user.type(within(form).getByLabelText('Date'), '2026-11-11')
    await user.type(within(form).getByLabelText(/^Next due/), '2027-11-11')
    await user.type(within(form).getByLabelText(/^Cost \(RWF\)/), '5,000')
    await user.click(within(form).getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true))
    expect(calls.find((c) => c.method === 'POST')!.body).toEqual({
      animal: 21,
      date: '2026-11-11',
      kind: 'vaccination',
      title: 'Lumpy skin vaccine',
      given_by: '',
      next_due_date: '2027-11-11',
      cost_rwf: '5000',
    })
  })

  it('gives workers no cost fields and offers breeding only for females', async () => {
    const user = userEvent.setup()
    mockApi({
      ...animalRoutes('worker', 'male'),
      'GET /farms/10/feeding-records/?animal=21&page_size=100': [200, paginated([])],
    })
    renderRoute('/farms/10/livestock/animals/21')

    const tabs = await screen.findByRole('tablist', { name: 'Care records' })
    expect(
      within(tabs)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['Health', 'Feeding', 'Production'])
    expect(screen.queryByLabelText(/^Cost/)).not.toBeInTheDocument()
    await user.click(within(tabs).getByRole('tab', { name: 'Feeding' }))
    expect(await screen.findByRole('form', { name: 'Record feeding' })).toBeInTheDocument()
    expect(screen.queryByLabelText(/^Cost/)).not.toBeInTheDocument()
  })

  it('records mating and then the birth outcome', async () => {
    const user = userEvent.setup()
    const pending = {
      id: 7,
      animal: { id: 21, tag: '015', name: 'Gatare' },
      target: { kind: 'animal', id: 21, label: 'Cattle #015' },
      date: '2026-02-01',
      method: 'ai',
      sire: null,
      sire_details: 'F-22',
      expected_birth_date: '2026-11-11',
      outcome: 'pending',
      outcome_date: null,
      offspring_count: null,
      notes: '',
      created_by: { id: 1, full_name: 'Aline Uwase' },
      created_at: '2026-02-01T08:00:00Z',
    }
    const { calls } = mockApi({
      ...animalRoutes(),
      'GET /farms/10/breeding-records/?animal=21&page_size=100': [200, paginated([pending])],
      'PATCH /farms/10/breeding-records/7/': (body) => [200, { ...pending, ...(body as object) }],
    })
    renderRoute('/farms/10/livestock/animals/21')

    await user.click(await screen.findByRole('tab', { name: 'Breeding' }))
    expect(await screen.findByText(/Expected birth 11 Nov 2026/)).toBeInTheDocument()
    const outcome = screen.getByRole('form', { name: 'Record the outcome' })
    await user.click(within(outcome).getByRole('button', { name: 'Save outcome' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true))
    expect(calls.find((c) => c.method === 'PATCH')!.body).toMatchObject({
      outcome: 'born',
      offspring_count: 1,
    })
  })
})

describe('batch care', () => {
  it('shows egg production and feed costs, and limits units to the product', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...farmRoutes(),
      'GET /farms/10/batches/41/': [200, makeBatch({ current_count: 197 })],
      'GET /farms/10/batches/41/movements/?page_size=100': [200, paginated([])],
      'GET /farms/10/care-summary/?batch=41': [
        200,
        {
          ...emptyCareSummary,
          production: [{ product: 'eggs', unit: 'egg', quantity: '332' }],
          feed: [{ feed: 'Layers mash', unit: 'bag', quantity: '2' }],
          costs: { currency: 'RWF', feed: '56500.50', health: '0.00', total: '56500.50' },
        },
      ],
      'GET /farms/10/health-records/?batch=41&page_size=100': [200, paginated([])],
      'GET /farms/10/production-records/?batch=41&page_size=100': [200, paginated([])],
      'POST /farms/10/production-records/': (body) => [201, { id: 1, ...(body as object) }],
    })
    renderRoute('/farms/10/livestock/batches/41')

    const totals = await screen.findByRole('region', { name: 'Last 30 days' })
    expect(within(totals).getByText('Eggs: 332 eggs')).toBeInTheDocument()
    expect(within(totals).getByText('Layers mash: 2 bags')).toBeInTheDocument()
    expect(within(totals).getByText(/Feed RWF\s56,500\.50/)).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Production' }))
    const form = await screen.findByRole('form', { name: 'Record production' })
    const unitOptions = within(within(form).getByLabelText('Unit')).getAllByRole('option')
    expect(unitOptions.map((o) => o.textContent)).toEqual(['eggs', 'trays (30 eggs)'])
    await user.type(within(form).getByLabelText('Quantity'), '172')
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true))
    expect(calls.find((c) => c.method === 'POST')!.body).toMatchObject({
      batch: 41,
      product: 'eggs',
      quantity: '172',
      unit: 'egg',
    })
  })
})

const reminder: Reminder = {
  type: 'health',
  record_id: 3,
  due_date: TODAY,
  kind: 'vaccination',
  title: 'Lumpy skin vaccine',
  target: { kind: 'animal', id: 21, label: 'Cattle #015' },
  overdue: false,
}

describe('care reminders', () => {
  it('lists upcoming care on the livestock page and dismisses it', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...farmRoutes(),
      'GET /farms/10/livestock-summary/': [
        200,
        { by_species: [], head_count: 0, animals: 0, active_batches: 0, last_30_days: {} },
      ],
      'GET /farms/10/animals/?status=active&page=1': [200, paginated([])],
      'GET /farms/10/care-reminders/?days=30': [200, [reminder]],
      'POST /farms/10/health-records/3/resolve-reminder/': [204],
    })
    renderRoute('/farms/10/livestock')

    const panel = await screen.findByRole('region', { name: 'Upcoming care' })
    expect(within(panel).getByText('Vaccination: Lumpy skin vaccine')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'Cattle #015' })).toHaveAttribute(
      'href',
      '/farms/10/livestock/animals/21',
    )
    await user.click(within(panel).getByRole('button', { name: /Dismiss/ }))
    await waitFor(() =>
      expect(calls.some((c) => c.path === '/farms/10/health-records/3/resolve-reminder/')).toBe(
        true,
      ),
    )
  })

  it('puts overdue care in Needs attention and due care in the week view', async () => {
    mockApi({
      ...farmRoutes(),
      'GET /farms/10/dashboard/': [
        200,
        makeDashboard({
          care: {
            reminders: [
              {
                ...reminder,
                record_id: 4,
                due_date: '2026-11-19',
                title: 'Deworming dose',
                kind: 'deworming',
                overdue: true,
              },
              reminder,
              {
                ...reminder,
                record_id: 5,
                type: 'birth',
                kind: 'birth',
                title: 'Expected birth',
                due_date: '2026-11-24',
              },
            ],
            overdue: 1,
            due_soon: 2,
            production_last_7_days: [{ product: 'eggs', unit: 'egg', quantity: '332' }],
          },
        }),
      ],
    })
    renderRoute('/farms/10')

    const attention = await screen.findByRole('region', { name: 'Needs attention' })
    expect(within(attention).getByText('Deworming: Deworming dose')).toBeInTheDocument()
    const week = screen.getByRole('region', { name: 'This week' })
    expect(within(week).getByText('Vaccination: Lumpy skin vaccine')).toBeInTheDocument()
    expect(within(week).getByText('Expected birth')).toBeInTheDocument()
    expect(within(week).queryByText(/Deworming dose/)).not.toBeInTheDocument()
    expect(screen.getByText(/Eggs 332 eggs \(7 days\)/)).toBeInTheDocument()
  })
})
