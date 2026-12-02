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
import { describe, expect, test } from 'vitest'

import { MAX_ITEMS } from '../lib/scene/layout'
import { selectionRoots, withDescendants } from '../lib/scene/ops'
import { sanitizeScene } from '../lib/scene/sanitize'
import type { FrameItem, GroupItem, ImageItem, Item, Scene } from '../types'

const img = (id: string, more: Partial<ImageItem> = {}): ImageItem => ({
  id,
  kind: 'image',
  label: id,
  status: 'ready',
  img: { id: `img-${id}`, w: 100, h: 100 },
  natural: { w: 100, h: 100 },
  meta: {},
  x: 0,
  y: 0,
  w: 100,
  h: 100,
  ...more,
})
const frame = (id: string, more: Partial<FrameItem> = {}): FrameItem => ({
  id,
  kind: 'frame',
  origin: 'user',
  x: 0,
  y: 0,
  w: 500,
  h: 500,
  ...more,
})
const group = (id: string, more: Partial<GroupItem> = {}): GroupItem => ({
  id,
  kind: 'group',
  x: 0,
  y: 0,
  w: 200,
  h: 200,
  ...more,
})
const scene = (...items: Item[]): Scene => ({
  v: 2,
  background: '#191919',
  items,
})
const ids = (s: Scene) => s.items.map((it) => it.id)
const frameIds = (s: Scene) =>
  Object.fromEntries(s.items.map((it) => [it.id, it.frameId]))

describe('sanitizeScene', () => {
  test('a clean scene comes back as the same object', () => {
    const clean = scene(
      frame('f'),
      group('g', { frameId: 'f' }),
      img('a', { frameId: 'g', x: -5.5, y: 1e6 }),
      img('b')
    )
    expect(sanitizeScene(clean)).toBe(clean)
  })

  test('a frameId naming no object is removed; the rest stay as they were', () => {
    const f = frame('f')
    const kept = img('kept', { frameId: 'f' })
    const s = scene(f, kept, img('lost', { frameId: 'gone' }))
    const out = sanitizeScene(s)
    expect(out).not.toBe(s)
    expect(out.background).toBe('#191919')
    expect(out.items[2]).not.toHaveProperty('frameId')
    expect(out.items[2]).toEqual({ ...img('lost') })
    expect(out.items[0]).toBe(f)
    expect(out.items[1]).toBe(kept)
  })

  test('a frameId naming something that is not a frame or group is removed', () => {
    const out = sanitizeScene(
      scene(img('a'), img('b', { frameId: 'a' }), group('g', { frameId: 'b' }))
    )
    expect(frameIds(out)).toEqual({ a: undefined, b: undefined, g: undefined })
  })

  test('objects in a frameId loop go back to the top; their contents stay', () => {
    const out = sanitizeScene(
      scene(
        frame('f1', { frameId: 'g1' }),
        group('g1', { frameId: 'f1' }),
        img('inside', { frameId: 'g1' }),
        frame('self', { frameId: 'self' }),
        img('mine', { frameId: 'self' }),
        frame('top'),
        group('ok', { frameId: 'top' })
      )
    )
    expect(frameIds(out)).toEqual({
      f1: undefined,
      g1: undefined,
      inside: 'g1',
      self: undefined,
      mine: 'self',
      top: undefined,
      ok: 'top',
    })
  })

  test('after a loop is broken, the operations that walk frameId finish', () => {
    const out = sanitizeScene(
      scene(
        frame('a', { frameId: 'c' }),
        group('b', { frameId: 'a' }),
        group('c', { frameId: 'b' }),
        img('x', { frameId: 'b' })
      )
    )
    expect(withDescendants(out, ['a', 'b', 'c']).map((it) => it.id)).toEqual([
      'a',
      'b',
      'c',
      'x',
    ])
    const all = ['a', 'b', 'c', 'x']
    expect(selectionRoots(out, all).map((it) => it.id)).toEqual(['a', 'b', 'c'])
  })

  test('only the first object with an id is kept', () => {
    const first = img('a', { x: 1 })
    const out = sanitizeScene(scene(first, img('b'), img('a', { x: 2 })))
    expect(ids(out)).toEqual(['a', 'b'])
    expect(out.items[0]).toBe(first)
  })

  test('objects past MAX_ITEMS are dropped from the end', () => {
    const many = Array.from({ length: MAX_ITEMS + 5 }, (_, i) => img(`i${i}`))
    const out = sanitizeScene(scene(...many))
    expect(out.items).toHaveLength(MAX_ITEMS)
    expect(out.items.at(-1)?.id).toBe(`i${MAX_ITEMS - 1}`)
    expect(out.items[0]).toBe(many[0])
  })

  test('a picture without a usable box takes the box of its pixel size', () => {
    const bad = [
      img('zero', { w: 0, sized: true }),
      img('negative', { h: -1 }),
      img('nan', { w: Number.NaN }),
      img('endless', { h: Number.POSITIVE_INFINITY }),
      img('text', { w: '100' as unknown as number }),
      img('none', { w: undefined, h: undefined }),
    ]
    const out = sanitizeScene(scene(img('ok'), ...bad))
    expect(ids(out)).toEqual(['ok', ...bad.map((it) => it.id)])
    for (const it of out.items) {
      expect(it).toMatchObject({ w: 100, h: 100 })
      expect(it).not.toHaveProperty('sized')
    }
  })

  test('an auto frame or a group without a usable size stays; settling sizes it', () => {
    const auto = frame('f', {
      layoutMode: 'auto',
      w: Number.NaN,
      fixedWidth: true,
    })
    const out = sanitizeScene(
      scene(
        auto,
        img('a', { frameId: 'f' }),
        group('g', { h: 0 }),
        img('b', { frameId: 'g' })
      )
    )
    expect(ids(out)).toEqual(['f', 'a', 'g', 'b'])
    expect(frameIds(out)).toMatchObject({ a: 'f', b: 'g' })
    expect(out.items[0]).not.toHaveProperty('fixedWidth')
    expect([out.items[0].w, out.items[2].h].every(Number.isFinite)).toBe(true)
  })

  test('other objects without a finite positive size are dropped', () => {
    const text = {
      id: 't',
      kind: 'text',
      x: 0,
      y: 0,
      w: Number.NaN,
      h: 10,
      text: 'hi',
      size: 12,
      color: '#000',
    } as Item
    const out = sanitizeScene(scene(frame('manual', { w: 0 }), text, img('a')))
    expect(ids(out)).toEqual(['a'])
  })

  test('a second picture of another stored file under a used id stays under a new id', () => {
    const file = (id: string) => ({ id, w: 100, h: 100 })
    const out = sanitizeScene(
      scene(
        img('a', { img: file('one') }),
        img('a', { img: file('two') }),
        img('a-2'),
        img('a', { img: file('three') }),
        img('a', { img: file('one') })
      )
    )
    expect(out.items.map((it) => [it.id, (it as ImageItem).img?.id])).toEqual([
      ['a', 'one'],
      ['a-3', 'two'],
      ['a-2', 'img-a-2'],
      ['a-4', 'three'],
    ])
    expect(sanitizeScene(out)).toBe(out)
  })

  test('a rotation that is no finite number is dropped', () => {
    const out = sanitizeScene(
      scene(
        img('a', { rotation: 'abc' as unknown as number }),
        img('b', { rotation: Number.NaN }),
        img('c', { rotation: 30 })
      )
    )
    expect(out.items.map((it) => it.rotation)).toEqual([
      undefined,
      undefined,
      30,
    ])
    expect(out.items[0]).not.toHaveProperty('rotation')
  })

  test('an x or y that is not a finite number becomes 0', () => {
    const out = sanitizeScene(
      scene(
        img('a', { x: Number.NaN, y: 30 }),
        img('b', { x: 40, y: Number.NEGATIVE_INFINITY }),
        img('c', { x: null as unknown as number, y: undefined })
      )
    )
    expect(out.items.map(({ x, y }) => ({ x, y }))).toEqual([
      { x: 0, y: 30 },
      { x: 40, y: 0 },
      { x: 0, y: 0 },
    ])
  })
})
