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
import type {
  Camera,
  CanvasApi,
  QuickEditRequest,
  QuickEditResult,
  ReadTextResult,
  TextEditRequest,
} from '../lib/canvas/types'
import { parseTextLines } from '../lib/text-edit'
import { cleanUp, picture, scene, showScene } from './canvas-fixture'
import {
  control,
  menuItems,
  nextFrame,
  press,
  showing,
  tb,
} from './canvas-picture-bar.fixture'

/*
 * How 快捷编辑's and 改文字's drawing ends, the one way for both (G): a
 * panel closed meanwhile leaves the view alone, one that comes back is
 * placed for the view as it is then, a picture drawn but not on the
 * canvas ends the session, and the view takes in the waiting picture as
 * big as it waits. Their fields keep what an input method is composing
 * from Esc, and words read with Windows line breaks count as unchanged
 * (H).
 */

const zhT = ((k: string) =>
  (zh.translation as Record<string, string>)[k] ?? k) as unknown as TFunction

type Ask = { request: QuickEditRequest; answer: (r: QuickEditResult) => void }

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

const quick = (cv: CanvasApi) =>
  cv.el.querySelector<HTMLElement>('section.bd-cv-quick')

async function waitFor(ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
  if (!ok()) throw new Error('timed out')
}

/** A picture with 快捷编辑 open; `go` types words and presses 生成. */
async function quickOn(
  over: Parameters<typeof picture>[1] = {},
  camera: Camera = { x: 0, y: 0, s: 0.5 }
) {
  const asked: Ask[] = []
  const v = showScene(scene([picture('a', { x: 200, y: 100, ...over })]), {
    camera,
    labels: canvasLabels(zhT),
    quickEdit: (request) =>
      new Promise((answer) => asked.push({ request, answer })),
  })
  await showing(v.cv, ['a'])
  control(v.cv, '快捷编辑').click()
  await waitFor(() => !!quick(v.cv))
  await nextFrame()
  const go = async () => {
    const ta = quick(v.cv)?.querySelector('textarea') as HTMLTextAreaElement
    ta.value = '海面调成暖色'
    ta.dispatchEvent(new Event('input', { bubbles: true }))
    quick(v.cv)?.querySelector<HTMLButtonElement>('.bd-cv-quick-run')?.click()
    await waitFor(() => asked.length === 1)
  }
  return { ...v, asked, go }
}

function inView(c: Camera, r: { x: number; y: number; w: number; h: number }) {
  const x = r.x * c.s + c.x
  const y = r.y * c.s + c.y
  return x >= 8 && y >= 68 && x + r.w * c.s <= 992 && y + r.h * c.s <= 528
}

describe('快捷编辑’s drawing ends (G)', () => {
  test('closed with Esc while it draws: a failure later leaves the view where it is', async () => {
    const v = await quickOn({}, { x: 300, y: 0, s: 1 })
    await v.go()
    const framed = v.cv.getCamera()
    v.cv.el.focus()
    press('Escape')
    await nextFrame()
    expect(quick(v.cv)).toBeNull()
    v.asked[0].answer({ status: 'failed', lines: ['失败'] })
    await nextFrame()
    expect(v.cv.getCamera().x).toBeCloseTo(framed.x, 0)
    expect(quick(v.cv)).toBeNull()
  })

  test('the view moved while it drew: the panel comes back placed for the view then', async () => {
    const v = await quickOn()
    const before = quick(v.cv)?.style.transform
    await v.go()
    v.cv.setCamera({ x: 300, y: 120, s: 0.5 })
    await nextFrame()
    v.asked[0].answer({ status: 'failed', lines: ['失败'] })
    await nextFrame()
    const p = quick(v.cv)
    expect(p?.hidden).toBe(false)
    expect(p?.style.transform).not.toBe(before)
    expect(p?.textContent).toContain('失败')
  })

  test('drawn, but the new picture is not on the canvas: the session ends and the toolbar is back', async () => {
    const v = await quickOn()
    await v.go()
    v.asked[0].answer({ status: 'done', id: 'gone-node' })
    await nextFrame()
    expect(quick(v.cv)).toBeNull()
    expect(tb(v.cv).classList.contains('is-on')).toBe(true)
  })

  test('a wide strip: the view takes in the waiting picture as big as it waits', async () => {
    const v = await quickOn({
      natural: { w: 2400, h: 200 },
      w: 2400,
      sized: true,
    })
    await v.go()
    const { box, ratio } = v.asked[0].request
    // As wide as the picture, at the nearest ratio of the list (16:9):
    // taller than the strip.
    expect(ratio).toBe('16:9')
    expect(box.w).toBe(2400)
    expect(box.h).toBeCloseTo((2400 * 9) / 16, 0)
    expect(inView(v.cv.getCamera(), box)).toBe(true)
  })
})

type Read = { answer: (r: ReadTextResult) => void }
type Draw = { request: TextEditRequest; answer: (r: QuickEditResult) => void }

async function textOn() {
  const reads: Read[] = []
  const draws: Draw[] = []
  const v = showScene(scene([picture('a', { x: 200, y: 100 })]), {
    camera: { x: 0, y: 0, s: 0.5 },
    labels: canvasLabels(zhT),
    readText: () => new Promise((answer) => reads.push({ answer })),
    editText: (request) =>
      new Promise((answer) => draws.push({ request, answer })),
  })
  await showing(v.cv, ['a'])
  control(v.cv, '更多图片工具').click()
  const item = [
    ...v.cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu-item'),
  ].find((b) => b.querySelector('span')?.textContent === '改文字')
  if (!item) throw new Error(`no 改文字: ${menuItems(v.cv).join(', ')}`)
  item.click()
  await waitFor(() => !!textPanel(v.cv) && reads.length > 0)
  return { ...v, reads, draws }
}

const textPanel = (cv: CanvasApi) =>
  cv.el.querySelector<HTMLElement>('aside.bd-cv-text-edit')
const fields = (cv: CanvasApi) => [
  ...(textPanel(cv)?.querySelectorAll<HTMLTextAreaElement>('textarea') ?? []),
]
const apply = (cv: CanvasApi) =>
  [
    ...(textPanel(cv)?.querySelectorAll<HTMLButtonElement>('button') ?? []),
  ].find((b) => b.textContent === '开始画新图') as HTMLButtonElement

describe('改文字’s words (H)', () => {
  test('a line read with Windows line breaks, left as it is: 开始画新图 stays off, nothing goes out', async () => {
    const lines = parseTextLines(
      JSON.stringify({
        lines: [
          { text: '春季上新\r\n全场五折', x: 0.1, y: 0.1, w: 0.4, h: 0.2 },
          { text: '限时三天', x: 0.1, y: 0.6, w: 0.4, h: 0.1 },
        ],
      })
    )
    if (!lines) throw new Error('not read')
    const v = await textOn()
    v.reads[0].answer({
      status: 'done',
      lines,
      png: new Blob(['p'], { type: 'image/png' }),
    })
    await waitFor(() => fields(v.cv).length === 2)
    expect(fields(v.cv)[0].value).toBe('春季上新\n全场五折')
    expect(apply(v.cv).disabled).toBe(true)
    apply(v.cv).click()
    await new Promise((r) => setTimeout(r, 30))
    expect(v.draws).toHaveLength(0)
  })

  test('Esc while an input method composes in 改文字: the panel and the words stay', async () => {
    const v = await textOn()
    v.reads[0].answer({
      status: 'done',
      lines: [{ text: '春季上新', x: 0.1, y: 0.1, w: 0.4, h: 0.1 }],
      png: new Blob(['p'], { type: 'image/png' }),
    })
    await waitFor(() => fields(v.cv).length === 1)
    const f = fields(v.cv)[0]
    f.focus()
    f.value = '夏季上新'
    f.dispatchEvent(new Event('input', { bubbles: true }))
    press('Escape', { isComposing: true, keyCode: 229 })
    expect(textPanel(v.cv)).not.toBeNull()
    expect(fields(v.cv)[0].value).toBe('夏季上新')
    // A plain Esc still closes it.
    press('Escape')
    expect(textPanel(v.cv)).toBeNull()
  })

  test('Esc while an input method composes in 快捷编辑: the panel and the words stay', async () => {
    const v = await quickOn()
    const ta = quick(v.cv)?.querySelector('textarea') as HTMLTextAreaElement
    ta.focus()
    ta.value = '海面调成暖色'
    ta.dispatchEvent(new Event('input', { bubbles: true }))
    press('Escape', { isComposing: true, keyCode: 229 })
    expect(quick(v.cv)).not.toBeNull()
    expect(ta.value).toBe('海面调成暖色')
    press('Escape')
    expect(quick(v.cv)).toBeNull()
  })
})
