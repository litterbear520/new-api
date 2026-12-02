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
import type { Ctx, FrameRec, KindView } from './context'
import { esc, farFrom, h, placeAt } from './dom'

/* Frames: a titled area each, kept by id while the scene changes. */

export function createGroups(c: Ctx) {
  const d = c.d

  function placeFrame(g: FrameRec) {
    const st = g.el.style
    st.transform = placeAt(g.x, g.y, g.it.rotation)
    st.width = `${g.w}px`
    st.height = `${g.h}px`
  }

  /** A frame drawn with the frame tool has a fill; sets keep the theme's. */
  function paintFrame(g: FrameRec) {
    const st = g.el.style
    st.background = g.it.color ?? ''
    g.el.classList.toggle('is-filled', !!g.it.color)
    st.boxShadow = g.it.strokeColor ? `inset 0 0 0 1px ${g.it.strokeColor}` : ''
  }

  function setTitle(g: FrameRec) {
    const name = `<span class="bd-cv-gt-name">${esc(g.it.title || c.L.untitled)}</span>`
    const sub = g.it.subtitle
      ? `<span class="bd-cv-gt-sub">${esc(g.it.subtitle)}</span>`
      : ''
    g.tEl.innerHTML = name + sub
  }

  function add(it: Item) {
    if (it.kind !== 'frame') return
    const el = h('div', 'bd-cv-frame')
    el.dataset.cvGroup = it.id
    const tEl = h('div', 'bd-cv-gt')
    tEl.dataset.cvTitle = it.id
    const g: FrameRec = {
      id: it.id,
      it,
      x: it.x,
      y: it.y,
      w: it.w,
      h: it.h,
      el,
      tEl,
    }
    setTitle(g)
    d.nodesL.append(el)
    d.titlesL.append(tEl)
    c.frames.set(it.id, g)
    if (it.color || it.strokeColor) paintFrame(g)
    placeFrame(g)
  }

  function update(it: Item): boolean {
    const g = c.frames.get(it.id)
    if (!g || it.kind !== 'frame' || g.it === it) return false
    const was = g.it
    g.it = it
    const named = it.title !== was.title || it.subtitle !== was.subtitle
    if (named && c.renaming?.g !== g) setTitle(g)
    const moved = farFrom(g.x, g.y, g.w, g.h, it)
    if (it.color !== was.color || it.strokeColor !== was.strokeColor) {
      paintFrame(g)
    }
    const turned = it.rotation !== was.rotation
    if (
      turned ||
      it.x !== g.x ||
      it.y !== g.y ||
      it.w !== g.w ||
      it.h !== g.h
    ) {
      g.x = it.x
      g.y = it.y
      g.w = it.w
      g.h = it.h
      placeFrame(g)
    }
    return moved
  }

  function remove(id: string) {
    const g = c.frames.get(id)
    if (!g) return
    g.el.remove()
    g.tEl.remove()
    c.frames.delete(id)
  }

  const view: KindView = {
    add,
    update,
    remove,
    has: (id) => c.frames.has(id),
    ids: () => c.frames.keys(),
    el: (id) => c.frames.get(id)?.el,
  }

  return { placeFrame, setTitle, view }
}
