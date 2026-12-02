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

import { image } from '../lib/canvas-model'
import { setLocked } from '../lib/scene/ops'
import type { ImageItem } from '../types'
import { cleanUp, elOf, picture, scene, showScene } from './canvas-fixture'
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
 * 翻转与旋转 (T-30 … T-34): the bar becomes 返回图片工具, the angle, 旋转 90°,
 * 水平翻转, 垂直翻转 and 下载. Each change is one edit of the scene (one
 * step of 撤销) on the picture's object; the file stays as it is.
 */

beforeEach(() => {
  localStorage.clear()
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  localStorage.clear()
})

async function turning(over: Partial<ImageItem> = {}) {
  const onAction = vi.fn()
  const v = showScene(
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
    { camera: { x: 0, y: 0, s: 0.5 }, onAction }
  )
  await showing(v.cv, ['a'])
  pickTool(v.cv, 'Flip and rotate')
  await nextFrame()
  const it = () => image(v.scene(), 'a') as ImageItem
  const angle = () => control<HTMLInputElement>(v.cv, 'Rotation')
  return { ...v, onAction, it, angle }
}

describe('翻转与旋转', () => {
  test('the bar: back, the angle, 旋转 90°, both flips and 下载', async () => {
    const v = await turning()
    expect(controls(v.cv)).toEqual([
      'Back to picture tools',
      'Rotation',
      'Rotate 90°',
      'Flip horizontally',
      'Flip vertically',
      'Download',
    ])
    expect(v.angle().value).toBe('0')
    expect(
      control(v.cv, 'Flip horizontally').getAttribute('aria-pressed')
    ).toBe('false')
    // The focus went to the new bar.
    expect(focused()?.closest('.bd-cv-tb')).not.toBeNull()
  })

  test('any angle typed is kept as 0 to 360; each change is one edit', async () => {
    const v = await turning()
    const typed = (text: string) => {
      v.angle().value = text
      v.angle().dispatchEvent(new Event('change', { bubbles: true }))
    }
    typed('15')
    expect(v.it().rotation).toBe(15)
    expect(v.edits).toHaveLength(1)
    await nextFrame()
    expect(v.angle().value).toBe('15')
    typed('-90')
    expect(v.it().rotation).toBe(270)
    typed('810')
    expect(v.it().rotation).toBe(90)
    expect(v.edits).toHaveLength(3)
    // The same turn again, or no number: no edit.
    typed('450')
    typed('abc')
    expect(v.edits).toHaveLength(3)
    await nextFrame()
    expect(v.angle().value).toBe('90')
    // 0 is no turn: the field goes.
    typed('0')
    expect('rotation' in v.it()).toBe(false)
  })

  test('Enter sets the angle at once; the change after it is no second edit', async () => {
    const v = await turning()
    v.angle().focus()
    v.angle().value = '30'
    press('Enter')
    expect(v.it().rotation).toBe(30)
    v.angle().dispatchEvent(new Event('change', { bubbles: true }))
    expect(v.edits).toHaveLength(1)
  })

  test('旋转 90° turns a quarter clockwise from where it is', async () => {
    const v = await turning({ rotation: 300 })
    control(v.cv, 'Rotate 90°').click()
    expect(v.it().rotation).toBe(30)
    await nextFrame()
    control(v.cv, 'Rotate 90°').click()
    expect(v.it().rotation).toBe(120)
    expect(elOf(v.cv, 'a')?.style.transform).toContain('rotate(120deg)')
  })

  test('the flips show whether they are on; again takes them off; the picture shows mirrored', async () => {
    const v = await turning()
    control(v.cv, 'Flip horizontally').click()
    expect(v.it().flipX).toBe(true)
    await nextFrame()
    expect(
      control(v.cv, 'Flip horizontally').getAttribute('aria-pressed')
    ).toBe('true')
    const img = () => elOf(v.cv, 'a')?.querySelector<HTMLImageElement>('img')
    await vi.waitFor(() => expect(img()).toBeTruthy())
    expect(img()?.style.transform).toBe('scale(-1,1)')
    control(v.cv, 'Flip vertically').click()
    await nextFrame()
    expect(img()?.style.transform).toBe('scale(-1,-1)')
    control(v.cv, 'Flip horizontally').click()
    control(v.cv, 'Flip vertically').click()
    expect('flipX' in v.it() || 'flipY' in v.it()).toBe(false)
    expect(img()?.style.transform).toBe('')
    expect(v.edits).toHaveLength(4)
  })

  test('下载 downloads the picture as it looks (the page’s download)', async () => {
    const v = await turning()
    control(v.cv, 'Download').click()
    expect(v.onAction).toHaveBeenLastCalledWith(
      'download',
      expect.objectContaining({ ids: ['a'] })
    )
  })

  test('back to the picture tools; another selection or only looking ends it too', async () => {
    const v = await turning()
    control(v.cv, 'Back to picture tools').click()
    await nextFrame()
    expect(controls(v.cv)).toContain(MORE_TOOLS)
    pickTool(v.cv, 'Flip and rotate')
    await nextFrame()
    v.cv.select([])
    await nextFrame()
    v.cv.select(['a'])
    await showing(v.cv, ['a'])
    expect(controls(v.cv)).toContain(MORE_TOOLS)
  })

  test('locked by another tab meanwhile: the bar goes back and nothing turns', async () => {
    const v = await turning()
    v.set(setLocked(v.scene(), ['a'], true))
    await nextFrame()
    expect(controls(v.cv)).toContain('Flip and rotate (off)')
  })
})
