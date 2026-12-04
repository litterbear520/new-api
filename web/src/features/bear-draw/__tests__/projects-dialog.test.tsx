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
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import ProjectsDialog from '../components/home/projects-dialog'
import { allProjectRecords } from '../lib/storage'
import type { Project } from '../types'
import { fakeIdb } from './fake-idb'

/*
 * 「全部项目」 (C-81 to C-84): 新建项目 and a card per project; a card is
 * renamed in place (Enter keeps, Esc drops) and deleted after a question;
 * with more than four projects, 「搜索项目」 filters them by name.
 */

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), {
    error: vi.fn(),
    warning: vi.fn(),
    success: vi.fn(),
  }),
}))
vi.mock('@/features/draw/hooks/use-image-url', () => ({
  useImageUrl: () => undefined,
}))

const idb = fakeIdb()
vi.stubGlobal('indexedDB', idb.indexedDB)

const project = (n: number, title = `项目 ${n}`): Project => ({
  id: `p${n}`,
  title,
  createdAt: n,
  updatedAt: 1000 - n,
  cost: 0,
  messages: [],
  transcript: [],
  scene: { v: 2, background: null, items: [] },
})

function renderWindow(projects: Project[]) {
  useBearDrawStore.getState().init(7, projects)
  const root = createRootRoute()
  const draw = createRoute({
    getParentRoute: () => root,
    path: '/draw',
    component: () => (
      <ProjectsDialog open onOpenChange={vi.fn()} finalFocus={() => false} />
    ),
    validateSearch: (s: Record<string, unknown>) => ({
      p: typeof s.p === 'string' ? s.p : undefined,
    }),
  })
  const router = createRouter({
    routeTree: root.addChildren([draw]),
    history: createMemoryHistory({ initialEntries: ['/draw'] }),
  })
  render(<RouterProvider router={router} />)
  return router
}

const cards = () =>
  screen
    .getAllByRole('button', { name: /^Open “/ })
    .map((b) => b.getAttribute('aria-label'))

beforeEach(() => {
  idb.clear()
  sessionStorage.clear()
  localStorage.clear()
})

describe('all projects', () => {
  test('four projects: a card each after 新建项目, and no search', async () => {
    renderWindow([1, 2, 3, 4].map((n) => project(n)))
    const dialog = await screen.findByRole('dialog', { name: 'All projects' })
    expect(
      within(dialog).getByRole('button', { name: 'New project' })
    ).toBeTruthy()
    expect(cards()).toEqual([
      'Open “项目 1”',
      'Open “项目 2”',
      'Open “项目 3”',
      'Open “项目 4”',
    ])
    expect(screen.queryByRole('searchbox')).toBeNull()
  })

  test('five projects: 搜索项目 filters the cards by name', async () => {
    const user = userEvent.setup()
    renderWindow([
      project(1, '海报'),
      project(2, '主图'),
      project(3, '夏日海报'),
      project(4, 'Logo'),
      project(5, ''),
    ])
    const search = await screen.findByRole('searchbox', {
      name: 'Search projects',
    })
    expect(cards()).toHaveLength(5)
    await user.type(search, '海报')
    expect(cards()).toEqual(['Open “海报”', 'Open “夏日海报”'])
    await user.clear(search)
    await user.type(search, 'logo')
    expect(cards()).toEqual(['Open “Logo”'])
    await user.clear(search)
    await user.type(search, '没有这个')
    expect(screen.queryAllByRole('button', { name: /^Open “/ })).toEqual([])
    expect(screen.getByText('No project has this name')).toBeTruthy()
  })

  test('searched, then one deleted down to four: the box goes, and its words stop filtering', async () => {
    const user = userEvent.setup()
    renderWindow([
      project(1, '海报'),
      project(2, '主图'),
      project(3, '夏日海报'),
      project(4, 'Logo'),
      project(5, ''),
    ])
    const search = await screen.findByRole('searchbox', {
      name: 'Search projects',
    })
    await user.type(search, '海报')
    expect(cards()).toEqual(['Open “海报”', 'Open “夏日海报”'])
    await user.click(
      screen.getByRole('button', { name: 'Delete project “夏日海报”' })
    )
    const ask = await screen.findByRole('alertdialog')
    await user.click(within(ask).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(findProject('p3')).toBeNull())
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(cards()).toEqual([
      'Open “海报”',
      'Open “主图”',
      'Open “Logo”',
      'Open “Untitled project”',
    ])
  })

  test('renamed on its card: Enter keeps the name, Esc drops it and the window stays', async () => {
    const user = userEvent.setup()
    renderWindow([project(1), project(2)])
    await user.click(
      await screen.findByRole('button', { name: 'Rename “项目 1”' })
    )
    let field = await screen.findByRole('textbox', { name: 'Project name' })
    await waitFor(() => expect(document.activeElement).toBe(field))
    await user.clear(field)
    await user.type(field, '新海报{Enter}')
    expect(findProject('p1')?.title).toBe('新海报')
    expect(cards()).toContain('Open “新海报”')

    await user.click(screen.getByRole('button', { name: 'Rename “项目 2”' }))
    field = await screen.findByRole('textbox', { name: 'Project name' })
    await waitFor(() => expect(document.activeElement).toBe(field))
    await user.type(field, '不要了')
    await user.keyboard('{Escape}')
    expect(findProject('p2')?.title).toBe('项目 2')
    expect(screen.queryByRole('textbox', { name: 'Project name' })).toBeNull()
    expect(screen.getByRole('dialog', { name: 'All projects' })).toBeTruthy()
  })

  test('its name opens it as its cover does; renaming is the pencil’s', async () => {
    const user = userEvent.setup()
    const router = renderWindow([project(1), project(2)])
    await user.click(await screen.findByText('项目 2'))
    await waitFor(() => expect(router.state.location.search.p).toBe('p2'))
    expect(screen.queryByRole('textbox', { name: 'Project name' })).toBeNull()
  })

  test('deleted from its card only after the question; its card goes', async () => {
    const user = userEvent.setup()
    renderWindow([project(1), project(2)])
    await user.click(
      await screen.findByRole('button', { name: 'Delete project “项目 2”' })
    )
    const ask = await screen.findByRole('alertdialog', {
      name: 'Delete “项目 2”?',
    })
    expect(findProject('p2')).toBeTruthy()
    await user.click(within(ask).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(findProject('p2')).toBeNull())
    expect(cards()).toEqual(['Open “项目 1”'])
  })

  test('cancelled, the project and its card stay', async () => {
    const user = userEvent.setup()
    renderWindow([project(1)])
    await user.click(
      await screen.findByRole('button', { name: 'Delete project “项目 1”' })
    )
    const ask = await screen.findByRole('alertdialog')
    await user.click(within(ask).getByRole('button', { name: 'Cancel' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(findProject('p1')).toBeTruthy()
    expect(cards()).toEqual(['Open “项目 1”'])
  })

  test('新建项目: a new project, stored at once, is opened', async () => {
    const user = userEvent.setup()
    const router = renderWindow([project(1)])
    await user.click(await screen.findByRole('button', { name: 'New project' }))
    await waitFor(() => expect(router.state.location.search.p).toMatch(/^p/))
    const id = router.state.location.search.p as string
    expect(id).not.toBe('p1')
    expect(findProject(id)).toBeTruthy()
    const stored = (await allProjectRecords()) as { id: string }[]
    expect(stored.map((r) => r.id)).toContain(id)
  })
})
