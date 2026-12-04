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
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import { ResumeStrip } from '../components/home/resume-strip'
import type { Project } from '../types'
import { fakeIdb } from './fake-idb'

// deleting a project removes its stored record
vi.stubGlobal('indexedDB', fakeIdb().indexedDB)

const project = (n: number): Project => ({
  id: `p${n}`,
  title: `项目 ${n}`,
  createdAt: n,
  updatedAt: 1000 - n,
  cost: 0,
  messages: [],
  transcript: [],
  scene: { v: 2, background: null, items: [] },
})

function renderStrip(count: number) {
  useBearDrawStore.setState({
    projects: Array.from({ length: count }, (_, i) => project(i + 1)),
  })
  const root = createRootRoute()
  const draw = createRoute({
    getParentRoute: () => root,
    path: '/draw',
    component: ResumeStrip,
  })
  const router = createRouter({
    routeTree: root.addChildren([draw]),
    history: createMemoryHistory({ initialEntries: ['/draw'] }),
  })
  render(<RouterProvider router={router} />)
  return router
}

afterEach(() => {
  useBearDrawStore.setState({ projects: [] })
})

describe('继续上次', () => {
  it('shows the three latest projects; 「全部」 opens every project in a window', async () => {
    const user = userEvent.setup()
    const router = renderStrip(5)

    const nav = await screen.findByRole('navigation', {
      name: 'Recent projects',
    })
    expect([...nav.querySelectorAll('a')].map((a) => a.textContent)).toEqual([
      expect.stringContaining('项目 1'),
      expect.stringContaining('项目 2'),
      expect.stringContaining('项目 3'),
    ])

    await user.click(screen.getByRole('button', { name: /All 5/ }))
    const dialog = await screen.findByRole('dialog', { name: 'All projects' })
    const cards = within(dialog).getAllByRole('button', { name: /^Open “/ })
    expect(cards).toHaveLength(5)
    await user.click(cards[4])
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ p: 'p5' })
    )
  })

  it('「···」 renames a project in place', async () => {
    const user = userEvent.setup()
    renderStrip(3)
    await user.click(
      await screen.findByRole('button', { name: 'Actions for “项目 2”' })
    )
    await user.click(await screen.findByRole('menuitem', { name: 'Rename' }))
    const field = await screen.findByRole('textbox', { name: 'Project name' })
    await waitFor(() => expect(document.activeElement).toBe(field))
    await user.clear(field)
    await user.type(field, '新名字{Enter}')
    expect(useBearDrawStore.getState().projects.map((p) => p.title)).toContain(
      '新名字'
    )
  })

  it('「···」 deletes a project after asking; the next one takes the focus', async () => {
    const user = userEvent.setup()
    renderStrip(4)
    await user.click(
      await screen.findByRole('button', { name: 'Actions for “项目 1”' })
    )
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    const ask = await screen.findByRole('alertdialog', {
      name: 'Delete “项目 1”?',
    })
    expect(useBearDrawStore.getState().projects).toHaveLength(4)
    await user.click(within(ask).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(useBearDrawStore.getState().projects.map((p) => p.id)).toEqual([
        'p2',
        'p3',
        'p4',
      ])
    )
    const nav = screen.getByRole('navigation', { name: 'Recent projects' })
    await waitFor(() =>
      expect(document.activeElement).toBe(nav.querySelector('a'))
    )
    expect(nav.querySelector('a')?.textContent).toContain('项目 2')
  })

  it.each([1, 2, 3])('offers 「全部」 for %i projects too', async (count) => {
    const user = userEvent.setup()
    renderStrip(count)
    await user.click(
      await screen.findByRole('button', { name: `All ${count}` })
    )
    const dialog = await screen.findByRole('dialog', {
      name: 'All projects',
    })
    expect(
      within(dialog).getAllByRole('button', { name: /^Delete project/ })
    ).toHaveLength(count)
  })
})
