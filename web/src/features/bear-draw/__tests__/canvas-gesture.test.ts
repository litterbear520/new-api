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

import { addFrame, deleteImage, image, updateImage } from '../lib/canvas-model'
import type { Scene } from '../types'
import {
  cleanUp,
  drag,
  drawnBox,
  elOf,
  frameItem,
  nextFrame,
  picture,
  pointer,
  scene,
  showScene,
  stackOrder,
  type Shown,
} from './canvas-fixture'
import { liveCanvas } from './live-canvas.fixture'

/*
 * A gesture is one edit of the scene: while the pointer moves the canvas
 * shows that edit applied to the newest scene, and on release the same
 * edit goes to the page. So what is seen just before release is what is
 * saved, and however a gesture ends, what is drawn is the scene. Each test
 * is a finding of the step 3 review (docs/draw-lovart/reviews).
 */

beforeEach(() => {
  // jsdom never decodes images.
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
})

type Box = { x: number; y: number; w: number; h: number }

const boxOf = (s: Scene, id: string): Box => {
  const it = s.items.find((x) => x.id === id)
  if (!it) throw new Error(`no ${id}`)
  return { x: it.x, y: it.y, w: it.w, h: it.h }
}

/** Where every object of the scene is drawn. */
const drawnAll = (v: Shown) =>
  Object.fromEntries(
    v.scene().items.map((it) => [it.id, drawnBox(v.cv, it.id)])
  )

/** Where the scene has every object. */
const savedAll = (v: Shown) =>
  Object.fromEntries(
    v.scene().items.map((it) => [it.id, boxOf(v.scene(), it.id)])
  )

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

const touch = (id: number): PointerEventInit => ({
  pointerType: 'touch',
  pointerId: id,
})

/** f1 [a, b] at 0, 0 and f2 [c, d] at 0, 2000; every picture 800 × 800. */
const twoFrames = () =>
  scene([
    frameItem('f1'),
    frameItem('f2', { y: 2000 }),
    picture('a', { frameId: 'f1' }),
    picture('b', { frameId: 'f1' }),
    picture('c', { frameId: 'f2' }),
    picture('d', { frameId: 'f2' }),
  ])

const handle = (v: Shown, corner: string) => {
  const el = v.cv.el.querySelector(`[data-cv-handle="${corner}"]`)
  if (!el) throw new Error('no handle')
  return el
}

const title = (v: Shown, id: string) => {
  const el = v.cv.el.querySelector(`[data-cv-title="${id}"]`)
  if (!el) throw new Error('no title')
  return el
}

describe('what is seen just before release is what is saved', () => {
  test('a waiting picture that finishes in another shape while resized: the fixed corner stays, before and after release', async () => {
    // Fable 3 (the live canvas moved that corner too) and Codex RESIZE-JUMP.
    const v = showScene(
      scene([picture('p', { status: 'pending', img: undefined })])
    )
    v.cv.select('p')
    // The top-left corner to 400, 400: the bottom-right one (800, 800) stays.
    drag(v.cv, handle(v, 'nw'), [0, 0], [400, 400], false)
    await nextFrame()
    expect(drawnBox(v.cv, 'p')).toEqual({ x: 400, y: 400, w: 400, h: 400 })
    v.files.set('img-p:full', 'blob:img-p')
    v.set(
      updateImage(v.scene(), 'p', (it) => ({
        ...it,
        status: 'ready',
        img: { id: 'img-p', w: 800, h: 1200 },
        natural: { w: 800, h: 1200 },
      }))
    )
    // 2:3 now: 400 wide is 600 high, still ending at 800, 800.
    const seen = drawnBox(v.cv, 'p')
    expect(seen).toEqual({ x: 400, y: 200, w: 400, h: 600 })
    pointer(v.cv.el, 'pointerup', 400, 400)
    expect(boxOf(v.scene(), 'p')).toEqual(seen)
    expect(drawnBox(v.cv, 'p')).toEqual(seen)
  })

  test('two pictures dragged out of their frame together, one finishing bigger meanwhile: they do not overlap', async () => {
    // Codex MULTI-GROW: a grew from 200 to 800 and covered b on release.
    const v = showScene(
      scene([
        frameItem('f'),
        picture('a', {
          frameId: 'f',
          w: 200,
          h: 200,
          status: 'pending',
          img: undefined,
        }),
        picture('b', { frameId: 'f', w: 200, h: 200 }),
      ])
    )
    v.cv.select(['a', 'b'])
    drag(v.cv, elOf(v.cv, 'a') as Element, [50, 50], [50, 1550], false)
    await nextFrame()
    v.set(
      updateImage(v.scene(), 'a', (it) => ({
        ...it,
        natural: { w: 800, h: 800 },
        status: 'ready',
        img: { id: 'img-new', w: 800, h: 800 },
      }))
    )
    const seen = drawnAll(v)
    expect(overlap(seen.a as Box, seen.b as Box)).toBe(0)
    pointer(v.cv.el, 'pointerup', 50, 1550)
    expect(image(v.scene(), 'a')?.frameId).toBeUndefined()
    expect(image(v.scene(), 'b')?.frameId).toBeUndefined()
    expect(overlap(boxOf(v.scene(), 'a'), boxOf(v.scene(), 'b'))).toBe(0)
    expect(drawnAll(v)).toEqual(seen)
  })

  test('dropping into a frame that holds a shape: the others make room as on release', async () => {
    // Codex MIXED-PREVIEW: the preview left the shape out, b jumped 332 on release.
    const v = showScene(
      scene([
        frameItem('f'),
        {
          id: 'shape',
          kind: 'shape',
          frameId: 'f',
          x: 0,
          y: 0,
          w: 300,
          h: 100,
          color: '#fff',
        },
        picture('b', { frameId: 'f' }),
        picture('a', { x: 0, y: 1800 }),
      ])
    )
    drag(v.cv, elOf(v.cv, 'a') as Element, [20, 1820], [30, 50], false)
    await nextFrame()
    const seen = drawnBox(v.cv, 'b')
    // After the shape and a: 40 + 300 + 32 + 800 + 32.
    expect(seen).toMatchObject({ x: 1204, y: 40 })
    pointer(v.cv.el, 'pointerup', 30, 50)
    expect(drawnBox(v.cv, 'b')).toEqual(seen)
    expect(boxOf(v.scene(), 'b')).toEqual(seen)
  })

  test('the edit sent on release gives the same scene whenever it is applied', () => {
    // Codex REPLAY: it read the picture's width when called, 500 then 250.
    const base = scene([picture('a')])
    const v = showScene(base)
    v.cv.select('a')
    drag(v.cv, handle(v, 'se'), [800, 800], [500, 500])
    const [edit] = v.edits
    const first = edit(base)
    v.set(updateImage(v.scene(), 'a', (it) => ({ ...it, sized: true, w: 250 })))
    expect(image(edit(base), 'a')?.w).toBe(500)
    expect(edit(base)).toEqual(first)
  })

  test('a new set while a frame is held down below: it goes below the frame where it is let go', async () => {
    // Fable 2a and Codex FRAME-OVERLAP: the two frames overlapped by 880.
    const v = showScene(
      scene([frameItem('f1'), picture('a', { frameId: 'f1' })])
    )
    // f1 (880 high) 1000 down, held there.
    drag(v.cv, title(v, 'f1'), [10, -20], [10, 980], false)
    await nextFrame()
    v.set(
      addFrame(v.scene(), { id: 'f2', title: 'new set' }, [
        {
          id: 'n1',
          status: 'pending',
          natural: { w: 800, h: 800 },
          label: 'n1',
          meta: {},
        },
      ])
    )
    const seen = drawnAll(v)
    pointer(v.cv.el, 'pointerup', 10, 980)
    expect(drawnAll(v)).toEqual(seen)
    expect(savedAll(v)).toEqual(seen)
    // Where the live canvas put a new set below the dragged frame.
    const live = liveCanvas({
      groups: [{ id: 'f1', x: 0, y: 1000, children: ['a'] }],
      images: [{ id: 'a', groupId: 'f1', w: 800, h: 800 }],
    }).addGroup('f2')
    expect(boxOf(v.scene(), 'f2')).toMatchObject({ x: live.x, y: live.y })
    expect(overlap(boxOf(v.scene(), 'f1'), boxOf(v.scene(), 'f2'))).toBe(0)
  })

  test('a new set while a free picture is held below everything: the picture stays free, the set goes below it', async () => {
    // Fable 2b: u was put into the new frame.
    const v = showScene(
      scene([
        frameItem('f1'),
        picture('a', { frameId: 'f1' }),
        picture('u', { x: 1200, y: 0, meta: { upload: true } }),
      ])
    )
    drag(v.cv, elOf(v.cv, 'u') as Element, [1600, 400], [500, 1700], false)
    await nextFrame()
    v.set(
      addFrame(v.scene(), { id: 'f2', title: 'new set' }, [
        {
          id: 'n1',
          status: 'pending',
          natural: { w: 800, h: 800 },
          label: 'n1',
          meta: {},
        },
      ])
    )
    const seen = drawnAll(v)
    pointer(v.cv.el, 'pointerup', 500, 1700)
    expect(drawnAll(v)).toEqual(seen)
    expect(image(v.scene(), 'u')?.frameId).toBeUndefined()
    expect(boxOf(v.scene(), 'u')).toMatchObject({ x: 100, y: 1300 })
    // The live canvas: u free at 100, 1300 and the set below it.
    const live = liveCanvas({
      groups: [{ id: 'f1', x: 0, y: 0, children: ['a'] }],
      images: [
        { id: 'a', groupId: 'f1', w: 800, h: 800 },
        { id: 'u', x: 100, y: 1300, w: 800, h: 800 },
      ],
    }).addGroup('f2')
    expect(boxOf(v.scene(), 'f2')).toMatchObject({ x: live.x, y: live.y })
  })

  test('the user holding a picture wins over another tab moving it meanwhile', () => {
    // Codex AXES asked for both moves; the picture lands where it was let go.
    const base = scene([picture('a')])
    const v = showScene(base)
    drag(v.cv, elOf(v.cv, 'a') as Element, [50, 50], [150, 50], false)
    v.set(updateImage(base, 'a', (it) => ({ ...it, y: 350 })))
    pointer(v.cv.el, 'pointerup', 150, 50)
    expect(boxOf(v.scene(), 'a')).toMatchObject({ x: 100, y: 0 })
  })

  test('while a picture is held the elements keep their order, so the others glide; the new order shows on release', async () => {
    // Found measuring the step 3 fix: elements moved in the DOM mid-drag
    // dropped their glide, so pictures snapped back when the held one left
    // the frame.
    const v = showScene(twoFrames())
    const layer = elOf(v.cv, 'a')?.parentElement
    if (!layer) throw new Error('no layer')
    const moves: MutationRecord[] = []
    const watch = new MutationObserver((list) => moves.push(...list))
    watch.observe(layer, { childList: true })
    // b to the front of f1, then out below it, then back to the front.
    drag(v.cv, elOf(v.cv, 'b') as Element, [1272, 440], [300, 440], false)
    await nextFrame()
    expect(drawnBox(v.cv, 'a')?.x).toBe(40 + 832)
    pointer(v.cv.el, 'pointermove', 300, 1500)
    await nextFrame()
    expect(drawnBox(v.cv, 'a')?.x).toBe(40)
    pointer(v.cv.el, 'pointermove', 300, 440)
    await nextFrame()
    moves.push(...watch.takeRecords())
    expect(moves).toHaveLength(0)
    expect(stackOrder(v.cv)).toEqual(['a', 'b', 'c', 'd'])
    pointer(v.cv.el, 'pointerup', 300, 440)
    watch.disconnect()
    expect(stackOrder(v.cv)).toEqual(['b', 'a', 'c', 'd'])
  })

  test('moving free pictures keeps their stacking order', () => {
    // Codex STACK: c, which covered b, went under it.
    const v = showScene(
      scene([picture('a'), picture('b', { x: 50 }), picture('c', { x: 100 })])
    )
    v.cv.select(['a', 'c'])
    drag(v.cv, elOf(v.cv, 'a') as Element, [25, 25], [40, 40])
    expect(stackOrder(v.cv)).toEqual(['a', 'b', 'c'])
    expect(v.scene().items.map((it) => it.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('however a gesture ends, what is drawn is the scene', () => {
  test('the held picture goes (another tab, or the Delete key): the others go back, nothing is written', async () => {
    // Fable 1 and Codex GHOST-SPACE: c and d stayed where they made room.
    const v = showScene(twoFrames())
    drag(v.cv, elOf(v.cv, 'a') as Element, [440, 440], [440, 2440], false)
    await nextFrame()
    expect(drawnBox(v.cv, 'c')?.x).toBe(40 + 832)
    v.set(deleteImage(v.scene(), 'a'))
    expect(drawnAll(v)).toEqual(savedAll(v))
    pointer(v.cv.el, 'pointermove', 460, 2460)
    pointer(v.cv.el, 'pointerup', 460, 2460)
    expect(v.edits).toHaveLength(0)
    expect(drawnAll(v)).toEqual(savedAll(v))
  })

  test('the Delete key while a picture is held over another frame', async () => {
    const v: Shown = showScene(twoFrames(), {
      // The page's part of 删除: it takes the pictures out of the project.
      onAction: (id, p) => {
        if (id !== 'delete') return
        v.set(p.ids.reduce((s, x) => deleteImage(s, x), v.scene()))
        return false
      },
    })
    drag(v.cv, elOf(v.cv, 'a') as Element, [440, 440], [440, 2440], false)
    await nextFrame()
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Delete', bubbles: true })
    )
    pointer(v.cv.el, 'pointerup', 440, 2440)
    expect(image(v.scene(), 'a')).toBeUndefined()
    expect(drawnAll(v)).toEqual(savedAll(v))
  })

  test('only one of two held pictures goes: the other is still dropped', () => {
    const v = showScene(twoFrames())
    v.cv.select(['a', 'b'])
    drag(v.cv, elOf(v.cv, 'a') as Element, [440, 440], [440, 4440], false)
    v.set(deleteImage(v.scene(), 'a'))
    pointer(v.cv.el, 'pointerup', 440, 4440)
    expect(image(v.scene(), 'b')).toMatchObject({ x: 872, y: 4040 })
    expect(drawnAll(v)).toEqual(savedAll(v))
  })

  test.each([
    [
      'a corner resize',
      (v: Shown) => {
        v.cv.select('p')
        return handle(v, 'se')
      },
      { p: { x: 0, y: 2000, w: 1000, h: 500 } },
    ],
    [
      'a frame drag',
      (v: Shown) => title(v, 'f1'),
      { f1: { x: 500, y: 300, w: 880, h: 880 } },
    ],
  ])(
    'a second finger during %s keeps what the first one changed, drawn as saved',
    (_name, target, want) => {
      // Opus 1 and 2, Fable 3, Codex PINCH-RESIZE. As on the live canvas
      // the change is kept when the second finger lands (not Codex
      // PINCH-COMMIT, which waited for both to lift).
      const v = showScene(
        scene([
          frameItem('f1'),
          picture('a', { frameId: 'f1' }),
          picture('p', {
            x: 0,
            y: 2000,
            w: 600,
            h: 300,
            natural: { w: 1200, h: 600 },
            sized: true,
          }),
        ])
      )
      const el = target(v)
      const [from, to] =
        _name === 'a frame drag'
          ? [
              [10, -20],
              [510, 280],
            ]
          : [
              [600, 2300],
              [1000, 2500],
            ]
      pointer(el, 'pointerdown', from[0], from[1], touch(1))
      pointer(v.cv.el, 'pointermove', to[0], to[1], touch(1))
      pointer(v.cv.el, 'pointerdown', 100, 100, touch(2))
      expect(v.edits).toHaveLength(1)
      pointer(v.cv.el, 'pointerup', 100, 100, touch(2))
      pointer(v.cv.el, 'pointerup', to[0], to[1], touch(1))
      expect(savedAll(v)).toMatchObject(want)
      expect(drawnAll(v)).toEqual(savedAll(v))
    }
  )

  test('only looking turned on mid 圈选 stroke: the stroke is finished and kept', () => {
    // Opus 4: the stroke was dropped (圈选 is allowed while only looking).
    const v = showScene(scene([picture('a')]))
    v.cv.select('a')
    v.cv.setTool('mark')
    const a = elOf(v.cv, 'a') as Element
    pointer(a, 'pointerdown', 100, 100)
    for (const [x, y] of [
      [400, 100],
      [400, 400],
      [100, 400],
    ]) {
      pointer(v.cv.el, 'pointermove', x, y)
    }
    v.cv.setReadOnly(true)
    pointer(v.cv.el, 'pointermove', 105, 105)
    pointer(v.cv.el, 'pointerup', 105, 105)
    expect(a.querySelectorAll('svg path.bd-cv-mk')).toHaveLength(1)
  })

  test('only looking turned on mid drag: the drag stops, nothing is written', async () => {
    const v = showScene(twoFrames())
    drag(v.cv, elOf(v.cv, 'a') as Element, [440, 440], [440, 2440], false)
    await nextFrame()
    v.cv.setReadOnly(true)
    expect(drawnAll(v)).toEqual(savedAll(v))
    expect(v.cv.el.querySelector('.is-drag')).toBeNull()
    pointer(v.cv.el, 'pointerup', 440, 2440)
    expect(v.edits).toHaveLength(0)
  })

  test('another project mid drag, or the canvas closing: nothing is written', async () => {
    const v = showScene(twoFrames())
    drag(v.cv, elOf(v.cv, 'a') as Element, [440, 440], [440, 2440], false)
    await nextFrame()
    const other = scene([frameItem('g'), picture('z', { frameId: 'g' })])
    v.cv.reset(other, { x: 0, y: 0, s: 1 })
    pointer(v.cv.el, 'pointerup', 440, 2440)
    expect(v.edits).toHaveLength(0)
    expect(drawnBox(v.cv, 'z')).toEqual(boxOf(other, 'z'))
    expect(drawnBox(v.cv, 'g')).toEqual(boxOf(other, 'g'))
    const z = elOf(v.cv, 'z') as Element
    drag(v.cv, z, [440, 440], [440, 2440], false)
    v.cv.destroy()
    pointer(v.cv.el, 'pointerup', 440, 2440)
    expect(v.edits).toHaveLength(0)
  })
})
