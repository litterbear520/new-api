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

import { image } from '../lib/canvas-model'
import { regionOf } from '../lib/canvas/crop'
import { shownPixels } from '../lib/scene/look'
import { cropImage, validCrop } from '../lib/scene/ops'
import { loadProjectRecord, saveProject } from '../lib/storage'
import type { ImageItem, Item, Project, Rect01, Scene } from '../types'
import { cleanUp, picture, pointer, scene, showScene } from './canvas-fixture'
import {
  control,
  nextFrame,
  pickTool,
  showing,
} from './canvas-picture-bar.fixture'
import { fakeIndexedDb, type Row } from './fake-indexed-db'

/*
 * A crop is a part of the file, 0..1 and inside it (T-15). A mirrored
 * picture cropped up to an edge of what it shows works its part out as
 * 1 - x - w, which float arithmetic can land a hair below 0; storage then
 * dropped the crop and the picture came back stretched after a reload.
 * Crops are now kept inside the file where they are made, and storage
 * takes a crop a hair outside back in instead of dropping it.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))
const rows = new Map<string, Row>()
vi.stubGlobal('indexedDB', fakeIndexedDb(rows))

beforeEach(() => {
  rows.clear()
  localStorage.clear()
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  localStorage.clear()
})

const projectOf = (s: Scene): Project => ({
  id: 'p',
  title: 't',
  createdAt: 1,
  updatedAt: 1,
  cost: 0,
  messages: [],
  transcript: [],
  camera: null,
  scene: s,
})

/** The scene as another visit reads it: saved, then read back. */
async function reloaded(s: Scene): Promise<Scene> {
  expect((await saveProject(1, projectOf(s), null)).ok).toBe(true)
  const back = await loadProjectRecord('p')
  if (!back) throw new Error('not read')
  return back.project.scene
}

/** The scene as stored by a build that saved crops a hair outside. */
async function readStored(items: unknown[]): Promise<Scene> {
  rows.set('p', {
    id: 'p',
    uid: 1,
    rev: 1,
    title: 't',
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages: [],
    transcript: [],
    camera: null,
    scene: { v: 2, background: null, items },
  })
  const back = await loadProjectRecord('p')
  if (!back) throw new Error('not read')
  return back.project.scene
}

async function waitFor(ok: () => boolean) {
  for (let i = 0; i < 100 && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
  if (!ok()) throw new Error('timed out')
}

const inFile = (r: Rect01 | undefined) =>
  !!r &&
  [r.x, r.y, r.w, r.h].every((v) => v >= 0 && v <= 1) &&
  r.w > 0 &&
  r.h > 0 &&
  r.x + r.w <= 1 &&
  r.y + r.h <= 1

/** Opens 裁剪 on picture a from 更多 and waits for its form. */
async function openCrop(v: ReturnType<typeof showScene>) {
  await showing(v.cv, ['a'])
  pickTool(v.cv, 'Crop')
  await waitFor(() => !!v.cv.el.querySelector('.bd-cv-crop-form'))
  await nextFrame()
}

function corner(v: ReturnType<typeof showScene>, k: string): HTMLElement {
  const hd = v.cv.el.querySelector<HTMLElement>(
    `.bd-cv-crop [data-corner="${k}"]`
  )
  if (!hd) throw new Error('no handle')
  return hd
}

const square = (over: Partial<ImageItem>) =>
  scene([
    picture('a', {
      x: 0,
      y: 0,
      w: 1000,
      h: 1000,
      natural: { w: 1000, h: 1000 },
      ...over,
    }),
  ])

describe('a mirrored picture cropped up to an edge', () => {
  test('its crop stays in the file and comes back after a reload', async () => {
    const s = square({ flipX: true })
    const next = cropImage(
      s,
      'a',
      regionOf({ x: 64, y: 0, w: 936, h: 1000 }, 1000, 1000),
      image(s, 'a') as ImageItem
    )
    const it = image(next, 'a') as ImageItem
    expect(inFile(it.crop)).toBe(true)
    const back = image(await reloaded(next), 'a') as ImageItem
    expect(back.crop).toEqual(it.crop)
    expect({ w: back.w, h: back.h }).toEqual({ w: it.w, h: it.h })
  })

  test('the same crop of a picture not mirrored comes back too', async () => {
    const s = square({})
    const next = cropImage(
      s,
      'a',
      regionOf({ x: 64, y: 0, w: 936, h: 1000 }, 1000, 1000),
      image(s, 'a') as ImageItem
    )
    const it = image(next, 'a') as ImageItem
    expect((image(await reloaded(next), 'a') as ImageItem).crop).toEqual(
      it.crop
    )
  })

  test.each([
    ['at half size, the top-left handle 32 px in', 0.5, 32],
    ['at full size, the top-left handle 64 px in', 1, 64],
  ])(
    '水平翻转, %s, 裁剪, reload: the seen right 936 px stay',
    async (_name, s, move) => {
      // On screen at 100, 100, whole on the canvas with room for the form
      // under it: 裁剪 leaves the view where it is.
      const v = showScene(square({ flipX: true }), {
        camera: { x: 100, y: 100, s },
        size: [1400, 1300],
      })
      await openCrop(v)
      const nw = corner(v, 'nw')
      pointer(nw, 'pointerdown', 100, 100)
      pointer(nw, 'pointermove', 100 + move, 100)
      await nextFrame()
      pointer(nw, 'pointerup', 100 + move, 100)
      expect(control<HTMLInputElement>(v.cv, 'Crop width').value).toBe('936')
      expect(control<HTMLInputElement>(v.cv, 'Crop height').value).toBe('1000')
      control(v.cv, 'Apply').click()
      const it = image(v.scene(), 'a') as ImageItem
      expect(inFile(it.crop)).toBe(true)
      const back = image(await reloaded(v.scene()), 'a') as ImageItem
      expect(back.crop).toEqual(it.crop)
      expect({ w: back.w, h: back.h }).toEqual({ w: 936, h: 1000 })
    }
  )

  test('水平翻转 800 × 400, cropped to its seen right fifth: in the file after a reload', async () => {
    const v = showScene(
      scene([
        picture('a', {
          x: 200,
          y: 100,
          w: 800,
          h: 400,
          natural: { w: 800, h: 400 },
          flipX: true,
        }),
      ]),
      { camera: { x: 0, y: 0, s: 0.5 } }
    )
    await openCrop(v)
    // The top-left handle from (100, 50) to (420, 50): the seen right 160 px.
    const nw = corner(v, 'nw')
    pointer(nw, 'pointerdown', 100, 50)
    pointer(nw, 'pointermove', 420, 50)
    pointer(nw, 'pointerup', 420, 50)
    control(v.cv, 'Apply').click()
    const crop = (image(v.scene(), 'a') as ImageItem).crop
    expect(validCrop(crop) && inFile(crop)).toBe(true)
    expect(crop?.x).toBe(0)
    expect(crop?.w).toBeCloseTo(0.2, 12)
    const back = image(await reloaded(v.scene()), 'a') as ImageItem
    expect(back.crop).toEqual(crop)
  })
})

describe('reading a crop a hair outside the file', () => {
  const stored = (crop: Rect01) => ({
    ...picture('a', { natural: { w: 1000, h: 1000 }, sized: true }),
    w: 936,
    h: 1000,
    crop,
  })

  test('within 1e-9 of the file it is taken in, the picture keeps its shape', async () => {
    const s = await readStored([
      stored({ x: -1.1102230246251565e-16, y: 0, w: 0.936, h: 1 }),
      { ...stored({ x: 0.5, y: -1e-10, w: 0.5 + 1e-10, h: 1 }), id: 'b' },
    ])
    expect((image(s, 'a') as ImageItem).crop).toEqual({
      x: 0,
      y: 0,
      w: 0.936,
      h: 1,
    })
    expect(image(s, 'a')?.w).toBe(936)
    const b = (image(s, 'b') as ImageItem).crop
    expect(inFile(b)).toBe(true)
    expect(b?.y).toBe(0)
  })

  test('further out it is dropped as before', async () => {
    const s = await readStored([stored({ x: -0.01, y: 0, w: 0.5, h: 1 })])
    expect((image(s, 'a') as ImageItem).crop).toBeUndefined()
  })
})

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

describe('any crop of any picture (property)', () => {
  test('mirrored or not, turned or not, cropped once or twice, up to any edge: in the file, and the same after a reload', async () => {
    const r = rng(20261202)
    const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1))
    const SIDES = [1000, 1080, 1536, 1920]
    const side = () => (r() < 0.7 ? SIDES[int(0, 3)] : int(1, 4096))
    /** Where a side `size` long starts on one `full` long: often at an edge. */
    const start = (full: number, size: number) => {
      const edge = r()
      if (edge < 0.3) return 0
      if (edge < 0.6) return full - size
      return int(0, full - size)
    }
    /** A box in the W × H pixels shown. */
    const box = (W: number, H: number) => {
      const w = int(1, W)
      const h = int(1, H)
      return { x: start(W, w), y: start(H, h), w, h }
    }
    const made: Item[] = []
    for (let i = 0; i < 400; i++) {
      const nw = side()
      const nh = side()
      const first = picture(`p${i}`, {
        x: int(-500, 500),
        y: int(-500, 500),
        w: nw / 4,
        h: nh / 4,
        natural: { w: nw, h: nh },
        flipX: r() < 0.5 || undefined,
        flipY: r() < 0.5 || undefined,
        rotation: [0, 90, 180, 270, int(1, 359)][int(0, 4)] || undefined,
      })
      let s = scene([first])
      for (let round = 0, times = int(1, 2); round < times; round++) {
        const it = image(s, first.id) as ImageItem
        const { w: W, h: H } = shownPixels(it)
        const b = box(W, H)
        if (b.w === W && b.h === H) continue
        s = cropImage(s, first.id, regionOf(b, W, H), it)
        const crop = (image(s, first.id) as ImageItem).crop
        expect(
          inFile(crop),
          `case ${i} round ${round} ${JSON.stringify(crop)}`
        ).toBe(true)
        expect(validCrop(crop), `case ${i} round ${round}`).toBe(true)
      }
      made.push(...s.items)
    }
    const all = scene(made)
    const back = await reloaded(all)
    for (const it of all.items) {
      expect(image(back, it.id), it.id).toEqual(it)
    }
  })
})
