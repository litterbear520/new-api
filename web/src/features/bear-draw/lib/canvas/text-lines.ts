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

/*
 * The lines words are set in on the canvas, as the browser broke them
 * (canvas.css: pre-wrap, overflow-wrap anywhere): between words, at the
 * user's line breaks, and inside a word too long for the line. 合并图层
 * draws its words in these lines. jsdom sets no words, so the tests hand
 * in their own (vi.mock of this file).
 */

/**
 * The lines of `el`'s words as the page shows them, each without the
 * spaces it ends in (they hang past the line and show nothing). Read with
 * the object unturned: along a turned line its letters' boxes climb.
 * Null when the browser lays nothing out.
 */
export function laidOutLines(el: HTMLElement): string[] | null {
  const range = document.createRange()
  if (typeof range.getBoundingClientRect !== 'function') return null
  const obj = el.closest<HTMLElement>('.bd-cv-obj') ?? el
  const turn = obj.style.transform
  obj.style.transform = 'none'
  try {
    const lines: string[] = []
    let line = ''
    let top: number | null = null
    let text = ''
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      let at = 0
      for (const ch of node.nodeValue ?? '') {
        const end = at + ch.length
        text += ch
        if (ch === '\n') {
          lines.push(line.trimEnd())
          line = ''
          top = null
        } else {
          range.setStart(node, at)
          range.setEnd(node, end)
          const box = range.getBoundingClientRect()
          if (box.height) {
            // A letter more than half its height lower starts the next line.
            if (top !== null && box.top > top + box.height / 2) {
              lines.push(line.trimEnd())
              line = ''
              top = null
            }
            top ??= box.top
          }
          line += ch
        }
        at = end
      }
    }
    // A line break at the very end starts no line of its own.
    if (!text.endsWith('\n') || !text) lines.push(line.trimEnd())
    return lines
  } finally {
    obj.style.transform = turn
  }
}

/**
 * The height (units) the text `id` takes set in `look`, at its width, as
 * typing measures it (create.ts): read from its element on the canvas
 * that holds `inside`. Null when the text is not shown there or the page
 * lays nothing out.
 */
export function laidOutHeight(
  inside: Element,
  id: string,
  look: { size?: number; font?: string }
): number | null {
  const shown = inside
    .closest('.bd-cv')
    ?.querySelectorAll<HTMLElement>('.bd-cv-obj.is-text')
  const obj = [...(shown ?? [])].find((el) => el.dataset.cvId === id)
  const body = obj?.firstElementChild
  if (!obj || !(body instanceof HTMLElement)) return null
  const st = obj.style
  const was = { size: st.fontSize, font: st.fontFamily }
  if (look.size !== undefined) st.fontSize = `${look.size}px`
  if (look.font !== undefined) st.fontFamily = look.font
  try {
    return Math.ceil(body.offsetHeight) || null
  } finally {
    st.fontSize = was.size
    st.fontFamily = was.font
  }
}
