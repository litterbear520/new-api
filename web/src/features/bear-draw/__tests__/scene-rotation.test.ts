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
import { describe, expect, test } from 'vitest'

import { encloses } from '../lib/scene/ops'
import {
  orientedRegion,
  resizedFromCorner,
  rotatedBox,
  rotateVector,
} from '../lib/scene/rotation'
import type { ImageItem } from '../types'

/* Ported from the Lovart replica's tests/rotation.test.mjs. */

const image: ImageItem = {
  id: 'img',
  kind: 'image',
  label: 'img',
  natural: { w: 400, h: 200 },
  status: 'ready',
  meta: {},
  x: 0,
  y: 0,
  w: 100,
  h: 50,
  rotation: 90,
}

describe('turned boxes', () => {
  test('the outer box, a crop and a resize share one centre and direction', () => {
    expect(rotatedBox(image)).toEqual({ x: 25, y: -25, w: 50, h: 100 })
    // The replica's applyCrop(image, { x: 0, y: 0, w: 0.5, h: 1 }) keeps this
    // region of the item: its left half, 50 × 50.
    const cropped = orientedRegion(image, 0, 0, 50, 50)
    expect(rotatedBox({ ...image, ...cropped })).toEqual({
      x: 25,
      y: -25,
      w: 50,
      h: 50,
    })
    const resized = resizedFromCorner(image, 0, 50)
    expect(rotatedBox({ ...image, ...resized })).toEqual({
      x: 25,
      y: -25,
      w: 50,
      h: 150,
    })
    expect(encloses({ x: 0, y: 0, w: 100, h: 50 }, image)).toBe(false)
    const turned = rotateVector(100, 0, 15)
    const back = rotateVector(turned.x, turned.y, -15)
    expect(back.x).toBeCloseTo(100, 8)
    expect(back.y).toBeCloseTo(0, 8)
  })

  test('an unturned item keeps its own box', () => {
    expect(rotatedBox({ x: 3, y: 4, w: 10, h: 20 })).toEqual({
      x: 3,
      y: 4,
      w: 10,
      h: 20,
    })
  })

  test('a quarter turn is exact and clockwise on the canvas', () => {
    expect(rotateVector(10, 0, 90)).toEqual({ x: 0, y: 10 })
  })

  test('a corner drag reads along the item’s own sides and clamps the size', () => {
    const upright = { x: 0, y: 0, w: 100, h: 50 }
    expect(resizedFromCorner(upright, 20, 10)).toEqual({
      x: 0,
      y: 0,
      w: 120,
      h: 60,
    })
    expect(resizedFromCorner(upright, -500, 0).w).toBe(1)
    expect(resizedFromCorner(upright, 40000, 0).w).toBe(32768)
  })
})
