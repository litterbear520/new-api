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
 * The project page (canvas, chat with its Markdown renderer), the skills
 * library and 我的素材 are chunks of their own, so the home page paints without them.
 * `warmProject` starts the project chunk as soon as the user shows they are
 * about to open one (typing, hovering the recent projects).
 */

export const loadProjectView = () => import('./project/project-view')
export const loadLibraryView = () => import('./library/library-view')
export const loadAssetsView = () => import('./assets/assets-view')
/**
 * The canvas is closed until the user opens it, so its code is a chunk of
 * its own: a project opens on the chat alone.
 */
export const loadCanvasPane = () => import('./project/canvas-pane')

let warmingCanvas: Promise<unknown> | null = null

/** Starts the canvas chunk, so 画布 opens at once when it is pressed. */
export function warmCanvas(): void {
  warmingCanvas ??= loadCanvasPane().catch(() => {
    warmingCanvas = null
  })
}

let warming: Promise<unknown> | null = null

export function warmProject(): void {
  warming ??= loadProjectView().catch(() => {
    warming = null
  })
}
