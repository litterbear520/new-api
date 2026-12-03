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
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { getImageBlob } from '@/features/draw/lib/storage'
import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import {
  PartActionsContext,
  type PartActions,
} from '../components/parts/part-actions'
import { AssetNoteCard, ProjectWelcome } from '../components/project/asset-note'
import { buildSystemPrompt } from '../lib/agent/prompt'
import { adoptedId } from '../lib/assets/derive'
import { loadKit, saveKit } from '../lib/assets/kits'
import { startFromKit } from '../lib/assets/start'
import { frames, images } from '../lib/canvas-model'
import { allProjectRecords, saveProject } from '../lib/storage'
import type { Project } from '../types'
import { libraryFile, renderAssets, storedKit } from './assets-page.fixture'
import { picture, scene } from './canvas-fixture'
import { fakeIdb } from './fake-idb'

/*
 * A new project from 我的素材 (L-15, C-86, batch ⑥ design rows 2, 3, 7):
 * 使用此素材创建项目 and 从素材创建项目 make a project that opens on the
 * chat, its pictures as copies in a frame, the kit as a note (素材参考)
 * the chat shows on top and the planner reads; no message, no request.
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

const idb = fakeIdb()
vi.stubGlobal('indexedDB', idb.indexedDB)
const fetched = vi.fn()

const UID = 7
const stored = async (id: string) => (await getImageBlob(id, 'full')) != null

beforeEach(() => {
  idb.clear()
  localStorage.clear()
  fetched.mockClear()
  vi.stubGlobal('fetch', fetched)
  useBearDrawStore.setState({ uid: UID, projects: [], brandKit: null })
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

/** A product kit: `main` in its first group, `refs` in its second. */
async function productKit(main: string[], refs: string[], description = '') {
  const kit = await storedKit(UID, 'product', '小熊杯', main)
  const record = await loadKit(UID, kit.id)
  if (!record) throw new Error('no kit')
  const [first, second] = record.kit.groups
  const saved = await saveKit(
    UID,
    {
      ...record.kit,
      description,
      groups: [first, { ...second, files: refs }],
    },
    record.rev
  )
  if (!saved.ok) throw new Error(saved.why)
  return saved.kit
}

describe('startFromKit', () => {
  test('a frame named after the kit holds a copy of each file once; the note, no message, no request', async () => {
    const a = await libraryFile(UID, 'front.png')
    const b = await libraryFile(UID, 'side.png')
    const kit = await productKit([a.id, b.id], [a.id], '一只 500 毫升的保温杯')

    const p = await startFromKit(UID, kit.id)
    if (!p) throw new Error('no project')

    expect(findProject(p.id)?.title).toBe('小熊杯')
    const [frame] = frames(p.scene)
    expect(frame.title).toBe('小熊杯')
    const pics = images(p.scene)
    expect(pics.map((it) => it.label)).toEqual(['front', 'side'])
    expect(pics.every((it) => it.frameId === frame.id)).toBe(true)
    expect(pics.every((it) => it.meta.upload)).toBe(true)
    expect(pics.map((it) => it.img?.id)).toEqual([
      adoptedId(a.id, p.id),
      adoptedId(b.id, p.id),
    ])
    for (const it of pics) expect(await stored(it.img?.id ?? '')).toBe(true)
    expect(p.assetNote).toEqual({
      kind: 'product',
      name: '小熊杯',
      description: '一只 500 毫升的保温杯',
      frame: frame.id,
    })
    expect(p.messages).toEqual([])
    expect(p.transcript).toEqual([])
    // Only the chat opens (the user's 11-26 rule): no layout set.
    expect(p.layout).toBeUndefined()
    expect(fetched).not.toHaveBeenCalled()

    // No library id in what is stored.
    await saveProject(UID, p, null)
    const text = JSON.stringify(await allProjectRecords())
    expect(text).not.toContain(a.id)
    expect(text).not.toContain(b.id)
  })

  test('a kit without files makes a project with the note only', async () => {
    const kit = await productKit([], [], '还没有图')
    const p = await startFromKit(UID, kit.id)
    expect(p?.scene.items).toEqual([])
    expect(p?.assetNote).toEqual({
      kind: 'product',
      name: '小熊杯',
      description: '还没有图',
    })
  })

  test('the planner’s system prompt has a 素材参考 section; its description stops at 2000 characters', async () => {
    const a = await libraryFile(UID, 'front.png')
    const long = `${'杯'.repeat(2000)}多出来的字`
    const kit = await productKit([a.id], [], long)
    const p = await startFromKit(UID, kit.id)
    if (!p) throw new Error('no project')
    const prompt = buildSystemPrompt({ skills: [], project: p, brand: null })
    expect(prompt).toContain('## 素材参考')
    expect(prompt).toContain('- 类型：产品')
    expect(prompt).toContain('- 名称：小熊杯')
    expect(prompt).toContain(`- 描述：${'杯'.repeat(2000)}\n`)
    expect(prompt).not.toContain('多出来的字')
    expect(prompt).toContain('画框「小熊杯」')

    const plain: Project = { ...p, assetNote: undefined }
    expect(
      buildSystemPrompt({ skills: [], project: plain, brand: null })
    ).not.toContain('素材参考')
  })
})

describe('the chat of a project made from a kit', () => {
  const actions = (openCanvas: (ids?: string[]) => void): PartActions => ({
    balanceUsd: null,
    busy: false,
    exporting: null,
    openCanvas,
    editPicture: vi.fn(),
    editedPair: () => null,
    compare: vi.fn(),
    exportGroup: vi.fn(),
    setComposerText: vi.fn(),
    focusComposer: vi.fn(),
    newProject: vi.fn(),
  })

  test('素材参考 on top: name, description, thumbnails and 在画布里查看', async () => {
    const user = userEvent.setup()
    const a = await libraryFile(UID, 'front.png')
    const b = await libraryFile(UID, 'side.png')
    const kit = await productKit([a.id, b.id], [], '一只保温杯')
    const p = await startFromKit(UID, kit.id)
    if (!p) throw new Error('no project')
    const openCanvas = vi.fn()
    render(
      <PartActionsContext.Provider value={actions(openCanvas)}>
        <AssetNoteCard project={p} />
      </PartActionsContext.Provider>
    )
    const card = screen.getByRole('region', { name: 'Asset reference' })
    expect(within(card).getByText('小熊杯')).toBeTruthy()
    expect(within(card).getByText('一只保温杯')).toBeTruthy()
    await waitFor(() =>
      expect(
        within(card)
          .getAllByRole('img')
          .map((i) => i.getAttribute('alt'))
      ).toEqual(['front', 'side'])
    )
    await user.click(
      within(card).getByRole('button', { name: 'View on the canvas' })
    )
    expect(openCanvas).toHaveBeenCalledWith([p.assetNote?.frame])
  })

  test('a project not made from a kit shows no card', () => {
    const p: Project = {
      id: 'p',
      title: 'p',
      createdAt: 1,
      updatedAt: 1,
      cost: 0,
      messages: [],
      transcript: [],
      scene: scene([]),
    }
    render(<AssetNoteCard project={p} />)
    expect(screen.queryByRole('region', { name: 'Asset reference' })).toBe(null)
    // The welcome's 设置品牌套件 is for an empty project only.
    render(<ProjectWelcome project={p} />)
    expect(
      screen.getByRole('button', { name: 'Set up a brand kit' })
    ).toBeTruthy()
  })
})

describe('the buttons of 我的素材', () => {
  test('使用此素材创建项目 saves the kit first, then opens the new project', async () => {
    const user = userEvent.setup()
    const a = await libraryFile(UID, 'front.png')
    const kit = await storedKit(UID, 'character', '小熊', [a.id])
    const router = renderAssets(`/draw?view=assets&kit=${kit.id}`, UID)
    const name = await screen.findByRole('textbox', { name: 'Asset name' })
    await user.clear(name)
    await user.type(name, '小熊船长')
    await user.click(
      screen.getByRole('button', { name: 'Create a project with this asset' })
    )
    await waitFor(() =>
      expect(router.state.location.search).toHaveProperty('p')
    )
    const id = (router.state.location.search as { p: string }).p
    const p = findProject(id)
    expect(p?.title).toBe('小熊船长')
    expect(p?.assetNote?.kind).toBe('character')
    expect(images(p?.scene ?? scene([])).map((it) => it.img?.id)).toEqual([
      adoptedId(a.id, id),
    ])
    expect((await loadKit(UID, kit.id))?.kit.name).toBe('小熊船长')
    expect(fetched).not.toHaveBeenCalled()
  })

  test('从素材创建项目 on a project’s picture makes a copy, not a shared id', async () => {
    const user = userEvent.setup()
    const { putImage } = await import('@/features/draw/lib/storage')
    await putImage(UID, 'i-drawn', new Blob(['drawn'], { type: 'image/png' }))
    const old: Project = {
      id: 'p-old',
      title: '海报',
      createdAt: 1,
      updatedAt: 1,
      cost: 0,
      messages: [],
      transcript: [],
      scene: scene([
        picture('n1', {
          img: { id: 'i-drawn', w: 10, h: 10 },
          label: '主图',
        }),
      ]),
    }
    const router = renderAssets('/draw?view=assets&tab=custom', UID, [old])
    await user.click(await screen.findByText('Uploaded and generated files'))
    await user.click(
      await screen.findByRole('button', {
        name: 'Create a project from “主图”',
      })
    )
    await waitFor(() =>
      expect(router.state.location.search).toHaveProperty('p')
    )
    const id = (router.state.location.search as { p: string }).p
    const p = findProject(id)
    const [only] = images(p?.scene ?? scene([]))
    expect(only.img?.id).toBe(adoptedId('i-drawn', id))
    expect(only.img?.id).not.toBe('i-drawn')
    expect(await stored(only.img?.id ?? '')).toBe(true)
    expect(p?.assetNote).toMatchObject({ kind: 'custom', name: '主图' })
    expect(p?.messages).toEqual([])
  })
})
