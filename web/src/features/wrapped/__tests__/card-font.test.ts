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

interface Builders {
  CARDS: unknown[]
  cardSVG: (i: number, mode: string) => string
}

// a fresh page each time: the font state lives in the modules
async function fresh() {
  vi.resetModules()
  const font = await import('../card-font')
  const builders = await import('../scene/builders.js')
  const { makeReport } = await import('./fixture')
  const card = () =>
    (builders.createBuilders(makeReport({})) as Builders).cardSVG(0, 'full')
  return { ...font, card }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the cards’ font', () => {
  test('once loaded, each card carries it as a woff2 data URL', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(new Uint8Array([119, 79, 70, 50])))
    )
    const { cardFontReady, card } = await fresh()
    await cardFontReady()
    expect(card()).toContain('src:url(data:font/woff2;base64,d09GMg==)')
  })

  test('the page’s text gets the same bytes as a swap FontFace, one download', async () => {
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
    expect(fetchFont).toHaveBeenCalledTimes(1)
    expect(made).toEqual([
      { family: 'GSFlex', desc: { weight: '400 800', display: 'swap' } },
    ])
    expect(add).toHaveBeenCalledTimes(1)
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

  test('a font that comes after the wait is not used: no two cards differ', async () => {
    let arrive: (r: Response) => void = () => undefined
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((r) => (arrive = r)))
    )
    const { cardFontReady, card } = await fresh()
    const wait = cardFontReady()
    await vi.advanceTimersByTimeAsync(2500)
    await wait
    arrive(new Response(new Uint8Array([1, 2, 3])))
    await vi.runAllTimersAsync()
    expect(card()).not.toContain('@font-face')
  })

  test('the route’s early start and the scenes share one download, behind a preload link', async () => {
    const fetchFont = vi.fn(
      async () => new Response(new Uint8Array([119, 79, 70, 50]))
    )
    vi.stubGlobal('fetch', fetchFont)
    document.head.innerHTML = ''
    vi.resetModules()
    // the route starts it, before any scene is loaded
    const { fetchCardFont } = await import('../font-fetch')
    void fetchCardFont()
    const { cardFontReady } = await import('../card-font')
    const builders = await import('../scene/builders.js')
    const { makeReport } = await import('./fixture')
    const card = () =>
      (builders.createBuilders(makeReport({})) as Builders).cardSVG(0, 'full')
    await cardFontReady()
    expect(fetchFont).toHaveBeenCalledTimes(1)
    const links = document.head.querySelectorAll('link[rel="preload"]')
    expect(links).toHaveLength(1)
    expect(links[0].getAttribute('as')).toBe('fetch')
    expect(links[0].getAttribute('crossorigin')).toBe('anonymous')
    expect(card()).toContain('src:url(data:font/woff2;base64,d09GMg==)')
  })
})
