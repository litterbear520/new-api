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

import { DEFAULT_BRAIN, DEFAULT_IMAGE_MODEL } from '../constants'
import { image, images } from '../lib/canvas-model'
import type { TextEditRequest } from '../lib/canvas/types'
import { editPictureText } from '../lib/image-generator'
import { writeImageModelPick } from '../lib/image-model'
import { drawPicture } from '../lib/picture-raster'
import { readPictureText } from '../lib/picture-text'
import { setPicturesEnv } from '../lib/pictures'
import {
  changedLines,
  READ_LIMITS,
  READ_PROMPT,
  textEditBrief,
} from '../lib/text-edit'
import type { ImageItem, Project } from '../types'
import { picture as canvasPicture } from './canvas-fixture'

/*
 * 改文字's two requests (M-10, M-12), the real ones with a fake fetch;
 * nothing is sent anywhere. Reading: once, to the model that plans, at the
 * lowest effort, with the picture as it looks at most 1200 px; its cost
 * goes to the project as planning's does; a reply that is not the JSON
 * asked for is a failure, never a retry. Changing: one edit of the PNG
 * the words were read in, with the project's image model; the new picture
 * waits in the middle of the view and stays there, the picture untouched.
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
vi.mock('../lib/picture-raster', () => ({
  drawPicture: vi.fn(
    async () => new Blob(['as it looks'], { type: 'image/png' })
  ),
}))
vi.mock('../lib/orphan-images', () => ({ scheduleImageSweep: () => () => {} }))
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  getSelf: vi.fn(async () => ({ success: false })),
  getFreshAuthHeaders: vi.fn(async () => ({ Authorization: 'Bearer test' })),
}))

const chatPrice: PricingModel = {
  id: 2,
  model_name: DEFAULT_BRAIN,
  quota_type: 0,
  model_ratio: 1.25,
  completion_ratio: 8,
  enable_groups: ['default'],
}
const imagePrice: PricingModel = {
  id: 1,
  model_name: DEFAULT_IMAGE_MODEL,
  quota_type: 0,
  model_ratio: 37.5,
  completion_ratio: 2,
  enable_groups: ['default'],
  billing_mode: 'tiered_expr',
  billing_expr: 'tier("standard", p * 5 + img * 8 + c * 30)',
}

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

type Call = { url: string; init: RequestInit }
let calls: Call[] = []
let answers: Array<(c: Call) => Response | Promise<Response>> = []

const chat = (content: string) => () =>
  Response.json({
    choices: [{ message: { content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 1200, completion_tokens: 300, total_tokens: 1500 },
  })

const READ = JSON.stringify({
  lines: [{ text: '春季上新', x: 0.1, y: 0.1, w: 0.4, h: 0.1 }],
})

function start() {
  const p: Project = {
    id: 'p',
    title: 'p',
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages: [],
    transcript: [],
    scene: {
      v: 2,
      background: null,
      items: [
        canvasPicture('a', {
          x: 100,
          y: 50,
          w: 800,
          h: 600,
          natural: { w: 1600, h: 1200 },
          img: { id: 'img-a', w: 1600, h: 1200 },
          label: '海报',
          sized: true,
        }),
      ],
    },
  }
  useBearDrawStore.getState().init(1, [p])
  files.set('img-a', new Blob(['the file'], { type: 'image/jpeg' }))
}

const project = () => findProject('p') as Project
const it = () => image(project().scene, 'a') as ImageItem
const body = (c: Call) =>
  JSON.parse(String(c.init.body)) as Record<string, unknown>

beforeEach(() => {
  calls = []
  answers = []
  files.clear()
  toasts.error.mockClear()
  sessionStorage.clear()
  vi.mocked(drawPicture).mockClear()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const c = { url, init }
      calls.push(c)
      const next = answers.shift()
      if (!next) throw new Error('no answer left')
      return next(c)
    })
  )
  setPicturesEnv({
    uid: 1,
    imageModels: [DEFAULT_IMAGE_MODEL, 'gpt-image-2'],
    prices: new Map([
      [DEFAULT_IMAGE_MODEL, imagePrice],
      [DEFAULT_BRAIN, chatPrice],
    ]),
    groupRatio: 1,
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  useBearDrawStore.setState({ projects: [], live: {} })
})

describe('reading the words (M-10)', () => {
  test('one request to the model that plans, lowest effort, the question and the picture as it looks (at most 1200 px)', async () => {
    start()
    answers.push(chat(READ))
    const res = await readPictureText('p', it(), new AbortController().signal)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('/pg/chat/completions')
    const sent = body(calls[0])
    expect(sent.model).toBe(DEFAULT_BRAIN)
    expect(sent.reasoning_effort).toBe('low')
    expect(sent.tools).toBeUndefined()
    const [message] = sent.messages as Array<{
      role: string
      content: Array<{
        type: string
        text?: string
        image_url?: { url: string }
      }>
    }>
    expect(message.role).toBe('user')
    expect(message.content[0]).toEqual({ type: 'text', text: READ_PROMPT })
    const url = message.content[1].image_url?.url ?? ''
    expect(url.startsWith('data:image/png;base64,')).toBe(true)
    expect(atob(url.split(',')[1])).toBe('as it looks')
    // Drawn as it looks, within the replica's 1200 px and 890 000 pixels.
    expect(vi.mocked(drawPicture).mock.calls[0][2]).toEqual(READ_LIMITS)
    expect(res).toMatchObject({
      status: 'done',
      lines: [{ text: '春季上新', x: 0.1, y: 0.1, w: 0.4, h: 0.1 }],
    })
    if (res.status !== 'done') throw new Error('not read')
    expect(await res.png.text()).toBe('as it looks')
  })

  test('what it costs is the project’s, as planning’s is', async () => {
    start()
    answers.push(chat(READ))
    await readPictureText('p', it(), new AbortController().signal)
    // (1200 + 300 × 8) × 1.25 × 2 / 1e6
    expect(project().cost).toBeCloseTo(0.009, 6)
  })

  test('a reply that is not the JSON asked for: failed, once, still paid for', async () => {
    start()
    answers.push(chat('I can see the words 春季上新 at the top.'))
    const res = await readPictureText('p', it(), new AbortController().signal)
    expect(res).toEqual({
      status: 'failed',
      lines: ['Could not read the text this time; try again'],
    })
    expect(calls).toHaveLength(1)
    expect(project().cost).toBeGreaterThan(0)
  })

  test('a refused request: failed with why, never sent again', async () => {
    start()
    answers.push(() =>
      Response.json(
        {
          error: {
            message: 'insufficient_user_quota',
            code: 'insufficient_user_quota',
          },
        },
        { status: 403 }
      )
    )
    const res = await readPictureText('p', it(), new AbortController().signal)
    expect(res).toEqual({
      status: 'failed',
      lines: ['Your balance is too low'],
    })
    expect(calls).toHaveLength(1)
    expect(project().cost).toBe(0)
  })

  test('called off before it is sent: nothing sent', async () => {
    start()
    const stop = new AbortController()
    stop.abort()
    const res = await readPictureText('p', it(), stop.signal)
    expect(res).toEqual({ status: 'cancelled' })
    expect(calls).toHaveLength(0)
  })
})

describe('changing the words (M-12)', () => {
  const brief = () =>
    textEditBrief(
      changedLines([{ text: '春季上新', x: 0.1, y: 0.1, w: 0.4, h: 0.1 }], [''])
    )
  const request = (over: Partial<TextEditRequest> = {}): TextEditRequest => ({
    it: it(),
    brief: brief(),
    png: new Blob(['as it looked'], { type: 'image/png' }),
    open: () => true,
    ...over,
  })
  const drawn = () =>
    Response.json({
      data: [{ b64_json: PNG }],
      usage: { input_tokens: 300, output_tokens: 1000 },
    })

  test('one edit: the PNG the words were read in, the note and the changes, the ratio, the project’s image model', async () => {
    start()
    writeImageModelPick('p', 'gpt-image-2')
    answers.push(drawn)
    const res = await editPictureText('p', request(), { x: 500, y: 400 }, 384)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('/v1/images/edits')
    const form = calls[0].init.body as FormData
    expect(form.get('model')).toBe('gpt-image-2')
    expect(form.get('prompt')).toBe(
      `Image 1 is the picture to edit.\n${brief()}\nAspect ratio 4:3 (landscape).`
    )
    const sent = form.getAll('image[]') as File[]
    expect(sent).toHaveLength(1)
    expect(await sent[0].text()).toBe('as it looked')
    const made = images(project().scene).find((n) => n.id !== 'a')
    expect(res).toEqual({ status: 'done', id: made?.id })
    expect(made?.meta).toMatchObject({ generator: true, parentId: 'a' })
    expect(made?.meta.sent?.prompt).toBe(form.get('prompt'))
  })

  test('the new picture waits in the middle of the view, as wide as asked, and stays there; the picture is as it was', async () => {
    start()
    const before = it()
    let release: () => void = () => {}
    answers.push(
      () =>
        new Promise((resolve) => {
          release = () => resolve(drawn())
        })
    )
    const run = editPictureText('p', request(), { x: 500, y: 400 }, 384)
    await vi.waitFor(() => expect(calls).toHaveLength(1))
    const waiting = images(project().scene).find((n) => n.id !== 'a')
    if (!waiting) throw new Error('no waiting picture')
    expect(waiting.status).toBe('pending')
    expect(waiting.w).toBe(384)
    expect(waiting.x + waiting.w / 2).toBe(500)
    expect(waiting.y + waiting.h / 2).toBe(400)
    release()
    await run
    const done = image(project().scene, waiting.id) as ImageItem
    expect(done.status).toBe('ready')
    expect(done.x + done.w / 2).toBeCloseTo(500, 6)
    expect(done.y + done.h / 2).toBeCloseTo(400, 6)
    expect(it()).toEqual(before)
    expect(project().messages).toEqual([])
  })

  test('not drawn: why, with whether it was charged; sent once', async () => {
    start()
    answers.push(() =>
      Response.json({ error: { message: 'Bad request' } }, { status: 400 })
    )
    const res = await editPictureText('p', request(), { x: 500, y: 400 }, 384)
    expect(res.status).toBe('failed')
    if (res.status !== 'failed') throw new Error('not failed')
    expect(res.lines.join(' ')).toContain('Not charged')
    expect(calls).toHaveLength(1)
    expect(images(project().scene)).toHaveLength(1)
    expect(toasts.error).not.toHaveBeenCalled()
  })
})
