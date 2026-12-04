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
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { deleteImages } from '@/features/draw/lib/storage'
import { findProject, newId, useBearDrawStore } from '@/stores/bear-draw-store'

import { adoptedId } from '../lib/assets/derive'
import { frames, images } from '../lib/canvas-model'
import { readComposerDraft, writeComposerDraft } from '../lib/composer-draft'
import { readImageModelPick, writeImageModelPick } from '../lib/image-model'
import { startProject } from '../lib/start-project'
import { allProjectRecords } from '../lib/storage'
import type { Attachment, Project } from '../types'
import { libraryFile } from './assets-page.fixture'
import { fakeIdb } from './fake-idb'

/*
 * The one way to start something (batch ⑦ design 3.1, changes 2 and 3),
 * after the replica's "mobile skill try creates the project and draft
 * without calling generate": a project, its pictures on the canvas, the
 * message waiting in its box, stored at once; nothing is sent.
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

const storedIds = async () =>
  ((await allProjectRecords()) as { id: string }[]).map((r) => r.id)

beforeEach(() => {
  idb.clear()
  localStorage.clear()
  sessionStorage.clear()
  fetched.mockClear()
  vi.stubGlobal('fetch', fetched)
  useBearDrawStore.setState({
    uid: null,
    loaded: false,
    projects: [],
    live: {},
    drawing: {},
    arrival: null,
  })
  useBearDrawStore.getState().init(UID, [])
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.stubGlobal('indexedDB', idb.indexedDB)
})

const trySkill = (title: string, skillId: string, text = '') =>
  startProject({ title, draft: { text, skillId }, pictures: [] })

describe('startProject', () => {
  test('a skill tried: a stored project titled after it, the skill and text waiting in its box, nothing sent', async () => {
    const id = await trySkill('淘宝主图套图', 'taobao-main-set', '保温杯')
    if (!id) throw new Error('no project')

    const p = findProject(id)
    expect(p?.title).toBe('淘宝主图套图')
    expect(p?.messages).toEqual([])
    expect(p?.scene.items).toEqual([])
    expect(readComposerDraft(id)).toEqual({
      v: 1,
      text: '保温杯',
      refs: [],
      skillId: 'taobao-main-set',
    })
    expect(await storedIds()).toEqual([id])
    expect(fetched).not.toHaveBeenCalled()
  })

  test('its pictures go in a 你的图片 frame and into the box as those canvas pictures, in order', async () => {
    const pictures: Attachment[] = ['front.png', 'side.png', 'back.png'].map(
      (name, i) => ({ id: `u-${i}`, w: 100, h: 100 + i, name })
    )
    const id = await startProject({
      title: '主图',
      draft: { text: '做三张主图' },
      pictures,
    })
    if (!id) throw new Error('no project')

    const scene = findProject(id)?.scene
    if (!scene) throw new Error('no scene')
    const [frame] = frames(scene)
    expect(frame.title).toBe('Your pictures')
    const pics = images(scene)
    expect(pics.map((it) => it.label)).toEqual(['front', 'side', 'back'])
    expect(pics.map((it) => it.img?.id)).toEqual(['u-0', 'u-1', 'u-2'])
    const refs = readComposerDraft(id)?.refs ?? []
    expect(refs.map((r) => [r.id, r.nodeId, r.label])).toEqual(
      pics.map((it) => [it.img?.id, it.id, it.label])
    )
  })

  test('files of 我的素材 are copied in: no library id in the project or its box', async () => {
    const a = await libraryFile(UID, 'front.png')
    const b = await libraryFile(UID, 'side.png')
    const id = await startProject({
      title: '小熊杯',
      draft: { text: '' },
      pictures: [a, b].map((f) => ({
        id: f.id,
        w: f.w,
        h: f.h,
        name: f.name,
        library: true as const,
      })),
    })
    if (!id) throw new Error('no project')

    const scene = findProject(id)?.scene
    if (!scene) throw new Error('no scene')
    const pics = images(scene)
    expect(pics.map((it) => it.img?.id)).toEqual([
      adoptedId(a.id, id),
      adoptedId(b.id, id),
    ])
    const refs = readComposerDraft(id)?.refs ?? []
    expect(refs.map((r) => r.id)).toEqual([
      adoptedId(a.id, id),
      adoptedId(b.id, id),
    ])
    expect(refs.some((r) => r.library)).toBe(false)
    const kept = JSON.stringify([
      await allProjectRecords(),
      sessionStorage.getItem(`bear-draw.composer:${id}`),
    ])
    expect(kept).not.toContain(`"${a.id}"`)
    expect(kept).not.toContain(`"${b.id}"`)
  })

  test('tried again with nothing written, the blank project is used again', async () => {
    const first = await trySkill('淘宝主图套图', 'taobao-main-set')
    const again = await trySkill('小红书封面', 'xhs-cover')
    expect(again).toBe(first)
    expect(useBearDrawStore.getState().projects).toHaveLength(1)
    expect(findProject(again)?.title).toBe('小红书封面')
    expect(readComposerDraft(again ?? '')?.skillId).toBe('xhs-cover')

    // something written in its box: that project is kept as it is
    writeComposerDraft(again ?? '', {
      v: 1,
      text: '写了一半',
      refs: [],
      skillId: 'xhs-cover',
    })
    const third = await trySkill('Logo', 'logo')
    expect(third).not.toBe(again)
    expect(readComposerDraft(again ?? '')?.text).toBe('写了一半')
    expect(useBearDrawStore.getState().projects).toHaveLength(2)
  })

  test('a blank project taken again opens as a new one: chat only, nothing left in its box', async () => {
    const tried = await startProject({
      title: '淘宝主图套图',
      draft: { text: '', skillId: 'taobao-main-set', ratio: '3:4' },
      pictures: [],
    })
    if (!tried) throw new Error('no project')
    useBearDrawStore
      .getState()
      .updateProject(tried, (p) => ({ ...p, layout: 'canvas' }))

    const again = await trySkill('小红书封面', 'xhs-cover')
    expect(again).toBe(tried)
    expect(findProject(tried)?.layout ?? 'chat').toBe('chat')
    // the try's 画幅 went with it
    expect(readComposerDraft(tried)).toEqual({
      v: 1,
      text: '',
      refs: [],
      skillId: 'xhs-cover',
    })

    // a home tool takes it too: its box keeps no skill, 玩法 or 画幅
    const tool = await startProject({
      title: '裁剪',
      draft: { text: '' },
      pictures: [{ id: 'u-1', w: 100, h: 100, name: 'cup.png' }],
      tool: 'crop',
    })
    expect(tool).toBe(tried)
    expect(findProject(tried)?.title).toBe('裁剪')
    expect(readComposerDraft(tried)).toBeNull()
    expect(useBearDrawStore.getState().arrival).toMatchObject({
      projectId: tried,
      tool: 'crop',
    })
  })

  test('a home tool whose file of 我的素材 is gone: no project is made or changed', async () => {
    const tried = await trySkill('淘宝主图套图', 'taobao-main-set')
    if (!tried) throw new Error('no project')
    const file = await libraryFile(UID, 'gone.png')
    // deleted in another tab before 开始
    await deleteImages([file.id])

    const id = await startProject({
      title: '裁剪',
      draft: { text: '' },
      pictures: [{ id: file.id, w: file.w, h: file.h, library: true }],
      tool: 'crop',
    })
    expect(id).toBeNull()
    expect(useBearDrawStore.getState().projects).toHaveLength(1)
    expect(findProject(tried)?.title).toBe('淘宝主图套图')
    expect(readComposerDraft(tried)?.skillId).toBe('taobao-main-set')
    expect(useBearDrawStore.getState().arrival).toBeNull()
  })

  test('a project with a message is never taken', async () => {
    const used: Project = {
      id: newId('p'),
      title: '旧项目',
      createdAt: 1,
      updatedAt: 1,
      cost: 0,
      messages: [
        { id: 'm1', role: 'user', text: 'hi', refs: [], at: 1 },
      ] as unknown as Project['messages'],
      transcript: [],
      scene: { v: 2, background: null, items: [] },
    }
    useBearDrawStore.getState().putProject(used)
    const id = await trySkill('淘宝主图套图', 'taobao-main-set')
    expect(id).not.toBe(used.id)
    expect(findProject(used.id)?.title).toBe('旧项目')
  })

  test('a blank project another tab started is not taken: only this tab’s own', async () => {
    const other = await trySkill('淘宝主图套图', 'taobao-main-set')
    if (!other) throw new Error('no project')
    // another tab: the projects are shared, this tab's session is not
    sessionStorage.clear()

    const mine = await trySkill('小红书封面', 'xhs-cover')
    expect(mine).not.toBe(other)
    expect(findProject(other)?.title).toBe('淘宝主图套图')
    expect(useBearDrawStore.getState().projects).toHaveLength(2)
  })

  test('a blank project written in while the pictures were copied is left alone', async () => {
    const first = await trySkill('淘宝主图套图', 'taobao-main-set')
    if (!first) throw new Error('no project')
    const next = trySkill('小红书封面', 'xhs-cover')
    writeComposerDraft(first, {
      v: 1,
      text: '写了一半',
      refs: [],
      skillId: 'taobao-main-set',
    })

    const id = await next
    expect(id).not.toBe(first)
    expect(findProject(first)?.title).toBe('淘宝主图套图')
    expect(readComposerDraft(first)?.text).toBe('写了一半')
    expect(findProject(id)?.title).toBe('小红书封面')
  })

  test('a start priced with Auto must open with Auto', async () => {
    const first = await trySkill('First', 'a')
    if (!first) throw new Error('no project')
    writeImageModelPick(first, 'gpt-image-2.6-flare')
    const next = await startProject({
      title: 'Idea',
      draft: { text: 'Poster' },
      pictures: [],
    })
    expect(next).toBe(first)
    expect(readImageModelPick(next ?? '')).toBeNull()
  })
})
