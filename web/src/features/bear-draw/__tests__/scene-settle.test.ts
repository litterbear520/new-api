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

import { addFrame, appendImages, updateImage } from '../lib/canvas-model'
import { blankDerived, settleScene } from '../lib/scene/settle'
import type { FrameItem, GroupItem, ImageItem, Item, Scene } from '../types'

/* The values a scene stores although other fields decide them. */

const pic = (id: string, more: Partial<ImageItem> = {}): ImageItem => ({
  id,
  kind: 'image',
  label: id,
  status: 'ready',
  img: { id: `img-${id}`, w: 800, h: 800 },
  natural: { w: 800, h: 800 },
  meta: {},
  x: 0,
  y: 0,
  w: 1,
  h: 1,
  ...more,
})
const frame = (id: string, more: Partial<FrameItem> = {}): FrameItem => ({
  id,
  kind: 'frame',
  origin: 'set',
  x: 0,
  y: 0,
  w: 1,
  h: 1,
  layoutMode: 'auto',
  ...more,
})
const group = (id: string, more: Partial<GroupItem> = {}): GroupItem => ({
  id,
  kind: 'group',
  x: 0,
  y: 0,
  w: 1,
  h: 1,
  ...more,
})
const scene = (...items: Item[]): Scene => ({ v: 2, background: null, items })
const box = (s: Scene, id: string) => {
  const it = s.items.find((x) => x.id === id)
  return it && { x: it.x, y: it.y, w: it.w, h: it.h }
}

describe('settleScene', () => {
  test('a picture shows at its pixel size, at most 1200 wide', () => {
    const s = settleScene(
      scene(
        pic('a', { x: 5, y: 6 }),
        pic('big', { natural: { w: 3000, h: 1500 } })
      )
    )
    expect(box(s, 'a')).toEqual({ x: 5, y: 6, w: 800, h: 800 })
    expect(box(s, 'big')).toEqual({ x: 0, y: 0, w: 1200, h: 600 })
  })

  test('a picture the user sized keeps its width and takes its pixels’ shape', () => {
    const s = settleScene(
      scene(
        pic('a', { sized: true, w: 500, h: 500, natural: { w: 1536, h: 1024 } })
      )
    )
    expect(box(s, 'a')).toMatchObject({ w: 500, h: 500 / 1.5 })
  })

  test('a cropped picture keeps its box', () => {
    const cropped = pic('a', {
      w: 300,
      h: 100,
      crop: { x: 0, y: 0, w: 1, h: 0.5 },
    })
    expect(settleScene(scene(cropped)).items[0]).toBe(cropped)
  })

  test('an auto frame lays its objects out in rows and fits around them', () => {
    const s = settleScene(
      scene(
        frame('f', { x: 100, y: 200, subtitle: '9 · 淘宝' }),
        pic('a', { frameId: 'f', x: 9999 }),
        pic('b', { frameId: 'f' })
      )
    )
    expect(box(s, 'f')).toEqual({ x: 100, y: 200, w: 1712, h: 880 })
    expect(box(s, 'a')).toEqual({ x: 140, y: 240, w: 800, h: 800 })
    expect(box(s, 'b')).toEqual({ x: 972, y: 240, w: 800, h: 800 })
    // The count in the subtitle counts its pictures.
    expect(s.items[0]).toMatchObject({ subtitle: '2 · 淘宝' })
  })

  test('a fixed side keeps its size; a manual frame places nothing', () => {
    const s = settleScene(
      scene(
        frame('fixed', { w: 3000, fixedWidth: true }),
        pic('a', { frameId: 'fixed' }),
        frame('manual', { layoutMode: 'manual', x: 0, y: 5000, w: 50, h: 50 }),
        pic('b', { frameId: 'manual', x: 7, y: 5007 })
      )
    )
    expect(box(s, 'fixed')).toEqual({ x: 0, y: 0, w: 3000, h: 880 })
    expect(box(s, 'manual')).toEqual({ x: 0, y: 5000, w: 50, h: 50 })
    expect(box(s, 'b')).toEqual({ x: 7, y: 5007, w: 800, h: 800 })
  })

  test('containers settle from the innermost out; a group moves with what it holds', () => {
    const s = settleScene(
      scene(
        frame('outer', { x: 0, y: 0 }),
        group('g', { frameId: 'outer' }),
        pic('a', { frameId: 'g', x: 1000, y: 1000 }),
        pic('b', { frameId: 'g', x: 1900, y: 1000 }),
        frame('inner', { frameId: 'outer' }),
        pic('c', { frameId: 'inner' })
      )
    )
    // The group fits a and b (1700 wide), then the outer frame places it.
    expect(box(s, 'g')).toEqual({ x: 40, y: 40, w: 1700, h: 800 })
    expect(box(s, 'a')).toEqual({ x: 40, y: 40, w: 800, h: 800 })
    expect(box(s, 'b')).toEqual({ x: 940, y: 40, w: 800, h: 800 })
    expect(box(s, 'inner')).toEqual({ x: 1772, y: 40, w: 880, h: 880 })
    expect(box(s, 'c')).toEqual({ x: 1812, y: 80, w: 800, h: 800 })
    expect(box(s, 'outer')).toEqual({ x: 0, y: 0, w: 2692, h: 960 })
  })

  test('a settled scene comes back as itself; settling twice changes nothing', () => {
    const once = settleScene(
      scene(
        frame('f', { subtitle: '1 · 淘宝' }),
        pic('a', { frameId: 'f' }),
        pic('b', {
          frameId: 'f',
          sized: true,
          w: 333,
          natural: { w: 640, h: 480 },
        }),
        pic('c', { x: 5000 })
      )
    )
    expect(settleScene(once)).toBe(once)
    const moved = updateImage(once, 'a', (it) => ({ ...it, label: 'x' }))
    // Only the changed picture is a new object.
    expect(moved.items.filter((it, i) => it !== once.items[i])).toHaveLength(1)
  })

  test('a frameId loop does not hang', () => {
    const s = settleScene(
      scene(
        group('g1', { frameId: 'g2' }),
        group('g2', { frameId: 'g1' }),
        pic('a', { frameId: 'g1' })
      )
    )
    expect(s.items).toHaveLength(3)
  })
})

describe('blankDerived', () => {
  const base = addFrame(
    scene(),
    { id: 'f', title: 't', subtitle: '2 · 淘宝' },
    [
      {
        id: 'a',
        status: 'pending',
        natural: { w: 1024, h: 1024 },
        label: 'a',
        meta: {},
      },
      {
        id: 'b',
        status: 'ready',
        natural: { w: 800, h: 800 },
        label: 'b',
        meta: {},
      },
    ]
  )

  test('scenes that differ only in what other fields decide blank alike', () => {
    const relaid = {
      ...base,
      items: base.items.map((it) =>
        it.kind === 'frame' ? it : { ...it, x: it.x + 7, y: 3, w: 1, h: 2 }
      ),
    }
    expect(blankDerived(relaid)).toEqual(blankDerived(base))
  })

  test('what decides them is kept: a frame’s place, a picture’s pixels, a user’s width', () => {
    const moved = updateImage(base, 'a', (it) => ({
      ...it,
      sized: true,
      w: 300,
    }))
    const arrived = updateImage(base, 'a', (it) => ({
      ...it,
      natural: { w: 1536, h: 1024 },
    }))
    const shifted = {
      ...base,
      items: base.items.map((it) => (it.id === 'f' ? { ...it, x: 500 } : it)),
    }
    for (const s of [moved, arrived, shifted]) {
      expect(blankDerived(s)).not.toEqual(blankDerived(base))
    }
  })

  test('settling a blanked scene gives the settled scene back', () => {
    const more = appendImages(base, 'f', [
      {
        id: 'c',
        status: 'ready',
        natural: { w: 600, h: 900 },
        label: 'c',
        meta: {},
      },
    ])
    expect(settleScene(blankDerived(more))).toEqual(more)
  })
})
