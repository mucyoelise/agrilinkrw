import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { makeFarm, makeUser } from '@/test/fixtures'
import { mockApi, paginated, type Routes } from '@/test/mockApi'
import { renderRoute } from '@/test/render'

import { safeNext } from './redirect'

const anonymousMe: Routes = { 'GET /auth/me/': [403, { detail: 'Not authenticated.' }] }

describe('safeNext', () => {
  it.each([
    ['/farms/3', '/farms/3'],
    [null, '/'],
    ['https://evil.example', '/'],
    ['//evil.example', '/'],
    ['/\\evil.example', '/'],
  ])('%s -> %s', (input, expected) => {
    expect(safeNext(input)).toBe(expected)
  })
})

describe('sign in', () => {
  it('signs in with CSRF header and opens the requested page', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...anonymousMe,
      'POST /auth/login/': [200, makeUser()],
      'GET /farms/?page_size=100': [200, paginated([])],
    })
    renderRoute('/login?next=%2Ffarms')

    await user.type(await screen.findByLabelText('Email address'), ' aline@example.com ')
    await user.type(screen.getByLabelText('Password'), 'secret-pass')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('heading', { name: 'My farms' })).toBeInTheDocument()
    const login = calls.find((c) => c.path === '/auth/login/')!
    expect(login.body).toEqual({ email: 'aline@example.com', password: 'secret-pass' })
    expect(login.headers.get('X-CSRFToken')).toBe('test-csrf-token')
  })

  it('shows the server error on invalid credentials', async () => {
    const user = userEvent.setup()
    mockApi({
      ...anonymousMe,
      'POST /auth/login/': [400, { detail: 'Invalid email or password.' }],
    })
    renderRoute('/login')

    await user.type(await screen.findByLabelText('Email address'), 'a@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password.')
  })

  it('explains that a registration is still waiting for approval', async () => {
    const user = userEvent.setup()
    const detail = 'Your account is waiting for approval by an administrator.'
    mockApi({ ...anonymousMe, 'POST /auth/login/': [403, { detail }] })
    renderRoute('/login')

    await user.type(await screen.findByLabelText('Email address'), 'a@example.com')
    await user.type(screen.getByLabelText('Password'), 'right')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(detail)
  })

  it('explains rate limiting', async () => {
    const user = userEvent.setup()
    mockApi({ ...anonymousMe, 'POST /auth/login/': [429, { detail: 'Throttled' }] })
    renderRoute('/login')

    await user.type(await screen.findByLabelText('Email address'), 'a@example.com')
    await user.type(screen.getByLabelText('Password'), 'x')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/too many attempts/i)
  })

  it('redirects signed-out visitors from private pages to sign in', async () => {
    mockApi(anonymousMe)
    const { router } = renderRoute('/farms/10')

    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.search).toBe('?next=%2Ffarms%2F10')
  })
})

describe('registration', () => {
  async function fill(user: ReturnType<typeof userEvent.setup>, confirm = 'Strong-pass-123') {
    await user.type(await screen.findByLabelText('First name'), 'Aline')
    await user.type(screen.getByLabelText('Email address'), 'aline@example.com')
    await user.type(screen.getByLabelText(/^Mobile phone number/), '0788123456')
    await user.type(screen.getByLabelText('Password'), 'Strong-pass-123')
    await user.type(screen.getByLabelText('Confirm password'), confirm)
  }

  it('checks that passwords match before calling the API', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi(anonymousMe)
    renderRoute('/register')

    await fill(user, 'different')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText('The passwords do not match.')).toBeInTheDocument()
    expect(calls.some((c) => c.path === '/auth/register/')).toBe(false)
  })

  it('shows field errors from the server next to the fields', async () => {
    const user = userEvent.setup()
    mockApi({
      ...anonymousMe,
      'POST /auth/register/': [
        400,
        {
          email: ['An account with this email already exists.'],
          phone_number: ['Enter a valid Rwandan mobile number, for example 078 123 4567.'],
        },
      ],
    })
    renderRoute('/register')

    await fill(user)
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(await screen.findByText('An account with this email already exists.')).toBeVisible()
    expect(screen.getByLabelText('Email address')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText(/valid Rwandan mobile number/)).toBeVisible()
  })

  it('registers with selected roles and explains that approval is needed', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...anonymousMe,
      'POST /auth/register/': [201, { detail: 'Received' }],
    })
    renderRoute('/register')

    await fill(user)
    await user.click(screen.getByRole('checkbox', { name: /buyer/i }))
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(
      await screen.findByRole('heading', { name: 'Registration received' }),
    ).toBeInTheDocument()
    expect(calls.find((c) => c.path === '/auth/register/')!.body).toMatchObject({
      first_name: 'Aline',
      email: 'aline@example.com',
      phone_number: '0788123456',
      roles: ['farmer', 'buyer'],
      preferred_language: 'en',
    })
    expect(screen.getByText(/administrator will review/i)).toHaveTextContent('aline@example.com')
  })
})

describe('email verification and password reset', () => {
  it('confirms an email address from the link', async () => {
    const { calls } = mockApi({
      ...anonymousMe,
      'POST /auth/email/verify/': [200, { detail: 'Your email address is confirmed.' }],
    })
    renderRoute('/verify-email?token=abc')

    expect(await screen.findByText(/your email address is confirmed/i)).toBeInTheDocument()
    expect(calls.find((c) => c.path === '/auth/email/verify/')!.body).toEqual({ token: 'abc' })
  })

  it('reports an invalid verification link', async () => {
    mockApi({
      ...anonymousMe,
      'POST /auth/email/verify/': [
        400,
        { detail: 'This verification link is invalid or has expired.' },
      ],
    })
    renderRoute('/verify-email?token=bad')

    expect(await screen.findByRole('alert')).toHaveTextContent(/invalid or has expired/)
  })

  it('requests a password reset without revealing whether the account exists', async () => {
    const user = userEvent.setup()
    mockApi({ ...anonymousMe, 'POST /auth/password/reset/': [200, { detail: 'ok' }] })
    renderRoute('/forgot-password')

    await user.type(await screen.findByLabelText('Email address'), 'who@example.com')
    await user.click(screen.getByRole('button', { name: 'Send reset link' }))

    expect(await screen.findByText(/if an account exists/i)).toBeInTheDocument()
  })

  it('sets a new password from the reset link', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      ...anonymousMe,
      'POST /auth/password/reset/confirm/': [200, { detail: 'ok' }],
    })
    renderRoute('/reset-password?uid=MQ&token=tok-1')

    await user.type(await screen.findByLabelText('New password'), 'Brand-New-77')
    await user.type(screen.getByLabelText('Confirm password'), 'Brand-New-77')
    await user.click(screen.getByRole('button', { name: 'Set new password' }))

    expect(await screen.findByText(/your password has been reset/i)).toBeInTheDocument()
    expect(calls.find((c) => c.path === '/auth/password/reset/confirm/')!.body).toEqual({
      uid: 'MQ',
      token: 'tok-1',
      new_password: 'Brand-New-77',
    })
  })

  it('rejects an incomplete reset link without calling the API', async () => {
    mockApi(anonymousMe)
    renderRoute('/reset-password?uid=MQ')
    expect(await screen.findByRole('alert')).toHaveTextContent(/incomplete/)
  })
})

describe('signed-in session', () => {
  it('opens the overview after sign-in, with the last farm first, and signs out', async () => {
    const user = userEvent.setup()
    window.localStorage.setItem('agrilink.lastFarmId', '10')
    let signedIn = true
    const { calls } = mockApi({
      'GET /auth/me/': () => (signedIn ? [200, makeUser()] : [403, {}]),
      'GET /farms/?page_size=100': [200, paginated([makeFarm({ id: 11, name: 'B' }), makeFarm()])],
      'GET /farms/10/': [200, makeFarm()],
      'GET /farms/10/members/?page_size=100': [200, paginated([])],
      'POST /auth/logout/': () => {
        signedIn = false
        return [204]
      },
    })
    const { router } = renderRoute('/')

    const farms = await screen.findByRole('region', { name: 'My farms' })
    expect(within(farms).getAllByRole('link')[0]).toHaveAccessibleName(/Ubumwe Farm/)
    expect(router.state.location.pathname).toBe('/overview')

    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'))
    expect(calls.some((c) => c.method === 'POST' && c.path === '/auth/logout/')).toBe(true)
    expect(window.localStorage.getItem('agrilink.lastFarmId')).toBeNull()
  })

  const admin = makeUser({ id: 9, is_system_admin: true, roles: [], portals: ['system'] })
  const farmer = makeUser({ portals: ['user'] })

  async function signIn(user: ReturnType<typeof userEvent.setup>) {
    await user.type(await screen.findByLabelText('Email address'), 'someone@example.com')
    await user.type(screen.getByLabelText('Password'), 'secret-pass')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
  }

  it.each([
    ['an administrator', '/system/people', admin, farmer, '/overview'],
    ['a farmer', '/farms/10/settings', farmer, admin, '/system'],
    ['a farmer', '/farms/10/settings', farmer, { ...farmer, id: 2 }, '/overview'],
  ])('starts at the own first page after %s signed out on %s', async (_, page, a, b, home) => {
    const user = userEvent.setup()
    let current: typeof farmer | null = a
    mockApi({
      'GET /auth/me/': () => (current ? [200, current] : [403, {}]),
      'GET /farms/?page_size=100': [200, paginated([])],
      'POST /auth/logout/': () => {
        current = null
        return [204]
      },
      'POST /auth/login/': () => {
        current = b
        return [200, b]
      },
    })
    const { router } = renderRoute(page)

    await user.click(await screen.findByRole('button', { name: 'Sign out' }))
    await screen.findByLabelText('Password')
    expect(router.state.location.pathname + router.state.location.search).toBe('/login')
    await signIn(user)
    await waitFor(() => expect(router.state.location.pathname).toBe(home))
    expect(screen.queryByText('Page not found')).not.toBeInTheDocument()
  })

  it('does not follow a link to a portal the account does not have', async () => {
    const user = userEvent.setup()
    mockApi({
      'GET /auth/me/': [403, {}],
      'GET /farms/?page_size=100': [200, paginated([])],
      'POST /auth/login/': [200, farmer],
    })
    const { router } = renderRoute('/system/people')
    await signIn(user)
    await waitFor(() => expect(router.state.location.pathname).toBe('/overview'))
  })

  it('updates the profile and applies the preferred language', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      'GET /auth/me/': [200, makeUser()],
      'GET /farms/?page_size=100': [200, paginated([])],
      'PATCH /auth/me/': (body) => [
        200,
        makeUser({ ...(body as object), phone_number: '+250788123456' }),
      ],
    })
    renderRoute('/account')

    const phone = await screen.findByLabelText(/^Mobile phone number/)
    await user.type(phone, '0788 123 456')
    await user.selectOptions(screen.getByLabelText('Preferred language'), 'rw')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(await screen.findByText(/imbanzirizamushinga; aracyategereje/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/^Nimero ya telefone/)).toHaveValue('+250788123456')
    expect(calls.find((c) => c.method === 'PATCH')!.body).toMatchObject({
      phone_number: '0788 123 456',
      preferred_language: 'rw',
    })
  })
})
