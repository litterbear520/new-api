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
import type { TFunction } from 'i18next'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import { connectCanvas } from '../components/canvas/use-canvas-view'
import type { Project } from '../types'
import {
  cleanUp,
  elOf,
  picture,
  pointer,
  scene,
  showScene,
} from './canvas-fixture'

/*
 * Results that come back later (file reads, decodes, 对比 and 圈选 waiting
 * for a full picture, timers) count only while the canvas lives, shows the
 * same project, the picture shows the same file and nobody took the
 * request back. Late ones are dropped.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))
// jsdom cannot draw: the marked picture is a stand-in.
vi.mock('../lib/canvas/burn', () => ({
  burnMarks: async () => ({ blob: new Blob(['png']), marksOnly: false }),
}))
vi.mock('@/features/draw/lib/images', () => ({
  cachedImageUrl: (id: string, variant: string) =>
    variant === 'thumb' ? `blob:${id}-thumb` : null,
  // The full picture takes a moment to read (a database read in the page).
  loadImageUrl: async (id: string, variant: string) => {
    await new Promise((r) => setTimeout(r, 30))
    return `blob:${id}-${variant}`
  },
}))

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const rest = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** A promise and the function that settles it. */
function later<T>() {
  let settle: (v: T) => void = () => {}
  const promise = new Promise<T>((r) => {
    settle = r
  })
  return { promise, settle }
}

/** A closed 圈选 circle on picture `id` (at 0, 0). */
function circle(el: HTMLElement, id: string) {
  const on = el.querySelector(`[data-cv-id="${id}"]`)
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

describe('file reads', () => {
  test('a small copy of a file the picture no longer shows does not start reading the new full picture', async () => {
    // Codex UNWANTED-FULL.
    const reads: string[] = []
    const waits = new Map<string, ReturnType<typeof later<string>>>()
    const v = showScene(scene([picture('a')]), {
      camera: { x: 0, y: 0, s: 0.1 },
      files: new Map(),
      loadFile: (it, size) => {
        const file = it.img?.id ?? ''
        reads.push(`${file}:${size}`)
        if (size === 'full') return Promise.resolve('blob:full')
        const w = later<string>()
        waits.set(file, w)
        return w.promise
      },
    })
    v.set(scene([picture('a', { img: { id: 'new', w: 800, h: 800 } })]))
    waits.get('img-a')?.settle('blob:old-thumb')
    await rest(5)
    waits.get('new')?.settle('blob:new-thumb')
    await vi.waitFor(() =>
      expect(elOf(v.cv, 'a')?.querySelector('img')?.getAttribute('src')).toBe(
        'blob:new-thumb'
      )
    )
    expect(reads).toEqual(['img-a:thumb', 'new:thumb'])
  })

  test('a small copy read after the canvas closed starts nothing', async () => {
    // Codex AFTER-CLOSE (the live canvas went on to read the full picture).
    const reads: string[] = []
    const thumb = later<string>()
    const v = showScene(scene([picture('a')]), {
      files: new Map(),
      loadFile: (_it, size) => {
        reads.push(size)
        return size === 'full' ? Promise.resolve('blob:full') : thumb.promise
      },
    })
    v.cv.destroy()
    thumb.settle('blob:thumb')
    await rest(10)
    expect(reads).toEqual(['thumb'])
  })

  test('the entrance of a new picture leaves its element alone once the canvas closed', async () => {
    // Codex DETACHED-TIMER (the live canvas too).
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) => ({ matches: false, media: query }) as MediaQueryList
    )
    const v = showScene(scene([]))
    v.set(scene([picture('a')]))
    const el = elOf(v.cv, 'a')
    expect(el?.classList.contains('is-new')).toBe(true)
    v.cv.destroy()
    await rest(700)
    expect(el?.classList.contains('is-new')).toBe(true)
  })
})

describe('taken back', () => {
  test('对比 closed while it reads its pictures does not open later', async () => {
    // Codex COMPARE-CANCEL: Esc, then closeCompare, and it opened anyway.
    const waits: Array<(url: string) => void> = []
    const v = showScene(scene([picture('a'), picture('b', { x: 900 })]), {
      camera: { x: 0, y: 0, s: 0.1 },
      files: new Map([
        ['img-a:thumb', 'blob:ta'],
        ['img-b:thumb', 'blob:tb'],
      ]),
      loadFile: () => new Promise((r) => waits.push(r)),
    })
    expect(v.cv.compare('a', 'b')).toBe(true)
    expect(waits).toHaveLength(2)
    v.cv.el.focus()
    v.cv.el.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    )
    waits.forEach((r, i) => r(`blob:full${i}`))
    await rest(40)
    expect(v.cv.el.querySelector('.bd-cv-cmp')).toBeNull()
    // The API way too.
    expect(v.cv.compare('a', 'b')).toBe(true)
    v.cv.closeCompare()
    await rest(40)
    expect(v.cv.el.querySelector('.bd-cv-cmp')).toBeNull()
  })

  test('完成圈选 still reading the full picture when another project opens: nothing reaches the new one', async () => {
    // Opus 3 and Fable 6 (the live canvas too).
    const project = (id: string, pic: string): Project => ({
      id,
      title: id,
      createdAt: 1,
      updatedAt: 100,
      cost: 0,
      messages: [],
      transcript: [],
      scene: scene([picture(pic)]),
      camera: { x: 0, y: 0, s: 1 },
    })
    const p1 = project('p1', 'a')
    const p2 = project('p2', 'z')
    useBearDrawStore.setState({ uid: null, loaded: false, projects: [] })
    useBearDrawStore.getState().init(1, [p1, p2])
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      }
    )
    const root = document.createElement('div')
    document.body.append(root)
    let shown = p1
    const onMarked = vi.fn()
    const view = connectCanvas(root, {
      props: () => ({
        onEdit: vi.fn(),
        onMarked,
        onUpload: vi.fn(),
        onExport: vi.fn(),
        project: shown,
      }),
      t: () => ((k: string) => k) as unknown as TFunction,
      pickFiles: vi.fn(),
    })
    try {
      const { cv } = view
      await vi.waitFor(() =>
        expect(elOf(cv, 'a')?.dataset.status).toBe('ready')
      )
      cv.select('a')
      cv.setTool('mark')
      circle(cv.el, 'a')
      cv.el.querySelector<HTMLElement>('[data-pn="done"]')?.click()
      // The user opens another project in the same canvas.
      shown = p2
      view.link.show(p2)
      await rest(200)
      expect(onMarked).not.toHaveBeenCalled()
      expect(view.link.project()?.id).toBe('p2')
    } finally {
      view.destroy()
    }
  })
})
