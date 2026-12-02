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
import type { Ctx } from './context'
import { isShown, markNode } from './query'
import { setTabStop } from './roving'
import type { Tool } from './types'
import { MAKE_TOOLS, TOOLS } from './ui'

/* The selection and the active tool. */

const STOPPED_WHEN_LOOKING = new Set([
  'drag',
  'fdrag',
  'resize',
  'move',
  'size',
  'rotate',
  'marquee',
])

function toIds(input: string[] | string | null): string[] {
  if (Array.isArray(input)) return input.map(String)
  return input == null ? [] : [String(input)]
}

export function createSelection(c: Ctx) {
  /** Any objects shown; `user` reports the change to the page. */
  function setSel(input: string[] | string | null) {
    const ids = [...new Set(toIds(input).filter((id) => isShown(c, id)))]
    const same = ids.length === c.sel.size && ids.every((id) => c.sel.has(id))
    if (same) return
    c.sel = new Set(ids)
    for (const n of c.nodes.values()) {
      n.el.classList.toggle('is-sel', c.sel.has(n.id))
    }
    for (const o of c.objs.values()) {
      o.el.classList.toggle('is-sel', c.sel.has(o.id))
    }
    if (c.tool === 'mark') c.fx.renderPanel()
    c.fx.invalidate()
    c.o.onSelect?.([...c.sel])
  }

  function setTool(tool: Tool) {
    if (!TOOLS.includes(tool)) return
    // Only looking: nothing to make.
    if (c.readOnly && MAKE_TOOLS.includes(tool)) return
    c.tool = tool
    c.d.el.dataset.tool = tool
    for (const b of c.d.toolBtns) {
      const on = b.dataset.tool === tool
      b.classList.toggle('is-on', on)
      b.setAttribute('aria-pressed', String(on))
    }
    if (tool !== 'select' && c.pick) c.fx.cancelPick()
    if (tool === 'mark') {
      c.fx.closeMenu()
      if (!markNode(c)) c.fx.toast(c.L.markFirst, 2600)
    }
    c.fx.renderPanel()
    c.fx.invalidate()
  }

  /** Only looking: the tools and buttons that change the canvas go away. */
  function setReadOnly(on: boolean) {
    if (on === c.readOnly) return
    c.readOnly = on
    const d = c.d
    for (const b of d.ui.querySelectorAll<HTMLButtonElement>('[data-edit]')) {
      b.hidden = on
      // 撤销 and 重做 stay off while there is nothing to take back.
      const k = b.dataset.ui
      const step = k === 'undo' || k === 'redo' ? c.steps[k] : true
      b.disabled = on || !step
    }
    if (on && MAKE_TOOLS.includes(c.tool)) setTool('select')
    setTabStop(d.tools)
    setTabStop(d.foot)
    if (on) {
      if (c.renaming) {
        c.renaming.nm.textContent = c.renaming.old
        c.fx.commitRename()
      }
      c.fx.dropText()
      // Gestures that change the canvas stop. 圈选 goes on (it is allowed
      // while only looking), and so do pans, pinches and taps.
      const type = c.G?.type
      if (type && STOPPED_WHEN_LOOKING.has(type)) c.fx.endGesture('cancel')
      c.fx.closeMenu()
    }
    c.tbKey = ''
    c.fx.invalidate()
  }

  /** Whether there is a step to undo and one to redo (the page keeps them). */
  function setSteps(steps: { undo: boolean; redo: boolean }) {
    c.steps = { undo: steps.undo, redo: steps.redo }
    c.d.undoBtn.disabled = c.readOnly || !steps.undo
    c.d.redoBtn.disabled = c.readOnly || !steps.redo
    setTabStop(c.d.foot)
  }

  return { setSel, setTool, setReadOnly, setSteps }
}
