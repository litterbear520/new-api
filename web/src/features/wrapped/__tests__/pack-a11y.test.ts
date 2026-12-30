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

import { createBuilders } from '../scene/builders.js'
import { mountPack, type PackUi } from '../scene/pack.js'
import { makeReport } from './fixture'

const L = createBuilders(makeReport())

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  // jsdom draws nothing: the scene keeps its SVG faces
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('the cards read out', () => {
  test('a card says its numbers, not only its name', () => {
    const text = L.cardText(0)
    expect(text).toContain('全年 Token')
    expect(text).toContain('5,100,000')
    expect(text).toContain('缓存命中 90%')
  })

  test('the legend says the title', () => {
    expect(L.cardText(6)).toContain('老熟客')
  })

  test('the cover and the closing plate say their figures too', () => {
    const cover = L.plateText('cover')
    expect(cover.startsWith('封面，2026 年度回顾，')).toBe(true)
    expect(cover).toContain(makeReport().name)
    const end = L.plateText('end')
    expect(end.startsWith('封底，老熟客，')).toBe(true)
    expect(end).toContain('5,100,000')
    // what is read out is what the picture shows
    const shown = (svg: string) =>
      svg.replace(/<style>.*?<\/style>/s, '').replaceAll(/<[^>]+>/g, '')
    for (const part of cover.split('，').slice(2)) {
      for (const word of part.split(' ')) {
        expect(shown(L.coverSVG())).toContain(word)
      }
    }
    for (const part of end.split('，').slice(1)) {
      for (const word of part.split(' ')) {
        expect(shown(L.endSVG())).toContain(word)
      }
    }
  })
})

/** The pack opened and skipped through to the album */
async function album() {
  const root = document.createElement('div')
  root.innerHTML =
    '<div data-wp="stage"><div data-wp="bloom"></div></div>' +
    ['warm', 'gflash', 'skyHost', 'album', 'focus']
      .map((k) => `<div data-wp="${k}"></div>`)
      .join('')
  document.body.appendChild(root)
  let ui: PackUi | null = null
  const scene = mountPack(root, {
    report: makeReport(),
    onUi: (next) => {
      ui = next
    },
    closeReward: vi.fn(),
  })
  scene.tear()
  await vi.advanceTimersByTimeAsync(5000)
  scene.skip()
  await vi.advanceTimersByTimeAsync(3000)
  scene.skip()
  await vi.advanceTimersByTimeAsync(3000)
  const part = (k: string) =>
    root.querySelector<HTMLElement>(`[data-wp="${k}"]`) as HTMLElement
  return { scene, root, ui: () => ui as unknown as PackUi, part }
}

describe('the album', () => {
  test('保存图片 lists the nine of a post one by one: the cover, the cards with the legend in the middle, the closing plate', async () => {
    const a = await album()
    const faces = a.scene.faces()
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
    expect(faces.map((face) => face.name)).toEqual([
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
    // each has its own key, for the scene to fill in a face drawn late
    expect(new Set(faces.map((face) => face.key)).size).toBe(9)
    expect(faces.every((face) => face.src.length > 0)).toBe(true)
  })

  test('the scene says which card is open, for 保存图片 in the focus view', async () => {
    const a = await album()
    expect(a.ui().focus).toBe(false)
    expect(a.scene.focused()).toBeNull()
    a.part('album')
      .querySelector<HTMLElement>('.alb-legend .card')
      ?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
      )
    expect(a.ui().focus).toBe(true)
    expect(a.scene.focused()).toBe(6)
  })

  test('the legend is a button that opens with the keyboard, and the focus comes back', async () => {
    const a = await album()
    expect(a.ui().phase).toBe('album')
    const legend = a
      .part('album')
      .querySelector<HTMLElement>('.alb-legend .card')
    expect(legend?.getAttribute('role')).toBe('button')
    expect(legend?.tabIndex).toBe(0)
    expect(legend?.getAttribute('aria-label')).toBe(L.cardText(6))
    legend?.focus()
    legend?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
    )
    expect(a.ui().focus).toBe(true)
    const big = a.part('focus').querySelector<HTMLElement>('.card')
    expect(document.activeElement).toBe(big)
    expect(big?.getAttribute('aria-label')).toBe(L.cardText(6))
    expect(a.part('album').inert).toBe(true)
    a.scene.closeFocus()
    expect(a.part('album').inert).toBe(false)
    expect(document.activeElement).toBe(legend)
  })

  test('a thumbnail says its card’s numbers', async () => {
    const a = await album()
    const thumb = a.part('album').querySelector('.thumb[data-i="0"]')
    expect(thumb?.getAttribute('aria-label')).toBe(L.cardText(0))
  })

  test('the album shows the nine pictures 保存图片 offers, in the same order, the gold plate large', async () => {
    const a = await album()
    const nine = a.scene.faces().map((face) => face.target)
    const legend = a
      .part('album')
      .querySelector<HTMLElement>('.alb-legend .card')
    expect(Number(legend?.dataset.i)).toBe(6)
    const thumbs = [
      ...a.part('album').querySelectorAll<HTMLElement>('.thumb'),
    ].map((thumb) => thumb.dataset.p ?? Number(thumb.dataset.i))
    expect(thumbs).toEqual(['cover', 0, 1, 2, 3, 4, 5, 'end'])
    expect(thumbs).toEqual(nine.filter((target) => target !== 6))
    // each picture stands in the album once
    expect(new Set([6, ...thumbs]).size).toBe(9)
  })

  test('the eight beside the gold plate stand four in a row on a wide window and two on a narrow one, inside the window', async () => {
    const a = await album()
    const style = a.part('album').style
    const px = (name: string) => Number.parseFloat(style.getPropertyValue(name))
    const resize = async (width: number, height: number) => {
      vi.stubGlobal('innerWidth', width)
      vi.stubGlobal('innerHeight', height)
      window.dispatchEvent(new Event('resize'))
      await vi.advanceTimersByTimeAsync(100)
    }
    for (const [width, height] of [
      [900, 800],
      [1024, 768],
      [1280, 720],
      [1440, 900],
      [1920, 1080],
    ]) {
      await resize(width, height)
      expect(px('--cols')).toBe(4)
      // the gold plate, the gap, four thumbs and their three gaps
      const wide = px('--LW') + 48 + 4 * px('--TW') + 3 * px('--TGa')
      expect(px('--AW')).toBe(wide)
      expect(wide).toBeLessThanOrEqual(width - 48)
      expect(px('--LW')).toBeGreaterThan(px('--TW'))
    }
    for (const [width, height] of [
      [899, 800],
      [390, 844],
    ]) {
      await resize(width, height)
      expect(px('--cols')).toBe(2)
      expect(px('--AW')).toBeLessThanOrEqual(width - 48)
    }
  })

  test('a picture left open while the window changes is sized for the new window', async () => {
    const a = await album()
    vi.stubGlobal('innerWidth', 390)
    vi.stubGlobal('innerHeight', 844)
    window.dispatchEvent(new Event('resize'))
    await vi.advanceTimersByTimeAsync(100)
    a.part('album').querySelector<HTMLElement>('.thumb[data-p="end"]')?.click()
    const big = a.part('focus').querySelector<HTMLElement>('.card')
    const size = () => [
      Number.parseFloat(big?.style.width ?? ''),
      Number.parseFloat(big?.style.height ?? ''),
    ]
    expect(size()).toEqual([343, 457])
    // the phone is turned on its side
    vi.stubGlobal('innerWidth', 844)
    vi.stubGlobal('innerHeight', 390)
    window.dispatchEvent(new Event('resize'))
    await vi.advanceTimersByTimeAsync(100)
    const [width, height] = size()
    expect(height).toBeLessThanOrEqual(390 - 120 + 1)
    expect(Math.abs(height / width - 4 / 3)).toBeLessThan(0.01)
    expect(a.scene.focused()).toBe('end')
  })

  test('the cover and the closing plate say what they show', async () => {
    const a = await album()
    const label = (key: string) =>
      a
        .part('album')
        .querySelector(`.thumb[data-p="${key}"]`)
        ?.getAttribute('aria-label')
    expect(label('cover')).toBe(L.plateText('cover'))
    expect(label('end')).toBe(L.plateText('end'))
  })

  test('the cover and the closing plate open like a card, and the scene says which is open', async () => {
    const a = await album()
    for (const [key, name] of [
      ['cover', '封面'],
      ['end', '封底'],
    ] as const) {
      const thumb = a
        .part('album')
        .querySelector<HTMLElement>(`.thumb[data-p="${key}"]`)
      thumb?.focus()
      thumb?.click()
      expect(a.ui().focus).toBe(true)
      expect(a.scene.focused()).toBe(key)
      const focus = a.part('focus')
      expect(focus.getAttribute('role')).toBe('dialog')
      expect(focus.getAttribute('aria-label')).toBe(name)
      const big = focus.querySelector<HTMLElement>('.card')
      expect(big?.getAttribute('role')).toBe('img')
      expect(big?.getAttribute('aria-label')).toBe(L.plateText(key))
      expect(document.activeElement).toBe(big)
      // a plate has no back to turn and no engraved glint
      expect(big?.querySelector('.back')).toBeNull()
      expect(big?.querySelector('.shine')).toBeNull()
      expect(a.part('album').inert).toBe(true)
      a.scene.closeFocus()
      expect(a.scene.focused()).toBeNull()
      expect(a.part('album').inert).toBe(false)
      expect(document.activeElement).toBe(thumb)
      await vi.advanceTimersByTimeAsync(500)
    }
  })
})

/** A pack on a page, not torn yet */
function pack(over: Partial<Parameters<typeof mountPack>[1]> = {}) {
  const root = document.createElement('div')
  root.innerHTML =
    '<div data-wp="stage"><div data-wp="bloom"></div></div>' +
    ['warm', 'gflash', 'skyHost', 'album', 'focus']
      .map((k) => `<div data-wp="${k}"></div>`)
      .join('')
  document.body.appendChild(root)
  let ui: PackUi | null = null
  const scene = mountPack(root, {
    report: makeReport(),
    onUi: (next) => {
      ui = next
    },
    closeReward: vi.fn(),
    ...over,
  })
  const deck = () => [
    ...root.querySelectorAll<HTMLElement>('[data-wp="stage"] > .card'),
  ]
  return { scene, root, deck, ui: () => ui as unknown as PackUi }
}

describe('the deck', () => {
  test('no card says anything, or takes the focus, before it is turned face up', async () => {
    const p = pack()
    expect(p.deck()).toHaveLength(7)
    for (const c of p.deck()) {
      expect(c.getAttribute('aria-hidden')).toBe('true')
      expect(c.tabIndex).toBe(-1)
    }
    p.scene.tear()
    await vi.advanceTimersByTimeAsync(5000)
    // out of the pack, face down: still silent
    for (const c of p.deck()) {
      expect(c.getAttribute('aria-hidden')).toBe('true')
    }
    p.scene.advance()
    await vi.advanceTimersByTimeAsync(1000)
    const up = p.deck().filter((c) => c.classList.contains('up'))
    expect(up).toHaveLength(1)
    expect(up[0].getAttribute('aria-hidden')).toBeNull()
    expect(up[0].tabIndex).toBe(0)
    // the others, the legend among them: still face down, still silent
    for (const c of p.deck()) {
      if (c !== up[0]) expect(c.getAttribute('aria-hidden')).toBe('true')
    }
  })
})

describe('the card font', () => {
  test('the pack shows at once; the faces wait for the font, and so does the tear', async () => {
    let settle: () => void = () => undefined
    const fontReady = new Promise<void>((r) => (settle = r))
    const p = pack({ fontReady })
    const faces = () =>
      [...p.root.querySelectorAll<HTMLImageElement>('img[data-k]')].map(
        (im) => im.getAttribute('src') ?? ''
      )
    expect(faces().length).toBeGreaterThan(0)
    expect(faces().every((src) => src.startsWith('data:image/gif'))).toBe(true)
    p.scene.tear()
    await vi.advanceTimersByTimeAsync(3000)
    expect(p.ui().phase).toBe('pack')
    settle()
    await vi.advanceTimersByTimeAsync(0)
    expect(faces().some((src) => src.startsWith('data:image/gif'))).toBe(false)
    await vi.advanceTimersByTimeAsync(5000)
    expect(p.ui().phase).not.toBe('pack')
  })
})

describe('the light on a card opened before the font is in', () => {
  test('its mask waits for the font as the face does, and is made when the font comes', async () => {
    let settle: () => void = () => undefined
    const fontReady = new Promise<void>((r) => (settle = r))
    const p = pack({ start: 'album', fontReady })
    await vi.advanceTimersByTimeAsync(3000)
    p.root.querySelector<HTMLElement>('.thumb[data-i="5"]')?.click()
    expect(p.scene.focused()).toBe(5)
    const mask = () =>
      p.root
        .querySelector<HTMLElement>('[data-wp="focus"] .shine')
        ?.style.getPropertyValue('--etch')
    expect(mask()).toBe('')
    settle()
    await vi.advanceTimersByTimeAsync(0)
    expect(mask()).toContain('url(')
  })

  test('a card closed during the wait gets its mask when it is opened again', async () => {
    let settle: () => void = () => undefined
    const fontReady = new Promise<void>((r) => (settle = r))
    const p = pack({ start: 'album', fontReady })
    await vi.advanceTimersByTimeAsync(3000)
    p.root.querySelector<HTMLElement>('.thumb[data-i="5"]')?.click()
    p.scene.closeFocus()
    settle()
    await vi.advanceTimersByTimeAsync(1000)
    p.root.querySelector<HTMLElement>('.thumb[data-i="4"]')?.click()
    expect(
      p.root
        .querySelector<HTMLElement>('[data-wp="focus"] .shine')
        ?.style.getPropertyValue('--etch')
    ).toContain('url(')
  })
})

describe('an account that has picked', () => {
  test('opens on the album, not on the sealed pack', async () => {
    const p = pack({ start: 'album' })
    await vi.advanceTimersByTimeAsync(3000)
    expect(p.ui().phase).toBe('album')
    expect(p.ui().tear).toBe(false)
  })
})
