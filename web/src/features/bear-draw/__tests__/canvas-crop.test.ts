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

import { image } from '../lib/canvas-model'
import {
  dragBox,
  fitBox,
  pictureSpot,
  ratioBox,
  ratioOf,
  startDrag,
} from '../lib/canvas/crop'
import { removeItem, setLocked } from '../lib/scene/ops'
import { settleScene } from '../lib/scene/settle'
import type { ImageItem, Scene } from '../types'
import {
  cleanUp,
  elOf,
  picture,
  pointer,
  scene,
  showScene,
} from './canvas-fixture'
import {
  control,
  controls,
  focused,
  MORE_TOOLS,
  nextFrame,
  pickTool,
  press,
  showing,
} from './canvas-picture-bar.fixture'

/*
 * 裁剪 (T-10 … T-15): a box with four handles over the picture and the
 * crop form on its toolbar. Nothing changes until 裁剪; then the picture's
 * box becomes the part kept, where it was seen. The box math is checked
 * on its own first (ported from the replica's crop.js and its browser
 * test canvas-crop-browser.mjs).
 */

describe('the box (pure)', () => {
  test('ratios: 1:1 … 16:9, 自定义 none', () => {
    expect(ratioOf('3:4')).toBeCloseTo(0.75)
    expect(ratioOf('16:9')).toBeCloseTo(16 / 9)
    expect(ratioOf('')).toBe(0)
  })

  test('a box stays in the picture, in whole pixels; a ratio keeps its shape', () => {
    expect(fitBox(100, 50, 0, -10, 40, 30.4, 30)).toEqual({
      x: 0,
      y: 20,
      w: 30,
      h: 30,
    })
    expect(fitBox(100, 50, 1, 0, 0, 100, 50)).toEqual({
      x: 0,
      y: 0,
      w: 50,
      h: 50,
    })
    // By height: the width follows.
    expect(fitBox(100, 50, 2, 0, 0, 100, 20, true)).toEqual({
      x: 0,
      y: 0,
      w: 40,
      h: 20,
    })
  })

  test('picking a ratio shrinks the box about its centre (replica: 1:1 on 100 × 50 is 50 wide)', () => {
    expect(ratioBox({ x: 0, y: 0, w: 100, h: 50 }, 100, 50, 1)).toEqual({
      x: 25,
      y: 0,
      w: 50,
      h: 50,
    })
    expect(ratioBox({ x: 0, y: 0, w: 100, h: 50 }, 100, 50, 0)).toEqual({
      x: 0,
      y: 0,
      w: 100,
      h: 50,
    })
  })

  test('a corner resizes from the opposite one, the ratio kept when locked', () => {
    const whole = { x: 0, y: 0, w: 100, h: 50 }
    const se = startDrag(whole, 100, 50, { x: 100, y: 50 }, 'se', true)
    expect(se.anchor).toEqual({ x: 0, y: 0 })
    expect(dragBox(se, { x: 50, y: 50 }, 100, 50, 0)).toEqual({
      x: 0,
      y: 0,
      w: 50,
      h: 50,
    })
    const nw = startDrag(whole, 100, 50, { x: 0, y: 0 }, 'nw', true)
    expect(dragBox(nw, { x: 60, y: 10 }, 100, 50, 0)).toEqual({
      x: 60,
      y: 10,
      w: 40,
      h: 40,
    })
    // 16:9 locked: the bigger side leads, both fit.
    const locked = dragBox(se, { x: 80, y: 10 }, 100, 50, 16 / 9)
    expect(locked.w / locked.h).toBeCloseTo(16 / 9, 1)
    expect(locked.h).toBeLessThanOrEqual(50)
  })

  test('inside the box moves it; outside, or on the whole picture, draws a new one', () => {
    const part = { x: 10, y: 10, w: 20, h: 20 }
    const move = startDrag(part, 100, 50, { x: 15, y: 15 }, null, true)
    expect(move.kind).toBe('move')
    expect(dragBox(move, { x: 95, y: 15 }, 100, 50, 0)).toEqual({
      x: 80,
      y: 10,
      w: 20,
      h: 20,
    })
    expect(startDrag(part, 100, 50, { x: 60, y: 5 }, null, false).kind).toBe(
      'draw'
    )
    const whole = { x: 0, y: 0, w: 100, h: 50 }
    expect(startDrag(whole, 100, 50, { x: 5, y: 5 }, null, true).kind).toBe(
      'draw'
    )
    const draw = startDrag(part, 100, 50, { x: 60, y: 40 }, null, false)
    expect(dragBox(draw, { x: 40, y: 20 }, 100, 50, 0)).toEqual({
      x: 40,
      y: 20,
      w: 20,
      h: 20,
    })
  })

  test('the pointer is read along a turned picture’s own sides', () => {
    // 100 × 50 at 0, 0 turned 90° clockwise: its top-left corner is drawn
    // at the top right of the upright box (75, -25).
    const box = { x: 0, y: 0, w: 100, h: 50, rotation: 90 }
    expect(pictureSpot(box, { x: 75, y: -25 }, 100, 50)).toEqual({ x: 0, y: 0 })
    expect(pictureSpot(box, { x: 25, y: 75 }, 100, 50)).toEqual({
      x: 100,
      y: 50,
    })
    // Outside the picture: kept on its edge.
    expect(pictureSpot(box, { x: 500, y: -500 }, 100, 50)).toEqual({
      x: 0,
      y: 0,
    })
  })
})

/** A 800 × 400 picture at 200, 100 shown at half size: on screen 100, 50, 400 × 200. */
async function cropping(over: Partial<ImageItem> = {}, first?: Scene) {
  const v = showScene(
    first ??
      scene([
        picture('a', {
          x: 200,
          y: 100,
          w: 800,
          h: 400,
          natural: { w: 800, h: 400 },
          ...over,
        }),
      ]),
    { camera: { x: 0, y: 0, s: 0.5 } }
  )
  await showing(v.cv, ['a'])
  pickTool(v.cv, 'Crop')
  await waitFor(() => !!v.cv.el.querySelector('.bd-cv-crop-form'))
  await nextFrame()
  const field = (name: string) => control<HTMLInputElement>(v.cv, name)
  const type = (name: string, value: string) => {
    field(name).value = value
    field(name).dispatchEvent(new Event('change', { bubbles: true }))
  }
  const overlay = () => v.cv.el.querySelector<HTMLElement>('.bd-cv-crop')
  const it = () => image(v.scene(), 'a') as ImageItem
  return { ...v, field, type, overlay, it }
}

async function waitFor(ok: () => boolean) {
  for (let i = 0; i < 100 && !ok(); i++) {
    await new Promise((r) => setTimeout(r, 5))
  }
  if (!ok()) throw new Error('timed out')
}

beforeEach(() => {
  localStorage.clear()
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  localStorage.clear()
})

describe('裁剪 on the canvas', () => {
  test('the box over the picture and the form on its toolbar; the size handles go', async () => {
    const v = await cropping()
    expect(v.overlay()?.parentElement).toBe(elOf(v.cv, 'a'))
    expect(v.overlay()?.querySelectorAll('[data-corner]')).toHaveLength(4)
    expect(controls(v.cv)).toEqual([
      'Back to picture tools',
      'Crop ratio',
      'Crop width',
      'Crop height',
      'Apply',
      'Cancel',
    ])
    expect(control<HTMLSelectElement>(v.cv, 'Crop ratio').value).toBe('')
    expect(
      [...control<HTMLSelectElement>(v.cv, 'Crop ratio').options].map(
        (o) => o.textContent
      )
    ).toEqual(['1:1', '3:4', '2:3', '9:16', '4:3', '3:2', '16:9', 'Custom'])
    expect(v.field('Crop width').value).toBe('800')
    expect(v.field('Crop height').value).toBe('400')
    expect(focused()).toBe(control(v.cv, 'Crop ratio'))
    const handles = [...v.cv.el.querySelectorAll<HTMLElement>('.bd-cv-hd')]
    expect(handles.every((hd) => hd.style.display === 'none')).toBe(true)
  })

  test('a ratio, then 应用: the picture becomes the part kept, where it was', async () => {
    const v = await cropping()
    const ratio = control<HTMLSelectElement>(v.cv, 'Crop ratio')
    ratio.value = '1:1'
    ratio.dispatchEvent(new Event('change', { bubbles: true }))
    expect(v.field('Crop width').value).toBe('400')
    expect(v.edits).toHaveLength(0)
    control(v.cv, 'Apply').click()
    expect(v.edits).toHaveLength(1)
    expect(v.it()).toMatchObject({
      x: 400,
      y: 100,
      w: 400,
      h: 400,
      crop: { x: 0.25, y: 0, w: 0.5, h: 1 },
    })
    await nextFrame()
    expect(v.overlay()).toBeNull()
    expect(controls(v.cv)).toContain(MORE_TOOLS)
    // Shown through CSS: the file stretches past the box, which clips it.
    const img = elOf(v.cv, 'a')?.querySelector<HTMLImageElement>('img')
    expect(img?.style.width).toBe('200%')
    expect(img?.style.left).toBe('-50%')
  })

  test('the width typed, then Enter: the height follows a locked ratio', async () => {
    const v = await cropping()
    const ratio = control<HTMLSelectElement>(v.cv, 'Crop ratio')
    ratio.value = '2:3'
    ratio.dispatchEvent(new Event('change', { bubbles: true }))
    v.type('Crop width', '200')
    expect(v.field('Crop height').value).toBe('300')
    // Enter in a field sends the form with what is typed in it.
    v.field('Crop width').value = '100'
    control(v.cv, 'Apply').click()
    expect(v.it().crop).toMatchObject({ w: 100 / 800, h: 150 / 400 })
  })

  test('Enter in the width takes the number and the form stays; only 应用 crops', async () => {
    const v = await cropping()
    const ratio = control<HTMLSelectElement>(v.cv, 'Crop ratio')
    ratio.value = '1:1'
    ratio.dispatchEvent(new Event('change', { bubbles: true }))
    const w = v.field('Crop width')
    w.focus()
    w.value = '300'
    // Not sent: a browser would send the form (and crop) on this Enter.
    expect(press('Enter').defaultPrevented).toBe(true)
    expect(v.field('Crop height').value).toBe('300')
    expect(v.overlay()).not.toBeNull()
    expect(v.edits).toHaveLength(0)
    const h = v.field('Crop height')
    h.focus()
    h.value = '200'
    expect(press('Enter').defaultPrevented).toBe(true)
    expect(v.field('Crop width').value).toBe('200')
    expect(v.edits).toHaveLength(0)
    control(v.cv, 'Apply').click()
    expect(v.edits).toHaveLength(1)
    expect(v.it()).toMatchObject({ w: 200, h: 200 })
  })

  test('a press on the canvas off the picture draws a new box; 裁剪 stays open', async () => {
    const v = await cropping()
    const overlay = v.overlay()
    if (!overlay) throw new Error('no box')
    // Below and left of the picture (100, 50, 400 × 200 on screen): from
    // its bottom-left corner, held there, to the middle of the picture.
    pointer(v.cv.el, 'pointerdown', 50, 300)
    pointer(overlay, 'pointermove', 300, 150)
    pointer(overlay, 'pointerup', 300, 150)
    await nextFrame()
    expect(v.overlay()).not.toBeNull()
    expect(v.cv.getSelection()).toEqual(['a'])
    expect(v.field('Crop width').value).toBe('400')
    expect(v.field('Crop height').value).toBe('200')
    control(v.cv, 'Apply').click()
    expect(v.it().crop).toEqual({ x: 0, y: 0.5, w: 0.5, h: 0.5 })
  })

  test('a corner dragged resizes the box; inside it moves it', async () => {
    const v = await cropping()
    const se = v.overlay()?.querySelector<HTMLElement>('[data-corner="se"]')
    if (!se) throw new Error('no handle')
    // From the bottom-right corner (500, 250 on screen) to the middle.
    pointer(se, 'pointerdown', 500, 250)
    pointer(se, 'pointermove', 300, 150)
    pointer(se, 'pointerup', 300, 150)
    expect(v.field('Crop width').value).toBe('400')
    expect(v.field('Crop height').value).toBe('200')
    const inside = v.overlay()?.querySelector<HTMLElement>('.bd-cv-crop-sel')
    if (!inside) throw new Error('no box')
    pointer(inside, 'pointerdown', 150, 100)
    pointer(inside, 'pointermove', 400, 200)
    pointer(inside, 'pointerup', 400, 200)
    // Moved as far as it can go: to the bottom-right.
    expect(v.edits).toHaveLength(0)
    expect(v.cv.getSelection()).toEqual(['a'])
    control(v.cv, 'Apply').click()
    expect(v.it().crop).toEqual({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 })
    expect(v.it()).toMatchObject({ x: 600, y: 300, w: 400, h: 200 })
  })

  test('a mirrored picture keeps the part seen (replica: 水平翻转, then the left half is the file’s right half)', async () => {
    const v = await cropping({ flipX: true })
    v.type('Crop width', '400')
    control(v.cv, 'Apply').click()
    expect(v.it().crop).toEqual({ x: 0.5, y: 0, w: 0.5, h: 1 })
    expect(v.it()).toMatchObject({ x: 200, w: 400 })
  })

  test('a turned picture: the pointer goes along its sides and the part stays where it was seen', async () => {
    // Turned 90°: drawn on screen 200, 50, 200 × 400 (centre 300, 250),
    // all on the canvas (裁剪 would bring it there first).
    const v = await cropping({ rotation: 90, y: 300 })
    const se = v.overlay()?.querySelector<HTMLElement>('[data-corner="se"]')
    if (!se) throw new Error('no handle')
    // Its own bottom-right corner is drawn at the bottom-left (200, 450);
    // the middle of its bottom edge is drawn at the left (200, 250).
    pointer(se, 'pointerdown', 200, 450)
    pointer(se, 'pointermove', 200, 250)
    pointer(se, 'pointerup', 200, 250)
    expect(v.field('Crop width').value).toBe('400')
    control(v.cv, 'Apply').click()
    expect(v.it().crop).toEqual({ x: 0, y: 0, w: 0.5, h: 1 })
    // Its left half, drawn as the top half: the upright box 200..600 × 100..500.
    const it = v.it()
    expect(it.rotation).toBe(90)
    expect([it.x + it.w / 2, it.y + it.h / 2]).toEqual([600, 300])
  })

  test('a picture partly off the canvas: 裁剪 moves the view so that it and its handles show, the form under it', async () => {
    // On screen 100, -150, 400 × 200: its top is off the canvas (1000 × 600).
    const v = await cropping({ y: -200 })
    // The camera glides there.
    await new Promise((r) => setTimeout(r, 800))
    const cam = v.cv.getCamera()
    const top = -200 * cam.s + cam.y
    const bottom = top + 400 * cam.s
    expect(cam.s).toBe(0.5)
    expect(top).toBeGreaterThanOrEqual(14)
    // Room under it for the form (24 px) above the bottom bars (72 px).
    expect(bottom).toBeLessThanOrEqual(600 - 72 - 24)
    expect(v.overlay()).not.toBeNull()
  })

  test('cropping again crops what is shown; the fields count its pixels', async () => {
    const v = await cropping({
      crop: { x: 0.5, y: 0, w: 0.5, h: 1 },
      w: 400,
      sized: true,
    })
    expect(v.field('Crop width').value).toBe('400')
    expect(v.field('Crop height').value).toBe('400')
    v.type('Crop height', '200')
    control(v.cv, 'Apply').click()
    expect(v.it().crop).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.5 })
  })

  test('Esc, 返回, 取消, or 应用 on the whole picture end it with no edit', async () => {
    const v = await cropping()
    press('Escape')
    await nextFrame()
    expect(v.overlay()).toBeNull()
    expect(v.cv.getSelection()).toEqual(['a'])
    const again = async () => {
      pickTool(v.cv, 'Crop')
      await waitFor(() => !!v.overlay())
      await nextFrame()
    }
    await again()
    // Esc from a field too.
    v.field('Crop width').focus()
    press('Escape')
    await nextFrame()
    expect(v.overlay()).toBeNull()
    await again()
    // 返回 is 取消: a box drawn is not kept.
    v.type('Crop width', '200')
    control(v.cv, 'Back to picture tools').click()
    await nextFrame()
    expect(v.overlay()).toBeNull()
    expect(controls(v.cv)).toContain(MORE_TOOLS)
    await again()
    control(v.cv, 'Cancel').click()
    await nextFrame()
    expect(v.overlay()).toBeNull()
    await again()
    control(v.cv, 'Apply').click()
    await nextFrame()
    expect(v.overlay()).toBeNull()
    expect(v.edits).toHaveLength(0)
  })

  test.each([
    ['deleted', (s: Scene) => removeItem(s, 'a')],
    [
      'waiting again',
      (s: Scene) =>
        settleScene({
          ...s,
          items: s.items.map((it) =>
            it.id === 'a' ? { ...it, status: 'pending' as const } : it
          ),
        }),
    ],
    [
      'given another file',
      (s: Scene) =>
        settleScene({
          ...s,
          items: s.items.map((it) =>
            it.kind === 'image'
              ? { ...it, img: { id: 'img-x', w: 800, h: 400 } }
              : it
          ),
        }),
    ],
    ['locked', (s: Scene) => setLocked(s, ['a'], true)],
  ])(
    'the picture %s meanwhile (the drawing, another tab): 裁剪 ends and nothing is cropped',
    async (_name, change) => {
      const v = await cropping()
      v.type('Crop width', '400')
      v.set(change(v.scene()))
      await nextFrame()
      expect(v.overlay()).toBeNull()
      expect(v.cv.el.querySelector('.bd-cv-crop-form')).toBeNull()
      expect(v.edits).toHaveLength(0)
      const it = image(v.scene(), 'a')
      expect(it?.crop).toBeUndefined()
    }
  )

  test('another picture selected ends it', async () => {
    const v = await cropping(
      {},
      scene([
        picture('a', {
          x: 200,
          y: 100,
          w: 800,
          h: 400,
          natural: { w: 800, h: 400 },
        }),
        picture('b', { x: 1200, y: 100 }),
      ])
    )
    v.cv.select(['b'])
    await nextFrame()
    expect(v.overlay()).toBeNull()
  })
})
