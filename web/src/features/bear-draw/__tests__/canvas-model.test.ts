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
  dropImages,
  frame,
  frames,
  frameTitle,
  image,
  images,
  imagesIn,
  type NewImage,
  resizeImage,
  updateImage,
} from '../lib/canvas-model'
import { placeBelowAll } from '../lib/canvas/place-below'
import { sceneFromLegacy } from '../lib/scene/migrate'
import { settleScene } from '../lib/scene/settle'
import type {
  CanvasGroup,
  CanvasNode,
  ImageItem,
  Scene,
  TextItem,
} from '../types'
import { liveCanvas } from './live-canvas.fixture'

const node = (id: string, over: Partial<CanvasNode> = {}): CanvasNode => ({
  id,
  groupId: 'f1',
  status: 'ready',
  img: { id: `img-${id}`, w: 800, h: 800 },
  w: 800,
  h: 800,
  label: id,
  meta: {},
  ...over,
})

const set = (id: string, children: string[], x = 0, y = 0): CanvasGroup => ({
  id,
  title: `title ${id}`,
  subtitle: `${children.length} · 淘宝`,
  x,
  y,
  children,
})

/** Frame f1 at 0, 0 with a and b (800 × 800) side by side, and a free picture. */
const sample = () =>
  sceneFromLegacy(
    [set('f1', ['a', 'b'])],
    [node('a'), node('b'), node('free', { groupId: null, x: 0, y: 2000 })]
  )

const note: TextItem = {
  id: 't1',
  kind: 'text',
  x: 0,
  y: -500,
  w: 100,
  h: 40,
  text: '备注',
  size: 32,
  color: '#000',
}

const fresh = (id: string, w = 800, h = 800): NewImage => ({
  id,
  status: 'pending',
  natural: { w, h },
  label: id,
  meta: {},
})

/** The scene frozen all the way down: a change that writes into it throws. */
function frozen<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const v of Object.values(value)) frozen(v)
    Object.freeze(value)
  }
  return value
}

const box = (scene: Scene, id: string) => {
  const it = scene.items.find((x) => x.id === id)
  return it && { x: it.x, y: it.y, w: it.w, h: it.h }
}
const ids = (list: readonly { id: string }[]) => list.map((it) => it.id)

describe('reading the canvas', () => {
  const scene = frozen({ ...sample(), items: [...sample().items, note] })

  test('pictures in stacking order, without frames or other objects', () => {
    expect(ids(images(scene))).toEqual(['a', 'b', 'free'])
  })

  test('a picture or a frame by id; another kind is neither', () => {
    expect(image(scene, 'b')?.label).toBe('b')
    expect(image(scene, 'f1')).toBeUndefined()
    expect(image(scene, 't1')).toBeUndefined()
    expect(image(scene, 'nope')).toBeUndefined()
    expect(frame(scene, 'f1')?.title).toBe('title f1')
    expect(frame(scene, 'a')).toBeUndefined()
    expect(frame(scene, undefined)).toBeUndefined()
    expect(ids(frames(scene))).toEqual(['f1'])
  })

  test("a frame's pictures in its order, and the title a picture sits under", () => {
    expect(ids(imagesIn(scene, 'f1'))).toEqual(['a', 'b'])
    expect(imagesIn(scene, 'nope')).toEqual([])
    const [a, , free] = images(scene)
    expect(frameTitle(scene, a)).toBe('title f1')
    expect(frameTitle(scene, free)).toBeUndefined()
  })
})

describe('changing a picture', () => {
  test('a status change replaces only that picture', () => {
    const scene = frozen(sample())
    const next = updateImage(scene, 'b', (it) => ({ ...it, status: 'failed' }))
    expect(image(next, 'b')?.status).toBe('failed')
    expect(next.items.filter((it, i) => it !== scene.items[i])).toEqual([
      image(next, 'b'),
    ])
  })

  test('no change, or no such picture: the same scene comes back', () => {
    const scene = frozen(sample())
    expect(updateImage(scene, 'b', (it) => it)).toBe(scene)
    expect(updateImage(scene, 'nope', (it) => ({ ...it, label: 'x' }))).toBe(
      scene
    )
    expect(updateImage(scene, 'f1', (it) => ({ ...it, label: 'x' }))).toBe(
      scene
    )
  })

  test('a picture that arrives at another size: its box follows, and its frame makes room', () => {
    const scene = frozen(sample())
    const next = updateImage(scene, 'a', (it) => ({
      ...it,
      natural: { w: 2048, h: 1024 },
    }))
    // As wide as the picture up to 1200, in the picture's shape.
    expect(box(next, 'a')).toEqual({ x: 40, y: 40, w: 1200, h: 600 })
    expect(box(next, 'b')).toEqual({ x: 40 + 1200 + 32, y: 40, w: 800, h: 800 })
    expect(box(next, 'f1')).toEqual({ x: 0, y: 0, w: 2112, h: 880 })
    expect(next.items.at(-1)).toBe(scene.items.at(-1))
  })

  test('a picture the user sized keeps its width and takes the new shape', () => {
    const scene = frozen(
      sceneFromLegacy([set('f1', ['a'])], [node('a', { dw: 400 })])
    )
    expect(box(scene, 'a')).toMatchObject({ w: 400, h: 400 })
    const next = updateImage(scene, 'a', (it) => ({
      ...it,
      natural: { w: 600, h: 900 },
    }))
    expect(image(next, 'a')).toMatchObject({ sized: true, w: 400, h: 600 })
    expect(box(next, 'f1')).toEqual({ x: 0, y: 0, w: 480, h: 680 })
  })

  const sizes: Array<
    [string, number, number, number | undefined, number, number]
  > = [
    ['not sized, smaller than 1200', 1024, 1024, undefined, 600, 900],
    ['not sized, wider than 1200', 1024, 1024, undefined, 3000, 1000],
    ['sized by the user', 1024, 1024, 500, 600, 900],
    ['sized, from a missing size', 0, 0, 300, 2048, 1024],
  ]
  test.each(sizes)(
    'a new picture size gives the box the old canvas gave it: %s',
    (_name, w, h, dw, nw, nh) => {
      const live = liveCanvas({
        images: [{ id: 'a', w, h, dw, x: 0, y: 0 }],
      })
      // What the drawing wrote then: the picture's size.
      const old = live.resized('a', nw, nh)
      const scene = sceneFromLegacy(
        [],
        [node('a', { groupId: null, w, h, dw, x: 0, y: 0 })]
      )
      const next = updateImage(scene, 'a', (it) => ({
        ...it,
        natural: { w: nw, h: nh },
      }))
      expect(box(next, 'a')).toEqual({ x: 0, y: 0, w: old?.dw, h: old?.dh })
    }
  )
})

describe('adding a set', () => {
  test('a new frame goes below everything, lined up with the first frame', () => {
    const scene = frozen(
      sceneFromLegacy(
        [set('f1', ['a'], 100, 50)],
        [node('a'), node('free', { groupId: null, x: -900, y: 30 })]
      )
    )
    const next = addFrame(scene, { id: 'f2', title: '详情页' }, [
      fresh('n1'),
      fresh('n2', 1024, 1536),
    ])
    // The lowest content (f1: 50 + 880) plus the 320 gap.
    const top = 50 + 880 + 320
    expect(frame(next, 'f2')).toMatchObject({
      x: 100,
      y: top,
      layoutMode: 'auto',
      title: '详情页',
    })
    expect(box(next, 'n1')).toEqual({ x: 140, y: top + 40, w: 800, h: 800 })
    expect(box(next, 'n2')).toEqual({ x: 972, y: top + 40, w: 1024, h: 1536 })
    expect(ids(imagesIn(next, 'f2'))).toEqual(['n1', 'n2'])
    // The frame above the frames before it and under everything else (as
    // the old canvas painted frames), its pictures on top, the rest as it was.
    expect(ids(next.items)).toEqual(['f1', 'f2', 'a', 'free', 'n1', 'n2'])
    expect(next.items.filter((it) => scene.items.includes(it))).toEqual(
      scene.items
    )
  })

  test('the place matches where the old canvas put a frame without one', () => {
    const groups = [set('f1', ['a', 'b'], 100.5, -50)]
    const nodes = [
      node('a'),
      node('b', { w: 3000, h: 1000 }),
      node('free', { groupId: null, x: -900, y: 30, w: 512, h: 768 }),
    ]
    const old = liveCanvas({ groups, images: nodes }).addGroup('f2')
    const next = addFrame(sceneFromLegacy(groups, nodes), { id: 'f2' }, [])
    expect(box(next, 'f2')).toEqual({
      x: old.x,
      y: old.y,
      w: old.w,
      h: old.h,
    })
  })

  test('on an empty canvas it starts at 0, 0', () => {
    const empty: Scene = { v: 2, background: null, items: [] }
    const next = addFrame(empty, { id: 'f1' }, [fresh('n1')])
    expect(box(next, 'f1')).toEqual({ x: 0, y: 0, w: 880, h: 880 })
  })

  test('an id already on the canvas adds nothing', () => {
    const scene = frozen(sample())
    expect(addFrame(scene, { id: 'a' }, [fresh('n1')])).toBe(scene)
  })
})

describe('frames that came while the user moved things', () => {
  test('go below everything again, where addFrame would put them now, with their pictures', () => {
    const before = sceneFromLegacy([set('f1', ['a'])], [node('a')])
    const added = addFrame(before, { id: 'f2' }, [fresh('n1')])
    const f1 = frame(added, 'f1')
    if (!f1) throw new Error('no frame')
    // The user dragged f1 (880 high) 1000 down meanwhile.
    const moved = frozen({
      ...added,
      items: added.items.map((it) => (it === f1 ? { ...f1, y: 1000 } : it)),
    })
    const next = placeBelowAll(moved, new Set(['f2']))
    // As the live canvas put a new set below the dragged frame.
    const live = liveCanvas({
      groups: [{ id: 'f1', x: 0, y: 1000, children: ['a'] }],
      images: [node('a')],
    }).addGroup('f2')
    expect(frame(next, 'f2')).toMatchObject({ x: live.x, y: live.y })
    expect(frame(next, 'f2')?.y).toBe(1000 + 880 + 320)
    expect(box(next, 'n1')).toMatchObject({ x: 40, y: 2200 + 40 })
    expect(settleScene(next)).toBe(next)
  })

  test('several: each in turn, below the ones that came before it', () => {
    const one = addFrame(frozen(sample()), { id: 'f2' }, [fresh('n1')])
    const two = addFrame(one, { id: 'f3' }, [fresh('n2')])
    expect(placeBelowAll(two, new Set(['f2', 'f3']))).toEqual(two)
  })
})

describe('adding pictures to a frame', () => {
  test('they go at the end of the frame, which lays them out in rows', () => {
    const scene = frozen(sample())
    const pics = ['c', 'd', 'e', 'f'].map((id) => fresh(id))
    const next = appendImages(scene, 'f1', pics)
    expect(ids(imagesIn(next, 'f1'))).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
    // Five to a row: the sixth starts the next one.
    expect(box(next, 'e')).toMatchObject({ x: 40 + 4 * 832, y: 40 })
    expect(box(next, 'f')).toMatchObject({ x: 40, y: 40 + 800 + 40 })
    expect(box(next, 'f1')).toEqual({
      x: 0,
      y: 0,
      w: 40 + 5 * 800 + 4 * 32 + 40,
      h: 40 + 800 + 40 + 800 + 40,
    })
    expect(image(next, 'free')).toBe(image(scene, 'free'))
  })

  test('no such frame, or nothing to add: the same scene', () => {
    const scene = frozen(sample())
    expect(appendImages(scene, 'nope', [fresh('c')])).toBe(scene)
    expect(appendImages(scene, 'free', [fresh('c')])).toBe(scene)
    expect(appendImages(scene, 'f1', [])).toBe(scene)
  })
})

describe('deleting a picture', () => {
  test('the rest of its frame moves up and the count goes down', () => {
    const scene = frozen(sample())
    const next = deleteImage(scene, 'a')
    expect(image(next, 'a')).toBeUndefined()
    expect(box(next, 'b')).toEqual({ x: 40, y: 40, w: 800, h: 800 })
    expect(frame(next, 'f1')).toMatchObject({ w: 880, subtitle: '1 · 淘宝' })
  })

  test('a frame left empty stays, at its empty size', () => {
    const next = deleteImage(deleteImage(frozen(sample()), 'a'), 'b')
    expect(frame(next, 'f1')).toMatchObject({
      w: 640,
      h: 360,
      subtitle: '0 · 淘宝',
    })
  })

  test('a free picture just goes; no such picture changes nothing', () => {
    const scene = frozen(sample())
    const next = deleteImage(scene, 'free')
    expect(ids(next.items)).toEqual(['f1', 'a', 'b'])
    expect(next.items.every((it, i) => it === scene.items[i])).toBe(true)
    expect(deleteImage(scene, 'nope')).toBe(scene)
    expect(deleteImage(scene, 'f1')).toBe(scene)
  })
})

describe('objects the old canvas does not know', () => {
  test('stay as they are through every change', () => {
    const scene: Scene = frozen({
      ...sample(),
      items: [note, ...sample().items],
    })
    let next = updateImage(scene, 'a', (it: ImageItem) => ({
      ...it,
      natural: { w: 100, h: 50 },
    }))
    next = addFrame(next, { id: 'f2' }, [fresh('n1')])
    next = appendImages(next, 'f2', [fresh('n2')])
    next = deleteImage(next, 'b')
    expect(next.items.find((it) => it.id === note.id)).toBe(note)
    // A new set stacks under it, as the old canvas painted sets.
    expect(ids(next.items).indexOf('f2')).toBeLessThan(
      ids(next.items).indexOf(note.id)
    )
  })
})

describe('the canvas putting pictures where a drag left them', () => {
  const three = () =>
    sceneFromLegacy(
      [set('f1', ['a', 'b', 'c']), set('f2', ['d'], 0, 3000)],
      [
        node('a'),
        node('b'),
        node('c'),
        node('d', { groupId: 'f2' }),
        node('free', { groupId: null, x: 5000, y: 0 }),
      ]
    )
  const at = (entries: Array<[string, number, number]>) =>
    new Map(entries.map(([id, x, y]) => [id, { x, y }]))

  test('into a frame at a place: the frame lays it out there; it keeps its stacking place', () => {
    const scene = frozen(three())
    const next = dropImages(
      scene,
      ['free'],
      { frameId: 'f1', index: 1 },
      at([['free', 900, 900]])
    )
    expect(ids(imagesIn(next, 'f1'))).toEqual(['a', 'free', 'b', 'c'])
    expect(box(next, 'free')).toMatchObject({ x: 40 + 832, y: 40 })
    expect(frame(next, 'f1')?.subtitle).toBe('4 · 淘宝')
    expect(settleScene(next)).toBe(next)
  })

  test('to another place in its own frame', () => {
    const next = dropImages(
      frozen(three()),
      ['c'],
      { frameId: 'f1', index: 0 },
      at([])
    )
    expect(ids(imagesIn(next, 'f1'))).toEqual(['c', 'a', 'b'])
    expect(box(next, 'a')).toMatchObject({ x: 40 + 832 })
  })

  test('out of its frame: on its own where it was dropped; the frame closes up', () => {
    const next = dropImages(
      frozen(three()),
      ['b'],
      null,
      at([['b', 1200, 2000]])
    )
    expect(image(next, 'b')).toMatchObject({ x: 1200, y: 2000 })
    expect(image(next, 'b')?.frameId).toBeUndefined()
    expect(ids(imagesIn(next, 'f1'))).toEqual(['a', 'c'])
    expect(frame(next, 'f1')?.subtitle).toBe('2 · 淘宝')
    // The planner's list keeps its order.
    expect(ids(images(next))).toEqual(ids(images(three())))
  })

  test('on their own, each keeps its place in the stacking order', () => {
    const s = frozen(
      sceneFromLegacy(
        [],
        [
          node('a', { groupId: null, x: 0, y: 0 }),
          node('b', { groupId: null, x: 50, y: 0 }),
          node('c', { groupId: null, x: 100, y: 0 }),
        ]
      )
    )
    const next = dropImages(
      s,
      ['a', 'c'],
      null,
      at([
        ['a', 15, 15],
        ['c', 115, 15],
      ])
    )
    // c still covers b, as on the live canvas.
    expect(ids(next.items)).toEqual(['a', 'b', 'c'])
    expect(box(next, 'c')).toMatchObject({ x: 115, y: 15 })
  })

  test('several at once, in the order given, into another frame', () => {
    const next = dropImages(
      frozen(three()),
      ['b', 'a'],
      { frameId: 'f2', index: 1 },
      at([])
    )
    expect(ids(imagesIn(next, 'f2'))).toEqual(['d', 'b', 'a'])
    expect(ids(imagesIn(next, 'f1'))).toEqual(['c'])
  })

  test('dropped back where it was, or nothing known: the same scene', () => {
    const scene = frozen(three())
    expect(dropImages(scene, ['b'], { frameId: 'f1', index: 1 }, at([]))).toBe(
      scene
    )
    expect(dropImages(scene, ['free'], null, at([['free', 5000, 0]]))).toBe(
      scene
    )
    expect(dropImages(scene, ['nope', 'f1'], null, at([]))).toBe(scene)
  })

  test('a frame that went meanwhile: the picture stays on its own where it was dropped', () => {
    const next = dropImages(
      frozen(three()),
      ['a'],
      { frameId: 'gone', index: 0 },
      at([['a', 7, 8]])
    )
    expect(image(next, 'a')).toMatchObject({ x: 7, y: 8 })
    expect(image(next, 'a')?.frameId).toBeUndefined()
  })
})

describe('the canvas resizing a picture', () => {
  test('it keeps the width it was given, its height follows its shape, its frame lays out again', () => {
    const scene = frozen(sample())
    const next = resizeImage(scene, 'a', 400)
    expect(image(next, 'a')).toMatchObject({
      sized: true,
      w: 400,
      h: 400,
      x: 40,
    })
    expect(box(next, 'b')).toMatchObject({ x: 40 + 400 + 32 })
  })

  test('a free picture also goes where its fixed corner leaves it', () => {
    const next = resizeImage(frozen(sample()), 'free', 300, { x: 500, y: 2500 })
    expect(box(next, 'free')).toEqual({ x: 500, y: 2500, w: 300, h: 300 })
    // Inside no frame it stays on its own.
    expect(image(next, 'free')?.frameId).toBeUndefined()
  })

  test('the same width again changes nothing', () => {
    const once = resizeImage(frozen(sample()), 'a', 400)
    expect(resizeImage(once, 'a', 400)).toBe(once)
  })
})
