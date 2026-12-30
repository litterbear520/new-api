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

*/
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

// a fresh page each time: the font state lives in the modules
async function fresh() {
  vi.resetModules()
  const font = await import('../card-font')
  const builders = await import('../scene/builders.js')
  const { makeReport } = await import('./fixture')
  const card = () => builders.createBuilders(makeReport({})).cardSVG(0)
  return { ...font, card }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// the page's face and the cards' four
const FILES = 4

describe('the cards’ fonts', () => {
  test('once loaded, each card carries its three faces as woff2 data URLs', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new Uint8Array([119, 79, 70, 50])))
    )
    const { cardFontReady, card } = await fresh()
    await cardFontReady()
    const faces = card().match(
      /@font-face\{font-family:(\w+);src:url\(data:font\/woff2;base64,d09GMg==\)/g
    )
    expect(faces?.map((face) => face.split(/[:;]/)[1])).toEqual([
      'LBNum',
      'LBText',
      'LBSong',
    ])
  })

  test('the page’s text and the text measuring get the same bytes as swap FontFaces, one download each', async () => {
    const fetchFont = vi.fn(
      async () => new Response(new Uint8Array([119, 79, 70, 50]))
    )
    vi.stubGlobal('fetch', fetchFont)
    const made: { family: string; desc: FontFaceDescriptors }[] = []
    vi.stubGlobal(
      'FontFace',
      class {
        constructor(family: string, _src: unknown, desc: FontFaceDescriptors) {
          made.push({ family, desc })
        }
        load() {
          return Promise.resolve(this)
        }
      }
    )
    const add = vi.fn()
    Object.defineProperty(document, 'fonts', {
      value: { add },
      configurable: true,
    })
    const { cardFontReady } = await fresh()
    await cardFontReady()
    await cardFontReady()
    expect(fetchFont).toHaveBeenCalledTimes(FILES)
    expect(made).toEqual([
      { family: 'GSFlex', desc: { weight: '400 800', display: 'swap' } },
      { family: 'LBNum', desc: { weight: '600', display: 'swap' } },
      { family: 'LBText', desc: { weight: '500', display: 'swap' } },
      { family: 'LBSong', desc: { weight: '500 900', display: 'swap' } },
    ])
    expect(add).toHaveBeenCalledTimes(FILES)
    Reflect.deleteProperty(document, 'fonts')
  })

  test('a font that fails leaves the system fonts, and the page goes on', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('', { status: 404 }))
    )
    const { cardFontReady, card } = await fresh()
    await cardFontReady()
    expect(card()).not.toContain('@font-face')
  })

  test('one face missing leaves all four out: a card never mixes them with the system’s', async () => {
    let asked = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        asked += 1
        return asked === 3
          ? new Response('', { status: 404 })
          : new Response(new Uint8Array([119, 79, 70, 50]))
      })
    )
    const { cardFontReady, card } = await fresh()
    await cardFontReady()
    expect(card()).not.toContain('@font-face')
  })

  test('a font that comes after the wait is not used: no two cards differ', async () => {
    const arrive: ((r: Response) => void)[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((r) => arrive.push(r)))
    )
    const { cardFontReady, card } = await fresh()
    const wait = cardFontReady()
    await vi.advanceTimersByTimeAsync(2500)
    await wait
    for (const r of arrive) r(new Response(new Uint8Array([1, 2, 3])))
    await vi.runAllTimersAsync()
    expect(card()).not.toContain('@font-face')
  })

  test('nor is it measured with: only the page’s own face is registered after the wait', async () => {
    const arrive: ((r: Response) => void)[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((r) => arrive.push(r)))
    )
    vi.stubGlobal(
      'FontFace',
      class {
        family: string
        constructor(family: string) {
          this.family = family
        }
        load() {
          return Promise.resolve(this)
        }
      }
    )
    const add = vi.fn()
    Object.defineProperty(document, 'fonts', {
      value: { add },
      configurable: true,
    })
    const { cardFontReady } = await fresh()
    const wait = cardFontReady()
    await vi.advanceTimersByTimeAsync(2500)
    await wait
    for (const r of arrive) r(new Response(new Uint8Array([1, 2, 3])))
    await vi.runAllTimersAsync()
    await vi.waitFor(() => expect(add).toHaveBeenCalled())
    expect(add.mock.calls.map(([face]) => face.family)).toEqual(['GSFlex'])
    Reflect.deleteProperty(document, 'fonts')
  })

  test('the route’s early start and the scenes share one download a file, each behind a preload link', async () => {
    const fetchFont = vi.fn(
      async () => new Response(new Uint8Array([119, 79, 70, 50]))
    )
    vi.stubGlobal('fetch', fetchFont)
    document.head.innerHTML = ''
    vi.resetModules()
    // the route starts it, before any scene is loaded
    const { fetchCardFonts } = await import('../font-fetch')
    void fetchCardFonts()
    const { cardFontReady } = await import('../card-font')
    const builders = await import('../scene/builders.js')
    const { makeReport } = await import('./fixture')
    const card = () => builders.createBuilders(makeReport({})).cardSVG(0)
    await cardFontReady()
    expect(fetchFont).toHaveBeenCalledTimes(FILES)
    const links = document.head.querySelectorAll('link[rel="preload"]')
    expect(links).toHaveLength(FILES)
    expect(links[0].getAttribute('as')).toBe('fetch')
    expect(links[0].getAttribute('crossorigin')).toBe('anonymous')
    expect(card()).toContain('src:url(data:font/woff2;base64,d09GMg==)')
  })
})
