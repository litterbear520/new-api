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
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import { AssetPicker } from '../components/assets/asset-picker'
import { HomeFeed } from '../components/home/home-feed'
import { LibraryView } from '../components/library/library-view'
import { ProjectWelcome } from '../components/project/asset-note'
import { TitleMenu } from '../components/project/title-menu'
import { DEFAULT_PREFS } from '../constants'
import { readNotes } from '../lib/assets/brand-sync'
import type { BrandKit, Project } from '../types'
import { renderAssets, storedKit } from './assets-page.fixture'
import { fakeIdb } from './fake-idb'

/*
 * Where 我的素材 is reached from (X-11, L-18, L-24) and where each way
 * goes: the home page's third tab, the skills page and 我的素材 linking
 * each other, the project title menu and the empty project's 设置品牌套件
 * in a new tab, the picker's 管理我的素材 and its empty state; and 设为生效
 * turning the brand kit on for this tab's messages.
 */

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), {
    error: vi.fn(),
    warning: vi.fn(),
    success: vi.fn(),
  }),
}))

const idb = fakeIdb()
vi.stubGlobal('indexedDB', idb.indexedDB)

const UID = 7
let opened: ReturnType<typeof vi.spyOn>
const realScrollTo = Element.prototype.scrollTo

beforeEach(() => {
  idb.clear()
  localStorage.clear()
  opened = vi.spyOn(window, 'open').mockReturnValue(null)
  Element.prototype.scrollTo = vi.fn()
  useBearDrawStore.setState({
    uid: UID,
    projects: [],
    brandKit: null,
    prefs: { ...DEFAULT_PREFS },
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  Element.prototype.scrollTo = realScrollTo
  useBearDrawStore.setState({ uid: null, projects: [], brandKit: null })
})

/** `node` on the /draw route. */
function onDraw(node: () => ReactNode, url = '/draw') {
  const root = createRootRoute()
  const draw = createRoute({
    getParentRoute: () => root,
    path: '/draw',
    component: node,
  })
  const router = createRouter({
    routeTree: root.addChildren([draw]),
    history: createMemoryHistory({ initialEntries: [url] }),
  })
  render(<RouterProvider router={router} />)
  return router
}

const empty: Project = {
  id: 'p1',
  title: '海报',
  createdAt: 1,
  updatedAt: 1,
  cost: 0,
  messages: [],
  transcript: [],
  scene: { v: 2, background: null, items: [] },
}

describe('ways into 我的素材', () => {
  test('the home page’s third tab: what it is and 打开我的素材 (L-24)', async () => {
    const user = userEvent.setup()
    onDraw(() => (
      <HomeFeed onUse={vi.fn()} onOpenSkill={vi.fn()} onAddSkill={vi.fn()} />
    ))
    const tabs = await screen.findAllByRole('tab')
    expect(tabs.map((t) => t.textContent)).toEqual([
      'Ideas',
      'Skills',
      'My assets',
    ])
    await user.click(screen.getByRole('tab', { name: 'My assets' }))
    const panel = screen.getByRole('tabpanel')
    expect(within(panel).getByRole('heading').textContent).toBe('My assets')
    expect(
      within(panel).getByRole('link', { name: 'Open My assets' })
    ).toHaveAttribute('href', '/draw?view=assets')
  })

  test('the skills page and 我的素材 link each other (X-11)', async () => {
    onDraw(() => <LibraryView />, '/draw?view=skills')
    expect(
      await screen.findByRole('link', { name: 'My assets' })
    ).toHaveAttribute('href', '/draw?view=assets')
  })

  test('我的素材 links back to the skills', async () => {
    renderAssets('/draw?view=assets', UID)
    expect(await screen.findByRole('link', { name: 'Skills' })).toHaveAttribute(
      'href',
      '/draw?view=skills'
    )
  })

  test('the project title menu opens 我的素材 in a new tab', async () => {
    const user = userEvent.setup()
    onDraw(() => <TitleMenu project={empty} />, '/draw?p=p1')
    await user.click(await screen.findByRole('button', { name: /海报/ }))
    await user.click(await screen.findByRole('menuitem', { name: 'My assets' }))
    expect(opened).toHaveBeenLastCalledWith(
      '/draw?view=assets',
      '_blank',
      'noopener'
    )
  })

  test('an empty project without a brand kit in use: 设置品牌套件 opens the brand kits (L-18)', async () => {
    const user = userEvent.setup()
    const view = render(<ProjectWelcome project={empty} />)
    await user.click(screen.getByRole('button', { name: 'Set up a brand kit' }))
    expect(opened).toHaveBeenLastCalledWith(
      '/draw?view=assets&tab=brand',
      '_blank',
      'noopener'
    )
    view.unmount()

    const kit: BrandKit = {
      name: '北屿',
      colors: [],
      fonts: '',
      tone: '',
      points: [],
      logo: null,
      notes: '',
    }
    useBearDrawStore.setState({ brandKit: kit })
    render(<ProjectWelcome project={empty} />)
    expect(screen.queryByRole('button')).toBe(null)
  })

  test('the picker: 管理我的素材, and 打开我的素材 when the library is empty', async () => {
    const user = userEvent.setup()
    render(
      <AssetPicker open onOpenChange={vi.fn()} use='canvas' onPick={vi.fn()} />
    )
    const dialog = await screen.findByRole('dialog', { name: 'My assets' })
    await waitFor(() =>
      expect(
        within(dialog).getByText(
          'Nothing in My assets yet. Add pictures there, then pick them here.'
        )
      ).toBeTruthy()
    )
    await user.click(
      within(dialog).getByRole('button', { name: 'Open My assets' })
    )
    expect(opened).toHaveBeenLastCalledWith(
      '/draw?view=assets',
      '_blank',
      'noopener'
    )
    opened.mockClear()
    await user.click(
      within(dialog).getByRole('button', { name: 'Manage My assets' })
    )
    expect(opened).toHaveBeenLastCalledWith(
      '/draw?view=assets',
      '_blank',
      'noopener'
    )
  })
})

describe('设为生效 on a brand kit’s card', () => {
  test('turns this tab’s brand switch on, as the old dialog’s 保存 did', async () => {
    const user = userEvent.setup()
    const kit = await storedKit(UID, 'brand', '北屿')
    useBearDrawStore.getState().setPrefs({ brand: false })
    renderAssets('/draw?view=assets&tab=brand', UID)
    await user.click(
      await screen.findByRole('button', {
        name: 'Use “北屿” as the brand kit',
      })
    )
    await waitFor(() => expect(readNotes(UID)?.activeBrand).toBe(kit.id))
    await waitFor(() =>
      expect(useBearDrawStore.getState().prefs.brand).toBe(true)
    )
    expect(useBearDrawStore.getState().brandKit?.name).toBe('北屿')
  })

  test('停用 leaves the switch as it is', async () => {
    const user = userEvent.setup()
    const kit = await storedKit(UID, 'brand', '北屿')
    const { setActiveBrand } = await import('../lib/assets/brand-sync')
    await setActiveBrand(UID, kit.id)
    useBearDrawStore.getState().setPrefs({ brand: false })
    renderAssets('/draw?view=assets&tab=brand', UID)
    await user.click(
      await screen.findByRole('button', { name: 'Stop using “北屿”' })
    )
    await waitFor(() => expect(readNotes(UID)?.activeBrand).toBe(null))
    expect(useBearDrawStore.getState().prefs.brand).toBe(false)
  })
})
