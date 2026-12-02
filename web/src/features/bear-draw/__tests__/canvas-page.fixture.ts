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
import type { TFunction } from 'i18next'
import { vi } from 'vitest'

import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import { clearCanvasHistory } from '../components/canvas/canvas-history'
import { connectCanvas } from '../components/canvas/use-canvas-view'
import type { CanvasApi, SceneEdit } from '../lib/canvas/types'
import type { Item, Project, Scene } from '../types'
import { elOf } from './canvas-fixture'

/*
 * The canvas on the project page, for tests: its edits go into the
 * project store and each is a step of 撤销 there. A test file using it
 * mocks 'sonner' and '@/features/draw/lib/images' itself, and calls
 * closePages after each test.
 */

export const project = (id: string, s: Scene): Project => ({
  id,
  title: id,
  createdAt: 1,
  updatedAt: 1,
  cost: 0,
  messages: [],
  transcript: [],
  scene: s,
  camera: { x: 0, y: 0, s: 1 },
})

const closers: Array<() => void> = []

export function closePages() {
  for (const close of closers.splice(0)) close()
  document.body.replaceChildren()
}

/** The canvas on the page, 1000 × 600, showing the first project. */
export function openPage(projects: Project[]): {
  cv: CanvasApi
  /** A panel's edit (layers, background): one step of 撤销, as the canvas's. */
  commit: (edit: SceneEdit, selection: readonly string[]) => void
} {
  clearCanvasHistory()
  useBearDrawStore.setState({ uid: null, loaded: false, projects: [] })
  useBearDrawStore.getState().init(1, projects)
  const showing = projects[0].id
  let resize = () => {}
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        resize = cb
      }
      observe() {}
      disconnect() {}
    }
  )
  const root = document.createElement('div')
  document.body.append(root)
  const current = () => findProject(showing) ?? projects[0]
  const view = connectCanvas(root, {
    props: () => ({
      project: current(),
      onEdit: vi.fn(),
      onMarked: vi.fn(),
      onUpload: vi.fn(),
      onExport: vi.fn(),
    }),
    t: () => ((k: string) => k) as unknown as TFunction,
    pickFiles: vi.fn(),
  })
  const { cv } = view
  Object.defineProperty(cv.el, 'clientWidth', { value: 1000 })
  Object.defineProperty(cv.el, 'clientHeight', { value: 600 })
  resize()
  const stop = useBearDrawStore.subscribe(() => view.link.show(current()))
  closers.push(() => {
    stop()
    view.destroy()
  })
  return { cv, commit: view.commit }
}

/** The project's objects as saved. */
export const saved = (id = 'p1'): readonly Item[] =>
  findProject(id)?.scene.items ?? []

/** A key pressed where the keyboard is. */
export function key(k: string, opts: KeyboardEventInit = {}): KeyboardEvent {
  const e = new KeyboardEvent('keydown', {
    key: k,
    bubbles: true,
    cancelable: true,
    ...opts,
  })
  ;(document.activeElement ?? document.body).dispatchEvent(e)
  return e
}

export const undo = () => key('z', { metaKey: true })
export const redo = () => key('z', { metaKey: true, shiftKey: true })

/** The element showing an object; throws when it is not shown. */
export function shown(cv: CanvasApi, id: string): HTMLElement {
  const e = elOf(cv, id)
  if (!e) throw new Error(`${id} not shown`)
  return e
}

/** Right-clicks an object (or the canvas) and returns the menu's item labels. */
export function menuOf(cv: CanvasApi, target: Element): string[] {
  target.dispatchEvent(
    new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
  )
  return [...cv.el.querySelectorAll('.bd-cv-menu-item > span')].map(
    (s) => s.textContent ?? ''
  )
}

/** Clicks the open menu's item with this label. */
export function pick(cv: CanvasApi, label: string) {
  const b = [...cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu-item')].find(
    (x) => x.querySelector('span')?.textContent === label
  )
  if (!b) throw new Error(`no menu item ${label}`)
  b.click()
}
