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
import { t } from 'i18next'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import { ToolRow } from '../components/home/tool-row'
import { images } from '../lib/canvas-model'
import { IMAGE_TOOLS } from '../lib/canvas/image-tools'
import { storeAttachments } from '../lib/engine'
import { toolNames } from '../lib/tool-words'
import type { Attachment } from '../types'

/*
 * 「图片工具：」 on the home page (H-29 to H-32): three tools and 更多 with
 * the others; a tool's window takes one picture, and 开始 starts a project
 * with it on the canvas and the tool waiting to open on it.
 */

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}))
vi.mock('../lib/engine', async (original) => ({
  ...(await original<typeof import('../lib/engine')>()),
  storeAttachments: vi.fn(async (files: File[]): Promise<Attachment[]> =>
    files.map((f) => ({ id: `img-${f.name}`, w: 600, h: 800, name: f.name }))
  ),
}))
// thumbnails are read from IndexedDB; this test follows the window
vi.mock('@/features/draw/hooks/use-image-url', () => ({
  useImageUrl: () => undefined,
}))

function onHome() {
  const root = createRootRoute()
  const draw = createRoute({
    getParentRoute: () => root,
    path: '/draw',
    component: ToolRow,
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

/** A touch screen, still preferring reduced motion as test-setup does. */
function touchScreen() {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches:
          query === '(pointer: coarse)' ||
          (query.includes('prefers-reduced-motion') &&
            !query.includes('no-preference')),
        media: query,
        onchange: null,
        addListener: () => undefined,
        removeListener: () => undefined,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        dispatchEvent: () => false,
      }) as MediaQueryList
  )
}

/** The tools' names, read once the language is set up (test-setup). */
const names = () => toolNames(t)
const png = (name: string) => new File(['x'], name, { type: 'image/png' })

async function moreItems() {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'More' }))
  const items = await screen.findAllByRole('menuitem')
  return items.map((i) => i.textContent)
}

beforeEach(() => {
  sessionStorage.clear()
  useBearDrawStore.setState({ uid: null, projects: [], arrival: null })
})
afterEach(() => vi.restoreAllMocks())

describe('the home page’s picture tools', () => {
  test('three tools, and 更多 with every other picture tool and 快捷编辑; no GIF', async () => {
    onHome()
    const front = ['removeBg', 'upscale', 'mockup'] as const
    for (const id of front) {
      expect(
        await screen.findByRole('button', { name: names()[id] })
      ).toBeTruthy()
    }
    const more = await moreItems()
    const others = IMAGE_TOOLS.filter(
      (id) => !(front as readonly string[]).includes(id)
    ).map((id) => names()[id])
    expect([...more].sort()).toEqual([...others, 'Quick edit'].sort())
    expect(more.join(' ')).not.toMatch(/gif/i)
  })

  test('更多 in two groups: the canvas’s own edits, then what the bear redraws', async () => {
    const user = userEvent.setup()
    onHome()
    await user.click(await screen.findByRole('button', { name: 'More' }))
    const menu = await screen.findByRole('menu')
    const groups: string[][] = [[]]
    for (const el of menu.querySelectorAll(
      '[role="menuitem"], [role="separator"]'
    )) {
      if (el.getAttribute('role') === 'separator') groups.push([])
      else groups.at(-1)?.push(el.textContent ?? '')
    }
    const n = names()
    expect(groups).toEqual([
      [
        n.crop,
        n.adjust,
        n.transform,
        n.vectorize,
        n.editText,
        n.splitLayers,
        'Quick edit',
      ],
      [n.erase, n.expand, n.angles, n.moveObject],
    ])
  })

  test('touch screens: 更多 has no 拆分图层', async () => {
    touchScreen()
    onHome()
    const more = await moreItems()
    expect(more).not.toContain(names().splitLayers)
    expect(more).toContain(names().crop)
  })

  test('a picture picked and 开始: a project with it on the canvas, the tool waiting to open on it', async () => {
    const user = userEvent.setup()
    const router = onHome()
    await user.click(
      await screen.findByRole('button', { name: names().removeBg })
    )
    const dialog = await screen.findByRole('dialog', { name: names().removeBg })
    const start = within(dialog).getByRole('button', { name: 'Start' })
    expect(start).toBeDisabled()

    const input = document.querySelector<HTMLInputElement>('input[type="file"]')
    if (!input) throw new Error('no file input')
    await user.upload(input, [png('cup.png')])
    await within(dialog).findByRole('button', { name: 'Remove picture' })
    await user.click(start)

    await waitFor(() => expect(router.state.location.search.p).toBeTruthy())
    const id = router.state.location.search.p as string
    const project = findProject(id)
    expect(project?.title).toBe(names().removeBg)
    const [pic] = images(
      project?.scene ?? { v: 2, background: null, items: [] }
    )
    expect(pic?.img?.id).toBe('img-cup.png')
    expect(useBearDrawStore.getState().arrival).toEqual({
      projectId: id,
      nodeId: pic?.id,
      tool: 'removeBg',
    })
  })

  test('a picture still being stored keeps the window open; another tool’s window starts empty', async () => {
    const user = userEvent.setup()
    let stored: (list: Attachment[]) => void = () => {}
    vi.mocked(storeAttachments).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          stored = resolve
        })
    )
    onHome()
    await user.click(
      await screen.findByRole('button', { name: names().removeBg })
    )
    const dialog = await screen.findByRole('dialog', { name: names().removeBg })
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')
    if (!input) throw new Error('no file input')
    await user.upload(input, [png('cup.png')])
    await within(dialog).findByRole('status', { name: 'Adding picture…' })

    await user.keyboard('{Escape}')
    expect(
      screen.getByRole('dialog', { name: names().removeBg })
    ).toBeInTheDocument()
    stored([{ id: 'img-cup.png', w: 600, h: 800, name: 'cup.png' }])
    await within(dialog).findByRole('button', { name: 'Remove picture' })

    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: names().removeBg })
      ).toBeNull()
    )
    await user.click(screen.getByRole('button', { name: names().upscale }))
    const other = await screen.findByRole('dialog', { name: names().upscale })
    expect(
      within(other).queryByRole('button', { name: 'Remove picture' })
    ).toBeNull()
  })
})
