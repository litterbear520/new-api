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
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { t } from 'i18next'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import type { PricingModel } from '@/features/pricing/types'
import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import {
  clearCanvasHistory,
  recordStep,
  stepCanvas,
} from '../components/canvas/canvas-history'
import { CanvasView } from '../components/canvas/canvas-view'
import { failedNote } from '../components/canvas/use-canvas-view'
import { ProgressGrid } from '../components/parts/progress-grid'
import { DEFAULT_IMAGE_MODEL } from '../constants'
import { drawPlan, makePlan, type PlanPart } from '../lib/agent/plan'
import { deleteImage, image } from '../lib/canvas-model'
import { setPicturesEnv } from '../lib/pictures'
import { editScene } from '../lib/project-edit'
import { settleProject } from '../lib/storage'
import type { Message, ProgressItem, Project, SentPrompt } from '../types'
import { cleanUp, picture, scene, showScene } from './canvas-fixture'
import { control, showing } from './canvas-picture-bar.fixture'

/*
 * 实际生图提示词 (G-20, G-39): a drawn picture's 更多操作 opens what its
 * image model was sent, read only, with the model, the ratio and how many
 * pictures went with it, and copies it. A failed picture on the canvas
 * says why and with which model.
 */

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))
vi.mock('@/features/draw/lib/images', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/images')>()),
  cachedImageUrl: (id: string, variant: string) => `blob:${id}-${variant}`,
  loadImageUrl: async (id: string, variant: string) => `blob:${id}-${variant}`,
  prepareImage: vi.fn(async (blob: Blob) => ({ w: 800, h: 800, thumb: blob })),
  primeImageUrls: vi.fn(),
}))
vi.mock('@/features/draw/lib/draw-key', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/draw-key')>()),
  getDrawKey: vi.fn(async () => 'sk-fixture'),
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

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  document.body.replaceChildren()
  vi.unstubAllGlobals()
  useBearDrawStore.setState({ projects: [], live: {}, drawing: {} })
})

const SENT: SentPrompt = {
  model: 'gpt-image-2.6-flare',
  prompt:
    'Image 1 is the picture to edit.\nMake the cup white.\nAspect ratio 3:4 (portrait).',
  ratio: '3:4',
  pictures: 2,
}

const base: Project = {
  id: 'p1',
  title: 'p1',
  createdAt: 1,
  updatedAt: 1,
  cost: 0,
  messages: [],
  transcript: [],
  scene: scene([]),
  camera: { x: 0, y: 0, s: 0.5 },
}

function open(p: Project) {
  const view = render(
    <CanvasView
      project={p}
      onUpload={vi.fn()}
      onEdit={vi.fn()}
      onExport={vi.fn()}
      onMarked={vi.fn()}
    />
  )
  return { view }
}

const menuItems = (root: HTMLElement) =>
  [...root.querySelectorAll('.bd-cv-menu-item > span')].map(
    (s) => s.textContent
  )

test('更多操作 of a drawn picture offers it; a picture without a record does not', async () => {
  const v = showScene(
    scene([
      picture('a', { meta: { prompt: 'a white cup', sent: SENT } }),
      picture('b', { x: 1200, meta: { upload: true } }),
    ]),
    { camera: { x: 0, y: 0, s: 0.5 } }
  )
  await showing(v.cv, ['b'])
  control(v.cv, 'More object actions').click()
  expect(menuItems(v.cv.el)).not.toContain('Prompt sent to the image model')

  await showing(v.cv, ['a'])
  control(v.cv, 'More object actions').click()
  // the copy of the planner's description stays next to it
  expect(menuItems(v.cv.el)).toEqual(
    expect.arrayContaining([
      'Copy description',
      'Prompt sent to the image model',
    ])
  )
  cleanUp()
})

test('it opens read only with the model, the ratio and the pictures, and copies the whole text', async () => {
  const user = userEvent.setup()
  const { view } = open({
    ...base,
    scene: scene([
      picture('a', { meta: { prompt: 'a white cup', sent: SENT } }),
    ]),
  })
  const node = view.container.querySelector('[data-cv-id="a"]')
  node?.dispatchEvent(
    new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
  )
  const item = [
    ...view.container.querySelectorAll<HTMLElement>('.bd-cv-menu-item'),
  ].find((x) => x.textContent === 'Prompt sent to the image model')
  if (!item) throw new Error(`no item: ${menuItems(view.container).join(', ')}`)
  await user.click(item)

  const dialog = await screen.findByRole('dialog', {
    name: 'Prompt sent to the image model',
  })
  const text = within(dialog)
  expect(text.getByText('GPT Image 2.6 Flare')).toBeVisible()
  expect(text.getByText('3:4')).toBeVisible()
  expect(text.getByText('2 attached')).toBeVisible()
  // the whole text, line breaks and all, and nothing to type into
  const shown = text.getByLabelText('Prompt sent to the image model')
  expect(shown.textContent).toBe(SENT.prompt)
  expect(dialog.querySelector('textarea, input')).toBeNull()

  await user.click(text.getByRole('button', { name: 'Copy' }))
  expect(await navigator.clipboard.readText()).toBe(SENT.prompt)
  view.unmount()
})

test('a failed picture on the canvas says why, with the model, and that nothing was charged', async () => {
  const failed: Message = {
    id: 'a',
    role: 'agent',
    mode: 'agent',
    status: 'done',
    startedAt: 1,
    cost: 0,
    parts: [
      {
        id: 'pr',
        type: 'progress',
        groupId: 'g',
        items: [
          {
            id: 'it',
            nodeId: 'n',
            label: 'cup',
            model: 'gpt-image-2.6-flare',
            prompt: 'a cup',
            status: 'failed',
            error: { kind: 'busy', message: 'Too many requests', status: 429 },
          },
        ],
      },
    ],
  }
  const { view } = open({
    ...base,
    messages: [failed],
    scene: scene([picture('n', { status: 'failed', img: undefined })]),
  })
  const card = await vi.waitFor(() => {
    const el = view.container.querySelector('.bd-cv-failed')
    if (!el) throw new Error('no failed card')
    return el
  })
  expect(
    [...card.querySelectorAll('span:not(.bd-cv-failed-ic)')].map(
      (s) => s.textContent
    )
  ).toEqual(
    expect.arrayContaining([
      "Too many requests, or the model's quota is used up; try again later",
      'GPT Image 2.6 Flare · Not charged',
    ])
  )
  view.unmount()
})

/** What a canvas failed card says, without its 重试 button. */
const cardLines = (card: Element) =>
  [...card.querySelectorAll('span:not(.bd-cv-failed-ic)')]
    .filter((x) => !x.closest('button'))
    .map((x) => x.textContent)

// neon--break-lost-canvas-note
test('a picture lost when the page closed (maybe billed) is not called free: the canvas says what the chat says', async () => {
  const drawing: Message = {
    id: 'a1',
    role: 'agent',
    mode: 'agent',
    status: 'running',
    startedAt: 1,
    cost: 0,
    parts: [
      {
        id: 'pr1',
        type: 'progress',
        groupId: 'g1',
        items: [
          {
            id: 'it1',
            nodeId: 'n1',
            label: 'cup',
            model: DEFAULT_IMAGE_MODEL,
            prompt: 'a cup',
            status: 'drawing',
          },
        ],
      },
    ],
  }
  const settled = settleProject({
    ...base,
    messages: [drawing],
    scene: scene([picture('n1', { status: 'pending', img: undefined })]),
  })
  const lines = failedNote(settled, t, 'n1')
  const { view } = open(settled)
  const card = await vi.waitFor(() => {
    const el = view.container.querySelector('.bd-cv-failed')
    if (!el) throw new Error('no failed card')
    return el
  })
  const spans = cardLines(card)
  expect(
    `lost-picture-note actual=lines:${JSON.stringify(lines)},dom:${JSON.stringify(spans)}`
  ).not.toContain('Not charged')
  expect(spans).toEqual([
    'The page closed before this picture finished',
    'GPT Image 2.6 Sunburst · May have been charged; see the usage log',
  ])
  view.unmount()

  // the chat's tile of it: the same words
  const m = settled.messages[0]
  const part = m.role === 'agent' ? m.parts[0] : null
  if (part?.type !== 'progress') throw new Error('no progress')
  const chat = render(<ProgressGrid projectId='p1' part={part} />)
  const tile = [
    ...chat.container.querySelectorAll('.bd-tile-why, .bd-tile-model'),
  ].map((x) => x.textContent)
  expect(tile).toEqual(spans)
})

test('a failed picture: the chat’s tile and the canvas card say the same, and that nothing was charged', async () => {
  const failed: Message = {
    id: 'a',
    role: 'agent',
    mode: 'agent',
    status: 'done',
    startedAt: 1,
    cost: 0,
    parts: [
      {
        id: 'pr',
        type: 'progress',
        groupId: 'g',
        items: [
          {
            id: 'it',
            nodeId: 'n',
            label: 'cup',
            model: 'gpt-image-2.6-flare',
            prompt: 'a cup',
            status: 'failed',
            error: { kind: 'balance', status: 402 },
          },
        ],
      },
    ],
  }
  const { view } = open({
    ...base,
    messages: [failed],
    scene: scene([picture('n', { status: 'failed', img: undefined })]),
  })
  const card = await vi.waitFor(() => {
    const el = view.container.querySelector('.bd-cv-failed')
    if (!el) throw new Error('no failed card')
    return el
  })
  const spans = cardLines(card)
  expect(spans).toEqual([
    'Not enough balance for this picture',
    'GPT Image 2.6 Flare · Not charged',
  ])
  view.unmount()
  const part = failed.role === 'agent' ? failed.parts[0] : null
  if (part?.type !== 'progress') throw new Error('no progress')
  const chat = render(<ProgressGrid projectId='p1' part={part} />)
  expect(
    [...chat.container.querySelectorAll('.bd-tile-why, .bd-tile-model')].map(
      (x) => x.textContent
    )
  ).toEqual(spans)
})

// neon--break-sent-prompt-undo-queued
test.each(['drawn', 'still drawing'] as const)(
  'a picture deleted while queued, sent meanwhile and brought back by 撤销 (%s) has what was sent',
  async (when) => {
    clearCanvasHistory()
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
    setPicturesEnv({
      uid: 1,
      imageModels: [SUNBURST],
      prices: new Map([[SUNBURST, price]]),
      groupRatio: 1,
    })
    const PNG =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const releases: Array<() => void> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            releases.push(() =>
              resolve(
                Response.json({
                  data: [{ b64_json: PNG }],
                  usage: { input_tokens: 300, output_tokens: 1000 },
                })
              )
            )
          })
      )
    )
    useBearDrawStore.getState().init(1, [
      {
        ...base,
        messages: [
          {
            id: 'u',
            role: 'user',
            at: 1,
            mode: 'agent',
            text: '4 cups',
            refs: [],
          },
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
      },
    ])
    // 4 pictures, 3 at a time: the 4th waits in the queue, not sent yet
    const plan: PlanPart = {
      id: 'pl1',
      ...makePlan('p1', 'a', 'c1', {
        title: 'cups',
        items: [1, 2, 3, 4].map((n) => ({
          label: `cup${n}`,
          prompt: `cup number ${n}`,
          ratio: '1:1' as const,
          refs: [],
          inputs: undefined,
        })),
      }),
    }
    const run = drawPlan('p1', 'a', plan)
    await vi.waitFor(() => expect(releases).toHaveLength(3))
    const msg = (findProject('p1') as Project).messages[1]
    const prog =
      msg.role === 'agent' ? msg.parts.find((x) => x.type === 'progress') : null
    const fourth = prog?.type === 'progress' ? prog.items[3] : null
    if (!fourth) throw new Error('no 4th picture')
    const before = (findProject('p1') as Project).scene
    editScene('p1', (s) => deleteImage(s, fourth.nodeId))
    recordStep('p1', {
      before,
      after: (findProject('p1') as Project).scene,
      selBefore: [fourth.nodeId],
      selAfter: [],
    })
    while (releases.length) releases.shift()?.()
    await vi.waitFor(() => expect(releases).toHaveLength(1))
    if (when === 'still drawing') {
      stepCanvas('p1', 'undo')
      const waiting = image((findProject('p1') as Project).scene, fourth.nodeId)
      expect(waiting?.status).toBe('pending')
      expect(waiting?.meta.sent?.prompt).toBe(
        'cup number 4\nAspect ratio 1:1 (square).'
      )
    }
    releases.shift()?.()
    await run

    if (when === 'drawn') stepCanvas('p1', 'undo')
    const back = image((findProject('p1') as Project).scene, fourth.nodeId)
    expect(
      `undo-queued-sent actual=status:${back?.status},hasSent:${Boolean(back?.meta.sent)}`
    ).toBe('undo-queued-sent actual=status:ready,hasSent:true')
    expect(back?.meta.sent).toEqual({
      model: SUNBURST,
      prompt: 'cup number 4\nAspect ratio 1:1 (square).',
      ratio: '1:1',
      pictures: 0,
    })
  }
)

describe('read from the picture’s job, sent or not, from the chat too (second review 6)', () => {
  const JOB = {
    model: 'gpt-image-2.6-flare',
    prompt: 'a white cup\nAspect ratio 1:1 (square).',
    transparent: false,
    inputs: [],
    ratio: '1:1' as const,
  }
  const reply = (item: Partial<ProgressItem>): Message => ({
    id: 'a',
    role: 'agent',
    mode: 'agent',
    status: 'done',
    startedAt: 1,
    cost: 0,
    parts: [
      {
        id: 'pr',
        type: 'progress',
        groupId: 'g',
        items: [
          {
            id: 'it',
            nodeId: 'n',
            label: 'cup',
            model: JOB.model,
            prompt: 'a white cup',
            status: 'done',
            job: JOB,
            ...item,
          },
        ],
      },
    ],
  })

  async function openSent(p: Project) {
    const user = userEvent.setup()
    const { view } = open(p)
    const node = await vi.waitFor(() => {
      const el = view.container.querySelector('[data-cv-id="n"]')
      if (!el) throw new Error('no picture')
      return el
    })
    node.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    )
    const item = [
      ...view.container.querySelectorAll<HTMLElement>('.bd-cv-menu-item'),
    ].find((x) => x.textContent === 'Prompt sent to the image model')
    if (!item) {
      throw new Error(`no item: ${menuItems(view.container).join(', ')}`)
    }
    await user.click(item)
    const dialog = await screen.findByRole('dialog', {
      name: 'Prompt sent to the image model',
    })
    return { view, dialog: within(dialog) }
  }

  test('a picture drawn before the canvas kept it (no meta.sent): its job is shown, as sent', async () => {
    const { view, dialog } = await openSent({
      ...base,
      messages: [reply({ img: { id: 'img-n', w: 800, h: 800 } })],
      scene: scene([picture('n', { meta: { prompt: 'a white cup' } })]),
    })
    expect(
      dialog.getByLabelText('Prompt sent to the image model').textContent
    ).toBe(JOB.prompt)
    expect(dialog.getByText('Sent')).toBeVisible()
    view.unmount()
  })

  test('a request that never left (no token): the panel says it was not sent and nothing was charged', async () => {
    const { view, dialog } = await openSent({
      ...base,
      messages: [
        reply({
          status: 'failed',
          error: {
            kind: 'auth',
            message: 'The drawing token could not be created',
            reach: 'unsent',
          },
        }),
      ],
      scene: scene([picture('n', { status: 'failed', img: undefined })]),
    })
    expect(dialog.getByText('Not sent')).toBeVisible()
    expect(
      dialog.getByText(
        'This request was never sent, so nothing was charged. Below is what it would have sent.'
      )
    ).toBeVisible()
    expect(
      dialog.getByLabelText('Prompt sent to the image model').textContent
    ).toBe(JOB.prompt)
    view.unmount()
  })

  test('a picture in the chat opens the same panel from its actions', async () => {
    const user = userEvent.setup()
    const p: Project = {
      ...base,
      messages: [reply({ img: { id: 'img-n', w: 800, h: 800 } })],
      scene: scene([picture('n')]),
    }
    useBearDrawStore.getState().init(1, [p])
    const m = p.messages[0]
    const part = m.role === 'agent' ? m.parts[0] : null
    if (part?.type !== 'progress') throw new Error('no progress')
    const chat = render(<ProgressGrid projectId='p1' part={part} />)
    await user.click(
      within(chat.container).getByRole('button', {
        name: 'Prompt sent to the image model',
      })
    )
    const dialog = within(
      await screen.findByRole('dialog', {
        name: 'Prompt sent to the image model',
      })
    )
    expect(
      dialog.getByLabelText('Prompt sent to the image model').textContent
    ).toBe(JOB.prompt)
    expect(dialog.getByText('GPT Image 2.6 Flare')).toBeVisible()
    chat.unmount()
  })
})
