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
import type { TFunction } from 'i18next'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import zh from '@/i18n/locales/zh.json'

import { canvasLabels } from '../components/canvas/canvas-labels'
import { image } from '../lib/canvas-model'
import type {
  CanvasApi,
  QuickEditResult,
  ReadTextResult,
  TextEditRequest,
} from '../lib/canvas/types'
import type { TextLine } from '../lib/text-edit'
import type { ImageItem, Ratio, Scene } from '../types'
import { cleanUp, picture, scene, showScene } from './canvas-fixture'
import {
  control,
  menuItems,
  nextFrame,
  press,
  showing,
} from './canvas-picture-bar.fixture'

/*
 * 改文字's fields and its reading (12-03): each field numbered, its line
 * marked on the picture while the field is pointed at or focused; the
 * picture's reading kept while the page is open, so the panel opened
 * again on the picture as it looked reads nothing (the reading is what
 * costs) and keeps what was typed, until 重新识别; the button says what
 * the new picture is likely to cost.
 */

beforeEach(() => {
  localStorage.clear()
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('reduce'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
})
afterEach(() => {
  cleanUp()
  vi.unstubAllGlobals()
})

const zhT = ((k: string, o?: Record<string, unknown>) =>
  ((zh.translation as Record<string, string>)[k] ?? k).replaceAll(
    /\{\{(\w+)\}\}/g,
    (_, name: string) => String(o?.[name])
  )) as unknown as TFunction

type Read = {
  it: ImageItem
  signal: AbortSignal
  answer: (r: ReadTextResult) => void
}

const LINES: TextLine[] = [
  { text: '春季上新', x: 0.1, y: 0.2, w: 0.4, h: 0.1 },
  { text: '全场五折', x: 0.5, y: 0.6, w: 0.3, h: 0.25 },
]
const PNG = new Blob(['as it looked'], { type: 'image/png' })

/** Pictures a and b (800 × 800); each reading waits until answered. */
function edit(opts: Parameters<typeof showScene>[1] = {}, first?: Scene) {
  const reads: Read[] = []
  const draws: Array<{
    request: TextEditRequest
    answer: (r: QuickEditResult) => void
  }> = []
  const v = showScene(
    first ??
      scene([
        picture('a', { x: 200, y: 100 }),
        picture('b', { x: 1200, y: 100 }),
      ]),
    {
      camera: { x: 0, y: 0, s: 0.5 },
      labels: canvasLabels(zhT),
      readText: (it, signal) =>
        new Promise((answer) => reads.push({ it, signal, answer })),
      editText: (request) =>
        new Promise((answer) => draws.push({ request, answer })),
      ...opts,
    }
  )
  return { ...v, reads, draws }
}

const panel = (cv: CanvasApi) =>
  cv.el.querySelector<HTMLElement>('aside.bd-cv-text-edit')
const fields = (cv: CanvasApi) => [
  ...(panel(cv)?.querySelectorAll<HTMLTextAreaElement>('textarea') ?? []),
]
const numbers = (cv: CanvasApi) =>
  [...(panel(cv)?.querySelectorAll('.bd-cv-text-num') ?? [])].map(
    (n) => n.textContent
  )
const button = (cv: CanvasApi, name: string) => {
  const b = [
    ...(panel(cv)?.querySelectorAll<HTMLButtonElement>('button') ?? []),
  ].find((x) => (x.getAttribute('aria-label') ?? x.textContent) === name)
  if (!b) throw new Error(`no button ${name}`)
  return b
}
const applyButton = (cv: CanvasApi) =>
  panel(cv)?.querySelector<HTMLButtonElement>('[data-te="apply"]')
const spot = (cv: CanvasApi) =>
  cv.el.querySelector<HTMLElement>('.bd-cv-text-spot')
const state = (cv: CanvasApi) =>
  panel(cv)?.querySelector('[role="status"]')?.textContent

function type(field: HTMLTextAreaElement, text: string) {
  field.value = text
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

async function waitFor(ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
  if (!ok()) throw new Error('timed out')
}

/**
 * Selects the picture and opens 改文字 from 更多图片工具. `still`: nothing
 * on the canvas glides, so the toolbar is there the next frame.
 */
async function opening(v: ReturnType<typeof edit>, id = 'a', still = false) {
  if (still) {
    v.cv.select([id])
    await nextFrame()
  } else {
    await showing(v.cv, [id])
  }
  control(v.cv, '更多图片工具').click()
  const item = [
    ...v.cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu-item'),
  ].find((b) => b.querySelector('span')?.textContent === '改文字')
  if (!item) throw new Error(`no 改文字: ${menuItems(v.cv).join(', ')}`)
  item.click()
  await waitFor(() => !!panel(v.cv))
}

/** Opened on `id`, its lines read (the reading answered). */
async function read(
  v: ReturnType<typeof edit>,
  id = 'a',
  lines = LINES,
  still = false
) {
  const asked = v.reads.length
  await opening(v, id, still)
  await waitFor(() => v.reads.length > asked)
  v.reads[asked].answer({ status: 'done', lines, png: PNG })
  await waitFor(() => fields(v.cv).length === lines.length)
}

/** Ends the panel without 取消: another picture is selected. */
async function away(v: ReturnType<typeof edit>) {
  await showing(v.cv, ['b'])
  await nextFrame()
  expect(panel(v.cv)).toBeNull()
}

/** The spot's box on the canvas (px). */
function spotBox(cv: CanvasApi) {
  const el = spot(cv)
  if (!el || el.hidden) return null
  const m = /translate3d\(([-\d.]+)px,\s*([-\d.]+)px/.exec(el.style.transform)
  if (!m) throw new Error(el.style.transform)
  const round = (n: number) => Math.round(n * 100) / 100
  return {
    x: round(Number(m[1])),
    y: round(Number(m[2])),
    w: round(Number.parseFloat(el.style.width)),
    h: round(Number.parseFloat(el.style.height)),
  }
}

/** Where line `l` of the picture showing over world box `r` is on the canvas. */
function expected(
  cv: CanvasApi,
  r: { x: number; y: number; w: number; h: number },
  l: TextLine
) {
  const { x, y, s } = cv.getCamera()
  const round = (n: number) => Math.round(n * 100) / 100
  return {
    x: round((r.x + l.x * r.w) * s + x),
    y: round((r.y + l.y * r.h) * s + y),
    w: round(l.w * r.w * s),
    h: round(l.h * r.h * s),
  }
}

const point = (f: HTMLElement, on: boolean) =>
  f.dispatchEvent(new Event(on ? 'pointerenter' : 'pointerleave'))

describe('the fields (12-03)', () => {
  test('each field has its number at the left; it is still read as 文字 n', async () => {
    const v = edit()
    await read(v)
    expect(numbers(v.cv)).toEqual(['1', '2'])
    const nums = panel(v.cv)?.querySelectorAll('.bd-cv-text-num') ?? []
    expect(
      [...nums].every((n) => n.getAttribute('aria-hidden') === 'true')
    ).toBe(true)
    expect(fields(v.cv).map((f) => f.getAttribute('aria-label'))).toEqual([
      '文字 1',
      '文字 2',
    ])
    // Each number sits beside its own field.
    expect(
      fields(v.cv).map(
        (f) => f.parentElement?.querySelector('.bd-cv-text-num')?.textContent
      )
    ).toEqual(['1', '2'])
  })

  test('once read: a line above the fields says what happens, and an emptied field says it removes the text', async () => {
    const v = edit()
    await opening(v)
    const note = panel(v.cv)?.querySelector<HTMLElement>('.bd-cv-text-note')
    expect(note?.hidden).toBe(true)
    v.reads[0].answer({ status: 'done', lines: LINES, png: PNG })
    await waitFor(() => fields(v.cv).length === 2)
    expect(note?.hidden).toBe(false)
    expect(note?.textContent).toBe(
      '改好后重画一张新图，原图不动；清空某行可删掉这处字。'
    )
    expect(fields(v.cv).map((f) => f.placeholder)).toEqual([
      '留空则删掉这处文字',
      '留空则删掉这处文字',
    ])
    // The note sits above the fields.
    const fieldsEl = panel(v.cv)?.querySelector('.bd-cv-text-fields')
    expect(
      note && fieldsEl
        ? note.compareDocumentPosition(fieldsEl) &
            Node.DOCUMENT_POSITION_FOLLOWING
        : 0
    ).toBeTruthy()
  })
})

describe('the line marked on the picture (12-03)', () => {
  test('upright: pointing at a field marks its line where it is; leaving takes it away', async () => {
    const v = edit()
    await read(v)
    // The first field took the focus: its line shows.
    const [first, second] = fields(v.cv)
    const box = { x: 200, y: 100, w: 800, h: 800 }
    expect(spotBox(v.cv)).toEqual(expected(v.cv, box, LINES[0]))
    first.blur()
    expect(spotBox(v.cv)).toBeNull()
    point(second, true)
    expect(spotBox(v.cv)).toEqual(expected(v.cv, box, LINES[1]))
    point(second, false)
    expect(spotBox(v.cv)).toBeNull()
  })

  test('focus marks it too (phones have no pointing); the one pointed at wins while both', async () => {
    const v = edit()
    await read(v)
    const [first, second] = fields(v.cv)
    const box = { x: 200, y: 100, w: 800, h: 800 }
    second.focus()
    expect(spotBox(v.cv)).toEqual(expected(v.cv, box, LINES[1]))
    point(first, true)
    expect(spotBox(v.cv)).toEqual(expected(v.cv, box, LINES[0]))
    point(first, false)
    expect(spotBox(v.cv)).toEqual(expected(v.cv, box, LINES[1]))
  })

  test('it follows the view: zoomed or moved, the mark is still on its line', async () => {
    const v = edit()
    await read(v)
    const box = { x: 200, y: 100, w: 800, h: 800 }
    v.cv.setCamera({ x: -40, y: 30, s: 0.8 })
    await nextFrame()
    expect(v.cv.getCamera()).toEqual({ x: -40, y: 30, s: 0.8 })
    expect(spotBox(v.cv)).toEqual(expected(v.cv, box, LINES[0]))
  })

  test('cropped: the lines are where they are on the part shown', async () => {
    // The left half shows, 400 wide: the words were read in it.
    const v = edit(
      {},
      scene([
        picture('a', {
          x: 200,
          y: 100,
          w: 400,
          h: 800,
          natural: { w: 800, h: 800 },
          crop: { x: 0, y: 0, w: 0.5, h: 1 },
        }),
        picture('b', { x: 1200, y: 100 }),
      ])
    )
    await read(v)
    point(fields(v.cv)[1], true)
    const box = { x: 200, y: 100, w: 400, h: 800 }
    expect(spotBox(v.cv)).toEqual(expected(v.cv, box, LINES[1]))
  })

  test('mirrored: the lines are where the mirrored picture shows them, not mirrored back', async () => {
    const v = edit(
      {},
      scene([
        picture('a', { x: 200, y: 100, w: 800, h: 400, flipX: true }),
        picture('b', { x: 1200, y: 100 }),
      ])
    )
    await read(v)
    point(fields(v.cv)[1], true)
    const box = { x: 200, y: 100, w: 800, h: 400 }
    expect(spotBox(v.cv)).toEqual(expected(v.cv, box, LINES[1]))
  })

  test('turned a quarter: the lines are on the upright box the turned picture fills', async () => {
    // 800 × 400 turned 90°: it shows 400 wide, 800 high, about its centre.
    const v = edit(
      {},
      scene([
        picture('a', { x: 200, y: 100, w: 800, h: 400, rotation: 90 }),
        picture('b', { x: 1200, y: 100 }),
      ])
    )
    await read(v)
    point(fields(v.cv)[1], true)
    const box = { x: 400, y: -100, w: 400, h: 800 }
    expect(spotBox(v.cv)).toEqual(expected(v.cv, box, LINES[1]))
  })

  test('closing the panel, and drawing, take the mark away', async () => {
    const v = edit()
    await read(v)
    expect(spotBox(v.cv)).not.toBeNull()
    type(fields(v.cv)[0], '夏季上新')
    button(v.cv, '开始画新图').click()
    // The panel steps aside while it draws: no mark either.
    expect(spotBox(v.cv)).toBeNull()
    v.draws[0].answer({ status: 'failed', lines: ['没画出来'] })
    await waitFor(() => panel(v.cv)?.hidden === false)
    expect(spotBox(v.cv)).not.toBeNull()
    button(v.cv, '取消').click()
    expect(panel(v.cv)).toBeNull()
    expect(spot(v.cv)).toBeNull()
    // Ended by the canvas (another picture selected): gone too.
    await read(v, 'b')
    expect(spot(v.cv)).not.toBeNull()
    await showing(v.cv, ['a'])
    await nextFrame()
    expect(spot(v.cv)).toBeNull()
  })
})

describe('the reading kept while the page is open (12-03)', () => {
  test('opened again on the same picture: nothing is read (nothing charged), and what was typed is still there', async () => {
    const v = edit()
    await read(v)
    type(fields(v.cv)[1], '全场三折')
    await away(v)
    await opening(v)
    expect(v.reads).toHaveLength(1)
    expect(fields(v.cv).map((f) => f.value)).toEqual(['春季上新', '全场三折'])
    expect(applyButton(v.cv)?.disabled).toBe(false)
    // What goes out is the picture as the words were read in it.
    applyButton(v.cv)?.click()
    expect(v.draws[0].request.png).toBe(PNG)
  })

  test.each([
    ['cropped', { crop: { x: 0, y: 0, w: 0.5, h: 1 }, w: 400 }],
    ['mirrored', { flipY: true }],
    ['turned', { rotation: 30 }],
    ['adjusted', { adjustments: { contrast: 20 } }],
    ['another file', { img: { id: 'img-other', w: 800, h: 800 } }],
  ])(
    'the picture %s since: it is read again',
    async (_, change: Partial<ImageItem>) => {
      const files = new Map(
        ['img-a', 'img-b', 'img-other'].map((id) => [
          `${id}:full`,
          `blob:${id}`,
        ])
      )
      const v = edit({ files })
      await read(v)
      await away(v)
      v.set({
        ...v.scene(),
        items: v
          .scene()
          .items.map((it) =>
            it.id === 'a' && it.kind === 'image' ? { ...it, ...change } : it
          ),
      })
      await nextFrame()
      await opening(v)
      expect(v.reads).toHaveLength(2)
      expect(v.reads[1].it).toBe(image(v.scene(), 'a'))
      expect(fields(v.cv)).toEqual([])
    }
  )

  test('moved or resized only: still the reading kept', async () => {
    const v = edit()
    await read(v)
    await away(v)
    v.set({
      ...v.scene(),
      items: v
        .scene()
        .items.map((it) =>
          it.id === 'a' ? { ...it, x: 300, y: 300, w: 400, h: 400 } : it
        ),
    })
    await nextFrame()
    await opening(v)
    expect(v.reads).toHaveLength(1)
    expect(fields(v.cv)).toHaveLength(2)
  })

  test('重新识别 reads it again and the new reading is kept in place of the old', async () => {
    const v = edit()
    await read(v)
    type(fields(v.cv)[0], '夏季上新')
    const again = button(v.cv, '重新识别')
    expect(again.hidden).toBe(false)
    again.click()
    expect(v.reads).toHaveLength(2)
    expect(v.reads[1].it).toBe(image(v.scene(), 'a'))
    expect(fields(v.cv)).toEqual([])
    expect(again.hidden).toBe(true)
    v.reads[1].answer({
      status: 'done',
      lines: [{ ...LINES[0], text: '秋季上新' }],
      png: PNG,
    })
    await waitFor(() => fields(v.cv).length === 1)
    expect(fields(v.cv)[0].value).toBe('秋季上新')
    await away(v)
    await opening(v)
    expect(v.reads).toHaveLength(2)
    expect(fields(v.cv).map((f) => f.value)).toEqual(['秋季上新'])
  })

  test('not read: nothing is kept; opened again, it is read again', async () => {
    const v = edit()
    await opening(v)
    v.reads[0].answer({ status: 'failed', lines: ['余额不足'] })
    await waitFor(() => button(v.cv, '重试').hidden === false)
    expect(button(v.cv, '重新识别').hidden).toBe(true)
    await away(v)
    await opening(v)
    expect(v.reads).toHaveLength(2)
    expect(v.reads[1].it.id).toBe('a')
  })

  test('another project: the readings kept are dropped', async () => {
    const v = edit()
    await read(v)
    const same = v.scene()
    v.cv.reset(same, null)
    await nextFrame()
    await opening(v)
    expect(v.reads).toHaveLength(2)
    expect(v.reads[1].it.id).toBe('a')
  })

  test('drawn: the fields are as read when it opens again', async () => {
    const v = edit()
    await read(v)
    type(fields(v.cv)[0], '夏季上新')
    applyButton(v.cv)?.click()
    v.set(scene([...v.scene().items, picture('n', { x: 0, y: 900 })]))
    v.draws[0].answer({ status: 'done', id: 'n' })
    await waitFor(() => v.cv.getSelection()[0] === 'n')
    await opening(v)
    expect(v.reads).toHaveLength(1)
    expect(fields(v.cv).map((f) => f.value)).toEqual(['春季上新', '全场五折'])
  })

  test('取消 while it reads, then 改文字 again: nothing is read twice; the reading still coming fills the panel', async () => {
    const v = edit()
    await opening(v)
    expect(v.reads).toHaveLength(1)
    button(v.cv, '取消').click()
    expect(panel(v.cv)).toBeNull()
    expect(v.reads[0].signal.aborted).toBe(false)
    await opening(v)
    expect(v.reads).toHaveLength(1)
    expect(state(v.cv)).toBe('正在识别图片里的文字…')
    v.reads[0].answer({ status: 'done', lines: LINES, png: PNG })
    await waitFor(() => fields(v.cv).length === 2)
    expect(fields(v.cv).map((f) => f.value)).toEqual(['春季上新', '全场五折'])
    expect(v.reads).toHaveLength(1)
  })

  test('the reading comes back while the panel is closed: kept, the panel opened again shows it at once', async () => {
    const v = edit()
    await opening(v)
    await away(v)
    v.reads[0].answer({ status: 'done', lines: LINES, png: PNG })
    await new Promise((r) => setTimeout(r, 10))
    await opening(v)
    expect(v.reads).toHaveLength(1)
    expect(fields(v.cv).map((f) => f.value)).toEqual(['春季上新', '全场五折'])
  })

  test('not read while the panel is closed: nothing kept; opened again, it is read again', async () => {
    const v = edit()
    await opening(v)
    await away(v)
    v.reads[0].answer({ status: 'failed', lines: ['余额不足'] })
    await new Promise((r) => setTimeout(r, 10))
    await opening(v)
    expect(v.reads).toHaveLength(2)
  })

  test('another project while it reads: the reading coming is not kept for it', async () => {
    const v = edit()
    await opening(v)
    v.cv.reset(v.scene(), null)
    await nextFrame()
    await opening(v)
    expect(v.reads).toHaveLength(2)
    v.reads[0].answer({ status: 'done', lines: LINES, png: PNG })
    await new Promise((r) => setTimeout(r, 10))
    expect(fields(v.cv)).toEqual([])
  })

  test('at most 20 pictures are kept: the one read longest ago is read again', async () => {
    const many = Array.from({ length: 21 }, (_, i) =>
      picture(`p${i}`, { x: i * 900, y: 0 })
    )
    const v = edit({}, scene([...many, picture('b', { x: 0, y: 2000 })]))
    for (let i = 0; i < 21; i++) await read(v, `p${i}`, LINES, true)
    expect(v.reads).toHaveLength(21)
    await opening(v, 'p20', true)
    expect(v.reads).toHaveLength(21)
    await opening(v, 'p1', true)
    expect(v.reads).toHaveLength(21)
    await opening(v, 'p0', true)
    expect(v.reads).toHaveLength(22)
    expect(v.reads[21].it.id).toBe('p0')
  })
})

describe('the button says what it is likely to cost', () => {
  test('known: 开始画新图 · ≈ the cost, asked at the ratio nearest the picture as it shows', async () => {
    const asked: Ratio[] = []
    const v = edit({
      estimateEdit: (ratio) => {
        asked.push(ratio)
        return 0.034
      },
      formatCost: (usd) => `¥${usd.toFixed(3)}`,
    })
    await read(v)
    expect(applyButton(v.cv)?.textContent).toBe('开始画新图 · ≈¥0.034')
    expect(asked.at(-1)).toBe('1:1')
  })

  test('not known: 开始画新图 alone', async () => {
    const v = edit({ estimateEdit: () => null })
    await read(v)
    expect(applyButton(v.cv)?.textContent).toBe('开始画新图')
    cleanUp()
    const w = edit()
    await read(w)
    expect(applyButton(w.cv)?.textContent).toBe('开始画新图')
  })
})

describe('Esc keeps nothing typed', () => {
  test('Esc from the canvas itself drops what was typed too', async () => {
    const v = edit()
    await read(v)
    type(fields(v.cv)[0], '夏季上新')
    v.cv.el.focus()
    press('Escape')
    expect(panel(v.cv)).toBeNull()
    await opening(v)
    expect(fields(v.cv).map((f) => f.value)).toEqual(['春季上新', '全场五折'])
  })
})
