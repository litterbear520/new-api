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
import { afterEach, describe, expect, test, vi } from 'vitest'

import { frame, updateImage } from '../lib/canvas-model'
import type { MarkState } from '../lib/canvas/types'
import {
  cleanUp,
  frameItem,
  picture,
  scene,
  showScene,
  type Shown,
} from './canvas-fixture'

afterEach(cleanUp)

/** Enter or Esc as an input method sends it: composing, or Safari's 229. */
const imeKey = (key: string, how: 'composing' | '229') =>
  new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    isComposing: how === 'composing',
    keyCode: how === '229' ? 229 : 0,
  })

function renaming(
  shown: Shown = showScene(scene([frameItem('g1', { title: '主图' })]))
) {
  const { cv } = shown
  const title = cv.el.querySelector<HTMLElement>('[data-cv-title="g1"]')
  if (!title) throw new Error('no frame title')
  title.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }))
  const name = title.querySelector<HTMLElement>('.bd-cv-gt-name')
  if (!name || !editing(name)) throw new Error('rename did not start')
  return name
}

/** The frame title shows its editing look while the rename is open. */
const editing = (name: HTMLElement) =>
  name.closest('[data-cv-title]')?.classList.contains('is-editing') ?? false

/** One ready picture with two marks, selected, with the 圈选 tool on. */
function marking(
  shown: Shown = showScene(scene([picture('a', { label: '第一张' })]))
) {
  const { cv, scene: now } = shown
  const drafts = new Map<string, MarkState[]>([
    [
      'a',
      [
        { pts: [[0.1, 0.1]], closed: true, note: '' },
        { pts: [[0.5, 0.5]], closed: true, note: '' },
      ],
    ],
  ])
  cv.reset(
    now(),
    { x: 0, y: 0, s: 1 },
    {
      get: (id) => drafts.get(id),
      set: (id, marks) => drafts.set(id, marks),
    }
  )
  cv.select('a')
  cv.setTool('mark')
  const notes = [...cv.el.querySelectorAll<HTMLInputElement>('input[data-mk]')]
  if (notes.length !== 2) throw new Error('no mark notes')
  return notes
}

describe('frame rename with an input method', () => {
  test.each(['composing', '229'] as const)(
    'Enter while composing (%s) keeps the title in editing',
    (how) => {
      const name = renaming()
      name.textContent = 'zhu'
      name.dispatchEvent(imeKey('Enter', how))
      expect(editing(name)).toBe(true)
    }
  )

  test('Esc while composing does not put the old title back', () => {
    const name = renaming()
    name.textContent = '主图二'
    name.dispatchEvent(imeKey('Escape', 'composing'))
    expect(editing(name)).toBe(true)
    expect(name.textContent).toBe('主图二')
  })

  test('a plain Enter still commits the new title', () => {
    const shown = showScene(scene([frameItem('g1', { title: '主图' })]))
    const name = renaming(shown)
    name.textContent = '主图二'
    name.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    )
    expect(editing(name)).toBe(false)
    expect(frame(shown.scene(), 'g1')?.title).toBe('主图二')
    expect(shown.cv.el.querySelector('[data-cv-title="g1"]')?.textContent).toBe(
      '主图二'
    )
  })
})

describe('圈选 notes with an input method', () => {
  test.each(['composing', '229'] as const)(
    'Enter while composing (%s) stays in the note',
    (how) => {
      const [first] = marking()
      first.focus()
      first.dispatchEvent(imeKey('Enter', how))
      expect(document.activeElement).toBe(first)
    }
  )

  test('Esc while composing stays in the note', () => {
    const [first] = marking()
    first.focus()
    first.dispatchEvent(imeKey('Escape', 'composing'))
    expect(document.activeElement).toBe(first)
  })

  test('a plain Enter moves to the next note', () => {
    const [first, second] = marking()
    first.focus()
    first.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    )
    expect(document.activeElement).toBe(second)
  })

  test('the panel is not redrawn under a composition, only after it', async () => {
    const shown = showScene(scene([picture('a', { label: '第一张' })]))
    const { cv } = shown
    const [first] = marking(shown)
    first.focus()
    first.dispatchEvent(
      new CompositionEvent('compositionstart', { bubbles: true })
    )
    // the header shows the picture's name: a new name redraws the panel
    shown.set(
      updateImage(shown.scene(), 'a', (it) => ({ ...it, label: '第二张' }))
    )
    expect(first.isConnected).toBe(true)
    expect(cv.el.textContent).not.toContain('第二张')

    first.dispatchEvent(
      new CompositionEvent('compositionend', { bubbles: true })
    )
    await vi.waitFor(() => expect(cv.el.textContent).toContain('第二张'))
    expect(document.activeElement).toBe(
      cv.el.querySelector('input[data-mk="1"]')
    )
  })
})
