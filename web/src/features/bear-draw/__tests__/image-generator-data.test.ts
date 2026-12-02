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

import { DEFAULT_IMAGE_MODEL } from '../constants'
import { drawPlan, itemInputs, makePlan } from '../lib/agent/plan'
import { buildSystemPrompt } from '../lib/agent/prompt'
import { image, images } from '../lib/canvas-model'
import {
  generateOnCanvas,
  generatorPrompt,
  type GeneratorRef,
  REFERENCE_USE,
  waitingWidth,
} from '../lib/image-generator'
import { setPicturesEnv } from '../lib/pictures'
import { mergeProjects } from '../lib/project-merge'
import { MAX_ITEMS } from '../lib/scene/layout'
import { loadProjects, saveProject, settleProject } from '../lib/storage'
import type { ImageItem, Message, Project } from '../types'
import { frameItem, shapeItem } from './canvas-fixture'
import { fakeIndexedDb, type Row } from './fake-indexed-db'

/*
 * The 图像生成器's picture as data (G-10, G-11, G-15): the prompt it sends,
 * where it goes, that it is in no message but in the project's cost, and
 * that it lasts: a reload, two tabs, the planner using it. The image API
 * is a fake fetch; nothing is sent anywhere.
 */

const files = vi.hoisted(() => new Map<string, Blob>())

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
vi.mock('../lib/orphan-images', () => ({ scheduleImageSweep: () => () => {} }))
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  getSelf: vi.fn(async () => ({ success: false })),
}))

const SUNBURST = DEFAULT_IMAGE_MODEL
const price: PricingModel = {
  id: 1,
  model_name: SUNBURST,
  quota_type: 0,
  model_ratio: 37.5,
  completion_ratio: 2,
  enable_groups: ['default'],
  billing_mode: 'tiered_expr',
  billing_expr: 'tier("standard", p * 5 + img * 8 + c * 30)',
}

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
type Answer = (init: RequestInit) => Response | Promise<Response>
let answers: Answer[] = []
const sent: Array<{ url: string; model: string; prompt: string }> = []
const picture: Answer = () =>
  Response.json({
    data: [{ b64_json: PNG }],
    usage: { input_tokens: 300, output_tokens: 1000 },
  })
/** Never answers; rejects as fetch does once the request is cancelled. */
const hanging: Answer = (init) =>
  new Promise((_, reject) =>
    init.signal?.addEventListener('abort', () =>
      reject(new DOMException('aborted', 'AbortError'))
    )
  )

function start(over: Partial<Project> = {}) {
  const p: Project = {
    id: 'p',
    title: 'p',
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages: [],
    transcript: [],
    scene: { v: 2, background: null, items: [] },
    ...over,
  }
  useBearDrawStore.getState().init(1, [p])
  return p
}

const project = () => findProject('p') as Project
const generated = () => images(project().scene).filter((n) => n.meta.generator)

const ask = (over: Partial<Parameters<typeof generateOnCanvas>[0]> = {}) =>
  generateOnCanvas({
    projectId: 'p',
    text: 'a red bicycle',
    ratio: 'auto',
    model: SUNBURST,
    refs: [],
    at: { x: 500, y: 300 },
    ...over,
  })

beforeEach(() => {
  answers = []
  sent.length = 0
  files.clear()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const body = init.body
      if (body instanceof FormData) {
        sent.push({
          url,
          model: String(body.get('model')),
          prompt: String(body.get('prompt')),
        })
      } else {
        const json = JSON.parse(String(body)) as {
          model: string
          prompt: string
        }
        sent.push({ url, model: json.model, prompt: json.prompt })
      }
      const next = answers.shift()
      if (!next) throw new Error('no answer left')
      return next(init)
    })
  )
  setPicturesEnv({
    uid: 1,
    imageModels: [SUNBURST],
    prices: new Map([[SUNBURST, price]]),
    groupRatio: 1,
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  useBearDrawStore.setState({ projects: [], live: {} })
})

describe('the prompt sent (the replica’s image-prompt tests)', () => {
  const canvasRef: GeneratorRef = {
    kind: 'canvas',
    nodeId: 'n1',
    label: '首图',
    img: { id: 'i1', w: 8, h: 8 },
  }
  const upload: GeneratorRef = {
    kind: 'upload',
    img: { id: 'u1', w: 8, h: 8 },
    label: 'brush.png',
    file: 'brush.png:1:1',
  }

  test('without references: the words as written, then the ratio', () => {
    const words = '16:9 海报。保留「A & B」\n第二行。'
    expect(generatorPrompt(words, 'auto', [])).toBe(words)
    expect(generatorPrompt(words, '16:9', [])).toBe(
      `${words}\nAspect ratio 16:9 (wide landscape).`
    )
  })

  test('with references: their order, what they are for, the words kept whole', () => {
    const words = '保留「Studio Aa&B」\n按图 2 的笔触画图 1 中的船。'
    const prompt = generatorPrompt(words, '1:1', [canvasRef, upload])
    expect(prompt).toBe(
      [
        `Image 1 is reference「首图」. Image 2 is reference (user picture 1). ${REFERENCE_USE}`,
        words,
        'Aspect ratio 1:1 (square).',
      ].join('\n')
    )
    // the other order is the other numbering
    expect(generatorPrompt(words, 'auto', [upload, canvasRef])).toMatch(
      /^Image 1 is reference \(user picture 1\)\. Image 2 is reference「首图」\./
    )
  })

  test('a very long description still goes out whole', () => {
    const long = '甲'.repeat(15800)
    expect(generatorPrompt(long, 'auto', [])).toBe(long)
    expect(generatorPrompt(long, 'auto', [upload])).toContain(long)
  })
})

describe('drawing one picture', () => {
  test('waits in the middle of the view, then is a finished picture there, in no message, in the project’s cost', async () => {
    start({
      messages: [
        { id: 'u', role: 'user', at: 1, mode: 'agent', text: 'hi', refs: [] },
      ],
    })
    let release: () => void = () => {}
    answers.push(
      () =>
        new Promise((resolve) => {
          release = () => resolve(picture({}) as Response)
        })
    )
    const run = ask({ ratio: '16:9' })
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    const [waiting] = generated()
    expect(waiting.status).toBe('pending')
    expect(waiting.frameId).toBeUndefined()
    expect(Math.abs(waiting.x + waiting.w / 2 - 500)).toBeLessThanOrEqual(1)
    expect(Math.abs(waiting.y + waiting.h / 2 - 300)).toBeLessThanOrEqual(1)
    // sized by the ratio, as the chat's waiting pictures
    expect(waiting.w / waiting.h).toBeCloseTo(16 / 9, 2)
    release()
    const res = await run
    expect(res).toEqual({ status: 'done', nodeId: waiting.id, notSaved: false })
    const done = image(project().scene, waiting.id) as ImageItem
    expect(done.status).toBe('ready')
    expect(Math.abs(done.x + done.w / 2 - 500)).toBeLessThanOrEqual(1)
    expect(Math.abs(done.y + done.h / 2 - 300)).toBeLessThanOrEqual(1)
    // 300 * 5 + 1000 * 30 per 1M tokens
    expect(done.meta).toMatchObject({
      generator: true,
      model: SUNBURST,
      prompt: 'a red bicycle',
      cost: 0.0315,
      sent: {
        model: SUNBURST,
        prompt: 'a red bicycle\nAspect ratio 16:9 (wide landscape).',
        ratio: '16:9',
        pictures: 0,
      },
    })
    expect(done.meta.secs).toBeGreaterThan(0)
    expect(project().cost).toBeCloseTo(0.0315, 6)
    // the chat is as it was
    expect(project().messages).toHaveLength(1)
    expect(sent[0].url).toBe('/v1/images/generations')
  })

  test('over a set it stays where it waited, out of the set’s rows', async () => {
    start({
      scene: {
        v: 2,
        background: null,
        items: [
          frameItem('f', {
            x: 0,
            y: 0,
            w: 3000,
            h: 2000,
            layoutMode: 'manual',
          }),
        ],
      },
    })
    answers.push(picture)
    const res = await ask()
    const pic = generated()[0]
    expect(res).toMatchObject({ status: 'done', nodeId: pic.id })
    expect(pic.frameId).toBeUndefined()
    expect(Math.abs(pic.x + pic.w / 2 - 500)).toBeLessThanOrEqual(1)
    expect(Math.abs(pic.y + pic.h / 2 - 300)).toBeLessThanOrEqual(1)
    // on top of the set
    expect(project().scene.items.at(-1)?.id).toBe(pic.id)
  })

  test('one request at a time; the chat draws alongside', async () => {
    start({
      messages: [
        { id: 'u', role: 'user', at: 1, mode: 'agent', text: 'a', refs: [] },
        {
          id: 'a',
          role: 'agent',
          mode: 'agent',
          parts: [],
          status: 'running',
          startedAt: 1,
          cost: 0,
        },
      ],
    })
    answers.push(hanging)
    const first = ask()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    expect(await ask({ text: 'again' })).toEqual({ status: 'busy' })
    // the chat's picture is drawn while the generator waits
    answers.push(picture)
    const plan = {
      id: 'plan',
      ...makePlan('p', 'a', 'c1', {
        title: 't',
        items: [
          {
            label: 'cup',
            prompt: 'a cup',
            ratio: '1:1',
            refs: [],
            inputs: undefined,
          },
        ],
      }),
    }
    const drawn = await drawPlan('p', 'a', plan)
    expect(drawn.results[0].status).toBe('done')
    // deleting the waiting picture cancels the request: nothing charged
    useBearDrawStore.getState().updateProject('p', (p) => ({
      ...p,
      scene: {
        ...p.scene,
        items: p.scene.items.filter(
          (it) => !(it.kind === 'image' && it.meta.generator)
        ),
      },
    }))
    expect(await first).toEqual({ status: 'cancelled' })
    expect(generated()).toEqual([])
    const chatCost = drawn.cost
    expect(project().cost).toBeCloseTo(chatCost, 6)
  })

  test('a failure leaves no picture and no cost', async () => {
    start()
    answers.push(() =>
      Response.json(
        { error: { message: 'Too many requests' } },
        { status: 429 }
      )
    )
    const res = await ask()
    expect(res).toMatchObject({
      status: 'failed',
      model: SUNBURST,
      error: { kind: 'busy', status: 429 },
    })
    expect(generated()).toEqual([])
    expect(project().cost).toBe(0)
    expect(sent).toHaveLength(1)
  })

  test(`a canvas with ${MAX_ITEMS} objects takes no more: nothing is sent`, async () => {
    start({
      scene: {
        v: 2,
        background: null,
        items: Array.from({ length: MAX_ITEMS }, (_, i) =>
          shapeItem(`s${i}`, { x: i * 3 })
        ),
      },
    })
    expect(await ask()).toEqual({ status: 'full' })
    expect(sent).toEqual([])
  })
})

describe('what lasts', () => {
  const finished = (): ImageItem => ({
    kind: 'image',
    id: 'g1',
    x: 0,
    y: 0,
    w: 1200,
    h: 1200,
    status: 'ready',
    img: { id: 'i-g1', w: 1254, h: 1254 },
    natural: { w: 1254, h: 1254 },
    label: 'a red bicycle',
    meta: {
      generator: true,
      prompt: 'a red bicycle',
      model: SUNBURST,
      cost: 0.03,
      secs: 20,
      sent: {
        model: SUNBURST,
        prompt: 'a red bicycle',
        ratio: 'auto',
        pictures: 0,
      },
    },
  })

  test('a reload keeps a finished picture with all it recorded; one still waiting when the page closed is gone', async () => {
    vi.stubGlobal('indexedDB', fakeIndexedDb(new Map<string, Row>()))
    const waiting: ImageItem = {
      ...finished(),
      id: 'g2',
      status: 'pending',
      img: undefined,
      x: 2000,
    }
    const p = start({
      cost: 0.03,
      scene: { v: 2, background: null, items: [finished(), waiting] },
    })
    await saveProject(1, p, null)
    const [loaded] = await loadProjects(1)
    expect(image(loaded.scene, 'g1')).toEqual(finished())
    expect(image(loaded.scene, 'g2')).toBeUndefined()
    expect(loaded.cost).toBe(0.03)
  })

  test('two tabs: the picture of one and the other’s changes are both kept, and both costs', () => {
    const base = start()
    const mine: Project = {
      ...base,
      cost: 0.03,
      scene: { ...base.scene, items: [finished()] },
    }
    const chat: Message = {
      id: 'u',
      role: 'user',
      at: 2,
      mode: 'agent',
      text: 'hello',
      refs: [],
    }
    const theirs: Project = { ...base, cost: 0.02, messages: [chat] }
    const merged = mergeProjects(base, mine, theirs) as Project
    expect(image(merged.scene, 'g1')).toEqual(finished())
    expect(merged.messages).toEqual([chat])
    expect(merged.cost).toBeCloseTo(0.05, 6)
  })

  test('an older page that only knows chat pictures reads it as a finished picture, and gives it back as it was', () => {
    // bcffb1231 keeps a picture's meta as stored and settles only waiting
    // pictures; a finished one passes as it is.
    const p = start({ scene: { v: 2, background: null, items: [finished()] } })
    expect(settleProject(p)).toBe(p)
    const roundTrip = structuredClone(p)
    expect(image(roundTrip.scene, 'g1')).toEqual(finished())
  })

  test('the planner sees it, and can edit it as any other picture', () => {
    const p = start({ scene: { v: 2, background: null, items: [finished()] } })
    const prompt = buildSystemPrompt({ skills: [], project: p, brand: null })
    expect(prompt).toContain('g1「a red bicycle」')
    const inputs = itemInputs(
      p,
      {
        id: 'it',
        label: 'blue',
        prompt: 'make it blue',
        ratio: 'auto',
        model: SUNBURST,
        est: 0,
        on: true,
        base: 'g1',
      },
      []
    )
    expect(inputs).toEqual({ ids: ['i-g1'], roles: ['the picture to edit'] })
  })
})

describe('what the second review found (Codex, 12-02)', () => {
  test('a square waiting picture is at most 384 canvas units wide', async () => {
    start()
    answers.push(hanging)
    const run = ask()
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    const width = generated()[0].w
    useBearDrawStore.getState().removeProject('p')
    await run
    expect(width).toBeLessThanOrEqual(384)
  })

  test('the tab sends at most three image requests at once', async () => {
    start({
      messages: [
        {
          id: 'u',
          role: 'user',
          mode: 'agent',
          at: 1,
          text: 'three cups',
          refs: [],
        },
        {
          id: 'a',
          role: 'agent',
          mode: 'agent',
          startedAt: 1,
          status: 'running',
          cost: 0,
          parts: [],
        },
      ],
    })
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const hold: Answer = async (init) => {
      await gate
      return picture(init)
    }
    answers.push(hold, hold, hold, hold)
    const plan = makePlan('p', 'a', 'call', {
      title: 'cups',
      items: [1, 2, 3].map((n) => ({
        label: String(n),
        prompt: 'cup',
        ratio: '1:1' as const,
        refs: [],
        inputs: undefined,
      })),
    })
    const chatting = drawPlan('p', 'a', { ...plan, id: 'plan' })
    await vi.waitFor(() => expect(sent).toHaveLength(3))
    const direct = ask()
    await new Promise((resolve) => setTimeout(resolve, 60))
    const inFlight = sent.length
    release()
    await Promise.all([direct, chatting])
    expect(inFlight).toBeLessThanOrEqual(3)
  })
})

describe('one queue with the chat’s pictures (second review 4)', () => {
  test('behind three chat pictures it waits, shown waiting; deleted meanwhile, it sends nothing', async () => {
    start({
      messages: [
        {
          id: 'u',
          role: 'user',
          mode: 'agent',
          at: 1,
          text: 'three cups',
          refs: [],
        },
        {
          id: 'a',
          role: 'agent',
          mode: 'agent',
          startedAt: 1,
          status: 'running',
          cost: 0,
          parts: [],
        },
      ],
    })
    let release!: () => void
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const hold: Answer = async (init) => {
      await gate
      return picture(init)
    }
    answers.push(hold, hold, hold)
    const plan = makePlan('p', 'a', 'call', {
      title: 'cups',
      items: [1, 2, 3].map((n) => ({
        label: String(n),
        prompt: 'cup',
        ratio: '1:1' as const,
        refs: [],
        inputs: undefined,
      })),
    })
    const chatting = drawPlan('p', 'a', { ...plan, id: 'plan' })
    await vi.waitFor(() => expect(sent).toHaveLength(3))
    const direct = ask()
    await vi.waitFor(() => expect(generated()).toHaveLength(1))
    expect(generated()[0].status).toBe('pending')
    const id = generated()[0].id
    useBearDrawStore.getState().updateProject('p', (p) => ({
      ...p,
      scene: {
        ...p.scene,
        items: p.scene.items.filter((it) => it.id !== id),
      },
    }))
    expect(await direct).toEqual({ status: 'cancelled' })
    release()
    await chatting
    expect(sent).toHaveLength(3)
    expect(project().cost).toBeGreaterThan(0)
  })
})

describe('the waiting picture’s size (second review 7)', () => {
  test('384 px on screen at any zoom; 60% of a narrower view, never under 96 px', () => {
    expect(waitingWidth(1280, 1)).toBe(384)
    expect(waitingWidth(1280, 0.67)).toBe(Math.round(384 / 0.67))
    expect(waitingWidth(1280, 2)).toBe(192)
    expect(waitingWidth(400, 1)).toBe(240)
    expect(waitingWidth(100, 1)).toBe(96)
  })

  test('the picture that arrives keeps the waiting box and its middle; its pixels are in natural', async () => {
    start()
    answers.push(picture)
    const res = await ask({ ratio: '16:9', width: 300, at: { x: 500, y: 300 } })
    if (res.status !== 'done') throw new Error(res.status)
    const pic = image(project().scene, res.nodeId) as ImageItem
    expect(pic.natural).toEqual({ w: 1254, h: 1254 })
    expect(pic.w).toBe(300)
    expect(pic.x + pic.w / 2).toBeCloseTo(500, 6)
    expect(pic.y + pic.h / 2).toBeCloseTo(300, 6)
  })
})
