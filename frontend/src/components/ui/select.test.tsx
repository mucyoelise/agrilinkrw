import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { Field } from './field'
import { Select } from './select'

function Demo({ onChange = () => {} }: { onChange?: (value: string) => void }) {
  const [value, setValue] = useState('')
  return (
    <Field label="Crop" error={value ? undefined : 'Choose a crop.'}>
      <Select
        required
        value={value}
        onChange={(e) => {
          setValue(e.target.value)
          onChange(e.target.value)
        }}
      >
        <option value="">Choose…</option>
        <optgroup label="Cereals">
          <option value={1}>Maize</option>
          <option value={2} disabled>
            Rice
          </option>
        </optgroup>
        <optgroup label="Tubers">
          <option value={3}>Cassava</option>
        </optgroup>
      </Select>
    </Field>
  )
}

describe('Select on phones', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    return () => vi.unstubAllGlobals()
  })

  it('opens its own list and reports the choice like a native select', async () => {
    const onChange = vi.fn<(value: string) => void>()
    render(<Demo onChange={onChange} />)
    const control = screen.getByRole('combobox', { name: 'Crop' })
    expect(control).toHaveTextContent('Choose…')
    expect(control).toHaveAccessibleDescription('Choose a crop.')
    expect(control).toBeInvalid()

    await userEvent.click(control)
    const list = screen.getByRole('listbox', { name: 'Crop' })
    expect(within(list).getAllByRole('option')).toHaveLength(4)
    expect(within(list).getByRole('group', { name: 'Tubers' })).toBeInTheDocument()

    await userEvent.click(within(list).getByRole('option', { name: 'Rice' }))
    expect(onChange).not.toHaveBeenCalled()
    await userEvent.click(within(list).getByRole('option', { name: 'Cassava' }))
    expect(onChange.mock.calls).toEqual([['3']])
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(control).toHaveTextContent('Cassava')
    expect(control).toHaveFocus()
  })

  it('works from the keyboard and skips options that cannot be chosen', async () => {
    const user = userEvent.setup()
    render(<Demo />)
    const control = screen.getByRole('combobox', { name: 'Crop' })
    control.focus()
    await user.keyboard('{ArrowDown}')
    expect(screen.getByRole('option', { name: 'Choose…' })).toHaveFocus()
    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(screen.getByRole('option', { name: 'Cassava' })).toHaveFocus()
    await user.keyboard('m{Enter}')
    expect(control).toHaveTextContent('Maize')
  })

  it('opens once inside a label, and closes on the current choice without a change', async () => {
    const onChange = vi.fn<() => void>()
    render(
      <label>
        <span>Status</span>
        <Select value="b" onChange={onChange}>
          <option value="a">Active</option>
          <option value="b">Sold</option>
        </Select>
      </label>,
    )
    const control = screen.getByLabelText('Status', { selector: 'button' })
    expect(control).toHaveTextContent('Sold')
    await userEvent.click(control)
    expect(screen.getByRole('option', { name: 'Sold' })).toHaveAttribute('aria-selected', 'true')
    await userEvent.click(screen.getByRole('option', { name: 'Sold' }))
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })
})
