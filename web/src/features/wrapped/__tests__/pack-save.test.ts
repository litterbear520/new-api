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

import { mountPack } from '../scene/pack.js'
import { makeReport } from './fixture'

let clicks: { name: string; type: string }[] = []

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  // jsdom draws nothing: every picture comes out as the same few bytes
  vi.stubGlobal(
    'Image',
    class {
      decode() {
        return Promise.resolve()
      }
    }
  )
  const made = new Map<string, Blob>()
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL(blob: Blob) {
        const url = `blob:mock-${made.size}`
        made.set(url, blob)
        return url
      }
      static revokeObjectURL() {}
    }
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage() {},
    fillRect() {},
  } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) =>
    cb(new Blob(['jpeg']))
  )
  clicks = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    clicks.push({ name: this.download, type: made.get(this.href)?.type ?? '' })
  })
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

/** An account that picked its reward: the scene opens on the album */
function album() {
  const root = document.createElement('div')
  root.innerHTML =
    '<div data-wp="stage"><div data-wp="bloom"></div></div>' +
    ['warm', 'gflash', 'skyHost', 'album', 'focus']
      .map((k) => `<div data-wp="${k}"></div>`)
      .join('')
  document.body.appendChild(root)
  return mountPack(root, {
    report: makeReport(),
    onUi: () => {},
    closeReward: vi.fn(),
    start: 'album',
  })
}

describe('保存图片 on a computer', () => {
  test('one card is one JPEG', async () => {
    const scene = album()
    const saved = scene.save(6)
    await vi.advanceTimersByTimeAsync(5000)
    expect(await saved).toBe(true)
    expect(clicks).toHaveLength(1)
    expect(clicks[0].name).toMatch(/年度称号.*\.jpg$/)
  })

  test('the cover and the closing plate are each one JPEG, named as the plate', async () => {
    const scene = album()
    for (const [target, name] of [
      ['cover', '封面'],
      ['end', '封底'],
    ] as const) {
      clicks = []
      const saved = scene.save(target)
      await vi.advanceTimersByTimeAsync(5000)
      expect(await saved).toBe(true)
      expect(clicks).toHaveLength(1)
      expect(clicks[0].name).toBe(
        `小熊API-2026-${name}-${makeReport().name}.jpg`
      )
    }
  })

  test('the nine on one picture are one JPEG: nine plates drawn three by three on one sheet', async () => {
    const scene = album()
    // the album draws its own small bitmaps too: only the large sheet is the picture
    const sheets = new Set<HTMLCanvasElement>()
    const places: number[][] = []
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      function (this: HTMLCanvasElement) {
        const large = this.width > 2048
        if (large) sheets.add(this)
        return {
          drawImage: (_im: unknown, ...at: number[]) => {
            if (large) places.push(at)
          },
          fillRect() {},
        } as unknown as CanvasRenderingContext2D
      }
    )
    const saved = scene.save('grid')
    await vi.advanceTimersByTimeAsync(5000)
    expect(await saved).toBe(true)
    expect(clicks).toHaveLength(1)
    expect(clicks[0].name).toMatch(/九宫格合图.*\.jpg$/)
    expect([...sheets].map((c) => [c.width, c.height])).toEqual([[2272, 2992]])
    expect(places).toHaveLength(9)
    // every plate whole, at the plate's own proportions, inside the sheet
    for (const [x, y, w, h] of places) {
      expect(w / h).toBe(3 / 4)
      expect(x).toBeGreaterThanOrEqual(40)
      expect(y).toBeGreaterThanOrEqual(40)
      expect(x + w).toBeLessThanOrEqual(2272 - 40)
      expect(y + h).toBeLessThanOrEqual(2992 - 40)
    }
    // three rows of three, left to right and top to bottom
    expect(new Set(places.map(([x]) => x)).size).toBe(3)
    expect(new Set(places.map(([, y]) => y)).size).toBe(3)
    expect(places[0][0]).toBeLessThan(places[1][0])
    expect(places[2][1]).toBeLessThan(places[3][1])
  })

  test('leaving while the nine on one picture is drawn stops the drawing: no more plates, no picture', async () => {
    const scene = album()
    // the album's own small bitmaps are done first
    await vi.advanceTimersByTimeAsync(5000)
    let decoded = 0
    let left = -1
    vi.stubGlobal(
      'Image',
      class {
        decode() {
          decoded++
          // the page is left while the third plate is decoded
          if (decoded === 3) {
            left = decoded
            scene.destroy()
          }
          return Promise.resolve()
        }
      }
    )
    const encoded = vi.mocked(HTMLCanvasElement.prototype.toBlob)
    encoded.mockClear()
    const saved = scene.save('grid')
    await vi.advanceTimersByTimeAsync(5000)
    expect(await saved).toBe(false)
    expect(left).toBe(3)
    expect(decoded).toBe(3)
    expect(encoded).not.toHaveBeenCalled()
    expect(clicks).toHaveLength(0)
  })

  test('the cover opened from the album is saved from there as the cover', async () => {
    const scene = album()
    document.querySelector<HTMLElement>('.thumb[data-p="cover"]')?.click()
    const open = scene.focused()
    expect(open).toBe('cover')
    const saved = scene.save(open ?? undefined)
    await vi.advanceTimersByTimeAsync(5000)
    expect(await saved).toBe(true)
    expect(clicks.map((click) => click.name)).toEqual([
      `小熊API-2026-封面-${makeReport().name}.jpg`,
    ])
  })

  test('a plate opened again while its large picture is being made leaves no picture behind when the page is left', async () => {
    const live = new Set<string>()
    let made = 0
    vi.stubGlobal(
      'URL',
      class extends URL {
        static createObjectURL() {
          const url = `blob:live-${made++}`
          live.add(url)
          return url
        }
        static revokeObjectURL(url: string) {
          live.delete(url)
        }
      }
    )
    // the large picture's decode is held back until it is let go
    const held: (() => void)[] = []
    let hold = false
    vi.stubGlobal(
      'Image',
      class {
        decode() {
          return hold
            ? new Promise<void>((resolve) => held.push(resolve))
            : Promise.resolve()
        }
      }
    )
    const scene = album()
    await vi.advanceTimersByTimeAsync(5000)
    hold = true
    const cover = () =>
      document.querySelector<HTMLElement>('.thumb[data-p="cover"]')?.click()
    cover()
    await vi.advanceTimersByTimeAsync(50)
    scene.closeFocus()
    cover()
    await vi.advanceTimersByTimeAsync(50)
    hold = false
    while (held.length) {
      held.shift()?.()
      await vi.advanceTimersByTimeAsync(50)
    }
    await vi.advanceTimersByTimeAsync(1000)
    expect(live.size).toBeGreaterThan(0)
    scene.destroy()
    expect([...live]).toEqual([])
  })

  test('a phone gets the nine on one picture as one picture to press long', async () => {
    const scene = album()
    const shown = scene.show('grid')
    await vi.advanceTimersByTimeAsync(5000)
    const pictures = await shown
    expect(pictures?.map((picture) => picture.name)).toEqual(['九宫格合图'])
    expect(pictures?.[0].src).toMatch(/^data:/)
  })

  test('the nine of a nine-grid post are one ZIP: one download, so none can go missing', async () => {
    const scene = album()
    const saved = scene.save('nine')
    await vi.advanceTimersByTimeAsync(5000)
    expect(await saved).toBe(true)
    expect(clicks).toHaveLength(1)
    expect(clicks[0].name).toMatch(/九宫格.*\.zip$/)
    expect(clicks[0].type).toBe('application/zip')
  })

  test('nothing is downloaded, and nothing is called saved, once the page is left', async () => {
    const scene = album()
    const saved = scene.save('nine')
    scene.destroy()
    await vi.advanceTimersByTimeAsync(5000)
    expect(await saved).toBe(false)
    expect(clicks).toHaveLength(0)
  })

  test('leaving part way through the nine still ends the save', async () => {
    const scene = album()
    let result: boolean | undefined
    void scene.save('nine').then((v) => {
      result = v
    })
    await vi.advanceTimersByTimeAsync(20)
    scene.destroy()
    await vi.advanceTimersByTimeAsync(5000)
    expect(result).toBe(false)
    expect(clicks).toHaveLength(0)
  })

  test('a phone shows nothing either once the page is left', async () => {
    const scene = album()
    const shown = scene.show('nine')
    scene.destroy()
    await vi.advanceTimersByTimeAsync(5000)
    expect(await shown).toBeNull()
  })
})

describe('the nine pictures of a nine-grid post', () => {
  const NINE = [
    '封面',
    '全年 Token',
    '总调用',
    '主力模型',
    '年度称号',
    '最晚一次',
    '全年省下',
    '年度排名',
    '封底',
  ]

  test('come in the order they are posted, the gold plate in the middle', () => {
    const scene = album()
    expect(scene.nineFaces().map((face) => face.name)).toEqual(NINE)
  })

  test('are each offered alone too, in the same order, and each saves under its own name', async () => {
    const scene = album()
    const faces = scene.faces()
    expect(faces.map((face) => face.name)).toEqual(NINE)
    expect(faces.map((face) => face.target)).toEqual([
      'cover',
      0,
      1,
      2,
      6,
      3,
      4,
      5,
      'end',
    ])
    for (const face of faces) {
      clicks = []
      const saved = scene.save(face.target)
      await vi.advanceTimersByTimeAsync(5000)
      expect(await saved).toBe(true)
      expect(clicks.map((click) => click.name)).toEqual([
        `小熊API-2026-${face.name}-${makeReport().name}.jpg`,
      ])
    }
  })
})
