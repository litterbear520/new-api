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

import { IMAGE_TOOLS, writeToolPrefs } from '../lib/canvas/image-tools'
import { DEFAULT_LABELS } from '../lib/canvas/labels'
import { setLocked } from '../lib/scene/ops'
import {
  cleanUp,
  elOf,
  picture,
  scene,
  shapeItem,
  showScene,
} from './canvas-fixture'
import {
  barAt,
  barWidth,
  control,
  controls,
  focused,
  layOutBar,
  menuItems,
  MORE_TOOLS,
  nextFrame,
  pickTool,
  press,
  settle,
  showing,
  tb,
} from './canvas-picture-bar.fixture'

/*
 * The toolbar of one finished picture (T-01 … T-03, T-51, T-52): under
 * the picture, 快捷编辑, the pinned tools, 更多, then the picture's own
 * actions; tools not wired up yet are off and say so. While only looking,
 * for several objects and for pictures not finished, the toolbar is as
 * before.
 */

beforeEach(() => {
  localStorage.clear()
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  vi.stubGlobal('devicePixelRatio', 1)
})
afterEach(() => {
  cleanUp()
  localStorage.clear()
  vi.unstubAllGlobals()
})

/** Two finished pictures; a is 800 × 800 at 200, 100, shown at half size. */
const two = (opts: Parameters<typeof showScene>[1] = {}) =>
  showScene(
    scene([
      picture('a', { x: 200, y: 100, meta: { prompt: 'a red bag' } }),
      picture('b', { x: 1200, y: 100 }),
    ]),
    { camera: { x: 0, y: 0, s: 0.5 }, ...opts }
  )

/** Pins saved before the defaults changed: all coming soon, 裁剪 in 更多. */
const oldPins = () =>
  writeToolPrefs({ pins: ['upscale', 'removeBg', 'splitLayers'], names: true })

describe('one finished picture', () => {
  test('quick edit, the pinned tools, More image tools, then its actions; the three pinned at first work', async () => {
    const v = two()
    await showing(v.cv, ['a'])
    expect(tb(v.cv).classList.contains('is-on')).toBe(true)
    expect(controls(v.cv)).toEqual([
      'Quick edit (off)',
      'Crop',
      'Adjust colors',
      'Flip and rotate',
      MORE_TOOLS,
      'Circle',
      'Compare',
      'More object actions',
      'Export selection',
      'Download',
      'Keep editing',
    ])
    // Off for want of the page's drawing, and no tool says 即将上线.
    expect(control(v.cv, 'Quick edit').title).toBe('Quick edit')
    expect(tb(v.cv).textContent).not.toContain('Coming soon')
    // Names show by default (T-06).
    expect(control(v.cv, 'Crop').textContent).toBe('Crop')
  })

  test('a tool the page gave nothing for, pinned, is off under its own name', async () => {
    writeToolPrefs({ pins: ['splitLayers', 'crop'], names: true })
    const v = two()
    await showing(v.cv, ['a'])
    expect(controls(v.cv).slice(0, 3)).toEqual([
      'Quick edit (off)',
      'Split into layers (off)',
      'Crop',
    ])
    expect(control(v.cv, 'Split into layers').title).toBe(
      'Split into layers · plain background only, done on this device, free'
    )
  })

  test('More image tools and More object actions look different and say which is which', async () => {
    const v = two()
    await showing(v.cv, ['a'])
    const tools = control(v.cv, MORE_TOOLS)
    const actions = control(v.cv, 'More object actions')
    expect(tools.title).toBe(MORE_TOOLS)
    expect(actions.title).toBe('More object actions')
    const icon = (b: HTMLElement) => b.querySelector('svg')?.innerHTML
    expect(icon(tools)).toBeTruthy()
    expect(icon(tools)).not.toBe(icon(actions))
  })

  test('Keep editing has the icon the right-click menu gives it, not a paper plane', async () => {
    const v = two()
    await showing(v.cv, ['a'])
    const onBar = control(v.cv, 'Keep editing').querySelector('svg')?.innerHTML
    elOf(v.cv, 'a')?.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    )
    const inMenu = [
      ...v.cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu-item'),
    ]
      .find((b) => b.querySelector('span')?.textContent === 'Keep editing')
      ?.querySelector('svg')?.innerHTML
    expect(inMenu).toBeTruthy()
    expect(onBar).toBe(inMenu)
  })

  test('it sits centred, 24 px under the picture', async () => {
    const v = two()
    await showing(v.cv, ['a'])
    // a on screen: 100, 50, 400 × 400 (jsdom gives the bar no size).
    expect(barAt(v.cv)).toEqual({ x: 300, y: 474 })
  })

  test('near the bottom the view moves up just enough; the bar stays 24 px under the picture', async () => {
    // a on screen: 100, 200, 400 × 400; the bottom bars start at 528.
    const v = two({ camera: { x: 0, y: 150, s: 0.5 } })
    await showing(v.cv, ['a'])
    expect(v.cv.getCamera()).toEqual({ x: 0, y: 54, s: 0.5 })
    expect(barAt(v.cv)).toEqual({ x: 300, y: 528 })
  })

  test('once the user moves the view the bar goes above, and the view is left alone', async () => {
    const v = two({ camera: { x: 0, y: 150, s: 0.5 } })
    await showing(v.cv, ['a'])
    v.cv.setCamera({ x: 0, y: 150, s: 0.5 })
    await settle()
    await nextFrame()
    expect(v.cv.getCamera()).toEqual({ x: 0, y: 150, s: 0.5 })
    expect(barAt(v.cv)?.y).toBeLessThan(200)
  })

  test('a picture taller than the room zooms out until it and its bar fit', async () => {
    const v = two({ camera: { x: 0, y: 0, s: 1 } })
    await showing(v.cv, ['a'])
    // 800 tall at 100%; 600 - 72 - 68 = 460 of room, 24 of it the gap.
    const cam = v.cv.getCamera()
    expect(cam.s).toBeCloseTo(436 / 800, 9)
    const bottom = cam.y + 900 * cam.s
    expect(bottom).toBeCloseTo(504, 9)
    expect(barAt(v.cv)?.y).toBe(528)
  })

  test('another bar, or a turn, makes room again; a bar already with room moves nothing', async () => {
    const v = two({ camera: { x: 0, y: 50, s: 0.5 } })
    await showing(v.cv, ['a'])
    // a ends at 500: the bar fits under it, the view stays.
    expect(v.cv.getCamera()).toEqual({ x: 0, y: 50, s: 0.5 })
    v.cv.setCamera({ x: 0, y: 150, s: 0.5 })
    await settle()
    await nextFrame()
    expect(v.cv.getCamera().y).toBe(150)
    pickTool(v.cv, 'Flip and rotate')
    await settle()
    await nextFrame()
    expect(v.cv.getCamera().y).toBe(54)
    expect(barAt(v.cv)?.y).toBe(528)
  })

  test('the size label leaves its place under the picture to the bar', async () => {
    const v = two()
    await showing(v.cv, ['a'])
    expect(
      v.cv.el.querySelector<HTMLElement>('.bd-cv-size')?.style.display
    ).toBe('none')
  })

  test('the actions the toolbar had still work from it', async () => {
    const onAction = vi.fn()
    const v = two({ onAction })
    await showing(v.cv, ['a'])
    control(v.cv, 'Keep editing').click()
    expect(onAction).toHaveBeenLastCalledWith(
      'edit',
      expect.objectContaining({
        ids: ['a'],
        image: expect.objectContaining({ id: 'a' }),
      })
    )
    control(v.cv, 'Download').click()
    expect(onAction.mock.lastCall?.[0]).toBe('download')
    control(v.cv, 'Compare').click()
    expect(onAction.mock.lastCall?.[0]).toBe('compare')
    expect(v.cv.el.querySelector('.bd-cv-toast')?.textContent).toContain(
      'Click another picture'
    )
    press('Escape')
    control(v.cv, 'Circle').click()
    expect(v.cv.getTool()).toBe('mark')
  })

  test('更多对象操作 holds what is not on the bar: 复制描述, 查看大图, order, lock, delete', async () => {
    const v = two()
    await showing(v.cv, ['a'])
    control(v.cv, 'More object actions').click()
    const items = menuItems(v.cv)
    expect(items).toContain('Copy description')
    expect(items).toContain('View larger')
    expect(items).toContain('Lock')
    expect(items).toContain('Delete')
    // Already on the bar: not again.
    for (const name of ['Keep editing', 'Download', 'Circle what to change']) {
      expect(items).not.toContain(name)
    }
  })

  test('an edited picture has 对比原图 on the bar and 对比… in 更多对象操作', async () => {
    const v = showScene(
      scene([
        picture('src', { x: 0, y: 0 }),
        picture('a', { x: 1000, y: 0, meta: { parentId: 'src' } }),
      ]),
      { camera: { x: 0, y: 0, s: 0.4 } }
    )
    await showing(v.cv, ['a'])
    expect(controls(v.cv)).toContain('Compare with original')
    expect(controls(v.cv)).not.toContain('Compare')
    control(v.cv, 'More object actions').click()
    expect(menuItems(v.cv)).toContain('Compare…')
  })

  test('a locked picture shows its tools off', async () => {
    const v = showScene(setLocked(scene([picture('a')]), ['a'], true), {
      camera: { x: 0, y: 0, s: 0.5 },
    })
    localStorage.clear()
    await showing(v.cv, ['a'])
    expect(controls(v.cv)).toContain('Crop (off)')
    expect(controls(v.cv)).toContain('Flip and rotate (off)')
    control(v.cv, MORE_TOOLS).click()
    expect(menuItems(v.cv)).toContain('Vectorize (off)')
  })
})

describe('更多: the tools not pinned (T-02)', () => {
  test('in the tools’ order, those the page gave nothing for off, then 自定义工具栏', async () => {
    oldPins()
    const v = two()
    await showing(v.cv, ['a'])
    const more = control(v.cv, MORE_TOOLS)
    more.click()
    expect(more.getAttribute('aria-expanded')).toBe('true')
    expect(
      v.cv.el.querySelector('.bd-cv-menu')?.getAttribute('aria-label')
    ).toBe('More image tools')
    expect(menuItems(v.cv)).toEqual([
      'Expand and change ratio',
      'Smart erase',
      'Crop',
      'Adjust colors',
      'Multiple angles',
      'Vectorize',
      'Change text in picture (off)',
      'Flip and rotate',
      'Move an element',
      'Real-object mockup',
      'Customize toolbar',
    ])
    // None of them says 即将上线 any more.
    expect(v.cv.el.querySelector('.bd-cv-menu kbd')).toBeNull()
  })

  test('up, down, Home and End move between the tools that work', async () => {
    oldPins()
    const v = two()
    await showing(v.cv, ['a'])
    control(v.cv, MORE_TOOLS).click()
    const name = () => focused()?.querySelector('span')?.textContent
    const walked = [name()]
    for (let i = 0; i < 10; i++) {
      press('ArrowDown')
      walked.push(name())
    }
    // 改文字 is off: the keys pass over it.
    expect(walked).toEqual([
      'Expand and change ratio',
      'Smart erase',
      'Crop',
      'Adjust colors',
      'Multiple angles',
      'Vectorize',
      'Flip and rotate',
      'Move an element',
      'Real-object mockup',
      'Customize toolbar',
      'Expand and change ratio',
    ])
    press('ArrowUp')
    expect(name()).toBe('Customize toolbar')
    press('Home')
    expect(name()).toBe('Expand and change ratio')
    press('End')
    expect(name()).toBe('Customize toolbar')
  })

  test('更多 again, or Esc, closes it and gives the focus back to 更多', async () => {
    const v = two()
    await showing(v.cv, ['a'])
    const more = control(v.cv, MORE_TOOLS)
    more.focus()
    more.click()
    expect(menuItems(v.cv)).not.toEqual([])
    more.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
    more.click()
    expect(v.cv.el.querySelector('.bd-cv-menu')).toBeNull()
    expect(more.getAttribute('aria-expanded')).toBe('false')
    more.click()
    press('Escape')
    expect(v.cv.el.querySelector('.bd-cv-menu')).toBeNull()
    expect(focused()).toBe(more)
  })

  test('pinned tools that do not fit go first into 更多, in order; 更多 and the actions stay on the canvas', async () => {
    writeToolPrefs({ pins: [...IMAGE_TOOLS], names: true })
    const undo = layOutBar()
    try {
      const v = two({ size: [700, 600] })
      await showing(v.cv, ['a'])
      const shown = controls(v.cv)
      for (const name of [
        MORE_TOOLS,
        'Circle',
        'More object actions',
        'Download',
        'Keep editing',
      ]) {
        expect(shown).toContain(name)
      }
      const at = barAt(v.cv)
      expect(at?.x).toBeGreaterThanOrEqual(8)
      expect((at?.x ?? 0) + barWidth(v.cv)).toBeLessThanOrEqual(700 - 8)
      const names = IMAGE_TOOLS.map((id) => DEFAULT_LABELS.toolNames[id])
      const onBar = names.filter((x) =>
        shown.some((s) => s.replace(' (off)', '') === x)
      )
      expect(onBar.length).toBeGreaterThan(0)
      expect(onBar.length).toBeLessThan(names.length)
      // The first ones stay on the bar; the others lead 更多 in their order.
      expect(onBar).toEqual(names.slice(0, onBar.length))
      control(v.cv, MORE_TOOLS).click()
      const items = menuItems(v.cv).map((x) => x.replace(' (off)', ''))
      expect(items).toEqual([...names.slice(onBar.length), 'Customize toolbar'])
      // Wider: they all come back to the bar.
      press('Escape')
      v.resizeTo(4000, 600)
      await nextFrame()
      const wide = controls(v.cv).map((x) => x.replace(' (off)', ''))
      expect(wide).toEqual(expect.arrayContaining(names))
      control(v.cv, MORE_TOOLS).click()
      expect(menuItems(v.cv)).toEqual(['Customize toolbar'])
    } finally {
      undo()
    }
  })

  test('without names too: the bar fits and what is left out is in 更多', async () => {
    writeToolPrefs({ pins: [...IMAGE_TOOLS], names: false })
    const undo = layOutBar()
    try {
      const v = two({ size: [360, 600] })
      await showing(v.cv, ['a'])
      expect(barWidth(v.cv)).toBeLessThanOrEqual(360 - 16)
      expect(controls(v.cv)).toContain('Keep editing')
      control(v.cv, MORE_TOOLS).click()
      expect(menuItems(v.cv).length).toBeGreaterThan(1)
      expect(menuItems(v.cv).at(-1)).toBe('Customize toolbar')
    } finally {
      undo()
    }
  })

  test('stale tools menu after selecting all', async () => {
    oldPins()
    const v = two()
    await showing(v.cv, ['a'])
    control(v.cv, MORE_TOOLS).click()
    const crop = [
      ...v.cv.el.querySelectorAll<HTMLButtonElement>('.bd-cv-menu-item'),
    ].find((b) => b.textContent === 'Crop')
    if (!crop) throw new Error('no Crop')
    press('a', { ctrlKey: true })
    expect(v.cv.getSelection()).toEqual(['a', 'b'])
    crop.click()
    await new Promise((r) => setTimeout(r, 100))
    expect(v.cv.el.querySelector('.bd-cv-crop')).toBeNull()
  })

  test('another selection closes 更多 and 更多对象操作; a tool chosen from the old menu opens nothing', async () => {
    oldPins()
    const v = two()
    await showing(v.cv, ['a'])
    control(v.cv, MORE_TOOLS).click()
    const crop = [
      ...v.cv.el.querySelectorAll<HTMLButtonElement>('.bd-cv-menu-item'),
    ].find((b) => b.textContent === 'Crop')
    if (!crop) throw new Error('no Crop')
    v.cv.select(['b'])
    expect(v.cv.el.querySelector('.bd-cv-menu')).toBeNull()
    // Chosen all the same (it was on screen a moment ago): not on b, not on a.
    crop.click()
    await new Promise((r) => setTimeout(r, 100))
    expect(v.cv.el.querySelector('.bd-cv-crop')).toBeNull()
    expect(v.cv.el.querySelector('.bd-cv-crop-form')).toBeNull()
    await showing(v.cv, ['a'])
    control(v.cv, 'More object actions').click()
    expect(v.cv.el.querySelector('.bd-cv-menu')).not.toBeNull()
    v.cv.select(['b'])
    expect(v.cv.el.querySelector('.bd-cv-menu')).toBeNull()
  })
})

describe('the toolbar as before', () => {
  test('while only looking (phones, narrow cards): no tools', async () => {
    const v = two({ readOnly: true, camera: { x: 0, y: 100, s: 0.5 } })
    await showing(v.cv, ['a'])
    const acts = [...tb(v.cv).querySelectorAll<HTMLElement>('[data-act]')].map(
      (b) => b.dataset.act
    )
    expect(acts).toEqual([
      'edit',
      'mark',
      'compare',
      'download',
      'copy-prompt',
      'export-selection',
      'more',
    ])
    expect(tb(v.cv).querySelector('[data-pic]')).toBeNull()
    // Above the picture, as before: a's top on screen is 150.
    expect(barAt(v.cv)?.y).toBeLessThan(150)
  })

  test('several selected, a shape, a picture still drawing: no picture tools', async () => {
    const v = showScene(
      scene([
        picture('a', { x: 0, y: 0 }),
        picture('b', { x: 1000, y: 0 }),
        picture('w', { x: 2000, y: 0, status: 'pending', img: undefined }),
        shapeItem('s', { x: 0, y: 1000 }),
      ]),
      { camera: { x: 0, y: 0, s: 0.2 } }
    )
    for (const ids of [['a', 'b'], ['s'], ['w']]) {
      await showing(v.cv, ids)
      expect(tb(v.cv).querySelector('[data-pic]'), ids.join()).toBeNull()
    }
  })

  test('Tab still goes from picture to picture (快捷编辑 is not wired up)', async () => {
    const v = two()
    await showing(v.cv, ['a'])
    v.cv.el.focus()
    press('Tab')
    expect(v.cv.getSelection()).toEqual(['b'])
    expect(elOf(v.cv, 'b')?.classList.contains('is-sel')).toBe(true)
  })
})

describe('the keyboard on the bar', () => {
  test('one Tab stop; arrows go along the controls that work', async () => {
    oldPins()
    const v = two()
    await showing(v.cv, ['a'])
    await nextFrame()
    const stops = [...tb(v.cv).querySelectorAll<HTMLElement>('button')].filter(
      (b) => b.tabIndex === 0
    )
    // The tools that are off are not Tab stops either.
    expect(stops.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Make sharper',
    ])
    stops[0].focus()
    press('ArrowRight')
    expect(focused()?.getAttribute('aria-label')).toBe('Remove background')
    // 拆分图层 is off: the arrow passes over it.
    press('ArrowRight')
    expect(focused()?.getAttribute('aria-label')).toBe(MORE_TOOLS)
  })
})

describe('openTool: a tool asked for from outside the canvas (H-30)', () => {
  const cropOn = (v: ReturnType<typeof showScene>, id: string) =>
    elOf(v.cv, id)?.querySelectorAll('.bd-cv-crop').length ?? 0

  async function until(ok: () => boolean) {
    for (let i = 0; i < 200 && !ok(); i++) await settleSoon()
    return ok()
  }
  const settleSoon = () => new Promise((r) => setTimeout(r, 5))

  test('waits while the picture is not read in, then selects it and opens the tool', async () => {
    let read: (url: string) => void = () => {}
    const file = new Promise<string>((r) => {
      read = r
    })
    const v = showScene(scene([picture('a'), picture('b', { x: 1200 })]), {
      camera: { x: 0, y: 0, s: 0.5 },
      fileUrl: () => null,
      loadFile: () => file,
    })
    expect(v.cv.openTool('a', 'crop')).toBe('wait')
    expect(cropOn(v, 'a')).toBe(0)

    read('blob:img-a')
    expect(await until(() => v.cv.openTool('a', 'crop') === 'open')).toBe(true)
    expect(v.cv.getSelection()).toEqual(['a'])
    expect(await until(() => cropOn(v, 'a') === 1)).toBe(true)
  })

  test('a locked picture: no tool opens', async () => {
    const v = showScene(setLocked(scene([picture('a')]), ['a'], true), {
      camera: { x: 0, y: 0, s: 0.5 },
    })
    await settle()
    expect(v.cv.openTool('a', 'crop')).toBe('no')
    await settle()
    expect(cropOn(v, 'a')).toBe(0)
  })

  test('narrow cards: 拆分图层 cannot open, 裁剪 can', async () => {
    const v = showScene(scene([picture('a')]), {
      camera: { x: 0, y: 0, s: 0.5 },
      storePicture: vi.fn(async () => ({ id: 'layer', w: 1, h: 1 })),
    })
    v.cv.setReadOnly('pictures')
    await settle()
    expect(v.cv.openTool('a', 'splitLayers')).toBe('no')
    expect(v.cv.openTool('a', 'crop')).toBe('open')
    expect(await until(() => cropOn(v, 'a') === 1)).toBe(true)
  })
})
