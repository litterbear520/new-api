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
import type { Ctx, PictureOpen } from './context'
import { report } from './dom'
import type { Camera, NoteLine, QuickEditResult } from './types'

/*
 * How the drawing of 快捷编辑 and 改文字 ends, the one way for all three
 * endings (drawn, not drawn, its picture gone): only while the panel's
 * session is still open, and the view moves only while the user has left
 * it where the tool put it.
 */

/** The same view, give or take a pixel. */
export const nearView = (a: Camera, b: Camera) =>
  Math.abs(a.x - b.x) < 1 &&
  Math.abs(a.y - b.y) < 1 &&
  Math.abs(a.s / b.s - 1) < 1e-3

/**
 * The page's answer to a drawing; one that throws instead (its code not
 * loaded, say) is not drawn, nothing sent, and ends as a failure does.
 */
export function answerOf(
  c: Ctx,
  asked: Promise<QuickEditResult>
): Promise<QuickEditResult> {
  return asked.catch((err: unknown): QuickEditResult => {
    report(err)
    return { status: 'failed', lines: [c.L.failedNote] }
  })
}

export type EditEnding = {
  /** The view as the drawing began, and where the tool moved it (or null). */
  before: Camera
  framed: Camera | null
  /** Drawn: the view shows the new picture `id` (the tool's view only). */
  show?: (id: string) => void
  /** Drawn: what is then selected, which ends the session. */
  select: (id: string) => string[]
  /** Not drawn: the panel comes back, saying why (null: nothing to say). */
  back: (lines: readonly NoteLine[] | null) => void
}

export function endEdit(
  c: Ctx,
  open: PictureOpen,
  res: QuickEditResult,
  e: EditEnding
) {
  // Closed meanwhile, or another picture or project: nothing is the tool's.
  if (!open.live()) return
  const mine = e.framed
    ? !!c.camAnim || nearView(c.cam, e.framed)
    : nearView(c.cam, e.before)
  if (res.status === 'done') {
    // Drawn, but not on this canvas (deleted, undone): the session ends.
    if (!c.nodes.has(res.id)) {
      open.end()
      return
    }
    if (mine) e.show?.(res.id)
    c.fx.setSel(e.select(res.id))
    return
  }
  if (mine && e.framed) c.fx.animateCam(e.before)
  e.back(res.status === 'failed' ? res.lines : null)
}
