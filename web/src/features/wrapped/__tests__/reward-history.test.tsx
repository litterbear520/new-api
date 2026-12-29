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
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'

import { useRewardHistory } from '../components/reward-history'

function Page() {
  const [open, show, hide] = useRewardHistory()
  return (
    <div>
      <p>{open ? 'open' : 'shut'}</p>
      <button type='button' onClick={show}>
        show
      </button>
      <button type='button' onClick={hide}>
        hide
      </button>
    </div>
  )
}

async function mount() {
  const root = createRootRoute()
  const page = createRoute({
    getParentRoute: () => root,
    path: '/wrapped',
    component: Page,
  })
  const history = createMemoryHistory({ initialEntries: ['/', '/wrapped'] })
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history,
  })
  render(<RouterProvider router={router} />)
  await screen.findByText('shut')
  const click = (name: string) =>
    act(() => screen.getByRole('button', { name }).click())
  const shown = () => screen.getByText(/^(open|shut)$/).textContent
  return { history, router, click, shown }
}

describe('the reward overlay and the browser’s history', () => {
  test('Back closes the overlay and stays on /wrapped', async () => {
    const m = await mount()
    const before = m.history.length
    await m.click('show')
    expect(m.shown()).toBe('open')
    expect(m.history.length).toBe(before + 1)
    await act(async () => m.history.back())
    expect(m.shown()).toBe('shut')
    expect(m.history.location.pathname).toBe('/wrapped')
  })

  test('closing it goes back over its entry: reopening adds no second one', async () => {
    const m = await mount()
    const before = m.history.length
    await m.click('show')
    await m.click('hide')
    expect(m.shown()).toBe('shut')
    await m.click('show')
    await m.click('show')
    expect(m.shown()).toBe('open')
    expect(m.history.length).toBe(before + 1)
    await m.click('hide')
    expect(m.shown()).toBe('shut')
    expect(m.history.location.pathname).toBe('/wrapped')
  })
})
