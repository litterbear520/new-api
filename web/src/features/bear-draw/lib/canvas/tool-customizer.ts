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
import { esc, h } from './dom'
import { ICONS } from './icons'
import {
  DEFAULT_PREFS,
  IMAGE_TOOLS,
  type ImageToolId,
  READY_TOOLS,
  TOOL_ICONS,
  type ToolPrefs,
  toolPrefs,
} from './image-tools'

/*
 * 自定义工具栏 (T-04 … T-07), loaded when it opens: the 13 tools in a grid
 * (a click pins or unpins one; those that do nothing yet say 即将上线 and
 * can still be pinned), the bar as it will look (drag a tool, or
 * use ← →, to move it; 移除 unpins it), 显示工具名称, 恢复默认, 取消 and
 * 保存. Nothing changes until 保存. A modal dialog over the canvas: the
 * focus stays in it, Esc is 取消.
 */

const PIN_ICON =
  '<svg class="bd-cv-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>'

const FOCUSABLE = 'button:not([disabled]), input:not([disabled])'

/** The pins with `id` moved to place `to` (nothing when it can't go there). */
export function movePin(
  pins: readonly ImageToolId[],
  id: ImageToolId,
  to: number
): ImageToolId[] {
  const from = pins.indexOf(id)
  if (from < 0 || to < 0 || to >= pins.length || to === from) return [...pins]
  const next = pins.filter((p) => p !== id)
  next.splice(to, 0, id)
  return next
}

export function customizeTools(
  c: Ctx,
  opener: HTMLElement | null,
  save: (prefs: ToolPrefs) => void
): { close: () => void } {
  const L = c.L
  let draft: ToolPrefs = toolPrefs(c.toolPrefs)

  const scrim = h('div', 'bd-cv-dlg-scrim')
  const dlg = h('div', 'bd-cv-dlg')
  dlg.setAttribute('role', 'dialog')
  dlg.setAttribute('aria-modal', 'true')
  dlg.setAttribute('aria-labelledby', 'bd-cv-dlg-title')
  dlg.setAttribute('aria-describedby', 'bd-cv-dlg-note')
  dlg.innerHTML = `<header class="bd-cv-dlg-head"><div><h2 id="bd-cv-dlg-title">${esc(L.customizeTools)}</h2><p id="bd-cv-dlg-note">${esc(L.customizeNote)}</p></div><button type="button" class="bd-cv-dlg-btn" data-dlg="reset">${ICONS.undo}<span>${esc(L.restoreDefaults)}</span></button><button type="button" class="bd-cv-dlg-btn is-icon" data-dlg="close" aria-label="${esc(L.close)}" title="${esc(L.close)}">${ICONS.x}</button></header><div class="bd-cv-dlg-preview" role="group" aria-label="${esc(L.toolbarPreview)}"></div><div class="bd-cv-dlg-grid"></div><footer class="bd-cv-dlg-foot"><label><input type="checkbox" data-dlg="names"><span>${esc(L.showToolNames)}</span></label><button type="button" class="bd-cv-dlg-btn" data-dlg="cancel">${esc(L.cancel)}</button><button type="button" class="bd-cv-dlg-btn is-primary" data-dlg="save">${esc(L.save)}</button></footer>`
  scrim.append(dlg)
  const preview = dlg.querySelector<HTMLElement>('.bd-cv-dlg-preview')
  const grid = dlg.querySelector<HTMLElement>('.bd-cv-dlg-grid')
  const names = dlg.querySelector<HTMLInputElement>('[data-dlg="names"]')
  if (!preview || !grid || !names) throw new Error('Customizer markup')

  function draw() {
    if (!preview || !grid || !names) return
    names.checked = draft.names
    const quick = `<span class="bd-cv-dlg-fixed">${TOOL_ICONS.quickEdit}${draft.names ? `<span>${esc(L.quickEdit)}</span>` : ''}</span>`
    const pins = draft.pins
      .map((id) => {
        const name = L.toolNames[id]
        const label = draft.names ? `<span>${esc(name)}</span>` : ''
        return `<span class="bd-cv-dlg-pin" data-pin="${id}"><button type="button" class="bd-cv-dlg-chip" aria-label="${esc(name)}" aria-description="${esc(L.reorderHint)}" title="${esc(L.reorderHint)}">${TOOL_ICONS[id]}${label}</button><button type="button" class="bd-cv-dlg-unpin" data-unpin="${id}" aria-label="${esc(L.unpin(name))}" title="${esc(L.unpin(name))}">${ICONS.x}</button></span>`
      })
      .join('')
    preview.innerHTML = `${quick}${pins}<span class="bd-cv-dlg-fixed" aria-hidden="true">${ICONS.grip}${ICONS.download}</span>`
    grid.innerHTML = IMAGE_TOOLS.map((id) => {
      const on = draft.pins.includes(id)
      const soon = READY_TOOLS.has(id)
        ? ''
        : `<small class="bd-cv-dlg-soon">${esc(L.comingSoon)}</small>`
      return `<button type="button" class="bd-cv-dlg-tool" data-choice="${id}" aria-pressed="${on}">${TOOL_ICONS[id]}<span>${esc(L.toolNames[id])}</span>${soon}${PIN_ICON}</button>`
    }).join('')
  }

  /** Draws again with the focus back on the same control. */
  function redraw(focus: string | null) {
    draw()
    if (focus) dlg.querySelector<HTMLElement>(focus)?.focus()
  }

  function toggle(id: ImageToolId) {
    const pins = draft.pins.includes(id)
      ? draft.pins.filter((p) => p !== id)
      : [...draft.pins, id]
    draft = { ...draft, pins }
  }

  function move(id: ImageToolId, to: number) {
    const pins = movePin(draft.pins, id, to)
    if (pins.join() === draft.pins.join()) return
    draft = { ...draft, pins }
    redraw(`[data-pin="${id}"] .bd-cv-dlg-chip`)
  }

  const pinOf = (el: Element | null): ImageToolId | null => {
    const id = el?.closest<HTMLElement>('[data-pin]')?.dataset.pin
    return IMAGE_TOOLS.find((t) => t === id) ?? null
  }

  function close() {
    scrim.remove()
    if (c.dialog === handle) c.dialog = null
    const back = opener?.isConnected ? opener : c.d.el
    back.focus({ preventScroll: true })
  }

  dlg.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target : null
    if (!t) return
    const choice = t.closest<HTMLElement>('[data-choice]')?.dataset.choice
    const tool = IMAGE_TOOLS.find((id) => id === choice)
    if (tool) {
      toggle(tool)
      redraw(`[data-choice="${tool}"]`)
      return
    }
    const unpin = t.closest<HTMLElement>('[data-unpin]')?.dataset.unpin
    const gone = IMAGE_TOOLS.find((id) => id === unpin)
    if (gone) {
      const at = draft.pins.indexOf(gone)
      toggle(gone)
      // The focus goes to the tool now in its place, else the grid's.
      const next = draft.pins[Math.min(at, draft.pins.length - 1)]
      redraw(
        next
          ? `[data-pin="${next}"] .bd-cv-dlg-chip`
          : `[data-choice="${gone}"]`
      )
      return
    }
    switch (t.closest<HTMLElement>('[data-dlg]')?.dataset.dlg) {
      case 'reset':
        draft = toolPrefs(DEFAULT_PREFS)
        redraw('[data-dlg="reset"]')
        break
      case 'close':
      case 'cancel':
        close()
        break
      case 'save':
        close()
        save(toolPrefs(draft))
        break
      default:
        break
    }
  })
  names.addEventListener('change', () => {
    draft = { ...draft, names: names.checked }
    draw()
  })

  // Drag a tool in the preview onto another's place.
  let dragging: { id: ImageToolId; pointer: number } | null = null
  preview.addEventListener('pointerdown', (e) => {
    const id = pinOf(e.target instanceof Element ? e.target : null)
    if (
      !id ||
      dragging ||
      e.button !== 0 ||
      !(e.target as Element).closest('.bd-cv-dlg-chip')
    ) {
      return
    }
    // Another finger neither takes the drag over nor ends it.
    dragging = { id, pointer: e.pointerId }
    try {
      preview.setPointerCapture(e.pointerId)
    } catch {
      // The pointer may already be gone.
    }
  })
  preview.addEventListener('pointerup', (e) => {
    const d = dragging
    if (!d || d.pointer !== e.pointerId) return
    dragging = null
    const under =
      typeof document.elementFromPoint === 'function'
        ? document.elementFromPoint(e.clientX, e.clientY)
        : null
    const onto = pinOf(under)
    if (onto && onto !== d.id) move(d.id, draft.pins.indexOf(onto))
  })
  preview.addEventListener('pointercancel', (e) => {
    if (dragging?.pointer === e.pointerId) dragging = null
  })

  dlg.addEventListener('keydown', (e) => {
    const t = e.target instanceof HTMLElement ? e.target : null
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
      return
    }
    if (e.key === 'Tab') {
      // The focus stays in the dialog.
      const list = [...dlg.querySelectorAll<HTMLElement>(FOCUSABLE)]
      const at = t ? list.indexOf(t) : -1
      const step = e.shiftKey ? -1 : 1
      e.preventDefault()
      list[(at + step + list.length) % list.length]?.focus()
      return
    }
    const id = t?.classList.contains('bd-cv-dlg-chip') ? pinOf(t) : null
    if (id && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault()
      const at = draft.pins.indexOf(id)
      move(id, at + (e.key === 'ArrowLeft' ? -1 : 1))
    }
  })
  // The grid scrolls; the canvas does not zoom under it.
  scrim.addEventListener('wheel', (e) => e.stopPropagation())

  const handle = { close }
  draw()
  c.fx.closeMenu()
  c.d.ui.append(scrim)
  grid.querySelector<HTMLElement>('button')?.focus()
  return handle
}
