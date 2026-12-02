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

import {
  addFrame,
  appendImages,
  deleteImage,
  frame as frameOf,
  image,
  type NewImage,
  updateImage,
} from '../lib/canvas-model'
import {
  type Applied,
  type Burst,
  type History,
  emptyHistory,
  push,
  redo,
  undo,
} from '../lib/scene/history'
import { layoutFrame } from '../lib/scene/layout'
import { adjustItem, moveItems } from '../lib/scene/ops'
import type { FrameItem, GroupItem, ImageItem, Item, Scene } from '../types'

/*
 * 撤销 and 重做 on the canvas scene while the drawing engine writes into it
 * too. The pictures are sized 100 wide, as settled scenes hold them.
 */

const pic = (id: string, patch: Partial<ImageItem> = {}): ImageItem => ({
  id,
  kind: 'image',
  label: id,
  natural: { w: 1024, h: 1024 },
  sized: true,
  x: 0,
  y: 0,
  w: 100,
  h: 100,
  status: 'ready',
  img: { id: `img-${id}`, w: 800, h: 800 },
  meta: {},
  ...patch,
})

const drawing = (id: string, patch: Partial<ImageItem> = {}): ImageItem => ({
  id,
  kind: 'image',
  label: id,
  natural: { w: 1024, h: 1024 },
  sized: true,
  x: 0,
  y: 0,
  w: 100,
  h: 100,
  status: 'pending',
  meta: { model: 'image-model' },
  ...patch,
})

/** What the engine writes when a picture finishes. */
const finished = (item: Item): ImageItem => ({
  ...(item as ImageItem),
  status: 'ready',
  img: { id: 'img-new', w: 600, h: 900 },
  natural: { w: 600, h: 900 },
  h: 150,
  meta: { model: 'image-model', cost: 0.04, secs: 12 },
})

const scene = (...items: Item[]): Scene => ({ v: 2, background: null, items })

/** `s` with object `id` changed; every other object stays the same object. */
const change = (s: Scene, id: string, patch: Partial<Item>): Scene => ({
  ...s,
  items: s.items.map((i) => (i.id === id ? ({ ...i, ...patch } as Item) : i)),
})

const without = (s: Scene, id: string): Scene => ({
  ...s,
  items: s.items.filter((i) => i.id !== id),
})

const withItem = (s: Scene, item: Item): Scene => ({
  ...s,
  items: [...s.items, item],
})

const ids = (s: Scene) => s.items.map((i) => i.id)
const get = (s: Scene, id: string) => s.items.find((i) => i.id === id)

/** The user's edit from `before` to `after`. */
const commit = (h: History, before: Scene, after: Scene, burst?: Burst) =>
  push(h, { before, after, selBefore: [], selAfter: [] }, burst)

function must(r: Applied | null): Applied {
  expect(r).not.toBeNull()
  return r as Applied
}

describe('undo and redo', () => {
  test('give back the very scenes and selections of the step', () => {
    const s0 = scene(pic('a'), pic('b'))
    const s1 = change(s0, 'a', { x: 50 })
    const h = push(emptyHistory, {
      before: s0,
      after: s1,
      selBefore: ['b'],
      selAfter: ['a'],
    })
    const u = must(undo(h, s1))
    expect(u.scene).toBe(s0)
    expect(u.selection).toEqual(['b'])
    expect(u.conflicts).toEqual([])
    const r = must(redo(u.history, u.scene))
    expect(r.scene).toBe(s1)
    expect(r.selection).toEqual(['a'])
    expect(redo(r.history, r.scene)).toBeNull()
  })

  test('keep the objects themselves when the engine added one in between', () => {
    const s0 = scene(pic('a'), pic('b'))
    const s1 = change(s0, 'a', { x: 50 })
    const now = withItem(s1, drawing('n'))
    const u = must(undo(commit(emptyHistory, s0, s1), now))
    expect(u.scene.items).toHaveLength(3)
    expect(u.scene.items[0]).toBe(s0.items[0])
    expect(u.scene.items[1]).toBe(s0.items[1])
    expect(u.scene.items[2]).toBe(now.items[2])
    const r = must(redo(u.history, u.scene))
    expect(r.scene.items[0]).toBe(s1.items[0])
    expect(r.scene.items[2]).toBe(now.items[2])
  })

  test('keep the last 60 steps', () => {
    let s = scene(pic('a'))
    let h = emptyHistory
    for (let x = 1; x <= 61; x++) {
      const next = change(s, 'a', { x })
      h = commit(h, s, next)
      s = next
    }
    let steps = 0
    for (let u = undo(h, s); u; u = undo(h, s)) {
      h = u.history
      s = u.scene
      steps++
    }
    expect(steps).toBe(60)
    // The first step, from 0 to 1, was dropped.
    expect(get(s, 'a')?.x).toBe(1)
  })

  test('a camera or selection change alone is no step', () => {
    const s0 = scene(pic('a'))
    const s1 = change(s0, 'a', { x: 50 })
    let h = commit(emptyHistory, s0, s1)
    h = push(h, { before: s1, after: s1, selBefore: [], selAfter: ['a'] })
    const u = must(undo(h, s1))
    expect(u.scene).toBe(s0)
    expect(undo(u.history, u.scene)).toBeNull()
  })

  test('a new edit after an undo clears what could be redone', () => {
    const s0 = scene(pic('a'), pic('b'))
    const s1 = change(s0, 'a', { x: 50 })
    const u = must(undo(commit(emptyHistory, s0, s1), s1))
    const s2 = change(u.scene, 'b', { y: 20 })
    const h = commit(u.history, u.scene, s2)
    expect(redo(h, s2)).toBeNull()
    expect(must(undo(h, s2)).scene).toBe(s0)
  })
})

describe('undo keeps what the engine wrote', () => {
  test('a move undone: the object goes back, a picture added since stays', () => {
    const s0 = scene(pic('a'))
    const s1 = change(s0, 'a', { x: 300, y: 200 })
    const now = withItem(s1, drawing('b'))
    const u = must(undo(commit(emptyHistory, s0, s1), now))
    expect(ids(u.scene)).toEqual(['a', 'b'])
    expect(get(u.scene, 'a')).toMatchObject({ x: 0, y: 0 })
    expect(get(u.scene, 'b')).toBe(now.items[1])
    expect(u.conflicts).toEqual([])
  })

  test('a move undone after the picture finished: the place goes back, the picture stays finished', () => {
    const s0 = scene(drawing('a'))
    const s1 = change(s0, 'a', { x: 300 })
    const now = { ...s1, items: [finished(s1.items[0])] }
    const u = must(undo(commit(emptyHistory, s0, s1), now))
    expect(get(u.scene, 'a')).toEqual({
      ...finished(s0.items[0]),
      x: 0,
    })
    expect(u.conflicts).toEqual([])
  })

  test('a picture deleted while drawing comes back finished, where it was in the stack', () => {
    const s0 = scene(pic('a'), drawing('x'), pic('b'))
    const s1 = without(s0, 'x')
    const h = commit(emptyHistory, s0, s1)
    // The engine adds a picture; x finishes where only the caller sees it.
    const now = withItem(s1, drawing('n'))
    const done = finished(get(s0, 'x') as Item)
    const caughtUp = (item: Item) => (item.id === 'x' ? done : item)
    const u = must(undo(h, now, caughtUp))
    expect(ids(u.scene)).toEqual(['a', 'x', 'b', 'n'])
    expect(get(u.scene, 'x')).toBe(done)
    // Without the caller's word it comes back as it was deleted.
    expect(get(must(undo(h, now)).scene, 'x')).toMatchObject({
      status: 'pending',
    })
  })

  test('redoing a delete removes the picture even when it finished since', () => {
    const s0 = scene(pic('a'), drawing('x'))
    const s1 = without(s0, 'x')
    const u = must(undo(commit(emptyHistory, s0, s1), s1))
    const now = change(u.scene, 'x', finished(get(u.scene, 'x') as Item))
    const r = must(redo(u.history, now))
    expect(ids(r.scene)).toEqual(['a'])
    expect(r.conflicts).toEqual([])
  })
})

describe('changes made since the step', () => {
  test('a field changed since to a third value keeps it and is reported; the rest is undone', () => {
    const s0 = scene(pic('a'), pic('b'))
    const s1 = change(change(s0, 'a', { x: 100, y: 100 }), 'b', { x: 50 })
    const now = change(s1, 'a', { x: 400 })
    const u = must(undo(commit(emptyHistory, s0, s1), now))
    expect(get(u.scene, 'a')).toMatchObject({ x: 400, y: 0 })
    expect(get(u.scene, 'b')?.x).toBe(0)
    expect(u.conflicts).toEqual([{ id: 'a', field: 'x' }])
  })

  test('a field changed since back to the step’s old value is no conflict', () => {
    const s0 = scene(pic('a'))
    const s1 = change(s0, 'a', { x: 100 })
    const now = change(s1, 'a', { x: 0 })
    const u = must(undo(commit(emptyHistory, s0, s1), now))
    expect(get(u.scene, 'a')?.x).toBe(0)
    expect(u.conflicts).toEqual([])
  })

  test('the background goes back unless it was changed since', () => {
    const s0 = scene(pic('a'))
    const s1 = { ...s0, background: '#191919' }
    const h = commit(emptyHistory, s0, s1)
    expect(must(undo(h, s1)).scene.background).toBeNull()
    const u = must(undo(h, { ...s1, background: '#ffffff' }))
    expect(u.scene.background).toBe('#ffffff')
    expect(u.conflicts).toEqual([{ id: null, field: 'background' }])
  })
})

describe('structure', () => {
  const frame: FrameItem = {
    id: 'f',
    kind: 'frame',
    origin: 'user',
    x: 0,
    y: 0,
    w: 900,
    h: 300,
  }
  const group: GroupItem = {
    id: 'g',
    kind: 'group',
    frameId: 'f',
    x: 0,
    y: 0,
    w: 200,
    h: 100,
  }
  const s0 = scene(
    frame,
    pic('a', { frameId: 'f' }),
    pic('b', { frameId: 'f', x: 100 }),
    pic('c', { frameId: 'f' })
  )
  // Grouping a and b: the group goes in below a, and owns both.
  const grouped = change(change(s0, 'a', { frameId: 'g' }), 'b', {
    frameId: 'g',
  })
  const s1 = { ...grouped, items: [frame, group, ...grouped.items.slice(1)] }

  test('undoing a new group takes it away and gives its objects their frame back', () => {
    const h = commit(emptyHistory, s0, s1)
    const now = change(s1, 'c', { status: 'failed' })
    const u = must(undo(h, now))
    expect(ids(u.scene)).toEqual(['f', 'a', 'b', 'c'])
    expect(u.scene.items.map((i) => i.frameId)).toEqual([
      undefined,
      'f',
      'f',
      'f',
    ])
    expect(get(u.scene, 'c')).toBe(now.items[4])
    expect(must(redo(u.history, u.scene)).scene.items[1]).toBe(group)
  })

  test('a picture the engine put in the group meanwhile moves to the frame around it', () => {
    const now = withItem(s1, drawing('n', { frameId: 'g' }))
    const u = must(undo(commit(emptyHistory, s0, s1), now))
    expect(ids(u.scene)).toEqual(['f', 'a', 'b', 'c', 'n'])
    expect(get(u.scene, 'n')?.frameId).toBe('f')
  })

  test('undoing a change of stacking order puts it back; pictures added since stay on top', () => {
    const t0 = scene(pic('a'), pic('b'), pic('c'))
    const [a, b, c] = t0.items
    const t1 = scene(b, c, a)
    const now = withItem(t1, drawing('n'))
    const u = must(undo(commit(emptyHistory, t0, t1), now))
    expect(ids(u.scene)).toEqual(['a', 'b', 'c', 'n'])
    expect(ids(must(redo(u.history, u.scene)).scene)).toEqual([
      'b',
      'c',
      'a',
      'n',
    ])
  })

  test('a stacking order changed since stays and is reported', () => {
    const t0 = scene(pic('a'), pic('b'), pic('c'))
    const [a, b, c] = t0.items
    const t1 = scene(b, c, a)
    const now = scene(c, b, a)
    const u = must(undo(commit(emptyHistory, t0, t1), now))
    expect(ids(u.scene)).toEqual(['c', 'b', 'a'])
    expect(u.conflicts).toEqual([{ id: null, field: 'order' }])
  })
})

describe('commits that make one step', () => {
  const nudge = (at: number): Burst => ({
    op: 'nudge',
    ids: ['a'],
    at,
    within: 500,
  })
  const right = (s: Scene) => change(s, 'a', { x: (get(s, 'a')?.x ?? 0) + 10 })

  test('arrow-key nudges close together undo as one step', () => {
    const s0 = scene(pic('a'), pic('b'))
    let s = s0
    let h = emptyHistory
    for (const at of [0, 300, 600, 900]) {
      const next = right(s)
      h = commit(h, s, next, nudge(at))
      s = next
    }
    expect(get(s, 'a')?.x).toBe(40)
    const u = must(undo(h, s))
    expect(u.scene).toBe(s0)
    expect(undo(u.history, u.scene)).toBeNull()
    expect(get(must(redo(u.history, u.scene)).scene, 'a')?.x).toBe(40)
  })

  test.each<[string, Burst | undefined]>([
    ['a pause', nudge(501)],
    ['another op', { ...nudge(100), op: 'resize' }],
    ['other objects', { ...nudge(100), ids: ['a', 'b'] }],
    ['a commit without a burst', undefined],
  ])('%s starts a new step', (_, second) => {
    const s0 = scene(pic('a'), pic('b'))
    const s1 = right(s0)
    const s2 = right(s1)
    const h = commit(commit(emptyHistory, s0, s1, nudge(0)), s1, s2, second)
    expect(must(undo(h, s2)).scene).toBe(s1)
  })

  test('an undo in between starts a new step', () => {
    const s0 = scene(pic('a'), pic('b'))
    const s1 = change(s0, 'b', { y: 20 })
    const s2 = right(s1)
    const h = commit(commit(emptyHistory, s0, s1), s1, s2, nudge(0))
    const u = must(undo(h, s2))
    expect(u.scene).toBe(s1)
    const s3 = right(u.scene)
    const h2 = commit(u.history, u.scene, s3, nudge(100))
    expect(must(undo(h2, s3)).scene).toBe(s1)
  })

  test('an engine write in between starts a new step, so undo keeps it', () => {
    const s0 = scene(pic('a'), pic('b'))
    const s1 = right(s0)
    const engine = withItem(s1, drawing('n'))
    const s2 = right(engine)
    const h = commit(
      commit(emptyHistory, s0, s1, nudge(0)),
      engine,
      s2,
      nudge(100)
    )
    const u = must(undo(h, s2))
    expect(get(u.scene, 'a')?.x).toBe(10)
    expect(ids(u.scene)).toEqual(['a', 'b', 'n'])
    const back = must(undo(u.history, u.scene)).scene
    expect(get(back, 'a')?.x).toBe(0)
    expect(ids(back)).toEqual(['a', 'b', 'n'])
  })
})

/*
 * The engine changes what other fields decide (a picture's box when it
 * arrives at another size, where its frame puts things). Undo takes back
 * only what the step chose and works those out again.
 */
describe('undo while pictures arrive and frames lay out', () => {
  const ready = (id: string, w = 800, h = 800): NewImage => ({
    id,
    status: 'ready',
    img: { id: `img-${id}`, w, h },
    natural: { w, h },
    label: id,
    meta: {},
  })
  const waiting = (id: string, w = 1024, h = 1024): NewImage => ({
    id,
    status: 'pending',
    natural: { w, h },
    label: id,
    meta: {},
  })
  const arrives = (s: Scene, id: string, w: number, h: number) =>
    updateImage(s, id, (it) => ({
      ...it,
      status: 'ready',
      img: { id: `img-${id}`, w, h },
      natural: { w, h },
    }))
  const blank = (): Scene => ({ v: 2, background: null, items: [] })
  const set = (...pictures: NewImage[]) =>
    addFrame(
      blank(),
      { id: 'f1', title: '主图', subtitle: '3 · 淘宝' },
      pictures
    )
  /** The frame lays out its pictures as every operation leaves it. */
  const laidOut = (s: Scene) => {
    const f = frameOf(s, 'f1') as FrameItem
    const kids = s.items.filter((it) => it.frameId === 'f1')
    const laid = layoutFrame(f, kids)
    return laid.frame === f && laid.children.every((c, i) => c === kids[i])
  }
  const ratio = (s: Scene, id: string) => {
    const it = image(s, id) as ImageItem
    return it.w / it.h
  }

  test('a picture deleted, one added to its frame since, undo: both laid out', () => {
    const s0 = set(ready('a'), ready('b'), ready('c'))
    const s1 = deleteImage(s0, 'a')
    const s2 = appendImages(s1, 'f1', [waiting('d', 800, 800)])
    const u = must(undo(commit(emptyHistory, s0, s1), s2))
    expect(ids(u.scene)).toEqual(['f1', 'a', 'b', 'c', 'd'])
    expect(laidOut(u.scene)).toBe(true)
    expect(frameOf(u.scene, 'f1')?.subtitle).toBe('4 · 淘宝')
    expect(u.conflicts).toEqual([])
  })

  test('a frame moved, a picture in it arrives at another size, undo: the frame goes back laid out', () => {
    const s0 = set(waiting('a'), ready('b'), ready('c'))
    const s1 = moveItems(s0, 'f1', 5000, 0)
    const s2 = arrives(s1, 'a', 1536, 1024)
    const u = must(undo(commit(emptyHistory, s0, s1), s2))
    expect(frameOf(u.scene, 'f1')).toMatchObject({ x: s0.items[0].x })
    expect(image(u.scene, 'a')).toMatchObject({
      status: 'ready',
      w: 1200,
      h: 800,
    })
    expect(laidOut(u.scene)).toBe(true)
    expect(u.conflicts).toEqual([])
  })

  test('a waiting picture scaled, it arrives at another shape, undo: the picture’s own shape', () => {
    const s0 = addFrame(blank(), { id: 'f1', title: 't' }, [waiting('a')])
    const free = adjustItem(s0, 'a', { x: 9000, y: 0 })
    const s1 = adjustItem(free, 'a', { w: 500, h: 500 })
    expect(image(s1, 'a')?.sized).toBe(true)
    const s2 = arrives(s1, 'a', 1536, 1024)
    expect(image(s2, 'a')).toMatchObject({ w: 500, h: 500 / 1.5 })
    const u = must(undo(commit(emptyHistory, free, s1), s2))
    expect(image(u.scene, 'a')).toMatchObject({
      w: 1200,
      h: 800,
      status: 'ready',
    })
    expect(image(u.scene, 'a')?.sized).toBeUndefined()
    expect(u.conflicts).toEqual([])
    // As if the picture had arrived without the scaling.
    expect(image(u.scene, 'a')).toEqual(
      image(arrives(free, 'a', 1536, 1024), 'a')
    )
  })

  test('a scale undone after a portrait picture arrived keeps the portrait', () => {
    const s0 = addFrame(blank(), { id: 'f1', title: 't' }, [waiting('a')])
    const free = adjustItem(s0, 'a', { x: 9000, y: 0 })
    const s1 = adjustItem(free, 'a', { w: 512, h: 512, sized: true })
    const s2 = arrives(s1, 'a', 1024, 1536)
    const u = must(undo(commit(emptyHistory, free, s1), s2))
    expect(ratio(u.scene, 'a')).toBeCloseTo(1024 / 1536, 9)
    // And redone: the user's width again, the picture's shape.
    const r = must(redo(u.history, u.scene))
    expect(image(r.scene, 'a')).toMatchObject({ w: 512, sized: true })
    expect(ratio(r.scene, 'a')).toBeCloseTo(1024 / 1536, 9)
  })
})
