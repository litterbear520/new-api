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
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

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
import { setLocked } from '../lib/scene/ops'
import type { TextLine } from '../lib/text-edit'
import type { ImageItem, Scene } from '../types'
import { cleanUp, picture, scene, showScene } from './canvas-fixture'
import {
  control,
  menuItems,
  nextFrame,
  press,
  showing,
} from './canvas-picture-bar.fixture'

/*
 * 改文字 on the canvas (M-10 … M-13, M-25): its panel beside the picture,
 * reading the words first, a field a line, 开始画新图 only once a line
 * changed, an emptied line taken out, 取消 and Esc dropping the changes,
 * the session ending with its picture, and a reading that comes back
 * late never reaching another picture. The page's reading and drawing
 * are fakes here (picture-text-data tests the real ones).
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
type Draw = {
  request: TextEditRequest
  answer: (r: QuickEditResult) => void
}

const LINES: TextLine[] = [
  { text: '春季上新', x: 0.1, y: 0.1, w: 0.4, h: 0.1 },
  { text: '全场五折', x: 0.2, y: 0.7, w: 0.3, h: 0.2 },
]
const PNG = new Blob(['as it looked'], { type: 'image/png' })

/** Pictures a and b; the reading and the drawing wait until answered. */
function edit(opts: Parameters<typeof showScene>[1] = {}, first?: Scene) {
  const reads: Read[] = []
  const draws: Draw[] = []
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
const state = (cv: CanvasApi) =>
  panel(cv)?.querySelector<HTMLElement>('[role="status"]')
const fields = (cv: CanvasApi) => [
  ...(panel(cv)?.querySelectorAll<HTMLTextAreaElement>('textarea') ?? []),
]
const button = (cv: CanvasApi, name: string) => {
  const b = [
    ...(panel(cv)?.querySelectorAll<HTMLButtonElement>('button') ?? []),
  ].find((x) => (x.getAttribute('aria-label') ?? x.textContent) === name)
  if (!b) throw new Error(`no button ${name}`)
  return b
}
const apply = (cv: CanvasApi) => button(cv, '开始画新图')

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

/** Selects the picture and opens 改文字 from 更多图片工具. */
async function opening(v: ReturnType<typeof edit>, id = 'a') {
  await showing(v.cv, [id])
  control(v.cv, '更多图片工具').click()
  const item = [
    ...v.cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu-item'),
  ].find((b) => b.querySelector('span')?.textContent === '改文字')
  if (!item) throw new Error(`no 改文字: ${menuItems(v.cv).join(', ')}`)
  item.click()
  await waitFor(() => !!panel(v.cv) && v.reads.length > 0)
}

/** Opened, and the two lines read. */
async function read(v: ReturnType<typeof edit>) {
  await opening(v)
  v.reads[0].answer({ status: 'done', lines: LINES, png: PNG })
  await waitFor(() => fields(v.cv).length === 2)
}

describe('reading the words (M-10, M-13)', () => {
  test('the panel opens beside the picture and says it is reading the picture as it is now', async () => {
    const v = edit()
    await opening(v)
    expect(panel(v.cv)?.getAttribute('aria-label')).toBe('改文字')
    expect(state(v.cv)?.textContent).toBe('正在识别图片里的文字…')
    expect(v.reads).toHaveLength(1)
    expect(v.reads[0].it).toBe(image(v.scene(), 'a'))
    expect(apply(v.cv).disabled).toBe(true)
  })

  test('pressed again while it is open: the same panel, nothing read again', async () => {
    const v = edit()
    await opening(v)
    const first = panel(v.cv)
    control(v.cv, '更多图片工具').click()
    ;[...v.cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu-item')]
      .find((b) => b.querySelector('span')?.textContent === '改文字')
      ?.click()
    await nextFrame()
    expect(v.reads).toHaveLength(1)
    expect(panel(v.cv)).toBe(first)
    expect(v.reads[0].signal.aborted).toBe(false)
  })

  test('a field a line, as read, at most 1200 characters each; 开始画新图 waits for a change', async () => {
    const v = edit()
    await read(v)
    expect(fields(v.cv).map((f) => f.value)).toEqual(['春季上新', '全场五折'])
    expect(fields(v.cv).map((f) => f.getAttribute('aria-label'))).toEqual([
      '文字 1',
      '文字 2',
    ])
    expect(fields(v.cv).every((f) => f.maxLength === 1200)).toBe(true)
    expect(state(v.cv)?.hidden).toBe(true)
    expect(apply(v.cv).disabled).toBe(true)
    type(fields(v.cv)[0], '夏季上新')
    expect(apply(v.cv).disabled).toBe(false)
    type(fields(v.cv)[0], '春季上新')
    expect(apply(v.cv).disabled).toBe(true)
  })

  test('no words in the picture: it says so, nothing to apply', async () => {
    const v = edit()
    await opening(v)
    v.reads[0].answer({ status: 'done', lines: [], png: PNG })
    await waitFor(() => state(v.cv)?.textContent !== '正在识别图片里的文字…')
    expect(state(v.cv)?.textContent).toBe('没有识别到图里的文字')
    expect(fields(v.cv)).toEqual([])
    expect(apply(v.cv).disabled).toBe(true)
  })

  test('not read: why, and 重试 asks once more (never by itself)', async () => {
    const v = edit()
    await opening(v)
    v.reads[0].answer({ status: 'failed', lines: ['余额不足'] })
    await waitFor(() => state(v.cv)?.textContent === '余额不足')
    expect(v.reads).toHaveLength(1)
    const again = button(v.cv, '重试')
    expect(again.hidden).toBe(false)
    again.click()
    expect(v.reads).toHaveLength(2)
    expect(state(v.cv)?.textContent).toBe('正在识别图片里的文字…')
    expect(again.hidden).toBe(true)
  })
})

describe('the view beside the panel', () => {
  /**
   * jsdom has no layout: the panel is 300 px wide at the canvas's right,
   * 80 px tall while it reads and 480 px once it shows the lines.
   */
  function panelBox() {
    const real = HTMLElement.prototype.getBoundingClientRect
    return vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        if (!this.matches('aside.bd-cv-text-edit')) return real.call(this)
        const tall = this.querySelectorAll('textarea').length > 0
        return DOMRect.fromRect({
          x: 650,
          y: 60,
          width: 300,
          height: tall ? 480 : 80,
        })
      })
  }
  /** Picture b, 400 square at (1200, 300): 600 … 800 × 150 … 350 on screen at first. */
  const lower = () =>
    scene([
      picture('a', { x: 200, y: 100 }),
      picture('b', { x: 1200, y: 300, w: 400, h: 400 }),
    ])

  test('the lines read make the panel taller over the picture: the view moves it clear of the panel', async () => {
    const spy = panelBox()
    try {
      const v = edit({}, lower())
      await opening(v, 'b')
      // Reading, the panel is short and clear of the picture.
      expect(v.cv.getCamera()).toEqual({ x: 0, y: 0, s: 0.5 })
      v.reads[0].answer({ status: 'done', lines: LINES, png: PNG })
      await waitFor(() => fields(v.cv).length === 2)
      await nextFrame()
      const c = v.cv.getCamera()
      expect(c).not.toEqual({ x: 0, y: 0, s: 0.5 })
      // Picture b is now left of the panel.
      expect((1200 + 400) * c.s + c.x).toBeLessThanOrEqual(650)
    } finally {
      spy.mockRestore()
    }
  })

  test('the view the user moved while it read stays where they put it', async () => {
    const spy = panelBox()
    try {
      const v = edit({}, lower())
      await opening(v, 'b')
      const theirs = { x: -40, y: 10, s: 0.5 }
      v.cv.setCamera(theirs)
      v.reads[0].answer({ status: 'done', lines: LINES, png: PNG })
      await waitFor(() => fields(v.cv).length === 2)
      await nextFrame()
      expect(v.cv.getCamera()).toEqual(theirs)
    } finally {
      spy.mockRestore()
    }
  })
})

describe('开始画新图 (M-11, M-12)', () => {
  test('hands the page the lines changed, an emptied one as taken out, with the picture as it was read; the panel steps aside', async () => {
    const v = edit()
    await read(v)
    type(fields(v.cv)[0], '夏季上新')
    type(fields(v.cv)[1], '')
    apply(v.cv).click()
    expect(v.draws).toHaveLength(1)
    const { request } = v.draws[0]
    expect(request.it).toBe(image(v.scene(), 'a'))
    expect(request.png).toBe(PNG)
    expect(request.open()).toBe(true)
    const [note, json] = request.brief.split('\n')
    expect(note).toContain('Change only the text at the places listed below')
    expect(JSON.parse(json)).toEqual([
      { from: '春季上新', to: '夏季上新', at: [30, 15] },
      { from: '全场五折', to: '', at: [35, 80] },
    ])
    expect(panel(v.cv)?.hidden).toBe(true)
    // Pressed again meanwhile: nothing more is asked.
    apply(v.cv).click()
    expect(v.draws).toHaveLength(1)
  })

  test('done: the new picture is selected and the panel is gone; the picture itself stays', async () => {
    const v = edit()
    await read(v)
    type(fields(v.cv)[0], '夏季上新')
    apply(v.cv).click()
    const before = image(v.scene(), 'a')
    v.set(scene([...v.scene().items, picture('n', { x: 0, y: 900 })]))
    v.draws[0].answer({ status: 'done', id: 'n' })
    await waitFor(() => v.cv.getSelection()[0] === 'n')
    expect(panel(v.cv)).toBeNull()
    expect(image(v.scene(), 'a')).toBe(before)
    expect(v.edits).toHaveLength(0)
  })

  test('not drawn: the panel comes back with the words as typed and why', async () => {
    const v = edit()
    await read(v)
    type(fields(v.cv)[0], '夏季上新')
    apply(v.cv).click()
    v.draws[0].answer({
      status: 'failed',
      lines: ['超时或网络中断，没收到这张图', '是否扣钱请到「使用日志」确认'],
    })
    await waitFor(() => panel(v.cv)?.hidden === false)
    expect(fields(v.cv).map((f) => f.value)).toEqual(['夏季上新', '全场五折'])
    expect(state(v.cv)?.textContent).toBe(
      '超时或网络中断，没收到这张图是否扣钱请到「使用日志」确认'
    )
    expect(apply(v.cv).disabled).toBe(false)
  })

  test('the page’s drawing throws (its code did not load): the panel comes back with the words as typed, saying it was not drawn', async () => {
    const v = edit({
      editText: () => Promise.reject(new Error('chunk failed to load')),
    })
    await read(v)
    type(fields(v.cv)[0], '夏季上新')
    apply(v.cv).click()
    await waitFor(() => panel(v.cv)?.hidden === false)
    expect(fields(v.cv).map((f) => f.value)).toEqual(['夏季上新', '全场五折'])
    expect(state(v.cv)?.textContent).toBe('这张没画成 · 没扣钱')
    expect(apply(v.cv).disabled).toBe(false)
  })

  test('more than 15 000 characters in one go: it says to change them in a few goes, and asks nothing', async () => {
    const v = edit()
    await opening(v)
    const many = Array.from({ length: 20 }, (_, i) => ({
      ...LINES[0],
      text: `line ${i}`,
    }))
    v.reads[0].answer({ status: 'done', lines: many, png: PNG })
    await waitFor(() => fields(v.cv).length === 20)
    for (const f of fields(v.cv)) type(f, '字'.repeat(800))
    apply(v.cv).click()
    expect(v.draws).toHaveLength(0)
    expect(state(v.cv)?.textContent).toBe('一次要改的字太多了，请分几次改')
    expect(panel(v.cv)?.hidden).toBe(false)
  })
})

describe('取消, Esc and the session (PictureSession)', () => {
  test('取消 and Esc drop the changes and close the panel', async () => {
    const v = edit()
    await read(v)
    type(fields(v.cv)[0], '夏季上新')
    button(v.cv, '取消').click()
    expect(panel(v.cv)).toBeNull()
    expect(v.draws).toHaveLength(0)
    // Opened again: the lines as read (the reading was kept).
    await opening(v)
    expect(fields(v.cv).map((f) => f.value)).toEqual(['春季上新', '全场五折'])
    type(fields(v.cv)[1], '全场三折')
    press('Escape')
    expect(panel(v.cv)).toBeNull()
    await opening(v)
    expect(fields(v.cv).map((f) => f.value)).toEqual(['春季上新', '全场五折'])
    expect(v.reads).toHaveLength(1)
    // A reading still waited for goes on: it is charged all the same.
    await opening(v, 'b')
    expect(v.reads[1].it).toBe(image(v.scene(), 'b'))
    press('Escape')
    expect(panel(v.cv)).toBeNull()
    expect(v.reads[1].signal.aborted).toBe(false)
  })

  test.each([
    [
      'the picture is deleted',
      (s: Scene) => ({ ...s, items: s.items.slice(1) }),
    ],
    [
      'the picture is another file',
      (s: Scene) => ({
        ...s,
        items: s.items.map((it) =>
          it.id === 'a' && it.kind === 'image'
            ? { ...it, img: { id: 'other', w: 800, h: 800 } }
            : it
        ),
      }),
    ],
    [
      'the picture is cropped (the words were read in it as it was)',
      (s: Scene) => ({
        ...s,
        items: s.items.map((it) =>
          it.id === 'a' && it.kind === 'image'
            ? { ...it, crop: { x: 0, y: 0, w: 0.5, h: 1 }, w: 400 }
            : it
        ),
      }),
    ],
    ['the picture is locked', (s: Scene) => setLocked(s, ['a'], true)],
  ])('%s: the panel goes', async (_, change) => {
    const v = edit()
    await read(v)
    v.set(change(v.scene()))
    await nextFrame()
    expect(panel(v.cv)).toBeNull()
  })

  test('only looking, or another project: the panel goes', async () => {
    const v = edit()
    await read(v)
    v.cv.setReadOnly(true)
    expect(panel(v.cv)).toBeNull()
    v.cv.setReadOnly(false)
    await opening(v)
    v.cv.reset(scene([picture('a', { x: 200, y: 100 })]), null)
    expect(panel(v.cv)).toBeNull()
  })

  test('a reading that comes back late never reaches another picture’s panel', async () => {
    const v = edit()
    await opening(v, 'a')
    await opening(v, 'b')
    expect(v.reads.map((r) => r.it.id)).toEqual(['a', 'b'])
    expect(v.reads[0].signal.aborted).toBe(false)
    v.reads[0].answer({ status: 'done', lines: LINES, png: PNG })
    await new Promise((r) => setTimeout(r, 20))
    expect(fields(v.cv)).toEqual([])
    expect(state(v.cv)?.textContent).toBe('正在识别图片里的文字…')
    v.reads[1].answer({
      status: 'done',
      lines: [{ ...LINES[0], text: 'B 的字' }],
      png: PNG,
    })
    await waitFor(() => fields(v.cv).length === 1)
    expect(fields(v.cv)[0].value).toBe('B 的字')
  })

  test('a locked picture, or no reading from the page: 改文字 is off', async () => {
    const locked = edit(
      {},
      setLocked(scene([picture('a', { x: 200, y: 100 })]), ['a'], true)
    )
    await showing(locked.cv, ['a'])
    control(locked.cv, '更多图片工具').click()
    expect(menuItems(locked.cv)).toContain('改文字 (off)')
    cleanUp()
    const none = edit({ readText: undefined })
    await showing(none.cv, ['a'])
    control(none.cv, '更多图片工具').click()
    expect(menuItems(none.cv)).toContain('改文字 (off)')
  })
})

describe('on narrow cards (phones)', () => {
  test('改文字 is in 更多 and works there; a sheet along the bottom, 44 px to press, 16 px words', async () => {
    const v = edit({ readOnly: 'pictures', size: [390, 700] })
    await opening(v)
    expect(v.cv.el.classList.contains('is-picture-tools')).toBe(true)
    v.reads[0].answer({ status: 'done', lines: LINES, png: PNG })
    await waitFor(() => fields(v.cv).length === 2)
    type(fields(v.cv)[0], '夏季上新')
    apply(v.cv).click()
    expect(v.draws).toHaveLength(1)
    const css = readFileSync(
      resolve(import.meta.dirname, '../css/canvas.css'),
      'utf8'
    )
    expect(css).toMatch(
      /\.bd-cv\.is-picture-tools \.bd-cv-text-edit \{[^}]*bottom: 0;[^}]*left: 0;/
    )
    expect(css).toMatch(
      /\.bd-cv\.is-picture-tools \.bd-cv-text-btn,\s*\.bd-cv\.is-picture-tools \.bd-cv-text-edit \.bd-cv-adjust-btn \{\s*min-height: 44px;/
    )
    expect(css).toMatch(
      /\.bd-cv\.is-picture-tools \.bd-cv-text-field \{\s*font-size: 16px;/
    )
  })
})
