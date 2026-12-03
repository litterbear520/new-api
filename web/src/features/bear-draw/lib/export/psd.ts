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
import { type LayerTextData, type Layer as PsdLayer, writePsd } from 'ag-psd'

import { type Box, type Drawing, type Layer, rgbOf } from './drawing'
import { fitScale, paint } from './paint'

/*
 * PSD (E-10): a layer for each of the drawing's, words as text Photoshop
 * can edit (their words, font, size and colour), and the whole drawing as
 * the picture shown. All of it at most 8 million pixels: everything is
 * made smaller alike when it would be more.
 */

const MAX_PIXELS = 8_000_000

/** Photoshop names fonts by their PostScript names. */
const POSTSCRIPT: Record<string, string> = {
  Arial: 'ArialMT',
  'Courier New': 'CourierNewPSMT',
  'PingFang SC': 'PingFangSC-Regular',
}

/**
 * Editable words in the lines the canvas shows them in: the first line's
 * start, turned as on the canvas.
 */
function textOf(
  l: Extract<Layer, { kind: 'text' }>,
  box: Box,
  scale: number
): LayerTextData {
  const it = l.item
  const turn = ((it.rotation ?? 0) * Math.PI) / 180
  const cos = Math.cos(turn)
  const sin = Math.sin(turn)
  // The first line's baseline, from the object's centre, unturned.
  const dx = -it.w / 2
  const dy = -it.h / 2 + it.size
  const x = it.x + it.w / 2 + dx * cos - dy * sin
  const y = it.y + it.h / 2 + dx * sin + dy * cos
  return {
    text: l.lines.join('\n'),
    transform: [
      cos,
      sin,
      -sin,
      cos,
      (x - box.left) * scale,
      (y - box.top) * scale,
    ],
    style: {
      font: { name: POSTSCRIPT[l.family] ?? l.family },
      fontSize: it.size * scale,
      fillColor: rgbOf(it.color) ?? { r: 0, g: 0, b: 0 },
    },
  }
}

export async function psd(d: Drawing): Promise<Blob> {
  const { box } = d
  // The picture shown and every layer, each as paint sizes it.
  const boxes = [box, ...d.layers.map((l) => l.box)]
  const scale = fitScale(boxes, d.scale, MAX_PIXELS)
  const canvases: HTMLCanvasElement[] = []
  try {
    const merged = await paint(d.layers, box, scale)
    canvases.push(merged)
    const children: PsdLayer[] = []
    for (const l of d.layers) {
      const canvas = await paint([l], l.box, scale)
      canvases.push(canvas)
      children.push({
        name: l.name,
        left: Math.round((l.box.left - box.left) * scale),
        top: Math.round((l.box.top - box.top) * scale),
        canvas,
        ...(l.kind === 'text' ? { text: textOf(l, box, scale) } : {}),
      })
    }
    const bytes = writePsd(
      { width: merged.width, height: merged.height, canvas: merged, children },
      { noBackground: true }
    )
    return new Blob([bytes], { type: 'image/vnd.adobe.photoshop' })
  } finally {
    for (const c of canvases) c.width = 0
  }
}
