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
  dropImages,
  frame,
  image,
  type NewImage,
  resizeImage,
} from '../lib/canvas-model'
import { emptyHistory, push, undo } from '../lib/scene/history'
import { cropImage, insertItem, turnImage } from '../lib/scene/ops'
import { rotateVector } from '../lib/scene/rotation'
import { settleScene } from '../lib/scene/settle'
import type { ImageItem, Rect01, Scene } from '../types'
import { frameItem, picture } from './canvas-fixture'
import * as live from './head-settle.fixture'

/*
 * 裁剪 a picture in a set the frame lays out: the frame keeps the place of
 * the whole picture, so nothing else moves and the part kept stays where
 * it was seen. Pictures not cropped are laid out exactly as before.
 */

const pic = (id: string, w = 800, h = 800): NewImage => ({
  id,
  status: 'ready',
  img: { id: `img-${id}`, w, h },
  natural: { w, h },
  label: id,
  meta: {},
})

/** The sample project's first set: four pictures, the first 1024 square. */
function set(): Scene {
  const s: Scene = { v: 2, background: null, items: [] }
  return addFrame(s, { id: 'f', title: '主图', subtitle: '4 · 淘宝' }, [
    pic('a', 1024, 1024),
    pic('b', 1536, 1024),
    pic('c', 1024, 1536),
    pic('d'),
  ])
}

const must = <T>(v: T | null | undefined): T => {
  if (v == null) throw new Error('missing')
  return v
}
const get = (s: Scene, id: string) => must(image(s, id))

/** The picture's four corners on the canvas, turned with it. */
function corners(it: ImageItem, part: Rect01 = { x: 0, y: 0, w: 1, h: 1 }) {
  const cx = it.x + it.w / 2
  const cy = it.y + it.h / 2
  return [
    [part.x, part.y],
    [part.x + part.w, part.y],
    [part.x + part.w, part.y + part.h],
    [part.x, part.y + part.h],
  ].map(([u, v]) => {
    const p = rotateVector(
      u * it.w - it.w / 2,
      v * it.h - it.h / 2,
      it.rotation
    )
    return { x: cx + p.x, y: cy + p.y }
  })
}

function expectNear(
  a: { x: number; y: number }[],
  b: { x: number; y: number }[]
) {
  a.forEach((p, i) => {
    expect(p.x).toBeCloseTo(b[i].x, 6)
    expect(p.y).toBeCloseTo(b[i].y, 6)
  })
}

const crop = (s: Scene, id: string, region: Rect01) =>
  settleScene(cropImage(s, id, region, get(s, id)))

const others = (s: Scene, id: string) =>
  s.items
    .filter((it) => it.id !== id)
    .map((it) => [it.id, it.x, it.y, it.w, it.h])

const REGIONS: Rect01[] = [
  { x: 0.25, y: 0.1, w: 0.5, h: 0.6 },
  { x: 0, y: 0, w: 0.3, h: 1 },
  { x: 0.6, y: 0.5, w: 0.4, h: 0.5 },
]

const TURNS: Array<Parameters<typeof turnImage>[2]> = [
  {},
  { flipX: true },
  { flipY: true },
  { rotation: 30 },
  { rotation: 30, flipX: true },
  { rotation: 90, flipY: true },
  { rotation: 200, flipX: true, flipY: true },
]

describe('a picture cropped in a set laid out by its frame', () => {
  test('the other pictures and the frame stay; the part kept stays where it was seen', () => {
    for (const turn of TURNS) {
      for (const region of REGIONS) {
        for (const id of ['a', 'c']) {
          const before = settleScene(turnImage(set(), id, turn))
          const after = crop(before, id, region)
          const label = `${id} ${JSON.stringify(turn)} ${JSON.stringify(region)}`
          expect(others(after, id), label).toEqual(others(before, id))
          // What the picture showed in the region is where the part is now.
          const seen = get(before, id)
          expectNear(corners(get(after, id)), corners(seen, region))
        }
      }
    }
  })

  test('cropped again: still nothing else moves, the part stays', () => {
    for (const turn of TURNS) {
      const s0 = settleScene(turnImage(set(), 'b', turn))
      const s1 = crop(s0, 'b', { x: 0.1, y: 0.2, w: 0.7, h: 0.6 })
      const s2 = crop(s1, 'b', { x: 0.3, y: 0, w: 0.5, h: 0.5 })
      expect(others(s2, 'b')).toEqual(others(s0, 'b'))
      expectNear(
        corners(get(s2, 'b')),
        corners(get(s1, 'b'), { x: 0.3, y: 0, w: 0.5, h: 0.5 })
      )
    }
  })

  test('the count in its subtitle stays', () => {
    const after = crop(set(), 'a', REGIONS[0])
    expect(frame(after, 'f')?.subtitle).toBe('4 · 淘宝')
  })

  test('undone, with a set drawn in between, the set is as before the crop', () => {
    const s0 = set()
    const s1 = crop(s0, 'a', REGIONS[0])
    const h = push(emptyHistory, {
      before: s0,
      after: s1,
      selBefore: ['a'],
      selAfter: ['a'],
    })
    const now = addFrame(s1, { id: 'g', title: '新' }, [pic('x')])
    const back = must(undo(h, now)).scene
    for (const id of ['f', 'a', 'b', 'c', 'd']) {
      const was = must(s0.items.find((it) => it.id === id))
      const is = must(back.items.find((it) => it.id === id))
      expect([is.x, is.y, is.w, is.h], id).toEqual([was.x, was.y, was.w, was.h])
    }
    expect(get(back, 'a').crop).toBeUndefined()
  })

  test('resized, its place grows with it; the shape kept', () => {
    const s1 = crop(set(), 'a', { x: 0.25, y: 0, w: 0.5, h: 1 })
    const a1 = get(s1, 'a')
    const s2 = resizeImage(s1, 'a', a1.w * 2)
    const a2 = get(s2, 'a')
    expect(a2.h / a2.w).toBeCloseTo(a1.h / a1.w, 9)
    // b follows the place of the whole picture, now twice as wide.
    const b1 = get(s1, 'b')
    const b2 = get(s2, 'b')
    expect(b2.x - b1.x).toBeCloseTo(a1.w / 0.5, 6)
    // The part sits a quarter of the place in, as before.
    const f = must(frame(s2, 'f'))
    expect(a2.x - f.x - 40).toBeCloseTo((a2.w / 0.5) * 0.25, 6)
  })

  test('dragged out it stays where it is dropped; back in, it takes the place of the whole picture again', () => {
    const s0 = set()
    const s1 = crop(s0, 'a', REGIONS[0])
    const out = settleScene(
      dropImages(s1, ['a'], null, new Map([['a', { x: 9000, y: 50 }]]))
    )
    expect(get(out, 'a')).toMatchObject({ x: 9000, y: 50 })
    expect(get(out, 'a').frameId).toBeUndefined()
    const back = settleScene(
      dropImages(out, ['a'], { frameId: 'f', index: 0 }, new Map())
    )
    expect(others(back, 'a')).toEqual(others(s1, 'a'))
    expectNear(corners(get(back, 'a')), corners(get(s1, 'a')))
  })

  test('in a hand-made frame or on its own it stays where it was cut, as before', () => {
    let s: Scene = { v: 2, background: null, items: [] }
    s = insertItem(
      s,
      frameItem('hand', {
        origin: 'user',
        layoutMode: undefined,
        x: 0,
        y: 0,
        w: 3000,
        h: 3000,
      })
    )
    s = insertItem(s, picture('h', { x: 100, y: 100, frameId: 'hand' }))
    s = insertItem(s, picture('h2', { x: 1000, y: 100, frameId: 'hand' }))
    s = insertItem(s, picture('free', { x: 5000, y: 100, rotation: 30 }))
    s = settleScene(s)
    for (const id of ['h', 'free']) {
      const region = { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }
      const after = crop(s, id, region)
      expect(others(after, id)).toEqual(others(s, id))
      expectNear(corners(get(after, id)), corners(get(s, id), region))
    }
  })
})

/* ------------------------------------------------------------------ */

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Sets of pictures of any size, some sized, turned or mirrored, a few cropped. */
function randomScene(seed: number, cropping: boolean): Scene {
  const r = rng(seed)
  const n = (k: number) => Math.floor(r() * k)
  let s: Scene = { v: 2, background: null, items: [] }
  for (let i = 1 + n(3); i > 0; i--) {
    const kids = Array.from({ length: 1 + n(7) }, (_, k) =>
      pic(`f${i}p${k}`, 200 + n(30) * 97, 200 + n(30) * 89)
    )
    s = addFrame(s, { id: `f${i}`, title: `${i}`, subtitle: `0 · 淘宝` }, kids)
  }
  for (const it of s.items) {
    if (it.kind !== 'image') continue
    if (r() < 0.3) s = resizeImage(s, it.id, 100 + n(1500))
    if (r() < 0.3) {
      s = turnImage(s, it.id, {
        rotation: n(4) * 17.5,
        flipX: r() < 0.5,
        flipY: r() < 0.5,
      })
    }
    if (cropping && r() < 0.4) {
      const x = r() * 0.6
      const y = r() * 0.6
      const region = {
        x,
        y,
        w: 0.05 + r() * (0.95 - x),
        h: 0.05 + r() * (0.95 - y),
      }
      s = cropImage(s, it.id, region, get(s, it.id))
    }
    s = settleScene(s)
  }
  return s
}

const rounded = (s: Scene) =>
  s.items.map((it) => ({
    ...it,
    x: Math.round(it.x * 1e6),
    y: Math.round(it.y * 1e6),
    w: Math.round(it.w * 1e6),
    h: Math.round(it.h * 1e6),
  }))

describe('any scene (property)', () => {
  test('with no crop, the frames lay their pictures out exactly as the live build does', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const s = randomScene(seed, false)
      expect(settleScene(s), `seed ${seed}`).toEqual(live.settleScene(s))
      // Moved off their places, they come back to the same numbers too.
      const shaken = {
        ...s,
        items: s.items.map((it) => ({ ...it, x: it.x + 13.37, y: it.y - 7.1 })),
      }
      expect(settleScene(shaken), `seed ${seed}`).toEqual(
        live.settleScene(shaken)
      )
    }
  })

  test('settling twice changes nothing, cropped pictures included', () => {
    /**
     * Settled again, every object comes back as itself. A turned picture
     * not cropped may land a float ulp away: the live build places it from
     * where it is (its own drift, kept as it was).
     */
    const settles = (s: Scene, label: string) => {
      const again = settleScene(s)
      s.items.forEach((it, i) => {
        const turned = it.kind === 'image' && !it.crop && !!it.rotation
        if (!turned) expect(again.items[i], `${label} ${it.id}`).toBe(it)
        else expect(again.items[i].y).toBeCloseTo(it.y, 9)
      })
    }
    for (let seed = 1; seed <= 300; seed++) {
      const s = randomScene(seed, true)
      settles(s, `seed ${seed}`)
      const moved = {
        ...s,
        items: s.items.map((it) => ({ ...it, x: it.x + 0.1, y: it.y + 0.3 })),
      }
      settles(settleScene(moved), `seed ${seed} moved`)
    }
  })

  test('rolled back, the live build keeps every crop, mirroring and turn; forward again, the sets are laid out as here', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const s = randomScene(seed, true)
      const old = live.settleScene(s)
      for (const it of s.items) {
        if (it.kind !== 'image') continue
        const was = get(old, it.id)
        expect(
          [
            was.crop,
            was.flipX,
            was.flipY,
            was.rotation,
            was.w,
            was.h,
            was.sized,
          ],
          `seed ${seed} ${it.id}`
        ).toEqual([
          it.crop,
          it.flipX,
          it.flipY,
          it.rotation,
          it.w,
          it.h,
          it.sized,
        ])
      }
      // Equal up to float noise: a turned picture is placed from where it was.
      expect(rounded(settleScene(old)), `seed ${seed}`).toEqual(rounded(s))
    }
  })
})
