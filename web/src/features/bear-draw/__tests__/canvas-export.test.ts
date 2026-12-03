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
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

import JSZip from 'jszip'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import {
  openSaveSheet,
  shownPictures,
} from '../components/canvas/save-sheet-state'
import type { CanvasApi } from '../lib/canvas/types'
import { packSet, pictureBlob } from '../lib/export'
import { exportDrawing, LoadFailed } from '../lib/export/run'
import { drawLook } from '../lib/picture-raster'
import { setHidden } from '../lib/scene/ops'
import type { ImageItem, Message } from '../types'
import {
  cleanUp,
  frameItem,
  groupItem,
  picture,
  scene,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'
import {
  closePages,
  key,
  menuOf,
  openPage,
  pick,
  project,
  shown,
} from './canvas-page.fixture'
import { control, press, settle, showing } from './canvas-picture-bar.fixture'
import { drawnOn, exportCanvas, made } from './export-canvas.fixture'

/*
 * 导出 on the canvas (E-01, E-02, E-12, C-49, C-56): 导出 PNG and ⌘E make
 * a PNG at once; 更多导出格式 and every bar's and menu's 导出所选 open one
 * dialog (文件格式, 导出, how it went), for the selection, else the
 * canvas. A set shown in it adds 套图打包. One export runs at a time, and
 * the dialog shows it however often it opens; answers that come after
 * another project opened are dropped. 对比 shows the pictures as they look.
 */

vi.mock('sonner', () => ({ toast: vi.fn() }))
vi.mock('@/features/draw/lib/images', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/images')>()),
  cachedImageUrl: (id: string, variant: string) => `blob:${id}-${variant}`,
  loadImageUrl: async (id: string, variant: string) => `blob:${id}-${variant}`,
  // A stored picture's file: its id, as a JPEG.
  fullImageBlob: async (id: string) => new Blob([id], { type: 'image/jpeg' }),
}))
vi.mock('../lib/picture-raster', async (original) => ({
  ...(await original<typeof import('../lib/picture-raster')>()),
  drawLook: vi.fn(),
}))
vi.mock('../lib/export/run', async (original) => {
  const real = await original<typeof import('../lib/export/run')>()
  return { ...real, exportDrawing: vi.fn(real.exportDrawing) }
})
vi.mock('../lib/export', async (original) => ({
  ...(await original<typeof import('../lib/export')>()),
  packSet: vi.fn(),
  pictureBlob: vi.fn(),
}))

/** The files downloaded: name and type. */
const downloads: Array<{ name: string; type: string }> = []
/** The files downloaded, by name. */
const saved = new Map<string, Blob>()
/** The object URLs made, and their blobs. */
const blobs = new Map<string, Blob>()

beforeEach(async () => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
  exportCanvas()
  const real =
    await vi.importActual<typeof import('../lib/export/run')>(
      '../lib/export/run'
    )
  vi.mocked(exportDrawing).mockReset()
  vi.mocked(exportDrawing).mockImplementation(real.exportDrawing)
  downloads.length = 0
  saved.clear()
  blobs.clear()
  URL.createObjectURL = vi.fn((b: Blob) => {
    const url = `blob:made-${blobs.size + 1}`
    blobs.set(url, b)
    return url
  }) as typeof URL.createObjectURL
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement
  ) {
    if (!this.download) return
    const blob = blobs.get(this.getAttribute('href') ?? '')
    downloads.push({ name: this.download, type: blob?.type ?? '' })
    if (blob) saved.set(this.download, blob)
  })
})
afterEach(() => {
  cleanUp()
  closePages()
  openSaveSheet([])
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

/** The 导出 dialog, called 导出所选 when something is selected. */
const dialogOf = (cv: CanvasApi) =>
  cv.el.querySelector<HTMLElement>('[role="dialog"][aria-label^="Export"]')

/** The 导出 dialog once its code has loaded. */
async function opened(cv: CanvasApi): Promise<HTMLElement> {
  await vi.waitFor(() => expect(dialogOf(cv)).not.toBeNull())
  const dlg = dialogOf(cv)
  if (!dlg) throw new Error('no dialog')
  return dlg
}

/** The dialog's 文件格式, found by its label. */
function formatBox(dlg: HTMLElement): HTMLSelectElement {
  const label = [...dlg.querySelectorAll('label')].find((l) =>
    l.textContent?.startsWith('File format')
  )
  const box = label?.querySelector('select')
  if (!box) throw new Error('no 文件格式')
  return box
}

const formats = (dlg: HTMLElement) =>
  [...formatBox(dlg).options].map((o) => o.textContent)

function exportButton(dlg: HTMLElement): HTMLButtonElement {
  const b = [...dlg.querySelectorAll('button')].find(
    (x) => x.textContent === 'Export'
  )
  if (!b) throw new Error('no 导出')
  return b
}

const statusOf = (dlg: HTMLElement) =>
  dlg.querySelector('[role="status"]')?.textContent ?? ''

/** The status line says something went wrong (the page's error colour). */
const statusIsError = (dlg: HTMLElement) =>
  !!dlg.querySelector('[role="status"]')?.classList.contains('is-error')

/** The note under the list ('' when the format has none). */
const noteOf = (dlg: HTMLElement) =>
  dlg.querySelector('.bd-cv-export-note')?.textContent ?? ''

const titleOf = (dlg: HTMLElement) => dlg.querySelector('h2')?.textContent

const toastOf = (cv: CanvasApi) =>
  cv.el.querySelector('.bd-cv-toast')?.textContent

const NOTHING =
  'Nothing to export. Hidden objects, and pictures not finished or failed, are left out.'

function choose(dlg: HTMLElement, name: string) {
  const box = formatBox(dlg)
  const option = [...box.options].find((o) => o.textContent === name)
  if (!option) throw new Error(`no format ${name}`)
  box.value = option.value
  box.dispatchEvent(new Event('change', { bubbles: true }))
}

const barButton = (cv: CanvasApi, ui: string) => {
  const b = cv.el.querySelector<HTMLButtonElement>(`[data-ui="${ui}"]`)
  if (!b) throw new Error(`no ${ui}`)
  return b
}

const ALL_FORMATS = [
  'PNG',
  'JPEG',
  'SVG',
  'HTML (web page)',
  'PDF',
  'PPTX (page images)',
  'PPTX (editable text)',
  'PSD (layers)',
]

function later<T>() {
  let resolve: (v: T) => void = () => {}
  let reject: (e: unknown) => void = () => {}
  const promise = new Promise<T>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { promise, resolve, reject }
}

/** The words drawn into the exported pictures. */
const wordsDrawn = () =>
  made
    .flatMap(drawnOn)
    .filter((l) => l.startsWith('fillText '))
    .map((l) => l.split(' ')[1])

const ITEMS = [
  picture('a', { w: 200, h: 200, natural: { w: 200, h: 200 } }),
  picture('b', { x: 300, w: 200, h: 200, natural: { w: 200, h: 200 } }),
  textItem('t', { y: 400 }),
  groupItem('g'),
  shapeItem('m1', { frameId: 'g', x: 600, y: 400 }),
  shapeItem('m2', { frameId: 'g', x: 900, y: 400 }),
  frameItem('set', { y: 1000 }),
  picture('p', { frameId: 'set', y: 1000 }),
]

const everything = () => showScene(scene(ITEMS), { size: [2000, 1600] })

describe('where 导出 opens', () => {
  test('更多导出格式: the dialog with every format, the focus in it, Esc closes it and the focus goes back', async () => {
    const v = showScene(scene([textItem('t')]))
    const more = barButton(v.cv, 'export-more')
    expect(more.getAttribute('aria-haspopup')).toBe('dialog')
    more.click()
    const dlg = await opened(v.cv)
    expect(dlg.getAttribute('aria-modal')).toBe('true')
    expect(formats(dlg)).toEqual(ALL_FORMATS)
    expect(document.activeElement).toBe(formatBox(dlg))
    expect(statusOf(dlg)).toBe('')
    press('Escape')
    expect(dialogOf(v.cv)).toBeNull()
    expect(document.activeElement).toBe(more)
  })

  test('the title: 导出 with nothing selected, 导出所选 with a selection', async () => {
    const v = everything()
    barButton(v.cv, 'export-more').click()
    expect(titleOf(await opened(v.cv))).toBe('Export')
    press('Escape')
    await showing(v.cv, ['a', 't'])
    control(v.cv, 'Export selection').click()
    const dlg = await opened(v.cv)
    expect(titleOf(dlg)).toBe('Export selection')
    expect(dlg.getAttribute('aria-label')).toBe('Export selection')
    expect(exportButton(dlg).textContent).toBe('Export')
  })

  test('a note under the list for JPEG, the paged formats and 套图打包 only', async () => {
    const v = showScene(scene(ITEMS), { latestSet: () => 'set' })
    const notes = async (ids: string[]) => {
      v.cv.select(ids)
      barButton(v.cv, 'export-more').click()
      const dlg = await opened(v.cv)
      const out = [...formatBox(dlg).options].map((o) => {
        choose(dlg, o.textContent ?? '')
        return [o.value, noteOf(dlg)]
      })
      press('Escape')
      return Object.fromEntries(out)
    }
    const pages =
      'One page for each frame; what is outside the frames goes on the last page'
    expect(await notes([])).toEqual({
      png: '',
      jpeg: 'Transparent areas are filled with white',
      svg: '',
      html: '',
      pdf: pages,
      pptx: pages,
      'pptx-editable': pages,
      psd: '',
      'set-zip': 'Packs the latest set at its delivery sizes',
    })
    expect((await notes(['set']))['set-zip']).toBe(
      'Packs the selected sets at their delivery sizes'
    )
  })

  test.each([
    ['one picture', ['a']],
    ['several', ['a', 't']],
    ['a group', ['g']],
    ['a text', ['t']],
    ['a frame', ['set']],
  ])(
    '导出所选 on the bar of %s opens the same dialog; 关闭 gives the focus back',
    async (_what, ids) => {
      const v = everything()
      await showing(v.cv, ids)
      const button = control(v.cv, 'Export selection')
      button.focus()
      button.click()
      const dlg = await opened(v.cv)
      expect(formats(dlg).slice(0, 8)).toEqual(ALL_FORMATS)
      const close = dlg.querySelector<HTMLButtonElement>(
        'button[aria-label="Close"]'
      )
      close?.click()
      expect(dialogOf(v.cv)).toBeNull()
      expect(document.activeElement).toBe(control(v.cv, 'Export selection'))
    }
  )

  test.each([
    ['several', ['a', 't'], 'Export selection'],
    ['one picture', ['a'], ''],
    ['a group', ['g'], ''],
    ['a text', ['t'], ''],
    ['a frame', ['set'], ''],
  ])(
    '导出所选 on the bar of %s: named only for several, an icon on the others',
    async (_what, ids, words) => {
      const v = everything()
      await showing(v.cv, ids)
      expect(control(v.cv, 'Export selection').textContent).toBe(words)
    }
  )

  test('导出所选 in the right-click menu', async () => {
    const v = everything()
    menuOf(v.cv, shown(v.cv, 't'))
    pick(v.cv, 'Export selection')
    await opened(v.cv)
  })

  test('while only looking (a failed save) 导出 still works', async () => {
    const v = showScene(scene([textItem('t')]), { readOnly: true })
    barButton(v.cv, 'export-more').click()
    const dlg = await opened(v.cv)
    choose(dlg, 'PNG')
    exportButton(dlg).click()
    await vi.waitFor(() => expect(downloads).toHaveLength(1))
    expect(downloads[0]).toEqual({ name: '小熊画图.png', type: 'image/png' })
  })
})

/** The chat drew the set `groupId` (its message `id`). */
const drew = (id: string, groupId: string): Message => ({
  id,
  role: 'agent',
  mode: 'agent',
  parts: [{ id: `${id}-p`, type: 'progress', groupId, items: [] }],
  status: 'done',
  startedAt: 1,
  cost: 0,
})

describe('套图打包 in the list', () => {
  test('with a set in what is exported; with nothing selected, the page’s latest set', async () => {
    let latest: string | null = 'set'
    const v = showScene(scene(ITEMS), { latestSet: () => latest })
    const list = async (ids: string[]) => {
      v.cv.select(ids)
      barButton(v.cv, 'export-more').click()
      const dlg = await opened(v.cv)
      const out = formats(dlg)
      press('Escape')
      return out
    }
    expect(await list([])).toEqual([...ALL_FORMATS, 'Set pack (ZIP)'])
    expect(await list(['t'])).toEqual(ALL_FORMATS)
    expect(await list(['set', 't'])).toEqual([...ALL_FORMATS, 'Set pack (ZIP)'])
    // A picture of the set is not the set.
    expect(await list(['p'])).toEqual(ALL_FORMATS)
    latest = null
    expect(await list([])).toEqual(ALL_FORMATS)
  })

  test('with nothing selected it packs the set the chat drew last, also when an older one is on top', async () => {
    vi.mocked(packSet).mockImplementation(async (_scene, id) => ({
      file: new Blob(['zip'], { type: 'application/zip' }),
      name: `${id}.zip`,
      count: 2,
    }))
    const p = {
      ...project(
        'p1',
        scene([
          frameItem('new'),
          picture('b', { frameId: 'new' }),
          frameItem('old', { y: 2000 }),
          picture('a', { frameId: 'old', y: 2000 }),
        ])
      ),
      messages: [drew('m1', 'old'), drew('m2', 'new')],
    }
    const { cv } = openPage([p])
    barButton(cv, 'export-more').click()
    const dlg = await opened(cv)
    choose(dlg, 'Set pack (ZIP)')
    exportButton(dlg).click()
    await vi.waitFor(() => expect(downloads).toHaveLength(1))
    expect(downloads[0]).toEqual({ name: 'new.zip', type: 'application/zip' })
    expect(dialogOf(cv)).toBeNull()
  })

  test('hidden sets and hidden pictures are not offered: a selected set with only hidden pictures, a hidden latest set', async () => {
    const v = showScene(
      setHidden(
        scene([
          frameItem('set'),
          picture('p', { frameId: 'set' }),
          frameItem('gone', { y: 2000 }),
          picture('q', { frameId: 'gone', y: 2000 }),
        ]),
        ['p', 'gone'],
        true
      ),
      { latestSet: () => 'gone' }
    )
    const list = async (ids: string[]) => {
      v.cv.select(ids)
      barButton(v.cv, 'export-more').click()
      const dlg = await opened(v.cv)
      const out = formats(dlg)
      press('Escape')
      return out
    }
    expect(await list(['set'])).toEqual(ALL_FORMATS)
    expect(await list([])).toEqual(ALL_FORMATS)
  })

  test('with nothing selected it packs the latest set still shown, not a newer hidden one', async () => {
    vi.mocked(packSet).mockImplementation(async (_scene, id) => ({
      file: new Blob(['zip'], { type: 'application/zip' }),
      name: `${id}.zip`,
      count: 1,
    }))
    const p = {
      ...project(
        'p1',
        setHidden(
          scene([
            frameItem('old'),
            picture('a', { frameId: 'old' }),
            frameItem('new', { y: 2000 }),
            picture('b', { frameId: 'new', y: 2000 }),
            frameItem('half', { y: 4000 }),
            picture('c', { frameId: 'half', y: 4000 }),
          ]),
          ['new', 'c'],
          true
        )
      ),
      messages: [drew('m1', 'old'), drew('m2', 'new'), drew('m3', 'half')],
    }
    const { cv } = openPage([p])
    barButton(cv, 'export-more').click()
    const dlg = await opened(cv)
    choose(dlg, 'Set pack (ZIP)')
    exportButton(dlg).click()
    await vi.waitFor(() => expect(downloads).toHaveLength(1))
    expect(downloads[0]).toEqual({ name: 'old.zip', type: 'application/zip' })
  })

  test('two sets selected: one download, a ZIP with a folder for each named as its own ZIP, the same name numbered', async () => {
    const v = showScene(
      scene([
        frameItem('a', { title: 'Spring' }),
        picture('pa', { frameId: 'a' }),
        picture('pa2', { frameId: 'a', x: 900 }),
        frameItem('b', { title: 'Spring', y: 2000 }),
        picture('pb', { frameId: 'b', y: 2000 }),
      ])
    )
    v.cv.select(['a', 'b'])
    barButton(v.cv, 'export-more').click()
    const dlg = await opened(v.cv)
    choose(dlg, 'Set pack (ZIP)')
    expect(noteOf(dlg)).toBe('Packs the selected sets at their delivery sizes')
    exportButton(dlg).click()
    await vi.waitFor(() => expect(dialogOf(v.cv)).toBeNull())
    expect(downloads).toEqual([
      { name: '小熊画图.zip', type: 'application/zip' },
    ])
    const file = saved.get('小熊画图.zip')
    if (!file) throw new Error('no ZIP')
    const zip = await JSZip.loadAsync(await file.arrayBuffer())
    const inside = Object.keys(zip.files).filter((n) => !zip.files[n].dir)
    expect(inside.sort()).toEqual([
      'Spring-2/Spring-1-pb-800x800.jpg',
      'Spring/Spring-1-pa-800x800.jpg',
      'Spring/Spring-2-pa2-800x800.jpg',
    ])
    expect(
      await zip.file('Spring-2/Spring-1-pb-800x800.jpg')?.async('text')
    ).toBe('img-pb')
  })
})

describe('while the dialog is open', () => {
  test('the first picture finished turns 导出 on', async () => {
    const v = showScene(
      scene([
        frameItem('f'),
        picture('p', { frameId: 'f', status: 'pending', img: undefined }),
      ])
    )
    barButton(v.cv, 'export-more').click()
    const dlg = await opened(v.cv)
    expect(exportButton(dlg).disabled).toBe(true)
    expect(statusOf(dlg)).toBe(NOTHING)
    v.set(scene([frameItem('f'), picture('p', { frameId: 'f' })]))
    expect(exportButton(dlg).disabled).toBe(false)
    expect(statusOf(dlg)).toBe('')
  })

  test('a set finished: 套图打包 comes into the list; pressed, it packs the latest set then, not the one when the dialog opened', async () => {
    vi.mocked(packSet).mockImplementation(async (_s, id) => ({
      file: new Blob(['x'], { type: 'image/png' }),
      name: `${id}.png`,
      count: 1,
    }))
    let latest: string | null = null
    const v = showScene(scene([textItem('t', { y: 3000 })]), {
      latestSet: () => latest,
    })
    barButton(v.cv, 'export-more').click()
    const dlg = await opened(v.cv)
    expect(formats(dlg)).toEqual(ALL_FORMATS)
    const old = [frameItem('old'), picture('a', { frameId: 'old' })]
    latest = 'old'
    v.set(scene([textItem('t', { y: 3000 }), ...old]))
    expect(formats(dlg)).toEqual([...ALL_FORMATS, 'Set pack (ZIP)'])
    choose(dlg, 'Set pack (ZIP)')
    latest = 'new'
    v.set(
      scene([
        textItem('t', { y: 3000 }),
        ...old,
        frameItem('new', { y: 1000 }),
        picture('b', { frameId: 'new', y: 1000 }),
      ])
    )
    exportButton(dlg).click()
    await vi.waitFor(() => expect(downloads).toHaveLength(1))
    expect(downloads[0].name).toBe('new.png')
  })
})

describe('exporting', () => {
  test('导出: 正在导出… with the button off, then the file, and the dialog closes', async () => {
    const v = showScene(scene([textItem('t')]))
    const file = later<Awaited<ReturnType<typeof exportDrawing>>>()
    vi.mocked(exportDrawing).mockImplementationOnce(() => file.promise)
    const more = barButton(v.cv, 'export-more')
    more.click()
    const dlg = await opened(v.cv)
    choose(dlg, 'PDF')
    exportButton(dlg).focus()
    exportButton(dlg).click()
    expect(statusOf(dlg)).toBe('Exporting…')
    expect(exportButton(dlg).disabled).toBe(true)
    // The focus stays in the dialog, where Esc closes it.
    expect(document.activeElement).toBe(formatBox(dlg))
    file.resolve({
      blob: new Blob(['%PDF'], { type: 'application/pdf' }),
      fileName: 'p.pdf',
      w: 260,
      h: 82,
    })
    await vi.waitFor(() => expect(dialogOf(v.cv)).toBeNull())
    expect(downloads).toEqual([{ name: 'p.pdf', type: 'application/pdf' }])
    expect(document.activeElement).toBe(more)
  })

  test('a failure says why in the error colour; the dialog stays and 导出 tries again', async () => {
    const v = showScene(scene([textItem('t')]))
    const offline = later<Awaited<ReturnType<typeof exportDrawing>>>()
    vi.mocked(exportDrawing)
      .mockImplementationOnce(() => offline.promise)
      .mockRejectedValueOnce(new Error('No file'))
    barButton(v.cv, 'export-more').click()
    const dlg = await opened(v.cv)
    exportButton(dlg).click()
    expect(statusOf(dlg)).toBe('Exporting…')
    expect(statusIsError(dlg)).toBe(false)
    offline.reject(new LoadFailed(new Error('offline')))
    await vi.waitFor(() =>
      expect(statusOf(dlg)).toBe(
        'This format did not load. Check the network and try again.'
      )
    )
    expect(statusIsError(dlg)).toBe(true)
    expect(exportButton(dlg).disabled).toBe(false)
    exportButton(dlg).click()
    await vi.waitFor(() =>
      expect(statusOf(dlg)).toBe(
        'Export failed. A picture may not have loaded. Try again.'
      )
    )
    expect(downloads).toEqual([])
    choose(dlg, 'PNG')
    exportButton(dlg).click()
    await vi.waitFor(() => expect(downloads).toHaveLength(1))
    expect(downloads[0].type).toBe('image/png')
    expect(dialogOf(v.cv)).toBeNull()
  })

  test('nothing to export when it opens: it says why at once and 导出 is off', async () => {
    const v = showScene(
      setHidden(
        scene([textItem('t'), picture('p', { x: 400 })]),
        ['t', 'p'],
        true
      )
    )
    barButton(v.cv, 'export-more').click()
    const dlg = await opened(v.cv)
    expect(statusOf(dlg)).toBe(NOTHING)
    expect(statusIsError(dlg)).toBe(true)
    expect(exportButton(dlg).disabled).toBe(true)
    exportButton(dlg).click()
    await settle()
    expect(exportDrawing).not.toHaveBeenCalled()
    expect(downloads).toEqual([])
  })

  test('nothing to export is checked again when another format is picked: 导出 comes on once there is something', async () => {
    const hidden = setHidden(scene([textItem('t')]), ['t'], true)
    const v = showScene(hidden)
    barButton(v.cv, 'export-more').click()
    const dlg = await opened(v.cv)
    expect(exportButton(dlg).disabled).toBe(true)
    v.set(setHidden(hidden, ['t'], false))
    choose(dlg, 'SVG')
    expect(exportButton(dlg).disabled).toBe(false)
    expect(statusOf(dlg)).toBe('')
    expect(statusIsError(dlg)).toBe(false)
  })

  test('something hidden after the dialog opened: 导出 says why and downloads nothing', async () => {
    const v = showScene(scene([textItem('t')]))
    barButton(v.cv, 'export-more').click()
    const dlg = await opened(v.cv)
    v.set(setHidden(scene([textItem('t')]), ['t'], true))
    exportButton(dlg).click()
    await vi.waitFor(() => expect(statusOf(dlg)).toBe(NOTHING))
    expect(dialogOf(v.cv)).toBe(dlg)
    expect(downloads).toEqual([])
  })

  test('⌘E and 导出 PNG download the PNG of the canvas, or of the selection, named after the project', async () => {
    const { cv } = openPage([
      project('海报', scene([textItem('a'), textItem('b', { x: 400 })])),
    ])
    cv.el.focus()
    expect(key('e', { metaKey: true }).defaultPrevented).toBe(true)
    await vi.waitFor(() => expect(downloads).toHaveLength(1))
    expect(downloads[0]).toEqual({ name: '海报.png', type: 'image/png' })
    expect(wordsDrawn().sort()).toEqual(['a', 'b'])
    made.length = 0
    cv.select(['a'])
    barButton(cv, 'export-png').click()
    await vi.waitFor(() => expect(downloads).toHaveLength(2))
    expect(wordsDrawn()).toEqual(['a'])
  })

  test('导出 PNG done: the toast says the whole canvas, or the selection, went out', async () => {
    const v = showScene(scene([textItem('a'), textItem('b', { x: 400 })]))
    barButton(v.cv, 'export-png').click()
    await vi.waitFor(() => expect(downloads).toHaveLength(1))
    await vi.waitFor(() =>
      expect(toastOf(v.cv)).toBe('Exported the whole canvas')
    )
    v.cv.select(['a'])
    v.cv.el.focus()
    key('e', { metaKey: true })
    await vi.waitFor(() => expect(downloads).toHaveLength(2))
    await vi.waitFor(() => expect(toastOf(v.cv)).toBe('Exported the selection'))
  })

  test('导出 PNG’s tip has its keys', () => {
    const v = showScene(scene([]))
    expect(barButton(v.cv, 'export-png').title).toMatch(
      /^Export PNG \((⌘E|Ctrl\+E)\)$/
    )
    expect(barButton(v.cv, 'export-png').getAttribute('aria-label')).toBe(
      'Export PNG'
    )
  })

  test('导出 PNG with nothing to export says why', async () => {
    const v = showScene(scene([]))
    barButton(v.cv, 'export-png').click()
    await vi.waitFor(() => expect(toastOf(v.cv)).toBe(NOTHING))
    expect(downloads).toEqual([])
  })

  test('one export at a time: ⌘E again while one runs makes no second file', async () => {
    const v = showScene(scene([textItem('t')]))
    const file = later<Awaited<ReturnType<typeof exportDrawing>>>()
    vi.mocked(exportDrawing).mockImplementationOnce(() => file.promise)
    v.cv.el.focus()
    key('e', { metaKey: true })
    await vi.waitFor(() => expect(exportDrawing).toHaveBeenCalledTimes(1))
    key('e', { metaKey: true })
    await settle()
    file.resolve({
      blob: new Blob(['png'], { type: 'image/png' }),
      fileName: 'x.png',
      w: 260,
      h: 82,
    })
    await vi.waitFor(() => expect(downloads).toHaveLength(1))
    await settle()
    expect(downloads).toHaveLength(1)
  })
})

describe('what goes out is settled when it is asked for', () => {
  test('导出 PNG: the canvas and the selection when it was pressed, also when they change while its code loads', async () => {
    const v = showScene(scene([textItem('a'), textItem('b', { x: 400 })]))
    barButton(v.cv, 'export-png').click()
    v.set(
      scene([
        textItem('a'),
        textItem('b', { x: 400 }),
        textItem('c', { x: 800 }),
      ])
    )
    v.cv.select(['a'])
    await vi.waitFor(() => expect(downloads).toHaveLength(1))
    expect(wordsDrawn().sort()).toEqual(['a', 'b'])
    await vi.waitFor(() =>
      expect(toastOf(v.cv)).toBe('Exported the whole canvas')
    )
  })

  test('the dialog: for what was selected when it was asked for', async () => {
    const v = showScene(scene([textItem('a'), textItem('b', { x: 400 })]))
    v.cv.select(['a'])
    barButton(v.cv, 'export-more').click()
    v.cv.select([])
    const dlg = await opened(v.cv)
    expect(titleOf(dlg)).toBe('Export selection')
    choose(dlg, 'PNG')
    exportButton(dlg).click()
    await vi.waitFor(() => expect(downloads).toHaveLength(1))
    expect(wordsDrawn()).toEqual(['a'])
  })
})

describe('in WeChat and QQ, which ignore downloads', () => {
  test.each([
    ['WeChat', 'Mozilla/5.0 (iPhone) MicroMessenger/8.0.50'],
    ['QQ', 'Mozilla/5.0 (Linux; Android 14) QQ/9.0.95'],
  ])(
    '%s: 导出 PNG puts the picture in the long-press sheet and says nothing of a download',
    async (_app, ua) => {
      vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua)
      const v = showScene(scene([textItem('a'), textItem('b', { x: 400 })]))
      barButton(v.cv, 'export-png').click()
      await vi.waitFor(() => expect(shownPictures()).toHaveLength(1))
      const [shown] = shownPictures()
      expect(shown.label).toBe('小熊画图')
      expect((await shown.read())?.type).toBe('image/png')
      expect(downloads).toEqual([])
      await settle()
      const toast = v.cv.el.querySelector('.bd-cv-toast')
      expect(toast?.classList.contains('is-on')).toBe(false)
    }
  )
})

describe('late answers', () => {
  const pending = () => {
    const file = later<Awaited<ReturnType<typeof exportDrawing>>>()
    vi.mocked(exportDrawing).mockImplementationOnce(() => file.promise)
    return () =>
      file.resolve({
        blob: new Blob(['png'], { type: 'image/png' }),
        fileName: 'late.png',
        w: 260,
        h: 82,
      })
  }

  test('the dialog closed and opened again while it runs: 正在导出… with the button off, then the file, and 导出 works again', async () => {
    const v = showScene(scene([textItem('t')]))
    const answer = pending()
    const more = barButton(v.cv, 'export-more')
    more.click()
    exportButton(await opened(v.cv)).click()
    press('Escape')
    expect(toastOf(v.cv)).toBe(
      'Still exporting; the file downloads when it is done'
    )
    more.click()
    const again = await opened(v.cv)
    expect(statusOf(again)).toBe('Exporting…')
    expect(exportButton(again).disabled).toBe(true)
    exportButton(again).click()
    answer()
    await vi.waitFor(() => expect(statusOf(again)).toBe(''))
    expect(exportButton(again).disabled).toBe(false)
    expect(downloads).toEqual([{ name: 'late.png', type: 'image/png' }])
    expect(exportDrawing).toHaveBeenCalledTimes(1)
    exportButton(again).click()
    await vi.waitFor(() => expect(downloads).toHaveLength(2))
    expect(dialogOf(v.cv)).toBeNull()
  })

  test('another project opened while ⌘E runs: its 导出 is not held up, and the late file never comes', async () => {
    const v = showScene(scene([textItem('t')]))
    const answer = pending()
    v.cv.el.focus()
    key('e', { metaKey: true })
    await vi.waitFor(() => expect(exportDrawing).toHaveBeenCalledTimes(1))
    v.cv.reset(scene([textItem('other')]), null)
    barButton(v.cv, 'export-more').click()
    const dlg = await opened(v.cv)
    expect(statusOf(dlg)).toBe('')
    expect(exportButton(dlg).disabled).toBe(false)
    exportButton(dlg).click()
    await vi.waitFor(() => expect(dialogOf(v.cv)).toBeNull())
    expect(downloads).toEqual([{ name: '小熊画图.png', type: 'image/png' }])
    answer()
    await settle()
    expect(downloads).toHaveLength(1)
  })

  test('a picture deleted while 导出 PNG draws: the file still has it, as the canvas was when pressed', async () => {
    const a = picture('a', { w: 200, h: 200, natural: { w: 200, h: 200 } })
    const b = picture('b', {
      x: 300,
      w: 200,
      h: 200,
      natural: { w: 200, h: 200 },
    })
    const v = showScene(scene([a, b]))
    const draw = vi.mocked(drawLook).getMockImplementation()
    if (!draw) throw new Error('no drawLook')
    let go = () => {}
    vi.mocked(drawLook).mockImplementationOnce(async (...args) => {
      await new Promise<void>((done) => (go = done))
      return draw(...args)
    })
    barButton(v.cv, 'export-png').click()
    await vi.waitFor(() => expect(drawLook).toHaveBeenCalledTimes(1))
    v.set(scene([a]))
    go()
    await vi.waitFor(() => expect(downloads).toHaveLength(1))
    const drawn = made
      .flatMap(drawnOn)
      .filter((l) => l.startsWith('drawImage blob:'))
      .map((l) => l.split(' ')[1])
    expect(drawn).toEqual(['blob:img-a', 'blob:img-b'])
  })

  test('after another project opened: no file, nothing said on its canvas', async () => {
    const v = showScene(scene([textItem('t')]))
    const answer = pending()
    barButton(v.cv, 'export-more').click()
    const dlg = await opened(v.cv)
    exportButton(dlg).click()
    v.cv.reset(scene([textItem('other')]), null)
    expect(dialogOf(v.cv)).toBeNull()
    answer()
    await settle()
    expect(downloads).toEqual([])
    expect(
      v.cv.el.querySelector('[role="status"]:not(.bd-cv-toast)')
    ).toBeNull()
  })

  test('⌘E, then another project: no file', async () => {
    const v = showScene(scene([textItem('t')]))
    const answer = pending()
    v.cv.el.focus()
    key('e', { metaKey: true })
    await vi.waitFor(() => expect(exportDrawing).toHaveBeenCalled())
    v.cv.reset(scene([textItem('other')]), null)
    answer()
    await settle()
    expect(downloads).toEqual([])
  })
})

describe('对比 shows the pictures as they look', () => {
  const looks = new Map<Blob, string>()
  const shownAs = (cv: CanvasApi, side: 'a' | 'b') => {
    const src = cv.el.querySelector(`.bd-cv-cmp-${side}`)?.getAttribute('src')
    const blob = src ? blobs.get(src) : undefined
    return blob ? `look of ${looks.get(blob)}` : src
  }
  const pair = () => {
    vi.mocked(pictureBlob).mockImplementation(async (it: ImageItem) => {
      const blob = new Blob([it.id], { type: 'image/png' })
      looks.set(blob, it.id)
      return blob
    })
    return showScene(
      scene([
        picture('a', { flipX: true }),
        picture('b', { x: 900, flipY: true, meta: { parentId: 'a' } }),
        picture('c', { x: 1800 }),
      ])
    )
  }

  test('对比 of two pictures: each as it looks; one not changed: its file', async () => {
    const v = pair()
    await showing(v.cv, ['a', 'b'])
    control(v.cv, 'Compare').click()
    await vi.waitFor(() => expect(shownAs(v.cv, 'a')).toBe('look of a'))
    expect(shownAs(v.cv, 'b')).toBe('look of b')
    v.cv.closeCompare()
    await showing(v.cv, ['c', 'b'])
    control(v.cv, 'Compare').click()
    await vi.waitFor(() => expect(shownAs(v.cv, 'b')).toBe('look of b'))
    expect(shownAs(v.cv, 'a')).toBe('blob:img-c')
  })

  test('对比原图: the original as it was drawn, the edit as it looks', async () => {
    const v = pair()
    expect(v.cv.compare('a', 'b')).toBe(true)
    await vi.waitFor(() => expect(shownAs(v.cv, 'b')).toBe('look of b'))
    expect(shownAs(v.cv, 'a')).toBe('blob:img-a')
  })

  test('对比 shapes and sizes a cropped picture as it looks, not as its file', async () => {
    vi.mocked(pictureBlob).mockImplementation(
      async (it: ImageItem) => new Blob([it.id], { type: 'image/png' })
    )
    const captions = (cv: CanvasApi) =>
      [...cv.el.querySelectorAll('.bd-cv-cmp-fig figcaption span')].map(
        (s) => s.textContent
      )
    const v = showScene(
      scene([
        // 800 × 1200, cropped to its middle square
        picture('a', {
          w: 800,
          h: 800,
          natural: { w: 800, h: 1200 },
          crop: { x: 0, y: 1 / 6, w: 1, h: 2 / 3 },
        }),
        picture('c', { x: 1800 }),
        // 800 × 1600, cropped to its top quarter
        picture('d', {
          x: 2700,
          w: 800,
          h: 400,
          natural: { w: 800, h: 1600 },
          crop: { x: 0, y: 0, w: 1, h: 0.25 },
        }),
      ])
    )
    // Square as it looks beside a square: the slider.
    await showing(v.cv, ['a', 'c'])
    control(v.cv, 'Compare').click()
    await vi.waitFor(() =>
      expect(v.cv.el.querySelector('.bd-cv-cmp [role="slider"]')).not.toBeNull()
    )
    v.cv.closeCompare()
    // Side by side, each captioned with the pixels it shows.
    await showing(v.cv, ['d', 'c'])
    control(v.cv, 'Compare').click()
    await vi.waitFor(() =>
      expect(captions(v.cv)).toEqual(['800 × 400', '800 × 800'])
    )
  })

  const edited = (cv: CanvasApi) =>
    cv.el.querySelector('.bd-cv-cmp-b')?.getAttribute('src')

  test('the canvas going while 对比 is open lets go of the file it made', async () => {
    vi.mocked(pictureBlob).mockResolvedValue(new Blob(['edited']))
    const v = showScene(scene([picture('a'), picture('b', { flipX: true })]))
    v.cv.compare('a', 'b')
    await vi.waitFor(() => expect(edited(v.cv)).toMatch(/^blob:made-/))
    const url = edited(v.cv)
    v.cv.destroy()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(url)
  })

  test('the canvas going while 对比 fades out lets go of the file it made', async () => {
    // Motion on: closing fades it out first.
    const motion = window.matchMedia
    vi.spyOn(window, 'matchMedia').mockImplementation((q: string) => ({
      ...motion(q),
      matches: false,
    }))
    vi.mocked(pictureBlob).mockResolvedValue(new Blob(['edited']))
    const v = showScene(scene([picture('a'), picture('b', { flipX: true })]))
    v.cv.compare('a', 'b')
    await vi.waitFor(() => expect(edited(v.cv)).toMatch(/^blob:made-/))
    const url = edited(v.cv)
    v.cv.closeCompare()
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith(url)
    v.cv.destroy()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(url)
  })

  test('the canvas loads no picture-drawing code: 对比 sizes a picture without it', () => {
    const src = resolve(import.meta.dirname, '../../..')
    const seen = new Set<string>()
    const load = (file: string) => {
      if (seen.has(file)) return
      seen.add(file)
      const code = readFileSync(file, 'utf8')
      // What loads with it: imports and re-exports, not import type or import().
      const from = /^(?:import|export)\s+(?!type\b)[^'"]*?\sfrom\s+'([^']+)'/gm
      for (const [, spec] of code.matchAll(from)) {
        // The app's own files only: '@/…' and relative paths.
        let base: string | null = null
        if (spec.startsWith('@/')) base = resolve(src, spec.slice(2))
        else if (spec.startsWith('.')) base = resolve(dirname(file), spec)
        const found = base
          ? [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find(
              (f) => existsSync(f) && /\.tsx?$/.test(f)
            )
          : undefined
        if (found) load(found)
      }
    }
    load(resolve(import.meta.dirname, '../lib/canvas/canvas.ts'))
    const lib = resolve(import.meta.dirname, '../lib')
    expect(seen).toContain(resolve(lib, 'canvas/compare.ts'))
    expect(seen).not.toContain(resolve(lib, 'picture-raster.ts'))
    expect(seen).not.toContain(resolve(lib, 'image-adjust.ts'))
  })
})
