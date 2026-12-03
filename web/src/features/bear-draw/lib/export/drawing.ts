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
import type {
  FrameItem,
  ImageItem,
  Item,
  LineItem,
  Scene,
  ShapeItem,
  TextItem,
} from '../../types'
import type { Ctx } from '../canvas/context'
import { inkOn } from '../canvas/objects'
import { laidOutLines } from '../canvas/text-lines'
import { drawLook } from '../picture-raster'
import type { Bounds } from '../scene/layout'
import { pictureLook } from '../scene/look'
import { type KindName, kindOf, withoutKey } from '../scene/names'
import {
  type Selection,
  selectedItems,
  selectionRoots,
  withDescendants,
} from '../scene/ops'
import { rotatedBox, rotateVector } from '../scene/rotation'

/*
 * What an export draws (E-01 to E-15): the canvas, or what is selected
 * with all it holds, as a list of layers in stacking order, each as the
 * canvas shows it. Every format reads only this list; this file is the one
 * place that reads the scene, the page and the stored pictures for it.
 */

/** Canvas units: x, y of the top-left corner, width, height. */
export type Box = Bounds

export type Layer =
  | {
      kind: 'picture'
      id: string
      name: string
      /** The turned picture's upright box. */
      box: Box
      /**
       * The picture as it looks (cropped, adjusted, mirrored, turned) at
       * `scale` pixels a unit, never more than its file has; Infinity: its
       * file's. The caller lets the canvas go (width 0).
       */
      raster: (scale: number) => Promise<HTMLCanvasElement>
    }
  | {
      kind: 'text'
      id: string
      name: string
      box: Box
      /** Its `text` written as a file can hold it (`plain`). */
      item: TextItem
      /** The lines the canvas shows, and the font it sets them in. */
      lines: string[]
      font: string
      /** The font a document names (PPTX, PSD): `font`'s first real one. */
      family: string
    }
  | {
      kind: 'shape'
      id: string
      name: string
      box: Box
      /** Its `text` written as a file can hold it (`plain`). */
      item: ShapeItem
      /** The words in it, as the canvas shows them, and their colour. */
      lines: string[]
      font: string
      family: string
      ink: string
    }
  | { kind: 'line'; id: string; name: string; box: Box; item: LineItem }
  | { kind: 'frame'; id: string; name: string; box: Box; item: FrameItem }

export type Page = { name: string; box: Box; layers: Layer[] }

/**
 * Every word in it (names, lines, texts) is `plain`: the formats write
 * them as they are.
 */
export type Drawing = {
  /** The project's name, for the file's. */
  name: string
  /** Around every page. */
  box: Box
  /** Stacking order, the lowest first. */
  layers: Layer[]
  /**
   * One for each outermost frame with something drawn in it, then one for
   * what lies outside them; one when there is no frame.
   */
  pages: Page[]
  /** The sharpest picture's file pixels a unit (at least 1). */
  scale: number
}

/** Nothing visible to export. */
export type Problem = 'empty'

/**
 * What the canvas shows beyond the scene: its font, lines, pictures'
 * files, and what it calls each kind of object.
 */
export type CanvasView = {
  font: string
  lines: (it: TextItem | ShapeItem) => string[] | null
  /**
   * The height (units) the text's lines take on the canvas, which can be
   * more than its box when its size or width changed since it was typed;
   * 0 when the page lays nothing out.
   */
  tall: (it: TextItem) => number
  /**
   * How to read the picture's file, settled when it is asked: what is
   * read later is the file it had then, also when the picture has gone.
   */
  file: (it: ImageItem) => () => Promise<string | null>
  kinds: Record<KindName, string>
}

/** The canvas's view of its objects (its page and its pictures' files). */
export function viewOf(c: Ctx): CanvasView {
  const words = (it: Item) =>
    c.objs
      .get(it.id)
      ?.el.querySelector<HTMLElement>('.bd-cv-text, .bd-cv-shape-text')
  return {
    font: getComputedStyle(c.d.el).fontFamily || 'sans-serif',
    lines: (it) => {
      const el = words(it)
      return el ? laidOutLines(el) : null
    },
    // As typing measures it (create.ts).
    tall: (it) => Math.ceil(words(it)?.offsetHeight ?? 0),
    file: (it) => {
      const read = c.nodes.get(it.id)?.full
      const load = c.o.loadFile
      if (read) return () => Promise.resolve(read)
      return () => (load ? load(it, 'full') : Promise.resolve(null))
    },
    kinds: c.L.kindNames,
  }
}

/**
 * Characters XML 1.0 has no place for: C0 controls but tab and the line
 * breaks, lone surrogates, U+FFFE and U+FFFF. Pasted words bring them (a
 * soft line break from Word or PowerPoint is U+000B). The canvas breaks
 * no line at any of them (Chrome 152 shows U+000B as a box on the line,
 * U+000C as nothing), so the file leaves them out.
 */
const NOT_XML = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu

/** Words as a file can hold them: without what XML 1.0 refuses. */
export const plain = (words: string) => words.replaceAll(NOT_XML, '')

/** Browsers refuse bigger canvases (picture-raster.ts FULL). */
const FULL = { side: 8192, pixels: 16_000_000 }

/**
 * The text as tall as its lines take (`tall`) when they take more than its
 * box, turned about the centre its box turns about on the canvas.
 */
function grown(it: TextItem, tall: number): TextItem {
  if (!(tall > it.h)) return it
  const k = (tall - it.h) / 2
  // The centre moves k down the text; it moves back by k turned.
  const turned = rotateVector(0, k, it.rotation)
  return { ...it, x: it.x + turned.x, y: it.y + turned.y - k, h: tall }
}

/** Names in a CSS font list that are not a font a document can name. */
const NOT_A_FONT = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'emoji',
  'math',
  'fangsong',
  'blinkmacsystemfont',
])

/**
 * The first font of a CSS font list a document can name, unquoted:
 * -apple-system, "PingFang SC", sans-serif → PingFang SC; Arial when it
 * names none.
 */
function familyOf(font: string): string {
  for (const part of font.split(',')) {
    const name = part.trim()
    const bare = name.replaceAll(/^["']|["']$/g, '').trim()
    if (!bare) continue
    // Quoted too: Chrome hands back "system-ui" in quotes.
    const keyword = bare.startsWith('-') || NOT_A_FONT.has(bare.toLowerCase())
    if (!keyword) return bare
  }
  return 'Arial'
}

const upright = (it: Item): Box => {
  const b = rotatedBox(it)
  return { left: b.x, top: b.y, w: b.w, h: b.h }
}

/**
 * What a layer is called: its name, a frame's title, its words, else its
 * kind as the 图层 panel names it (矩形, 线条).
 */
function nameOf(it: Item, kinds: CanvasView['kinds']): string {
  const words =
    (it.kind === 'frame' && it.title) ||
    (it.kind === 'text' && it.text.trim()) ||
    (it.kind === 'shape' && it.text?.trim()) ||
    withoutKey(kinds[kindOf(it)])
  // One line: a layer or page name with a line break reads badly in the
  // other program's list.
  return plain(it.label || words)
    .replaceAll(/\s+/g, ' ')
    .slice(0, 100)
}

/** The picture's file pixels for each of its box's (at least 1). */
const sharpness = (it: ImageItem) =>
  Math.max(1, (it.natural.w * (it.crop?.w ?? 1)) / Math.max(1, it.w))

const finished = (it: Item): it is ImageItem =>
  it.kind === 'image' && it.status === 'ready' && !!it.img

/**
 * Whether the object is a layer of an export: groups draw nothing, frames
 * only with a fill or an edge, pictures only once drawn.
 */
function draws(it: Item): boolean {
  if (it.kind === 'image') return finished(it)
  if (it.kind === 'frame') return !!(it.color || it.strokeColor)
  return it.kind !== 'group'
}

/** Exporting `selection` (none: the whole canvas) would be 'empty' now. */
export const nothingIn = (scene: Scene, selection: Selection): boolean =>
  !selectedItems(scene, selection).some(draws)

/**
 * The objects as layers (draws), in their order. Their words are `plain`,
 * and each picture's file is settled now.
 */
export function layersOf(items: readonly Item[], view: CanvasView): Layer[] {
  return items.filter(draws).flatMap((it): Layer[] => {
    const base = { id: it.id, name: nameOf(it, view.kinds), box: upright(it) }
    const lines = (list: readonly string[]) => list.map(plain)
    switch (it.kind) {
      case 'image': {
        const file = view.file(it)
        const raster = async (scale: number) => {
          const url = await file()
          if (!url) throw new Error('No file')
          const side = Math.ceil(Math.max(base.box.w, base.box.h) * scale)
          return drawLook(url, pictureLook(it), {
            side: Math.min(FULL.side, side),
            pixels: FULL.pixels,
          })
        }
        return [{ ...base, kind: 'picture', raster }]
      }
      case 'text': {
        const item = grown({ ...it, text: plain(it.text) }, view.tall(it))
        const font = it.font || view.font
        return [
          {
            ...base,
            box: upright(item),
            kind: 'text',
            item,
            lines: lines(view.lines(it) ?? it.text.split('\n')),
            font,
            family: familyOf(font),
          },
        ]
      }
      case 'shape':
        return [
          {
            ...base,
            kind: 'shape',
            item: it.text ? { ...it, text: plain(it.text) } : it,
            lines: it.text ? lines(view.lines(it) ?? it.text.split('\n')) : [],
            font: view.font,
            family: familyOf(view.font),
            ink: inkOn(it.color) || '#1f1f1f',
          },
        ]
      case 'line':
        return [{ ...base, kind: 'line', item: it }]
      case 'frame':
        return [{ ...base, kind: 'frame', item: it }]
      default:
        return []
    }
  })
}

/** Pixels a unit that keep every picture's file sharp (at least 1). */
export function sharpest(items: readonly Item[]): number {
  return Math.max(1, ...items.filter(finished).map(sharpness))
}

/**
 * What exporting `selection` draws (none: the whole canvas): the visible
 * objects selected and all they hold, a page for each outermost frame.
 */
export function resolve(
  scene: Scene,
  selection: Selection,
  view: CanvasView,
  name: string
): Drawing | Problem {
  const items = selectedItems(scene, selection)
  const layers = layersOf(items, view)
  if (!layers.length) return 'empty'
  const list = { items }
  const frames = items.filter((it) => it.kind === 'frame')
  const placed = new Set<string>()
  const pages: Page[] = []
  for (const frame of selectionRoots(
    list,
    frames.map((f) => f.id)
  )) {
    const inside = new Set(withDescendants(list, frame.id).map((it) => it.id))
    const own = layers.filter((l) => inside.has(l.id))
    if (!own.length) continue
    for (const l of own) placed.add(l.id)
    const box = around([upright(frame), ...own.map((l) => l.box)])
    if (box) pages.push({ name: nameOf(frame, view.kinds), box, layers: own })
  }
  const loose = layers.filter((l) => !placed.has(l.id))
  const looseBox = around(loose.map((l) => l.box))
  if (looseBox) pages.push({ name: '', box: looseBox, layers: loose })
  const box = unite(pages.map((p) => p.box))
  return { name: plain(name), box, layers, pages, scale: sharpest(items) }
}

/** A #rgb or #rrggbb colour as numbers; null for any other. */
export function rgbOf(
  color: string
): { r: number; g: number; b: number } | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim())
  if (!m) return null
  const hex = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]
  const n = Number.parseInt(hex, 16)
  return { r: n >> 16, g: (n >> 8) & 255, b: n & 255 }
}

/**
 * The whole-unit box around the layers' `boxes`, as layout.ts bounds
 * rounds; null for none.
 */
export function around(boxes: readonly Box[]): Box | null {
  if (!boxes.length) return null
  const left = Math.min(...boxes.map((b) => b.left))
  const top = Math.min(...boxes.map((b) => b.top))
  const w = Math.ceil(Math.max(...boxes.map((b) => b.left + b.w)) - left)
  const h = Math.ceil(Math.max(...boxes.map((b) => b.top + b.h)) - top)
  return { left, top, w: Math.max(1, w), h: Math.max(1, h) }
}

function unite(boxes: readonly Box[]): Box {
  const left = Math.min(...boxes.map((b) => b.left))
  const top = Math.min(...boxes.map((b) => b.top))
  const right = Math.max(...boxes.map((b) => b.left + b.w))
  const bottom = Math.max(...boxes.map((b) => b.top + b.h))
  return { left, top, w: right - left, h: bottom - top }
}
