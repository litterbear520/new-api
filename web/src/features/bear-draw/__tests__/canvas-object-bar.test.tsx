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
import { afterEach, describe, expect, test, vi } from 'vitest'

import ObjectBar from '../components/canvas/canvas-object-bar'
import type { SceneEdit } from '../lib/canvas/types'
import { adjustItem } from '../lib/scene/ops'
import { settleScene } from '../lib/scene/settle'
import type { FrameItem, Item, Scene, TextItem } from '../types'
import {
  cleanUp,
  frameItem,
  groupItem,
  lineItem,
  picture,
  scene,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'

/*
 * The controls on the selection's toolbar (C-59, C-61, C-25 to C-28): a
 * text's font, size and colour, a shape's fill and words, a line's colour,
 * a frame's layout, preset, sides, fill and stroke, and 编辑对象 for X, Y,
 * width, height and turn. Each change is one edit of the newest scene,
 * settled as the page applies it; a locked object changes nothing.
 */

afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

/** The bar for `id` over a scene its edits change, as the page applies them. */
function bar(first: Scene, id: string) {
  let current = first
  const slot = document.createElement('div')
  document.body.append(slot)
  const edits: SceneEdit[] = []
  const view = render(
    <ObjectBar scene={first} id={id} slot={slot} onCommit={commit} />
  )
  function commit(edit: SceneEdit) {
    edits.push(edit)
    current = settleScene(edit(current))
    view.rerender(
      <ObjectBar scene={current} id={id} slot={slot} onCommit={commit} />
    )
  }
  const it = <T extends Item = Item>(of = id) =>
    current.items.find((x) => x.id === of) as T
  return { slot, edits, scene: () => current, it, commit }
}

/** Types into a field and presses Enter. */
function enter(label: string, value: string) {
  const field = screen.getByLabelText(label)
  fireEvent.focus(field)
  fireEvent.change(field, { target: { value } })
  fireEvent.keyDown(field, { key: 'Enter' })
}

/** Picks a colour: the native change event, after steps of input. */
function pick(label: string, ...steps: string[]) {
  const field = screen.getByLabelText(label) as HTMLInputElement
  for (const v of steps) {
    field.value = v
    fireEvent.input(field)
  }
  act(() => {
    field.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

const openPlace = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Edit object' }))

describe('a text', () => {
  test('its kind, then font, size and colour, each one step', () => {
    const b = bar(scene([textItem('t')]), 't')
    expect(b.slot.textContent).toContain('Text')
    fireEvent.change(screen.getByLabelText('Font'), {
      target: { value: 'Georgia' },
    })
    expect(b.it<Extract<Item, { kind: 'text' }>>().font).toBe('Georgia')
    enter('Font size', '48')
    expect(b.it<Extract<Item, { kind: 'text' }>>().size).toBe(48)
    pick('Color', '#ff0000')
    expect(b.it<Extract<Item, { kind: 'text' }>>().color).toBe('#ff0000')
    expect(b.edits).toHaveLength(3)
  })

  test('another size or font: its box as tall as its lines then, in the same step, as typing sets it', () => {
    // jsdom lays out nothing: the words take two lines a size × 1.25
    // tall, three in Courier New.
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(
      function (this: HTMLElement) {
        const obj = this.closest<HTMLElement>('.bd-cv-obj')
        if (!obj || !this.classList.contains('bd-cv-text')) return 0
        const lines = obj.style.fontFamily.includes('Courier') ? 3 : 2
        return Number.parseFloat(obj.style.fontSize) * 1.25 * lines
      }
    )
    // The bar on the canvas's toolbar, its edits applied as the page does.
    const v = showScene(scene([textItem('t', { size: 32, h: 82 })]))
    const edits: SceneEdit[] = []
    const shown = () => (
      <ObjectBar
        scene={v.scene()}
        id='t'
        slot={v.cv.propsSlot}
        onCommit={commit}
      />
    )
    const view = render(shown())
    function commit(edit: SceneEdit) {
      edits.push(edit)
      v.set(settleScene(edit(v.scene())))
      view.rerender(shown())
    }
    const text = () => v.scene().items[0] as TextItem
    enter('Font size', '64')
    expect(text()).toMatchObject({ size: 64, h: 160 })
    fireEvent.change(screen.getByLabelText('Font'), {
      target: { value: 'Courier New' },
    })
    expect(text()).toMatchObject({ font: 'Courier New', h: 240 })
    enter('Font size', '16')
    expect(text()).toMatchObject({ size: 16, h: 60 })
    expect(edits).toHaveLength(3)
  })

  test('a size is sent on leaving the field; out of 6 to 500 or Esc, nothing', () => {
    const b = bar(scene([textItem('t')]), 't')
    const size = screen.getByLabelText('Font size') as HTMLInputElement
    fireEvent.focus(size)
    fireEvent.change(size, { target: { value: '600' } })
    fireEvent.blur(size)
    fireEvent.focus(size)
    fireEvent.change(size, { target: { value: '5' } })
    fireEvent.keyDown(size, { key: 'Enter' })
    fireEvent.focus(size)
    fireEvent.change(size, { target: { value: '90' } })
    fireEvent.keyDown(size, { key: 'Escape' })
    expect(size.value).toBe('32')
    fireEvent.blur(size)
    expect(b.edits).toHaveLength(0)
    fireEvent.focus(size)
    fireEvent.change(size, { target: { value: '64' } })
    fireEvent.blur(size)
    expect(b.it<Extract<Item, { kind: 'text' }>>().size).toBe(64)
    expect(b.edits).toHaveLength(1)
  })

  test('a colour dragged through the picker is one step, when it is picked', () => {
    const b = bar(scene([textItem('t')]), 't')
    pick('Color', '#111111', '#222299', '#3344aa')
    expect(b.edits).toHaveLength(1)
    expect(b.it<Extract<Item, { kind: 'text' }>>().color).toBe('#3344aa')
  })
})

describe('a shape and a line', () => {
  test('a shape: its fill and the words in it', () => {
    const b = bar(scene([shapeItem('s')]), 's')
    expect(b.slot.textContent).toContain('Rectangle')
    pick('Fill color', '#00aa00')
    enter('Text in the shape', 'Sale')
    const s = b.it<Extract<Item, { kind: 'shape' }>>()
    expect([s.color, s.text]).toEqual(['#00aa00', 'Sale'])
    // Emptied: the shape has no words.
    enter('Text in the shape', '')
    expect('text' in b.it()).toBe(false)
    expect(b.edits).toHaveLength(3)
  })

  test('an ellipse is called one', () => {
    const b = bar(scene([shapeItem('e', { shape: 'ellipse' })]), 'e')
    expect(b.slot.textContent).toContain('Ellipse')
  })

  test('a line: its colour', () => {
    const b = bar(scene([lineItem('l')]), 'l')
    expect(b.slot.textContent).toContain('Line')
    pick('Color', '#123456')
    expect(b.it<Extract<Item, { kind: 'line' }>>().color).toBe('#123456')
  })
})

describe('编辑对象: where it is, its size and turn', () => {
  test('X, Y, width, height and rotation, each one step on Enter', () => {
    const b = bar(scene([shapeItem('s', { x: 10, y: 20 })]), 's')
    openPlace()
    enter('X position', '100')
    enter('Y position', '-40')
    enter('Width', '300')
    enter('Height', '90')
    enter('Rotation', '370')
    const s = b.it()
    expect([s.x, s.y, s.w, s.h, s.rotation]).toEqual([100, -40, 300, 90, 10])
    expect(b.edits).toHaveLength(5)
    enter('Rotation', '0')
    expect('rotation' in b.it()).toBe(false)
  })

  test('a size of 0 or past 32768 changes nothing', () => {
    const b = bar(scene([textItem('t')]), 't')
    openPlace()
    enter('Width', '0')
    enter('Height', '40000')
    expect(b.edits).toHaveLength(0)
  })

  test('Esc closes it; a group has no turn, a frame its sides elsewhere', () => {
    const g = bar(
      scene([
        groupItem('g'),
        shapeItem('a', { frameId: 'g' }),
        shapeItem('b', { frameId: 'g', x: 400 }),
      ]),
      'g'
    )
    openPlace()
    expect(screen.queryByLabelText('Rotation')).toBeNull()
    enter('X position', '50')
    // The group moved with what it holds.
    expect([g.it('a').x, g.it('b').x]).toEqual([50, 450])
    fireEvent.keyDown(screen.getByRole('group', { name: 'Edit object' }), {
      key: 'Escape',
    })
    expect(screen.queryByRole('group', { name: 'Edit object' })).toBeNull()
    document.body.replaceChildren()
    bar(scene([frameItem('f', { origin: 'user', layoutMode: 'manual' })]), 'f')
    openPlace()
    const pop = screen.getByRole('group', { name: 'Edit object' })
    expect(pop.querySelectorAll('input')).toHaveLength(2)
  })
})

describe('a locked object', () => {
  test('shows its values and changes nothing, nor inside a locked group', () => {
    const b = bar(scene([textItem('t', { locked: true })]), 't')
    expect(b.slot.querySelector('.bd-cv-props')?.hasAttribute('inert')).toBe(
      true
    )
    fireEvent.change(screen.getByLabelText('Font'), {
      target: { value: 'Georgia' },
    })
    pick('Color', '#ff0000')
    expect(b.scene().items[0]).toBe(b.it())
    expect(b.it<Extract<Item, { kind: 'text' }>>().font).toBeUndefined()
    document.body.replaceChildren()
    const g = bar(
      scene([
        groupItem('g', { locked: true }),
        shapeItem('a', { frameId: 'g' }),
        shapeItem('b', { frameId: 'g', x: 300 }),
      ]),
      'a'
    )
    pick('Fill color', '#000000')
    expect(g.it<Extract<Item, { kind: 'shape' }>>('a').color).toBe('#e2e1de')
  })

  test('locked between showing and the change: the newest scene decides', () => {
    let current = scene([textItem('t')])
    const slot = document.createElement('div')
    document.body.append(slot)
    const onCommit = vi.fn((edit: SceneEdit) => {
      // Another tab locked it meanwhile.
      const locked = {
        ...current,
        items: [{ ...current.items[0], locked: true }],
      }
      current = edit(locked)
    })
    render(<ObjectBar scene={current} id='t' slot={slot} onCommit={onCommit} />)
    fireEvent.change(screen.getByLabelText('Font'), {
      target: { value: 'Georgia' },
    })
    expect(onCommit).toHaveBeenCalledTimes(1)
    expect(current.items[0]).not.toHaveProperty('font')
  })
})

describe('a frame (C-25 to C-28)', () => {
  /** Two pictures in an auto frame, as 自动整理 leaves them. */
  const arranged = () =>
    scene([
      frameItem('f', { x: 100, y: 200 }),
      picture('blue', { frameId: 'f', natural: { w: 1254, h: 1254 } }),
      picture('red', { frameId: 'f', natural: { w: 1254, h: 1254 } }),
    ])
  const frame = (b: ReturnType<typeof bar>) => b.it<FrameItem>('f')
  const pressed = (name: string) =>
    screen.getByRole('button', { name }).getAttribute('aria-pressed')

  test('a preset, manual and auto layout, each side fitted again', () => {
    const b = bar(arranged(), 'f')
    const before = frame(b)
    expect(pressed('Auto')).toBe('true')
    fireEvent.change(screen.getByLabelText('Frame preset'), {
      target: { value: '1:1' },
    })
    expect(frame(b)).toMatchObject({
      w: before.w,
      h: before.w,
      fixedWidth: true,
      fixedHeight: true,
      layoutPreset: '1:1',
    })
    fireEvent.click(screen.getByRole('button', { name: 'Manual' }))
    expect(frame(b).layoutMode).toBe('manual')
    expect(pressed('Manual')).toBe('true')
    // Manual: a picture stays where it is put; auto lays it out again.
    const red = b.it('red')
    act(() => b.commit((s) => adjustItem(s, 'red', { y: red.y + 120 })))
    expect(b.it('red').y).toBe(red.y + 120)
    fireEvent.click(screen.getByRole('button', { name: 'Auto' }))
    expect(frame(b).layoutMode).toBe('auto')
    expect(b.it('red').y).toBe(red.y)
    fireEvent.change(screen.getByLabelText('Width options'), {
      target: { value: 'fit' },
    })
    fireEvent.change(screen.getByLabelText('Height options'), {
      target: { value: 'fit' },
    })
    expect(frame(b)).toMatchObject({ w: before.w, h: before.h })
    expect(frame(b).fixedWidth).toBeUndefined()
    expect(b.edits).toHaveLength(6)
  })

  test('auto: a side typed in only once it is fixed; the aspect locks with both fixed', () => {
    const b = bar(arranged(), 'f')
    expect(screen.queryByLabelText('Width')).toBeNull()
    const lock = screen.getByRole('button', { name: 'Lock aspect ratio' })
    expect(lock).toHaveProperty('disabled', true)
    fireEvent.change(screen.getByLabelText('Width options'), {
      target: { value: 'fixed' },
    })
    enter('Width', '4000')
    expect(frame(b)).toMatchObject({ w: 4000, fixedWidth: true })
    fireEvent.change(screen.getByLabelText('Height options'), {
      target: { value: 'fixed' },
    })
    expect(lock).toHaveProperty('disabled', false)
    fireEvent.click(lock)
    expect(frame(b).aspectLocked).toBe(true)
    const { w, h } = frame(b)
    enter('Width', String(w / 2))
    expect(frame(b)).toMatchObject({ w: w / 2, h: Math.round(h / 2) })
  })

  test('fill and stroke colours; A4 and 网页 named with their sizes', () => {
    const b = bar(
      scene([
        frameItem('f', {
          origin: 'user',
          layoutMode: 'manual',
          w: 800,
          h: 600,
        }),
      ]),
      'f'
    )
    pick('Fill color', '#fafafa')
    pick('Stroke color', '#123456')
    expect(frame(b)).toMatchObject({ color: '#fafafa', strokeColor: '#123456' })
    const names = [
      ...screen.getByLabelText('Frame preset').querySelectorAll('option'),
    ].map((o) => o.textContent)
    expect(names).toEqual([
      'Custom',
      '1:1',
      '2:3',
      '9:16',
      '3:2',
      '16:9',
      'A4 1024*1754',
      'Web page 1366*768',
    ])
    fireEvent.change(screen.getByLabelText('Frame preset'), {
      target: { value: '网页' },
    })
    expect(frame(b)).toMatchObject({ w: 1366, h: 768 })
    // Manual: both sides typed in.
    enter('Height', '700')
    expect(frame(b)).toMatchObject({ h: 700, fixedHeight: true })
    expect(frame(b).layoutPreset).toBeUndefined()
  })
})

test('a picture has no controls here (its toolbar is its own)', () => {
  const b = bar(scene([picture('p')]), 'p')
  expect(b.slot.childElementCount).toBe(0)
})

describe('a field only visited', () => {
  test('sends nothing on leaving, so a size another tab set meanwhile stays', () => {
    const b = bar(scene([textItem('t', { size: 32 })]), 't')
    const field = screen.getByLabelText('Font size')
    fireEvent.focus(field)
    // Another tab's change arrives while the field has the keyboard.
    b.commit((s) => adjustItem(s, 't', { size: 48 }))
    const sent = b.edits.length
    fireEvent.blur(field)
    expect(b.edits).toHaveLength(sent)
    expect(b.it<TextItem>().size).toBe(48)
    expect((field as HTMLInputElement).value).toBe('48')
  })
})
