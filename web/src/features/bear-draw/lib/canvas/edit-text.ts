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
import { nearestRatio } from '../../constants'
import type { ImageItem } from '../../types'
import { sameLook } from '../scene/look'
import { rotatedBox } from '../scene/rotation'
import {
  changedLines,
  MAX_BRIEF,
  MAX_FIELD,
  type TextLine,
  textEditBrief,
} from '../text-edit'
import type { Ctx, NodeRec, PictureOpen, PictureTool } from './context'
import { esc, h, report, translate } from './dom'
import { ICONS } from './icons'
import { noteHtml } from './media'
import { answerOf, endEdit, nearView } from './picture-edit'
import { cameraBeside, drawnRect, editCost, sRect } from './query'
import type { Camera, NoteLine, ReadTextResult } from './types'

/*
 * 改文字's panel (M-10 … M-13), loaded when it opens: beside the picture
 * as 调色's is. It asks the page to read the words in the picture as it
 * looks (CanvasOptions.readText), shows a numbered field for each line,
 * and 开始画新图 hands the lines changed to the page (editText), which
 * draws the picture with them as one new picture in the middle of the
 * view; meanwhile the panel steps aside. Drawn, the new picture is
 * selected (which ends the panel); not drawn, the panel comes back with
 * the words as they were typed and why. 取消 or Esc drop the changes.
 *
 * A field pointed at or focused marks its line on the picture. The
 * picture's reading is kept while the page is open, with the words typed
 * in it since: the panel opened again on the picture as it looked then
 * reads nothing (nothing is charged) until 重新识别. A reading still
 * coming is kept too: closing the panel does not call it off (it is
 * charged all the same), and the panel opened again waits for it.
 */

/** One picture's reading: as it looked, its lines, and what is typed in them. */
type Reading = {
  it: ImageItem
  lines: readonly TextLine[]
  /** The picture as the words were read in it: what goes out. */
  png: Blob
  typed: string[]
}

/** Readings kept on a canvas at most (the oldest go first). */
const KEPT = 20

/** Each canvas's readings, the newest last, of the project shown (Ctx.epoch). */
const readings = new WeakMap<
  Ctx,
  { epoch: number; byId: Map<string, Reading | Asking> }
>()

/** The canvas's readings; none once it shows another project. */
function keptOn(c: Ctx): Map<string, Reading | Asking> {
  let kept = readings.get(c)
  if (kept?.epoch !== c.epoch) {
    kept = { epoch: c.epoch, byId: new Map() }
    readings.set(c, kept)
  }
  return kept.byId
}

/**
 * The reading of `it`, or the one coming, while it looks as it did then,
 * made the newest.
 */
function readingOf(c: Ctx, it: ImageItem): Reading | Asking | null {
  const kept = keptOn(c)
  const r = kept.get(it.id)
  if (!r) return null
  kept.delete(it.id)
  if (!sameLook(r.it, it)) return null
  kept.set(it.id, r)
  return r
}

function keep(kept: Map<string, Reading | Asking>, r: Reading | Asking) {
  kept.delete(r.it.id)
  kept.set(r.it.id, r)
  for (const id of kept.keys()) {
    if (kept.size <= KEPT) break
    kept.delete(id)
  }
}

/** A reading not back yet, of the picture as it looked then. */
type Asking = {
  it: ImageItem
  answer: Promise<Reading | NotRead>
}

type NotRead = Exclude<ReadTextResult, { status: 'done' }>

/**
 * Asks the page to read `it` (ReadTextResult), kept as being asked in
 * place of any reading of it until the answer comes; then the reading is
 * kept in its place, a failure not at all. Kept on the project shown as
 * it was asked: another one shown since gets nothing.
 */
function ask(
  c: Ctx,
  read: (it: ImageItem, signal: AbortSignal) => Promise<ReadTextResult>,
  it: ImageItem
): Promise<Reading | NotRead> {
  const kept = keptOn(c)
  const asking: Asking = {
    it,
    answer: read(it, new AbortController().signal).then(
      (res): Reading | NotRead =>
        res.status === 'done'
          ? { it, lines: res.lines, png: res.png, typed: [] }
          : res,
      (err: unknown): NotRead => {
        report(err)
        return { status: 'cancelled' }
      }
    ),
  }
  keep(kept, asking)
  void asking.answer.then((res) => {
    if (kept.get(it.id) !== asking) return
    if ('status' in res) kept.delete(it.id)
    else keep(kept, res)
  })
  return asking.answer
}

const asRead = (r: Reading) => r.lines.map((l) => l.text)

export function textEditSession(
  c: Ctx,
  n: NodeRec,
  open: PictureOpen
): PictureTool {
  const L = c.L
  const live = open.live
  const seen = open.seen
  /** Readings asked for by this panel: only the last one is shown. */
  let asked = 0

  const panel = h('aside', 'bd-cv-text-edit')
  panel.setAttribute('aria-label', L.toolNames.editText)
  panel.tabIndex = -1
  panel.innerHTML = `<header><strong>${esc(L.toolNames.editText)}</strong><button type="button" class="bd-cv-text-again" data-te="again" hidden>${esc(L.pictureTextReadAgain)}</button><button type="button" class="bd-cv-adjust-btn is-icon" data-te="close" aria-label="${esc(L.close)}" title="${esc(L.close)}">${ICONS.x}</button></header><div class="bd-cv-text-body"><p class="bd-cv-text-state" role="status"></p><button type="button" class="bd-cv-text-btn" data-te="retry" hidden>${esc(L.retry)}</button><p class="bd-cv-text-note" hidden>${esc(L.pictureTextNote)}</p><div class="bd-cv-text-fields"></div></div><footer><button type="button" class="bd-cv-text-btn" data-te="cancel">${esc(L.cancel)}</button><button type="button" class="bd-cv-text-btn is-primary" data-te="apply">${esc(L.pictureTextApply)}</button></footer>`
  const part = <T extends HTMLElement>(sel: string): T => {
    const el = panel.querySelector<T>(sel)
    if (!el) throw new Error('Text panel markup')
    return el
  }
  const state = part<HTMLParagraphElement>('.bd-cv-text-state')
  const note = part<HTMLParagraphElement>('.bd-cv-text-note')
  const fields = part<HTMLDivElement>('.bd-cv-text-fields')
  const again = part<HTMLButtonElement>('[data-te="again"]')
  const retry = part<HTMLButtonElement>('[data-te="retry"]')
  const apply = part<HTMLButtonElement>('[data-te="apply"]')
  /** Where a field's line is on the picture. */
  const spot = h('div', 'bd-cv-text-spot')
  spot.hidden = true

  let reading: Reading | null = null
  let inputs: HTMLTextAreaElement[] = []
  let busy = false
  /** The line whose field is pointed at, and the one focused. */
  let pointed: number | null = null
  let focused: number | null = null
  /** The view as the panel last left it (null: not yet opened). */
  let framed: Camera | null = null

  const changes = () =>
    reading
      ? changedLines(
          reading.lines,
          inputs.map((i) => i.value)
        )
      : []

  function sync() {
    apply.disabled = busy || !reading || !changes().length
    const box = rotatedBox(seen)
    const cost = editCost(c, nearestRatio(box.w, box.h))
    apply.textContent = cost ? L.pictureTextApplyCost(cost) : L.pictureTextApply
  }

  function say(text: string | readonly NoteLine[] | null) {
    const list = typeof text === 'string' ? [text] : (text ?? [])
    state.hidden = !list.length
    state.innerHTML = list.map((l) => `<span>${noteHtml(l)}</span>`).join('')
  }

  /** Marks the line pointed at, else the one focused, where the picture shows it. */
  function place() {
    const i = pointed ?? focused
    const line = i === null ? undefined : reading?.lines[i]
    const r = drawnRect(c, n.id)
    if (!line || !r || panel.hidden) {
      spot.hidden = true
      return
    }
    // The lines were read in the picture as it looks: its upright box.
    const on = sRect(
      c,
      r.x + line.x * r.w,
      r.y + line.y * r.h,
      line.w * r.w,
      line.h * r.h
    )
    spot.hidden = false
    spot.style.transform = translate(on.x, on.y)
    spot.style.width = `${on.w}px`
    spot.style.height = `${on.h}px`
  }

  function show(r: Reading) {
    reading = r
    pointed = null
    focused = null
    inputs = []
    const rows = r.lines.map((line, i) => {
      const input = h('textarea', 'bd-cv-text-field')
      input.rows = Math.max(1, Math.min(4, Math.ceil(line.text.length / 27)))
      input.maxLength = MAX_FIELD
      input.value = r.typed[i] ?? line.text
      input.placeholder = L.pictureTextEmpty
      input.setAttribute('aria-label', L.pictureTextLine(i + 1))
      input.addEventListener('input', () => {
        r.typed = inputs.map((x) => x.value)
        say(null)
        sync()
      })
      input.addEventListener('pointerenter', () => {
        pointed = i
        place()
      })
      input.addEventListener('pointerleave', () => {
        if (pointed === i) pointed = null
        place()
      })
      input.addEventListener('focus', () => {
        focused = i
        place()
      })
      input.addEventListener('blur', () => {
        if (focused === i) focused = null
        place()
      })
      inputs.push(input)
      const row = h('div', 'bd-cv-text-row')
      const num = h('span', 'bd-cv-text-num')
      num.setAttribute('aria-hidden', 'true')
      num.textContent = String(i + 1)
      row.append(num, input)
      return row
    })
    fields.replaceChildren(...rows)
    note.hidden = !r.lines.length
    again.hidden = false
    if (!r.lines.length) say(L.pictureTextNone)
    place()
    inputs[0]?.focus({ preventScroll: true })
  }

  /**
   * Moves the view so the panel leaves the picture in sight, as it opens
   * and again when what it shows makes it taller (the lines read); not
   * once the user has moved the view since.
   */
  function reframe() {
    if (framed && !c.camAnim && !nearView(c.cam, framed)) return
    const to = cameraBeside(c, n.id, panel)
    framed = to ?? { ...c.cam }
    if (!to) return
    c.fitTarget = null
    c.fx.animateCam(to)
  }

  /** Clears the fields: nothing read to show. */
  function clear() {
    reading = null
    inputs = []
    fields.replaceChildren()
    note.hidden = true
    again.hidden = true
    pointed = null
    focused = null
    place()
  }

  /** Reads the picture, or waits for the reading of it coming (`coming`). */
  async function recognize(coming?: Asking) {
    const read = c.o.readText
    if (!read) return
    const mine = ++asked
    clear()
    retry.hidden = true
    say(L.pictureTextReading)
    sync()
    const res = await (coming?.answer ?? ask(c, read, seen))
    // Another picture, the panel closed or asked again: not for it.
    if (!live() || mine !== asked) return
    if (!('status' in res)) {
      say(null)
      show(res)
    } else {
      say(res.status === 'failed' ? res.lines : null)
      retry.hidden = false
      retry.focus({ preventScroll: true })
    }
    sync()
    reframe()
  }

  /** 取消 or Esc: what was typed is dropped, here and in the reading kept. */
  function drop() {
    if (reading) reading.typed = asRead(reading)
  }

  async function submit() {
    const draw = c.o.editText
    const r = reading
    const list = changes()
    if (!draw || busy || !r || !list.length) return
    const brief = textEditBrief(list)
    if (brief.length > MAX_BRIEF) {
      say(L.pictureTextTooLong)
      return
    }
    busy = true
    sync()
    say(null)
    panel.hidden = true
    place()
    const before = { ...c.cam }
    const res = await answerOf(
      c,
      draw({ it: seen, brief, png: r.png, open: live })
    )
    busy = false
    // Drawn: what was typed went into the new picture.
    if (res.status === 'done') r.typed = asRead(r)
    // Gone meanwhile: the page told of any failure itself.
    endEdit(c, open, res, {
      before,
      framed: null,
      select: (id) => [id],
      back: (lines) => {
        panel.hidden = false
        say(lines)
        sync()
        inputs[0]?.focus({ preventScroll: true })
        place()
      },
    })
  }

  panel.addEventListener('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button') : null
    if (!b || b.disabled) return
    switch (b.dataset.te) {
      case 'close':
      case 'cancel':
        drop()
        open.end()
        break
      case 'retry':
      case 'again':
        void recognize()
        break
      case 'apply':
        void submit()
        break
      default:
        break
    }
  })
  // The fields scroll; the canvas does not zoom under them.
  panel.addEventListener('wheel', (e) => e.stopPropagation())

  c.d.ui.append(spot, panel)
  panel.focus({ preventScroll: true })
  const kept = readingOf(c, seen)
  if (kept && !('answer' in kept)) {
    show(kept)
    sync()
  } else {
    void recognize(kept ?? undefined)
  }
  reframe()

  return {
    place,
    cancel: drop,
    close: () => {
      const focusedIn = panel.contains(document.activeElement)
      panel.remove()
      spot.remove()
      if (focusedIn) c.d.el.focus({ preventScroll: true })
    },
  }
}
