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

import { image } from '../lib/canvas-model'
import { MAX_ITEMS } from '../lib/scene/layout'
import {
  mergeItems,
  type MergePlan,
  mergePlan,
  setLocked,
  type SplitPart,
  splitImage,
} from '../lib/scene/ops'
import { settleScene } from '../lib/scene/settle'
import type { ImageItem, Item, Scene } from '../types'
import {
  frameItem,
  groupItem,
  lineItem,
  picture,
  scene,
  shapeItem,
  textItem,
} from './canvas-fixture'

/*
 * 拆分图层 and 合并图层 on the scene (M-30, M-33, M-34): a picture gives
 * way to its layers in its place, over the box it shows in; objects give
 * way to their merged picture where the highest of them was. Neither
 * touches what is locked, changed since, or gone.
 */

const ids = (s: Scene) => s.items.map((it) => it.id)

/** What 合并图层 makes of the selection; it must merge. */
function plan(s: Scene, selection: readonly string[]): MergePlan {
  const p = mergePlan(s, selection)
  if (typeof p === 'string') throw new Error(`not merged: ${p}`)
  return p
}
const drawn = (s: Scene, selection: readonly string[]) =>
  plan(s, selection).drawn.map((it) => it.id)

/** 背景 over the whole picture, a subject in its middle quarter. */
const parts = (): SplitPart[] => [
  {
    id: 'bg',
    label: '背景',
    img: { id: 'f-bg', w: 400, h: 300 },
    part: { x: 0, y: 0, w: 1, h: 1 },
    cutout: false,
  },
  {
    id: 's1',
    label: '主体 1',
    img: { id: 'f-s1', w: 200, h: 150 },
    part: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 },
    cutout: true,
  },
]

describe('splitImage', () => {
  const start = () =>
    scene([
      shapeItem('under'),
      picture('a', {
        x: 100,
        y: 50,
        natural: { w: 800, h: 600 },
        w: 400,
        sized: true,
      }),
      shapeItem('over'),
    ])

  test('the layers in the picture’s place, the first lowest, over its box, each keeping its size', () => {
    const s = start()
    const a = image(s, 'a') as ImageItem
    const next = settleScene(splitImage(s, 'a', a, parts(), 'g'))
    expect(ids(next)).toEqual(['under', 'bg', 's1', 'over'])
    expect(image(next, 'bg')).toMatchObject({
      label: '背景',
      status: 'ready',
      img: { id: 'f-bg' },
      natural: { w: 400, h: 300 },
      sized: true,
      x: 100,
      y: 50,
      w: 400,
      h: 300,
    })
    expect(image(next, 's1')).toMatchObject({
      x: 200,
      y: 125,
      w: 200,
      h: 150,
    })
    // Settled again, nothing moves.
    expect(settleScene(next)).toBe(next)
  })

  test('a turned picture: the layers turned as it is, over the box it shows in', () => {
    const s = scene([
      picture('a', {
        x: 0,
        y: 0,
        natural: { w: 400, h: 200 },
        w: 400,
        rotation: 90,
      }),
    ])
    const a = image(s, 'a') as ImageItem
    const next = splitImage(s, 'a', a, parts(), 'g')
    // Each part turned a quarter about the picture's middle (200, 100).
    expect(image(next, 'bg')).toMatchObject({
      x: 0,
      y: 0,
      w: 400,
      h: 200,
      rotation: 90,
    })
    expect(image(next, 's1')).toMatchObject({
      x: 100,
      y: 50,
      w: 200,
      h: 100,
      rotation: 90,
    })
  })

  test('in an auto frame the layers go into a new group in the picture’s slot', () => {
    const s = scene([
      frameItem('f'),
      picture('p1', { frameId: 'f', natural: { w: 400, h: 300 }, w: 400 }),
      picture('a', { frameId: 'f', natural: { w: 400, h: 300 }, w: 400 }),
    ])
    const a = image(s, 'a') as ImageItem
    const next = settleScene(splitImage(s, 'a', a, parts(), 'g'))
    expect(ids(next)).toEqual(['f', 'p1', 'g', 'bg', 's1'])
    const g = next.items.find((it) => it.id === 'g') as Item
    expect(g).toMatchObject({ kind: 'group', frameId: 'f', x: a.x, y: a.y })
    expect(image(next, 'bg')).toMatchObject({ frameId: 'g', x: a.x, y: a.y })
    expect(image(next, 's1')?.frameId).toBe('g')
  })

  test('a manual frame keeps the layers as its own', () => {
    const s = scene([
      frameItem('f', {
        layoutMode: 'manual',
        origin: 'user',
        w: 2000,
        h: 2000,
      }),
      picture('a', { frameId: 'f', x: 10, y: 10 }),
    ])
    const a = image(s, 'a') as ImageItem
    const next = splitImage(s, 'a', a, parts(), 'g')
    expect(ids(next)).toEqual(['f', 'bg', 's1'])
    expect(image(next, 'bg')?.frameId).toBe('f')
  })

  test('locked, changed since, gone, or past MAX_ITEMS: nothing changes', () => {
    const s = start()
    const a = image(s, 'a') as ImageItem
    const locked = setLocked(s, 'a', true)
    expect(splitImage(locked, 'a', a, parts(), 'g')).toBe(locked)
    const cropped = {
      ...s,
      items: s.items.map((it) =>
        it.id === 'a' ? { ...a, crop: { x: 0, y: 0, w: 0.5, h: 1 } } : it
      ),
    }
    expect(splitImage(cropped, 'a', a, parts(), 'g')).toBe(cropped)
    expect(splitImage(s, 'gone', a, parts(), 'g')).toBe(s)
    const full = scene([
      a,
      ...Array.from({ length: MAX_ITEMS - 1 }, (_, i) => shapeItem(`s${i}`)),
    ])
    expect(splitImage(full, 'a', a, parts(), 'g')).toBe(full)
    // Moved since: it splits where it is now.
    const moved = {
      ...s,
      items: s.items.map((it) => (it.id === 'a' ? { ...a, x: 500 } : it)),
    }
    expect(image(splitImage(moved, 'a', a, parts(), 'g'), 'bg')?.x).toBe(500)
  })
})

describe('mergePlan: what 合并图层 draws', () => {
  const s = scene([
    picture('a'),
    textItem('t', { x: 900 }),
    shapeItem('sh', { x: 1300 }),
    lineItem('l', { x: 1700 }),
    groupItem('g'),
    shapeItem('m1', { frameId: 'g', x: 0, y: 1000 }),
    shapeItem('m2', { frameId: 'g', x: 300, y: 1000, hidden: true }),
    frameItem('f', { y: 3000 }),
    picture('w', { status: 'pending', img: undefined, x: 2000 }),
  ])

  test('pictures, texts, shapes and lines, and what the groups selected hold that shows, in stacking order', () => {
    expect(drawn(s, ['l', 'a', 't', 'sh'])).toEqual(['a', 't', 'sh', 'l'])
    expect(drawn(s, ['g', 'a'])).toEqual(['a', 'm1'])
  })

  test('not one alone, not with a frame, not with a picture still drawing', () => {
    expect(mergePlan(s, ['a'])).toBe('few')
    expect(mergePlan(s, ['g'])).toBe('few')
    expect(mergePlan(s, ['a', 'f'])).toBe('frame')
    expect(mergePlan(s, ['a', 'w'])).toBe('not-drawn')
  })
})

describe('mergeItems', () => {
  const merged = (over: Partial<ImageItem> = {}): ImageItem =>
    picture('m', { label: '合并图层', sized: true, ...over })

  test('in place of the highest of them; the others go, the rest keep their order', () => {
    const s = scene([
      shapeItem('a'),
      shapeItem('x'),
      textItem('b'),
      shapeItem('y'),
    ])
    expect(ids(mergeItems(s, plan(s, ['a', 'b']), merged()))).toEqual([
      'x',
      'm',
      'y',
    ])
  })

  test('in the frame they all were in; a group left empty goes', () => {
    const s = scene([
      frameItem('f', {
        layoutMode: 'manual',
        origin: 'user',
        w: 3000,
        h: 3000,
      }),
      shapeItem('a', { frameId: 'f' }),
      shapeItem('b', { frameId: 'f', x: 400 }),
      groupItem('g'),
      shapeItem('m1', { frameId: 'g', y: 4000 }),
      shapeItem('m2', { frameId: 'g', y: 4000, x: 300 }),
    ])
    const inFrame = mergeItems(s, plan(s, ['a', 'b']), merged())
    expect(inFrame.items.find((it) => it.id === 'm')?.frameId).toBe('f')
    const across = mergeItems(s, plan(s, ['a', 'm1', 'm2']), merged())
    expect(ids(across)).toEqual(['f', 'b', 'm'])
    expect(across.items.find((it) => it.id === 'm')?.frameId).toBeUndefined()
  })

  test('one locked, changed since or gone: nothing changes', () => {
    const s = scene([shapeItem('a'), shapeItem('b', { x: 400 })])
    const both = plan(s, ['a', 'b'])
    const locked = setLocked(s, 'b', true)
    expect(mergePlan(locked, ['a', 'b'])).toBe('locked')
    expect(mergeItems(locked, both, merged())).toBe(locked)
    const changed = { ...s, items: [s.items[0], { ...s.items[1], x: 9 }] }
    expect(mergeItems(changed, both, merged())).toBe(changed)
    const gone = { ...s, items: [s.items[0]] }
    expect(mergeItems(gone, both, merged())).toBe(gone)
  })
})
