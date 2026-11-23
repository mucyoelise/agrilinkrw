import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type FormEvent } from 'react'
import { describe, expect, it } from 'vitest'

import { Field } from './field'
import { Input } from './input'

function Demo() {
  const [errors, setErrors] = useState<Record<string, string>>({})
  function submit(event: FormEvent) {
    event.preventDefault()
    setErrors({ title: 'This field is required.', price: 'Enter an amount.' })
  }
  return (
    <>
      <button type="button" onClick={() => setErrors({ title: 'Server says no.' })}>
        Outside
      </button>
      <form onSubmit={submit} noValidate>
        <Field label="Name">
          <Input />
        </Field>
        <Field label="Title" error={errors.title}>
          <Input />
        </Field>
        <Field label="Price" error={errors.price}>
          <Input />
        </Field>
        <button type="submit">Save</button>
      </form>
    </>
  )
}

describe('Field errors (WCAG 3.3.1, 4.1.3)', () => {
  it('moves focus to the first invalid field after a failed submit', async () => {
    const user = userEvent.setup()
    render(<Demo />)
    await user.click(screen.getByRole('button', { name: 'Save' }))

    const title = screen.getByLabelText('Title')
    expect(title).toHaveFocus()
    expect(title).toHaveAttribute('aria-invalid', 'true')
    expect(title).toHaveAccessibleDescription('This field is required.')
    expect(screen.getByLabelText('Price')).toHaveAttribute('aria-invalid', 'true')
  })

  it('does not take focus when the user is outside the form', async () => {
    const user = userEvent.setup()
    render(<Demo />)
    const outside = screen.getByRole('button', { name: 'Outside' })
    await user.click(outside)
    expect(screen.getByLabelText('Title')).toHaveAttribute('aria-invalid', 'true')
    expect(outside).toHaveFocus()
  })
})
