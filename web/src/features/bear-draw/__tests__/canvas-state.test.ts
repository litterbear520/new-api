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

import {
  addFrame,
  frame,
  image,
  images,
  imagesIn,
  updateImage,
} from '../lib/canvas-model'
import { LAY } from '../lib/scene/layout'
import {
  cleanUp,
  drag,
  drawnBox,
  elOf,
  frameItem,
  picture,
  scene,
  showScene,
  stackOrder,
} from './canvas-fixture'

/** A set of three pictures and one picture outside any frame. */
const sample = () =>
  scene([
    frameItem('g1', { title: '淘宝主图', subtitle: '3 张' }),
    picture('c', { frameId: 'g1', natural: { w: 1024, h: 1536 } }),
    picture('a', { frameId: 'g1' }),
    picture('b', { frameId: 'g1', status: 'pending', img: undefined }),
    picture('free', {
      x: 3000,
      y: 500,
      natural: { w: 2048, h: 1024 },
      w: 600,
      h: 300,
      sized: true,
    }),
  ])

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(cleanUp)

describe('canvas state', () => {
  test('a scene shown on a new canvas looks the same', () => {
    const s = sample()
    const one = showScene(s)
    const two = showScene(s)
    const look = (cv: typeof one.cv) => ({
      order: stackOrder(cv),
      boxes: s.items.map((it) => drawnBox(cv, it.id)),
      titles: cv.el.querySelector('[data-cv-title="g1"]')?.textContent,
    })
    expect(look(two.cv)).toEqual(look(one.cv))
    expect(look(one.cv).titles).toBe('淘宝主图3 张')
  })

  test('a frame shows its pictures in the scene order', () => {
    const { cv } = showScene(sample())
    expect(stackOrder(cv)).toEqual(['c', 'a', 'b', 'free'])
    const x = (id: string) => drawnBox(cv, id)?.x ?? 0
    expect(x('c')).toBeLessThan(x('a'))
    expect(x('a')).toBeLessThan(x('b'))
  })

  test('only the picture resized on the canvas keeps its width', () => {
    const { cv, scene: now } = showScene(sample())
    cv.select(['a'])
    const handle = cv.el.querySelector('[data-cv-handle="se"]')
    if (!handle) throw new Error('no handle')
    const a = drawnBox(cv, 'a')
    if (!a) throw new Error('no picture')
    drag(cv, handle, [a.x + a.w, a.y + a.h], [a.x + 400, a.y + 400])
    expect(image(now(), 'a')).toMatchObject({ sized: true, w: 400 })
    expect(image(now(), 'c')?.sized).toBeUndefined()
    expect(image(now(), 'free')).toMatchObject({ sized: true, w: 600 })
  })

  test('a new set from the page shows below everything, lined up with the first frame', () => {
    const { cv, set, scene: now } = showScene(sample())
    set(
      addFrame(now(), { id: 'g2', title: 'two' }, [
        {
          id: 'n',
          status: 'pending',
          natural: { w: 800, h: 600 },
          label: 'n',
          meta: {},
        },
      ])
    )
    const g1 = drawnBox(cv, 'g1')
    const g2 = drawnBox(cv, 'g2')
    const freeBottom = 500 + 300
    expect(g2?.x).toBe(g1?.x)
    expect(g2?.y).toBe(
      Math.max((g1?.y ?? 0) + (g1?.h ?? 0), freeBottom) + LAY.groupGap
    )
    expect(drawnBox(cv, 'n')).toEqual(
      image(now(), 'n') && {
        x: image(now(), 'n')?.x,
        y: image(now(), 'n')?.y,
        w: 800,
        h: 600,
      }
    )
  })

  test('deleting a selected frame removes its pictures too', () => {
    const { cv, scene: now } = showScene(sample())
    cv.select('g1')
    cv.el.focus()
    cv.el.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Delete',
        bubbles: true,
        cancelable: true,
      })
    )
    expect(frame(now(), 'g1')).toBeUndefined()
    expect(images(now()).map((it) => it.id)).toEqual(['free'])
    expect(elOf(cv, 'g1')).toBeNull()
    expect(stackOrder(cv)).toEqual(['free'])
  })

  test('a waiting picture shows once the scene has it finished, at its new size', async () => {
    const { cv, set, scene: now, files } = showScene(sample())
    expect(elOf(cv, 'b')?.dataset.status).toBe('pending')
    files.set('img-b:full', 'blob:b')
    set(
      updateImage(now(), 'b', (it) => ({
        ...it,
        status: 'ready',
        img: { id: 'img-b', w: 1024, h: 1024 },
        natural: { w: 1024, h: 1024 },
      }))
    )
    await vi.waitFor(() => expect(elOf(cv, 'b')?.dataset.status).toBe('ready'))
    expect(drawnBox(cv, 'b')).toMatchObject({ w: 1024, h: 1024 })
    expect(imagesIn(now(), 'g1').map((it) => it.id)).toEqual(['c', 'a', 'b'])
  })
})

describe('fitting the camera', () => {
  test('the camera fits again while the canvas grows, until the user zooms', () => {
    const s = scene([
      frameItem('g'),
      ...['a', 'b', 'c', 'd', 'e'].map((id) => picture(id, { frameId: 'g' })),
    ])
    const { cv, resizeTo } = showScene(s, { camera: null, size: [200, 600] })
    const opening = cv.getCamera().s
    resizeTo(1000, 600)
    expect(cv.getCamera().s).toBeGreaterThan(opening)
    cv.zoomTo(0.5, { animate: false })
    resizeTo(1200, 600)
    expect(cv.getCamera().s).toBe(0.5)
  })
})
