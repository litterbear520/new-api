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
import { union } from '../scene/layout'
import { shownPixels } from '../scene/look'
import { rotateVector } from '../scene/rotation'
import type { Ctx, NodeRec } from './context'
import { now, place, translate } from './dom'
import { hasPictureBar } from './image-bar'
import {
  drawnRect,
  firstOf,
  gRect,
  handlesOf,
  sRect,
  selItem,
  selKind,
  selNode,
} from './query'
import { placeToolbar } from './toolbar'
import type { Rect } from './types'

/*
 * Selection outlines, the resize and rotation handles, the size label and
 * the toolbar.
 */

/** How far above its top edge the rotation handle sits (screen px). */
const ROT_GAP = 22

/** Where the object is drawn (world, before its turn). */
function drawnBox(c: Ctx, id: string): Rect | null {
  const n = c.nodes.get(id)
  if (n) return { x: n.ax, y: n.ay, w: n.dw, h: n.dh }
  const r = c.frames.get(id) ?? c.objs.get(id)
  return r ? { x: r.x, y: r.y, w: r.w, h: r.h } : null
}

/**
 * One turned object selected: a faint outline of its own box, turned with
 * it, joins the upright one so that the handles on its corners make sense.
 */
function placeTurned(c: Ctx, it: Item | null) {
  const box = it?.rotation ? drawnBox(c, it.id) : null
  const el = c.d.turnBox
  if (!it || !box) {
    el.style.display = 'none'
    return
  }
  el.style.display = ''
  place(el, sRect(c, box.x, box.y, box.w, box.h))
  el.style.transform += ` rotate(${it.rotation}deg)`
}

/**
 * The handles of the one selected object, at its turned corners and above
 * its turned top edge; hidden while anything else is going on.
 */
function placeHandles(c: Ctx, it: Item | null, show: boolean) {
  const d = c.d
  const box = it && show ? drawnBox(c, it.id) : null
  const { corners, rotate } =
    it && box ? handlesOf(c, it) : { corners: [], rotate: false }
  const r = box && sRect(c, box.x, box.y, box.w, box.h)
  const turn = it?.rotation
  const at = (dx: number, dy: number) => {
    const v = rotateVector(dx, dy, turn)
    return r ? translate(r.x + r.w / 2 + v.x, r.y + r.h / 2 + v.y) : ''
  }
  for (const hd of d.handles) {
    const corner = hd.dataset.cvHandle ?? ''
    if (!r || !corners.some((k) => k === corner)) {
      hd.style.display = 'none'
      continue
    }
    hd.style.display = ''
    const sx = corner[1] === 'w' ? -1 : 1
    const sy = corner[0] === 'n' ? -1 : 1
    hd.style.transform = at((sx * r.w) / 2, (sy * r.h) / 2)
  }
  if (!r || !rotate) {
    d.rot.style.display = 'none'
    return
  }
  d.rot.style.display = ''
  d.rot.style.transform = at(0, -r.h / 2 - ROT_GAP)
}

function sizeText(c: Ctx, n: NodeRec, live: boolean): string {
  // A cropped picture: the pixels it shows.
  const { w, h } = shownPixels(n.it)
  const size = `${w} × ${h}`
  if (live) return `${size} · ${Math.round((n.dw / w) * 100)}%`
  if (n.status === 'pending') return c.L.drawingSize(size)
  if (n.status === 'failed') return c.L.failedSize(size)
  return size
}

/** Zoomed far out the label can land on the next frame's title. */
function labelHitsTitle(c: Ctx, bb: Rect): boolean {
  const ly = bb.y + bb.h + 8
  const cx = bb.x + bb.w / 2
  for (const g of c.frames.values()) {
    const r = gRect(c, g)
    const below = ly < r.y && ly + 18 > r.y - 30
    if (below && cx + 50 > r.x && cx - 50 < r.x + r.w) return true
  }
  return false
}

export function renderSelection(c: Ctx) {
  const d = c.d
  d.boxPool.begin()
  const kind = selKind(c)
  const settling = now() < c.settleUntil
  d.selL.classList.toggle('is-settling', settling)
  let bb: Rect | null = null
  let label = ''
  if (kind === 'frame') {
    const g = c.frames.get(firstOf(c.sel) ?? '')
    if (g) {
      bb = gRect(c, g)
      const b = d.boxPool.next()
      b.className = 'bd-cv-sel is-group'
      place(b, bb)
      label = c.L.setCount(c.kids.get(g.id)?.length ?? 0)
    }
  } else if (kind) {
    // Turned objects: the upright box around them.
    for (const id of c.sel) {
      const w = drawnRect(c, id)
      if (!w) continue
      const r = sRect(c, w.x, w.y, w.w, w.h)
      const b = d.boxPool.next()
      b.className = c.frames.has(id) ? 'bd-cv-sel is-group' : 'bd-cv-sel'
      place(b, r)
      bb = union(bb, r)
    }
    const n = kind === 'image' ? selNode(c) : null
    if (n) label = sizeText(c, n, c.G?.type === 'resize')
    else if (kind === 'multi') {
      const pictures = [...c.sel].every((id) => c.nodes.has(id))
      label = pictures
        ? c.L.selectedCount(c.sel.size)
        : c.L.selectedObjects(c.sel.size)
    }
  }
  const G = c.G
  // Hidden while the selection is carried along.
  const carried =
    (G?.type === 'drag' && G.started) ||
    (G?.type === 'move' && G.started) ||
    (G?.type === 'fdrag' && G.moved)
  // 裁剪 has its own handles on the picture.
  const cropping = c.picture?.kind === 'crop'
  const showHandles =
    kind !== 'multi' && c.tool === 'select' && !carried && !cropping
  d.boxPool.end()

  if (kind === 'multi' && bb) {
    d.unionBox.style.display = ''
    place(d.unionBox, {
      x: bb.x - 6,
      y: bb.y - 6,
      w: bb.w + 12,
      h: bb.h + 12,
    })
  } else {
    d.unionBox.style.display = 'none'
  }

  placeHandles(c, selItem(c), showHandles && !!bb)
  placeTurned(c, kind === 'multi' ? null : selItem(c))

  const markMode = c.tool === 'mark' && kind === 'image'
  // The picture's toolbar takes the place under it, but not while it is resized.
  const barUnder = hasPictureBar(c, selNode(c)) && G?.type !== 'resize'
  if (bb && label && !markMode && !barUnder && !labelHitsTitle(c, bb)) {
    d.sizeL.style.display = ''
    if (d.sizeL.textContent !== label) d.sizeL.textContent = label
    d.sizeL.style.transform = `${translate(bb.x + bb.w / 2, bb.y + bb.h + 8)} translateX(-50%)`
  } else {
    d.sizeL.style.display = 'none'
  }
  placeToolbar(c, kind, bb, settling)
}
