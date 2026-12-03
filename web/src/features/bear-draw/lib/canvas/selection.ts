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
import { editsPictures, isShown, markNode } from './query'
import { setTabStop } from './roving'
import type { ReadOnly, Tool } from './types'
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
    // A menu on the objects selected before would act on them.
    if (c.menuEl && c.menuEl.dataset.k !== 'zoom') c.fx.closeMenu(true)
    for (const n of c.nodes.values()) {
      n.el.classList.toggle('is-sel', c.sel.has(n.id))
    }
    for (const o of c.objs.values()) {
      o.el.classList.toggle('is-sel', c.sel.has(o.id))
    }
    if (c.tool === 'mark') c.fx.renderPanel()
    c.fx.checkPicture()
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
    c.fx.checkPicture()
    c.fx.invalidate()
  }

  /** Only looking: the tools and buttons that change the canvas go away. */
  function setReadOnly(mode: ReadOnly) {
    const on = mode !== false
    const pictures = mode === 'pictures'
    if (on === c.readOnly && pictures === c.pictureTools) return
    c.pictureTools = pictures
    c.d.el.classList.toggle('is-picture-tools', pictures)
    // Narrow cards keep 导出 PNG only (E-02 is for wide ones).
    c.d.exportMoreBtn.hidden = pictures
    setTabStop(c.d.tools)
    if (on !== c.readOnly) lookOnly(on)
    showSteps()
    c.fx.checkPicture()
    c.tbKey = ''
    c.fx.invalidate()
  }

  function lookOnly(on: boolean) {
    c.readOnly = on
    const d = c.d
    for (const b of d.ui.querySelectorAll<HTMLButtonElement>('[data-edit]')) {
      if (b === d.undoBtn || b === d.redoBtn) continue
      b.hidden = on
      b.disabled = on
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
      // The 图像生成器 that asked for a reference is gone with the editing.
      if (c.pick?.kind === 'reference') c.fx.cancelPick()
    }
  }

  /** Whether there is a step to undo and one to redo (the page keeps them). */
  function setSteps(steps: { undo: boolean; redo: boolean }) {
    c.steps = { undo: steps.undo, redo: steps.redo }
    showSteps()
  }

  /**
   * 撤销 and 重做 go with the pictures' tools (on narrow cards too), off
   * while there is nothing to take back.
   */
  function showSteps() {
    const on = editsPictures(c)
    for (const [b, step] of [
      [c.d.undoBtn, c.steps.undo],
      [c.d.redoBtn, c.steps.redo],
    ] as const) {
      b.hidden = !on
      b.disabled = !on || !step
    }
    setTabStop(c.d.foot)
  }

  return { setSel, setTool, setReadOnly, setSteps }
}
