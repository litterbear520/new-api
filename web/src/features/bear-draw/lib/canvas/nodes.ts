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
import { PLACED, sameLook } from '../scene/look'
import type { Ctx, KindView, NodeRec } from './context'
import { farFrom, h, placeAt, reduced } from './dom'
import { showLook } from './media'
import type { Point } from './types'

/* Pictures: one element each, kept by id while the scene changes. */

export function createNodes(c: Ctx) {
  const d = c.d

  function placeNode(n: NodeRec) {
    const st = n.el.style
    st.transform = placeAt(n.ax, n.ay, n.it.rotation)
    if (n.sizedW !== n.dw) {
      st.width = `${n.dw}px`
      n.sizedW = n.dw
    }
    if (n.sizedH !== n.dh) {
      st.height = `${n.dh}px`
      n.sizedH = n.dh
    }
  }

  function add(it: Item) {
    if (it.kind !== 'image') return
    const el = h('div', 'bd-cv-node')
    el.dataset.cvId = it.id
    const media = h('div', 'bd-cv-media')
    el.append(media)
    const n: NodeRec = {
      id: it.id,
      it,
      status: 'pending',
      file: null,
      thumb: null,
      full: null,
      reading: new Set(),
      thumbW: 0,
      want: null,
      ax: it.x,
      ay: it.y,
      dw: it.w,
      dh: it.h,
      marks: [],
      el,
      media,
      svg: null,
      imgEl: null,
      shown: null,
      tok: 0,
      sizedW: -1,
      sizedH: -1,
      adjKey: null,
      adj: null,
      adjFile: null,
      dead: false,
    }
    c.nodes.set(it.id, n)
    d.nodesL.append(el)
    if (!c.quiet && !reduced()) {
      el.classList.add('is-new')
      c.fx.later(() => el.classList.remove('is-new'), 600)
    }
    placeNode(n)
    c.fx.refreshPicture(n, true, false)
    c.fx.loadMarks(n)
  }

  function update(it: Item, at?: Point): boolean {
    const n = c.nodes.get(it.id)
    if (!n || it.kind !== 'image') return false
    const was = n.it
    n.it = it
    // Marks belong to the picture they were drawn on, as it showed then.
    if (!sameLook(it, was, PLACED) && n.marks.length) {
      n.marks = []
      c.fx.saveMarks(n)
      c.fx.renderMarks(n)
    }
    if (n.imgEl && !sameLook(it, was, ['crop', 'flip'])) showLook(n.imgEl, it)
    if (n.imgEl && it.label !== was.label) n.imgEl.alt = it.label
    const box = { x: at?.x ?? it.x, y: at?.y ?? it.y, w: it.w, h: it.h }
    const moved = farFrom(n.ax, n.ay, n.dw, n.dh, box)
    const sized = box.w !== n.dw || box.h !== n.dh
    const turned = it.rotation !== was.rotation
    if (sized || turned || box.x !== n.ax || box.y !== n.ay) {
      n.ax = box.x
      n.ay = box.y
      n.dw = box.w
      n.dh = box.h
      placeNode(n)
      if (sized) {
        n.svg?.setAttribute('viewBox', `0 0 1000 ${(1000 * n.dh) / n.dw}`)
      }
    }
    const shows =
      it.status !== was.status ||
      it.img !== was.img ||
      it.label !== was.label ||
      it.natural !== was.natural
    // The waiting slot and the failed card show the name; a new size may want the full file.
    if (shows || sized) {
      const named = it.label !== was.label && n.status !== 'ready'
      c.fx.refreshPicture(n, named, true)
    }
    c.fx.syncAdjusted(n)
    return moved
  }

  function remove(id: string) {
    const n = c.nodes.get(id)
    if (!n) return
    n.el.remove()
    c.fx.syncAdjusted(n, true)
    n.dead = true
    c.nodes.delete(id)
  }

  const view: KindView = {
    add,
    update,
    remove,
    has: (id) => c.nodes.has(id),
    ids: () => c.nodes.keys(),
    el: (id) => c.nodes.get(id)?.el,
  }

  return { placeNode, view }
}
