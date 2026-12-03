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
 * 改文字 (M-10 … M-13): what the planner model is asked to read in a
 * picture, how its reply is read (it is untrusted text), and what the
 * image model is told to change. Pure, for the panel and the page alike.
 */

/** A line of words in a picture; its box 0..1 of the picture, from the top left. */
export type TextLine = {
  text: string
  x: number
  y: number
  w: number
  h: number
}

/** A line and what the user wrote over it ('' takes the words out). */
export type TextChange = { line: TextLine; to: string }

/** As many lines as are read, and as long as each may be (the replica's). */
export const MAX_LINES = 96
export const MAX_LINE = 600
/** As long as one field of the panel may be. */
export const MAX_FIELD = 1200
/** As long as the changes may be in one go. */
export const MAX_BRIEF = 15_000

/** How big the picture goes to be read, and to be changed (the replica's selectionPng). */
export const READ_LIMITS = { side: 1200, pixels: 890_000 }

/** What the planner model is asked, with the picture. */
export const READ_PROMPT = `Find every line of text in this picture. Reply with JSON only, nothing else, in this form:
{"lines":[{"text":"…","x":0.1,"y":0.2,"w":0.5,"h":0.08}]}
One item per line, in reading order, the text exactly as written there. x, y, w and h are the line's box as parts 0 to 1 of the picture's width and height, x and y its top-left corner, measured from the picture's top-left corner. At most ${MAX_LINES} lines. With no text in the picture: {"lines":[]}`

const NOTE =
  'Change only the text at the places listed below and nothing else in this picture. Keep each its lettering style, size, color, texture and layout, and keep the rest of the picture as it is. Each item gives the text there now ("from"), what it becomes ("to"), and the middle of where it is as percent of the picture\'s width and height, from its top-left corner ("at"). An empty "to" means: take that text out and fill in what is behind it.'

/** Line breaks as one character, whichever way the text was written. */
const oneBreak = (text: string) => text.replaceAll(/\r\n?/g, '\n')

const inUnit = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1

/** The reply's JSON object: as it is, or inside a ``` block or other words. */
function objectIn(reply: string): unknown {
  const from = reply.indexOf('{')
  const to = reply.lastIndexOf('}')
  if (from < 0 || to < from) return undefined
  try {
    return JSON.parse(reply.slice(from, to + 1)) as unknown
  } catch {
    return undefined
  }
}

/**
 * The lines in the planner model's reply; null when it is no such JSON.
 * Line breaks are read as one character (\n). Lines without words, too
 * long, or with a box not inside the picture are left out; the first
 * MAX_LINES are kept.
 */
export function parseTextLines(reply: string): TextLine[] | null {
  const v = objectIn(reply)
  if (typeof v !== 'object' || v === null) return null
  const list = (v as { lines?: unknown }).lines
  if (!Array.isArray(list)) return null
  const out: TextLine[] = []
  for (const raw of list) {
    if (out.length >= MAX_LINES) break
    if (typeof raw !== 'object' || raw === null) continue
    const { text: said, x, y, w, h } = raw as Record<string, unknown>
    if (typeof said !== 'string') continue
    const text = oneBreak(said)
    if (!text.trim()) continue
    if ([...text].length > MAX_LINE) continue
    if (!inUnit(x) || !inUnit(y) || !inUnit(w) || !inUnit(h)) continue
    if (!w || !h || x + w > 1 + 1e-6 || y + h > 1 + 1e-6) continue
    out.push({ text, x, y, w, h })
  }
  return out
}

/** The lines the user changed, in the panel's order (line breaks as one). */
export function changedLines(
  lines: readonly TextLine[],
  values: readonly string[]
): TextChange[] {
  return lines.flatMap((line, i) => {
    const to = values[i] === undefined ? undefined : oneBreak(values[i])
    return to !== undefined && to !== oneBreak(line.text) ? [{ line, to }] : []
  })
}

/**
 * What the image model is told: the note, then the changes as JSON, each
 * with the middle of its line in whole percent. '' for no change.
 */
export function textEditBrief(changes: readonly TextChange[]): string {
  if (!changes.length) return ''
  const items = changes.map(({ line, to }) => ({
    from: line.text,
    to,
    at: [
      Math.round(100 * (line.x + line.w / 2)),
      Math.round(100 * (line.y + line.h / 2)),
    ],
  }))
  return `${NOTE}\n${JSON.stringify(items)}`
}
