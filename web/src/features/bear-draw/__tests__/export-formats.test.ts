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
import { readPsd } from 'ag-psd'
import JSZip from 'jszip'
import { PDFDocument } from 'pdf-lib'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import type { Ctx } from '../lib/canvas/context'
import { DEFAULT_LABELS } from '../lib/canvas/labels'
import { type Drawing, resolve } from '../lib/export/drawing'
import { type FormatId, formatOf } from '../lib/export/formats'
import { exportDrawing } from '../lib/export/run'
import type { Item } from '../types'
import {
  frameItem,
  lineItem,
  picture,
  scene,
  shapeItem,
  textItem,
} from './canvas-fixture'
import { drawnOn, exportCanvas, made, view } from './export-canvas.fixture'

/*
 * Every format, read back with the reader its library has (E-03 to
 * E-10): what a user opening the file finds in it.
 */

vi.mock('../lib/picture-raster', () => ({ drawLook: vi.fn() }))

beforeEach(() => exportCanvas())
afterEach(() => vi.restoreAllMocks())

const NAME = '海报 <春> & "夏"'
const WORDS = 'a < b & "c" \'d\''

const frame = (id: string, x: number, over = {}) =>
  frameItem(id, { x, y: 0, w: 600, h: 400, layoutMode: 'manual', ...over })

/** Two frames with something in each, and a line outside them. */
const items = (): Item[] => [
  frame('f1', 0, { color: '#ffffff', strokeColor: '#cccccc' }),
  picture('p', {
    frameId: 'f1',
    x: 20,
    y: 20,
    w: 200,
    h: 150,
    sized: true,
    natural: { w: 400, h: 300 },
    label: '首图',
  }),
  textItem('t', {
    frameId: 'f1',
    x: 250,
    y: 100,
    w: 300,
    h: 82,
    text: WORDS,
    size: 32,
    font: 'Arial',
    color: '#336699',
    rotation: 30,
  }),
  frame('f2', 1000),
  shapeItem('s', {
    frameId: 'f2',
    x: 1100,
    y: 50,
    shape: 'ellipse',
    color: '#ff0000',
    text: '圆',
  }),
  lineItem('l', { x: 3000, y: 900, w: 300, h: 4 }),
]

function drawing(list: Item[] = items(), selection: string[] = []): Drawing {
  const d = resolve(scene(list), selection, view, NAME)
  if (d === 'empty') throw new Error('empty')
  return d
}

async function encode(id: FormatId, d: Drawing = drawing()): Promise<Blob> {
  return (await formatOf(id).encode())(d)
}

const bytes = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer())

describe('PNG and JPEG (E-03, E-04)', () => {
  test('PNG: the whole drawing in one picture', async () => {
    const blob = await encode('png')
    expect(blob.type).toBe('image/png')
    expect([...(await bytes(blob)).subarray(0, 4)]).toEqual([
      0x89, 0x50, 0x4e, 0x47,
    ])
  })

  test('JPEG: white wherever nothing is drawn', async () => {
    const blob = await encode('jpeg')
    expect(blob.type).toBe('image/jpeg')
    const out = made.find((c) => drawnOn(c).some((s) => s.startsWith('fill')))
    if (!out) throw new Error('nothing drawn')
    expect(drawnOn(out).at(-1)).toMatch(
      /^fillRect 0 0 \d+ \d+ #fff destination-over$/
    )
  })
})

describe('SVG and HTML (E-05, E-06)', () => {
  const read = async (id: 'svg' | 'html') => {
    const text = await (await encode(id)).text()
    const type = id === 'svg' ? 'image/svg+xml' : 'text/html'
    return { text, doc: new DOMParser().parseFromString(text, type) }
  }

  test('SVG: words as text, a line a tspan, escaped; pictures as PNGs inside; turned as on the canvas', async () => {
    const { doc } = await read('svg')
    const svg = doc.documentElement
    expect(svg.tagName).toBe('svg')
    expect([svg.getAttribute('width'), svg.getAttribute('height')]).toEqual([
      '3300',
      '904',
    ])
    const texts = [...doc.querySelectorAll('text')]
    expect(texts.map((t) => t.textContent)).toEqual([WORDS, '圆'])
    expect(texts[0].getAttribute('fill')).toBe('#336699')
    expect(texts[0].getAttribute('font-size')).toBe('32')
    expect(texts[0].querySelectorAll('tspan')).toHaveLength(1)
    expect(texts[0].parentElement?.getAttribute('transform')).toBe(
      'translate(250 100) rotate(30 150 41)'
    )
    const image = doc.querySelector('image')
    expect(image?.getAttribute('href')).toMatch(/^data:image\/png;base64,/)
    expect(
      ['x', 'y', 'width', 'height'].map((k) => image?.getAttribute(k))
    ).toEqual(['20', '20', '200', '150'])
    expect(doc.querySelector('ellipse')?.getAttribute('fill')).toBe('#ff0000')
    // The filled frame and the line are rectangles.
    const fills = [...doc.querySelectorAll('rect')].map((r) =>
      r.getAttribute('fill')
    )
    expect(fills).toContain('#ffffff')
    expect(fills).toContain('#393939')
  })

  test('a text grown past its box (a bigger size): every line inside what the SVG cuts it to, and inside the PNG', async () => {
    const lines = ['First line', 'then the', 'final', 'words']
    const page = { ...view, lines: () => lines, tall: () => 320 }
    const t = textItem('t', {
      w: 260,
      h: 82,
      size: 64,
      text: 'First line then the final words',
    })
    const d = resolve(scene([t]), [], page, NAME)
    if (d === 'empty') throw new Error('empty')
    const text = await (await encode('svg', d)).text()
    const doc = new DOMParser().parseFromString(text, 'image/svg+xml')
    const cut = Number(
      doc.querySelector('clipPath rect')?.getAttribute('height')
    )
    const half = (64 * 1.25) / 2
    const ys = [...doc.querySelectorAll('tspan')].map((n) =>
      Number(n.getAttribute('y'))
    )
    expect(ys).toHaveLength(4)
    for (const y of ys) expect(y + half).toBeLessThanOrEqual(cut)
    expect(Number(doc.documentElement.getAttribute('height'))).toBe(320)
    made.length = 0
    await encode('png', d)
    const png = made.find((c) =>
      drawnOn(c).some((l) => l.startsWith('fillText'))
    )
    if (!png) throw new Error('nothing drawn')
    expect(png.height).toBe(320)
    const drawn = drawnOn(png).filter((l) => l.startsWith('fillText'))
    expect(drawn.map((l) => l.split(' ').slice(1, -3).join(' '))).toEqual(lines)
    // The last line's middle, inside the picture.
    expect(Number(drawn[3].split(' ').at(-2)) + half).toBeLessThanOrEqual(320)
  })

  test('HTML: the SVG in a page of its own, titled with the project’s name', async () => {
    const { text, doc } = await read('html')
    expect(text.startsWith('<!doctype html>')).toBe(true)
    expect(doc.title).toBe(NAME)
    expect(doc.querySelector('body > svg')).not.toBeNull()
    expect(doc.querySelector('text')?.textContent).toBe(WORDS)
  })
})

describe('PDF (E-07)', () => {
  test('a page for each frame and one for the rest, each as big as it', async () => {
    const blob = await encode('pdf')
    expect(blob.type).toBe('application/pdf')
    const doc = await PDFDocument.load(await bytes(blob))
    expect(doc.getPageCount()).toBe(3)
    expect(doc.getPages().map((p) => p.getSize())).toEqual([
      { width: 600, height: 400 },
      { width: 600, height: 400 },
      { width: 300, height: 4 },
    ])
    expect(doc.getTitle()).toBe(NAME)
  })
})

describe('PPTX (E-08, E-09)', () => {
  async function slides(id: 'pptx' | 'pptx-editable') {
    const blob = await encode(id)
    const zip = await JSZip.loadAsync(await bytes(blob))
    const names = Object.keys(zip.files)
      .filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))
      .sort()
    const xml = await Promise.all(names.map((n) => zip.file(n)?.async('text')))
    const pres = (await zip.file('ppt/presentation.xml')?.async('text')) ?? ''
    return { blob, xml: xml.map(String), pres }
  }

  /** The words of a slide's text boxes (a:t), as PowerPoint shows them. */
  const words = (xml: string) =>
    [
      ...new DOMParser()
        .parseFromString(xml, 'application/xml')
        .querySelectorAll('t'),
    ].map((t) => t.textContent)

  const count = (xml: string, tag: string) =>
    xml.split(`<${tag}>`).length - 1 + xml.split(`<${tag} `).length - 1

  test('as pictures: a slide for each page, each one picture; 12 inches wide', async () => {
    const { blob, xml, pres } = await slides('pptx')
    expect(blob.type).toContain('presentationml.presentation')
    expect(xml).toHaveLength(3)
    for (const slide of xml) {
      expect(count(slide, 'p:pic')).toBe(1)
      expect(words(slide)).toEqual([])
    }
    // 12 × 914400 EMU wide, as tall as the first page's shape allows.
    expect(pres).toContain('cx="10972800" cy="7315200"')
  })

  test('editable: words in text boxes, turned; pictures apart; shapes and frames as shapes', async () => {
    const { xml } = await slides('pptx-editable')
    expect(xml).toHaveLength(3)
    const [first, second, third] = xml
    expect(count(first, 'p:pic')).toBe(1)
    expect(words(first)).toEqual([WORDS])
    expect(first).toContain('rot="1800000"')
    expect(first).toContain('typeface="Arial"')
    expect(first).toContain('<a:srgbClr val="336699"')
    expect(first).toContain('prst="rect"')
    expect(second).toContain('prst="ellipse"')
    expect(words(second)).toEqual(['圆'])
    expect(third).toContain('prst="rect"')
    expect(count(third, 'p:pic')).toBe(0)
  })
})

describe('PSD (E-10)', () => {
  const read = async (d?: Drawing) =>
    readPsd(await (await encode('psd', d)).arrayBuffer(), {
      skipLayerImageData: true,
      skipCompositeImageData: true,
      skipThumbnail: true,
    })

  test('a layer for each, named; words stay words with their font, size and colour', async () => {
    // A picture as sharp as its box, and nothing far away: one pixel a unit.
    const list = items().flatMap((it): Item[] => {
      if (it.kind === 'line') return []
      return it.kind === 'image'
        ? [{ ...it, natural: { w: 200, h: 150 } }]
        : [it]
    })
    const psd = await read(drawing(list))
    expect([psd.width, psd.height]).toEqual([1600, 400])
    const layers = psd.children ?? []
    expect(layers.map((l) => l.name)).toEqual(['f1', '首图', WORDS, '圆'])
    expect(layers[1]).toMatchObject({ left: 20, top: 20 })
    const text = layers[2].text
    expect(text?.text).toBe(WORDS)
    expect(text?.style?.font?.name).toBe('ArialMT')
    expect(text?.style?.fontSize).toBe(32)
    expect(text?.style?.fillColor).toEqual({ r: 0x33, g: 0x66, b: 0x99 })
    expect(layers[3].text).toBeUndefined()
  })

  test('words in the lines the canvas shows them in, a line break between two', async () => {
    const page = { ...view, lines: () => ['Hello', 'world', 'today'] }
    const d = resolve(
      scene([textItem('t', { w: 95, h: 110, text: 'Hello world today' })]),
      [],
      page,
      NAME
    )
    if (d === 'empty') throw new Error('empty')
    const text = (await read(d)).children?.[0].text?.text
    expect(text?.split('\n')).toEqual(['Hello', 'world', 'today'])
  })

  test('more than 8 million pixels: everything smaller alike', async () => {
    const big = drawing([
      shapeItem('a', { w: 4000, h: 3000 }),
      shapeItem('b', { x: 4000, w: 1000, h: 3000 }),
    ])
    const psd = await read(big)
    const layers = psd.children ?? []
    const area = (w = 0, h = 0) => w * h
    const pixels =
      area(psd.width, psd.height) +
      layers.reduce(
        (sum, l) =>
          sum +
          area((l.right ?? 0) - (l.left ?? 0), (l.bottom ?? 0) - (l.top ?? 0)),
        0
      )
    expect(pixels).toBeLessThanOrEqual(8_000_000)
    expect(psd.width / psd.height).toBeCloseTo(5000 / 3000, 2)
  })

  test('many thin layers: each rounded up to whole pixels, still 8 million at most', async () => {
    const lines = Array.from({ length: 300 }, (_, i) =>
      lineItem(`l${i}`, { x: 0, y: i * 100, w: 5000, h: 2 })
    )
    const psd = await read(drawing(lines))
    const layers = psd.children ?? []
    expect(layers).toHaveLength(300)
    const pixels =
      psd.width * psd.height +
      layers.reduce(
        (sum, l) =>
          sum +
          ((l.right ?? 0) - (l.left ?? 0)) * ((l.bottom ?? 0) - (l.top ?? 0)),
        0
      )
    expect(pixels).toBeLessThanOrEqual(8_000_000)
  })
})

describe('characters XML 1.0 refuses (E-05 to E-10)', () => {
  // U+000B: what Word and PowerPoint put for a soft line break; U+0001
  // and the like come along in pasted text.
  const odd = (): Item[] => [
    textItem('t', { x: 0, y: 0, w: 300, h: 82, text: 'one\u000Btwo' }),
    shapeItem('s', { x: 400, y: 0, text: 'a\u0001b' }),
  ]
  const oddName = 'p\u000Bq'
  const oddDrawing = () => {
    const d = resolve(scene(odd()), [], view, oddName)
    if (d === 'empty') throw new Error('empty')
    return d
  }
  const parsed = (xml: string, type: DOMParserSupportedType) => {
    const doc = new DOMParser().parseFromString(xml, type)
    return { doc, broken: doc.querySelector('parsererror')?.textContent }
  }

  test.each(['svg', 'html'] as const)(
    '%s: the drawing opens as SVG; the words and the title without them',
    async (id) => {
      const text = await (await encode(id, oddDrawing())).text()
      // The SVG, alone or in the page, is XML.
      const svg = text.slice(
        text.indexOf('<svg'),
        text.lastIndexOf('</svg>') + 6
      )
      const { doc, broken } = parsed(svg, 'image/svg+xml')
      expect(broken).toBeUndefined()
      const lines = [...doc.querySelectorAll('tspan')].map((t) => t.textContent)
      expect(lines).toEqual(['onetwo', 'ab'])
      if (id === 'html') {
        const page = new DOMParser().parseFromString(text, 'text/html')
        expect(page.title).toBe('pq')
      }
    }
  )

  test.each(['pptx', 'pptx-editable'] as const)(
    '%s: every part opens; the title and the words without them',
    async (id) => {
      const zip = await JSZip.loadAsync(
        await bytes(await encode(id, oddDrawing()))
      )
      const parts = Object.keys(zip.files).filter((n) =>
        /\.(xml|rels)$/.test(n)
      )
      const words: string[] = []
      for (const name of parts) {
        const xml = (await zip.file(name)?.async('text')) ?? ''
        const { doc, broken } = parsed(xml, 'application/xml')
        expect([name, broken]).toEqual([name, undefined])
        if (name === 'docProps/core.xml') {
          expect(doc.querySelector('title')?.textContent).toBe('pq')
        }
        if (name.startsWith('ppt/slides/slide')) {
          words.push(
            ...[...doc.querySelectorAll('t')].map((t) => t.textContent ?? '')
          )
        }
      }
      expect(words).toEqual(id === 'pptx' ? [] : ['onetwo', 'ab'])
    }
  )

  test('PSD: layer names and editable words without them', async () => {
    const psd = readPsd(
      await (await encode('psd', oddDrawing())).arrayBuffer(),
      {
        skipLayerImageData: true,
        skipCompositeImageData: true,
        skipThumbnail: true,
      }
    )
    const layers = psd.children ?? []
    expect(layers.map((l) => l.name)).toEqual(['onetwo', 'ab'])
    expect(layers[0].text?.text).toBe('onetwo')
  })

  test('PDF: the title without them', async () => {
    const doc = await PDFDocument.load(
      await bytes(await encode('pdf', oddDrawing()))
    )
    expect(doc.getTitle()).toBe('pq')
  })
})

describe('the font PPTX and PSD name', () => {
  const page = {
    ...view,
    font: '-apple-system, "system-ui", "PingFang SC", sans-serif',
  }
  const fonts = async (font: string, list: Item[]) => {
    const d = resolve(scene(list), [], { ...page, font }, NAME)
    if (d === 'empty') throw new Error('empty')
    const zip = await JSZip.loadAsync(
      await (await encode('pptx-editable', d)).arrayBuffer()
    )
    const slide = (await zip.file('ppt/slides/slide1.xml')?.async('text')) ?? ''
    const psd = readPsd(await (await encode('psd', d)).arrayBuffer(), {
      skipLayerImageData: true,
      skipCompositeImageData: true,
      skipThumbnail: true,
    })
    return {
      pptx: [...slide.matchAll(/<a:latin typeface="([^"]*)"/g)].map(
        (m) => m[1]
      ),
      psd: (psd.children ?? []).flatMap((l) => l.text?.style?.font?.name ?? []),
    }
  }

  test('the page’s font: its first real font, not the browser’s system names; one chosen: that one', async () => {
    const list = [
      textItem('t'),
      textItem('u', { x: 400, font: 'Georgia' }),
      shapeItem('s', { x: 800, text: '圆' }),
    ]
    expect(await fonts(page.font, list)).toEqual({
      pptx: ['PingFang SC', 'Georgia', 'PingFang SC'],
      psd: ['PingFangSC-Regular', 'Georgia'],
    })
  })

  test('a page font of system names only: Arial', async () => {
    expect(
      await fonts('system-ui, -apple-system, sans-serif', [textItem('t')])
    ).toEqual({ pptx: ['Arial'], psd: ['ArialMT'] })
  })
})

describe('exportDrawing', () => {
  /** What exportDrawing reads of the canvas. */
  const canvasOf = (list: Item[]) =>
    ({
      scene: scene(list),
      L: DEFAULT_LABELS,
      d: { el: document.body },
      objs: new Map(),
      nodes: new Map(list.map((it) => [it.id, { it, full: null }])),
      o: {
        loadFile: async (it: Item) =>
          it.kind === 'image' && it.img ? `blob:${it.img.id}` : null,
      },
    }) as unknown as Ctx

  test('a file named after the project, in the format asked for; nothing visible: empty', async () => {
    const c = canvasOf(items())
    const out = await exportDrawing(
      c,
      c.scene,
      [],
      'pptx-editable',
      'a/b: 海报'
    )
    if (out === 'empty') throw new Error('empty')
    expect(out.fileName).toBe('a b 海报.pptx')
    expect(out.blob.type).toContain('presentationml')
    const jpeg = await exportDrawing(c, c.scene, ['l'], 'jpeg', '')
    if (jpeg === 'empty') throw new Error('empty')
    expect(jpeg.fileName).toBe('小熊画图.jpg')
    expect(await exportDrawing(canvasOf([]), scene([]), [], 'png', 'x')).toBe(
      'empty'
    )
  })
})
