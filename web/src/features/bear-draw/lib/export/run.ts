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
import type { Scene } from '../../types'
import type { Ctx } from '../canvas/context'
import { FALLBACK_NAME, safeName } from '../export'
import type { Selection } from '../scene/ops'
import { type Problem, resolve, viewOf } from './drawing'
import { type FormatId, formatOf } from './formats'

export { download } from '../export'

/*
 * 导出 (E-01, E-12): the canvas, or what is selected, as a file of one
 * format, named after the project (小熊画图 when it has no name).
 */

/** The file, and the drawing's width and height (units): its shape. */
export type Exported = { blob: Blob; fileName: string; w: number; h: number }

/** The format's code or library did not load; the next try loads it again. */
export class LoadFailed extends Error {
  constructor(cause: unknown) {
    super('The format did not load', { cause })
    this.name = 'LoadFailed'
  }
}

/**
 * `selection` (none: the whole canvas) of `scene` as a `format` file;
 * 'empty' when nothing visible is there. Throws LoadFailed when the
 * format's code can't load, another error when a picture's file can't be
 * read or the file can't be made.
 */
export async function exportDrawing(
  c: Ctx,
  scene: Scene,
  selection: Selection,
  format: FormatId,
  project: string
): Promise<Exported | Problem> {
  const title = project.trim() || FALLBACK_NAME
  const d = resolve(scene, selection, viewOf(c), title)
  if (d === 'empty') return d
  const f = formatOf(format)
  const encode = await f.encode().catch((err: unknown) => {
    throw new LoadFailed(err)
  })
  return {
    blob: await encode(d),
    fileName: `${safeName(project, FALLBACK_NAME)}.${f.ext}`,
    w: d.box.w,
    h: d.box.h,
  }
}
