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
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { ThemeProvider } from '@/context/theme-provider'
import { deleteImages } from '@/features/draw/lib/storage'
import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import { AssetPicker } from '../components/assets/asset-picker'
import { historySteps } from '../components/canvas/canvas-history'
import { CanvasView } from '../components/canvas/canvas-view'
import { Composer } from '../components/composer/composer'
import { HomeView } from '../components/home/home-view'
import { loop } from '../lib/agent/run'
import { adoptedId } from '../lib/assets/derive'
import { loadFiles } from '../lib/assets/files'
import { loadKit } from '../lib/assets/kits'
import type { LibraryFile } from '../lib/assets/types'
import { images } from '../lib/canvas-model'
import type { ReadOnly } from '../lib/canvas/types'
import { clearGeneratorDrafts } from '../lib/image-generator'
import { allProjectRecords, saveProject } from '../lib/storage'
import type { Item, Project } from '../types'
import {
  libraryFile,
  randomPng,
  renderAssets,
  storedKit,
} from './assets-page.fixture'
import { picture } from './canvas-fixture'
import { fakeIdb } from './fake-idb'

/*
 * 我的素材's picker in its four uses (batch ⑥ design, 选图窗口): a kit's
 * 添加, the canvas's and 直接画一张's 我的素材 and the composer's
 * 从我的素材添加, with what each lists and what a pick does. Pictures go
 * out as copies, one per file and project; the home page's message holds
 * library ids only until its project is made.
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
  primeImageUrls: vi.fn(),
  cachedImageUrl: (id: string, variant: string) => `blob:${id}-${variant}`,
  loadImageUrl: async (id: string, variant: string) => `blob:${id}-${variant}`,
}))
vi.mock('../lib/orphan-images', () => ({ scheduleImageSweep: () => () => {} }))
// The planner is not asked: the message is what this test follows.
vi.mock('../lib/agent/run', async (original) => ({
  ...(await original<typeof import('../lib/agent/run')>()),
  loop: vi.fn(async () => undefined),
}))
const env = vi.hoisted(() => ({
  uid: 7,
  imageModels: [],
  brainModels: [],
  prices: new Map(),
  groupRatio: 1,
  balanceUsd: 10,
  loading: false,
  failed: false,
}))
vi.mock('../hooks/use-env', () => ({ useBearDrawEnv: () => env }))

const idb = fakeIdb()
vi.stubGlobal('indexedDB', idb.indexedDB)
const fetched = vi.fn()

const UID = 7
const realScrollTo = Element.prototype.scrollTo

beforeEach(() => {
  idb.clear()
  localStorage.clear()
  sessionStorage.clear()
  fetched.mockClear()
  vi.mocked(toast.error).mockClear()
  vi.mocked(loop).mockClear()
  clearGeneratorDrafts()
  vi.stubGlobal('fetch', fetched)
  Element.prototype.scrollTo = vi.fn()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.stubGlobal('indexedDB', idb.indexedDB)
  Element.prototype.scrollTo = realScrollTo
  useBearDrawStore.setState({ uid: null, projects: [], brandKit: null })
})

/** Copies of library files in the image store (their ids start with ac). */
const copies = () =>
  idb
    .rows('xiaoxiong-draw', 'images')
    .map((r) => r.id as string)
    .filter((id) => id.startsWith('ac'))

function start(items: Item[] = []) {
  const p: Project = {
    id: 'p',
    title: 'p',
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages: [],
    transcript: [],
    scene: { v: 2, background: null, items },
    // the middle of the view is (250, 150) on a canvas that has no size yet
    camera: { x: -500, y: -300, s: 2 },
  }
  useBearDrawStore.getState().init(UID, [p])
}
const project = () => findProject('p') as Project

/** Two files in a kit 小熊杯, one in no kit. */
async function library() {
  const front = await libraryFile(UID, 'front.png')
  const side = await libraryFile(UID, 'side.png')
  const loose = await libraryFile(UID, 'loose.png')
  await storedKit(UID, 'product', '小熊杯', [front.id, side.id])
  return { front, side, loose }
}

const picker = () => screen.findByRole('dialog', { name: 'My assets' })
/** The picker's sections, each with its files' names. */
function listed(dialog: HTMLElement) {
  return within(dialog)
    .getAllByRole('region')
    .map((s) => [
      s.getAttribute('aria-label'),
      within(s)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label')),
    ])
}
async function pick(
  user: ReturnType<typeof userEvent.setup>,
  names: string[],
  go: string
) {
  const dialog = await waitFor(() => {
    const d = screen.getByRole('dialog')
    within(d).getByRole('button', { name: names[0] })
    return d
  })
  for (const n of names) {
    await user.click(within(dialog).getByRole('button', { name: n }))
  }
  await user.click(within(dialog).getByRole('button', { name: go }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null))
}

function Page(props: { readOnly?: ReadOnly }) {
  const p = useBearDrawStore((s) => s.projects.find((x) => x.id === 'p'))
  if (!p) return null
  return (
    <CanvasView
      project={p}
      readOnly={props.readOnly}
      onEdit={vi.fn()}
      onMarked={vi.fn()}
      onUpload={vi.fn()}
      onExport={vi.fn()}
    />
  )
}
const bar = (ui: string) => {
  const b = document.querySelector<HTMLButtonElement>(`[data-ui="${ui}"]`)
  if (!b) throw new Error(`no ${ui} button`)
  return b
}
const nodeEl = (id: string) => {
  const el = document.querySelector<HTMLElement>(
    `.bd-cv-node[data-cv-id="${id}"]`
  )
  if (!el) throw new Error(`${id} not shown`)
  return el
}
const press = (el: Element) => {
  for (const type of ['pointerdown', 'pointerup'] as const) {
    el.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
      })
    )
  }
}
const fromAssets = () =>
  images(project().scene).filter((it) => it.img?.id.startsWith('ac'))

describe('我的素材 on the canvas (C-55)', () => {
  test('lists the files kit by kit, then the ones in no kit, and not the projects’ pictures', async () => {
    const user = userEvent.setup()
    await library()
    start([picture('n-old', { img: { id: 'i-old', w: 8, h: 8 } })])
    render(<Page />)
    await user.click(bar('assets'))
    const dialog = await picker()
    await waitFor(() =>
      expect(listed(dialog)).toEqual([
        ['小熊杯', ['front.png', 'side.png']],
        ['Not in any asset', ['loose.png']],
      ])
    )
    // The kinds filter: no characters yet.
    await user.click(within(dialog).getByRole('button', { name: 'Characters' }))
    expect(within(dialog).queryAllByRole('region')).toEqual([])
    expect(within(dialog).getByText('No files of this kind yet.')).toBeTruthy()
  })

  test('picked files go in the middle of the view as copies, selected, as one step of 撤销', async () => {
    const user = userEvent.setup()
    const { front, side } = await library()
    start()
    render(<Page />)
    await user.click(bar('assets'))
    await pick(user, ['front.png', 'side.png'], 'Put on the canvas')

    await waitFor(() => expect(fromAssets()).toHaveLength(2))
    const placed = fromAssets()
    expect(placed.map((it) => it.img?.id)).toEqual([
      adoptedId(front.id, 'p'),
      adoptedId(side.id, 'p'),
    ])
    expect(placed.map((it) => it.label)).toEqual(['front', 'side'])
    expect(placed.every((it) => it.frameId === undefined)).toBe(true)
    // side by side around the middle of the view
    const mid = (placed[0].x + placed[1].x + placed[1].w) / 2
    expect(mid).toBeCloseTo(250)
    expect(placed[0].y + placed[0].h / 2).toBeCloseTo(150)
    expect(historySteps('p').undo).toBe(true)
    await waitFor(() => {
      for (const it of placed) {
        expect(nodeEl(it.id).classList.contains('is-sel')).toBe(true)
      }
    })
    expect(JSON.stringify(project())).not.toContain(front.id)
    expect(fetched).not.toHaveBeenCalled()
  })

  test('the same file used twice in a project is one copy', async () => {
    const user = userEvent.setup()
    const { front } = await library()
    start()
    render(<Page />)
    for (let i = 0; i < 2; i++) {
      await user.click(bar('assets'))
      await pick(user, ['front.png'], 'Put on the canvas')
    }
    await waitFor(() => expect(fromAssets()).toHaveLength(2))
    expect(new Set(fromAssets().map((it) => it.img?.id))).toEqual(
      new Set([adoptedId(front.id, 'p')])
    )
    expect(copies()).toEqual([adoptedId(front.id, 'p')])
  })

  test.each([true, 'pictures'] as const)(
    'only looking (%s): no 我的素材 button, as no 上传图片',
    (readOnly) => {
      start()
      render(<Page readOnly={readOnly} />)
      expect(bar('assets').hidden).toBe(true)
      expect(bar('upload').hidden).toBe(true)
    }
  )

  test('while 直接画一张 picks from the canvas, a press on a placed file is the pick', async () => {
    const user = userEvent.setup()
    await library()
    start()
    render(<Page />)
    await user.click(bar('assets'))
    await pick(user, ['front.png'], 'Put on the canvas')
    await waitFor(() => expect(fromAssets()).toHaveLength(1))
    const [placed] = fromAssets()

    await user.click(bar('generator'))
    const panel = await screen.findByRole('form', { name: 'Draw one directly' })
    await user.click(
      within(panel).getByRole('button', { name: 'Reference pictures' })
    )
    await user.click(
      screen.getByRole('menuitem', { name: 'Pick from the canvas' })
    )
    await act(async () => press(nodeEl(placed.id)))
    await waitFor(() =>
      expect(
        within(panel)
          .getAllByRole('img')
          .map((i) => i.getAttribute('alt'))
      ).toEqual(['Reference picture 1'])
    )
    // The press went to the pick, not to the selection.
    expect(nodeEl(placed.id).classList.contains('is-sel')).toBe(false)
    expect(fromAssets()).toHaveLength(1)
  })
})

describe('我的素材 in 直接画一张’s references (G-04)', () => {
  test('the menu is 上传图片, 我的素材, 从画布选择; a file picked twice is one reference and one copy', async () => {
    const user = userEvent.setup()
    const { front } = await library()
    start()
    render(<Page />)
    await user.click(bar('generator'))
    const panel = await screen.findByRole('form', { name: 'Draw one directly' })
    const refs = () =>
      within(panel)
        .queryAllByRole('img')
        .map((i) => i.getAttribute('alt'))

    for (let i = 0; i < 2; i++) {
      await user.click(
        within(panel).getByRole('button', { name: 'Reference pictures' })
      )
      expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(
        ['Upload pictures', 'My assets', 'Pick from the canvas']
      )
      await user.click(screen.getByRole('menuitem', { name: 'My assets' }))
      const dialog = await picker()
      await waitFor(() =>
        expect(listed(dialog).map(([name]) => name)).toEqual([
          '小熊杯',
          'Not in any asset',
        ])
      )
      await pick(user, ['front.png'], 'Use as references')
      await waitFor(() => expect(refs()).toEqual(['Reference picture 1']))
    }
    expect(copies()).toEqual([adoptedId(front.id, 'p')])
    // Not on the canvas: a reference of the request only.
    expect(fromAssets()).toEqual([])
  })
})

describe('从我的素材添加 in the composer (L-21)', () => {
  test('in a project: copies into the message’s pictures, each file once', async () => {
    const user = userEvent.setup()
    const { front } = await library()
    start()
    render(<Composer variant='dock' projectId='p' onSend={vi.fn()} />)
    for (let i = 0; i < 2; i++) {
      await user.click(screen.getByRole('button', { name: 'Add' }))
      await user.click(
        await screen.findByRole('menuitem', { name: 'Add from My assets' })
      )
      await pick(user, ['front.png'], 'Use as references')
    }
    await waitFor(() =>
      expect(document.querySelectorAll('.bd-comp-refs img')).toHaveLength(1)
    )
    expect(
      document.querySelector('.bd-comp-refs img')?.getAttribute('src')
    ).toBe(`blob:${adoptedId(front.id, 'p')}-thumb`)
    expect(copies()).toEqual([adoptedId(front.id, 'p')])
  })

  test('in a project: a file deleted in another tab while it is picked is named as gone', async () => {
    const user = userEvent.setup()
    const { front } = await library()
    start()
    render(<Composer variant='dock' projectId='p' onSend={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.click(
      await screen.findByRole('menuitem', { name: 'Add from My assets' })
    )
    await screen.findByRole('button', { name: 'front.png' })
    // Another tab deletes its picture while the picker is open here.
    await deleteImages([front.id])
    await pick(user, ['front.png'], 'Use as references')
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Some pictures are no longer in this browser'
      )
    )
    expect(document.querySelectorAll('.bd-comp-refs img')).toHaveLength(0)
  })

  test('in a project: a message waits for the pictures still being copied, then goes with them', async () => {
    const user = userEvent.setup()
    await library()
    start()
    const sent = vi.fn()
    render(<Composer variant='dock' projectId='p' onSend={sent} />)
    const box = screen.getByRole('textbox')
    await user.type(box, 'use this picture')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.click(
      await screen.findByRole('menuitem', { name: 'Add from My assets' })
    )
    const release = idb.hold('xiaoxiong-draw', 'images')
    try {
      await pick(user, ['front.png'], 'Use as references')
      expect(
        screen.getByRole('status', { name: 'Adding picture…' })
      ).toBeTruthy()
      fireEvent.keyDown(box, { key: 'Enter' })
      expect(screen.getByRole('button', { name: 'Send' })).toHaveAttribute(
        'aria-disabled',
        'true'
      )
    } finally {
      release()
    }
    expect(sent).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(document.querySelectorAll('.bd-comp-refs img')).toHaveLength(1)
    )
    expect(screen.queryByRole('status', { name: 'Adding picture…' })).toBe(null)
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(sent).toHaveBeenCalledTimes(1)
    expect(sent.mock.calls[0][0]).toMatchObject({ text: 'use this picture' })
    expect(sent.mock.calls[0][0].refs).toHaveLength(1)
  })

  test('in a project: a copy that fails leaves the message as it was', async () => {
    const user = userEvent.setup()
    await library()
    start()
    const sent = vi.fn()
    render(<Composer variant='dock' projectId='p' onSend={sent} />)
    const box = screen.getByRole('textbox')
    await user.type(box, 'use this picture')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.click(
      await screen.findByRole('menuitem', { name: 'Add from My assets' })
    )
    idb.failNextWrite('xiaoxiong-draw', 'images')
    await pick(user, ['front.png'], 'Use as references')
    await waitFor(() => expect(toast.error).toHaveBeenCalled())
    expect(screen.queryByRole('status', { name: 'Adding picture…' })).toBe(null)
    expect(box).toHaveValue('use this picture')
    expect(sent).not.toHaveBeenCalled()
    expect(document.querySelectorAll('.bd-comp-refs img')).toHaveLength(0)
  })

  /** The home page at /draw, the user without projects. */
  function home() {
    useBearDrawStore.getState().init(UID, [])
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

  /** 从我的素材添加 on the home page, picking `names`. */
  async function attachOnHome(
    user: ReturnType<typeof userEvent.setup>,
    names: string[]
  ) {
    const plus = await waitFor(() => {
      const b = document.querySelector<HTMLButtonElement>('.bd-comp-plus')
      if (!b) throw new Error('no +')
      return b
    })
    await user.click(plus)
    await user.click(
      await screen.findByRole('menuitem', { name: 'Add from My assets' })
    )
    await pick(user, names, 'Use as references')
    await waitFor(() =>
      expect(document.querySelectorAll('.bd-comp-refs img')).toHaveLength(
        names.length
      )
    )
  }

  test('on the home page: a message whose files cannot be copied (full storage) is not sent, and stays in the box', async () => {
    const user = userEvent.setup()
    await library()
    const router = home()
    await attachOnHome(user, ['front.png'])
    idb.failNextWrite('xiaoxiong-draw', 'images')
    const box = screen.getByRole('textbox', {
      name: 'Describe what you want to design',
    })
    await user.type(box, '照这张产品图做海报{Enter}')
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Browser storage is full, so the picture was not added. Delete old projects to free space.'
      )
    )
    expect(loop).not.toHaveBeenCalled()
    expect(useBearDrawStore.getState().projects).toEqual([])
    expect(router.state.location.search).not.toHaveProperty('p')
    expect(box).toHaveValue('照这张产品图做海报')
    expect(document.querySelectorAll('.bd-comp-refs img')).toHaveLength(1)
  })

  test('on the home page: the message’s project gets copies; no library id in what it stores', async () => {
    const user = userEvent.setup()
    const { front, side } = await library()
    const router = home()
    await attachOnHome(user, ['front.png', 'side.png'])
    // Held by their library ids until sent: nothing copied yet.
    expect(copies()).toEqual([])

    const box = screen.getByRole('textbox', {
      name: 'Describe what you want to design',
    })
    await user.type(box, '照这两张画一张主图{Enter}')
    await waitFor(() =>
      expect(router.state.location.search).toHaveProperty('p')
    )
    const id = (router.state.location.search as { p: string }).p
    const p = findProject(id) as Project
    const sent = p.messages.find((m) => m.role === 'user')
    expect(sent?.role === 'user' && sent.refs.map((r) => r.id)).toEqual([
      adoptedId(front.id, id),
      adoptedId(side.id, id),
    ])
    expect(copies().sort()).toEqual(
      [adoptedId(front.id, id), adoptedId(side.id, id)].sort()
    )
    await saveProject(UID, p, null)
    const text = JSON.stringify(await allProjectRecords())
    expect(text).not.toContain(front.id)
    expect(text).not.toContain(side.id)
    expect(fetched).not.toHaveBeenCalled()
  })
})

describe('a group’s 添加 on a kit’s page (L-13)', () => {
  test('lists the library and the projects’ pictures; uploads in the window; picks go into that group', async () => {
    const user = userEvent.setup()
    const { putImage } = await import('@/features/draw/lib/storage')
    await putImage(UID, 'i-drawn', new Blob(['drawn'], { type: 'image/png' }))
    await libraryFile(UID, 'loose.png')
    const kit = await storedKit(UID, 'product', '小熊杯')
    const old: Project = {
      id: 'p-old',
      title: '海报',
      createdAt: 1,
      updatedAt: 1,
      cost: 0,
      messages: [],
      transcript: [],
      scene: {
        v: 2,
        background: null,
        items: [
          picture('n1', {
            img: { id: 'i-drawn', w: 10, h: 10 },
            label: '主图',
          }),
        ],
      },
    }
    renderAssets(`/draw?view=assets&kit=${kit.id}`, UID, [old])
    await user.click(
      await screen.findByRole('button', {
        name: 'Add pictures to “Reference images”',
      })
    )
    const dialog = await screen.findByRole('dialog', { name: 'Add pictures' })
    await waitFor(() =>
      expect(listed(dialog)).toEqual([
        ['Files in My assets', ['loose.png']],
        // A project's picture names its project.
        ['Pictures in your projects', ['主图 in the project “海报”']],
      ])
    )
    expect(
      within(dialog).getByRole('button', { name: '主图 in the project “海报”' })
    ).toHaveAttribute('title', '主图 in the project “海报”')
    // Already on 我的素材: no link to open it again.
    expect(
      within(dialog).queryByRole('button', { name: 'Manage My assets' })
    ).toBeNull()
    const input = within(dialog).getByTestId('picker-upload')
    await act(async () => {
      fireEvent.change(input, { target: { files: [randomPng('new.png')] } })
    })
    // What came in is picked at once.
    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: 'new.png' })
      ).toHaveAttribute('aria-pressed', 'true')
    )
    await user.click(
      within(dialog).getByRole('button', { name: '主图 in the project “海报”' })
    )
    await user.click(
      within(dialog).getByRole('button', { name: 'Add to group' })
    )

    let files: LibraryFile[] = []
    await waitFor(async () => {
      files = await loadFiles(UID)
      const saved = await loadKit(UID, kit.id)
      const group = saved?.kit.groups.find((g) => g.role === 'reference')
      expect(group?.files).toHaveLength(2)
    })
    const saved = await loadKit(UID, kit.id)
    const group = saved?.kit.groups.find((g) => g.role === 'reference')
    const byId = new Map(files.map((f) => [f.id, f]))
    expect(group?.files.map((id) => byId.get(id)?.name)).toEqual([
      'new.png',
      '主图',
    ])
    const taken = byId.get(group?.files[1] ?? '')
    expect(taken).toMatchObject({ origin: 'picture', from: 'i-drawn' })
    // The project's picture was copied in, not shared.
    expect(taken?.id).not.toBe('i-drawn')
    expect(saved?.kit.groups[0].files).toEqual([])
    expect(files.map((f) => f.name).sort()).toEqual(
      ['loose.png', 'new.png', '主图'].sort()
    )
  })
})

describe('one picture that is not a reference (你的照片, a home tool)', () => {
  test('its button says it uses this picture, and hands the file back', async () => {
    const user = userEvent.setup()
    start()
    const { front } = await library()
    const onPick = vi.fn()
    render(
      <AssetPicker
        open
        use='one'
        max={1}
        onOpenChange={vi.fn()}
        onPick={onPick}
      />
    )
    const dialog = await picker()
    await user.click(
      await within(dialog).findByRole('button', { name: 'front.png' })
    )
    expect(
      within(dialog).queryByRole('button', { name: 'Use as references' })
    ).toBeNull()
    await user.click(
      within(dialog).getByRole('button', { name: 'Use this picture' })
    )
    await waitFor(() => expect(onPick).toHaveBeenCalledTimes(1))
    expect(onPick.mock.calls[0][0].map((f: LibraryFile) => f.id)).toEqual([
      front.id,
    ])
  })
})
