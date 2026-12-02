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
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next, { t } from 'i18next'
import { createRef } from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import en from '@/i18n/locales/en.json'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import {
  CanvasView,
  type CanvasViewHandle,
} from '../components/canvas/canvas-view'
import { failureLines, USAGE_LOGS } from '../components/parts/failure-text'
import { ProgressGrid } from '../components/parts/progress-grid'
import type { Message, PictureJob, ProgressItem, Project } from '../types'
import { picture, scene } from './canvas-fixture'

/*
 * What a picture that was not drawn offers (12-02 review): the usage log
 * as a link where a charge is not known, its 实际生图提示词 from the
 * chat's tile and the canvas, and how many reference pictures went with
 * it, in words.
 */

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}))
vi.mock('@/features/draw/lib/images', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/images')>()),
  cachedImageUrl: (id: string, variant: string) => `blob:${id}-${variant}`,
  loadImageUrl: async (id: string, variant: string) => `blob:${id}-${variant}`,
}))
vi.mock('../lib/orphan-images', () => ({ scheduleImageSweep: () => () => {} }))
vi.mock('../lib/engine', () => ({ retryPicture: vi.fn() }))

/** The English the page ships for the words with the usage log's link. */
const CHARGE = 'May have been charged; see the usage log'
const english = en.translation as Record<string, string>

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  i18next.addResource('en', 'translation', CHARGE, english[CHARGE])
})
afterEach(() => {
  vi.unstubAllGlobals()
  i18next.addResource('en', 'translation', CHARGE, CHARGE)
  document.body.replaceChildren()
  useBearDrawStore.setState({ projects: [], live: {}, drawing: {} })
})

const JOB: PictureJob = {
  model: 'gpt-image-2.6-flare',
  prompt: 'a white cup\nAspect ratio 1:1 (square).',
  transparent: false,
  inputs: [],
  ratio: '1:1',
}

const item = (over: Partial<ProgressItem>): ProgressItem => ({
  id: 'it',
  nodeId: 'n',
  label: 'cup',
  model: JOB.model,
  prompt: 'a white cup',
  status: 'failed',
  job: JOB,
  ...over,
})

const reply = (it: ProgressItem): Message => ({
  id: 'a',
  role: 'agent',
  mode: 'agent',
  status: 'done',
  startedAt: 1,
  cost: 0,
  parts: [{ id: 'pr', type: 'progress', groupId: 'g', items: [it] }],
})

/** Sent, and the connection dropped before an answer: it may have cost. */
const DROPPED: ProgressItem['error'] = {
  kind: 'busy',
  message: 'Failed to fetch',
  status: 0,
  reach: 'unanswered',
}
/** Sent, and the API said 429: nothing was charged. */
const LIMITED: ProgressItem['error'] = {
  kind: 'busy',
  message: 'Too many requests',
  status: 429,
}

function project(it: ProgressItem): Project {
  return {
    id: 'p1',
    title: 'p1',
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages: [reply(it)],
    transcript: [],
    scene: scene([picture('n', { status: 'failed', img: undefined })]),
    camera: { x: 0, y: 0, s: 0.5 },
  }
}

function tile(it: ProgressItem) {
  const p = project(it)
  useBearDrawStore.getState().init(1, [p])
  const m = p.messages[0]
  const part = m.role === 'agent' ? m.parts[0] : null
  if (part?.type !== 'progress') throw new Error('no progress')
  return render(<ProgressGrid projectId='p1' part={part} />)
}

const handle = createRef<CanvasViewHandle>()

function canvas(it: ProgressItem) {
  const p = project(it)
  useBearDrawStore.getState().init(1, [p])
  // jsdom has no layout: the canvas is given a size through ResizeObserver.
  const resized: (() => void)[] = []
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        resized.push(cb)
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
  const view = render(
    <CanvasView
      ref={handle}
      project={p}
      onUpload={vi.fn()}
      onEdit={vi.fn()}
      onExport={vi.fn()}
      onMarked={vi.fn()}
    />
  )
  const el = view.container.querySelector('.bd-cv')
  if (el) {
    Object.defineProperty(el, 'clientWidth', { value: 1000 })
    Object.defineProperty(el, 'clientHeight', { value: 600 })
  }
  act(() => {
    for (const fn of resized) fn()
  })
  return view
}

/** The failed picture selected, and the tool bar over it. */
async function failedBar(root: HTMLElement) {
  await failedCard(root)
  act(() => handle.current?.focus(['n']))
  return vi.waitFor(() => {
    const el = root.querySelector<HTMLElement>('.bd-cv-tb')
    if (!el?.querySelector('[data-act="retry"]')) throw new Error('no bar')
    return el
  })
}

const failedCard = (root: HTMLElement) =>
  vi.waitFor(() => {
    const el = root.querySelector<HTMLElement>('.bd-cv-failed')
    if (!el) throw new Error('no failed card')
    return el
  })

function press(el: Element) {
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

describe('the usage log is a link where it may have cost', () => {
  test('the words: the model, then the usage log linked; nothing charged has no link', () => {
    expect(failureLines(t, item({ error: DROPPED })).at(-1)).toEqual({
      before: 'GPT Image 2.6 Flare · Check “',
      link: 'Usage logs',
      href: USAGE_LOGS,
      after: '” to see whether you were charged',
    })
    expect(failureLines(t, item({ error: LIMITED })).at(-1)).toBe(
      'GPT Image 2.6 Flare · Not charged'
    )
    expect(USAGE_LOGS).toBe('/usage-logs')
  })

  test('the chat’s tile: the link opens the console’s usage log in a new tab', () => {
    const view = tile(item({ error: DROPPED }))
    const link = within(view.container).getByRole('link', {
      name: 'Usage logs',
    })
    expect(link).toHaveAttribute('href', '/usage-logs')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link.closest('.bd-tile-model')?.textContent).toBe(
      'GPT Image 2.6 Flare · Check “Usage logs” to see whether you were charged'
    )
    view.unmount()
  })

  test('the canvas’s failed card: the same link; pressing it selects nothing', async () => {
    const view = canvas(item({ error: DROPPED }))
    const card = await failedCard(view.container)
    const link = card.querySelector('a')
    expect(link?.getAttribute('href')).toBe('/usage-logs')
    expect(link?.getAttribute('target')).toBe('_blank')
    expect(link?.textContent).toBe('Usage logs')
    if (!link) throw new Error('no link')
    press(link)
    expect(view.container.querySelector('.bd-cv-node.is-sel')).toBeNull()
    view.unmount()
  })

  test('nothing charged: the tile and the card have no link', async () => {
    const chat = tile(item({ error: LIMITED }))
    expect(within(chat.container).queryByRole('link')).toBeNull()
    chat.unmount()
    const view = canvas(item({ error: LIMITED }))
    const card = await failedCard(view.container)
    expect(card.querySelector('a')).toBeNull()
    view.unmount()
  })
})

describe('a failed picture shows what its request sent', () => {
  test('from the chat’s tile', async () => {
    const user = userEvent.setup()
    const view = tile(item({ error: LIMITED }))
    await user.click(
      within(view.container).getByRole('button', {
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
    expect(dialog.getByText('Sent')).toBeVisible()
    view.unmount()
  })

  test('from the canvas: selected, its tool bar has it next to 重试', async () => {
    const user = userEvent.setup()
    const view = canvas(item({ error: LIMITED }))
    const bar = await failedBar(view.container)
    expect(
      [...bar.querySelectorAll('button')].map((b) => b.dataset.act)
    ).toEqual(['retry', 'sent-prompt', 'delete'])
    const open = bar.querySelector<HTMLButtonElement>(
      '[data-act="sent-prompt"]'
    )
    expect(open?.getAttribute('aria-label')).toBe(
      'Prompt sent to the image model'
    )
    if (!open) throw new Error('no button')
    await user.click(open)
    const dialog = within(
      await screen.findByRole('dialog', {
        name: 'Prompt sent to the image model',
      })
    )
    expect(
      dialog.getByLabelText('Prompt sent to the image model').textContent
    ).toBe(JOB.prompt)
    view.unmount()
  })

  test('a failed picture with no record of a request: no such button', async () => {
    const view = canvas(item({ error: LIMITED, job: undefined }))
    const bar = await failedBar(view.container)
    expect(bar.querySelector('[data-act="sent-prompt"]')).toBeNull()
    view.unmount()
  })
})

describe('参考图 in 实际生图提示词', () => {
  test.each([
    [0, 'None'],
    [1, '1 attached'],
    [3, '3 attached'],
  ])('%i pictures: 「%s」', async (n, said) => {
    const user = userEvent.setup()
    const inputs = Array.from({ length: n }, (_, i) => `img-${i}`)
    const view = tile(item({ error: LIMITED, job: { ...JOB, inputs } }))
    await user.click(
      within(view.container).getByRole('button', {
        name: 'Prompt sent to the image model',
      })
    )
    const dialog = await screen.findByRole('dialog', {
      name: 'Prompt sent to the image model',
    })
    const rows = [...dialog.querySelectorAll('.bd-sent-dl > *')].map(
      (x) => x.textContent
    )
    expect(rows[rows.indexOf('Reference pictures') + 1]).toBe(said)
    view.unmount()
  })
})
