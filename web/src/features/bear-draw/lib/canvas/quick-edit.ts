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
import { nearestRatio, ratioSize } from '../../constants'
import type { Ratio } from '../../types'
import { imageBox, union } from '../scene/layout'
import type { Ctx, NodeRec, PictureOpen, PictureTool } from './context'
import { composingKey, h, translate } from './dom'
import { BARS_BOTTOM, clamp } from './geometry'
import { noteHtml } from './media'
import { answerOf, endEdit } from './picture-edit'
import {
  cameraLifting,
  cameraShowing,
  drawnRect,
  editCost,
  sRect,
} from './query'
import type { Camera, NoteLine, Rect } from './types'

/*
 * 快捷编辑's panel (M-20 … M-23), loaded when it opens: under the picture
 * in its toolbar's place, the words, three groups of words to add, and
 * 生成, which says what the picture is likely to cost (Enter presses it).
 * 生成 hands the change to the page (CanvasOptions.quickEdit), which
 * draws it as one picture without the planner; meanwhile the panel steps
 * aside, the new picture waits 24 px right of this one, as wide and top
 * aligned, and the view shows both. Done, both are selected (which ends
 * the panel); not drawn, the view goes back and the panel says why. The
 * view moves only while the user has not moved it since.
 */

/** As long as the words may be (the 图像生成器's MAX_TEXT). */
const MAX_TEXT = 15800

/** Between the picture and the new one, as on the original site. */
const GAP = 24

/** What ends a piece of the words and joins it to the next. */
const JOINS = /[，,。\s]+$/u

/**
 * The words with `word` of a group added (M-22): in place of the group's
 * `last` pick while the words still end with it as a piece of its own,
 * else after them, joined by `join` (without a join left before it).
 */
export function withWord(
  text: string,
  word: string,
  last: string | undefined,
  join: string
): string {
  const typed = text.trimEnd()
  if (last && typed.endsWith(last)) {
    const before = typed.slice(0, typed.length - last.length)
    if (!before.trim() || JOINS.test(before)) return before + word
  }
  const base = text.trim().replace(JOINS, '')
  return base ? base + join + word : word
}

/**
 * Where the new picture waits beside `picture` (world), as big as it
 * waits there: 24 px right of it, top edges level, as wide, at the ratio
 * of the list nearest the picture's.
 */
export function quickEditBox(picture: Rect): { box: Rect; ratio: Ratio } {
  const ratio = nearestRatio(picture.w, picture.h)
  const [w, h] = ratioSize(ratio)
  const size = imageBox({ w, h }, picture.w)
  const box = { x: picture.x + picture.w + GAP, y: picture.y, ...size }
  return { box, ratio }
}

export function quickEditSession(
  c: Ctx,
  n: NodeRec,
  open: PictureOpen
): PictureTool {
  const L = c.L
  const live = open.live
  const panel = h('section', 'bd-cv-quick')
  panel.setAttribute('aria-label', L.quickEdit)
  const form = h('form', 'bd-cv-quick-form')
  const input = h('textarea', 'bd-cv-quick-input')
  input.rows = 2
  input.maxLength = MAX_TEXT
  input.placeholder = L.quickEditHint
  input.setAttribute('aria-label', L.quickEditHint)
  const run = h('button', 'bd-cv-quick-run')
  run.type = 'submit'
  run.textContent = L.quickRun
  form.append(input, run)
  const groups = h('div', 'bd-cv-quick-groups')
  const note = h('p', 'bd-cv-quick-note')
  note.setAttribute('role', 'status')
  note.hidden = true
  panel.append(form, groups, note)

  let busy = false
  /** The group whose words show. */
  let opened: { holder: HTMLElement; trigger: HTMLButtonElement } | null = null
  /** Each group's last word picked, by its name. */
  const picked = new Map<string, string>()

  function update() {
    run.disabled = busy || !input.value.trim()
    const r = drawnRect(c, n.id)
    const cost = r && editCost(c, quickEditBox(r).ratio)
    run.textContent = cost ? L.quickRunCost(cost) : L.quickRun
  }

  function say(lines: readonly NoteLine[] | null) {
    note.hidden = !lines?.length
    note.innerHTML = (lines ?? [])
      .map((l) => `<span>${noteHtml(l)}</span>`)
      .join('')
  }

  function closeMenu() {
    if (!opened) return
    opened.trigger.setAttribute('aria-expanded', 'false')
    opened.holder.querySelector('.bd-cv-quick-words')?.remove()
    opened = null
  }

  for (const group of L.quickPresets) {
    const holder = h('div', 'bd-cv-quick-group')
    const trigger = h('button', 'bd-cv-quick-trigger')
    trigger.type = 'button'
    trigger.textContent = group.name
    trigger.setAttribute('aria-expanded', 'false')
    trigger.addEventListener('click', () => {
      const again = opened?.trigger === trigger
      closeMenu()
      if (again) return
      const words = h('div', 'bd-cv-quick-words')
      words.setAttribute('role', 'group')
      words.setAttribute('aria-label', group.name)
      for (const word of group.words) {
        const pick = h('button', 'bd-cv-quick-word')
        pick.type = 'button'
        pick.textContent = word
        pick.addEventListener('click', () => {
          const last = picked.get(group.name)
          input.value = withWord(input.value, word, last, L.quickJoin)
          picked.set(group.name, word)
          closeMenu()
          update()
          say(null)
          input.focus({ preventScroll: true })
        })
        words.append(pick)
      }
      holder.append(words)
      // Above its button when it would run under the canvas's bottom bars
      // or out of the card, and right-aligned when it would run off its
      // right edge, as on the original site.
      const at = words.getBoundingClientRect()
      const area = c.d.el.getBoundingClientRect()
      words.classList.toggle('is-up', at.bottom > area.bottom - 72)
      words.classList.toggle('is-end', at.right > area.right - 8)
      trigger.setAttribute('aria-expanded', 'true')
      opened = { holder, trigger }
    })
    holder.append(trigger)
    groups.append(holder)
  }

  // Esc shuts the words first; the canvas then closes the panel (input.ts).
  panel.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !opened || composingKey(e)) return
    e.preventDefault()
    e.stopPropagation()
    const trigger = opened.trigger
    closeMenu()
    trigger.focus({ preventScroll: true })
  })
  // A press anywhere but the open group shuts its words.
  const onDocDown = (e: PointerEvent) => {
    if (
      opened &&
      !(e.target instanceof Node && opened.holder.contains(e.target))
    ) {
      closeMenu()
    }
  }
  document.addEventListener('pointerdown', onDocDown, true)
  input.addEventListener('input', () => {
    update()
    say(null)
  })
  // Enter draws, Shift+Enter starts a line; an input method's Enter is its own.
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || composingKey(e)) return
    e.preventDefault()
    if (!run.disabled) void submit()
  })
  // The words scroll; the canvas does not zoom under them.
  panel.addEventListener('wheel', (e) => e.stopPropagation())

  const room = (): Rect => {
    const top = BARS_BOTTOM + 8
    return { x: 8, y: top, w: c.W - 16, h: c.H - 72 - top }
  }

  /** Moves the view to show `box` (world) when it is not in view; the camera it moves to. */
  function show(box: Rect): Camera | null {
    const to = cameraShowing(c, box, room(), false)
    if (!to) return null
    c.fitTarget = null
    c.fx.animateCam(to)
    return to
  }

  async function submit() {
    const text = input.value.trim()
    const draw = c.o.quickEdit
    const r = drawnRect(c, n.id)
    if (!text || busy || !draw || !r || !live()) return
    const { box, ratio } = quickEditBox(r)
    closeMenu()
    say(null)
    busy = true
    update()
    panel.hidden = true
    const before: Camera = { ...c.cam }
    const framed = show(union(r, box) ?? box)
    const res = await answerOf(
      c,
      draw({ it: n.it, text, box, ratio, open: live })
    )
    busy = false
    update()
    endEdit(c, open, res, {
      before,
      framed,
      show: (id) => {
        const made = drawnRect(c, id)
        if (made) show(union(drawnRect(c, n.id), made) ?? made)
      },
      select: (id) => [n.id, id],
      back: (lines) => {
        panel.hidden = false
        say(lines)
        place()
        input.focus({ preventScroll: true })
      },
    })
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault()
    void submit()
  })

  /** Under the picture in its toolbar's place; above it when there is no room. */
  function place() {
    const r = drawnRect(c, n.id)
    if (!r || panel.hidden) return
    const on = sRect(c, r.x, r.y, r.w, r.h)
    const w = panel.offsetWidth
    const ph = panel.offsetHeight
    const x = clamp(on.x + on.w / 2 - w / 2, 8, Math.max(8, c.W - w - 8))
    const below = on.y + on.h + GAP
    const y =
      below + ph <= c.H - 72
        ? below
        : clamp(
            on.y - ph - GAP,
            BARS_BOTTOM,
            Math.max(BARS_BOTTOM, c.H - ph - 8)
          )
    panel.style.transform = translate(Math.round(x), Math.round(y))
  }

  update()
  c.d.ui.append(panel)
  // No room under the picture: the view moves up once to make it.
  const r = drawnRect(c, n.id)
  if (r && !c.camAnim) {
    const on = sRect(c, r.x, r.y, r.w, r.h)
    const to = cameraLifting(c.cam, on, room(), GAP + panel.offsetHeight)
    if (to) {
      c.fitTarget = null
      c.fx.animateCam(to)
    }
  }
  place()
  input.focus({ preventScroll: true })

  return {
    place,
    close: () => {
      document.removeEventListener('pointerdown', onDocDown, true)
      closeMenu()
      const focused = panel.contains(document.activeElement)
      panel.remove()
      if (focused) {
        // The toolbar comes back: 快捷编辑 takes the focus again.
        c.tbFocus = 'quick'
        c.d.el.focus({ preventScroll: true })
      }
    },
  }
}
