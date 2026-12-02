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
import { afterEach, beforeEach, describe, expect, test } from 'vitest'

import { mergeScenes } from '../lib/project-merge'
import { sameLook } from '../lib/scene/look'
import type { ImageItem, Scene } from '../types'
import { cleanUp, picture, pointer, scene, showScene } from './canvas-fixture'
import { nextFrame } from './canvas-picture-bar.fixture'

/*
 * 圈选's marks belong to the picture as it showed when they were drawn
 * (its file, the part shown, mirrored or not). A scene read back after
 * another tab saved holds equal copies of the pictures, not the same
 * objects: a cropped or mirrored picture kept its marks only while its
 * crop was the same object. Whether a picture looks the same is decided
 * by value, in one place (look.ts sameLook).
 */

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(cleanUp)

const rest = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Draws one closed 圈选 stroke on picture a. */
function circle(el: HTMLElement) {
  const on = el.querySelector('[data-cv-id="a"]')
  if (!on) throw new Error('no picture')
  pointer(on, 'pointerdown', 100, 100)
  for (const [x, y] of [
    [400, 100],
    [400, 400],
    [100, 400],
    [110, 110],
  ]) {
    pointer(el, 'pointermove', x, y)
  }
  pointer(el, 'pointerup', 110, 110)
}

const marksOn = (el: HTMLElement) =>
  el.querySelectorAll('[data-cv-id="a"] path.bd-cv-mk').length

const LOOKS: Array<[string, Partial<ImageItem>]> = [
  ['uncropped', {}],
  ['cropped', { crop: { x: 0, y: 0, w: 0.5, h: 1 }, w: 250, sized: true }],
  ['mirrored', { flipX: true }],
]

async function marked(over: Partial<ImageItem>) {
  const first = scene([
    picture('a', {
      x: 0,
      y: 0,
      w: 500,
      h: 500,
      natural: { w: 1000, h: 1000 },
      ...over,
    }),
  ])
  const v = showScene(first)
  await rest(50)
  v.cv.select('a')
  v.cv.setTool('mark')
  circle(v.cv.el)
  await rest(20)
  expect(marksOn(v.cv.el)).toBe(1)
  return { v, first }
}

describe('圈选 marks when another tab saves', () => {
  test.each(LOOKS)(
    '%s picture: the same scene again as a fresh copy keeps them',
    async (_name, over) => {
      const { v } = await marked(over)
      v.set(structuredClone(v.scene()) as Scene)
      await rest(20)
      expect(marksOn(v.cv.el)).toBe(1)
    }
  )

  test.each(LOOKS)(
    '%s picture: another tab only moved it; they stay',
    async (_name, over) => {
      const { v, first } = await marked(over)
      const theirs = structuredClone(first) as Scene
      theirs.items = theirs.items.map((it) => ({ ...it, x: it.x + 40 }))
      const merged = mergeScenes(first, first, theirs)
      if (typeof merged === 'symbol') throw new Error('conflict')
      v.set(merged)
      await nextFrame()
      expect(marksOn(v.cv.el)).toBe(1)
    }
  )

  test('another tab cropped it: they go, drawn on what it no longer shows', async () => {
    const { v } = await marked({})
    const theirs = structuredClone(v.scene()) as Scene
    theirs.items = theirs.items.map((it) =>
      it.kind === 'image'
        ? { ...it, crop: { x: 0, y: 0, w: 0.5, h: 1 }, w: 250, sized: true }
        : it
    )
    v.set(theirs)
    await nextFrame()
    expect(marksOn(v.cv.el)).toBe(0)
  })
})

describe('sameLook', () => {
  const a = picture('a', {
    crop: { x: 0.25, y: 0, w: 0.5, h: 1 },
    flipX: true,
    rotation: 90,
    adjustments: { contrast: 20 },
  })

  test('equal copies look the same in every part', () => {
    expect(sameLook(a, structuredClone(a))).toBe(true)
  })

  test('no field and its empty value look the same', () => {
    const plain = picture('a')
    expect(
      sameLook(plain, {
        ...plain,
        crop: { x: 0, y: 0, w: 1, h: 1 },
        flipX: false,
        rotation: 0,
        adjustments: {},
      })
    ).toBe(true)
  })

  test('each part told apart, and only the parts asked compared', () => {
    const turned = { ...a, rotation: 180 }
    expect(sameLook(a, turned)).toBe(false)
    expect(sameLook(a, turned, ['file', 'crop', 'flip'])).toBe(true)
    expect(sameLook(a, { ...a, flipY: true }, ['flip'])).toBe(false)
    expect(
      sameLook(a, { ...a, crop: { x: 0.25, y: 0, w: 0.5, h: 0.9 } }, ['crop'])
    ).toBe(false)
    expect(
      sameLook(a, { ...a, img: { id: 'other', w: 1, h: 1 } }, ['file'])
    ).toBe(false)
    expect(
      sameLook(a, { ...a, adjustments: { contrast: 30 } }, ['adjustments'])
    ).toBe(false)
  })
})
