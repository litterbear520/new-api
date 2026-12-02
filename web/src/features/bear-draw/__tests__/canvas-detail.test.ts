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

import { updateImage } from '../lib/canvas-model'
import type { CanvasApi } from '../lib/canvas/types'
import type { ImageItem, Scene } from '../types'
import { cleanUp, frameItem, picture, scene, showScene } from './canvas-fixture'

/** What the picture shows on screen. */
const shown = (cv: CanvasApi, id: string) =>
  cv.el.querySelector<HTMLImageElement>(`[data-cv-id="${id}"] img`)?.src ?? null

/** Lets image decodes and the camera's rest timer (170 ms) run. */
const rest = () => new Promise((r) => setTimeout(r, 220))
const nextFrame = () =>
  new Promise<void>((r) => requestAnimationFrame(() => r()))

/** Both files of every picture in memory: `blob:thumb` and `blob:<id>`. */
function files(s: Scene, full = (id: string) => `blob:${id}`) {
  return new Map(
    s.items.flatMap((it) =>
      it.kind === 'image' && it.img
        ? [
            [`${it.img.id}:thumb`, 'blob:thumb'] as const,
            [`${it.img.id}:full`, full(it.id)] as const,
          ]
        : []
    )
  )
}

beforeEach(() => {
  vi.stubGlobal('devicePixelRatio', 1)
  // jsdom never decodes images.
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})

afterEach(() => {
  cleanUp()
  vi.unstubAllGlobals()
})

describe('thumbnail first, full picture when it shows big', () => {
  const big = (id: string, over: Partial<ImageItem> = {}) =>
    picture(id, { natural: { w: 1536, h: 1536 }, w: 1200, h: 1200, ...over })

  test('zoomed out the thumbnail shows; zooming in swaps the full picture in once the camera rests and keeps it', async () => {
    const s = scene([big('a')])
    const { cv } = showScene(s, {
      camera: { x: 100, y: 50, s: 0.25 },
      files: files(s, () => 'blob:full'),
    })
    await rest()
    expect(shown(cv, 'a')).toBe('blob:thumb')

    cv.zoomTo(1, { animate: false })
    expect(shown(cv, 'a')).toBe('blob:thumb')
    await rest()
    expect(shown(cv, 'a')).toBe('blob:full')

    cv.zoomTo(0.25, { animate: false })
    await rest()
    expect(shown(cv, 'a')).toBe('blob:full')
  })

  test('opening a project decodes thumbnails, then full pictures where the fitted camera needs them', async () => {
    const s = scene([
      frameItem('g'),
      big('a', { frameId: 'g' }),
      big('b', { frameId: 'g' }),
    ])
    // As the project page does: no saved camera, so it fits everything.
    const { cv } = showScene(s, { camera: null, files: files(s) })
    await rest()
    expect(shown(cv, 'a')).toBe('blob:thumb')
    cv.zoomTo(1, { animate: false })
    await rest()
    expect(shown(cv, 'a')).toBe('blob:a')
  })

  test('a picture opened zoomed in (saved camera) shows the full picture', async () => {
    const s = scene([big('a')])
    const { cv } = showScene(s, {
      camera: { x: 0, y: 0, s: 1 },
      files: files(s, () => 'blob:full'),
    })
    await rest()
    expect(shown(cv, 'a')).toBe('blob:full')
  })

  test('a picture without a thumbnail shows its full file at once', async () => {
    const s = scene([big('a')])
    const { cv } = showScene(s, {
      camera: { x: 0, y: 0, s: 0.1 },
      files: new Map([['img-a:full', 'blob:full']]),
    })
    await rest()
    expect(shown(cv, 'a')).toBe('blob:full')
  })

  test('pictures off screen keep their thumbnails', async () => {
    const s = scene([big('a'), big('far', { x: 20000 })])
    const { cv } = showScene(s, {
      camera: { x: 0, y: 0, s: 0.25 },
      files: files(s),
    })
    await rest()
    cv.zoomTo(1, { animate: false })
    await rest()
    expect(shown(cv, 'far')).toBe('blob:thumb')
  })
})

describe('keeping the pictures framed', () => {
  const framed = () =>
    scene([
      frameItem('g'),
      picture('a', { frameId: 'g', status: 'pending', img: undefined }),
    ])

  test('a picture that changes size is framed again while nobody moved the camera', async () => {
    const { cv, set, scene: now } = showScene(framed(), { camera: null })
    cv.fit()
    await rest()
    const before = cv.getCamera().s
    set(
      updateImage(now(), 'a', (it) => ({ ...it, natural: { w: 800, h: 2400 } }))
    )
    await rest()
    expect(cv.getCamera().s).toBeLessThan(before)
  })

  test('after the user zooms, size changes leave the camera alone', async () => {
    const { cv, set, scene: now } = showScene(framed(), { camera: null })
    cv.fit()
    cv.zoomTo(0.5, { animate: false })
    set(
      updateImage(now(), 'a', (it) => ({ ...it, natural: { w: 800, h: 2400 } }))
    )
    await rest()
    expect(cv.getCamera().s).toBe(0.5)
  })
})

describe('frame titles', () => {
  const title = (cv: CanvasApi, id: string) =>
    cv.el.querySelector<HTMLElement>(`[data-cv-title="${id}"]`)

  test('far out, a title that would sit on the frame above hides; closer in it shows again', async () => {
    const s = scene([
      frameItem('g1', { title: '主图' }),
      picture('a', { frameId: 'g1' }),
      frameItem('g2', { title: '详情', y: 1300 }),
      picture('b', { frameId: 'g2' }),
    ])
    const { cv } = showScene(s, { camera: { x: 40, y: 60, s: 0.04 } })
    await nextFrame()
    expect(title(cv, 'g1')?.style.display).toBe('')
    expect(title(cv, 'g2')?.style.display).toBe('none')

    cv.setCamera({ x: 40, y: 60, s: 0.3 })
    await nextFrame()
    expect(title(cv, 'g2')?.style.display).toBe('')
  })

  test('a selected frame and a frame dragged over another keep their titles', async () => {
    const s = scene([
      frameItem('g1', { title: '主图' }),
      picture('a', { frameId: 'g1' }),
      frameItem('g2', { title: '详情', y: 1300 }),
      picture('b', { frameId: 'g2' }),
      frameItem('g3', { title: '海报', x: 200, y: 300 }),
      picture('c', { frameId: 'g3', natural: { w: 400, h: 400 } }),
    ])
    const { cv } = showScene(s)
    cv.select(['g2'])
    cv.setCamera({ x: 40, y: 60, s: 0.04 })
    await nextFrame()
    expect(title(cv, 'g2')?.style.display).toBe('')

    cv.setCamera({ x: 40, y: 60, s: 0.3 })
    await nextFrame()
    expect(title(cv, 'g3')?.style.display).toBe('')
  })
})

describe('a hidden canvas', () => {
  test('leaves the keyboard to the page', () => {
    const { cv } = showScene(scene([]))
    const key = (k: string) =>
      cv.el.dispatchEvent(
        new KeyboardEvent('keydown', { key: k, bubbles: true })
      )
    cv.el.focus()
    key('h')
    expect(cv.getTool()).toBe('hand')
    cv.el.parentElement?.setAttribute('hidden', '')
    key('m')
    expect(cv.getTool()).toBe('hand')
  })
})
