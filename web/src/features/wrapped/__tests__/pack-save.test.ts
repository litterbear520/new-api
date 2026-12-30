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
  test('come in the order they are posted, the gold plate in the middle', () => {
    const scene = album()
    expect(scene.nineFaces().map((face) => face.name)).toEqual([
      '封面',
      '全年 Token',
      '总调用',
      '主力模型',
      '年度称号',
      '最晚一次',
      '全年省下',
      '年度排名',
      '封底',
    ])
  })
})
