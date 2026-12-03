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

import type { Pixels } from '../lib/layer-split'
import { drawLook } from '../lib/picture-raster'

/*
 * Pixels for 拆分图层 and 合并图层 in jsdom, which draws nothing: a test
 * file mocks '../lib/picture-raster' (drawLook: vi.fn()) and calls these.
 * A canvas's PNG is the text "<width>x<height>".
 */

/** The replica's layer fixture: two blocks on white, 80 × 54. */
export function pixelsFixture(): Pixels {
  const p = {
    width: 80,
    height: 54,
    data: new Uint8ClampedArray(80 * 54 * 4).fill(255),
  }
  for (let y = 8; y < 36; y++) {
    for (let x = 8; x < 66; x++) {
      if (x >= 25 && x < 44) continue
      const at = 4 * (y * p.width + x)
      p.data[at + (x < 25 ? 0 : 2)] = 0
      p.data[at + 1] = 0
    }
  }
  return p
}

/** drawLook gives a canvas holding `pixels`. */
export function raster(pixels: Pixels) {
  vi.mocked(drawLook).mockImplementation(
    async () =>
      ({
        width: pixels.width,
        height: pixels.height,
        getContext: () => ({ getImageData: () => pixels }),
      }) as unknown as HTMLCanvasElement
  )
}

/** What was drawn on a 2D canvas, in order. */
export const drawn: string[] = []

/**
 * Canvases get a 2D context that notes what is drawn (drawn) and holds
 * the pixels put; their PNG is "<width>x<height>".
 */
export function canvas2d() {
  drawn.length = 0
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    function (this: HTMLCanvasElement) {
      const note =
        (name: string) =>
        (...args: unknown[]) =>
          drawn.push(
            `${name} ${args.filter((a) => typeof a !== 'object').join(' ')}`.trim()
          )
      return {
        createImageData: (w: number, h: number) => ({
          width: w,
          height: h,
          data: new Uint8ClampedArray(w * h * 4),
        }),
        putImageData: note('putImageData'),
        measureText: (s: string) => ({ width: [...s].length * 10 }),
        drawImage: (img: { id?: string }, ...rest: unknown[]) =>
          drawn.push(`drawImage ${img.id ?? ''} ${rest.join(' ')}`.trim()),
        fillRect: note('fillRect'),
        fillText: note('fillText'),
        fill: note('fill'),
        stroke: note('stroke'),
        rect: () => {},
        ellipse: () => {},
        beginPath: () => {},
        clip: () => {},
        save: () => {},
        restore: () => {},
        scale: () => {},
        translate: () => {},
        rotate: () => {},
      } as unknown as CanvasRenderingContext2D
    } as never
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    done: BlobCallback
  ) {
    done(new Blob([`${this.width}x${this.height}`], { type: 'image/png' }))
  })
}
