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
import { t } from 'i18next'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import type { PricingModel } from '@/features/pricing/types'
import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import { failedNote } from '../components/canvas/use-canvas-view'
import { failureLines, failureReason } from '../components/parts/failure-text'
import { DEFAULT_IMAGE_MODEL } from '../constants'
import { drawPlan, makePlan, type PlanPart } from '../lib/agent/plan'
import type { PlanArgsT } from '../lib/agent/tools'
import { image } from '../lib/canvas-model'
import { retryPicture } from '../lib/engine'
import { failureNote, generateOnCanvas } from '../lib/image-generator'
import { failureKind } from '../lib/picture-failure'
import {
  estimatePicture,
  onPictureFinished,
  setPicturesEnv,
} from '../lib/pictures'
import { loadProjects, saveProject } from '../lib/storage'
import type { Message, Project, ProgressItem } from '../types'
import { fakeIndexedDb, type Row } from './fake-indexed-db'

/*
 * The image model picked for a message draws every picture of its turn,
 * and only it: the plan card prices it, the request names it, a failure
 * is not tried again on its own, says which kind it was and costs nothing.
 * The image API is a fake fetch; nothing is sent anywhere.
 */

vi.mock('@/features/draw/lib/draw-key', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/draw-key')>()),
  getDrawKey: vi.fn(async () => 'sk-fixture'),
}))
vi.mock('@/features/draw/lib/images', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/images')>()),
  prepareImage: vi.fn(async (blob: Blob) => ({ w: 8, h: 8, thumb: blob })),
  primeImageUrls: vi.fn(),
}))
vi.mock('@/features/draw/lib/storage', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/storage')>()),
  putImage: vi.fn(async () => undefined),
  requestPersistence: vi.fn(),
  loadRooms: vi.fn(async () => []),
}))
vi.mock('../lib/orphan-images', () => ({ scheduleImageSweep: () => () => {} }))
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  getSelf: vi.fn(async () => ({ success: false })),
}))

const SUNBURST = DEFAULT_IMAGE_MODEL
const FLARE = 'gpt-image-2.6-flare'

const price = (model: string, out: number): PricingModel => ({
  id: 1,
  model_name: model,
  quota_type: 0,
  model_ratio: 37.5,
  completion_ratio: 2,
  enable_groups: ['default'],
  billing_mode: 'tiered_expr',
  billing_expr: `tier("standard", p * 5 + img * 8 + c * ${out})`,
})

const env = (models: string[]) =>
  setPicturesEnv({
    uid: 1,
    imageModels: models,
    prices: new Map([
      [SUNBURST, price(SUNBURST, 30)],
      [FLARE, price(FLARE, 10)],
    ]),
    groupRatio: 1,
  })

const user = (id: string, over: object = {}): Message => ({
  id,
  role: 'user',
  at: 1,
  mode: 'agent',
  text: 'a cup',
  refs: [],
  ...over,
})
const agent = (id: string): Message => ({
  id,
  role: 'agent',
  mode: 'agent',
  parts: [],
  status: 'running',
  startedAt: 1,
  cost: 0,
})

function start(messages: Message[]) {
  const p: Project = {
    id: 'p',
    title: 'p',
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages,
    transcript: [],
    scene: { v: 2, background: null, items: [] },
  }
  useBearDrawStore.getState().init(1, [p])
}

const args = (ratio: '1:1' | '16:9' = '1:1'): PlanArgsT => ({
  title: 'cups',
  items: [
    { label: 'cup', prompt: 'a white cup', ratio, refs: [], inputs: undefined },
  ],
})

/** The image API: answers each request in turn, records what it was sent. */
let answers: Array<() => Response | Promise<Response>> = []
const sent: Array<{ url: string; model: string; prompt: string }> = []
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const picture = () =>
  Response.json({ data: [{ b64_json: PNG }] }, { status: 200 })
const failing = (status: number, message: string) => () =>
  Response.json({ error: { message } }, { status })
/**
 * A streamed generation (stream: true) that ends in an error event: HTTP
 * 200, the error in the stream, as lib/image-stream.ts reads it.
 */
const streamedError = (error: object) => () => {
  const enc = new TextEncoder()
  const chunks = [
    'event: keepalive\ndata: {"type":"keepalive"}\n\n',
    `event: error\ndata: ${JSON.stringify({ type: 'error', error })}\n\n`,
  ]
  const body = new ReadableStream<Uint8Array>({
    start(ctrl) {
      for (const c of chunks) ctrl.enqueue(enc.encode(c))
      ctrl.close()
    },
  })
  return new Response(body, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  })
}

beforeEach(() => {
  answers = []
  sent.length = 0
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as {
        model: string
        prompt: string
      }
      sent.push({ url, model: body.model, prompt: body.prompt })
      const next = answers.shift()
      if (!next) throw new Error('no answer left')
      return next()
    })
  )
  env([SUNBURST, FLARE])
})

afterEach(() => {
  vi.unstubAllGlobals()
  useBearDrawStore.setState({ projects: [], live: {} })
})

async function drawTurn(agentId: string) {
  const plan: PlanPart = {
    id: `plan-${agentId}`,
    ...makePlan('p', agentId, 'c1', args()),
  }
  const drawn = await drawPlan('p', agentId, plan)
  const p = findProject('p') as Project
  const m = p.messages.find((x) => x.id === agentId)
  const part =
    m?.role === 'agent' ? m.parts.find((x) => x.type === 'progress') : null
  const item = (
    part?.type === 'progress' ? part.items[0] : null
  ) as ProgressItem
  return { plan, drawn, project: p, item }
}

describe('the plan card', () => {
  test('uses and prices the model picked with the message', () => {
    start([user('u', { imageModel: FLARE }), agent('a')])
    const plan = makePlan('p', 'a', 'c1', args())
    expect(plan.items[0].model).toBe(FLARE)
    const flare = estimatePicture(FLARE, {
      edit: false,
      refs: 0,
      transparent: false,
    })
    const sunburst = estimatePicture(SUNBURST, {
      edit: false,
      refs: 0,
      transparent: false,
    })
    expect(plan.items[0].est).toBe(flare)
    expect(flare).not.toBe(sunburst)
  })

  test('自动 is GPT Image 2.6 Sunburst, else the first model of the account', () => {
    start([user('u'), agent('a')])
    expect(makePlan('p', 'a', 'c1', args()).items[0].model).toBe(SUNBURST)
    env(['gpt-image-2.5-flare', FLARE])
    expect(makePlan('p', 'a', 'c1', args()).items[0].model).toBe(
      'gpt-image-2.5-flare'
    )
  })

  test('a model picked while a turn runs is for the next message, not this turn', () => {
    // a1 was sent with Flare; the menu was then set to Sunburst and the
    // next message (an answer typed into the waiting card) went with it
    start([
      user('u1', { imageModel: FLARE }),
      agent('a1'),
      user('u2', { reply: true, imageModel: SUNBURST }),
      agent('a2'),
    ])
    // a plan made again in the first turn (after the check) keeps Flare
    expect(makePlan('p', 'a1', 'c2', args()).items[0].model).toBe(FLARE)
    expect(makePlan('p', 'a2', 'c3', args()).items[0].model).toBe(SUNBURST)
  })
})

describe('drawing with the picked model', () => {
  test('the request names it, and the picture records it and the full prompt', async () => {
    start([user('u', { imageModel: FLARE }), agent('a')])
    answers.push(picture)
    const { drawn, item, project } = await drawTurn('a')
    expect(drawn.results[0].status).toBe('done')
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      url: '/v1/images/generations',
      model: FLARE,
    })
    const node = image(project.scene, item.nodeId)
    expect(node?.meta.model).toBe(FLARE)
    expect(node?.meta.sent).toEqual({
      model: FLARE,
      prompt: sent[0].prompt,
      ratio: '1:1',
      pictures: 0,
    })
    // the ratio sentence is part of what was sent
    expect(sent[0].prompt).toBe('a white cup\nAspect ratio 1:1 (square).')
  })

  test('the model and the prompt sent are still there after a reload', async () => {
    vi.stubGlobal('indexedDB', fakeIndexedDb(new Map<string, Row>()))
    start([user('u', { imageModel: FLARE }), agent('a')])
    answers.push(picture)
    const { item, project } = await drawTurn('a')
    await saveProject(1, project, null)
    const [loaded] = await loadProjects(1)
    const u = loaded.messages.find((m) => m.id === 'u')
    expect(u?.role === 'user' && u.imageModel).toBe(FLARE)
    expect(image(loaded.scene, item.nodeId)?.meta.sent).toEqual({
      model: FLARE,
      prompt: sent[0].prompt,
      ratio: '1:1',
      pictures: 0,
    })
  })

  test('a failure is not tried again: one request, and 重试 asks the same model once more', async () => {
    start([user('u', { imageModel: FLARE }), agent('a')])
    answers.push(failing(429, 'Rate limit reached'))
    const { drawn, item, project } = await drawTurn('a')
    expect(sent).toHaveLength(1)
    expect(drawn.results[0].status).toBe('failed')
    expect(item.status).toBe('failed')
    expect(project.cost).toBe(0)
    expect(drawn.cost).toBe(0)

    answers.push(picture)
    retryPicture('p', item.nodeId)
    await vi.waitFor(() => {
      const node = image((findProject('p') as Project).scene, item.nodeId)
      expect(node?.status).toBe('ready')
    })
    expect(sent.map((x) => x.model)).toEqual([FLARE, FLARE])
  })

  test.each([
    [
      'the model turned the content down',
      failing(400, 'Your request was rejected by the safety system'),
      'This description did not pass content review',
    ],
    [
      'a limit of requests or of the model (429), even when it says quota',
      failing(429, 'You exceeded your current quota'),
      "Too many requests, or the model's quota is used up; try again later",
    ],
    [
      'the balance (402)',
      failing(402, 'Payment required'),
      'Not enough balance for this picture',
    ],
    [
      'a timeout',
      failing(504, 'Gateway timeout'),
      'Timed out or the connection dropped; this picture was not drawn',
    ],
    [
      'a dropped connection',
      () => Promise.reject(new TypeError('Failed to fetch')),
      'Timed out or the connection dropped; this picture was not drawn',
    ],
    [
      'anything else',
      failing(400, 'Invalid value for size'),
      'This picture was not drawn',
    ],
  ])(
    'a failure because of %s says so, once, and costs nothing',
    async (_, answer, words) => {
      start([user('u', { imageModel: FLARE }), agent('a')])
      answers.push(answer)
      const { drawn, item, project } = await drawTurn('a')
      expect(sent).toHaveLength(1)
      expect(item.status).toBe('failed')
      expect(failureReason(t, item)).toBe(words)
      expect(item.model).toBe(FLARE)
      expect(drawn.cost).toBe(0)
      expect(project.cost).toBe(0)
      const m = project.messages.find((x) => x.id === 'a')
      expect(m?.role === 'agent' && m.cost).toBe(0)
      // what was sent stays readable on the failed picture
      expect(image(project.scene, item.nodeId)?.meta.sent?.model).toBe(FLARE)
    }
  )

  // The same five kinds when the stream says it (HTTP 200): the shapes of
  // the real error event (image-stream.test.ts) with the codes and words
  // the gateway uses for each.
  test.each([
    [
      'the model turned the content down',
      {
        message: 'Your request was rejected by the safety system',
        code: 'moderation_blocked',
      },
      'This description did not pass content review',
    ],
    [
      'a limit of the model (Codex at capacity)',
      { message: 'Codex is at capacity', code: 'turn_rate_limit_exceeded' },
      "Too many requests, or the model's quota is used up; try again later",
    ],
    [
      'the balance',
      {
        message: '用户额度不足, 剩余额度: $0.01',
        code: 'insufficient_user_quota',
      },
      'Not enough balance for this picture',
    ],
    [
      'a timeout',
      { message: 'Request timed out' },
      'Timed out or the connection dropped; this picture was not drawn',
    ],
    [
      'a dropped upstream connection',
      { message: 'stream disconnected before completion' },
      'Timed out or the connection dropped; this picture was not drawn',
    ],
    [
      'anything else',
      { message: 'Invalid value for size', code: 'invalid_value' },
      'This picture was not drawn',
    ],
  ])(
    'a streamed reply that ends in an error because of %s says so, once, and costs nothing',
    async (_, error, words) => {
      start([user('u', { imageModel: FLARE }), agent('a')])
      answers.push(streamedError(error))
      const { drawn, item, project } = await drawTurn('a')
      expect(sent).toHaveLength(1)
      expect(sent[0].url).toBe('/v1/images/generations')
      expect(item.status).toBe('failed')
      expect(failureReason(t, item)).toBe(words)
      expect(drawn.cost).toBe(0)
      expect(project.cost).toBe(0)
    }
  )

  // neon--break-sse-timeout
  test('a streamed timeout is a timeout for the chat and the 图像生成器 alike', async () => {
    start([user('u'), agent('a')])
    const timedOut = streamedError({ message: 'Request timed out' })
    answers.push(timedOut, timedOut)
    const { item } = await drawTurn('a')
    const gen = await generateOnCanvas({
      projectId: 'p',
      text: 'a cup',
      ratio: '1:1',
      model: SUNBURST,
      refs: [],
      at: { x: 0, y: 0 },
    })
    const genKind =
      gen.status === 'failed' ? failureKind(gen.error) : gen.status
    expect(
      `sse-timeout actual=chatKind:${failureKind(item.error ?? { kind: 'other' })},genKind:${genKind},reason:${failureReason(t, item)}`
    ).toBe(
      'sse-timeout actual=chatKind:network,genKind:network,reason:Timed out or the connection dropped; this picture was not drawn'
    )
  })
})

describe('what the second review found (Codex, 12-02)', () => {
  test('only a prompt that left the browser is recorded as sent', async () => {
    start([user('u'), agent('a')])
    const { getDrawKey } = await import('@/features/draw/lib/draw-key')
    vi.mocked(getDrawKey).mockRejectedValueOnce(
      new Error('fixture: unavailable')
    )
    const { item, project } = await drawTurn('a')
    expect(sent).toHaveLength(0)
    expect(image(project.scene, item.nodeId)?.meta.sent).toBeUndefined()
  })

  test('a model the account may not use is not asked again', async () => {
    start([user('u'), agent('a')])
    answers.push(
      failing(403, 'Model not allowed'),
      failing(403, 'Model not allowed')
    )
    await drawTurn('a')
    expect(sent).toHaveLength(1)
  })
})

describe('what a failure says was charged (second review 3)', () => {
  const NOT = 'GPT Image 2.6 Sunburst · Not charged'
  const MAYBE =
    'GPT Image 2.6 Sunburst · May have been charged; see the usage log'
  /** A stream that breaks after it started: no picture, no error event. */
  const cutShort = () => {
    const body = new ReadableStream<Uint8Array>({
      start(ctrl) {
        ctrl.enqueue(
          new TextEncoder().encode(
            'event: keepalive\ndata: {"type":"keepalive"}\n\n'
          )
        )
        ctrl.error(new TypeError('network error'))
      },
    })
    return new Response(body, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    })
  }
  const dropped = () => {
    throw new TypeError('Failed to fetch')
  }

  test.each([
    ['no token: the request never left', 'token', NOT, 0],
    ['the API answered with an error', failing(500, 'upstream error'), NOT, 1],
    ['the connection dropped once it was sent', dropped, MAYBE, 1],
    [
      'a gateway stopped waiting (524)',
      failing(524, 'A timeout occurred'),
      MAYBE,
      1,
    ],
    ['the stream was cut short', cutShort, MAYBE, 1],
  ] as const)(
    '%s: the chat, the canvas and the 图像生成器 say the same',
    async (_, answer, said, requests) => {
      start([user('u'), agent('a')])
      const { getDrawKey } = await import('@/features/draw/lib/draw-key')
      if (answer === 'token') {
        vi.mocked(getDrawKey)
          .mockRejectedValueOnce(new Error('fixture: unavailable'))
          .mockRejectedValueOnce(new Error('fixture: unavailable'))
      } else answers.push(answer, answer)
      const { item, project } = await drawTurn('a')
      expect(sent).toHaveLength(requests)
      expect(failureLines(t, item).at(-1)).toBe(said)
      expect(failedNote(project, t, item.nodeId)).toEqual(failureLines(t, item))
      expect(project.cost).toBe(0)
      const gen = await generateOnCanvas({
        projectId: 'p',
        text: 'a cup',
        ratio: '1:1',
        model: SUNBURST,
        refs: [],
        at: { x: 0, y: 0 },
      })
      if (gen.status !== 'failed') throw new Error(gen.status)
      expect(failureNote(gen).at(-1)).toEqual(said)
    }
  )

  test('the picture came back but the browser cannot store it: paid, shown, and told it lasts only here', async () => {
    start([user('u'), agent('a')])
    const { putImage } = await import('@/features/draw/lib/storage')
    vi.mocked(putImage).mockRejectedValueOnce(
      new DOMException('unavailable', 'UnknownError')
    )
    const told: boolean[] = []
    const off = onPictureFinished((e) => told.push(Boolean(e.notSaved)))
    answers.push(picture)
    const { item, project } = await drawTurn('a')
    off()
    expect(item.status).toBe('done')
    expect(item.cost).toBeGreaterThan(0)
    expect(project.cost).toBe(item.cost)
    expect(told).toEqual([true])
  })

  test('the reply came back but cannot be read: what it cost stays, and it may have been charged', async () => {
    start([user('u'), agent('a')])
    const { prepareImage } = await import('@/features/draw/lib/images')
    vi.mocked(prepareImage).mockRejectedValueOnce(new Error('cannot decode'))
    answers.push(picture)
    const { item, project, drawn } = await drawTurn('a')
    expect(item.status).toBe('failed')
    expect(failureLines(t, item).at(-1)).toBe(MAYBE)
    expect(project.cost).toBeGreaterThan(0)
    expect(drawn.cost).toBe(project.cost)
  })
})

describe('a token the API turned down (second review 5)', () => {
  test('401: a new token for the next try, this picture is not sent again and says so', async () => {
    start([user('u'), agent('a')])
    const { getDrawKey } = await import('@/features/draw/lib/draw-key')
    vi.mocked(getDrawKey).mockClear()
    answers.push(failing(401, 'invalid token'), failing(401, 'invalid token'))
    const { item } = await drawTurn('a')
    expect(sent).toHaveLength(1)
    expect(vi.mocked(getDrawKey).mock.calls.map((c) => c[3] ?? false)).toEqual([
      false,
      true,
    ])
    // the model to draw with goes along, so the token is checked for it
    expect(vi.mocked(getDrawKey).mock.calls.map((c) => c[2])).toEqual([
      SUNBURST,
      SUNBURST,
    ])
    expect(failureReason(t, item)).toBe(
      'The drawing token had expired; try again'
    )
    expect(failureLines(t, item).at(-1)).toBe(
      'GPT Image 2.6 Sunburst · Not charged'
    )
  })

  test('403 Model not allowed: the token stays, the account may not use that model', async () => {
    start([user('u'), agent('a')])
    const { getDrawKey } = await import('@/features/draw/lib/draw-key')
    vi.mocked(getDrawKey).mockClear()
    answers.push(failing(403, 'Model not allowed'))
    const { item } = await drawTurn('a')
    expect(vi.mocked(getDrawKey).mock.calls.map((c) => c[3] ?? false)).toEqual([
      false,
    ])
    expect(failureKind(item.error ?? { kind: 'other' })).toBe('denied')
    expect(failureReason(t, item)).toBe(
      'This account cannot use this image model; pick another one'
    )
  })
})
