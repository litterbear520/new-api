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
import { onFile, pictureLook } from '../scene/look'
import { burnMarks, type Burned } from './burn'
import type { Ctx, MarkRec, NodeRec } from './context'
import { closest, elOf, esc, report } from './dom'
import { ICONS } from './icons'
import { markNode, ticket } from './query'
import type { MarkInfo } from './types'

/*
 * The 圈选 panel (top right while the tool is on): the numbered marks with
 * a note each, 清空 and 完成圈选, which hands the page the marked picture.
 */
export function createMarkPanel(c: Ctx) {
  const panel = c.d.panel
  let html = ''
  // A redraw replaces the note inputs and would cut off an input method's
  // composition, so it waits until the composition ends.
  let composing = false
  let redrawLater = false

  function header(n: NodeRec | null): string {
    const L = c.L
    const sub = n
      ? `<span class="bd-cv-pn-sub">${esc(n.it.label || L.thisPicture)}</span>`
      : ''
    return `<div class="bd-cv-pn-hd"><span class="bd-cv-pn-ic">${ICONS.lasso}</span><b>${esc(L.mark)}</b>${sub}<button type="button" class="bd-cv-pn-x" data-pn="close" title="${esc(L.exitMarkTip)}" aria-label="${esc(L.exitMark)}">${ICONS.x}</button></div>`
  }

  function body(n: NodeRec | null, marks: MarkRec[]): string {
    const L = c.L
    if (!n) return `<p class="bd-cv-pn-empty">${esc(L.markPickFirst)}</p>`
    const shape = (id: 'free' | 'box', label: string) =>
      `<button type="button" data-pn="shape" data-shape="${id}" aria-pressed="${c.markShape === id}">${esc(label)}</button>`
    const shapes = `<div class="bd-cv-pn-shapes" role="group" aria-label="${esc(L.markShape)}">${shape('free', L.markFree)}${shape('box', L.markBox)}</div>`
    if (!marks.length) {
      const hint = c.markShape === 'box' ? L.markEmptyBox : L.markEmpty
      return `${shapes}<p class="bd-cv-pn-empty">${esc(hint)}</p>`
    }
    const items = marks.map(
      (m) =>
        `<li><span class="bd-cv-pn-n">${m.n}</span><input data-mk="${m.n}" value="${esc(m.note)}" placeholder="${esc(L.markNote)}" maxlength="80" aria-label="${esc(L.markNoteLabel(m.n))}"><button type="button" data-pn="del" data-n="${m.n}" title="${esc(L.markRemove)}" aria-label="${esc(L.markRemoveLabel(m.n))}">${ICONS.x}</button></li>`
    )
    return `${shapes}<ol class="bd-cv-pn-list bd-cv-scroll">${items.join('')}</ol>`
  }

  function footer(n: NodeRec | null, marks: MarkRec[]): string {
    const L = c.L
    const off = marks.length ? '' : ' disabled'
    // right after 「清空」 there is nothing to mark off, but 撤销 still works
    const canUndo =
      marks.length > 0 || (n != null && c.markCleared?.id === n.id)
    const undoOff = canUndo ? '' : ' disabled'
    return `<div class="bd-cv-pn-ft"><button type="button" data-pn="undo"${undoOff}>${esc(L.markUndo)}</button><button type="button" data-pn="clear"${off}>${esc(L.clear)}</button><button type="button" class="is-primary" data-pn="done"${off}>${ICONS.check}<span>${esc(L.markDone)}</span></button></div>`
  }

  function renderPanel() {
    const show = c.tool === 'mark'
    panel.hidden = !show
    if (!show) {
      html = ''
      c.markCleared = null
      return
    }
    if (composing && panel.contains(document.activeElement)) {
      redrawLater = true
      return
    }
    const n = markNode(c)
    const marks = n ? n.marks : []
    if (n) c.fx.hideToast()
    const next = header(n) + body(n, marks) + footer(n, marks)
    if (next === html) return
    // Keep the caret in the note being typed when the panel is redrawn.
    const active = document.activeElement
    const typing =
      active instanceof HTMLInputElement && panel.contains(active)
        ? {
            mk: active.dataset.mk,
            a: active.selectionStart,
            b: active.selectionEnd,
          }
        : null
    html = next
    panel.innerHTML = next
    if (!typing?.mk) return
    const inp = panel.querySelector<HTMLInputElement>(
      `[data-mk="${typing.mk}"]`
    )
    if (!inp) return
    inp.focus({ preventScroll: true })
    inp.setSelectionRange(typing.a, typing.b)
  }

  async function marksDone(n: NodeRec, btn: HTMLButtonElement | null) {
    if (!n.marks.length) return
    // The marks as they are now: the picture and the positions sent with
    // it come from the same ones, whatever is undone while it encodes.
    const it = n.it
    const { w, h } = it.natural
    // Drawn on the picture as it shows (cropped, mirrored): sent on its file.
    const look = pictureLook(it)
    const marks = n.marks.map((m) => {
      const [ax, ay] = onFile(look, m.ax, m.ay)
      const pts = m.pts.map(([u, v]) => onFile(look, u, v))
      return { ...m, pts, ax, ay }
    })
    const info: MarkInfo[] = marks.map((m) => ({
      n: m.n,
      note: m.note,
      closed: m.closed,
      points: m.pts.map(([u, v]): [number, number] => [
        Math.round(u * w),
        Math.round(v * h),
      ]),
    }))
    if (btn) btn.disabled = true
    // Another project shown by then gets nothing of this one.
    const ok = ticket(c, () => !n.dead)
    let res: Burned = { blob: null, marksOnly: true }
    try {
      res = await burnMarks(await c.fx.fullUrl(n), w, h, marks)
    } catch (err) {
      report(err)
    }
    if (!ok()) return
    c.fx.act('mark-done', {
      ids: [n.id],
      kind: 'image',
      image: it,
      images: [it],
      marks: info,
      png: res.blob,
      marksOnly: res.marksOnly,
    })
    c.fx.setTool('select')
  }

  panel.addEventListener('compositionstart', () => {
    composing = true
  })
  const endComposition = () => {
    composing = false
    if (!redrawLater) return
    redrawLater = false
    // after the input event that carries the composed text
    const ok = ticket(c)
    requestAnimationFrame(() => {
      if (ok()) renderPanel()
    })
  }
  panel.addEventListener('compositionend', endComposition)
  // leaving the note mid-composition may not end it with an event
  panel.addEventListener('focusout', () => {
    if (composing) endComposition()
  })

  panel.addEventListener('input', (e) => {
    const inp = elOf(e.target)
    const n = markNode(c)
    if (!(inp instanceof HTMLInputElement) || !inp.dataset.mk || !n) return
    const m = n.marks.find((x) => x.n === Number(inp.dataset.mk))
    if (!m) return
    m.note = inp.value
    c.fx.saveMarks(n)
  })

  panel.addEventListener('keydown', (e) => {
    // Enter picks a candidate and Esc drops it while an input method is composing
    // oxlint-disable-next-line unicorn/prefer-keyboard-event-key -- Safari's composing Enter is keyCode 229
    if (e.isComposing || e.keyCode === 229) return
    const t = elOf(e.target)
    if (e.key === 'Enter' && t instanceof HTMLInputElement && t.dataset.mk) {
      e.preventDefault()
      const next = t.closest('li')?.nextElementSibling?.querySelector('input')
      if (next) next.focus()
      else t.blur()
    } else if (e.key === 'Escape') {
      if (t instanceof HTMLElement) t.blur()
      c.d.el.focus({ preventScroll: true })
    }
  })

  panel.addEventListener('click', (e) => {
    const b = closest(e.target, '[data-pn]')
    if (!b) return
    const n = markNode(c)
    const k = b.dataset.pn
    if (k === 'close') {
      c.fx.setTool('select')
    } else if (k === 'shape') {
      c.markShape = b.dataset.shape === 'box' ? 'box' : 'free'
      renderPanel()
    } else if (k === 'undo') {
      c.fx.undoMark()
    } else if (k === 'clear') {
      c.fx.clearMarks()
    } else if (k === 'del' && n) {
      n.marks = n.marks.filter((m) => m.n !== Number(b.dataset.n))
      n.marks.forEach((m, i) => {
        m.n = i + 1
      })
      c.fx.saveMarks(n)
      c.fx.renderMarks(n)
      renderPanel()
    } else if (k === 'done' && n) {
      void marksDone(n, b instanceof HTMLButtonElement ? b : null)
    }
  })

  return { renderPanel }
}
