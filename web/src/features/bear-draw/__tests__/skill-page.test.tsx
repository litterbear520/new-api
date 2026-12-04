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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
  useSearch,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import { LibraryView } from '../components/library/library-view'
import { SkillPage } from '../components/library/skill-page'
import { startProject } from '../lib/start-project'
import type { Skill } from '../types'

/*
 * A skill's page (S-11 to S-20, P-08): kept with the bookmark, shared from
 * ···, and 试用此技能 sends its form, filled in or not, to startProject.
 * Closing it goes back where it was opened from.
 */

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}))
vi.mock('../lib/start-project', () => ({ startProject: vi.fn() }))

const skill: Skill = {
  id: 'shop-set',
  name: '店铺套图',
  tagline: '一套主图',
  description: '给店铺做一套主图',
  category: 'ecom',
  platforms: ['淘宝', '京东'],
  author: '小熊',
  starters: ['用「店铺套图」给保温杯做一套主图'],
  questions: [
    { q: '风格？', multi: true, options: ['简约', '国潮'], other: false },
    { q: '用在哪', multi: false, options: ['淘宝', '京东'], other: false },
  ],
  deliverables: [
    { label: '主图', ratio: '1:1', size: '800×800' },
    { label: '卖点图', ratio: '1:1', size: '800×800' },
  ],
  covers: [],
  sources: [],
}

const mine: Skill = {
  ...skill,
  id: 'mine-poster-abc',
  name: '我的海报',
  category: 'mine',
  mine: true,
  text: '---\nname: 我的海报\n---\n\n画海报。',
}

function onPage(s: Skill, onClose = vi.fn()) {
  const root = createRootRoute()
  const draw = createRoute({
    getParentRoute: () => root,
    path: '/draw',
    component: () => <SkillPage skill={s} onClose={onClose} />,
  })
  const router = createRouter({
    routeTree: root.addChildren([draw]),
    history: createMemoryHistory({ initialEntries: ['/draw'] }),
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return onClose
}

/** The library on /draw, which shows a skill's page by its `skill` param. */
function onLibrary(url: string) {
  function Page() {
    const search = useSearch({ strict: false }) as {
      view?: string
      skill?: string
    }
    if (search.view !== 'skills') return <p>home</p>
    return <LibraryView skillId={search.skill} />
  }
  const root = createRootRoute()
  const draw = createRoute({
    getParentRoute: () => root,
    path: '/draw',
    component: Page,
  })
  const router = createRouter({
    routeTree: root.addChildren([draw]),
    history: createMemoryHistory({ initialEntries: [url] }),
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return router
}

const sent = () => vi.mocked(startProject).mock.calls.map(([input]) => input)

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  vi.mocked(startProject).mockReset()
  useBearDrawStore.setState({ uid: 7, favorites: [], mySkills: [] })
})
afterEach(() => {
  useBearDrawStore.setState({ uid: null, favorites: [], mySkills: [] })
})

describe('a skill’s page', () => {
  test('the bookmark keeps the skill and lets it go again', async () => {
    const user = userEvent.setup()
    onPage(skill)
    const fav = await screen.findByRole('button', { name: 'Favourite' })
    await user.click(fav)
    expect(fav).toHaveAttribute('aria-pressed', 'true')
    expect(useBearDrawStore.getState().favorites).toEqual(['shop-set'])
    await user.click(fav)
    expect(fav).toHaveAttribute('aria-pressed', 'false')
    expect(useBearDrawStore.getState().favorites).toEqual([])
  })

  test('··· shares the page’s link; a skill of the user’s own has no link', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    onPage(skill)
    await user.click(
      await screen.findByRole('button', { name: 'More actions' })
    )
    await user.click(await screen.findByRole('menuitem', { name: 'Copy link' }))
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}/draw?view=skills&skill=shop-set`
      )
    )
  })

  test('a skill of the user’s own can be deleted from ···, not shared', async () => {
    const user = userEvent.setup()
    onPage(mine)
    await user.click(
      await screen.findByRole('button', { name: 'More actions' })
    )
    await screen.findByRole('menuitem', { name: 'Delete this skill' })
    expect(screen.queryByRole('menuitem', { name: 'Copy link' })).toBeNull()
  })

  test('试用此技能 sends the answers and the deliverables left ticked', async () => {
    const user = userEvent.setup()
    onPage(skill)
    await user.click(await screen.findByRole('button', { name: '国潮' }))
    await user.click(screen.getByRole('button', { name: '淘宝' }))
    await user.click(screen.getByRole('button', { name: /卖点图/ }))
    // the one at the top of the page
    await user.click(
      screen.getAllByRole('button', { name: 'Try this skill' })[0]
    )
    await waitFor(() => expect(sent()).toHaveLength(1))
    expect(sent()[0]).toEqual({
      title: '店铺套图',
      draft: {
        text: '风格：国潮\n用在哪：淘宝\nTo make: 主图',
        skillId: 'shop-set',
      },
      pictures: [],
    })
  })

  test('with nothing filled in, it is the skill alone, as from its card', async () => {
    const user = userEvent.setup()
    onPage(skill)
    // the one under the form
    const [top, under] = await screen.findAllByRole('button', {
      name: 'Try this skill',
    })
    expect(top.compareDocumentPosition(under)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING
    )
    expect(
      screen.getByRole('heading', { name: 'Start making' }).parentElement
    ).toContainElement(under)
    await user.click(under)
    await waitFor(() => expect(sent()).toHaveLength(1))
    expect(sent()[0].draft).toEqual({ text: '', skillId: 'shop-set' })
  })

  test('a line of 可以这样说 is sent after the answers, without the skill’s name', async () => {
    const user = userEvent.setup()
    onPage(skill)
    await user.click(await screen.findByRole('button', { name: '简约' }))
    await user.click(screen.getByRole('button', { name: /给保温杯做一套主图/ }))
    await waitFor(() => expect(sent()).toHaveLength(1))
    expect(sent()[0].draft.text).toBe('风格：简约\n给保温杯做一套主图')
  })

  test('a question with several answers says so', async () => {
    onPage(skill)
    const style = await screen.findByRole('group', { name: '风格？' })
    expect(style).toHaveTextContent(/^风格？\(pick any\)/)
    expect(screen.getByRole('group', { name: '用在哪' })).not.toHaveTextContent(
      '(pick any)'
    )
  })

  test('no samples: no picture stands in for them', async () => {
    onPage(mine)
    await screen.findByRole('heading', { name: 'Start making' })
    // the deliverables drawn as frames (CoverArt) are not there
    expect(document.querySelector('.bd-cart')).toBeNull()
  })

  test('its tags are the platforms', async () => {
    onPage(skill)
    const tags = await screen.findByRole('list', { name: 'Platforms' })
    expect(tags).toHaveTextContent('淘宝京东')
  })
})

describe('closing a skill’s page', () => {
  test('goes back to where it was opened from', async () => {
    const user = userEvent.setup()
    const router = onLibrary('/draw')
    await screen.findByText('home')
    void router.navigate({
      to: '/draw',
      search: { view: 'skills', skill: 'xhs-cover' } as never,
    })
    await user.click(await screen.findByRole('button', { name: 'Close' }))
    await screen.findByText('home')
  })

  test('opened from a link, goes to the skills list', async () => {
    const user = userEvent.setup()
    const router = onLibrary('/draw?view=skills&skill=xhs-cover')
    await user.click(await screen.findByRole('button', { name: 'Close' }))
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ view: 'skills' })
    )
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Skills' })
    ).toBeInTheDocument()
  })
})
