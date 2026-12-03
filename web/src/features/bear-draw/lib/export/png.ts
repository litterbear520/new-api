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

import { encodePng } from '../canvas/png-encode'
import type { Drawing } from './drawing'
import { paint } from './paint'

/*
 * 导出 PNG and JPEG (E-03, E-04): the whole drawing in one picture, at its
 * pictures' sharpness, as 合并图层 draws it.
 */

const JPEG_QUALITY = 0.92

/** The canvas as a PNG; the canvas is let go. */
export async function pngOf(canvas: HTMLCanvasElement): Promise<Blob> {
  try {
    return await encodePng(canvas)
  } finally {
    canvas.width = 0
  }
}

/** A file as a data: URL. */
export function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => resolve(String(reader.result)))
    reader.addEventListener('error', () => reject(reader.error))
    reader.readAsDataURL(blob)
  })
}

export async function png(d: Drawing): Promise<Blob> {
  return pngOf(await paint(d.layers, d.box, d.scale))
}

/** JPEG has no clear pixels: white shows where nothing is drawn. */
export async function jpeg(d: Drawing): Promise<Blob> {
  const canvas = await paint(d.layers, d.box, d.scale)
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('No 2D canvas')
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalCompositeOperation = 'destination-over'
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    return await canvasBlob(canvas, 'image/jpeg', JPEG_QUALITY)
  } finally {
    canvas.width = 0
  }
}
