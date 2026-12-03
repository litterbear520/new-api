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
import { type Pixels, SPLIT_LIMIT, splitPixels } from '../lib/layer-split'
import { rasterPlan } from '../lib/picture-raster'
import { CONFLICT, mergeScenes } from '../lib/project-merge'
import { emptyHistory, push, redo, undo } from '../lib/scene/history'
import { MAX_ITEMS } from '../lib/scene/layout'
import { cropped, pictureLook } from '../lib/scene/look'
import {
  moveItems,
  removeItem,
  type SplitPart,
  splitImage,
  splitProblem,
} from '../lib/scene/ops'
import { rotatedBox } from '../lib/scene/rotation'
import { settleScene } from '../lib/scene/settle'
import type { ImageItem, Scene } from '../types'
import { frameItem, picture, scene, shapeItem } from './canvas-fixture'

/*
 * 拆分图层's rules on the scene after the fourth batch's review: a turned
 * picture is split as it looks unturned and its layers turned with it
 * (A); the one count of objects is the scene's (C); in an auto frame a
 * cropped picture's layers keep the place its whole file took (D); and a
 * picture is split at its file's own pixels up to 2048 a side (E).
 */

const box = (it: { x: number; y: number; w: number; h: number } | undefined) =>
  it && [it.x, it.y, it.w, it.h].map((v) => Math.round(v))

/** 背景 over the whole picture, a subject in a corner part. */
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
    img: { id: 'f-s1', w: 100, h: 60 },
    part: { x: 0.1, y: 0.2, w: 0.25, h: 0.2 },
    cutout: true,
  },
]

describe('a turned picture (A)', () => {
  test('each layer is turned as the picture is, over the part of it that it was', () => {
    const s = scene([
      picture('a', {
        x: 100,
        y: 50,
        natural: { w: 400, h: 300 },
        rotation: 30,
      }),
    ])
    const a = image(s, 'a') as ImageItem
    const next = splitImage(s, 'a', a, parts(), 'g')
    const bg = image(next, 'bg') as ImageItem
    const s1 = image(next, 's1') as ImageItem
    // 背景 is the picture's own box, turned the same.
    expect(bg).toMatchObject({ x: 100, y: 50, w: 400, h: 300, rotation: 30 })
    expect(rotatedBox(bg)).toEqual(rotatedBox(a))
    // 主体 1's middle is where that part's middle shows on the turned picture.
    const cx = 100 + 200
    const cy = 50 + 150
    const dx = (0.1 + 0.125 - 0.5) * 400
    const dy = (0.2 + 0.1 - 0.5) * 300
    const t = (30 * Math.PI) / 180
    expect(s1.rotation).toBe(30)
    expect(s1.x + s1.w / 2).toBeCloseTo(
      cx + dx * Math.cos(t) - dy * Math.sin(t)
    )
    expect(s1.y + s1.h / 2).toBeCloseTo(
      cy + dx * Math.sin(t) + dy * Math.cos(t)
    )
    expect([s1.w, s1.h]).toEqual([100, 60])
  })

  test('what is split is the picture unturned: no clear corners, so the background is found', () => {
    // A white picture with a red block, as drawLook draws it with no turn.
    const p: Pixels = {
      width: 100,
      height: 60,
      data: new Uint8ClampedArray(100 * 60 * 4).fill(255),
    }
    for (let y = 20; y < 40; y++) {
      for (let x = 40; x < 60; x++) {
        p.data.set([220, 20, 20, 255], 4 * (y * 100 + x))
      }
    }
    const look = { ...pictureLook(picture('a', { rotation: 30 })), rotation: 0 }
    const plan = rasterPlan(look, 100, 60)
    expect([plan.width, plan.height]).toEqual([100, 60])
    const out = splitPixels(p)
    if (!out.ok) throw new Error(out.reason)
    const [back, block] = out.layers
    expect([block.x, block.y, block.pixels.width, block.pixels.height]).toEqual(
      [40, 20, 20, 20]
    )
    // 背景 is white all over: the block's place took the white around it.
    expect(
      back.pixels.data.every((v, i) => (i % 4 === 1 ? v === 255 : true))
    ).toBe(true)
  })
})

describe('as many objects as the canvas takes (C)', () => {
  const crowd = (n: number, over: Partial<ImageItem> = {}): Scene =>
    scene([
      ...Array.from({ length: n }, (_, i) =>
        shapeItem(`o${i}`, { x: 5000 + i })
      ),
      picture('a', { natural: { w: 400, h: 300 }, ...over }),
    ])

  test('999 objects and a picture split in two: 1000, it splits', () => {
    const s = crowd(MAX_ITEMS - 2)
    expect(s.items).toHaveLength(MAX_ITEMS - 1)
    const a = image(s, 'a') as ImageItem
    expect(splitProblem(s, 'a', a, 2)).toBeNull()
    expect(splitImage(s, 'a', a, parts(), 'g').items).toHaveLength(MAX_ITEMS)
  })

  test('one layer more than there is room for: nothing changes, and it says why', () => {
    const s = crowd(MAX_ITEMS - 2)
    const a = image(s, 'a') as ImageItem
    const three = [...parts(), { ...parts()[1], id: 's2' }]
    expect(splitProblem(s, 'a', a, 3)).toBe('full')
    expect(splitImage(s, 'a', a, three, 'g')).toBe(s)
  })

  test('in an auto frame the group the layers go into counts too', () => {
    const s = scene([
      ...Array.from({ length: MAX_ITEMS - 3 }, (_, i) =>
        shapeItem(`o${i}`, { x: 9000 + i })
      ),
      frameItem('f'),
      picture('a', { frameId: 'f', natural: { w: 400, h: 300 } }),
    ])
    const a = image(s, 'a') as ImageItem
    expect(s.items).toHaveLength(MAX_ITEMS - 1)
    expect(splitProblem(s, 'a', a, 2)).toBe('full')
    expect(splitProblem(s, 'a', a, 1)).toBeNull()
  })

  test('hidden, locked or changed since: why it does not split', () => {
    const s = crowd(0)
    const a = image(s, 'a') as ImageItem
    const swap = (over: Partial<ImageItem>): Scene => ({
      ...s,
      items: s.items.map((it) => (it.id === 'a' ? { ...a, ...over } : it)),
    })
    expect(splitProblem(swap({ hidden: true }), 'a', a, 2)).toBe('hidden')
    expect(
      splitImage(swap({ hidden: true }), 'a', a, parts(), 'g').items
    ).toHaveLength(1)
    expect(splitProblem(swap({ locked: true }), 'a', a, 2)).toBe('locked')
    expect(splitProblem(swap({ flipX: true }), 'a', a, 2)).toBe('changed')
    expect(
      splitProblem(swap({ img: { id: 'other', w: 1, h: 1 } }), 'a', a, 2)
    ).toBe('changed')
    expect(splitProblem(s, 'gone', a, 2)).toBe('changed')
  })
})

describe('a cropped picture in an auto frame (D)', () => {
  /** p1, a and p2 in a set; a cropped to the middle half of its width. */
  function set(over: Partial<ImageItem> = {}): Scene {
    const s = scene([
      frameItem('f'),
      picture('p1', { frameId: 'f', natural: { w: 400, h: 300 }, w: 400 }),
      picture('a', {
        frameId: 'f',
        natural: { w: 400, h: 300 },
        w: 400,
        ...over,
      }),
      picture('p2', { frameId: 'f', natural: { w: 400, h: 300 }, w: 400 }),
    ])
    return settleScene({
      ...s,
      items: s.items.map((it) =>
        it.id === 'a'
          ? {
              ...(it as ImageItem),
              ...cropped(it as ImageItem, { x: 0.25, y: 0, w: 0.5, h: 1 }),
            }
          : it
      ),
    })
  }

  test.each([
    ['upright', {}],
    ['mirrored', { flipX: true }],
    ['turned', { rotation: 30 }],
  ])(
    '%s: the layers stand where it showed, and nothing else in the frame moves',
    (_, over) => {
      const s = set(over)
      const a = image(s, 'a') as ImageItem
      // The layers' files as big as their parts of the 200 × 300 crop.
      const cut: SplitPart[] = [
        { ...parts()[0], img: { id: 'f-bg', w: 200, h: 300 } },
        {
          ...parts()[1],
          img: { id: 'f-s1', w: 100, h: 150 },
          part: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 },
        },
      ]
      const next = settleScene(splitImage(s, 'a', a, cut, 'g'))
      expect(box(image(next, 'bg'))).toEqual(box(a))
      expect(box(image(next, 'p1'))).toEqual(box(image(s, 'p1')))
      expect(box(image(next, 'p2'))).toEqual(box(image(s, 'p2')))
      expect(box(next.items.find((it) => it.id === 'f'))).toEqual(
        box(s.items.find((it) => it.id === 'f'))
      )
      // Settled again (a reload, another tab), nothing moves.
      expect(settleScene(next)).toBe(next)
    }
  )

  test('an uncropped picture’s place is its background’s whole box', () => {
    const s = scene([
      frameItem('f'),
      picture('a', { frameId: 'f', natural: { w: 400, h: 300 }, w: 400 }),
    ])
    const a = image(s, 'a') as ImageItem
    const g = splitImage(s, 'a', a, parts(), 'g').items.find(
      (it) => it.id === 'g'
    )
    expect(g).toMatchObject({
      kind: 'group',
      slot: { id: 'bg', x: 0, y: 0, w: 1, h: 1 },
    })
  })
})

describe('layers moved apart in an auto frame (F)', () => {
  /** p1, a and p2 in a set, a split into 背景, 主体 1 and 主体 2 (group g). */
  function layered(look: 'upright' | 'cropped' | 'turned'): Scene {
    const pic = (id: string) =>
      picture(id, {
        frameId: 'f',
        natural: { w: 400, h: 300 },
        w: 400,
        ...(look === 'turned' && id === 'a' ? { rotation: 30 } : {}),
      })
    let s = scene([frameItem('f'), pic('p1'), pic('a'), pic('p2')])
    if (look === 'cropped') {
      s = settleScene({
        ...s,
        items: s.items.map((it) =>
          it.id === 'a'
            ? {
                ...(it as ImageItem),
                ...cropped(it as ImageItem, { x: 0.25, y: 0, w: 0.5, h: 1 }),
              }
            : it
        ),
      })
    }
    const two: SplitPart[] = [
      ...parts(),
      {
        id: 's2',
        label: '主体 2',
        img: { id: 'f-s2', w: 80, h: 90 },
        part: { x: 0.6, y: 0.5, w: 0.2, h: 0.3 },
        cutout: true,
      },
    ]
    return settleScene(splitImage(s, 'a', image(s, 'a') as ImageItem, two, 'g'))
  }
  const boxOf = (s: Scene, id: string) => {
    const it = s.items.find((x) => x.id === id)
    return it && { x: it.x, y: it.y, w: it.w, h: it.h }
  }
  /** What must not move when a subject does. */
  const still = ['bg', 's2', 'p1', 'p2', 'f']
  /** A subject dragged as the canvas commits it (lib/canvas/drag.ts 'move'). */
  const drag = (s: Scene, id: string, dx: number, dy: number) =>
    settleScene(moveItems(s, [id], dx, dy))

  test.each([
    ['upright', 260, 40],
    ['cropped', 260, 40],
    ['turned', 260, 40],
    ['upright', -900, -700],
    ['cropped', 3000, 2000],
    ['turned', -900, 500],
  ] as const)(
    '%s, a subject dragged %d, %d: it follows exactly, nothing else moves, the frame keeps its size',
    (look, dx, dy) => {
      const s = layered(look)
      const next = drag(s, 's1', dx, dy)
      const was = boxOf(s, 's1')
      const now = boxOf(next, 's1')
      expect(now?.x).toBeCloseTo((was?.x ?? 0) + dx, 6)
      expect(now?.y).toBeCloseTo((was?.y ?? 0) + dy, 6)
      expect(image(next, 's1')?.frameId).toBe('g')
      for (const id of still) expect(boxOf(next, id), id).toEqual(boxOf(s, id))
      // Settled again (a reload, another tab): nothing moves.
      expect(settleScene(next)).toBe(next)
      // And again from where it is: still exactly with the pointer.
      const more = drag(next, 's1', 50, 30)
      expect(boxOf(more, 's1')?.x).toBeCloseTo((now?.x ?? 0) + 50, 6)
      for (const id of still) expect(boxOf(more, id), id).toEqual(boxOf(s, id))
    }
  )

  test('the frame laid out again (a picture before it removed): the layers move together, as they are', () => {
    const s = drag(layered('cropped'), 's1', 260, 40)
    const next = settleScene(removeItem(s, 'p1'))
    const shift = (boxOf(next, 'bg')?.x ?? 0) - (boxOf(s, 'bg')?.x ?? 0)
    expect(shift).toBeCloseTo(-432, 6)
    for (const id of ['s1', 's2']) {
      expect(boxOf(next, id)?.x).toBeCloseTo((boxOf(s, id)?.x ?? 0) + shift, 6)
      expect(boxOf(next, id)?.y).toBeCloseTo(boxOf(s, id)?.y ?? 0, 6)
    }
    expect(settleScene(next)).toBe(next)
  })

  test('undone and redone, the subject goes back and comes again; nothing else moves', () => {
    const s = layered('turned')
    const next = drag(s, 's1', 260, 40)
    const h = push(emptyHistory, {
      before: s,
      after: next,
      selBefore: ['s1'],
      selAfter: ['s1'],
    })
    const back = undo(h, next)
    if (!back) throw new Error('no undo')
    for (const id of ['s1', ...still]) {
      expect(boxOf(back.scene, id), id).toEqual(boxOf(s, id))
    }
    const again = redo(back.history, back.scene)
    if (!again) throw new Error('no redo')
    for (const id of ['s1', ...still]) {
      expect(boxOf(again.scene, id), id).toEqual(boxOf(next, id))
    }
  })

  test('two tabs each drag a subject: both stay where they were dragged', () => {
    const s = layered('cropped')
    const mine = drag(s, 's1', -600, 80)
    const theirs = drag(s, 's2', 500, 300)
    const merged = mergeScenes(s, mine, theirs)
    if (merged === CONFLICT) throw new Error('conflict')
    expect(boxOf(merged, 's1')).toEqual(boxOf(mine, 's1'))
    expect(boxOf(merged, 's2')).toEqual(boxOf(theirs, 's2'))
    for (const id of ['bg', 'p1', 'p2', 'f']) {
      expect(boxOf(merged, id), id).toEqual(boxOf(s, id))
    }
  })

  test('the background stays where it keeps the place: dragging it changes nothing', () => {
    const s = drag(layered('upright'), 's1', 260, 40)
    expect(drag(s, 'bg', 120, 60)).toBe(s)
  })

  test('the background deleted: the group is laid out by its box again, nothing breaks', () => {
    const s = drag(layered('turned'), 's1', 260, 40)
    const next = settleScene(removeItem(s, 'bg'))
    const g = next.items.find((it) => it.id === 'g')
    expect(g?.kind).toBe('group')
    expect(image(next, 's1')?.frameId).toBe('g')
    expect(settleScene(next)).toBe(next)
    // Layers still move, and the frame holds them in a row again.
    const moved = drag(next, 's2', 40, 0)
    expect(settleScene(moved)).toBe(moved)
    expect(boxOf(moved, 'p1')).toEqual(boxOf(s, 'p1'))
  })
})

describe('at the file’s own pixels (E)', () => {
  test('a 2048 × 2048 picture is drawn whole to be split, not made smaller', () => {
    const it = picture('a', { natural: { w: 2048, h: 2048 } })
    const plan = rasterPlan(
      { ...pictureLook(it), rotation: 0 },
      2048,
      2048,
      SPLIT_LIMIT
    )
    expect([plan.width, plan.height, plan.scale]).toEqual([2048, 2048, 1])
  })

  test('2048 × 2048 with three subjects splits, laid back the same; how long it takes', () => {
    const n = 2048
    const p: Pixels = {
      width: n,
      height: n,
      data: new Uint8ClampedArray(n * n * 4).fill(255),
    }
    const block = (x0: number, y0: number, s: number, rgb: number[]) => {
      for (let y = y0; y < y0 + s; y++) {
        for (let x = x0; x < x0 + s; x++) {
          p.data.set([...rgb, 255], 4 * (y * n + x))
        }
      }
    }
    block(200, 200, 400, [200, 30, 30])
    block(1000, 300, 600, [30, 30, 200])
    block(500, 1300, 500, [30, 160, 30])
    const start = performance.now()
    const out = splitPixels(p)
    const ms = performance.now() - start
    // oxlint-disable-next-line no-console -- the time goes into the batch's report
    console.log(`split 2048 × 2048, 3 subjects: ${Math.round(ms)} ms`)
    if (!out.ok) throw new Error(out.reason)
    expect(out.layers).toHaveLength(4)
    // Laid back over each other: the picture, pixel for pixel.
    const back = new Uint8ClampedArray(out.layers[0].pixels.data)
    for (const l of out.layers.slice(1)) {
      for (let y = 0; y < l.pixels.height; y++) {
        for (let x = 0; x < l.pixels.width; x++) {
          const from = 4 * (y * l.pixels.width + x)
          if (!l.pixels.data[from + 3]) continue
          back.set(
            l.pixels.data.subarray(from, from + 4),
            4 * ((l.y + y) * n + l.x + x)
          )
        }
      }
    }
    expect(back.every((v, i) => v === p.data[i])).toBe(true)
  })
})
