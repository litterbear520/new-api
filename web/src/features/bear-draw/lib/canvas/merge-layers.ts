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
  ImageItem,
  Item,
  LineItem,
  ShapeItem,
  TextItem,
} from '../../types'
import { drawLook } from '../picture-raster'
import { bounds } from '../scene/layout'
import { pictureLook } from '../scene/look'
import { type MergePlan, type MergeProblem, mergeItems } from '../scene/ops'
import { rotatedBox } from '../scene/rotation'
import type { Ctx } from './context'
import { newObjectId } from './create'
import { report } from './dom'
import { inkOn } from './objects'
import { encodePng } from './png-encode'
import { laidOutLines } from './text-lines'

/*
 * 合并图层 (M-34), loaded when it is first used: what the selection merges
 * (ops.ts mergePlan, the one place that decides it) drawn into one PNG in
 * its stacking order, as the canvas shows it, stored
 * (CanvasOptions.storePicture) and put in its place as one picture named
 * 合并图层, in one step of 撤销. Nothing is merged while any of it is
 * locked, and one merge runs at a time; a toast says it is merging until
 * it ends.
 */

/** Canvases merging now: a second press waits for the first to end. */
const merging = new WeakSet<Ctx>()

/** Browsers refuse bigger canvases (picture-raster.ts FULL). */
const MAX_SIDE = 8192
const MAX_PIXELS = 16_000_000

/** How the canvas sets words (canvas.css .bd-cv-text, .bd-cv-shape-text). */
const LINE_HEIGHT = 1.25
const SHAPE_TEXT = { size: 24, padding: 8 }

/** The picture's file pixels for each of its box's (at least 1). */
const sharpness = (it: ImageItem) =>
  Math.max(1, (it.natural.w * (it.crop?.w ?? 1)) / Math.max(1, it.w))

type Turnable = TextItem | ShapeItem | LineItem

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

/** The lines of an object's words as the canvas shows them (laidOutLines). */
function linesOf(c: Ctx, it: Turnable, text: string): string[] {
  const words = c.objs
    .get(it.id)
    ?.el.querySelector<HTMLElement>('.bd-cv-text, .bd-cv-shape-text')
  return (words && laidOutLines(words)) ?? text.split('\n')
}

function drawObject(
  c: Ctx,
  ctx: CanvasRenderingContext2D,
  it: Turnable,
  font: string
) {
  turned(ctx, it, () => {
    if (it.kind === 'line') {
      ctx.fillStyle = it.color
      ctx.fillRect(0, 0, it.w, it.h)
      return
    }
    ctx.beginPath()
    ctx.rect(0, 0, it.w, it.h)
    ctx.clip()
    if (it.kind === 'text') {
      ctx.font = `${it.size}px ${it.font || font}`
      ctx.fillStyle = it.color
      const lines = linesOf(c, it, it.text)
      words(ctx, lines, it.size, { x: 0, y: 0, w: it.w, h: it.h }, false)
      return
    }
    ctx.beginPath()
    if (it.shape === 'ellipse') {
      ctx.ellipse(it.w / 2, it.h / 2, it.w / 2, it.h / 2, 0, 0, Math.PI * 2)
    } else {
      ctx.rect(0, 0, it.w, it.h)
    }
    ctx.fillStyle = it.color
    ctx.fill()
    if (it.strokeColor) {
      // The canvas draws it 2 px inside the shape's edge.
      ctx.save()
      ctx.clip()
      ctx.lineWidth = 4
      ctx.strokeStyle = it.strokeColor
      ctx.stroke()
      ctx.restore()
    }
    if (it.text) {
      const { size, padding } = SHAPE_TEXT
      ctx.font = `${size}px ${font}`
      ctx.fillStyle = inkOn(it.color) || '#1f1f1f'
      const box = {
        x: padding,
        y: padding,
        w: it.w - 2 * padding,
        h: it.h - 2 * padding,
      }
      words(ctx, linesOf(c, it, it.text), size, box, true)
    }
  })
}

/** The objects drawn into one PNG over their box, at the pictures' sharpness. */
async function flatten(
  c: Ctx,
  list: readonly Item[],
  box: { left: number; top: number; w: number; h: number }
): Promise<Blob> {
  const pictures = list.filter((it): it is ImageItem => it.kind === 'image')
  const scale = Math.min(
    Math.max(1, ...pictures.map(sharpness)),
    MAX_SIDE / box.w,
    MAX_SIDE / box.h,
    Math.sqrt(MAX_PIXELS / (box.w * box.h))
  )
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(box.w * scale))
  canvas.height = Math.max(1, Math.ceil(box.h * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No 2D canvas')
  const font = getComputedStyle(c.d.el).fontFamily || 'sans-serif'
  try {
    ctx.imageSmoothingQuality = 'high'
    ctx.scale(scale, scale)
    ctx.translate(-box.left, -box.top)
    for (const it of list) {
      if (it.kind !== 'image') {
        if (it.kind !== 'frame' && it.kind !== 'group') {
          drawObject(c, ctx, it, font)
        }
        continue
      }
      const n = c.nodes.get(it.id)
      const url = n && (await c.fx.fullUrl(n))
      if (!url) throw new Error('No file')
      const look = await drawLook(url, pictureLook(it))
      const at = rotatedBox(it)
      ctx.drawImage(look, at.x, at.y, at.w, at.h)
      look.width = 0
    }
    return await encodePng(canvas)
  } finally {
    canvas.width = 0
  }
}

/**
 * Merges what `plan` holds into one picture (M-34): the selection as it
 * was pressed (mergePlan then), in the project shown then (`ok`).
 */
export async function mergeLayers(
  c: Ctx,
  plan: MergePlan | MergeProblem,
  ok: () => boolean
) {
  const store = c.o.storePicture
  if (!store || c.readOnly || merging.has(c) || !ok()) return
  const L = c.L
  if (plan === 'locked') {
    c.fx.toast(L.mergeLocked, 2600)
    return
  }
  const box = typeof plan === 'string' ? null : bounds(plan.drawn)
  if (typeof plan === 'string' || !box) return
  merging.add(c)
  // Until it ends, however it ends.
  c.fx.toast(L.merging, 0)
  try {
    const img = await store(await flatten(c, plan.drawn, box))
    if (!ok()) return
    const merged: ImageItem = {
      kind: 'image',
      id: newObjectId('image'),
      label: L.mergeLayers,
      status: 'ready',
      img,
      natural: { w: img.w, h: img.h },
      sized: true,
      x: box.left,
      y: box.top,
      w: box.w,
      h: box.h,
      meta: { cutout: true },
    }
    // Changed, locked or gone meanwhile, or only looking: as it was.
    if (c.fx.commit((s) => mergeItems(s, plan, merged), [merged.id])) {
      c.fx.toast(L.merged, 2600)
    } else {
      c.fx.toast(L.mergeFailed, 3200)
    }
  } catch (err) {
    report(err)
    if (ok()) c.fx.toast(L.mergeFailed, 3200)
  } finally {
    merging.delete(c)
    // Another project meanwhile: nothing more is said there.
    if (c.d.toastEl.textContent === L.merging) c.fx.hideToast()
  }
}
