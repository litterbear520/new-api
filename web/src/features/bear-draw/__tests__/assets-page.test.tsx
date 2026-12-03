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
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { SidebarProvider } from '@/components/ui/sidebar'
import { getImageBlob } from '@/features/draw/lib/storage'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import { BearDraw, type BearDrawSearch } from '../index'
import { deleteFile, loadFiles } from '../lib/assets/files'
import { loadKit, loadKits, saveKit } from '../lib/assets/kits'
import { images } from '../lib/canvas-model'
import type { Project } from '../types'
import {
  libraryFile,
  randomPng,
  renderAssets,
  storedKit,
} from './assets-page.fixture'
import { picture, scene } from './canvas-fixture'
import { fakeIdb } from './fake-idb'

/*
 * 我的素材 (batch ⑥ step 4): the list (L-01 to L-05), a kit's page (L-06
 * to L-14), 已上传和生成的文件 (L-16, L-17), the brand kit in use, and
 * two accounts on one browser (L-23), driven as the user does.
 */

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), {
    error: vi.fn(),
    warning: vi.fn(),
    success: vi.fn(),
  }),
}))
vi.mock('@/features/draw/lib/images', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/images')>()),
  // Decoding needs a real browser; the bytes are what this test follows.
  prepareImage: vi.fn(async () => ({
    w: 16,
    h: 16,
    thumb: new Blob(['small'], { type: 'image/webp' }),
    clear: false,
  })),
}))

// The account's drawing models, and this browser's projects read.
const env = vi.hoisted(() => ({
  uid: 7,
  imageModels: [] as { id: string }[],
  brainModels: [],
  prices: new Map(),
  groupRatio: 1,
  balanceUsd: 10,
  loading: false,
  failed: false,
}))
vi.mock('../hooks/use-env', async (original) => ({
  ...(await original<typeof import('../hooks/use-env')>()),
  useBearDrawEnv: () => env,
}))
vi.mock('../hooks/use-persistence', async (original) => ({
  ...(await original<typeof import('../hooks/use-persistence')>()),
  useBearDrawPersistence: () => 'ready',
}))

const idb = fakeIdb()
vi.stubGlobal('indexedDB', idb.indexedDB)

const UID = 7
const brandKey = (uid: number) => `bear-draw.brand.${uid}`
const said = () => screen.getByRole('status')

beforeEach(() => {
  idb.clear()
  localStorage.clear()
  vi.mocked(toast.error).mockClear()
  vi.mocked(toast.warning).mockClear()
  vi.mocked(toast).mockClear()
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: vi.fn(() => `blob:${Math.random()}`),
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.stubGlobal('indexedDB', idb.indexedDB)
  useBearDrawStore.setState({ uid: null, projects: [], brandKit: null })
})

const project = (id: string, title: string, items = scene([])): Project => ({
  id,
  title,
  createdAt: 1,
  updatedAt: 1,
  cost: 0,
  messages: [],
  transcript: [],
  scene: items,
})

describe('the list', () => {
  test('four tabs; the address keeps the one shown (L-01)', async () => {
    const user = userEvent.setup()
    const router = renderAssets('/draw?view=assets&tab=product', UID)
    const tabs = await screen.findAllByRole('tab')
    expect(tabs.map((t) => t.textContent)).toEqual([
      'Brand kits',
      'Characters',
      'Products',
      'Custom',
    ])
    expect(screen.getByRole('tab', { name: 'Products' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    await user.click(screen.getByRole('tab', { name: 'Characters' }))
    await waitFor(() =>
      expect(router.state.location.search).toEqual({
        view: 'assets',
        tab: 'character',
      })
    )
    expect(screen.getByRole('tab', { name: 'Characters' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
  })

  test('an empty tab says what it is for and offers New once (L-02)', async () => {
    renderAssets('/draw?view=assets&tab=character', UID)
    expect(await screen.findByText('Save your characters')).toBeTruthy()
    expect(
      screen.getByText(
        'Keep how a character looks, so it stays the same in every project.'
      )
    ).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'New asset' })).toHaveLength(1)
  })

  test('a tab with kits offers New beside the tabs', async () => {
    await storedKit(UID, 'character', '阿熊')
    renderAssets('/draw?view=assets&tab=character', UID)
    expect(await screen.findByText('阿熊')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'New asset' })).toHaveLength(1)
    expect(screen.queryByText('Save your characters')).toBeNull()
  })

  test('New makes an empty kit of the tab with its groups and opens it (L-03)', async () => {
    const user = userEvent.setup()
    const router = renderAssets('/draw?view=assets&tab=product', UID)
    await user.click(
      (await screen.findAllByRole('button', { name: 'New asset' }))[0]
    )
    const name = await screen.findByRole('textbox', { name: 'Asset name' })
    expect(name).toHaveValue('')
    expect(name).toHaveAttribute('placeholder', 'Untitled')
    const [stored] = await loadKits(UID)
    expect(stored.kit.kind).toBe('product')
    expect(router.state.location.search).toEqual({
      view: 'assets',
      kit: stored.kit.id,
    })
    expect(
      screen
        .getAllByRole('textbox', { name: 'Group name' })
        .map((g) => (g as HTMLInputElement).value)
    ).toEqual(['Product pictures', 'Reference images'])
  })

  test('Delete asks once, naming the kit; its files stay (L-04, L-05)', async () => {
    const user = userEvent.setup()
    const file = await libraryFile(UID, 'cup.png')
    await storedKit(UID, 'custom', '小熊杯', [file.id])
    renderAssets('/draw?view=assets&tab=custom', UID)
    expect(await screen.findByText('小熊杯')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Delete “小熊杯”' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText('Delete “小熊杯”?')).toBeTruthy()
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(screen.queryByText('小熊杯')).toBeNull())
    expect(await loadKits(UID)).toEqual([])
    expect((await loadFiles(UID)).map((f) => f.id)).toEqual([file.id])
  })

  test('a brand kit is made the one in use, then stopped; the planner’s key follows', async () => {
    const user = userEvent.setup()
    await storedKit(UID, 'brand', '北屿')
    await storedKit(UID, 'brand', '南风')
    renderAssets('/draw?view=assets', UID)
    await user.click(
      await screen.findByRole('button', { name: 'Use “南风” as the brand kit' })
    )
    await waitFor(() =>
      expect(
        JSON.parse(localStorage.getItem(brandKey(UID)) ?? 'null')
      ).toMatchObject({
        name: '南风',
        colors: [],
        logo: null,
      })
    )
    expect(useBearDrawStore.getState().brandKit?.name).toBe('南风')
    const card = (name: string) =>
      screen.getByText(name).closest('article') as HTMLElement
    await waitFor(() =>
      expect(within(card('南风')).getByText('In use')).toBeTruthy()
    )
    expect(within(card('北屿')).queryByText('In use')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Stop using “南风”' }))
    await waitFor(() => expect(localStorage.getItem(brandKey(UID))).toBeNull())
    expect(useBearDrawStore.getState().brandKit).toBeNull()
    await waitFor(() => expect(screen.queryByText('In use')).toBeNull())
  })

  test('two accounts on one browser each see only their own kits (L-23)', async () => {
    await storedKit(UID, 'custom', '我的')
    await storedKit(8, 'custom', '别人的')
    renderAssets('/draw?view=assets&tab=custom', 8)
    expect(await screen.findByText('别人的')).toBeTruthy()
    expect(screen.queryByText('我的')).toBeNull()
  })
})

describe('已上传和生成的文件 (L-16, L-17)', () => {
  async function openFiles() {
    const user = userEvent.setup()
    await user.click(await screen.findByText('Uploaded and generated files'))
    return user
  }

  test('a file still in a kit is not deleted; the page names the kit', async () => {
    const file = await libraryFile(UID, 'logo.png')
    await storedKit(UID, 'custom', '小熊杯', [file.id])
    renderAssets('/draw?view=assets&tab=custom', UID)
    const user = await openFiles()
    const del = await screen.findByRole('button', {
      name: 'Delete file “logo.png”',
    })
    // Said before the press too.
    expect(del).toHaveAttribute(
      'title',
      '“logo.png” is still in “小熊杯”. Remove it from those groups first.'
    )
    await user.click(del)
    expect(toast.error).toHaveBeenCalledWith(
      '“logo.png” is still in “小熊杯”. Remove it from those groups first.'
    )
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect((await loadFiles(UID)).map((f) => f.id)).toEqual([file.id])
  })

  test('a picture on a canvas is not deleted here; the page names its project', async () => {
    const p = project(
      'p1',
      '夏日海报',
      scene([picture('a', { label: 'cat.png' })])
    )
    renderAssets('/draw?view=assets&tab=custom', UID, [p])
    const user = await openFiles()
    const del = await screen.findByRole('button', {
      name: 'Delete file “cat.png”',
    })
    expect(del).toHaveAttribute(
      'title',
      '“cat.png” is used in the project “夏日海报”. Delete it on that project’s canvas.'
    )
    await user.click(del)
    expect(toast.error).toHaveBeenCalledWith(
      '“cat.png” is used in the project “夏日海报”. Delete it on that project’s canvas.'
    )
  })

  test('a file in no kit goes after one confirm', async () => {
    await libraryFile(UID, 'spare.png')
    renderAssets('/draw?view=assets&tab=custom', UID)
    const user = await openFiles()
    const del = await screen.findByRole('button', {
      name: 'Delete file “spare.png”',
    })
    expect(del).toHaveAttribute('title', 'Delete file')
    await user.click(del)
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(async () => expect(await loadFiles(UID)).toEqual([]))
  })
})

describe('a kit’s page', () => {
  async function openKit(kit: { id: string }) {
    const router = renderAssets(`/draw?view=assets&kit=${kit.id}`, UID)
    const name = await screen.findByRole('textbox', { name: 'Asset name' })
    return { router, name }
  }

  test('typing saves after a pause: Saving…, then Saved (L-07)', async () => {
    const user = userEvent.setup()
    const kit = await storedKit(UID, 'character', '')
    const { name } = await openKit(kit)
    await user.type(name, '小熊')
    expect(said()).toHaveTextContent('Saving…')
    await waitFor(() => expect(said()).toHaveTextContent('Saved'))
    expect((await loadKit(UID, kit.id))?.kit.name).toBe('小熊')
  })

  test('返回我的素材 saves first, then shows the list with the new name (L-06)', async () => {
    const user = userEvent.setup()
    const kit = await storedKit(UID, 'character', '')
    const { router, name } = await openKit(kit)
    await user.type(name, '阿熊')
    await user.click(screen.getByRole('button', { name: 'Back to My assets' }))
    await waitFor(() =>
      expect(router.state.location.search).toEqual({
        view: 'assets',
        tab: 'character',
      })
    )
    expect(await screen.findByText('阿熊')).toBeTruthy()
    expect((await loadKit(UID, kit.id))?.kit.name).toBe('阿熊')
  })

  test('saved in another tab first: saving stops until Load the latest (L-08)', async () => {
    const user = userEvent.setup()
    const kit = await storedKit(UID, 'character', '旧名')
    const { name } = await openKit(kit)
    // Another tab saves first; its message has not arrived.
    await saveKit(UID, { ...kit, name: '他们的' }, 2)
    await user.type(name, '一')
    expect(
      await screen.findByText('This asset was updated in another window')
    ).toBeTruthy()
    // Said once, beside the name; no toast says it again.
    expect(toast.warning).not.toHaveBeenCalled()
    // Stopped: a further change is not even tried.
    await user.type(name, '二')
    expect(
      screen.getByText('This asset was updated in another window')
    ).toBeTruthy()
    expect(screen.queryByText('Saving…')).toBeNull()
    await new Promise((r) => setTimeout(r, 400))
    expect((await loadKit(UID, kit.id))?.kit.name).toBe('他们的')

    await user.click(screen.getByRole('button', { name: 'Load the latest' }))
    await waitFor(() => expect(name).toHaveValue('他们的'))
    await user.type(name, '三')
    await waitFor(() => expect(said()).toHaveTextContent('Saved'))
    expect((await loadKit(UID, kit.id))?.kit.name).toBe('他们的三')
  })

  test('saving stopped: 返回我的素材 leaves at once; 使用此素材创建项目 waits for Load the latest', async () => {
    const user = userEvent.setup()
    const kit = await storedKit(UID, 'character', '旧名')
    const { router, name } = await openKit(kit)
    await saveKit(UID, { ...kit, name: '他们的' }, 2)
    await user.type(name, '一')
    await screen.findByText('This asset was updated in another window')
    const start = screen.getByRole('button', {
      name: 'Create a project with this asset',
    })
    expect(start).toBeDisabled()
    expect(start.parentElement).toHaveAttribute(
      'title',
      'Load the latest first'
    )
    await user.click(screen.getByRole('button', { name: 'Back to My assets' }))
    await waitFor(() =>
      expect(router.state.location.search).toEqual({
        view: 'assets',
        tab: 'character',
      })
    )
    // What was typed here is left behind; the other tab's save stays.
    expect(await screen.findByText('他们的')).toBeTruthy()
    expect((await loadKit(UID, kit.id))?.kit.name).toBe('他们的')
  })

  test('another tab’s save shows here at once while nothing is unsaved', async () => {
    const kit = await storedKit(UID, 'product', '杯子')
    const { name } = await openKit(kit)
    const saved = await saveKit(UID, { ...kit, name: '保温杯' }, 2)
    if (!saved.ok) throw new Error(saved.why)
    const otherTab = new BroadcastChannel('bear-draw.assets')
    otherTab.postMessage({ id: kit.id, rev: saved.rev, uid: UID })
    await waitFor(() => expect(name).toHaveValue('保温杯'))
    expect(
      screen.queryByText('This asset was updated in another window')
    ).toBeNull()
    otherTab.close()
  })

  test('another tab’s save read in while typing here: what was typed stays, and saving stops (L-08)', async () => {
    const kit = await storedKit(UID, 'custom', '之前')
    const { name } = await openKit(kit)
    const saved = await saveKit(UID, { ...kit, name: '他们的' }, 2)
    if (!saved.ok) throw new Error(saved.why)
    const release = idb.hold('xiaoxiong-assets', 'kits')
    const otherTab = new BroadcastChannel('bear-draw.assets')
    try {
      otherTab.postMessage({ id: kit.id, rev: saved.rev, uid: UID })
      // This page is reading the other tab's save, and the user types.
      await waitFor(() =>
        expect(idb.queued('xiaoxiong-assets')).toBeGreaterThanOrEqual(2)
      )
      fireEvent.change(name, { target: { value: '我的' } })
    } finally {
      release()
      otherTab.close()
    }
    expect(
      await screen.findByText('This asset was updated in another window')
    ).toBeTruthy()
    await new Promise((r) => setTimeout(r, 400))
    expect(name).toHaveValue('我的')
    expect((await loadKit(UID, kit.id))?.kit.name).toBe('他们的')
  })

  test('使用此素材创建项目 waits for an upload under way and its save; the button says so (L-15)', async () => {
    const user = userEvent.setup()
    const kit = await storedKit(UID, 'product', '杯子')
    const { router } = await openKit(kit)
    const release = idb.hold('xiaoxiong-draw', 'images')
    try {
      await user.upload(
        screen.getByTestId('asset-upload'),
        randomPng('cup.png')
      )
      await user.click(
        screen.getByRole('button', { name: 'Create a project with this asset' })
      )
      expect(
        await screen.findByRole('button', { name: 'Waiting for the upload…' })
      ).toBeDisabled()
      await new Promise((r) => setTimeout(r, 50))
      expect(router.state.location.search).not.toHaveProperty('p')
    } finally {
      release()
    }
    await waitFor(() =>
      expect(router.state.location.search).toHaveProperty('p')
    )
    const id = (router.state.location.search as { p: string }).p
    const made = useBearDrawStore.getState().projects.find((p) => p.id === id)
    expect(images(made?.scene ?? scene([]))).toHaveLength(1)
    expect((await loadKit(UID, kit.id))?.kit.groups[0].files).toHaveLength(1)
  })

  test('uploads take pictures only; each goes into the first group (L-10)', async () => {
    const user = userEvent.setup({ applyAccept: false })
    const kit = await storedKit(UID, 'product', '杯子')
    await openKit(kit)
    expect(
      screen.getByText('Pictures added here go into “Product pictures”')
    ).toBeTruthy()
    const png = randomPng('pixels.png')
    const text = new File(['hello'], 'notes.txt', { type: 'text/plain' })
    const video = new File([new Uint8Array([0, 0, 0, 24])], 'clip.mp4', {
      type: 'video/mp4',
    })
    await user.upload(screen.getByTestId('asset-upload'), [text, png, video])
    expect(await screen.findByRole('img', { name: 'pixels.png' })).toBeTruthy()
    expect(toast.error).toHaveBeenCalledWith(
      'Some files were skipped: this page takes PNG, JPEG, WebP, GIF, BMP, AVIF and HEIC pictures.'
    )
    await waitFor(() => expect(said()).toHaveTextContent('Saved'))
    const [file] = await loadFiles(UID)
    expect(file.name).toBe('pixels.png')
    expect((await getImageBlob(file.id, 'full'))?.size).toBe(png.size)
    expect((await loadKit(UID, kit.id))?.kit.groups[0].files).toEqual([file.id])
  })

  test('a file over 32 MB is refused and named', async () => {
    const user = userEvent.setup()
    const kit = await storedKit(UID, 'custom', '大图')
    await openKit(kit)
    const big = randomPng('big.png')
    Object.defineProperty(big, 'size', { value: 32 * 1024 * 1024 + 1 })
    await user.upload(screen.getByTestId('asset-upload'), big)
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        '“big.png” is over 32 MB and was not added'
      )
    )
    expect(await loadFiles(UID)).toEqual([])
  })

  test('a group is renamed; an emptied name is not saved and comes back (L-12)', async () => {
    const user = userEvent.setup()
    const kit = await storedKit(UID, 'character', '阿熊')
    await openKit(kit)
    const group = screen.getAllByRole('textbox', { name: 'Group name' })[0]
    await user.clear(group)
    await user.type(group, '正面')
    await waitFor(() => expect(said()).toHaveTextContent('Saved'))
    expect((await loadKit(UID, kit.id))?.kit.groups[0].name).toBe('正面')
    await user.clear(group)
    fireEvent.blur(group)
    expect(group).toHaveValue('正面')
    expect((await loadKit(UID, kit.id))?.kit.groups[0].name).toBe('正面')
  })

  test('从分组移除 takes the file out of the group; the file stays (L-14)', async () => {
    const user = userEvent.setup()
    const file = await libraryFile(UID, 'face.png')
    const kit = await storedKit(UID, 'character', '阿熊', [file.id])
    await openKit(kit)
    expect(await screen.findByRole('img', { name: 'face.png' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Remove from group' }))
    expect(screen.queryByRole('img', { name: 'face.png' })).toBeNull()
    await waitFor(() => expect(said()).toHaveTextContent('Saved'))
    expect((await loadKit(UID, kit.id))?.kit.groups[0].files).toEqual([])
    expect((await loadFiles(UID)).map((f) => f.id)).toEqual([file.id])
  })

  test('a file deleted in another tab while it is picked is not added, and the page says so', async () => {
    const user = userEvent.setup()
    const file = await libraryFile(UID, 'gone.png')
    const kit = await storedKit(UID, 'product', '小熊杯')
    await openKit(kit)
    await user.click(
      screen.getByRole('button', { name: 'Add pictures to “Reference images”' })
    )
    const dialog = await screen.findByRole('dialog', { name: 'Add pictures' })
    await user.click(
      await within(dialog).findByRole('button', { name: 'gone.png' })
    )
    // Another tab deletes it before this one adds it.
    expect(await deleteFile(UID, file.id)).toEqual({ ok: true })
    await user.click(
      within(dialog).getByRole('button', { name: 'Add to group' })
    )
    await waitFor(() =>
      expect(toast.warning).toHaveBeenCalledWith(
        'The file was deleted in another window and was not added'
      )
    )
    expect((await loadKit(UID, kit.id))?.kit.groups[1].files).toEqual([])
  })
})

describe('a brand kit’s page', () => {
  test('says whether it is in use and switches it, as its card does', async () => {
    const user = userEvent.setup()
    const kit = await storedKit(UID, 'brand', '北屿')
    renderAssets(`/draw?view=assets&kit=${kit.id}`, UID)
    await user.click(
      await screen.findByRole('button', { name: 'Use “北屿” as the brand kit' })
    )
    await waitFor(() => expect(screen.getByText('In use')).toBeTruthy())
    expect(
      JSON.parse(localStorage.getItem(brandKey(UID)) ?? 'null')
    ).toMatchObject({ name: '北屿' })
    expect(toast).toHaveBeenCalledWith('“北屿” is now the brand kit in use')

    await user.click(screen.getByRole('button', { name: 'Stop using “北屿”' }))
    await waitFor(() => expect(screen.queryByText('In use')).toBeNull())
    expect(localStorage.getItem(brandKey(UID))).toBeNull()
    expect(
      screen.getByRole('button', { name: 'Use “北屿” as the brand kit' })
    ).toBeTruthy()
  })

  test('the first brand kit, made with New, opens saying it is in use', async () => {
    const user = userEvent.setup()
    renderAssets('/draw?view=assets&tab=brand', UID)
    await user.click(
      (await screen.findAllByRole('button', { name: 'New asset' }))[0]
    )
    await screen.findByRole('textbox', { name: 'Asset name' })
    expect(await screen.findByText('In use')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Stop using “Untitled”' })
    ).toBeTruthy()
  })

  test('the first logo, the one the planner uses, is marked', async () => {
    const first = await libraryFile(UID, 'mark.png')
    const second = await libraryFile(UID, 'wordmark.png')
    const kit = await storedKit(UID, 'brand', '北屿', [first.id, second.id])
    renderAssets(`/draw?view=assets&kit=${kit.id}`, UID)
    const marks = await screen.findAllByText('Main logo')
    expect(marks).toHaveLength(1)
    expect(marks[0].closest('[data-file]')).toHaveAttribute(
      'data-file',
      first.id
    )
  })
})

describe('导入 URL (L-11)', () => {
  const reply = (
    body: Uint8Array | string,
    headers: Record<string, string> = {}
  ) =>
    ({
      ok: true,
      headers: new Headers(headers),
      body: new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(
            typeof body === 'string' ? new TextEncoder().encode(body) : body
          )
          c.close()
        },
      }),
    }) as unknown as Response

  async function importing(href: string) {
    const user = userEvent.setup()
    const kit = await storedKit(UID, 'custom', '网图')
    renderAssets(`/draw?view=assets&kit=${kit.id}`, UID)
    await user.click(await screen.findByRole('button', { name: 'Import URL' }))
    await user.type(screen.getByRole('textbox', { name: 'Picture link' }), href)
    await user.click(screen.getByRole('button', { name: 'Import' }))
    return kit
  }

  test('a link that is not https', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    await importing('http://example.com/a.png')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter a link that starts with https://'
    )
    expect(fetch).not.toHaveBeenCalled()
  })

  test('a file over 32 MB, by its stated size', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        reply('x', { 'content-length': String(40 * 1024 * 1024) })
      )
    )
    await importing('https://example.com/huge.png')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The file is over 32 MB'
    )
  })

  test('a link that is not a picture (a page, a video)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        reply('<!doctype html><p>hi', { 'content-type': 'text/html' })
      )
    )
    await importing('https://example.com/page')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This link is not a picture.'
    )
  })

  test('a site that does not let the page read it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      })
    )
    await importing('https://example.com/a.png')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Many sites do not let other pages read their pictures. Save the picture to your computer, then use Upload files.'
    )
  })

  test('closed while reading: the read stops, and the window opened again is left alone', async () => {
    const user = userEvent.setup()
    const kit = await storedKit(UID, 'custom', '网图')
    renderAssets(`/draw?view=assets&kit=${kit.id}`, UID)
    const open = await screen.findByRole('button', { name: 'Import URL' })
    let finish!: (r: Response) => void
    let signal: AbortSignal | null | undefined
    vi.stubGlobal(
      'fetch',
      vi.fn((_: string, init?: RequestInit) => {
        signal = init?.signal
        return new Promise<Response>((resolve) => {
          finish = resolve
        })
      })
    )
    await user.click(open)
    await user.type(
      screen.getByRole('textbox', { name: 'Picture link' }),
      'https://example.com/first.png'
    )
    await user.click(screen.getByRole('button', { name: 'Import' }))
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(signal?.aborted).toBe(true)

    await user.click(open)
    const box = screen.getByRole('textbox', { name: 'Picture link' })
    await user.clear(box)
    await user.type(box, 'https://example.com/second.png')
    expect(screen.getByRole('button', { name: 'Import' })).toBeEnabled()
    // The first link answers after all.
    finish(
      reply(new Uint8Array(await randomPng('first.png').arrayBuffer()), {
        'content-type': 'image/png',
      })
    )
    await new Promise((r) => setTimeout(r, 200))
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(box).toHaveValue('https://example.com/second.png')
    expect(screen.queryByRole('alert')).toBeNull()
    expect((await loadKit(UID, kit.id))?.kit.groups[0].files).toEqual([])
    expect(await loadFiles(UID)).toEqual([])
  })

  test('a readable picture goes into the first group, typed by its bytes', async () => {
    const png = new Uint8Array(await randomPng('x.png').arrayBuffer())
    const fetch = vi.fn(async () =>
      reply(png, { 'content-type': 'application/octet-stream' })
    )
    vi.stubGlobal('fetch', fetch)
    const kit = await importing('https://example.com/pics/%E6%B5%B7.png')
    expect(await screen.findByRole('img', { name: '海.png' })).toBeTruthy()
    expect(fetch).toHaveBeenCalledWith(
      'https://example.com/pics/%E6%B5%B7.png',
      expect.objectContaining({
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
    )
    await waitFor(async () =>
      expect((await loadKit(UID, kit.id))?.kit.groups[0].files).toHaveLength(1)
    )
    expect((await loadFiles(UID))[0]).toMatchObject({
      origin: 'url',
      type: 'image/png',
    })
  })
})

describe('我的素材 without drawing models', () => {
  /** The drawing page at `url`, its projects read. */
  function drawPage(search: BearDrawSearch, url: string) {
    useBearDrawStore.setState({ uid: UID, projects: [], brandKit: null })
    const root = createRootRoute()
    const draw = createRoute({
      getParentRoute: () => root,
      path: '/draw',
      component: () => (
        <QueryClientProvider client={new QueryClient()}>
          <SidebarProvider>
            <BearDraw search={search} />
          </SidebarProvider>
        </QueryClientProvider>
      ),
    })
    const router = createRouter({
      routeTree: root.addChildren([draw]),
      history: createMemoryHistory({ initialEntries: [url] }),
    })
    render(<RouterProvider router={router} />)
  }

  afterEach(() => Object.assign(env, { imageModels: [], failed: false }))

  test.each([
    ['none open to the account', false],
    ['the list did not load', true],
  ])(
    '%s: 我的素材 opens; the home page still says why it cannot draw',
    async (_, failed) => {
      Object.assign(env, { imageModels: [], failed })
      const kit = await storedKit(UID, 'product', '杯子')
      drawPage(
        { view: 'assets', tab: 'product' },
        '/draw?view=assets&tab=product'
      )
      expect(await screen.findByText('杯子')).toBeTruthy()
      expect(screen.getAllByRole('tab').map((t) => t.textContent)).toContain(
        'Products'
      )
      cleanup()
      drawPage(
        { view: 'assets', kit: kit.id },
        `/draw?view=assets&kit=${kit.id}`
      )
      expect(
        await screen.findByRole('textbox', { name: 'Asset name' })
      ).toHaveValue('杯子')
      cleanup()
      drawPage({}, '/draw')
      expect(
        await screen.findByText(
          failed
            ? 'Could not load the drawing models'
            : 'No drawing models are available to your account'
        )
      ).toBeTruthy()
    }
  )
})
