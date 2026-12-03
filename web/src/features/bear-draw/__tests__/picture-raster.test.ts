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
import { afterEach, describe, expect, test, vi } from 'vitest'

import { drawPicture } from '../lib/picture-raster'
import { type RasterPlan, rasterPlan } from '../lib/raster-plan'
import { type PictureLook, WHOLE } from '../lib/scene/look'

/*
 * A picture drawn as it looks on the canvas, for 下载 (T-33): its part of
 * the file, mirrored and turned, at the file's pixels. The replica's
 * browser test checks the pixels of a red | blue picture; here the same
 * cases check where the file's points land in what is drawn.
 */

const look = (over: Partial<PictureLook> = {}): PictureLook => ({
  crop: WHOLE,
  flipX: false,
  flipY: false,
  rotation: 0,
  ...over,
})

/** Where a point of the file ends up in the drawn picture. */
function landsAt(plan: RasterPlan, fx: number, fy: number) {
  const [a, b, c, d, e, f] = plan.matrix
  const x = (fx - plan.part.x) * plan.scale
  const y = (fy - plan.part.y) * plan.scale
  return { x: a * x + c * y + e, y: b * x + d * y + f }
}

const round = (p: { x: number; y: number }) => ({
  x: Math.round(p.x * 1e6) / 1e6 + 0,
  y: Math.round(p.y * 1e6) / 1e6 + 0,
})

describe('where the file goes (100 × 50: red left half, blue right half)', () => {
  test('as it is: the same size, the same places', () => {
    const plan = rasterPlan(look(), 100, 50)
    expect([plan.width, plan.height]).toEqual([100, 50])
    expect(round(landsAt(plan, 25, 25))).toEqual({ x: 25, y: 25 })
  })

  test('a quarter turn: 50 × 100, red on top, blue at the bottom (replica)', () => {
    const plan = rasterPlan(look({ rotation: 90 }), 100, 50)
    expect([plan.width, plan.height]).toEqual([50, 100])
    // The file's top-left corner goes to the top right.
    expect(round(landsAt(plan, 0, 0))).toEqual({ x: 50, y: 0 })
    expect(landsAt(plan, 25, 25).y).toBeLessThan(50)
    expect(landsAt(plan, 75, 25).y).toBeGreaterThan(50)
  })

  test('mirrored, then its left half kept: 50 × 50, all blue (replica)', () => {
    // The left half as seen is the file's right half.
    const plan = rasterPlan(
      look({ crop: { x: 0.5, y: 0, w: 0.5, h: 1 }, flipX: true }),
      100,
      50
    )
    expect([plan.width, plan.height]).toEqual([50, 50])
    expect(plan.part).toEqual({ x: 50, y: 0, w: 50, h: 50 })
    // The file's right edge shows on the left.
    expect(round(landsAt(plan, 100, 0))).toEqual({ x: 0, y: 0 })
    expect(round(landsAt(plan, 50, 50))).toEqual({ x: 50, y: 50 })
  })

  test('upside down: the top row at the bottom', () => {
    const plan = rasterPlan(look({ flipY: true }), 100, 50)
    expect(round(landsAt(plan, 0, 0))).toEqual({ x: 0, y: 50 })
  })

  test('any turn and mirroring: the part fills the picture and no corner falls outside', () => {
    let seed = 3
    const r = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0
      return seed / 2 ** 32
    }
    for (let i = 0; i < 200; i++) {
      const W = 20 + Math.floor(r() * 3000)
      const H = 20 + Math.floor(r() * 3000)
      const cw = 0.1 + r() * 0.9
      const ch = 0.1 + r() * 0.9
      const l = look({
        crop: { x: r() * (1 - cw), y: r() * (1 - ch), w: cw, h: ch },
        flipX: r() < 0.5,
        flipY: r() < 0.5,
        rotation: r() * 360,
      })
      const plan = rasterPlan(l, W, H)
      const { x, y, w, h } = plan.part
      const corners = [
        landsAt(plan, x, y),
        landsAt(plan, x + w, y),
        landsAt(plan, x, y + h),
        landsAt(plan, x + w, y + h),
      ]
      const xs = corners.map((p) => p.x)
      const ys = corners.map((p) => p.y)
      expect(Math.min(...xs), `${i}`).toBeCloseTo(0, 0)
      expect(Math.min(...ys), `${i}`).toBeCloseTo(0, 0)
      expect(Math.abs(Math.max(...xs) - plan.width), `${i}`).toBeLessThan(1)
      expect(Math.abs(Math.max(...ys) - plan.height), `${i}`).toBeLessThan(1)
    }
  })

  test('a very big picture is drawn smaller than the browsers’ canvas limit', () => {
    const plan = rasterPlan(look({ rotation: 45 }), 9000, 9000)
    expect(plan.width).toBeLessThanOrEqual(8192)
    expect(plan.width * plan.height).toBeLessThanOrEqual(16_000_000)
    expect(plan.scale).toBeLessThan(1)
  })
})

describe('drawPicture', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  test('cuts the part out, then mirrors and turns it into a PNG, and lets the canvases go', async () => {
    const bitmap = { width: 100, height: 50, close: vi.fn() }
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => bitmap)
    )
    const calls: Array<{
      canvas: HTMLCanvasElement
      op: string
      args: unknown[]
    }> = []
    const made: HTMLCanvasElement[] = []
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      function (this: HTMLCanvasElement) {
        made.push(this)
        const log =
          (op: string) =>
          (...args: unknown[]) =>
            calls.push({ canvas: this, op, args })
        return {
          drawImage: log('drawImage'),
          setTransform: log('setTransform'),
          imageSmoothingQuality: 'low',
        } as never
      }
    )
    const sizes: number[][] = []
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
      function (this: HTMLCanvasElement, cb: BlobCallback, type?: string) {
        sizes.push([this.width, this.height])
        cb(new Blob(['png'], { type: type ?? '' }))
      }
    )
    const l = look({ crop: { x: 0.5, y: 0, w: 0.5, h: 1 }, rotation: 90 })
    const png = await drawPicture(new Blob(['file']), l)
    expect(png.type).toBe('image/png')
    // The part (the right half), then the quarter turn: 50 × 50.
    expect(sizes).toEqual([[50, 50]])
    expect(calls[0].op).toBe('drawImage')
    expect(calls[0].args.slice(1, 5)).toEqual([50, 0, 50, 50])
    expect(calls[1]).toMatchObject({
      op: 'setTransform',
      args: rasterPlan(l, 100, 50).matrix,
    })
    expect(calls[2].args[0]).toBe(made[0])
    expect(bitmap.close).toHaveBeenCalled()
    expect(made.every((c) => c.width === 0)).toBe(true)
  })
})
