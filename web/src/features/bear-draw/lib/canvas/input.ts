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
import { visibleItems } from '../scene/ops'
import { CLIP_TYPE } from './commands'
import type { Ctx } from './context'
import {
  composingKey,
  elOf,
  isTyping,
  modalOpen,
  nothingFocused,
  takesText,
} from './dom'
import { local, measure, toWorld } from './query'

/*
 * Keyboard shortcuts (V H M T R L F, C for the chat, + −, ⇧1 ⇧2 ⇧0, ⌘A,
 * ⌘Z ⌘⇧Z, ⌘G ⌘⇧G, ⌘D, ⌘S to save now, ⌘E to export, ⌘] ⌘[ ⌘⇧] ⌘⇧[,
 * Delete, Esc, Tab, arrows to move the selection or
 * pan, Space to pan), objects copied and pasted (⌘C ⌘V), and pictures
 * dropped on or pasted into the canvas.
 *
 * Where the keyboard is decides which keys count. The canvas itself
 * focused: all of them. A control inside it focused (a toolbar button, a
 * menu item): Space, Enter and the arrows stay with the control, the rest
 * count. Nothing focused and the pointer over the canvas: only keys with a
 * modifier or without a character (Delete, Esc, Space held to pan), since a
 * single character must not fire a shortcut there (WCAG 2.1.4). Focus
 * elsewhere on the page, typing, or a modal dialog open: none.
 */

type Scope = 'canvas' | 'control' | 'pointer'

const imageFiles = (list: FileList) =>
  [...list].filter((f) => !f.type || f.type.startsWith('image/'))

/** How far one arrow press moves the view, in screen px (Shift: ×5). */
const PAN_STEP = 48

const PAN_KEYS: Record<string, [number, number]> = {
  ArrowLeft: [1, 0],
  ArrowRight: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
}

export function createInput(c: Ctx) {
  const d = c.d

  function scope(): Scope | null {
    if (c.dialog || c.picture?.tool?.modal || modalOpen(d.el)) return null
    const a = document.activeElement
    if (a === d.el) return 'canvas'
    if (a && d.el.contains(a)) return 'control'
    return nothingFocused() && c.pointerInside ? 'pointer' : null
  }

  function pan(e: KeyboardEvent, [dx, dy]: [number, number]) {
    e.preventDefault()
    const step = e.shiftKey ? PAN_STEP * 5 : PAN_STEP
    c.fx.stopCam()
    c.fitTarget = null
    c.cam.x += dx * step
    c.cam.y += dy * step
    c.fx.moving()
    c.fx.invalidate()
  }

  function commandKeys(e: KeyboardEvent) {
    const k = e.key
    if (k === '=' || k === '+') {
      e.preventDefault()
      c.fx.zoomIn()
    } else if (k === '-') {
      e.preventDefault()
      c.fx.zoomOut()
    } else if (k === '0') {
      e.preventDefault()
      c.fx.zoomTo(1)
    } else if (k.toLowerCase() === 'a') {
      e.preventDefault()
      // Every object on its own (not in a frame or group) that can be picked.
      const top = visibleItems(c.scene).filter(
        (it) => !it.frameId && !it.locked
      )
      c.fx.setSel(top.map((it) => it.id))
    } else if (k.toLowerCase() === 'z' && c.tool === 'mark') {
      if (e.shiftKey) return
      // the newest circle, or the ones 「清空」 just removed
      e.preventDefault()
      c.fx.undoMark()
    } else if (k.toLowerCase() === 'z') {
      e.preventDefault()
      c.fx.act(e.shiftKey ? 'redo' : 'undo', {})
    } else if (k.toLowerCase() === 'g') {
      e.preventDefault()
      c.fx.act(e.shiftKey ? 'ungroup' : 'group', {})
    } else if (k.toLowerCase() === 'd') {
      // Not the browser's bookmark.
      e.preventDefault()
      c.fx.act('duplicate', {})
    } else if (k.toLowerCase() === 's') {
      // Saved now, not the browser's 存储网页.
      e.preventDefault()
      c.fx.act('save', {})
    } else if (k.toLowerCase() === 'e') {
      // 导出 PNG (C-49), not the browser's search.
      e.preventDefault()
      c.fx.act('export-png', {})
    } else if (e.code === 'BracketRight' || e.code === 'BracketLeft') {
      // By key position: Shift changes the character on many layouts.
      e.preventDefault()
      const up = e.code === 'BracketRight'
      const [near, far] = up ? ['forward', 'front'] : ['backward', 'back']
      c.fx.act(e.shiftKey ? far : near, {})
    }
  }

  /** Single characters: V H M T R L F, C, + −, ⇧1 ⇧2 ⇧0. */
  function charKeys(e: KeyboardEvent) {
    if (e.shiftKey && e.code === 'Digit1') {
      e.preventDefault()
      c.fx.fit()
      return
    }
    if (e.shiftKey && e.code === 'Digit2') {
      e.preventDefault()
      if (c.sel.size) c.fx.focus([...c.sel])
      return
    }
    if (e.shiftKey && e.code === 'Digit0') {
      e.preventDefault()
      c.fx.zoomTo(1)
      return
    }
    switch (e.key.toLowerCase()) {
      case 'v':
        c.fx.setTool('select')
        break
      case 'h':
        c.fx.setTool('hand')
        break
      case 'm':
        c.fx.setTool('mark')
        break
      case 't':
        c.fx.setTool('text')
        break
      case 'r':
        c.fx.setTool('rect')
        break
      case 'o':
        c.fx.setTool('ellipse')
        break
      case 'l':
        c.fx.setTool('line')
        break
      case 'f':
        c.fx.setTool('frame')
        break
      case 'c':
        c.fx.act('chat', {})
        break
      case '=':
      case '+':
        c.fx.zoomIn()
        break
      case '-':
      case '_':
        c.fx.zoomOut()
        break
      default:
        break
    }
  }

  function escape() {
    if (c.cmpAsk) {
      // A 对比 still reading its pictures: it does not open.
      c.fx.closeCompare()
    } else if (c.pick) {
      c.fx.cancelPick()
    } else if (c.G?.type === 'mark') {
      c.fx.endGesture('cancel')
    } else if (c.tool !== 'select') {
      c.fx.setTool('select')
    } else {
      c.fx.setSel([])
    }
  }

  function onKey(e: KeyboardEvent) {
    // A hidden canvas (the page shows the chat only) leaves the keys alone,
    // and so does a key a control already handled or an input method's.
    if (!c.alive || e.defaultPrevented || composingKey(e)) return
    if (d.el.closest('[hidden]')) return
    const where = scope()
    if (!where) return
    // The comparison covers the canvas: Esc closes it; its slider and mode
    // buttons handle their own keys.
    if (c.cmp) {
      if (e.key === 'Escape' && !isTyping(e.target)) {
        e.preventDefault()
        c.fx.closeCompare()
      }
      return
    }
    if (c.menuEl && e.key === 'Escape') {
      e.preventDefault()
      c.fx.closeMenu(true)
      return
    }
    // 裁剪 ends without cropping, also from its fields (T-14); 调色's
    // panel closes (T-20), 改文字's with its changes dropped (M-11), and
    // 快捷编辑's once its words' menu is shut.
    const k = c.picture?.kind
    if (
      (k === 'crop' || k === 'adjust' || k === 'text' || k === 'quick') &&
      e.key === 'Escape'
    ) {
      e.preventDefault()
      c.picture?.tool?.cancel?.()
      c.fx.endPicture()
      return
    }
    if (isTyping(e.target)) {
      // A slider, list or check box has no undo of its own: ⌘Z and ⌘⇧Z
      // still undo and redo the canvas.
      const z = e.key.toLowerCase() === 'z' && (e.metaKey || e.ctrlKey)
      if (z && !e.altKey && !takesText(e.target)) commandKeys(e)
      return
    }
    if (e.key === ' ') {
      if (where === 'control') return
      e.preventDefault()
      if (!c.spaceDown) {
        c.spaceDown = true
        d.el.classList.add('is-space')
      }
      return
    }
    if (e.metaKey || e.ctrlKey) {
      commandKeys(e)
      return
    }
    if (e.altKey) return
    if (e.key === 'Tab') {
      // From one object to the next while the canvas has the keyboard;
      // past the last one it moves on as usual.
      if (where === 'canvas' && c.fx.tabTo(e.shiftKey)) e.preventDefault()
      return
    }
    const dir = PAN_KEYS[e.key]
    if (dir) {
      if (where !== 'canvas') return
      // The selection moves (1 px, Shift 10); with none the view pans.
      if (c.sel.size && !c.readOnly) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        c.fx.nudge(-dir[0] * step, -dir[1] * step)
      } else {
        pan(e, dir)
      }
      return
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (c.sel.size) {
        e.preventDefault()
        c.fx.act('delete', {})
      }
      return
    }
    if (e.key === 'Escape') {
      escape()
      return
    }
    if (where !== 'pointer') charKeys(e)
  }

  function onKeyUp(e: KeyboardEvent) {
    if (e.key !== ' ') return
    c.spaceDown = false
    d.el.classList.remove('is-space')
  }

  function onBlur() {
    c.spaceDown = false
    d.el.classList.remove('is-space')
  }

  /** A press outside the open menu closes it (the zoom button toggles). */
  function onDocDown(e: PointerEvent) {
    const m = c.menuEl
    if (!m) return
    const t = elOf(e.target)
    // Their buttons close it themselves (the same press again closes it).
    const toggle = '[data-ui="zoom"], [data-pic="tools"]'
    if (t && (m.contains(t) || t.closest(toggle))) return
    c.fx.closeMenu()
  }

  /**
   * ⌘C with objects selected: they are kept to paste on this canvas, and
   * the clipboard gets a mark for them instead of what it held.
   */
  function onCopy(e: ClipboardEvent) {
    if (!c.alive || isTyping(e.target) || !e.clipboardData || !c.sel.size) {
      return
    }
    // Text selected on the page is what is meant.
    if (!scope() || window.getSelection()?.toString()) return
    if (c.fx.copy(e.clipboardData)) e.preventDefault()
  }

  /**
   * Pictures pasted while the canvas is in use go onto it; objects copied
   * on it come back while the clipboard still holds their mark (or
   * nothing, where a browser drops the mark).
   */
  function onPaste(e: ClipboardEvent) {
    if (!c.alive || c.readOnly || isTyping(e.target) || !e.clipboardData) return
    if (!scope()) return
    const data = e.clipboardData
    const files = imageFiles(data.files)
    if (files.length) {
      e.preventDefault()
      const worldPoint = toWorld(c, { x: c.W / 2, y: c.H / 2 })
      c.fx.act('drop-files', { files, worldPoint })
      return
    }
    const token = data.getData?.(CLIP_TYPE) || null
    const empty = ![...(data.types ?? [])].length
    if (!token && !empty) return
    e.preventDefault()
    c.fx.paste(token)
  }

  const hasFiles = (e: DragEvent) =>
    !!e.dataTransfer && [...e.dataTransfer.types].includes('Files')

  d.el.addEventListener('dragover', (e) => {
    // Only looking: the page takes the files (into the message).
    if (!hasFiles(e) || c.readOnly) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    d.dropEl.hidden = false
  })
  d.el.addEventListener('dragleave', (e) => {
    const to = e.relatedTarget
    if (!(to instanceof Node) || !d.el.contains(to)) d.dropEl.hidden = true
  })
  d.el.addEventListener('drop', (e) => {
    if (!hasFiles(e) || !e.dataTransfer || c.readOnly) return
    e.preventDefault()
    d.dropEl.hidden = true
    measure(c)
    const files = imageFiles(e.dataTransfer.files)
    if (!files.length) return
    c.fx.act('drop-files', { files, worldPoint: toWorld(c, local(c, e)) })
  })

  return { onKey, onKeyUp, onBlur, onDocDown, onCopy, onPaste }
}
