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

import { setHidden } from '../lib/scene/ops'
import {
  cleanUp,
  drag,
  drawnBox,
  elOf,
  frameItem,
  groupItem,
  lineItem,
  nextFrame,
  outlines,
  picture,
  pointer,
  scene,
  selected,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'

/*
 * Every kind of object shows on the canvas: texts, rectangles, ellipses,
 * lines, groups, frames and pictures, turned when they have a rotation,
 * and not at all while hidden.
 */

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
})

describe('each kind shows', () => {
  test('a text shows its words in its size and colour at its box', () => {
    const { cv } = showScene(
      scene([
        textItem('t', {
          x: 40,
          y: 60,
          text: '你好\n世界',
          size: 48,
          color: '#ff0000',
        }),
      ])
    )
    const el = elOf(cv, 't')
    expect(el?.textContent).toBe('你好\n世界')
    expect(el?.style.fontSize).toBe('48px')
    expect(el?.style.color).toBe('rgb(255, 0, 0)')
    expect(drawnBox(cv, 't')).toEqual({ x: 40, y: 60, w: 260, h: 82 })
  })

  test('a rectangle, an ellipse and a line show their colour; the ellipse is round', () => {
    const { cv } = showScene(
      scene([
        shapeItem('r', { color: '#00ff00' }),
        shapeItem('e', { shape: 'ellipse', x: 300 }),
        lineItem('l', { y: 400, color: '#0000ff' }),
      ])
    )
    expect(elOf(cv, 'r')?.style.background).toBe('rgb(0, 255, 0)')
    expect(elOf(cv, 'r')?.classList.contains('is-ellipse')).toBe(false)
    expect(elOf(cv, 'e')?.classList.contains('is-ellipse')).toBe(true)
    expect(elOf(cv, 'l')?.style.background).toBe('rgb(0, 0, 255)')
    expect(drawnBox(cv, 'l')).toEqual({ x: 0, y: 400, w: 220, h: 4 })
  })

  test('a frame with a fill shows it with square corners; a set keeps the theme', () => {
    const { cv } = showScene(
      scene([
        frameItem('made', {
          layoutMode: undefined,
          color: '#ffffff',
          w: 1024,
          h: 1024,
        }),
        frameItem('set', { x: 2000 }),
      ])
    )
    const made = cv.el.querySelector<HTMLElement>('[data-cv-group="made"]')
    const set = cv.el.querySelector<HTMLElement>('[data-cv-group="set"]')
    expect(made?.style.background).toBe('rgb(255, 255, 255)')
    expect(made?.classList.contains('is-filled')).toBe(true)
    expect(set?.style.background).toBe('')
    expect(set?.classList.contains('is-filled')).toBe(false)
  })

  test('a group fits its members and takes no presses itself', () => {
    const { cv } = showScene(
      scene([
        groupItem('g'),
        shapeItem('a', { frameId: 'g', x: 100, y: 100 }),
        shapeItem('b', { frameId: 'g', x: 500, y: 300 }),
      ])
    )
    expect(drawnBox(cv, 'g')).toEqual({ x: 100, y: 100, w: 620, h: 345 })
    expect(elOf(cv, 'g')?.classList.contains('is-group')).toBe(true)
  })

  test('an object changed by the page is redrawn; the others keep their elements as they are', () => {
    const s = scene([textItem('t'), shapeItem('s', { x: 400 })])
    const v = showScene(s)
    const before = { t: elOf(v.cv, 't'), s: elOf(v.cv, 's') }
    const sStyle = before.s?.getAttribute('style')
    v.set({
      ...s,
      items: s.items.map((it) =>
        it.kind === 'text' ? { ...it, text: '新的', x: 10 } : it
      ),
    })
    expect(elOf(v.cv, 't')).toBe(before.t)
    expect(elOf(v.cv, 't')?.textContent).toBe('新的')
    expect(drawnBox(v.cv, 't')?.x).toBe(10)
    expect(elOf(v.cv, 's')?.getAttribute('style')).toBe(sStyle)
  })
})

describe('turned objects', () => {
  test('each kind turns about its centre', () => {
    const { cv } = showScene(
      scene([
        textItem('t', { rotation: 30 }),
        shapeItem('s', { x: 400, rotation: 45 }),
        lineItem('l', { y: 400, rotation: 90 }),
        picture('p', { x: 1000, rotation: 15 }),
        frameItem('f', {
          y: 2000,
          origin: 'user',
          layoutMode: undefined,
          rotation: 10,
        }),
      ])
    )
    for (const [id, deg] of [
      ['t', 30],
      ['s', 45],
      ['l', 90],
      ['p', 15],
    ] as const) {
      expect(elOf(cv, id)?.style.transform, id).toContain(`rotate(${deg}deg)`)
    }
    expect(
      cv.el.querySelector<HTMLElement>('[data-cv-group="f"]')?.style.transform
    ).toContain('rotate(10deg)')
  })

  test('the selection outline of a turned object is the upright box around it', async () => {
    const { cv } = showScene(
      scene([shapeItem('s', { x: 100, y: 100, w: 200, h: 100, rotation: 90 })])
    )
    cv.select(['s'])
    await nextFrame()
    // Turned a quarter about its centre (200, 150): 100 wide, 200 tall.
    expect(outlines(cv)).toEqual([{ x: 150, y: 50, w: 100, h: 200 }])
  })
})

describe('hidden objects', () => {
  const start = () =>
    scene([
      frameItem('f', {
        origin: 'user',
        layoutMode: undefined,
        x: 0,
        y: 0,
        w: 1000,
        h: 1000,
      }),
      shapeItem('in', { frameId: 'f', x: 100, y: 100 }),
      textItem('t', { x: 2000, y: 0 }),
      shapeItem('s', { x: 2000, y: 400 }),
    ])

  test('a hidden object and what a hidden frame holds are not shown', () => {
    const s = setHidden(setHidden(start(), 't', true), 'f', true)
    const { cv } = showScene(s)
    for (const id of ['t', 'in']) expect(elOf(cv, id), id).toBeNull()
    expect(cv.el.querySelector('[data-cv-group="f"]')).toBeNull()
    expect(elOf(cv, 's')).not.toBeNull()
  })

  test('hiding takes it off the canvas and out of the selection; showing it again brings it back', () => {
    const v = showScene(start())
    v.cv.select(['t'])
    v.set(setHidden(v.scene(), 't', true))
    expect(elOf(v.cv, 't')).toBeNull()
    expect(selected(v.cv)).toEqual([])
    v.set(setHidden(v.scene(), 't', false))
    expect(elOf(v.cv, 't')?.textContent).toBe('t')
  })

  test('hidden objects cannot be clicked or taken by a marquee', () => {
    const v = showScene(setHidden(start(), 't', true))
    // Where the hidden text is: the press lands on the canvas.
    pointer(v.cv.el, 'pointerdown', 2010, 10)
    pointer(v.cv.el, 'pointerup', 2010, 10)
    expect(selected(v.cv)).toEqual([])
    // A marquee around the text and the shape below it takes the shape only.
    drag(v.cv, v.cv.el, [1990, -10], [2300, 600])
    expect(selected(v.cv)).toEqual(['s'])
  })
})

describe('the minimap', () => {
  test('draws texts, shapes and lines with the frames and pictures', async () => {
    const rects: number[][] = []
    // A 2D context that notes its boxes (no roundRect: minimap uses rect).
    const ctx = new Proxy(
      {},
      {
        get: (_t, key) => {
          if (key === 'rect') return (...a: number[]) => rects.push(a)
          return key === 'roundRect' ? undefined : () => {}
        },
        set: () => true,
      }
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      ctx as unknown as CanvasRenderingContext2D
    )
    const count = async (items: Parameters<typeof scene>[0]) => {
      rects.length = 0
      showScene(scene(items), { minimap: true })
      await nextFrame()
      const n = rects.length
      cleanUp()
      return n
    }
    const base = await count([picture('p')])
    const more = await count([
      picture('p'),
      textItem('t', { x: 900 }),
      shapeItem('s', { x: 1300 }),
      lineItem('l', { x: 1600 }),
      // A group draws nothing of its own; its member does.
      groupItem('g'),
      shapeItem('m', { frameId: 'g', x: 2000 }),
    ])
    expect(base).toBeGreaterThan(0)
    expect(more - base).toBe(4)
  })
})
