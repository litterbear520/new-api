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
  useSearch,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import { LibraryView } from '../components/library/library-view'
import {
  filterSkills,
  libraryCategory,
  libraryTab,
  NO_PICKS,
  skillShapes,
  type SkillFilter,
} from '../components/library/skill-filter'
import type { Skill } from '../types'

const skill = (
  id: string,
  category: Skill['category'],
  extra: Partial<Skill> = {}
): Skill => ({
  id,
  name: id,
  tagline: '',
  description: '',
  category,
  platforms: [],
  author: '',
  starters: [],
  questions: [],
  deliverables: [],
  covers: [],
  sources: [],
  ...extra,
})

const SKILLS = [
  skill('taobao', 'ecom', {
    name: '淘宝主图套图',
    platforms: ['淘宝', '天猫'],
    deliverables: [{ label: '主图', ratio: '1:1', size: '800×800' }],
  }),
  skill('xhs', 'social', {
    name: '小红书封面',
    tagline: '3:4 大字封面',
    platforms: ['小红书'],
    deliverables: [{ label: '封面', ratio: '3:4', size: '1080×1440' }],
  }),
  skill('logo', 'brand', {
    description: 'Logo directions and mockups',
    platforms: ['通用'],
    deliverables: [
      { label: '标志', ratio: '1:1', size: '1024×1024' },
      { label: '样机', ratio: '3:2', size: '1536×1024' },
    ],
  }),
  skill('mine-1', 'mine', { name: '我的海报', mine: true }),
]

const ids = (list: Skill[]) => list.map((s) => s.id)
const base: SkillFilter = {
  tab: 'explore',
  category: 'all',
  query: '',
  favorites: [],
  ...NO_PICKS,
}

describe('libraryTab and libraryCategory', () => {
  it('reads fav and mine as tabs and anything else as explore', () => {
    expect(['fav', 'mine', 'ecom', undefined].map(libraryTab)).toEqual([
      'fav',
      'mine',
      'explore',
      'explore',
    ])
  })

  it('reads a known category id as the explore filter', () => {
    const cats = ['ecom', 'brand']
    expect(libraryCategory('ecom', cats)).toBe('ecom')
    expect(libraryCategory('fav', cats)).toBe('all')
    expect(libraryCategory(undefined, cats)).toBe('all')
  })
})

describe('filterSkills', () => {
  it('explores the built-in skills only, optionally one category', () => {
    expect(ids(filterSkills(SKILLS, base))).toEqual(['taobao', 'xhs', 'logo'])
    expect(ids(filterSkills(SKILLS, { ...base, category: 'social' }))).toEqual([
      'xhs',
    ])
  })

  it('shows the favourites, own skills included', () => {
    const filter = {
      ...base,
      tab: 'fav' as const,
      favorites: ['logo', 'mine-1'],
    }
    expect(ids(filterSkills(SKILLS, filter))).toEqual(['logo', 'mine-1'])
  })

  it('shows only the user’s own skills on the mine tab', () => {
    expect(ids(filterSkills(SKILLS, { ...base, tab: 'mine' }))).toEqual([
      'mine-1',
    ])
  })

  it('searches names, taglines, descriptions and platforms, ignoring case', () => {
    const find = (query: string) =>
      ids(filterSkills(SKILLS, { ...base, query }))
    expect(find('天猫')).toEqual(['taobao'])
    expect(find('大字')).toEqual(['xhs'])
    expect(find('MOCKUPS')).toEqual(['logo'])
    expect(find('  ')).toEqual(['taobao', 'xhs', 'logo'])
    expect(find('没有这个')).toEqual([])
  })
})

/*
 * After the replica's skills.test.mjs: “public and personal tabs and saved
 * items are filtered independently” and “output and creator filters
 * intersect and exclude records without metadata”, with 平台 and 画幅 as
 * the two groups here (S-04).
 */
describe('tabs, favourites and 筛选', () => {
  it('filters the tabs and the favourites independently', () => {
    const favorites = ['mine-1', 'taobao']
    expect(ids(filterSkills(SKILLS, { ...base, favorites }))).toEqual([
      'taobao',
      'xhs',
      'logo',
    ])
    expect(
      ids(filterSkills(SKILLS, { ...base, tab: 'mine', favorites }))
    ).toEqual(['mine-1'])
    expect(
      ids(filterSkills(SKILLS, { ...base, tab: 'fav', favorites }))
    ).toEqual(['taobao', 'mine-1'])
    expect(
      ids(filterSkills(SKILLS, { ...base, tab: 'mine', query: '  海报 ' }))
    ).toEqual(['mine-1'])
    expect(
      ids(filterSkills(SKILLS, { ...base, tab: 'mine', query: '封面' }))
    ).toEqual([])
  })

  it('finds a skill by the name of its category', () => {
    expect(ids(filterSkills(SKILLS, { ...base, query: '社交媒体' }))).toEqual([
      'xhs',
    ])
  })

  it('reads the frames from the deliverables’ ratios', () => {
    expect(skillShapes(SKILLS[2])).toEqual(['square', 'landscape'])
    expect(skillShapes(SKILLS[1])).toEqual(['portrait'])
    expect(skillShapes(SKILLS[3])).toEqual([])
  })

  it('takes any pick within a group and every group at once', () => {
    const find = (picks: Partial<SkillFilter>) =>
      ids(filterSkills(SKILLS, { ...base, ...picks }))
    expect(find({ platforms: ['天猫', '小红书'] })).toEqual(['taobao', 'xhs'])
    expect(find({ shapes: ['landscape', 'portrait'] })).toEqual(['xhs', 'logo'])
    expect(find({ platforms: ['天猫', '小红书'], shapes: ['square'] })).toEqual(
      ['taobao']
    )
    expect(find({ platforms: ['通用'], shapes: ['portrait'] })).toEqual([])
  })

  it('leaves out the user’s skills without platforms or frames once one is picked', () => {
    const fav = { ...base, tab: 'fav' as const, favorites: ['mine-1', 'logo'] }
    expect(ids(filterSkills(SKILLS, fav))).toEqual(['logo', 'mine-1'])
    expect(ids(filterSkills(SKILLS, { ...fav, platforms: ['通用'] }))).toEqual([
      'logo',
    ])
    expect(ids(filterSkills(SKILLS, { ...fav, shapes: ['square'] }))).toEqual([
      'logo',
    ])
  })
})

/* ---------------- the page ---------------- */

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}))

function Library() {
  const search = useSearch({ strict: false }) as {
    tab?: string
    skill?: string
    q?: string
  }
  return <LibraryView tab={search.tab} skillId={search.skill} q={search.q} />
}

function onLibrary(url: string) {
  const root = createRootRoute()
  const draw = createRoute({
    getParentRoute: () => root,
    path: '/draw',
    component: Library,
  })
  const router = createRouter({
    routeTree: root.addChildren([draw]),
    history: createMemoryHistory({ initialEntries: [url] }),
  })
  render(<RouterProvider router={router} />)
  return router
}

const cardNames = () =>
  screen
    .queryAllByRole('article')
    .map((a) => within(a).getByRole('heading').textContent)

beforeEach(() => {
  localStorage.clear()
  useBearDrawStore.setState({ uid: 7, mySkills: [], favorites: [] })
})
afterEach(() => {
  useBearDrawStore.setState({ uid: null, mySkills: [], favorites: [] })
})

describe('the skills page', () => {
  it('opens with the search from the address filled in, and Esc empties it', async () => {
    const user = userEvent.setup()
    const router = onLibrary('/draw?view=skills&q=小红书')
    const box = await screen.findByRole('searchbox', { name: 'Search skills' })
    expect(box).toHaveValue('小红书')
    expect(cardNames()).toContain('小红书封面')
    expect(cardNames()).not.toContain('淘宝主图套图')

    await user.click(box)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('searchbox')).toBeNull()
    expect(cardNames()).toContain('淘宝主图套图')
    await waitFor(() =>
      expect(router.state.location.search).not.toHaveProperty('q')
    )
  })

  it('keeps what is typed in the address', async () => {
    const user = userEvent.setup()
    const router = onLibrary('/draw?view=skills')
    await user.click(
      await screen.findByRole('button', { name: 'Search skills' })
    )
    await user.type(screen.getByRole('searchbox'), '海报')
    expect(screen.getByRole('searchbox')).toHaveValue('海报')
    await waitFor(() =>
      expect(router.state.location.search).toMatchObject({ q: '海报' })
    )
  })

  it('follows the address when its search changes from elsewhere (看一看, back)', async () => {
    useBearDrawStore.setState({
      mySkills: [
        skill('mine-spring', 'mine', {
          name: '春季海报',
          mine: true,
          text: '---\nname: 春季海报\n---\n\n画海报。',
        }),
      ],
    })
    const router = onLibrary('/draw?view=skills&q=小红书')
    const box = await screen.findByRole('searchbox', { name: 'Search skills' })
    expect(box).toHaveValue('小红书')

    await router.navigate({
      to: '/draw',
      search: { view: 'skills', q: '淘宝' } as never,
    })
    await waitFor(() => expect(box).toHaveValue('淘宝'))
    expect(cardNames()).toContain('淘宝主图套图')
    expect(cardNames()).not.toContain('小红书封面')

    // 看一看 after a new skill: 我的, no search
    await router.navigate({
      to: '/draw',
      search: { view: 'skills', tab: 'mine' } as never,
    })
    await waitFor(() => expect(cardNames()).toEqual(['春季海报']))
  })

  it('says the filters found nothing, and clearing them brings the list back', async () => {
    const user = userEvent.setup()
    onLibrary('/draw?view=skills&tab=fav')
    useBearDrawStore.setState({ favorites: ['xhs-cover'] })
    await user.click(await screen.findByRole('button', { name: 'Filter' }))
    await user.click(
      await screen.findByRole('button', { name: 'Wide pictures' })
    )
    expect(
      await screen.findByText('No skills match these filters')
    ).toBeInTheDocument()
    expect(screen.queryByText('No favourites yet')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Done' }))
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(cardNames()).toEqual(['小红书封面'])
  })

  it('keeps a skill from its card without opening it', async () => {
    const user = userEvent.setup()
    const router = onLibrary('/draw?view=skills')
    const fav = await screen.findByRole('button', {
      name: 'Favourite “小红书封面”',
    })
    await user.click(fav)
    expect(fav).toHaveAttribute('aria-pressed', 'true')
    expect(useBearDrawStore.getState().favorites).toEqual(['xhs-cover'])
    expect(router.state.location.search).not.toHaveProperty('skill')
  })
})
