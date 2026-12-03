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
import type { Drawing, Layer } from './drawing'
import { FRAME_RADIUS, LINE_HEIGHT, SHAPE_TEXT } from './paint'
import { dataUrl, pngOf } from './png'

/*
 * SVG and HTML (E-05, E-06): words stay words (a text element, a tspan a
 * line), pictures are PNGs inside, shapes, lines and frames are rect and
 * ellipse elements; what is turned on the canvas is turned here too.
 */

const ESC: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
}

/** Text safe inside an element or a quoted attribute. */
export const esc = (v: string) => v.replaceAll(/[&<>"']/g, (c) => ESC[c])

const num = (v: number) => String(Math.round(v * 100) / 100)

/** Attributes, skipping those without a value. */
function attrs(list: Record<string, string | number | undefined>): string {
  return Object.entries(list)
    .flatMap(([k, v]) => {
      if (v === undefined || v === '') return []
      return [`${k}="${typeof v === 'number' ? num(v) : esc(v)}"`]
    })
    .join(' ')
}

function lines(
  list: readonly string[],
  x: number,
  top: number,
  size: number
): string {
  const step = size * LINE_HEIGHT
  return list
    .map(
      (line, i) =>
        `<tspan ${attrs({ x, y: top + (i + 0.5) * step })}>${esc(line)}</tspan>`
    )
    .join('')
}

/** A layer drawn in its own box from 0, 0 (turned and placed by its g). */
function body(layer: Exclude<Layer, { kind: 'picture' }>, clip: string) {
  const { w, h } = layer.item
  if (layer.kind === 'line') {
    return `<rect ${attrs({ width: w, height: h, fill: layer.item.color })}/>`
  }
  if (layer.kind === 'frame') {
    const { color, strokeColor } = layer.item
    const r = color ? 0 : FRAME_RADIUS
    const fill = color
      ? `<rect ${attrs({ width: w, height: h, fill: color })}/>`
      : ''
    const edge = strokeColor
      ? `<rect ${attrs({ x: 0.5, y: 0.5, width: w - 1, height: h - 1, rx: r ? r - 0.5 : undefined, fill: 'none', stroke: strokeColor, 'stroke-width': 1 })}/>`
      : ''
    return fill + edge
  }
  const cut = `<clipPath id="${clip}"><rect ${attrs({ width: w, height: h })}/></clipPath>`
  const text = (
    list: readonly string[],
    font: string,
    size: number,
    fill: string,
    centred: boolean,
    top: number
  ) =>
    `<text ${attrs({
      'clip-path': `url(#${clip})`,
      'xml:space': 'preserve',
      'font-family': font,
      'font-size': size,
      fill,
      'dominant-baseline': 'middle',
      'text-anchor': centred ? 'middle' : undefined,
    })}>${lines(list, centred ? w / 2 : 0, top, size)}</text>`
  if (layer.kind === 'text') {
    const { size, color } = layer.item
    return cut + text(layer.lines, layer.font, size, color, false, 0)
  }
  const { shape, color, strokeColor } = layer.item
  const round = shape === 'ellipse'
  const outline = (inset: number, more: Record<string, string | number>) =>
    round
      ? `<ellipse ${attrs({ cx: w / 2, cy: h / 2, rx: w / 2 - inset, ry: h / 2 - inset, ...more })}/>`
      : `<rect ${attrs({ x: inset, y: inset, width: w - 2 * inset, height: h - 2 * inset, ...more })}/>`
  // The canvas draws the edge 2 px inside the shape.
  const edge = strokeColor
    ? outline(1, { fill: 'none', stroke: strokeColor, 'stroke-width': 2 })
    : ''
  const { size, padding } = SHAPE_TEXT
  const step = size * LINE_HEIGHT
  const top = padding + (h - 2 * padding - layer.lines.length * step) / 2
  const words = layer.lines.length
    ? text(layer.lines, layer.font, size, layer.ink, true, top)
    : ''
  return cut + outline(0, { fill: color }) + edge + words
}

async function part(layer: Layer, i: number, d: Drawing): Promise<string> {
  const { left, top } = d.box
  if (layer.kind === 'picture') {
    const href = await dataUrl(await pngOf(await layer.raster(Infinity)))
    const b = layer.box
    return `<image ${attrs({ x: b.left - left, y: b.top - top, width: b.w, height: b.h, preserveAspectRatio: 'none', href })}/>`
  }
  const it = layer.item
  const turn = it.rotation
    ? ` rotate(${num(it.rotation)} ${num(it.w / 2)} ${num(it.h / 2)})`
    : ''
  const at = `translate(${num(it.x - left)} ${num(it.y - top)})${turn}`
  return `<g ${attrs({ transform: at })}>${body(layer, `bd-clip-${i}`)}</g>`
}

export async function svgText(d: Drawing): Promise<string> {
  const parts: string[] = []
  for (const [i, layer] of d.layers.entries()) {
    parts.push(await part(layer, i, d))
  }
  const { w, h } = d.box
  const size = attrs({ width: w, height: h })
  return `<svg xmlns="http://www.w3.org/2000/svg" ${size} viewBox="0 0 ${num(w)} ${num(h)}">${parts.join('')}</svg>`
}

export async function svg(d: Drawing): Promise<Blob> {
  return new Blob([await svgText(d)], { type: 'image/svg+xml' })
}

/** The SVG in a page of its own, named after the project. */
export async function html(d: Drawing): Promise<Blob> {
  const page = [
    '<!doctype html>',
    '<html><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${esc(d.name)}</title>`,
    '<style>body{margin:0}svg{display:block;max-width:100%;height:auto}</style>',
    `</head><body>${await svgText(d)}</body></html>`,
  ].join('')
  return new Blob([page], { type: 'text/html' })
}
