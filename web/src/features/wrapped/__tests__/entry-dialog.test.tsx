/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { describe, expect, test, vi } from 'vitest'

import { EntryDialog } from '../components/entry-dialog'

vi.mock('@tanstack/react-router', () => ({
  Link: (props: { children: ReactNode; to: string }) => (
    <a href={props.to}>{props.children}</a>
  ),
}))

describe('EntryDialog', () => {
  test('it shows 小熊夜车’s pack and opens /wrapped', async () => {
    render(<EntryDialog open onOpenChange={vi.fn()} />)
    const card = (await screen.findByRole('dialog')).closest('.wd-card')
    expect(card?.querySelector('img.wd-pack')).not.toBeNull()
    expect(
      screen.getByText('Open the pack').closest('a')?.getAttribute('href')
    ).toBe('/wrapped')
  })

  test('the focus ring on 拆开卡包 waits for the first key', async () => {
    render(<EntryDialog open onOpenChange={vi.fn()} />)
    const card = (await screen.findByRole('dialog')).closest('.wd-card')
    expect(card).not.toBeNull()
    expect(card?.hasAttribute('data-keys')).toBe(false)
    fireEvent.keyDown(window, { key: 'Tab' })
    expect(card?.hasAttribute('data-keys')).toBe(true)
  })

  test('closed, the focus goes back where it was', async () => {
    const view = render(
      <div>
        <button type='button'>before</button>
      </div>
    )
    const before = screen.getByText('before')
    before.focus()
    const dialog = (open: boolean) => (
      <div>
        <button type='button'>before</button>
        <EntryDialog open={open} onOpenChange={vi.fn()} returnFocus={before} />
      </div>
    )
    view.rerender(dialog(true))
    await screen.findByRole('dialog')
    await waitFor(() => expect(document.activeElement).not.toBe(before))
    view.rerender(dialog(false))
    await waitFor(() => expect(document.activeElement).toBe(before))
  })

  test('opened from nowhere, closed, the focus goes to the sidebar row', async () => {
    const dialog = (open: boolean) => (
      <div>
        <a href='/wrapped' data-wrapped-row=''>
          row
        </a>
        <EntryDialog
          open={open}
          onOpenChange={vi.fn()}
          returnFocus={document.body}
        />
      </div>
    )
    const view = render(dialog(true))
    await screen.findByRole('dialog')
    view.rerender(dialog(false))
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByText('row'))
    )
  })
})
