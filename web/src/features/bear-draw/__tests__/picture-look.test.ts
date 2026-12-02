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

import { image, resizeImage } from '../lib/canvas-model'
import { emptyHistory, push, redo, undo } from '../lib/scene/history'
import {
  cropped,
  isEdited,
  onFile,
  pictureLook,
  shownPixels,
  turnOf,
  WHOLE,
} from '../lib/scene/look'
import {
  adjustImage,
  cropImage,
  setLocked,
  turnImage,
  validCrop,
} from '../lib/scene/ops'
import { rotatedBox, rotateVector } from '../lib/scene/rotation'
import { settleScene } from '../lib/scene/settle'
import type { ImageItem, Rect01, Scene } from '../types'
import { frameItem, picture, scene } from './canvas-fixture'

/*
 * How a picture looks once cropped, mirrored and turned (scene/look.ts),
 * and the operations that crop and turn it (T-15, T-32, T-34).
 */

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6
const nearBox = (
  a: { x: number; y: number; w: number; h: number },
  b: { x: number; y: number; w: number; h: number }
) => near(a.x, b.x) && near(a.y, b.y) && near(a.w, b.w) && near(a.h, b.h)

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

describe('the look of a picture', () => {
  test('a picture as drawn shows its whole file, unturned', () => {
    const look = pictureLook(picture('a'))
    expect(look).toEqual({
      crop: WHOLE,
      flipX: false,
      flipY: false,
      rotation: 0,
    })
    expect(isEdited(look)).toBe(false)
  })

  test('cropped, mirrored or turned counts as changed', () => {
    const crop = { x: 0.5, y: 0, w: 0.5, h: 1 }
    for (const over of [
      { crop },
      { flipX: true },
      { flipY: true },
      { rotation: 15 },
    ]) {
      expect(
        isEdited(pictureLook(picture('a', over))),
        JSON.stringify(over)
      ).toBe(true)
    }
    // A whole turn is no turn.
    expect(isEdited(pictureLook(picture('a', { rotation: 720 })))).toBe(false)
  })

  test('any number of degrees is one turn between 0 and 360', () => {
    expect(turnOf(-90)).toBe(270)
    expect(turnOf(450)).toBe(90)
    expect(turnOf(360)).toBe(0)
    expect(turnOf(undefined)).toBe(0)
    expect(turnOf(Number.NaN)).toBe(0)
  })

  test('a point of the shown picture lands on the file through the crop and the mirror', () => {
    const look = pictureLook(
      picture('a', { crop: { x: 0.5, y: 0.25, w: 0.5, h: 0.5 }, flipX: true })
    )
    // The shown left edge is the part's right edge on the file.
    expect(onFile(look, 0, 0)).toEqual([1, 0.25])
    expect(onFile(look, 1, 1)).toEqual([0.5, 0.75])
  })

  test('a cropped picture shows its part of the file’s pixels', () => {
    const it = picture('a', {
      natural: { w: 1000, h: 500 },
      crop: { x: 0, y: 0, w: 0.5, h: 0.5 },
    })
    expect(shownPixels(it)).toEqual({ w: 500, h: 250 })
  })
})

describe('cropping (replica rotation.test.mjs, crop.js applyCrop)', () => {
  const turned: ImageItem = picture('a', {
    x: 0,
    y: 0,
    w: 100,
    h: 50,
    natural: { w: 100, h: 50 },
    rotation: 90,
  })

  test('the turned box, a crop and a resize share one centre and direction', () => {
    expect(rotatedBox(turned)).toEqual({ x: 25, y: -25, w: 50, h: 100 })
    const c = cropped(turned, { x: 0, y: 0, w: 0.5, h: 1 })
    expect(rotatedBox({ ...turned, ...c })).toEqual({
      x: 25,
      y: -25,
      w: 50,
      h: 50,
    })
    expect(c.crop).toEqual({ x: 0, y: 0, w: 0.5, h: 1 })
    const angle = rotateVector(100, 0, 15)
    const back = rotateVector(angle.x, angle.y, -15)
    expect(near(back.x, 100) && near(back.y, 0)).toBe(true)
  })

  test('a mirrored picture keeps the part seen: the shown left half is the file’s right half', () => {
    const it = picture('a', {
      w: 100,
      h: 50,
      natural: { w: 100, h: 50 },
      flipX: true,
    })
    const c = cropped(it, { x: 0, y: 0, w: 0.5, h: 1 })
    expect(c.crop).toEqual({ x: 0.5, y: 0, w: 0.5, h: 1 })
    expect(c).toMatchObject({ x: 0, y: 0, w: 50, h: 50 })
  })

  test('cropping again crops what is shown', () => {
    const it = picture('a', { w: 200, h: 200, natural: { w: 200, h: 200 } })
    const once = { ...it, ...cropped(it, { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }) }
    const twice = cropped(once, { x: 0.5, y: 0, w: 0.5, h: 1 })
    expect(twice.crop).toEqual({ x: 0.75, y: 0.5, w: 0.25, h: 0.5 })
    expect(twice).toMatchObject({ x: 150, y: 100, w: 50, h: 100 })
  })

  test('for any turn and mirroring the part kept lies on the file and the box stays where it was seen', () => {
    const r = rng(7)
    for (let i = 0; i < 300; i++) {
      const w = 50 + Math.floor(r() * 1500)
      const h = 50 + Math.floor(r() * 1500)
      let it = picture('a', {
        x: r() * 400 - 200,
        y: r() * 400 - 200,
        w,
        h,
        natural: { w, h },
        rotation: r() < 0.3 ? 0 : r() * 360,
        flipX: r() < 0.5,
        flipY: r() < 0.5,
      })
      for (let round = 0; round < 3; round++) {
        // The crop's fields take whole pixels: a part at least a pixel big.
        const rw = 0.2 + r() * 0.8
        const rh = 0.2 + r() * 0.8
        const region: Rect01 = {
          x: r() * (1 - rw),
          y: r() * (1 - rh),
          w: rw,
          h: rh,
        }
        // Where the kept part's centre is on the canvas before the crop.
        const look = pictureLook(it)
        const cu = region.x + region.w / 2
        const cv = region.y + region.h / 2
        const d = rotateVector(
          (cu - 0.5) * it.w,
          (cv - 0.5) * it.h,
          look.rotation
        )
        const seenAt = { x: it.x + it.w / 2 + d.x, y: it.y + it.h / 2 + d.y }
        const c = cropped(it, region)
        expect(validCrop(c.crop), `${i}/${round}`).toBe(true)
        it = { ...it, ...c }
        expect(near(it.x + it.w / 2, seenAt.x), `${i}/${round} x`).toBe(true)
        expect(near(it.y + it.h / 2, seenAt.y), `${i}/${round} y`).toBe(true)
        // The shown corners land inside the file.
        for (const [u, v] of [
          [0, 0],
          [1, 1],
        ]) {
          const [fu, fv] = onFile(pictureLook(it), u, v)
          expect(
            fu >= -1e-9 && fu <= 1 + 1e-9 && fv >= -1e-9 && fv <= 1 + 1e-9
          ).toBe(true)
        }
      }
    }
  })
})

describe('cropping and turning the scene', () => {
  const one = (over: Partial<ImageItem> = {}) =>
    scene([
      picture('a', { w: 800, h: 400, natural: { w: 800, h: 400 }, ...over }),
    ])

  test('a crop gives the picture the part’s box and keeps the file', () => {
    const s = one()
    const seen = image(s, 'a') as ImageItem
    const next = settleScene(
      cropImage(s, 'a', { x: 0, y: 0, w: 0.5, h: 1 }, seen)
    )
    expect(image(next, 'a')).toMatchObject({
      x: 0,
      y: 0,
      w: 400,
      h: 400,
      crop: { x: 0, y: 0, w: 0.5, h: 1 },
      img: seen.img,
    })
  })

  test('a crop drawn on what the picture no longer shows changes nothing', () => {
    const s = one()
    const seen = image(s, 'a') as ImageItem
    const region = { x: 0, y: 0, w: 0.5, h: 1 }
    const mirrored = turnImage(s, 'a', { flipX: true })
    expect(cropImage(mirrored, 'a', region, seen)).toBe(mirrored)
    const other = settleScene({
      ...s,
      items: s.items.map((it) =>
        it.id === 'a' ? { ...seen, img: { id: 'img-x', w: 800, h: 400 } } : it
      ),
    })
    expect(cropImage(other, 'a', region, seen)).toBe(other)
    const waiting = settleScene({
      ...s,
      items: s.items.map((it) =>
        it.id === 'a' ? { ...seen, status: 'pending' as const } : it
      ),
    })
    expect(cropImage(waiting, 'a', region, seen)).toBe(waiting)
  })

  test('a locked picture is neither cropped nor turned', () => {
    const s = setLocked(one(), ['a'], true)
    const seen = image(s, 'a') as ImageItem
    expect(cropImage(s, 'a', { x: 0, y: 0, w: 0.5, h: 1 }, seen)).toBe(s)
    expect(turnImage(s, 'a', { rotation: 90, flipX: true })).toBe(s)
  })

  test('turns are kept as 0 to 360 and none as no field; mirroring as true or no field', () => {
    let s = one()
    s = turnImage(s, 'a', { rotation: -90 })
    expect(image(s, 'a')?.rotation).toBe(270)
    s = turnImage(s, 'a', { rotation: 720, flipY: true })
    const it = image(s, 'a') as ImageItem
    expect('rotation' in it).toBe(false)
    expect(it.flipY).toBe(true)
    s = turnImage(s, 'a', { flipY: false })
    expect('flipY' in (image(s, 'a') as ImageItem)).toBe(false)
  })

  test('a turned picture in a set is laid out by its turned box', () => {
    const s = scene([
      frameItem('f'),
      picture('a', {
        frameId: 'f',
        w: 800,
        h: 400,
        natural: { w: 800, h: 400 },
      }),
      picture('b', { frameId: 'f' }),
    ])
    const next = settleScene(turnImage(s, 'a', { rotation: 90 }))
    const a = image(next, 'a') as ImageItem
    const b = image(next, 'b') as ImageItem
    // b moved over to make room for a's upright box (400 wide now).
    expect(b.x - (rotatedBox(a).x + rotatedBox(a).w)).toBeGreaterThan(0)
    expect(b.x).toBeLessThan((image(s, 'b') as ImageItem).x)
  })

  test('rotating does not remove picture from its frame', () => {
    const s = scene([
      frameItem('f', { layoutMode: 'manual', w: 400, h: 200 }),
      picture('p', { frameId: 'f', w: 360, h: 160, x: 20, y: 20 }),
    ])
    expect(image(turnImage(s, 'p', { rotation: 90 }), 'p')?.frameId).toBe('f')
    expect(image(turnImage(s, 'p', { flipX: true }), 'p')?.frameId).toBe('f')
    // Partly outside its frame, as a crop can leave it.
    const out = scene([
      frameItem('f', { layoutMode: 'manual', w: 400, h: 200 }),
      picture('p', { frameId: 'f', w: 360, h: 160, x: 300, y: 20 }),
    ])
    const adjusted = adjustImage(out, 'p', { exposure: 20 })
    expect(image(adjusted, 'p')?.adjustments).toEqual({ exposure: 20 })
    expect(image(adjusted, 'p')?.frameId).toBe('f')
  })

  test('resizing a cropped picture keeps the part’s shape (from any corner)', () => {
    const s = one()
    const seen = image(s, 'a') as ImageItem
    const c = settleScene(
      cropImage(s, 'a', { x: 0, y: 0, w: 0.25, h: 1 }, seen)
    )
    const before = image(c, 'a') as ImageItem
    const big = image(resizeImage(c, 'a', before.w * 3), 'a') as ImageItem
    expect(big.w / big.h).toBeCloseTo(before.w / before.h, 9)
  })
})

describe('撤销 and 重做 of a crop (property)', () => {
  test('a crop taken back leaves the picture’s box and fields as before; made again, as after', () => {
    const r = rng(11)
    for (let i = 0; i < 120; i++) {
      const w = 100 + Math.floor(r() * 1500)
      const h = 100 + Math.floor(r() * 1500)
      const inFrame = r() < 0.4
      const items = [
        ...(inFrame ? [frameItem('f')] : []),
        picture('a', {
          x: Math.round(r() * 500),
          y: Math.round(r() * 500),
          natural: { w, h },
          w,
          h,
          ...(inFrame ? { frameId: 'f' } : {}),
          ...(r() < 0.5 ? { rotation: Math.round(r() * 359) } : {}),
          ...(r() < 0.5 ? { flipX: true } : {}),
          ...(r() < 0.5 ? { flipY: true } : {}),
        }),
        picture('b', { x: 3000, y: 0, ...(inFrame ? { frameId: 'f' } : {}) }),
      ]
      const before: Scene = scene(items)
      const seen = image(before, 'a') as ImageItem
      const rw = 0.1 + r() * 0.85
      const rh = 0.1 + r() * 0.85
      const region = { x: r() * (1 - rw), y: r() * (1 - rh), w: rw, h: rh }
      const after = settleScene(cropImage(before, 'a', region, seen))
      const h1 = push(emptyHistory, {
        before,
        after,
        selBefore: ['a'],
        selAfter: ['a'],
      })
      const back = undo(h1, after)
      if (!back) throw new Error('no step')
      const was = image(before, 'a') as ImageItem
      const now = image(back.scene, 'a') as ImageItem
      // A frame places a turned picture again within float noise.
      expect({ ...now, x: 0, y: 0 }, `seed ${i}`).toEqual({
        ...was,
        x: 0,
        y: 0,
      })
      expect(nearBox(now, was), `seed ${i} box`).toBe(true)
      const again = image(redo(back.history, back.scene)?.scene ?? before, 'a')
      const made = image(after, 'a') as ImageItem
      expect({ ...again, x: 0, y: 0 }, `redo ${i}`).toEqual({
        ...made,
        x: 0,
        y: 0,
      })
      expect(again && nearBox(again, made), `redo ${i} box`).toBe(true)
    }
  })
})
