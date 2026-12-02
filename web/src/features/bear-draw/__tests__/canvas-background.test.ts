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
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { findProject } from '@/stores/bear-draw-store'
import { useNightSeaStore } from '@/stores/night-sea-store'

import { setHidden } from '../lib/scene/ops'
import type { Scene } from '../types'
import { cleanUp, picture, scene, shapeItem, showScene } from './canvas-fixture'
import {
  closePages,
  openPage,
  project,
  redo,
  saved,
  undo,
} from './canvas-page.fixture'

/*
 * The canvas background (C-43): unset it follows the theme, and the night
 * sea shows only then; a colour the user picks is the project's
 * (scene.background) until they go back to the theme. Choosing it, and
 * hiding an object in the layers (C-33), are steps of 撤销 like any edit,
 * and 撤销 / 重做 at the bottom left are on only with a step to take.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))
vi.mock('@/features/draw/lib/images', () => ({
  cachedImageUrl: (id: string, variant: string) => `blob:${id}-${variant}`,
  loadImageUrl: async (id: string, variant: string) => `blob:${id}-${variant}`,
}))

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  closePages()
  useNightSeaStore.setState({ on: false })
  vi.restoreAllMocks()
})

const withBg = (s: Scene, background: string | null): Scene => ({
  ...s,
  background,
})

describe('showing the background', () => {
  test('a colour paints the canvas and its button; none follows the theme', () => {
    const v = showScene(withBg(scene([picture('a')]), '#fdf2d8'))
    expect(v.cv.el.style.background).toBe('rgb(253, 242, 216)')
    expect(v.cv.el.classList.contains('has-bg')).toBe(true)
    const swatch = v.cv.el.querySelector<HTMLElement>(
      '[data-ui="bg"] .bd-cv-swatch'
    )
    expect(swatch?.style.background).toBe('rgb(253, 242, 216)')
    v.set(withBg(v.scene(), null))
    expect(v.cv.el.style.background).toBe('')
    expect(v.cv.el.classList.contains('has-bg')).toBe(false)
  })

  test('the night sea shows only while there is no background', () => {
    useNightSeaStore.setState({ on: true })
    const v = showScene(scene([picture('a')]))
    v.cv.setTheme('dark')
    expect(v.cv.el.classList.contains('bd-night')).toBe(true)
    v.set(withBg(v.scene(), '#2b2b2b'))
    expect(v.cv.el.classList.contains('bd-night')).toBe(false)
    v.set(withBg(v.scene(), null))
    expect(v.cv.el.classList.contains('bd-night')).toBe(true)
  })

  test('another project shows its own background, or the theme', () => {
    const v = showScene(withBg(scene([]), '#e3edfb'))
    v.cv.reset(scene([shapeItem('s')]), null)
    expect(v.cv.el.style.background).toBe('')
  })
})

describe('on the page', () => {
  test('a background chosen is one step of 撤销; 重做 brings it back', () => {
    const { cv, commit } = openPage([project('p1', scene([picture('a')]))])
    const undoBtn = cv.el.querySelector<HTMLButtonElement>('[data-ui="undo"]')
    const redoBtn = cv.el.querySelector<HTMLButtonElement>('[data-ui="redo"]')
    expect(undoBtn?.disabled).toBe(true)
    commit((s) => ({ ...s, background: '#e3f4e8' }), [])
    expect(findProject('p1')?.scene.background).toBe('#e3f4e8')
    expect(cv.el.style.background).toBe('rgb(227, 244, 232)')
    expect(undoBtn?.disabled).toBe(false)
    expect(redoBtn?.disabled).toBe(true)
    cv.el.focus()
    undo()
    expect(findProject('p1')?.scene.background).toBeNull()
    expect(cv.el.style.background).toBe('')
    expect(undoBtn?.disabled).toBe(true)
    expect(redoBtn?.disabled).toBe(false)
    redo()
    expect(findProject('p1')?.scene.background).toBe('#e3f4e8')
  })

  test('hiding from the layers is one step: the object goes and cannot be clicked', () => {
    const { cv, commit } = openPage([
      project('p1', scene([shapeItem('s'), picture('a', { x: 600 })])),
    ])
    cv.select(['s'])
    commit((s) => setHidden(s, ['s'], true), [])
    expect(saved().find((it) => it.id === 's')?.hidden).toBe(true)
    expect(cv.el.querySelector('[data-cv-id="s"]')).toBeNull()
    expect(cv.getSelection()).toEqual([])
    cv.select(['s'])
    expect(cv.getSelection()).toEqual([])
    cv.el.focus()
    undo()
    expect(saved().find((it) => it.id === 's')).not.toHaveProperty('hidden')
    expect(cv.el.querySelector('[data-cv-id="s"]')).not.toBeNull()
    expect(cv.getSelection()).toEqual(['s'])
  })
})
