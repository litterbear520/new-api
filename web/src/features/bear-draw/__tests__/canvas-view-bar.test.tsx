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
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createRef } from 'react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import {
  clearCanvasHistory,
  historySteps,
} from '../components/canvas/canvas-history'
import {
  CanvasView,
  type CanvasViewHandle,
} from '../components/canvas/canvas-view'
import type { Project, TextItem } from '../types'
import { picture, scene, textItem } from './canvas-fixture'

/*
 * The page puts the selected object's controls on the canvas's toolbar:
 * loaded once a text, shape, line, frame or group is selected, gone for a
 * picture and while only looking; a change is a step of 撤销 in the
 * project.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))

const project = (): Project => ({
  id: 'p1',
  title: 'p1',
  createdAt: 1,
  updatedAt: 1,
  cost: 0,
  messages: [],
  transcript: [],
  scene: scene([textItem('t'), picture('p', { x: 400 })]),
  camera: { x: 0, y: 0, s: 1 },
})

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  clearCanvasHistory()
  useBearDrawStore.setState({ uid: null, loaded: false, projects: [] })
  useBearDrawStore.getState().init(1, [project()])
})
afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

function page(readOnly = false) {
  const ref = createRef<CanvasViewHandle>()
  const props = {
    onUpload: vi.fn(),
    onEdit: vi.fn(),
    onExport: vi.fn(),
    onMarked: vi.fn(),
  }
  const now = () => findProject('p1') ?? project()
  const view = render(
    <CanvasView ref={ref} project={now()} readOnly={readOnly} {...props} />
  )
  const update = () =>
    view.rerender(
      <CanvasView ref={ref} project={now()} readOnly={readOnly} {...props} />
    )
  const stop = useBearDrawStore.subscribe(update)
  return { ref, view, stop }
}

test('a text selected: its controls on the toolbar change the project, one step each', async () => {
  const { ref, view, stop } = page()
  act(() => ref.current?.focus(['t']))
  const font = await screen.findByLabelText('Font')
  expect(font.closest('.bd-cv-tb')).not.toBeNull()
  fireEvent.change(font, { target: { value: 'Georgia' } })
  const t = findProject('p1')?.scene.items.find((it) => it.id === 't')
  expect((t as TextItem).font).toBe('Georgia')
  expect(historySteps('p1').undo).toBe(true)
  // A picture: its own toolbar, without these controls.
  act(() => ref.current?.focus(['p']))
  await waitFor(() => expect(screen.queryByLabelText('Font')).toBeNull())
  stop()
  view.unmount()
})

test('while only looking there are none', async () => {
  const { ref, view, stop } = page(true)
  act(() => ref.current?.focus(['t']))
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByLabelText('Font')).toBeNull()
  stop()
  view.unmount()
})
