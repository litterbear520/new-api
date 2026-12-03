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

import {
  type CanvasView,
  type Drawing,
  layersOf,
  resolve,
  sharpest,
} from '../lib/export/drawing'
import { paint } from '../lib/export/paint'
import { bounds } from '../lib/scene/layout'
import { mergePlan, setHidden } from '../lib/scene/ops'
import type { Item } from '../types'
import {
  frameItem,
  groupItem,
  lineItem,
  picture,
  scene,
  shapeItem,
  textItem,
} from './canvas-fixture'
import { drawnOn, exportCanvas, view } from './export-canvas.fixture'

/*
 * What an export draws (E-01, E-12, E-14, E-15): the visible objects, or
 * the selected ones with all they hold; a page for each outermost frame
 * and one for the rest; never a canvas bigger than browsers allow.
 */

vi.mock('../lib/picture-raster', () => ({ drawLook: vi.fn() }))

beforeEach(() => exportCanvas())
afterEach(() => vi.restoreAllMocks())

const frame = (id: string, x: number, over = {}) =>
  frameItem(id, { x, y: 0, w: 600, h: 400, layoutMode: 'manual', ...over })

function drawing(
  items: Item[],
  selection: string[] = [],
  page: CanvasView = view
): Drawing {
  const d = resolve(scene(items), selection, page, '项目')
  if (d === 'empty') throw new Error('empty')
  return d
}

const names = (list: readonly { name: string }[]) => list.map((l) => l.name)

describe('what is exported', () => {
  test('hidden objects and pictures not drawn yet or failed are left out; groups draw nothing', () => {
    const items = [
      picture('ok', { w: 100, h: 100 }),
      picture('wait', { x: 200, status: 'pending', img: undefined }),
      picture('bad', { x: 400, status: 'failed' }),
      picture('stop', { x: 500, status: 'stopped' }),
      textItem('gone', { x: 600 }),
      groupItem('g'),
      shapeItem('in', { frameId: 'g', x: 50 }),
    ]
    const d = resolve(setHidden(scene(items), ['gone'], true), [], view, '项目')
    if (d === 'empty') throw new Error('empty')
    expect(names(d.layers)).toEqual(['ok', 'Rectangle'])
  })

  test('with a selection: only what is selected and what it holds', () => {
    const items = [
      textItem('a', { x: 0 }),
      groupItem('g'),
      lineItem('m1', { frameId: 'g', x: 400 }),
      shapeItem('m2', { frameId: 'g', x: 700, text: '里面' }),
      textItem('other', { x: 2000 }),
    ]
    expect(names(drawing(items, ['g']).layers)).toEqual(['Line', '里面'])
    expect(names(drawing(items, ['a', 'g']).layers)).toEqual([
      'a',
      'Line',
      '里面',
    ])
  })

  test('nothing visible: empty', () => {
    const hidden = setHidden(scene([textItem('a')]), ['a'], true)
    expect(resolve(hidden, [], view, '项目')).toBe('empty')
    expect(resolve(scene([frame('f', 0)]), [], view, '项目')).toBe('empty')
  })

  test('a page for each outermost frame, then one for what lies outside them', () => {
    const items = [
      frame('f1', 0, { color: '#ffffff' }),
      frame('inner', 50, { frameId: 'f1', w: 200, h: 200 }),
      textItem('t1', { frameId: 'inner', x: 60, y: 10, w: 150 }),
      frame('f2', 1000),
      shapeItem('s2', { frameId: 'f2', x: 1100, y: 50 }),
      frame('empty', 2000),
      lineItem('loose', { x: 3000, y: 900 }),
    ]
    const d = drawing(items)
    expect(d.pages.map((p) => [p.name, names(p.layers)])).toEqual([
      ['f1', ['f1', 't1']],
      ['f2', ['Rectangle']],
      ['', ['Line']],
    ])
    // A frame's page is the frame; the last is around what is left.
    expect(d.pages.map((p) => p.box)).toEqual([
      { left: 0, top: 0, w: 600, h: 400 },
      { left: 1000, top: 0, w: 600, h: 400 },
      { left: 3000, top: 900, w: 220, h: 4 },
    ])
    expect(d.box).toEqual({ left: 0, top: 0, w: 3220, h: 904 })
    // A frame selected: its page alone.
    expect(drawing(items, ['f2']).pages.map((p) => p.name)).toEqual(['f2'])
  })

  test('words keep the lines the page shows them in', () => {
    const lines = vi.fn(() => ['Hello', 'world'])
    const d = resolve(
      scene([textItem('t', { text: 'Hello world', font: 'Georgia' })]),
      [],
      { ...view, lines },
      '项目'
    )
    if (d === 'empty') throw new Error('empty')
    expect(d.layers[0]).toMatchObject({
      kind: 'text',
      lines: ['Hello', 'world'],
      font: 'Georgia',
    })
  })

  test('a text whose lines take more than its box (its size grew): its box and page grow to them, turned about the centre the canvas turns it about', () => {
    const t = textItem('t', { x: 100, y: 50, w: 260, h: 82, size: 64 })
    const tall = { ...view, tall: () => 320 }
    const d = drawing([t], [], tall)
    expect(d.layers[0].box).toEqual({ left: 100, top: 50, w: 260, h: 320 })
    expect(d.pages[0].box).toEqual(d.layers[0].box)
    // Where a point of the text lands: about its box's centre, turned.
    const at = (it: Item, px: number, py: number) => {
      const r = ((it.rotation ?? 0) * Math.PI) / 180
      const dx = px - it.w / 2
      const dy = py - it.h / 2
      return [
        Math.round(it.x + it.w / 2 + dx * Math.cos(r) - dy * Math.sin(r)),
        Math.round(it.y + it.h / 2 + dx * Math.sin(r) + dy * Math.cos(r)),
      ]
    }
    const turned = { ...t, rotation: 30 }
    const layer = drawing([turned], [], tall).layers[0]
    if (layer.kind !== 'text') throw new Error(layer.kind)
    // The last line's start, and the top-right corner, stay where the canvas draws them.
    expect(at(layer.item, 0, 300)).toEqual(at(turned, 0, 300))
    expect(at(layer.item, 260, 0)).toEqual(at(turned, 260, 0))
    // Lines that fit: the box as it is.
    expect(drawing([t], [], { ...view, tall: () => 40 }).layers[0].box.h).toBe(
      82
    )
  })

  test('characters XML 1.0 refuses are left out of words, names and the project’s name; tabs and line breaks stay', () => {
    // U+000B: what Word and PowerPoint put for a soft line break. The
    // canvas sets it on the line it is in, not as a break.
    const laidOut = (it: Item) =>
      it.kind === 'text' ? ['one\u000Btwo\u0001', 'three'] : null
    const d = resolve(
      scene([
        textItem('t', { text: 'one\u000Btwo\u0001\tthree\nfour\uD800' }),
        shapeItem('s', { x: 400, text: 'in\u000Cside' }),
        frame('f', 1000, { title: 'set\u0008', color: '#ffffff' }),
        lineItem('l', { frameId: 'f', x: 1100, label: 'rule\u001F' }),
      ]),
      [],
      { ...view, lines: laidOut },
      'my\u000Bproject'
    )
    if (d === 'empty') throw new Error('empty')
    expect(d.name).toBe('myproject')
    const [text, shape, set, line] = d.layers
    expect(text).toMatchObject({
      // A name is one line.
      name: 'onetwo three four',
      lines: ['onetwo', 'three'],
      item: { text: 'onetwo\tthree\nfour' },
    })
    expect(shape).toMatchObject({
      name: 'inside',
      lines: ['inside'],
      item: { text: 'inside' },
    })
    expect(names([set, line])).toEqual(['set', 'rule'])
    expect(names(d.pages)).toEqual(['set', ''])
  })
})

describe('paint', () => {
  test('pictures at their file’s sharpness, each as it looks, in stacking order', async () => {
    const d = drawing([
      picture('a', {
        w: 400,
        h: 300,
        sized: true,
        natural: { w: 1600, h: 1200 },
      }),
      textItem('t', { x: 100, y: 50, text: '你好', rotation: 30 }),
    ])
    expect(d.scale).toBe(4)
    const out = await paint(d.layers, d.box, d.scale)
    expect([out.width, out.height]).toEqual([d.box.w * 4, d.box.h * 4])
    const log = drawnOn(out).filter((s) =>
      /^(drawImage|fillText|rotate)/.test(s)
    )
    expect(log).toEqual([
      'drawImage blob:img-a 0 0 400 300',
      'rotate 0.52',
      'fillText 你好 0 20 #222222',
    ])
  })

  test('never bigger than 8192 a side nor 16 million pixels (E-14)', async () => {
    const long = await paint(
      drawing([lineItem('l', { w: 20_000, h: 100 })]).layers,
      { left: 0, top: 0, w: 20_000, h: 100 },
      2
    )
    expect(long.width).toBeLessThanOrEqual(8192)
    expect(long.width / long.height).toBeCloseTo(200, 0)
    const big = await paint(
      drawing([shapeItem('s', { w: 6000, h: 6000 })]).layers,
      { left: 0, top: 0, w: 6000, h: 6000 },
      1
    )
    expect(big.width * big.height).toBeLessThanOrEqual(16_000_000)
    expect(big.width).toBe(big.height)
  })

  test.each([
    ['a 5000 × 4000 shape', [shapeItem('s', { w: 5000, h: 4000 })]],
    [
      'a 5000 × 3000 picture with twice its pixels',
      [
        picture('p', {
          w: 5000,
          h: 3000,
          sized: true,
          natural: { w: 10_000, h: 6000 },
        }),
      ],
    ],
  ])(
    '%s: rounded up to whole pixels, still at most 16 million, and not much less',
    async (_what, items) => {
      const d = drawing(items)
      const out = await paint(d.layers, d.box, d.scale)
      const pixels = out.width * out.height
      expect(pixels).toBeLessThanOrEqual(16_000_000)
      expect(pixels).toBeGreaterThan(15_950_000)
      expect(out.width / out.height).toBeCloseTo(d.box.w / d.box.h, 2)
    }
  )

  test('导出 PNG of a selection draws what 合并图层 of it draws', async () => {
    const s = scene([
      picture('a', {
        w: 400,
        h: 300,
        sized: true,
        natural: { w: 800, h: 600 },
      }),
      shapeItem('s', { x: 100, y: 100, color: '#ff0000' }),
      textItem('t', { x: 200, y: 50, text: '你好' }),
    ])
    const plan = mergePlan(s, ['a', 's', 't'])
    const box = typeof plan === 'string' ? null : bounds(plan.drawn)
    if (typeof plan === 'string' || !box) throw new Error(String(plan))
    const merged = await paint(
      layersOf(plan.drawn, view),
      box,
      sharpest(plan.drawn)
    )
    const d = resolve(s, ['a', 's', 't'], view, '项目')
    if (d === 'empty') throw new Error('empty')
    const exported = await paint(d.layers, d.box, d.scale)
    expect([exported.width, exported.height]).toEqual([
      merged.width,
      merged.height,
    ])
    expect(drawnOn(exported)).toEqual(drawnOn(merged))
  })
})
