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
  Camera,
  CanvasApi,
  QuickEditRequest,
  QuickEditResult,
} from '../lib/canvas/types'
import { setLocked } from '../lib/scene/ops'
import type { Scene } from '../types'
import { cleanUp, picture, scene, showScene } from './canvas-fixture'
import {
  control,
  focused,
  nextFrame,
  press,
  showing,
  tb,
} from './canvas-picture-bar.fixture'

/*
 * 快捷编辑 on the canvas (M-20 … M-24): its panel under the picture in the
 * toolbar's place, the words and their three groups, Esc, the session
 * ending with its picture, and what 开始画 does: one request to the page
 * with the picture as it is, the view showing both pictures meanwhile,
 * both selected when the new one is there, the panel back with why when
 * it is not. The page's drawing is a fake here (quick-edit-data tests
 * the real one).
 */

beforeEach(() => {
  localStorage.clear()
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  // The view jumps instead of animating (prefers-reduced-motion).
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

const zhT = ((k: string) =>
  (zh.translation as Record<string, string>)[k] ?? k) as unknown as TFunction

type Ask = {
  request: QuickEditRequest
  answer: (r: QuickEditResult) => void
}

/** Picture a (800 × 800 at 200, 100) at half size; quickEdit is held until answered. */
function quick(opts: Parameters<typeof showScene>[1] = {}, first?: Scene) {
  const asked: Ask[] = []
  const v = showScene(first ?? scene([picture('a', { x: 200, y: 100 })]), {
    camera: { x: 0, y: 0, s: 0.5 },
    labels: canvasLabels(zhT),
    quickEdit: (request) =>
      new Promise((answer) => asked.push({ request, answer })),
    ...opts,
  })
  return { ...v, asked }
}

const panel = (cv: CanvasApi) =>
  cv.el.querySelector<HTMLElement>('section.bd-cv-quick')
const box = (cv: CanvasApi) => {
  const ta = panel(cv)?.querySelector('textarea')
  if (!ta) throw new Error('no box')
  return ta
}
const run = (cv: CanvasApi) => {
  const b = panel(cv)?.querySelector<HTMLButtonElement>('.bd-cv-quick-run')
  if (!b) throw new Error('no button')
  return b
}
const trigger = (cv: CanvasApi, name: string) => {
  const b = [
    ...(panel(cv)?.querySelectorAll<HTMLButtonElement>(
      '.bd-cv-quick-trigger'
    ) ?? []),
  ].find((x) => x.textContent === name)
  if (!b) throw new Error(`no group ${name}`)
  return b
}
const words = (cv: CanvasApi) =>
  [...(panel(cv)?.querySelectorAll('[role="group"] button') ?? [])].map(
    (b) => b.textContent
  )

function type(cv: CanvasApi, text: string) {
  const ta = box(cv)
  ta.value = text
  ta.dispatchEvent(new Event('input', { bubbles: true }))
}

async function waitFor(ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
  if (!ok()) throw new Error('timed out')
}

/** Selects a and opens 快捷编辑 from its bar. */
async function opening(v: ReturnType<typeof quick>) {
  await showing(v.cv, ['a'])
  control(v.cv, '快捷编辑').click()
  await waitFor(() => !!panel(v.cv))
  await nextFrame()
}

const cam = (cv: CanvasApi) => cv.getCamera()

/**
 * World box `r` is whole on the canvas (1000 × 600) at camera `c`, clear
 * of the bars at the top (68 px) and bottom (72 px) and 8 px from the sides.
 */
function inView(c: Camera, r: { x: number; y: number; w: number; h: number }) {
  const x = r.x * c.s + c.x
  const y = r.y * c.s + c.y
  return x >= 8 && y >= 68 && x + r.w * c.s <= 992 && y + r.h * c.s <= 528
}

describe('the panel (M-20, M-21)', () => {
  test('the bar’s 快捷编辑 opens it under the picture: the words, three groups, 开始画 off while empty; the bar steps aside', async () => {
    const v = quick()
    await opening(v)
    const p = panel(v.cv)
    expect(p?.getAttribute('aria-label')).toBe('快捷编辑')
    expect(box(v.cv).placeholder).toBe('说说想怎么改…')
    expect(focused()).toBe(box(v.cv))
    expect(
      [...(p?.querySelectorAll('.bd-cv-quick-trigger') ?? [])].map(
        (b) => b.textContent
      )
    ).toEqual(['配色', '背景', '风格'])
    expect(run(v.cv).textContent).toBe('开始画 1 张')
    expect(run(v.cv).disabled).toBe(true)
    type(v.cv, '   ')
    expect(run(v.cv).disabled).toBe(true)
    type(v.cv, '海面调成暖色')
    expect(run(v.cv).disabled).toBe(false)
    expect(tb(v.cv).classList.contains('is-on')).toBe(false)
    expect(v.asked).toHaveLength(0)
  })

  test('without a way to draw (no quickEdit) it is off, under its own name', async () => {
    const v = quick({ quickEdit: undefined })
    await showing(v.cv, ['a'])
    const b = control(v.cv, '快捷编辑')
    expect(b.disabled).toBe(true)
    expect(b.title).toBe('快捷编辑')
  })

  test('a word picked goes after what is typed, joined with 「，」', async () => {
    const v = quick()
    await opening(v)
    trigger(v.cv, '配色').click()
    expect(words(v.cv)).toEqual(['暖色调', '冷色调', '黑白', '柔和浅色'])
    expect(trigger(v.cv, '配色').getAttribute('aria-expanded')).toBe('true')
    ;[
      ...(panel(v.cv)?.querySelectorAll<HTMLButtonElement>(
        '[role="group"] button'
      ) ?? []),
    ][0].click()
    expect(box(v.cv).value).toBe('暖色调')
    expect(words(v.cv)).toEqual([])
    expect(run(v.cv).disabled).toBe(false)
    trigger(v.cv, '背景').click()
    expect(words(v.cv)).toEqual([
      '纯白背景',
      '室内自然光',
      '户外街景',
      '渐变背景',
    ])
    trigger(v.cv, '风格').click()
    // One group open at a time.
    expect(words(v.cv)).toEqual(['水彩', '扁平插画', '胶片照片', '线稿'])
    ;[
      ...(panel(v.cv)?.querySelectorAll<HTMLButtonElement>(
        '[role="group"] button'
      ) ?? []),
    ][3].click()
    expect(box(v.cv).value).toBe('暖色调，线稿')
    expect(focused()).toBe(box(v.cv))
  })

  test('Esc first shuts the open group, then closes the panel; the bar comes back with the focus on 快捷编辑', async () => {
    const v = quick()
    await opening(v)
    trigger(v.cv, '配色').click()
    press('Escape')
    expect(words(v.cv)).toEqual([])
    expect(panel(v.cv)).not.toBeNull()
    expect(focused()).toBe(trigger(v.cv, '配色'))
    press('Escape')
    expect(panel(v.cv)).toBeNull()
    await nextFrame()
    expect(tb(v.cv).classList.contains('is-on')).toBe(true)
    expect(focused()).toBe(control(v.cv, '快捷编辑'))
    expect(v.cv.getSelection()).toEqual(['a'])
  })

  test('a group that would run under the bottom bars opens above its button, and one that would run off the right edge ends at its right', async () => {
    const real = HTMLElement.prototype.getBoundingClientRect
    // jsdom has no layout: the canvas is 1000 × 600 at the page's corner,
    // the words 4 rows (130 px) under a button at `below`.
    let below = 300
    let right = 400
    const spy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains('bd-cv')) {
          return DOMRect.fromRect({ x: 0, y: 0, width: 1000, height: 600 })
        }
        if (this.classList.contains('bd-cv-quick-words')) {
          return DOMRect.fromRect({
            x: right - 120,
            y: below,
            width: 120,
            height: 130,
          })
        }
        return real.call(this)
      })
    try {
      const v = quick()
      await opening(v)
      const group = () =>
        panel(v.cv)?.querySelector<HTMLElement>('.bd-cv-quick-words')
      trigger(v.cv, '配色').click()
      expect(group()?.classList.contains('is-up')).toBe(false)
      expect(group()?.classList.contains('is-end')).toBe(false)
      trigger(v.cv, '配色').click()
      // 400 + 130 is past 600 - 72, where the bottom bars begin.
      below = 400
      right = 996
      trigger(v.cv, '配色').click()
      expect(group()?.classList.contains('is-up')).toBe(true)
      expect(group()?.classList.contains('is-end')).toBe(true)
    } finally {
      spy.mockRestore()
    }
    const css = readFileSync(
      resolve(import.meta.dirname, '../css/canvas.css'),
      'utf8'
    )
    expect(css).toMatch(
      /\.bd-cv-quick-words\.is-up \{\s*top: auto;\s*bottom: calc\(100% \+ 4px\);/
    )
    expect(css).toMatch(
      /\.bd-cv-quick-words\.is-end \{\s*left: auto;\s*right: 0;/
    )
  })

  test('a press elsewhere shuts the open group', async () => {
    const v = quick()
    await opening(v)
    trigger(v.cv, '背景').click()
    box(v.cv).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    expect(words(v.cv)).toEqual([])
    expect(panel(v.cv)).not.toBeNull()
  })
})

describe('one picture’s session (PictureSession)', () => {
  test.each([
    ['the picture is deleted', (s: Scene) => ({ ...s, items: [] })],
    [
      'the picture is another file',
      (s: Scene) => ({
        ...s,
        items: s.items.map((it) =>
          it.kind === 'image'
            ? { ...it, img: { id: 'other', w: 800, h: 800 } }
            : it
        ),
      }),
    ],
    ['the picture is locked', (s: Scene) => setLocked(s, ['a'], true)],
  ])('%s: the panel goes', async (_, change) => {
    const v = quick()
    await opening(v)
    v.set(change(v.scene()))
    await nextFrame()
    expect(panel(v.cv)).toBeNull()
  })

  test('only looking, or another project: the panel goes', async () => {
    const v = quick()
    await opening(v)
    v.cv.setReadOnly(true)
    expect(panel(v.cv)).toBeNull()
    v.cv.setReadOnly(false)
    await opening(v)
    v.cv.reset(scene([picture('a', { x: 200, y: 100 })]), null)
    expect(panel(v.cv)).toBeNull()
  })

  test('a locked picture: 快捷编辑 is off', async () => {
    const v = quick(
      {},
      setLocked(scene([picture('a', { x: 200, y: 100 })]), ['a'], true)
    )
    await showing(v.cv, ['a'])
    expect(control(v.cv, '快捷编辑').disabled).toBe(true)
  })
})

describe('开始画 (M-23)', () => {
  test('one request with the picture as it is and the words; the panel steps aside and the view shows where both go', async () => {
    const v = quick()
    await opening(v)
    type(v.cv, '  海面调成暖色 ')
    run(v.cv).click()
    expect(v.asked).toHaveLength(1)
    const { request } = v.asked[0]
    expect(request.it).toBe(image(v.scene(), 'a'))
    expect(request.text).toBe('海面调成暖色')
    // 24 px right of it, as wide, top edges level.
    expect(request.box).toEqual({ x: 1024, y: 100, w: 800, h: 800 })
    expect(request.open()).toBe(true)
    expect(panel(v.cv)?.hidden).toBe(true)
    // Both whole on the canvas now; they were not before.
    const both = { x: 200, y: 100, w: 1624, h: 800 }
    expect(inView({ x: 0, y: 0, s: 0.5 }, both)).toBe(false)
    expect(inView(cam(v.cv), both)).toBe(true)
    // Pressed again meanwhile: nothing more is asked.
    run(v.cv).click()
    expect(v.asked).toHaveLength(1)
  })

  test('done: the new picture is there and both are selected; the panel is gone', async () => {
    const v = quick()
    await opening(v)
    type(v.cv, '海面调成暖色')
    run(v.cv).click()
    const { request, answer } = v.asked[0]
    v.set(
      scene([
        ...v.scene().items,
        picture('n', { ...request.box, x: request.box.x, y: request.box.y }),
      ])
    )
    answer({ status: 'done', id: 'n' })
    await waitFor(() => v.cv.getSelection().length === 2)
    expect(v.cv.getSelection()).toEqual(['a', 'n'])
    expect(panel(v.cv)).toBeNull()
    expect(inView(cam(v.cv), { x: 200, y: 100, w: 1624, h: 800 })).toBe(true)
  })

  test('not drawn: the view goes back, the panel comes back with the words and why', async () => {
    const v = quick()
    await opening(v)
    type(v.cv, '海面调成暖色')
    run(v.cv).click()
    v.asked[0].answer({
      status: 'failed',
      lines: [
        '超时或网络中断，没收到这张图',
        {
          before: '是否扣钱请到「',
          link: '使用日志',
          href: '/usage-logs',
          after: '」确认',
        },
      ],
    })
    await waitFor(() => panel(v.cv)?.hidden === false)
    expect(cam(v.cv)).toEqual({ x: 0, y: 0, s: 0.5 })
    expect(box(v.cv).value).toBe('海面调成暖色')
    const note = panel(v.cv)?.querySelector('[role="status"]')
    expect(note?.textContent).toBe(
      '超时或网络中断，没收到这张图是否扣钱请到「使用日志」确认'
    )
    expect(note?.querySelector('a')?.getAttribute('href')).toBe('/usage-logs')
    expect(run(v.cv).disabled).toBe(false)
    expect(v.cv.getSelection()).toEqual(['a'])
    // Typing again clears why.
    type(v.cv, '海面调成冷色')
    expect(note?.textContent).toBe('')
  })

  test('the page’s drawing throws (its code did not load): the panel comes back with the words, saying it was not drawn', async () => {
    const v = quick({
      quickEdit: () => Promise.reject(new Error('chunk failed to load')),
    })
    await opening(v)
    type(v.cv, '海面调成暖色')
    run(v.cv).click()
    await waitFor(() => panel(v.cv)?.hidden === false)
    expect(box(v.cv).value).toBe('海面调成暖色')
    expect(panel(v.cv)?.querySelector('[role="status"]')?.textContent).toBe(
      '这张没画成 · 没扣钱'
    )
    expect(run(v.cv).disabled).toBe(false)
    expect(cam(v.cv)).toEqual({ x: 0, y: 0, s: 0.5 })
  })

  test('the view the user moved meanwhile stays where they put it', async () => {
    const v = quick()
    await opening(v)
    type(v.cv, '海面调成暖色')
    run(v.cv).click()
    const theirs = { x: -300, y: 40, s: 0.8 }
    v.cv.setCamera(theirs)
    v.asked[0].answer({ status: 'failed', lines: ['没扣钱'] })
    await waitFor(() => panel(v.cv)?.hidden === false)
    expect(cam(v.cv)).toEqual(theirs)
  })

  test('the user picked something else meanwhile: the panel is gone and the selection stays theirs; the page is told the panel cannot say why', async () => {
    const v = quick(
      {},
      scene([
        picture('a', { x: 200, y: 100 }),
        picture('b', { x: 200, y: 1200 }),
      ])
    )
    await opening(v)
    type(v.cv, '海面调成暖色')
    run(v.cv).click()
    v.cv.select(['b'])
    expect(panel(v.cv)).toBeNull()
    expect(v.asked[0].request.open()).toBe(false)
    v.set(scene([...v.scene().items, picture('n', { x: 1024, y: 100 })]))
    v.asked[0].answer({ status: 'done', id: 'n' })
    await nextFrame()
    expect(v.cv.getSelection()).toEqual(['b'])
  })
})

describe('on a phone (narrow cards)', () => {
  test('快捷编辑 is on its bar and draws as on a wide card', async () => {
    const v = quick({ readOnly: 'pictures', size: [390, 700] })
    await opening(v)
    type(v.cv, '换成线稿')
    run(v.cv).click()
    expect(v.asked).toHaveLength(1)
    expect(v.asked[0].request.text).toBe('换成线稿')
  })

  test('the panel stays on the canvas: as wide as it less 8 px a side, at most 480', async () => {
    const v = quick({ readOnly: 'pictures', size: [390, 700] })
    // jsdom lays nothing out: the panel is as wide as its CSS makes it.
    const spy = vi
      .spyOn(HTMLElement.prototype, 'offsetWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('bd-cv-quick') ? 390 - 16 : 0
      })
    try {
      await opening(v)
      const m = /translate3d\((-?[\d.]+)px/.exec(
        panel(v.cv)?.style.transform ?? ''
      )
      expect(Number(m?.[1])).toBe(8)
    } finally {
      spy.mockRestore()
    }
    const css = readFileSync(
      resolve(import.meta.dirname, '../css/canvas.css'),
      'utf8'
    )
    expect(css).toMatch(
      /\.bd-cv-quick \{[^}]*width: min\(480px, calc\(100% - 16px\)\)/
    )
    // A finger's 44 px, and words at 16 px so iOS does not zoom in.
    expect(css).toMatch(
      /\.bd-cv\.is-picture-tools \.bd-cv-quick-run,\s*\.bd-cv\.is-picture-tools \.bd-cv-quick-trigger,\s*\.bd-cv\.is-picture-tools \.bd-cv-quick-word \{\s*min-height: 44px;/
    )
    expect(css).toMatch(
      /\.bd-cv\.is-picture-tools \.bd-cv-quick-input \{\s*font-size: 16px;/
    )
  })
})
