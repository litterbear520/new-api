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

import type { PricingModel } from '@/features/pricing/types'
import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import { DEFAULT_IMAGE_MODEL, nearestRatio } from '../constants'
import { image, images } from '../lib/canvas-model'
import { quickEditBox } from '../lib/canvas/quick-edit'
import type { QuickEditRequest } from '../lib/canvas/types'
import {
  editPictureText,
  generatorRunning,
  quickEdit,
} from '../lib/image-generator'
import { writeImageModelPick } from '../lib/image-model'
import { setPicturesEnv } from '../lib/pictures'
import { loadProjects, saveProject } from '../lib/storage'
import type { ImageItem, Project } from '../types'
import { picture as canvasPicture } from './canvas-fixture'
import { fakeIndexedDb, type Row } from './fake-indexed-db'

/*
 * 快捷编辑's request (M-22 … M-25), the way 直接画一张 draws: one edit of
 * the picture as it looks, with the project's image model, sent once; the
 * new picture waits right of it and stays there, in no message and not
 * stored while it waits; a failure says whether it was charged. The image
 * API is a fake fetch; nothing is sent anywhere.
 */

const files = vi.hoisted(() => new Map<string, Blob>())
const toasts = vi.hoisted(() => ({ error: vi.fn() }))

vi.mock('sonner', () => ({ toast: Object.assign(vi.fn(), toasts) }))
vi.mock('@/features/draw/lib/draw-key', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/draw-key')>()),
  getDrawKey: vi.fn(async () => 'sk-fixture'),
}))
vi.mock('@/features/draw/lib/images', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/images')>()),
  prepareImage: vi.fn(async (blob: Blob) => ({
    w: 1254,
    h: 1254,
    thumb: blob,
  })),
  primeImageUrls: vi.fn(),
  uploadCopy: vi.fn(async (blob: Blob) => blob),
  fullImageBlob: vi.fn(async (id: string) => files.get(id) ?? null),
}))
vi.mock('@/features/draw/lib/storage', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/storage')>()),
  putImage: vi.fn(async (_uid: number, id: string, blob: Blob) => {
    files.set(id, blob)
  }),
  getImageBlob: vi.fn(async (id: string) => files.get(id) ?? null),
  requestPersistence: vi.fn(),
  loadRooms: vi.fn(async () => []),
}))
// The picture as it looks, drawn: marked so the test can tell it went out.
vi.mock('../lib/picture-raster', () => ({
  drawPicture: vi.fn(
    async () => new Blob(['as it looks'], { type: 'image/png' })
  ),
}))
vi.mock('../lib/orphan-images', () => ({ scheduleImageSweep: () => () => {} }))
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  getSelf: vi.fn(async () => ({ success: false })),
}))

const SUNBURST = DEFAULT_IMAGE_MODEL
const OTHER = 'gpt-image-2'
const price = (model: string): PricingModel => ({
  id: 1,
  model_name: model,
  quota_type: 0,
  model_ratio: 37.5,
  completion_ratio: 2,
  enable_groups: ['default'],
  billing_mode: 'tiered_expr',
  billing_expr: 'tier("standard", p * 5 + img * 8 + c * 30)',
})

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
type Answer = (init: RequestInit) => Response | Promise<Response>
type Sent = { url: string; model: string; prompt: string; images: File[] }
let answers: Answer[] = []
const sent: Sent[] = []
const drawn: Answer = () =>
  Response.json({
    data: [{ b64_json: PNG }],
    usage: { input_tokens: 300, output_tokens: 1000 },
  })

/** 首图: 800 × 600 at 100, 50, its file stored. */
const source = (over: Partial<ImageItem> = {}): ImageItem =>
  canvasPicture('a', {
    x: 100,
    y: 50,
    w: 800,
    h: 600,
    natural: { w: 1600, h: 1200 },
    img: { id: 'img-a', w: 1600, h: 1200 },
    label: '首图',
    ...over,
  })

function start(items = [source()]) {
  const p: Project = {
    id: 'p',
    title: 'p',
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages: [],
    transcript: [],
    scene: { v: 2, background: null, items },
  }
  useBearDrawStore.getState().init(1, [p])
  files.set('img-a', new Blob(['the file'], { type: 'image/png' }))
  return p
}

const project = () => findProject('p') as Project
const made = () => images(project().scene).filter((n) => n.id !== 'a')

/** What the canvas asks: 海面调成暖色, beside the picture as it is now. */
function ask(over: Partial<QuickEditRequest> = {}) {
  const it = image(project().scene, 'a') as ImageItem
  return quickEdit('p', {
    it,
    text: '海面调成暖色',
    ...quickEditBox(it),
    open: () => true,
    ...over,
  })
}

beforeEach(() => {
  answers = []
  sent.length = 0
  files.clear()
  toasts.error.mockClear()
  sessionStorage.clear()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const body = init.body as FormData
      sent.push({
        url,
        model: String(body.get('model')),
        prompt: String(body.get('prompt')),
        images: body.getAll('image[]') as File[],
      })
      const next = answers.shift()
      if (!next) throw new Error('no answer left')
      return next(init)
    })
  )
  setPicturesEnv({
    uid: 1,
    imageModels: [SUNBURST, OTHER],
    prices: new Map([
      [SUNBURST, price(SUNBURST)],
      [OTHER, price(OTHER)],
    ]),
    groupRatio: 1,
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  useBearDrawStore.setState({ projects: [], live: {} })
})

describe('the request', () => {
  test('one edit: the picture is the one image, as the picture to edit, with the words and the ratio; the project’s model', async () => {
    start()
    answers.push(drawn)
    const res = await ask()
    expect(res).toEqual({ status: 'done', id: made()[0].id })
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe('/v1/images/edits')
    expect(sent[0].model).toBe(SUNBURST)
    expect(sent[0].prompt).toBe(
      'Image 1 is the picture to edit.\n海面调成暖色\nAspect ratio 4:3 (landscape).'
    )
    expect(sent[0].images).toHaveLength(1)
    expect(await sent[0].images[0].text()).toBe('the file')
  })

  test('the image model picked for the project (the composer’s and 直接画一张’s menu)', async () => {
    start()
    writeImageModelPick('p', OTHER)
    answers.push(drawn)
    await ask()
    expect(sent.map((s) => s.model)).toEqual([OTHER])
  })

  test('a cropped, turned or adjusted picture goes out as it looks; its file stays as it was', async () => {
    start([source({ crop: { x: 0, y: 0, w: 0.5, h: 1 }, w: 400 })])
    answers.push(drawn)
    await ask()
    expect(await sent[0].images[0].text()).toBe('as it looks')
    expect(await files.get('img-a')?.text()).toBe('the file')
    expect(image(project().scene, 'a')?.img?.id).toBe('img-a')
  })

  test('waiting for its turn, the picture is cropped meanwhile: it goes out as it was when 开始画 was pressed', async () => {
    const { MAX_DRAWING } = await import('../constants')
    const { acquireSlot, releaseSlot } = await import('../lib/pictures')
    const signal = new AbortController().signal
    start()
    for (let i = 0; i < MAX_DRAWING; i++) await acquireSlot(signal)
    answers.push(drawn)
    const run = ask()
    useBearDrawStore.getState().updateProject('p', (p) => ({
      ...p,
      scene: {
        ...p.scene,
        items: p.scene.items.map((it) =>
          it.id === 'a' ? { ...it, crop: { x: 0, y: 0, w: 0.5, h: 1 } } : it
        ),
      },
    }))
    for (let i = 0; i < MAX_DRAWING; i++) releaseSlot()
    expect((await run).status).toBe('done')
    expect(sent).toHaveLength(1)
    expect(await sent[0].images[0].text()).toBe('the file')
  })

  test('改文字 waiting for its turn, the picture is adjusted meanwhile: what goes out is the PNG its words were read in', async () => {
    const { MAX_DRAWING } = await import('../constants')
    const { acquireSlot, releaseSlot } = await import('../lib/pictures')
    const signal = new AbortController().signal
    start()
    for (let i = 0; i < MAX_DRAWING; i++) await acquireSlot(signal)
    answers.push(drawn)
    const it = image(project().scene, 'a') as ImageItem
    const run = editPictureText(
      'p',
      {
        it,
        brief: '把「春季上新」改成「夏季上新」',
        png: new Blob(['as read'], { type: 'image/png' }),
        open: () => true,
      },
      { x: 0, y: 0 },
      400
    )
    useBearDrawStore.getState().updateProject('p', (p) => ({
      ...p,
      scene: {
        ...p.scene,
        items: p.scene.items.map((x) =>
          x.id === 'a' ? { ...x, adjustments: { contrast: 40 } } : x
        ),
      },
    }))
    for (let i = 0; i < MAX_DRAWING; i++) releaseSlot()
    expect((await run).status).toBe('done')
    expect(await sent[0].images[0].text()).toBe('as read')
  })

  test('the box’s ratio: the nearest one of the list', () => {
    expect(nearestRatio(800, 600)).toBe('4:3')
    expect(nearestRatio(500, 500)).toBe('1:1')
    expect(nearestRatio(1920, 1000)).toBe('16:9')
    expect(nearestRatio(400, 1000)).toBe('9:16')
  })
})

describe('the new picture (M-23)', () => {
  test('waits right of the picture, as wide, top edges level, not stored meanwhile; then stays there, in no message', async () => {
    vi.stubGlobal('indexedDB', fakeIndexedDb(new Map<string, Row>()))
    start()
    let release: () => void = () => {}
    answers.push(
      () =>
        new Promise((resolve) => {
          release = () => resolve(drawn({}) as Response)
        })
    )
    const run = ask()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    const [waiting] = made()
    expect(waiting.status).toBe('pending')
    expect(waiting).toMatchObject({ x: 924, y: 50, w: 800 })
    expect(generatorRunning()).toBe(true)
    // Only in this tab's memory while it waits.
    await saveProject(1, project(), null)
    const [loaded] = await loadProjects(1)
    expect(image(loaded.scene, waiting.id)).toBeUndefined()
    release()
    await run
    const done = image(project().scene, waiting.id) as ImageItem
    expect(done.status).toBe('ready')
    expect(done).toMatchObject({ x: 924, y: 50, w: 800 })
    expect(done.meta).toMatchObject({
      generator: true,
      parentId: 'a',
      prompt: '海面调成暖色',
      model: SUNBURST,
    })
    // What the image model was sent can be looked at.
    expect(done.meta.sent?.prompt).toBe(sent[0].prompt)
    expect(project().messages).toEqual([])
    expect(project().cost).toBeGreaterThan(0)
    expect(generatorRunning()).toBe(false)
  })

  test('not drawn: no picture, sent once, never again; why says it was not charged', async () => {
    start()
    answers.push(() =>
      Response.json({ error: { message: 'Bad request' } }, { status: 400 })
    )
    const res = await ask()
    expect(res.status).toBe('failed')
    expect(made()).toEqual([])
    expect(sent).toHaveLength(1)
    expect(project().cost).toBe(0)
    if (res.status !== 'failed') throw new Error('not failed')
    expect(res.lines.join(' ')).toContain('Not charged')
    // The panel said it: no toast.
    expect(toasts.error).not.toHaveBeenCalled()
  })

  test('not drawn while the panel is gone: a toast says why', async () => {
    start()
    answers.push(() =>
      Response.json({ error: { message: 'Bad request' } }, { status: 400 })
    )
    await ask({ open: () => false })
    expect(toasts.error).toHaveBeenCalledTimes(1)
  })

  test('while 直接画一张 draws, nothing is sent and the panel says why', async () => {
    start()
    let release: () => void = () => {}
    answers.push(
      () =>
        new Promise((resolve) => {
          release = () => resolve(drawn({}) as Response)
        })
    )
    const first = ask()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    const second = await ask({ text: '再改一次' })
    expect(second).toEqual({
      status: 'failed',
      lines: ['Another picture is still drawing; try again once it is done.'],
    })
    expect(sent).toHaveLength(1)
    release()
    await first
  })
})
