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
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ThemeProvider } from '@/context/theme-provider'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import { Composer } from '../components/composer/composer'
import { HomeView } from '../components/home/home-view'
import { DEFAULT_PREFS, IMAGE_MODEL_META } from '../constants'
import type { ImageModelOption } from '../hooks/use-env'
import { send } from '../lib/engine'
import { readImageModelPick, writeImageModelPick } from '../lib/image-model'

/*
 * 出图模型 on the composer (G-30, G-31, G-33, G-34, P-16): 自动 first and
 * picked by default, then the models this account has; the pick goes with
 * each message and is kept per project in this tab.
 */

vi.mock('../lib/engine', async (original) => ({
  ...(await original<typeof import('../lib/engine')>()),
  storeAttachments: vi.fn(async () => []),
  estimatePicture: vi.fn(() => 0.03),
  isBusy: vi.fn(() => false),
  createProject: vi.fn(() => ({ id: 'p-new' })),
  send: vi.fn(() => true),
}))

const option = (id: string): ImageModelOption => ({
  id,
  name: IMAGE_MODEL_META[id]?.name ?? id,
  short: IMAGE_MODEL_META[id]?.short ?? id,
  note: IMAGE_MODEL_META[id]?.note,
  tag: IMAGE_MODEL_META[id]?.tag,
})

const env = {
  uid: 1,
  imageModels: [] as ImageModelOption[],
  brainModels: [],
  prices: new Map(),
  groupRatio: 1,
  balanceUsd: 10,
  loading: false,
  failed: false,
}
vi.mock('../hooks/use-env', () => ({ useBearDrawEnv: () => env }))

const ACCOUNT = ['gpt-image-2.6-sunburst', 'gpt-image-2.6-flare', 'seedream-x']

beforeEach(() => {
  env.imageModels = ACCOUNT.map(option)
  sessionStorage.clear()
  useBearDrawStore.setState({
    prefs: { ...DEFAULT_PREFS },
    brandKit: null,
    mySkills: [],
    live: {},
    projects: [],
  })
})

afterEach(() => {
  vi.mocked(send).mockClear()
})

function dock(projectId = 'p1') {
  const onSend = vi.fn()
  const view = render(
    <Composer variant='dock' projectId={projectId} onSend={onSend} />
  )
  return { onSend, view, user: userEvent.setup() }
}

const chip = (name = 'Auto') =>
  screen.getByRole('button', { name: `Image model: ${name}` })

/** The menu's rows as the user reads them, the checked one marked. */
async function openMenu(
  user: ReturnType<typeof userEvent.setup>,
  name?: string
) {
  await user.click(chip(name))
  const rows = await screen.findAllByRole('menuitemradio')
  return rows.map(
    (r) =>
      `${r.querySelector('.bd-mi-name')?.textContent}${r.getAttribute('aria-checked') === 'true' ? ' ✓' : ''}`
  )
}

async function pick(user: ReturnType<typeof userEvent.setup>, row: RegExp) {
  await user.click(screen.getByRole('menuitemradio', { name: row }))
}

async function sendText(
  user: ReturnType<typeof userEvent.setup>,
  text: string
) {
  const box = screen.getByRole('textbox', {
    name: 'Describe what you want to design',
  })
  await user.type(box, text)
  await user.keyboard('{Enter}')
}

describe('the image model menu', () => {
  it('lists 自动 first and checked, then only the models this account has', async () => {
    const { user } = dock()
    expect(await openMenu(user)).toEqual([
      'Auto ✓',
      'GPT Image 2.6 SunburstRecommended',
      'GPT Image 2.6 Flare',
      // one the page does not know, by its own name, last
      'seedream-x',
    ])
    // 自动 says what it draws with
    expect(
      screen.getByRole('menuitemradio', { name: /^Auto/ }).textContent
    ).toContain('GPT Image 2.6 Sunburst')
  })

  it('自动 says it is the default, one fixed model: 「默认 · 模型名」 (12-02)', async () => {
    const { user } = dock()
    await openMenu(user)
    const auto = screen.getByRole('menuitemradio', { name: /^Auto/ })
    expect(auto.querySelector('.bd-mi-desc')?.textContent).toBe(
      'Default · GPT Image 2.6 Sunburst'
    )
  })

  it('自动 on an account without the recommended model: the model it draws with', async () => {
    env.imageModels = [option('gpt-image-2.6-flare')]
    const { user } = dock()
    await openMenu(user)
    const auto = screen.getByRole('menuitemradio', { name: /^Auto/ })
    expect(auto.querySelector('.bd-mi-desc')?.textContent).toBe(
      'Default · GPT Image 2.6 Flare'
    )
  })

  it('shows with only one model: 自动 and that one', async () => {
    env.imageModels = [option('gpt-image-2.6-flare')]
    const { user } = dock()
    expect(await openMenu(user)).toEqual(['Auto ✓', 'GPT Image 2.6 Flare'])
  })

  it('sends nothing for 自动, and the picked model with every message after', async () => {
    const { onSend, user } = dock()
    await sendText(user, 'a cup')
    expect(onSend.mock.calls[0][0]).not.toHaveProperty('imageModel')

    await openMenu(user)
    await pick(user, /^GPT Image 2.6 Flare/)
    expect(chip('GPT Image 2.6 Flare')).toHaveTextContent('Flare 2.6')
    await sendText(user, 'a mug')
    await sendText(user, 'a plate')
    expect(onSend.mock.calls[1][0]).toMatchObject({
      imageModel: 'gpt-image-2.6-flare',
    })
    // unlike the ratio, it stays picked for the next message
    expect(onSend.mock.calls[2][0]).toMatchObject({
      imageModel: 'gpt-image-2.6-flare',
    })

    // back to 自动
    await openMenu(user, 'GPT Image 2.6 Flare')
    await pick(user, /^Auto/)
    await sendText(user, 'a bowl')
    expect(onSend.mock.calls[3][0]).not.toHaveProperty('imageModel')
  })

  it('folds once a row is picked, 自动 or a model (J)', async () => {
    const { user } = dock()
    await openMenu(user)
    await pick(user, /^GPT Image 2.6 Flare/)
    await waitFor(() => expect(screen.queryByRole('menuitemradio')).toBeNull())
    expect(chip('GPT Image 2.6 Flare')).toBeVisible()
    await openMenu(user, 'GPT Image 2.6 Flare')
    await pick(user, /^Auto/)
    await waitFor(() => expect(screen.queryByRole('menuitemradio')).toBeNull())
    expect(chip()).toBeVisible()
  })

  it('picking another model leaves a message already sent as it was', async () => {
    const { onSend, user } = dock()
    await openMenu(user)
    await pick(user, /^GPT Image 2.6 Flare/)
    await sendText(user, 'a cup')
    const first = structuredClone(onSend.mock.calls[0][0])
    await openMenu(user, 'GPT Image 2.6 Flare')
    await pick(user, /^GPT Image 2.6 Sunburst/)
    expect(onSend.mock.calls[0][0]).toEqual(first)
    expect(first.imageModel).toBe('gpt-image-2.6-flare')
  })

  it('is kept per project in this tab: a reload keeps it, another project or a new tab starts at 自动', async () => {
    const { user, view } = dock('p1')
    await openMenu(user)
    await pick(user, /^GPT Image 2.6 Flare/)
    view.unmount()

    // the same project again (reload, or back from another project)
    const again = dock('p1')
    expect(chip('GPT Image 2.6 Flare')).toBeVisible()
    again.view.unmount()

    // another project
    const other = dock('p2')
    expect(chip()).toBeVisible()
    other.view.unmount()

    // a new tab has its own (empty) sessionStorage
    sessionStorage.clear()
    dock('p1')
    expect(chip()).toBeVisible()
  })

  it('goes back to 自动, without an error, when the account no longer has the model', async () => {
    sessionStorage.setItem('bear-draw.imageModel:p1', 'gpt-image-2.5-flare')
    const { onSend, user } = dock('p1')
    expect(chip()).toBeVisible()
    expect(await openMenu(user)).toContain('Auto ✓')
    await user.keyboard('{Escape}')
    await sendText(user, 'a cup')
    expect(onSend.mock.calls[0][0]).not.toHaveProperty('imageModel')
  })
})

function renderHome() {
  const root = createRootRoute()
  const draw = createRoute({
    getParentRoute: () => root,
    path: '/draw',
    component: () => (
      <QueryClientProvider client={new QueryClient()}>
        <ThemeProvider>
          <div data-slot='console-scroller'>
            <HomeView />
          </div>
        </ThemeProvider>
      </QueryClientProvider>
    ),
  })
  const router = createRouter({
    routeTree: root.addChildren([draw]),
    history: createMemoryHistory({ initialEntries: ['/draw'] }),
  })
  render(<RouterProvider router={router} />)
  return router
}

describe('the home page', () => {
  it('takes the model picked there into the project it starts', async () => {
    const user = userEvent.setup()
    const router = renderHome()
    await waitFor(() => chip())
    await openMenu(user)
    await pick(user, /^GPT Image 2.6 Flare/)
    await sendText(user, 'a cup')

    expect(vi.mocked(send)).toHaveBeenCalledWith(
      'p-new',
      expect.objectContaining({ imageModel: 'gpt-image-2.6-flare' })
    )
    expect(readImageModelPick('p-new')).toBe('gpt-image-2.6-flare')
    await waitFor(() =>
      expect(router.state.location.search).toEqual({ p: 'p-new' })
    )
  })
})

describe('a pick this tab cannot store (C)', () => {
  // fable--break-image-model-storage
  it('with sessionStorage full, the pick made is the one read back and shown', async () => {
    sessionStorage.setItem('bear-draw.imageModel:p1', 'gpt-image-2.6-sunburst')
    const full = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new DOMException('full', 'QuotaExceededError')
      })
    try {
      writeImageModelPick('p1', 'gpt-image-2.6-flare')
      const got = readImageModelPick('p1')
      expect(
        `pick-with-full-storage actual=${got} expected=gpt-image-2.6-flare`
      ).toBe(
        'pick-with-full-storage actual=gpt-image-2.6-flare expected=gpt-image-2.6-flare'
      )
      // the same through the menu, on another project
      const { user } = dock('p2')
      await openMenu(user)
      await pick(user, /^GPT Image 2.6 Flare/)
      expect(chip('GPT Image 2.6 Flare')).toBeVisible()
      expect(readImageModelPick('p2')).toBe('gpt-image-2.6-flare')
    } finally {
      full.mockRestore()
    }
    // stored again: storage holds it from now on
    writeImageModelPick('p1', null)
    writeImageModelPick('p2', null)
    expect(readImageModelPick('p1')).toBeNull()
    expect(readImageModelPick('p2')).toBeNull()
  })
})
