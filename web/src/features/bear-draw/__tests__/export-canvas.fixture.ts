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
import { vi } from 'vitest'

import type { CanvasView } from '../lib/export/drawing'
import { drawLook } from '../lib/picture-raster'
import { KIND_NAMES } from '../lib/scene/names'
import type { ImageItem } from '../types'

/*
 * Exports in jsdom, which draws nothing. A test file mocks
 * '../lib/picture-raster' (drawLook: vi.fn()) and calls exportCanvas():
 * every canvas notes what is drawn on it (drawnOn), its pixels read as
 * opaque white, and it encodes as a real 1 × 1 PNG (or JPEG bytes), so
 * that the libraries that read them back can.
 */

const PNG_1X1 = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='
  ),
  (c) => c.charCodeAt(0)
)
const JPEG_START = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0)

const logs = new WeakMap<HTMLCanvasElement, string[]>()

/** What was drawn on the canvas, in order ("fillText Hi 0 15 #222222"). */
export const drawnOn = (canvas: HTMLCanvasElement) => logs.get(canvas) ?? []

/** Every canvas made, in order. */
export const made: HTMLCanvasElement[] = []

const word = (v: unknown) =>
  typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v)

export function exportCanvas() {
  made.length = 0
  const create = document.createElement.bind(document)
  vi.spyOn(document, 'createElement').mockImplementation(((
    tag: string,
    opts?: ElementCreationOptions
  ) => {
    const el = create(tag, opts)
    if (el instanceof HTMLCanvasElement) made.push(el)
    return el
  }) as typeof document.createElement)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    function (this: HTMLCanvasElement) {
      const log = logs.get(this) ?? []
      logs.set(this, log)
      const ctx: Record<string, unknown> = {
        canvas: this,
        fillStyle: '#000',
        globalCompositeOperation: 'source-over',
      }
      const note =
        (name: string, paint = false) =>
        (...args: unknown[]) => {
          const shown = args.filter((a) => typeof a !== 'object').map(word)
          if (paint) shown.push(String(ctx.fillStyle))
          if (paint && ctx.globalCompositeOperation !== 'source-over') {
            shown.push(String(ctx.globalCompositeOperation))
          }
          log.push([name, ...shown].join(' '))
        }
      const pixels = (w: number, h: number, fill: number) => ({
        width: w,
        height: h,
        data: new Uint8ClampedArray(w * h * 4).fill(fill),
      })
      Object.assign(ctx, {
        getImageData: (_x: number, _y: number, w: number, h: number) =>
          pixels(w, h, 255),
        createImageData: (w: number, h: number) => pixels(w, h, 0),
        putImageData: () => {},
        measureText: (s: string) => ({ width: [...s].length * 10 }),
        drawImage: (img: HTMLCanvasElement, ...rest: unknown[]) =>
          log.push(
            ['drawImage', img.dataset.look ?? '', ...rest.map(word)].join(' ')
          ),
        fillRect: note('fillRect', true),
        fillText: note('fillText', true),
        fill: note('fill', true),
        stroke: note('stroke'),
        rotate: note('rotate'),
        scale: note('scale'),
        translate: note('translate'),
        setTransform: note('setTransform'),
        rect: () => {},
        roundRect: () => {},
        ellipse: () => {},
        beginPath: () => {},
        clip: () => {},
        save: () => {},
        restore: () => {},
      })
      return ctx as unknown as CanvasRenderingContext2D
    } as never
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
    (done: BlobCallback, type?: string) => {
      const jpeg = type === 'image/jpeg'
      done(
        new Blob([(jpeg ? JPEG_START : PNG_1X1) as BlobPart], {
          type: jpeg ? 'image/jpeg' : 'image/png',
        })
      )
    }
  )
  // A picture as it looks: a canvas as big as its limits allow, at most
  // its file's size, that says which file it is when drawn.
  vi.mocked(drawLook).mockImplementation(async (url, _look, limits) => {
    const canvas = create('canvas')
    const side = Math.min(limits?.side ?? 8192, 1600)
    canvas.width = side
    canvas.height = side
    canvas.dataset.look = String(url)
    return canvas
  })
}

/** The page's view: its font, the user's own lines and boxes, files in memory, English names. */
export const view: CanvasView = {
  font: '"PingFang SC", sans-serif',
  lines: () => null,
  tall: () => 0,
  file: (it: ImageItem) => async () => (it.img ? `blob:${it.img.id}` : null),
  kinds: { ...KIND_NAMES },
}
