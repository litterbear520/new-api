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
import { canvasBlob } from '@/features/draw/lib/images'

import type { Adjustments, Rect01 } from '../types'
import type { AdjustRequest } from './adjust.worker'
import { adjustPixels } from './image-adjust'
import type { PictureLook } from './scene/look'
import { rotateVector } from './scene/rotation'

/*
 * A picture drawn as it looks on the canvas (scene/look.ts): for 下载 of a
 * picture cropped, adjusted, mirrored or turned there, for 矢量化, and for
 * the pixels the canvas shows of an adjusted picture. Loaded only then.
 */

/** How big a drawing may get: its longer side, and its pixels if they say more. */
export type Limits = { side: number; pixels?: number }

/** Browsers refuse bigger canvases (Safari: about 16.7 million pixels). */
const FULL: Limits = { side: 8192, pixels: 16_000_000 }
/** An adjusted picture on the canvas, and 调色's preview (T-25). */
export const ON_CANVAS: Limits = { side: 1200, pixels: 850_000 }
/** What 矢量化 traces (T-43). */
export const TO_TRACE: Limits = { side: 768, pixels: 380_000 }

/**
 * How the file becomes the picture as it looks: its part `part` (file
 * pixels) is cut out at `scale`, then drawn into a `width` × `height`
 * canvas through `matrix` (a, b, c, d, e, f as in setTransform), which
 * mirrors and turns it about the canvas's centre.
 */
export type RasterPlan = {
  part: { x: number; y: number; w: number; h: number }
  scale: number
  width: number
  height: number
  matrix: [number, number, number, number, number, number]
}

export function rasterPlan(
  look: PictureLook,
  fileW: number,
  fileH: number,
  limits: Limits = FULL
): RasterPlan {
  const { crop, flipX, flipY, rotation } = look
  const part = {
    x: crop.x * fileW,
    y: crop.y * fileH,
    w: Math.max(1, crop.w * fileW),
    h: Math.max(1, crop.h * fileH),
  }
  const across = rotateVector(1, 0, rotation)
  const down = rotateVector(0, 1, rotation)
  const turnedW = Math.abs(across.x) * part.w + Math.abs(down.x) * part.h
  const turnedH = Math.abs(across.y) * part.w + Math.abs(down.y) * part.h
  const scale = Math.min(
    1,
    limits.side / turnedW,
    limits.side / turnedH,
    limits.pixels ? Math.sqrt(limits.pixels / (turnedW * turnedH)) : 1
  )
  const width = Math.max(1, Math.round(turnedW * scale))
  const height = Math.max(1, Math.round(turnedH * scale))
  const pw = part.w * scale
  const ph = part.h * scale
  // The cut-out part's x and y axes once mirrored and turned.
  const sx = flipX ? -1 : 1
  const sy = flipY ? -1 : 1
  const a = across.x * sx
  const b = across.y * sx
  const c = down.x * sy
  const d = down.y * sy
  const e = width / 2 - (a * pw) / 2 - (c * ph) / 2
  const f = height / 2 - (b * pw) / 2 - (d * ph) / 2
  return { part, scale, width, height, matrix: [a, b, c, d, e, f] }
}

/** A picture's file, or an object URL of it (what the canvas holds). */
type Source = Blob | string

async function decode(source: Source): Promise<ImageBitmap | HTMLImageElement> {
  const file =
    typeof source === 'string' ? await (await fetch(source)).blob() : source
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file)
    } catch {
      // Fall through to an <img> for formats the bitmap path rejects.
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

function canvas2d(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('No 2D canvas')
  ctx.imageSmoothingQuality = 'high'
  return { canvas, ctx }
}

/** Off when the browser has no workers, or this one could not start. */
let workers = typeof Worker === 'function'

async function adjustInWorker(
  pixels: ImageData,
  settings: Adjustments
): Promise<ImageData | null> {
  const worker = new Worker(new URL('./adjust.worker.ts', import.meta.url), {
    type: 'module',
  })
  try {
    return await new Promise<ImageData | null>((resolve) => {
      worker.addEventListener(
        'message',
        (e: MessageEvent<{ pixels: ImageData }>) => resolve(e.data.pixels)
      )
      worker.addEventListener('messageerror', () => resolve(null))
      worker.addEventListener('error', () => {
        workers = false
        resolve(null)
      })
      const request: AdjustRequest = { pixels, settings }
      worker.postMessage(request, [pixels.data.buffer])
    })
  } finally {
    worker.terminate()
  }
}

/**
 * 调色 of what the canvas holds: in a worker, so that the page keeps
 * moving; here when there is none (the pixels are read again, as the
 * worker took them).
 */
async function adjustCanvas(
  ctx: CanvasRenderingContext2D,
  settings: Adjustments
) {
  const { width, height } = ctx.canvas
  if (workers) {
    const done = await adjustInWorker(
      ctx.getImageData(0, 0, width, height),
      settings
    ).catch(() => null)
    if (done) {
      ctx.putImageData(done, 0, 0)
      return
    }
  }
  const pixels = ctx.getImageData(0, 0, width, height)
  adjustPixels(pixels, settings)
  ctx.putImageData(pixels, 0, 0)
}

/**
 * The picture as it looks, at most `limits` big: its part cut out and
 * adjusted, then mirrored and turned (turned corners stay clear). The
 * caller lets the canvas go (width 0).
 */
export async function drawLook(
  source: Source,
  look: PictureLook,
  limits: Limits = FULL
): Promise<HTMLCanvasElement> {
  const src = await decode(source)
  let cut: HTMLCanvasElement | null = null
  try {
    const plan = rasterPlan(look, src.width, src.height, limits)
    const { part, scale } = plan
    const piece = canvas2d(
      Math.max(1, Math.round(part.w * scale)),
      Math.max(1, Math.round(part.h * scale))
    )
    cut = piece.canvas
    piece.ctx.drawImage(
      src,
      part.x,
      part.y,
      part.w,
      part.h,
      0,
      0,
      cut.width,
      cut.height
    )
    // 调色 works on the cut-out part, before it is mirrored and turned.
    if (look.adjustments) await adjustCanvas(piece.ctx, look.adjustments)
    if (!look.flipX && !look.flipY && !look.rotation) {
      const whole = cut
      cut = null
      return whole
    }
    const out = canvas2d(plan.width, plan.height)
    out.ctx.setTransform(...plan.matrix)
    out.ctx.drawImage(cut, 0, 0, part.w * scale, part.h * scale)
    return out.canvas
  } finally {
    if ('close' in src) src.close()
    // Safari keeps canvas memory until the size is set to nothing.
    if (cut) cut.width = 0
  }
}

/** The picture as it looks, as a PNG at its file's pixels (at most `limits`). */
export async function drawPicture(
  file: Blob,
  look: PictureLook,
  limits: Limits = FULL
): Promise<Blob> {
  const canvas = await drawLook(file, look, limits)
  try {
    return await canvasBlob(canvas, 'image/png')
  } finally {
    canvas.width = 0
  }
}

/**
 * The part of the file a picture shows, with its 调色, as the canvas
 * shows it (unturned: the canvas mirrors and turns it).
 */
export function adjustedPart(
  source: Source,
  crop: Rect01,
  adjustments: Adjustments
): Promise<HTMLCanvasElement> {
  const look = { crop, adjustments, flipX: false, flipY: false, rotation: 0 }
  return drawLook(source, look, ON_CANVAS)
}
