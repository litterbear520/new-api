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
import type { Item, ItemKind } from '../../types'
import type { Ctx, KindView, ObjRec } from './context'
import { farFrom, h, placeAt } from './dom'

/*
 * Texts, shapes, lines and groups: one element each among the objects,
 * kept by id while the scene changes. A group draws nothing; its members
 * are hit and it is selected for them (pointer.ts).
 */

type ObjKind = ObjRec['it']['kind']

const isObj = (it: Item): it is ObjRec['it'] =>
  it.kind === 'text' ||
  it.kind === 'shape' ||
  it.kind === 'line' ||
  it.kind === 'group'

/** What paint draws: a moved object keeps its look. */
const LOOK = ['text', 'size', 'font', 'color', 'shape', 'strokeColor'] as const

const looksSame = (a: ObjRec['it'], b: ObjRec['it']) =>
  LOOK.every(
    (k) =>
      (a as Partial<Record<string, unknown>>)[k] ===
      (b as Partial<Record<string, unknown>>)[k]
  )

/** Dark or light words, whichever reads on the fill `color` (#rrggbb). */
export function inkOn(color: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color)
  if (!m) return ''
  const n = Number.parseInt(m[1], 16)
  const y = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)
  return y > 150 ? '#1f1f1f' : '#f5f5f5'
}

/** Writes how the object looks (not where it is). */
function paint(r: ObjRec) {
  const it = r.it
  const st = r.el.style
  switch (it.kind) {
    case 'text': {
      const body = r.el.firstElementChild as HTMLElement
      // The element being typed in keeps what is typed.
      if (
        !body.hasAttribute('contenteditable') &&
        body.textContent !== it.text
      ) {
        body.textContent = it.text
      }
      st.fontSize = `${it.size}px`
      st.color = it.color
      st.fontFamily = it.font ?? ''
      break
    }
    case 'shape': {
      r.el.classList.toggle('is-ellipse', it.shape === 'ellipse')
      st.background = it.color
      st.boxShadow = it.strokeColor ? `inset 0 0 0 2px ${it.strokeColor}` : ''
      let words = r.el.firstElementChild as HTMLElement | null
      if (it.text && !words) {
        words = h('div', 'bd-cv-shape-text')
        r.el.append(words)
      }
      if (words) {
        words.textContent = it.text ?? ''
        st.color = inkOn(it.color)
      }
      break
    }
    case 'line':
      st.background = it.color
      break
    default:
      break
  }
}

function place(r: ObjRec) {
  const st = r.el.style
  st.transform = placeAt(r.x, r.y, r.it.rotation)
  st.width = `${r.w}px`
  st.height = `${r.h}px`
}

export function createObjects(c: Ctx) {
  function view(kind: ObjKind): KindView {
    function add(it: Item) {
      if (!isObj(it) || it.kind !== kind) return
      // The same id shown as another kind before: its element goes.
      c.objs.get(it.id)?.el.remove()
      const el = h('div', `bd-cv-obj is-${kind}`)
      el.dataset.cvId = it.id
      if (kind === 'text') el.append(h('div', 'bd-cv-text'))
      const r: ObjRec = {
        id: it.id,
        it,
        x: it.x,
        y: it.y,
        w: it.w,
        h: it.h,
        el,
      }
      c.objs.set(it.id, r)
      c.d.nodesL.append(el)
      paint(r)
      place(r)
    }

    function update(it: Item): boolean {
      const r = c.objs.get(it.id)
      if (!r || !isObj(it) || r.it === it) return false
      const was = r.it
      r.it = it
      if (!looksSame(was, it)) paint(r)
      const moved = farFrom(r.x, r.y, r.w, r.h, it)
      if (
        it.x !== r.x ||
        it.y !== r.y ||
        it.w !== r.w ||
        it.h !== r.h ||
        it.rotation !== was.rotation
      ) {
        r.x = it.x
        r.y = it.y
        r.w = it.w
        r.h = it.h
        place(r)
      }
      return moved
    }

    function remove(id: string) {
      const r = c.objs.get(id)
      if (!r) return
      r.el.remove()
      c.objs.delete(id)
    }

    const mine = (id: string) => c.objs.get(id)?.it.kind === kind
    return {
      add,
      update,
      remove,
      has: mine,
      ids: () => [...c.objs.keys()].filter(mine),
      el: (id) => (mine(id) ? c.objs.get(id)?.el : undefined),
    }
  }

  const kinds: Partial<Record<ItemKind, KindView>> = {
    text: view('text'),
    shape: view('shape'),
    line: view('line'),
    group: view('group'),
  }
  return { kinds }
}
