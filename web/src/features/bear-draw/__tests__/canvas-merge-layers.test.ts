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
import { laidOutLines } from '../lib/canvas/text-lines'
import type { CanvasApi } from '../lib/canvas/types'
import { drawLook } from '../lib/picture-raster'
import { setLocked } from '../lib/scene/ops'
import type { Item, Scene } from '../types'
import {
  cleanUp,
  elOf,
  frameItem,
  picture,
  scene,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'
import { control, controls, showing } from './canvas-picture-bar.fixture'
import { canvas2d, drawn } from './canvas-pixels-split.fixture'

/*
 * 合并图层 on the canvas (M-34): two or more objects selected become one
 * picture named 合并图层, drawn in their stacking order over their box,
 * stored, put where the highest of them was, in one edit. Nothing is
 * merged while one is locked; only looking, nothing is offered.
 */

vi.mock('../lib/picture-raster', () => ({ drawLook: vi.fn() }))
// jsdom lays out no words: a test says which lines the page shows.
vi.mock('../lib/canvas/text-lines', () => ({
  laidOutLines: vi.fn((): string[] | null => null),
}))

const zhT = ((k: string) =>
  (zh.translation as Record<string, string>)[k] ?? k) as unknown as TFunction

let stored: Blob[] = []

beforeEach(() => {
  localStorage.clear()
  stored = []
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  canvas2d()
  vi.mocked(drawLook).mockImplementation(
    async (url) => ({ id: `look:${String(url)}`, width: 1 }) as never
  )
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
})

const start = () =>
  scene([
    shapeItem('under', { x: 3000 }),
    picture('a', { x: 0, y: 0, natural: { w: 400, h: 300 } }),
    shapeItem('s', { x: 100, y: 100, color: '#ff0000' }),
    textItem('t', { x: 200, y: 50, text: '你好' }),
    shapeItem('over', { x: 4000 }),
  ])

function merging(
  first: Scene = start(),
  opts: Parameters<typeof showScene>[1] = {}
) {
  return showScene(first, {
    camera: { x: 0, y: 0, s: 0.25 },
    labels: canvasLabels(zhT),
    storePicture: async (png) => {
      stored.push(png)
      return { id: `stored-${stored.length}`, w: 460, h: 300 }
    },
    ...opts,
  })
}

const toast = (cv: CanvasApi) =>
  cv.el.querySelector('.bd-cv-toast')?.textContent ?? ''

async function waitFor(ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
  if (!ok()) throw new Error('timed out')
}

function rightClick(cv: CanvasApi, id: string): string[] {
  const el = elOf(cv, id)
  if (!el) throw new Error(`${id} not shown`)
  el.dispatchEvent(
    new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
  )
  return [...cv.el.querySelectorAll('.bd-cv-menu-item > span')].map(
    (s) => s.textContent ?? ''
  )
}

const ids = (items: readonly Item[]) => items.map((it) => it.id)

describe('合并图层 (M-34)', () => {
  test('drawn in stacking order over their box, stored, in place of the highest; one edit; it is selected', async () => {
    const v = merging()
    await showing(v.cv, ['t', 'a', 's'])
    expect(controls(v.cv)).toContain('合并图层')
    control(v.cv, '合并图层').click()
    await waitFor(() => v.edits.length === 1)
    // The picture first, then the shape, then the words: as they stack.
    const order = drawn
      .filter((d) => /^(drawImage|fill |fillText)/.test(d) || d === 'fill')
      .map((d) => d.split(' ')[0])
    expect(order).toEqual(['drawImage', 'fill', 'fillText'])
    expect(drawn.find((d) => d.startsWith('drawImage'))).toContain(
      'look:blob:img-a'
    )
    expect(stored).toHaveLength(1)
    const items = v.scene().items
    expect(ids(items)).toEqual(['under', expect.any(String), 'over'])
    const merged = items[1]
    expect(merged).toMatchObject({
      kind: 'image',
      label: '合并图层',
      status: 'ready',
      img: { id: 'stored-1' },
      sized: true,
      x: 0,
      y: 0,
      w: 460,
      // What lay apart shows through its clear pixels (no card behind them).
      meta: { cutout: true },
    })
    expect(
      v.cv.el
        .querySelector(`.bd-cv-node[data-cv-id="${merged.id}"]`)
        ?.classList.contains('is-cutout')
    ).toBe(true)
    expect(v.cv.getSelection()).toEqual([merged.id])
  })

  test('words are drawn in the lines the page shows them in, not broken again', async () => {
    vi.mocked(laidOutLines).mockImplementation((el) =>
      el.textContent === 'Hello world today'
        ? ['Hello', 'world', 'today']
        : null
    )
    const v = merging(
      scene([
        textItem('t', { w: 95, h: 110, size: 24, text: 'Hello world today' }),
        shapeItem('s', { x: 200, y: 0 }),
      ])
    )
    await showing(v.cv, ['t', 's'])
    control(v.cv, '合并图层').click()
    await waitFor(() => v.edits.length === 1)
    // One line every 24 × 1.25 px, each written at its middle.
    expect(drawn.filter((d) => d.startsWith('fillText'))).toEqual([
      'fillText Hello 0 15',
      'fillText world 0 45',
      'fillText today 0 75',
    ])
  })

  test('a text whose lines take more than its box (its size grew): the picture covers them all', async () => {
    vi.mocked(laidOutLines).mockImplementation((el) =>
      el.textContent === 'Hello world today'
        ? ['Hello', 'world', 'today', 'again']
        : null
    )
    // jsdom lays out nothing: the page shows the four lines 400 tall.
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(
      function (this: HTMLElement) {
        return this.classList.contains('bd-cv-text') ? 400 : 0
      }
    )
    const v = merging(
      scene([
        textItem('t', { w: 260, h: 82, size: 80, text: 'Hello world today' }),
        shapeItem('s', { x: 300, y: 0 }),
      ])
    )
    await showing(v.cv, ['t', 's'])
    control(v.cv, '合并图层').click()
    await waitFor(() => v.edits.length === 1)
    // The PNG over the text's four lines and the shape beside it.
    expect(await stored[0].text()).toBe('520x400')
    const merged = v.scene().items.find((it) => it.label === '合并图层')
    expect(merged).toMatchObject({ x: 0, y: 0, w: 520 })
    expect(drawn.filter((d) => d.startsWith('fillText'))).toHaveLength(4)
  })

  test('also from the right-click menu; not offered for one object or a frame', async () => {
    const v = merging(
      scene([
        ...start().items,
        frameItem('f', { y: 2000, layoutMode: 'manual', origin: 'user' }),
      ])
    )
    await showing(v.cv, ['a', 's'])
    expect(rightClick(v.cv, 's')).toContain('合并图层')
    v.cv.el.querySelector<HTMLElement>('.bd-cv-menu-item')
    ;[...v.cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu-item')]
      .find((b) => b.querySelector('span')?.textContent === '合并图层')
      ?.click()
    await waitFor(() => v.edits.length === 1)
    expect(image(v.scene(), 'a')).toBeUndefined()
    await showing(v.cv, ['t'])
    expect(rightClick(v.cv, 't')).not.toContain('合并图层')
    await showing(v.cv, ['t', 'f'])
    expect(controls(v.cv)).not.toContain('合并图层')
  })

  test('one of them locked: nothing merged, nothing stored, a toast says why', async () => {
    const v = merging(setLocked(start(), ['s'], true))
    await showing(v.cv, ['a', 's'])
    control(v.cv, '合并图层').click()
    await waitFor(() => toast(v.cv) !== '')
    expect(toast(v.cv)).toBe('选中的元素里有锁定的，解锁后才能合并')
    expect(v.edits).toHaveLength(0)
    expect(stored).toHaveLength(0)
  })

  test('only looking, or a picture still drawing: not offered', async () => {
    const v = merging(start(), { readOnly: true })
    await showing(v.cv, ['a', 's'])
    expect(controls(v.cv)).not.toContain('合并图层')
    expect(rightClick(v.cv, 's')).not.toContain('合并图层')
    cleanUp()
    const w = merging(
      scene([
        picture('a'),
        picture('wait', { x: 900, status: 'pending', img: undefined }),
      ])
    )
    await showing(w.cv, ['a', 'wait'])
    expect(controls(w.cv)).not.toContain('合并图层')
  })

  test('without the page storing pictures: not offered', async () => {
    const v = merging(start(), { storePicture: undefined })
    await showing(v.cv, ['a', 's'])
    expect(controls(v.cv)).not.toContain('合并图层')
  })
})

describe('the lines the page shows words in (laidOutLines)', () => {
  /** Lays out `text` with the lines starting at `starts`, 30 px apart. */
  function laidOut(text: string, starts: number[], turn: string) {
    const obj = document.createElement('div')
    obj.className = 'bd-cv-obj'
    obj.style.transform = turn
    const el = document.createElement('div')
    el.className = 'bd-cv-text'
    el.textContent = text
    obj.append(el)
    document.body.append(obj)
    const seen: string[] = []
    const proto = Range.prototype as unknown as Record<string, unknown>
    proto.getBoundingClientRect = function (this: Range) {
      seen.push(obj.style.transform)
      const line = starts.filter((at) => at <= this.startOffset).length - 1
      return { left: this.startOffset * 10, top: line * 30, height: 24 }
    }
    return { obj, el, seen, done: () => delete proto.getBoundingClientRect }
  }

  test('a line wherever a letter sits lower; the user’s line breaks; ending spaces dropped; read unturned', async () => {
    const real = await vi.importActual<
      typeof import('../lib/canvas/text-lines')
    >('../lib/canvas/text-lines')
    // 'Hello ', 'world ', 'today', a line break, 'ok', a line break.
    const page = laidOut(
      'Hello world today\nok\n',
      [0, 6, 12, 18],
      'rotate(30deg)'
    )
    try {
      expect(real.laidOutLines(page.el)).toEqual([
        'Hello',
        'world',
        'today',
        'ok',
      ])
      expect(new Set(page.seen)).toEqual(new Set(['none']))
      expect(page.obj.style.transform).toBe('rotate(30deg)')
    } finally {
      page.done()
      page.obj.remove()
    }
  })

  test('a word too long for its line, broken inside: as the page broke it', async () => {
    const real = await vi.importActual<
      typeof import('../lib/canvas/text-lines')
    >('../lib/canvas/text-lines')
    const page = laidOut('Supercalifragilistic', [0, 8, 16], '')
    try {
      expect(real.laidOutLines(page.el)).toEqual([
        'Supercal',
        'ifragili',
        'stic',
      ])
    } finally {
      page.done()
      page.obj.remove()
    }
  })

  test('a browser that lays out nothing (jsdom): none, the user’s lines are drawn', async () => {
    const real = await vi.importActual<
      typeof import('../lib/canvas/text-lines')
    >('../lib/canvas/text-lines')
    const el = document.createElement('div')
    el.textContent = 'a b'
    expect(real.laidOutLines(el)).toBeNull()
  })
})
