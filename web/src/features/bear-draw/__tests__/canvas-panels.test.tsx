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
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import CanvasPanel, {
  type CanvasPanelProps,
} from '../components/canvas/canvas-panels'
import { CanvasView } from '../components/canvas/canvas-view'
import type { SceneEdit } from '../lib/canvas/types'
import type { Project, Scene } from '../types'
import {
  frameItem,
  groupItem,
  lineItem,
  picture,
  scene,
  shapeItem,
  textItem,
} from './canvas-fixture'

/*
 * The panels over the canvas (React, loaded when one first opens). 图层
 * (C-32 to C-34): every object top first, named by its name, a frame's
 * title, a text's words or its kind; a box shows or hides it, a row
 * selects it and closes the list; a thousand objects draw only the rows
 * in view. 背景 (C-43): a colour, any colour, or back to the theme.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

/** The panel over a scene that its edits change, as the page applies them. */
function panel(
  kind: 'layers' | 'background',
  first: Scene,
  sel: string[] = []
) {
  let current = first
  const onCommit = vi.fn((edit: SceneEdit, _select?: readonly string[]) => {
    current = edit(current)
  })
  const props: CanvasPanelProps = {
    open: { kind, anchor: { x: 20, y: 500 } },
    scene: first,
    selection: sel,
    onCommit,
    onSelect: vi.fn(),
    onClose: vi.fn(),
  }
  const view = render(<CanvasPanel {...props} />)
  return { props, view, scene: () => current, onCommit }
}

const rowNames = () =>
  [...document.querySelectorAll('.bd-cv-layer-list li button')].map(
    (b) => b.textContent
  )

describe('layers', () => {
  const sample = () =>
    scene([
      frameItem('f', {
        title: 'Summer set',
        layoutMode: 'manual',
        w: 2000,
        h: 2000,
      }),
      picture('p', { label: 'cat', frameId: 'f' }),
      textItem('t', {
        text: 'A headline that is longer than thirty-two letters',
        x: 3000,
      }),
      shapeItem('s', { x: 3000, y: 500 }),
      groupItem('g'),
      lineItem('l1', { frameId: 'g', x: 3000, y: 900 }),
      shapeItem('named', { label: 'Badge', x: 3000, y: 1200 }),
    ])

  test('every object, top first, named as the replica names it', () => {
    panel('layers', sample())
    expect(rowNames()).toEqual([
      'Badge',
      'Line',
      'Group (layer)',
      'Rectangle',
      'A headline that is longer than t',
      'cat',
      'Summer set',
    ])
  })

  test('a box hides or shows its object as one edit; the hidden one leaves the selection', () => {
    const v = panel('layers', sample(), ['s', 'p'])
    fireEvent.click(screen.getAllByRole('checkbox')[0])
    expect(v.onCommit).toHaveBeenCalledTimes(1)
    // The first row is the top object.
    expect(v.scene().items.find((it) => it.id === 'named')?.hidden).toBe(true)
    v.onCommit.mockClear()
    const boxes = screen.getAllByRole('checkbox')
    fireEvent.click(boxes[3])
    expect(v.scene().items.find((it) => it.id === 's')?.hidden).toBe(true)
    expect(v.onCommit.mock.calls[0][1]).toEqual(['p'])
  })

  test('a row selects its object and closes; a hidden one, or one in something hidden, cannot be picked', () => {
    const s = sample()
    const hidden = {
      ...s,
      items: s.items.map((it) =>
        it.id === 'g' || it.id === 's' ? { ...it, hidden: true } : it
      ),
    }
    const v = panel('layers', hidden)
    const rows = [
      ...document.querySelectorAll<HTMLButtonElement>(
        '.bd-cv-layer-list li button'
      ),
    ]
    expect(rows.map((b) => b.disabled)).toEqual([
      false,
      true,
      true,
      true,
      false,
      false,
      false,
    ])
    expect(
      screen
        .getAllByRole('checkbox')
        .map((b) => (b as HTMLInputElement).checked)
    ).toEqual([true, true, false, false, true, true, true])
    fireEvent.click(rows[5])
    expect(v.props.onSelect).toHaveBeenCalledWith('p')
    expect(v.props.onClose).toHaveBeenCalledWith(false)
  })

  test('Esc closes and gives the focus back; a press outside closes; its own button does not', () => {
    const v = panel('layers', sample())
    const opener = document.createElement('button')
    opener.dataset.ui = 'layers'
    document.body.append(opener)
    fireEvent.pointerDown(opener)
    expect(v.props.onClose).not.toHaveBeenCalled()
    fireEvent.pointerDown(document.body)
    expect(v.props.onClose).toHaveBeenLastCalledWith(false)
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
    expect(v.props.onClose).toHaveBeenLastCalledWith(true)
  })

  test('nothing on the canvas: it says so', () => {
    panel('layers', scene([]))
    expect(screen.getByRole('dialog').textContent).toContain('No objects yet')
  })

  test('a thousand objects: only the rows in view are drawn, and scrolling draws the next', () => {
    const many = scene(
      Array.from({ length: 1000 }, (_, i) =>
        shapeItem(`s${i}`, {
          label: `shape ${i}`,
          x: (i % 40) * 300,
          y: Math.floor(i / 40) * 300,
        })
      )
    )
    const t0 = performance.now()
    panel('layers', many)
    const ms = performance.now() - t0
    const drawn = rowNames()
    expect(drawn.length).toBeLessThanOrEqual(20)
    expect(drawn[0]).toBe('shape 999')
    // jsdom is slower than a browser; this still stays well under a frame budget's few times.
    expect(ms).toBeLessThan(250)
    const list = document.querySelector<HTMLElement>(
      '.bd-cv-layer-list'
    ) as HTMLElement
    list.scrollTop = 32 * 500
    fireEvent.scroll(list)
    expect(rowNames()).toContain('shape 499')
    expect(rowNames().length).toBeLessThanOrEqual(24)
  })
})

describe('background', () => {
  test('a colour is the project’s; back to the theme clears it; the one in use is pressed', () => {
    const v = panel('background', scene([]))
    const follow = screen.getByRole('button', { name: 'Follow the theme' })
    expect(follow.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: '#fdf2d8' }))
    expect(v.scene().background).toBe('#fdf2d8')
    v.view.rerender(<CanvasPanel {...v.props} scene={v.scene()} />)
    expect(
      screen
        .getByRole('button', { name: '#fdf2d8' })
        .getAttribute('aria-pressed')
    ).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Follow the theme' }))
    expect(v.scene().background).toBeNull()
  })

  test('any colour, once it is picked, not at each step of picking', () => {
    const v = panel('background', scene([]))
    const field = screen.getByLabelText('Custom') as HTMLInputElement
    fireEvent.input(field, { target: { value: '#123456' } })
    expect(v.onCommit).not.toHaveBeenCalled()
    fireEvent.change(field, { target: { value: '#123456' } })
    expect(v.scene().background).toBe('#123456')
  })
})

describe('on the canvas', () => {
  const project: Project = {
    id: 'p1',
    title: 'p1',
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages: [],
    transcript: [],
    scene: scene([shapeItem('s', { label: 'Badge' })]),
  }
  const props = {
    project,
    onUpload: vi.fn(),
    onEdit: vi.fn(),
    onExport: vi.fn(),
    onMarked: vi.fn(),
  }

  test('图层 opens the list above it, loaded the first time; pressed again it closes', async () => {
    const view = render(<CanvasView {...props} />)
    const btn =
      view.container.querySelector<HTMLButtonElement>('[data-ui="layers"]')
    act(() => btn?.click())
    const dialog = await screen.findByRole('dialog', { name: 'Layers' })
    expect(dialog.textContent).toContain('Badge')
    act(() => btn?.click())
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() =>
      view.container.querySelector<HTMLButtonElement>('[data-ui="bg"]')?.click()
    )
    expect(
      await screen.findByRole('dialog', { name: 'Canvas background' })
    ).toBeTruthy()
    // Only looking: no panel, no buttons for it.
    view.rerender(<CanvasView {...props} readOnly />)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(btn?.hidden).toBe(true)
    view.unmount()
  })
})
