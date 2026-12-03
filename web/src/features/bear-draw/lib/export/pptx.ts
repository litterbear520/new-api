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
import PptxGenJS from 'pptxgenjs'

import type { Item } from '../../types'
import { type Box, type Drawing, type Layer, rgbOf } from './drawing'
import { LINE_HEIGHT, SHAPE_TEXT, paint } from './paint'
import { dataUrl, pngOf } from './png'

/*
 * PPTX (E-08, E-09): a slide for each of the drawing's pages, 12 inches
 * wide, each page fitted in the middle. As pictures, a slide holds its
 * page as one; with editable words, every layer is its own: words in
 * text boxes, pictures apart, shapes, lines and frames as shapes.
 */

const WIDTH = 12
const TYPE =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation'

type Slide = ReturnType<PptxGenJS['addSlide']>
/** Inches for a box of the page, and points for a length of it. */
type Place = {
  at: (b: Box) => { x: number; y: number; w: number; h: number }
  pt: (units: number) => number
}

const hex = (color: string | undefined) => {
  const c = color ? rgbOf(color) : null
  if (!c) return null
  return ((c.r << 16) | (c.g << 8) | c.b)
    .toString(16)
    .padStart(6, '0')
    .toUpperCase()
}

const none = { type: 'none' as const }
/** A fill of `c`; none for no colour, or one PowerPoint can't take. */
const solid = (c: string | undefined) => {
  const color = hex(c)
  return color ? { color } : none
}
/** An edge `width` points wide of `c`; none for no colour. */
const edgeOf = (c: string | undefined, width: number) => {
  const color = hex(c)
  return color ? { color, width } : none
}

/** The object's box before it is turned (PowerPoint turns it about its centre). */
const boxOf = (it: Item): Box => ({ left: it.x, top: it.y, w: it.w, h: it.h })

async function deck(
  d: Drawing,
  fill: (
    slide: Slide,
    page: Drawing['pages'][number],
    p: Place
  ) => Promise<void>,
  pptx = new PptxGenJS()
): Promise<Blob> {
  const first = d.pages[0].box
  const height = Math.max(1, Math.min(48, (WIDTH * first.h) / first.w))
  pptx.defineLayout({ name: 'Canvas', width: WIDTH, height })
  pptx.layout = 'Canvas'
  pptx.title = d.name
  for (const page of d.pages) {
    const box = page.box
    const s = Math.min(WIDTH / box.w, height / box.h)
    const left = (WIDTH - box.w * s) / 2
    const top = (height - box.h * s) / 2
    const place: Place = {
      at: (b) => ({
        x: left + (b.left - box.left) * s,
        y: top + (b.top - box.top) * s,
        w: b.w * s,
        h: b.h * s,
      }),
      pt: (units) => units * s * 72,
    }
    await fill(pptx.addSlide(), page, place)
  }
  const out = await pptx.write({ outputType: 'arraybuffer' })
  return new Blob([out as BlobPart], { type: TYPE })
}

/** Each page as one picture. */
export function pptx(d: Drawing): Promise<Blob> {
  return deck(d, async (slide, page, p) => {
    const png = await pngOf(await paint(page.layers, page.box, d.scale))
    slide.addImage({ data: await dataUrl(png), ...p.at(page.box) })
  })
}

async function addLayer(pptx: PptxGenJS, slide: Slide, l: Layer, p: Place) {
  if (l.kind === 'picture') {
    const png = await pngOf(await l.raster(Infinity))
    slide.addImage({ data: await dataUrl(png), ...p.at(l.box) })
    return
  }
  const it = l.item
  const at = { ...p.at(boxOf(it)), rotate: it.rotation || undefined }
  if (l.kind === 'text') {
    slide.addText(l.item.text, {
      ...at,
      fontFace: l.family,
      fontSize: Math.max(1, Math.min(400, p.pt(l.item.size))),
      color: hex(l.item.color) ?? '000000',
      margin: 0,
      align: 'left',
      valign: 'top',
      lineSpacingMultiple: LINE_HEIGHT,
    })
    return
  }
  if (l.kind === 'line') {
    slide.addShape(pptx.ShapeType.rect, {
      ...at,
      fill: solid(l.item.color),
      line: none,
    })
    return
  }
  if (l.kind === 'frame') {
    slide.addShape(pptx.ShapeType.rect, {
      ...at,
      fill: solid(l.item.color),
      line: edgeOf(l.item.strokeColor, p.pt(1)),
    })
    return
  }
  const { shape, color, strokeColor, text } = l.item
  const look = {
    ...at,
    shape: shape === 'ellipse' ? pptx.ShapeType.ellipse : pptx.ShapeType.rect,
    fill: solid(color),
    line: edgeOf(strokeColor, p.pt(2)),
  }
  if (!text) {
    slide.addShape(look.shape, look)
    return
  }
  slide.addText(text, {
    ...look,
    fontFace: l.family,
    fontSize: Math.max(1, Math.min(400, p.pt(SHAPE_TEXT.size))),
    color: hex(l.ink) ?? '1F1F1F',
    margin: p.pt(SHAPE_TEXT.padding),
    align: 'center',
    valign: 'middle',
    lineSpacingMultiple: LINE_HEIGHT,
  })
}

/** Every layer on its own: words stay words. */
export function editablePptx(d: Drawing): Promise<Blob> {
  const pptx = new PptxGenJS()
  return deck(
    d,
    async (slide, page, p) => {
      for (const l of page.layers) await addLayer(pptx, slide, l, p)
    },
    pptx
  )
}
