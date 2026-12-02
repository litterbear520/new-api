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

import { STORAGE_KEYS } from '../constants'
import { image } from '../lib/canvas-model'
import { cropImage, removeItem, setLocked, turnImage } from '../lib/scene/ops'
import { settleScene } from '../lib/scene/settle'
import type { ImageItem, Scene } from '../types'
import {
  cleanUp,
  elOf,
  frameItem,
  picture,
  scene,
  showScene,
} from './canvas-fixture'
import {
  control,
  nextFrame,
  pickTool,
  showing,
} from './canvas-picture-bar.fixture'

/*
 * 裁剪 is a picture tool (image-bar.ts): one session at a time, opened on
 * the picture as it is once its code has loaded, and never on one that
 * can no longer be cropped. Cropping keeps the picture where it belongs
 * (its frame or group).
 */

beforeEach(() => {
  localStorage.clear()
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  localStorage.clear()
})

async function waitFor(ok: () => boolean, tries = 100) {
  for (let i = 0; i < tries && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
  return ok()
}

const form = (v: { cv: { el: HTMLElement } }) =>
  v.cv.el.querySelector('.bd-cv-crop-form')

const flat = () =>
  showScene(
    scene([
      picture('a', {
        x: 100,
        y: 100,
        w: 400,
        h: 200,
        natural: { w: 400, h: 200 },
      }),
    ]),
    { camera: { x: 0, y: 0, s: 0.5 } }
  )

/** 裁剪 clicked, not waiting for its code. */
function clickCrop(v: ReturnType<typeof showScene>) {
  pickTool(v.cv, 'Crop')
}

describe('裁剪 clicked, and the picture changes before its code has loaded', () => {
  test('mirrored meanwhile: the form opens on the mirrored picture and 裁剪 crops it', async () => {
    const v = flat()
    await showing(v.cv, ['a'])
    clickCrop(v)
    v.set(turnImage(v.scene(), 'a', { flipX: true }))
    expect(await waitFor(() => !!form(v))).toBe(true)
    await nextFrame()
    const w = control<HTMLInputElement>(v.cv, 'Crop width')
    w.value = '200'
    w.dispatchEvent(new Event('change', { bubbles: true }))
    control(v.cv, 'Apply').click()
    await nextFrame()
    const it = image(v.scene(), 'a') as ImageItem
    // The seen left half of the mirrored picture is the file's right half.
    expect(it.crop).toEqual({ x: 0.5, y: 0, w: 0.5, h: 1 })
    expect(it.w).toBe(200)
    expect(form(v)).toBeNull()
  })

  test.each<[string, (s: Scene) => Scene]>([
    ['deleted', (s) => removeItem(s, 'a')],
    ['locked', (s) => setLocked(s, ['a'], true)],
    [
      'drawn again (waiting)',
      (s) => ({
        ...s,
        items: s.items.map((it) =>
          it.kind === 'image' ? { ...it, status: 'pending' as const } : it
        ),
      }),
    ],
  ])('%s meanwhile: the form never opens', async (_name, change) => {
    const v = flat()
    await showing(v.cv, ['a'])
    clickCrop(v)
    v.set(change(v.scene()))
    expect(await waitFor(() => !!form(v), 40)).toBe(false)
    expect(v.cv.el.querySelector('.bd-cv-crop')).toBeNull()
  })
})

describe('one 裁剪 at a time', () => {
  test('the pinned 裁剪 clicked twice while it loads: one box, gone after 取消', async () => {
    localStorage.setItem(
      STORAGE_KEYS.imageTools,
      JSON.stringify({ pins: ['crop'], names: true })
    )
    const v = flat()
    await showing(v.cv, ['a'])
    const crop = control(v.cv, 'Crop')
    crop.click()
    crop.click()
    expect(await waitFor(() => !!form(v))).toBe(true)
    await nextFrame()
    expect(elOf(v.cv, 'a')?.querySelectorAll('.bd-cv-crop').length).toBe(1)
    control(v.cv, 'Cancel').click()
    await nextFrame()
    expect(elOf(v.cv, 'a')?.querySelectorAll('.bd-cv-crop').length).toBe(0)
    expect(form(v)).toBeNull()
  })
})

describe('cropping keeps the picture where it belongs', () => {
  test('the right half of a picture in a fixed-width auto set: still in the set', () => {
    const s = scene([
      frameItem('f1', {
        x: 0,
        y: 0,
        w: 500,
        h: 480,
        layoutMode: 'auto',
        fixedWidth: true,
      }),
      picture('a', {
        frameId: 'f1',
        x: 40,
        y: 40,
        w: 800,
        h: 400,
        natural: { w: 800, h: 400 },
      }),
    ])
    const next = settleScene(
      cropImage(
        s,
        'a',
        { x: 0.5, y: 0, w: 0.5, h: 1 },
        image(s, 'a') as ImageItem
      )
    )
    expect(image(next, 'a')?.frameId).toBe('f1')
  })

  test('a loose picture cropped to the part over a frame: still loose', () => {
    const s = scene([
      frameItem('f1', { x: 500, y: 0, w: 600, h: 600, layoutMode: 'manual' }),
      picture('a', {
        x: 0,
        y: 100,
        w: 800,
        h: 400,
        natural: { w: 800, h: 400 },
      }),
    ])
    const next = settleScene(
      cropImage(
        s,
        'a',
        { x: 0.75, y: 0, w: 0.25, h: 1 },
        image(s, 'a') as ImageItem
      )
    )
    const it = image(next, 'a')
    expect(it?.x).toBe(600)
    expect(it?.frameId).toBeUndefined()
  })
})
