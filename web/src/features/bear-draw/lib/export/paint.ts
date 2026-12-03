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
import type { Item } from '../../types'
import type { Box, Layer } from './drawing'

/*
 * Layers drawn into one picture as the canvas shows them: the one place
 * for it (合并图层 and every format that holds pixels). A drawing never
 * gets bigger than browsers allow (E-14).
 */

/** Browsers refuse bigger canvases (Safari: about 16.7 million pixels). */
export const MAX_SIDE = 8192
export const MAX_PIXELS = 16_000_000

/** How the canvas sets words (canvas.css .bd-cv-text, .bd-cv-shape-text). */
export const LINE_HEIGHT = 1.25
export const SHAPE_TEXT = { size: 24, padding: 8 }
/** canvas.css .bd-cv-frame: a frame without a fill has round corners. */
export const FRAME_RADIUS = 28

/** The canvas `box` takes at `s` pixels a unit: whole pixels, at least 1. */
function canvasSize(box: Box, s: number): { w: number; h: number } {
  // 20000 × (8192 / 20000) can come out a hair over 8192.
  const side = (units: number) => Math.max(1, Math.ceil(units * s - 1e-6))
  return { w: side(box.w), h: side(box.h) }
}

/**
 * An s at which canvases of `boxes`, sized by canvasSize, hold at most
 * `pixels` in all. Each side rounds up by less than 1, so the largest s
 * with Σ (w s + 1)(h s + 1) ≤ pixels.
 */
function within(boxes: readonly Box[], pixels: number): number {
  let a = 0
  let b = 0
  for (const box of boxes) {
    a += box.w * box.h
    b += box.w + box.h
  }
  if (!a) return Infinity
  const n = boxes.length
  return (-b + Math.sqrt(b * b + 4 * a * (pixels - n))) / (2 * a)
}

/**
 * `scale` made small enough that a canvas of each of `boxes`, sized by
 * canvasSize, stays within 8192 a side and 16 million pixels, and all of
 * them together within `pixels` (PSD: 8 million).
 */
export function fitScale(
  boxes: readonly Box[],
  scale: number,
  pixels = MAX_PIXELS
): number {
  const each = boxes.map((box) =>
    Math.min(MAX_SIDE / box.w, MAX_SIDE / box.h, within([box], MAX_PIXELS))
  )
  return Math.min(scale, ...each, within(boxes, pixels))
}

type Turnable = Pick<Item, 'x' | 'y' | 'w' | 'h' | 'rotation'>

/** Draws about the object's centre, turned as it is; `draw` in its own box from 0, 0. */
function turned(ctx: CanvasRenderingContext2D, it: Turnable, draw: () => void) {
  ctx.save()
  ctx.translate(it.x + it.w / 2, it.y + it.h / 2)
  if (it.rotation) ctx.rotate((it.rotation * Math.PI) / 180)
  ctx.translate(-it.w / 2, -it.h / 2)
  draw()
  ctx.restore()
}

function words(
  ctx: CanvasRenderingContext2D,
  lines: readonly string[],
  size: number,
  box: { x: number; y: number; w: number; h: number },
  centred: boolean
) {
  const step = size * LINE_HEIGHT
  const top = centred ? box.y + (box.h - lines.length * step) / 2 : box.y
  ctx.textBaseline = 'middle'
  ctx.textAlign = centred ? 'center' : 'left'
  const x = centred ? box.x + box.w / 2 : box.x
  lines.forEach((line, i) => ctx.fillText(line, x, top + (i + 0.5) * step))
}

function drawObject(
  ctx: CanvasRenderingContext2D,
  layer: Exclude<Layer, { kind: 'picture' }>
) {
  const it = layer.item
  turned(ctx, it, () => {
    if (layer.kind === 'line') {
      ctx.fillStyle = layer.item.color
      ctx.fillRect(0, 0, it.w, it.h)
      return
    }
    if (layer.kind === 'frame') {
      const { color, strokeColor } = layer.item
      ctx.beginPath()
      const r = color ? 0 : FRAME_RADIUS
      if (r && ctx.roundRect) ctx.roundRect(0, 0, it.w, it.h, r)
      else ctx.rect(0, 0, it.w, it.h)
      if (color) {
        ctx.fillStyle = color
        ctx.fill()
      }
      if (strokeColor) {
        // The canvas draws it 1 px inside the frame's edge.
        ctx.save()
        ctx.clip()
        ctx.lineWidth = 2
        ctx.strokeStyle = strokeColor
        ctx.stroke()
        ctx.restore()
      }
      return
    }
    ctx.beginPath()
    ctx.rect(0, 0, it.w, it.h)
    ctx.clip()
    if (layer.kind === 'text') {
      ctx.font = `${layer.item.size}px ${layer.font}`
      ctx.fillStyle = layer.item.color
      const box = { x: 0, y: 0, w: it.w, h: it.h }
      words(ctx, layer.lines, layer.item.size, box, false)
      return
    }
    const shape = layer.item
    ctx.beginPath()
    if (shape.shape === 'ellipse') {
      ctx.ellipse(it.w / 2, it.h / 2, it.w / 2, it.h / 2, 0, 0, Math.PI * 2)
    } else {
      ctx.rect(0, 0, it.w, it.h)
    }
    ctx.fillStyle = shape.color
    ctx.fill()
    if (shape.strokeColor) {
      // The canvas draws it 2 px inside the shape's edge.
      ctx.save()
      ctx.clip()
      ctx.lineWidth = 4
      ctx.strokeStyle = shape.strokeColor
      ctx.stroke()
      ctx.restore()
    }
    if (layer.lines.length) {
      const { size, padding } = SHAPE_TEXT
      ctx.font = `${size}px ${layer.font}`
      ctx.fillStyle = layer.ink
      const box = {
        x: padding,
        y: padding,
        w: it.w - 2 * padding,
        h: it.h - 2 * padding,
      }
      words(ctx, layer.lines, size, box, true)
    }
  })
}

/**
 * The layers drawn over `box` at `scale` pixels a unit (less when the
 * canvas would be too big), in their order. The caller lets the canvas go
 * (width 0).
 */
export async function paint(
  layers: readonly Layer[],
  box: Box,
  scale: number
): Promise<HTMLCanvasElement> {
  const s = fitScale([box], scale)
  const size = canvasSize(box, s)
  const canvas = document.createElement('canvas')
  canvas.width = size.w
  canvas.height = size.h
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('No 2D canvas')
    ctx.imageSmoothingQuality = 'high'
    ctx.scale(s, s)
    ctx.translate(-box.left, -box.top)
    for (const layer of layers) {
      if (layer.kind !== 'picture') {
        drawObject(ctx, layer)
        continue
      }
      const look = await layer.raster(s)
      const at = layer.box
      ctx.drawImage(look, at.left, at.top, at.w, at.h)
      look.width = 0
    }
    return canvas
  } catch (err) {
    canvas.width = 0
    throw err
  }
}
