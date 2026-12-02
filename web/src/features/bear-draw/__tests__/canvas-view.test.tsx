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
import { fireEvent, render } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'

import { CanvasView } from '../components/canvas/canvas-view'
import type { Message, Project } from '../types'
import { frameItem, picture, scene } from './canvas-fixture'

/* The canvas inside the page (React): its file picker and its 导出. */

vi.mock('sonner', () => ({ toast: vi.fn() }))
vi.mock('@/features/draw/lib/images', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/images')>()),
  cachedImageUrl: (id: string, variant: string) => `blob:${id}-${variant}`,
  loadImageUrl: async (id: string, variant: string) => `blob:${id}-${variant}`,
}))

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

const project: Project = {
  id: 'p1',
  title: 'p1',
  createdAt: 1,
  updatedAt: 1,
  cost: 0,
  messages: [],
  transcript: [],
  scene: scene([]),
}

test('files picked after the canvas became only looking are not uploaded', () => {
  // Codex READONLY-PICKER: 上传 pressed on a wide window, the window
  // narrowed while the picker was open, and the files still went in.
  const onUpload = vi.fn()
  const props = {
    project,
    onUpload,
    onEdit: vi.fn(),
    onExport: vi.fn(),
    onMarked: vi.fn(),
  }
  const view = render(<CanvasView {...props} readOnly={false} />)
  const input =
    view.container.querySelector<HTMLInputElement>('input[type=file]')
  if (!input) throw new Error('no file input')
  const open = vi.spyOn(input, 'click').mockImplementation(() => {})
  view.container.querySelector<HTMLButtonElement>('[data-ui=upload]')?.click()
  expect(open).toHaveBeenCalledTimes(1)
  view.rerender(<CanvasView {...props} readOnly />)
  const photo = new File(['x'], 'photo.png', { type: 'image/png' })
  fireEvent.change(input, { target: { files: [photo] } })
  expect(onUpload).not.toHaveBeenCalled()
  // Wide again, the picker uploads.
  view.rerender(<CanvasView {...props} readOnly={false} />)
  fireEvent.change(input, { target: { files: [photo] } })
  expect(onUpload).toHaveBeenCalledWith([photo])
  view.unmount()
})

test('导出 on the tool bar packs the set drawn last, also after an older set was brought to the top', () => {
  const drew = (id: string, groupId: string): Message => ({
    id,
    role: 'agent',
    mode: 'agent',
    parts: [{ id: `${id}-p`, type: 'progress', groupId, items: [] }],
    status: 'done',
    startedAt: 1,
    cost: 0,
  })
  const onExport = vi.fn()
  const view = render(
    <CanvasView
      project={{
        ...project,
        messages: [drew('m1', 'old'), drew('m2', 'new')],
        // 「old」 was brought to the top after 「new」 was drawn.
        scene: scene([
          frameItem('new'),
          picture('b', { frameId: 'new' }),
          frameItem('old', { y: 2000 }),
          picture('a', { frameId: 'old', y: 2000 }),
        ]),
      }}
      onUpload={vi.fn()}
      onEdit={vi.fn()}
      onExport={onExport}
      onMarked={vi.fn()}
    />
  )
  view.container.querySelector<HTMLButtonElement>('[data-ui=export]')?.click()
  expect(onExport).toHaveBeenCalledWith('new')
  view.unmount()
})
