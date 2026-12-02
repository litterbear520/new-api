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
import { afterEach, describe, expect, test } from 'vitest'

import { image } from '../lib/canvas-model'
import { adjustItem, cropImage } from '../lib/scene/ops'
import { settleScene } from '../lib/scene/settle'
import type { ImageItem, Scene } from '../types'
import {
  cleanUp,
  drag,
  groupItem,
  picture,
  scene,
  showScene,
} from './canvas-fixture'

/*
 * A group stretched unevenly: its members move and resize with it, and a
 * picture keeps its shape, the width following the group: a cropped one
 * the shape of its part, as one without a crop keeps its file's (settling
 * gives it back). Before, a cropped picture was stretched: settling leaves
 * a cropped picture's box as it is. The replica treats both the same way.
 */

afterEach(cleanUp)

/** A group of a 400 × 200 picture and a cropped one showing its left half (200 × 200). */
function grouped(): Scene {
  const s = scene([
    groupItem('g'),
    picture('u', {
      frameId: 'g',
      w: 400,
      h: 200,
      natural: { w: 400, h: 200 },
    }),
    picture('c', {
      frameId: 'g',
      x: 500,
      w: 400,
      h: 200,
      natural: { w: 400, h: 200 },
    }),
  ])
  const seen = image(s, 'c') as ImageItem
  return settleScene(cropImage(s, 'c', { x: 0, y: 0, w: 0.5, h: 1 }, seen))
}

const box = (s: Scene, id: string) => {
  const it = image(s, id)
  return it && [it.x, it.y, it.w, it.h]
}

describe('a group stretched unevenly', () => {
  test('twice as wide: both pictures twice as wide, each keeping its shape', () => {
    const s = grouped()
    expect(box(s, 'c')).toEqual([500, 0, 200, 200])
    const g = s.items.find((it) => it.id === 'g')
    if (!g) throw new Error('no group')
    const wide = settleScene(adjustItem(s, 'g', { w: g.w * 2 }))
    expect(box(wide, 'u')).toEqual([0, 0, 800, 400])
    expect(box(wide, 'c')).toEqual([1000, 0, 400, 400])
    // The crop stays the part it was.
    expect(image(wide, 'c')?.crop).toEqual({ x: 0, y: 0, w: 0.5, h: 1 })
    // Settled again, nothing moves.
    expect(settleScene(wide)).toBe(wide)
  })

  test('half as tall: the pictures keep their width and shape', () => {
    const s = grouped()
    const g = s.items.find((it) => it.id === 'g')
    if (!g) throw new Error('no group')
    const flat = settleScene(adjustItem(s, 'g', { h: g.h / 2 }))
    for (const [id, ratio] of [
      ['u', 2],
      ['c', 1],
    ] as const) {
      const it = image(flat, id) as ImageItem
      expect(it.w / it.h, id).toBeCloseTo(ratio, 9)
    }
  })

  test('on the canvas: the group’s corner dragged sideways stretches neither picture', () => {
    const v = showScene(grouped())
    v.cv.select(['g'])
    const se = v.cv.el.querySelector('[data-cv-handle="se"]')
    if (!se) throw new Error('no handle')
    // The group is 0, 0, 700 × 200: its corner to the right only.
    drag(v.cv, se, [700, 200], [1400, 200])
    expect(v.edits).toHaveLength(1)
    const u = image(v.scene(), 'u') as ImageItem
    const c = image(v.scene(), 'c') as ImageItem
    expect(u.w / u.h).toBeCloseTo(2, 9)
    expect(c.w / c.h).toBeCloseTo(1, 9)
    expect(c.w).toBeCloseTo(400, 6)
  })
})
