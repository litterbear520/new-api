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
import type { HomeToolId, ToolOpening } from '../../lib/canvas/image-tools'
import type { CanvasApi } from '../../lib/canvas/types'

export type CanvasViewHandle = {
  /** Moves the camera to these frames or pictures and selects them. */
  focus: (ids: string[]) => void
  fit: () => void
  /**
   * Opens 对比 on two pictures (once their files are read); false while
   * either is not there or not finished.
   */
  compare: (a: string, b: string) => boolean
  /**
   * Opens a picture tool on picture `id` (a home tool's project), the
   * camera on it at once, not moving: the tool places its box and panel
   * by the camera. 'wait' while the picture is not read in yet, 'no' when
   * the tool cannot work on it here.
   */
  openTool: (id: string, tool: HomeToolId) => ToolOpening
}

/** The page's handle on the canvas `cv()` gives (null before it is made). */
export function canvasHandle(cv: () => CanvasApi | null): CanvasViewHandle {
  return {
    focus: (ids) => {
      const api = cv()
      if (!api || !ids.length) return
      api.focus(ids, { animate: true })
      api.select(ids)
    },
    fit: () => cv()?.fit(),
    compare: (a, b) => cv()?.compare(a, b) ?? false,
    openTool: (id, tool) => {
      const api = cv()
      if (!api) return 'wait'
      api.focus([id], { animate: false })
      return api.openTool(id, tool)
    },
  }
}
