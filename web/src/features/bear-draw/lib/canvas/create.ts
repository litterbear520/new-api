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
import type { Item, TextItem } from '../../types'
import { MAX_ITEMS } from '../scene/layout'
import { adjustItem, insertItem, lockedIn, removeItem } from '../scene/ops'
import type { Ctx, TextEdit } from './context'
import { h, placeAt, translate } from './dom'
import { sRect } from './query'
import type { MakeTool, Point } from './types'

/*
 * New objects from the creation tools (a press puts one where it was, at
 * the replica's sizes) and text typed on the canvas: a double click makes
 * a text's own element editable; the text tool types a new one that joins
 * the scene only when it is committed with something in it.
 */

const TEXT = { w: 260, h: 82, size: 32 }

let seq = 0
/** Ids unique on this page: time, a counter and a random tail. */
export const newObjectId = (kind: string) =>
  `${kind}-${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** Ink that reads on the canvas the theme gives (the scene has no background yet). */
const ink = (dark: boolean) => (dark ? '#ececec' : '#222222')

export function createMaking(c: Ctx) {
  function item(tool: Exclude<MakeTool, 'text'>, at: Point): Item {
    const dark = c.theme === 'dark'
    const base = { x: Math.round(at.x), y: Math.round(at.y) }
    switch (tool) {
      case 'rect':
      case 'ellipse':
        return {
          ...base,
          id: newObjectId('shape'),
          kind: 'shape',
          w: 220,
          h: 145,
          color: dark ? '#4a4a48' : '#e2e1de',
          ...(tool === 'ellipse' ? { shape: 'ellipse' as const } : {}),
        }
      case 'line':
        return {
          ...base,
          id: newObjectId('line'),
          kind: 'line',
          w: 220,
          h: 4,
          color: dark ? '#c8c8c8' : '#393939',
        }
      default:
        return {
          ...base,
          id: newObjectId('frame'),
          kind: 'frame',
          origin: 'user',
          w: 1024,
          h: 1024,
          color: dark ? '#2a2a2a' : '#ffffff',
        }
    }
  }

  /** Only the user's own new objects count against the limit. */
  function full(): boolean {
    if (c.scene.items.length < MAX_ITEMS) return false
    c.fx.toast(c.L.tooMany, 2600)
    return true
  }

  function make(tool: MakeTool, at: Point) {
    if (c.readOnly) return
    c.fx.setTool('select')
    if (full()) return
    if (tool === 'text') {
      newText(at)
      return
    }
    const it = item(tool, at)
    c.fx.commit((s) => insertItem(s, it), [it.id])
  }

  const commitText = () => end(true)

  /** Makes `el` take the typing; what was there is selected. */
  function begin(edit: TextEdit, focusLater: boolean) {
    const { el } = edit
    el.setAttribute('contenteditable', 'plaintext-only')
    // Browsers without plaintext-only read it as inherit.
    if (el.contentEditable === 'inherit') {
      el.setAttribute('contenteditable', 'true')
    }
    el.tabIndex = -1
    el.spellcheck = false
    el.closest('.bd-cv-obj')?.classList.add('is-editing')
    c.editing = edit
    el.addEventListener('keydown', onKey)
    const take = () => {
      if (c.editing !== edit) return
      if (document.activeElement !== el) el.focus({ preventScroll: true })
      const range = document.createRange()
      range.selectNodeContents(el)
      const sel = window.getSelection()
      sel?.removeAllRanges()
      sel?.addRange(range)
      el.addEventListener('blur', commitText, { once: true })
    }
    el.focus({ preventScroll: true })
    // The press that made it would focus the canvas once it is handled:
    // the text takes the keyboard after that.
    if (focusLater) c.fx.later(take, 0)
    else take()
  }

  function newText(at: Point) {
    const box = h('div', 'bd-cv-obj is-text is-new-text')
    const body = h('div', 'bd-cv-text')
    box.append(body)
    const dark = c.theme === 'dark'
    const x = Math.round(at.x)
    const y = Math.round(at.y)
    box.style.transform = placeAt(x, y)
    box.style.width = `${TEXT.w}px`
    box.style.minHeight = `${TEXT.h}px`
    box.style.fontSize = `${TEXT.size}px`
    box.style.color = ink(dark)
    c.d.nodesL.append(box)
    begin({ id: null, el: body, at: { x, y }, old: '' }, true)
  }

  function editText(id: string) {
    const r = c.objs.get(id)
    const it = r?.it
    // A locked text, or one in something locked, is not edited.
    if (!r || it?.kind !== 'text' || c.readOnly || lockedIn(c.scene, id)) {
      return
    }
    if (c.editing) commitText()
    if (c.renaming) c.fx.commitRename()
    c.fx.setSel([id])
    const edit = { id, at: { x: it.x, y: it.y }, old: it.text }
    if (it.rotation) {
      // Typing along a turned line is hard to follow: a box over the
      // canvas, upright, where the text is.
      const pop = h('div', 'bd-cv-textpop')
      pop.setAttribute('role', 'dialog')
      pop.setAttribute('aria-label', c.L.editText)
      const body = h('div', 'bd-cv-text')
      body.textContent = it.text
      pop.append(body)
      const box = sRect(c, r.x, r.y, r.w, r.h)
      pop.style.transform = `${translate(box.x + box.w / 2, box.y + box.h / 2)} translate(-50%, -50%)`
      c.d.ui.append(pop)
      begin({ ...edit, el: body, pop }, false)
      return
    }
    const body = r.el.firstElementChild
    if (!(body instanceof HTMLElement)) return
    begin({ ...edit, el: body }, false)
  }

  function onKey(e: KeyboardEvent) {
    // The canvas's own keys stay out of the text.
    e.stopPropagation()
    const edit = c.editing
    // Enter picks a candidate and Esc drops it while an input method is composing
    if (!edit || e.isComposing || e.keyCode === 229) return
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      commitText()
      c.d.el.focus({ preventScroll: true })
    } else if (e.key === 'Escape') {
      e.preventDefault()
      end(false)
      c.d.el.focus({ preventScroll: true })
    }
  }

  /** Stops typing; `keep` false drops what was typed. */
  function end(keep: boolean) {
    const edit = c.editing
    if (!edit) return
    c.editing = null
    const { el } = edit
    el.removeEventListener('keydown', onKey)
    el.removeEventListener('blur', commitText)
    el.removeAttribute('contenteditable')
    el.removeAttribute('tabindex')
    const box = el.closest<HTMLElement>('.bd-cv-obj')
    box?.classList.remove('is-editing')
    // innerText keeps the lines typed; jsdom (tests) has only textContent.
    const typed = typeof el.innerText === 'string' ? el.innerText : null
    const text = (typed ?? el.textContent ?? '').replace(/\n$/, '')
    // The height the text takes at the box's width (world units); the box
    // over the canvas is in screen units, so a turned text keeps its own.
    const tall = edit.pop ? 0 : Math.ceil(el.offsetHeight)
    edit.pop?.remove()
    if (edit.id === null) box?.remove()
    // What was typed is a draft: the element shows the scene again, which
    // another tab may have changed meanwhile, and the commit redraws it.
    const now = c.scene.items.find((x) => x.id === edit.id)
    if (now?.kind === 'text') el.textContent = now.text
    if (!keep || c.readOnly) return
    const empty = !text.trim()
    if (edit.id === null) {
      // The canvas may have filled up while typing.
      if (empty || full()) return
      const it: TextItem = {
        id: newObjectId('text'),
        kind: 'text',
        x: edit.at.x,
        y: edit.at.y,
        w: TEXT.w,
        h: Math.max(TEXT.h, tall),
        text,
        size: TEXT.size,
        color: ink(c.theme === 'dark'),
      }
      c.fx.commit((s) => insertItem(s, it), [it.id])
      return
    }
    const id = edit.id
    if (empty) {
      c.fx.commit((s) => removeItem(s, id), [])
      return
    }
    if (text === edit.old) return
    c.fx.commit((s) => {
      const cur = s.items.find((x) => x.id === id)
      const hh = tall > 0 ? tall : cur?.h
      return adjustItem(s, id, { text, ...(hh ? { h: hh } : {}) })
    })
  }

  return { make, editText, commitText, dropText: () => end(false) }
}
