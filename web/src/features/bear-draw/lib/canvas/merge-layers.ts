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
import type { ImageItem, Item } from '../../types'
import {
  around,
  type Box,
  type Layer,
  layersOf,
  sharpest,
  viewOf,
} from '../export/drawing'
import { paint } from '../export/paint'
import { type MergePlan, type MergeProblem, mergeItems } from '../scene/ops'
import type { Ctx } from './context'
import { newObjectId } from './create'
import { report } from './dom'
import { encodePng } from './png-encode'

/*
 * 合并图层 (M-34), loaded when it is first used: what the selection merges
 * (ops.ts mergePlan, the one place that decides it) drawn into one PNG in
 * its stacking order, as the canvas shows it (export/paint.ts, as 导出 PNG
 * draws it), stored (CanvasOptions.storePicture) and put in its place as
 * one picture named 合并图层, in one step of 撤销. Nothing is merged while
 * any of it is locked, and one merge runs at a time; a toast says it is
 * merging until it ends.
 */

/** Canvases merging now: a second press waits for the first to end. */
const merging = new WeakSet<Ctx>()

/** The objects' layers drawn into one PNG over `box`, at the pictures' sharpness. */
async function flatten(
  layers: readonly Layer[],
  list: readonly Item[],
  box: Box
): Promise<Blob> {
  const canvas = await paint(layers, box, sharpest(list))
  try {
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
  if (typeof plan === 'string') return
  // Over everything drawn: the words past a text's box too (layersOf).
  const layers = layersOf(plan.drawn, viewOf(c))
  const box = around(layers.map((l) => l.box))
  if (!box) return
  merging.add(c)
  // Until it ends, however it ends.
  c.fx.toast(L.merging, 0)
  try {
    const img = await store(await flatten(layers, plan.drawn, box))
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
