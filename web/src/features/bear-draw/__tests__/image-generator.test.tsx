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
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18next from 'i18next'
import type { ReactElement } from 'react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import type { PricingModel } from '@/features/pricing/types'
import en from '@/i18n/locales/en.json'
import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import {
  clearCanvasHistory,
  historySteps,
} from '../components/canvas/canvas-history'
import { CanvasView } from '../components/canvas/canvas-view'
import { DEFAULT_IMAGE_MODEL, IMAGE_MODEL_META, MAX_REFS } from '../constants'
import { useBearDrawAlerts } from '../hooks/use-alerts'
import type { ImageModelOption } from '../hooks/use-env'
import { images } from '../lib/canvas-model'
import type { ReadOnly } from '../lib/canvas/types'
import { clearGeneratorDrafts } from '../lib/image-generator'
import { readImageModelPick, writeImageModelPick } from '../lib/image-model'
import { setPicturesEnv } from '../lib/pictures'
import { MAX_ITEMS } from '../lib/scene/layout'
import type { Item, Project } from '../types'
import { picture, shapeItem } from './canvas-fixture'

/*
 * 图像生成器 on the canvas, as the user meets it (G-01 to G-15): its button
 * on the tools bar, its panel, references, the price, one picture drawn in
 * the middle of the view and selected, failures and cancels. The image
 * API is a fake fetch; nothing is sent anywhere.
 */

const files = vi.hoisted(() => new Map<string, Blob>())

vi.mock('sonner', () => ({
  toast: Object.assign(vi.fn(), {
    warning: vi.fn(),
    error: vi.fn(),
    success: vi.fn(),
  }),
}))
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }))
// The page's alerts run for the storage warning; no sound in jsdom.
vi.mock('@/features/draw/lib/alerts', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/alerts')>()),
  ensureAudio: vi.fn(),
  chime: vi.fn(),
}))
vi.mock('@/features/draw/lib/draw-key', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/draw-key')>()),
  getDrawKey: vi.fn(async () => 'sk-fixture'),
}))
vi.mock('@/features/draw/lib/images', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/images')>()),
  prepareImage: vi.fn(async (blob: Blob) => ({
    w: 1254,
    h: 1254,
    thumb: blob,
  })),
  primeImageUrls: vi.fn(),
  copyBlob: vi.fn(async (blob: Blob) => blob),
  uploadCopy: vi.fn(async (blob: Blob) => blob),
  fullImageBlob: vi.fn(async (id: string) => files.get(id) ?? null),
  cachedImageUrl: (id: string, variant: string) => `blob:${id}-${variant}`,
  loadImageUrl: async (id: string, variant: string) => `blob:${id}-${variant}`,
}))
vi.mock('@/features/draw/lib/storage', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/storage')>()),
  putImage: vi.fn(async (_uid: number, id: string, blob: Blob) => {
    files.set(id, blob)
  }),
  getImageBlob: vi.fn(async (id: string) => files.get(id) ?? null),
  requestPersistence: vi.fn(),
  loadRooms: vi.fn(async () => []),
}))
vi.mock('../lib/orphan-images', () => ({ scheduleImageSweep: () => () => {} }))
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  getSelf: vi.fn(async () => ({ success: false })),
}))

const SUNBURST = DEFAULT_IMAGE_MODEL
const FLARE = 'gpt-image-2.6-flare'

const option = (id: string): ImageModelOption => ({
  id,
  name: IMAGE_MODEL_META[id]?.name ?? id,
  short: IMAGE_MODEL_META[id]?.short ?? id,
  note: IMAGE_MODEL_META[id]?.note,
  tag: IMAGE_MODEL_META[id]?.tag,
})
const env = vi.hoisted(() => ({
  uid: 1,
  imageModels: [] as ImageModelOption[],
  brainModels: [],
  prices: new Map(),
  groupRatio: 1,
  balanceUsd: 10,
  loading: false,
  failed: false,
}))
vi.mock('../hooks/use-env', () => ({ useBearDrawEnv: () => env }))

const price = (model: string, out: number): PricingModel => ({
  id: 1,
  model_name: model,
  quota_type: 0,
  model_ratio: 37.5,
  completion_ratio: 2,
  enable_groups: ['default'],
  billing_mode: 'tiered_expr',
  billing_expr: `tier("standard", p * 5 + img * 8 + c * ${out})`,
})

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
type Answer = (init: RequestInit) => Response | Promise<Response>
type Sent = {
  url: string
  model: string
  prompt: string
  /** The pictures sent with it, in order. */
  pictures: Blob[]
}
let answers: Answer[] = []
const sent: Sent[] = []
const done: Answer = () =>
  Response.json({
    data: [{ b64_json: PNG }],
    usage: { input_tokens: 300, output_tokens: 1000 },
  })
/** Answers when `release` is called. */
function later() {
  let release: () => void = () => {}
  const answer: Answer = () =>
    new Promise((resolve) => {
      release = () => resolve(done({}) as Response)
    })
  return { answer, release: () => release() }
}
const hanging: Answer = (init) =>
  new Promise((_, reject) =>
    init.signal?.addEventListener('abort', () =>
      reject(new DOMException('aborted', 'AbortError'))
    )
  )

const blobOf = (name: string) => new Blob([name], { type: 'image/png' })

function start(items: Item[] = [], more: Project[] = []) {
  const p: Project = {
    id: 'p',
    title: 'p',
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages: [],
    transcript: [],
    scene: { v: 2, background: null, items },
    // the middle of the view is (250, 150) on a canvas that has no size yet
    camera: { x: -500, y: -300, s: 2 },
  }
  useBearDrawStore.getState().init(1, [p, ...more])
}

const project = () => findProject('p') as Project
const project0 = (): Project => ({
  id: 'p',
  title: 'p',
  createdAt: 1,
  updatedAt: 1,
  cost: 0,
  messages: [],
  transcript: [],
  scene: { v: 2, background: null, items: [] },
  camera: { x: -500, y: -300, s: 2 },
})
const generated = () => images(project().scene).filter((n) => n.meta.generator)

function Page(props: { readOnly?: ReadOnly; id?: string }) {
  const id = props.id ?? 'p'
  const p = useBearDrawStore((s) => s.projects.find((x) => x.id === id))
  if (!p) return null
  return (
    <CanvasView
      project={p}
      readOnly={props.readOnly}
      onEdit={vi.fn()}
      onMarked={vi.fn()}
      onUpload={vi.fn()}
      onExport={vi.fn()}
    />
  )
}

const generatorButton = () => {
  const b = document.querySelector<HTMLButtonElement>('[data-ui="generator"]')
  if (!b) throw new Error('no 图像生成器 button')
  return b
}
const panel = () => screen.getByRole('form', { name: 'Draw one directly' })
const panelEl = () => document.querySelector<HTMLFormElement>('.bd-gen')
const words = () =>
  within(panel()).getByRole('textbox', {
    name: 'Write the picture you want; it is drawn exactly as written',
  })
const goButton = () =>
  within(panel()).getByRole('button', { name: /^(Generate|Drawing…)/ })
const refNames = () =>
  [...(panelEl()?.querySelectorAll('.bd-ref img') ?? [])].map((i) =>
    i.getAttribute('alt')
  )
const nodeEl = (id: string) => {
  const el = document.querySelector<HTMLElement>(
    `.bd-cv-node[data-cv-id="${id}"]`
  )
  if (!el) throw new Error(`${id} not shown`)
  return el
}
const press = (el: Element) => {
  for (const type of ['pointerdown', 'pointerup'] as const) {
    el.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
      })
    )
  }
}

async function open(readOnly?: ReadOnly) {
  const user = userEvent.setup()
  const view = render(<Page readOnly={readOnly} />)
  await user.click(generatorButton())
  await screen.findByRole('form', { name: 'Draw one directly' })
  return { user, view }
}

/** Picks files to upload; a name in `sizes` weighs that many bytes. */
async function upload(names: string[], sizes: Record<string, number> = {}) {
  const input = panelEl()?.querySelector<HTMLInputElement>('input[type=file]')
  if (!input) throw new Error('no file input')
  const list = names.map((n) => {
    const file = new File([n], n, { type: 'image/png', lastModified: 1 })
    if (sizes[n]) Object.defineProperty(file, 'size', { value: sizes[n] })
    return file
  })
  await act(async () => {
    fireEvent.change(input, { target: { files: list } })
  })
}

async function pickOnCanvas(
  user: ReturnType<typeof userEvent.setup>,
  id: string | null
) {
  await user.click(
    within(panel()).getByRole('button', { name: 'Reference pictures' })
  )
  await user.click(
    screen.getByRole('menuitem', { name: 'Pick from the canvas' })
  )
  expect(panelEl()?.hidden).toBe(true)
  expect(document.querySelector('.bd-cv-toast')?.textContent).toBe(
    'Click a picture on the canvas to use as a reference · Esc to cancel'
  )
  await act(async () => {
    if (id) press(nodeEl(id))
    else {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          bubbles: true,
          cancelable: true,
        })
      )
    }
  })
  await waitFor(() => expect(panelEl()?.hidden).toBe(false))
}

beforeEach(() => {
  answers = []
  sent.length = 0
  files.clear()
  sessionStorage.clear()
  clearCanvasHistory()
  clearGeneratorDrafts()
  for (const fn of [toast, toast.warning, toast.error, toast.success]) {
    vi.mocked(fn).mockClear()
  }
  env.imageModels = [SUNBURST, FLARE].map(option)
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      const body = init.body
      if (body instanceof FormData) {
        sent.push({
          url,
          model: String(body.get('model')),
          prompt: String(body.get('prompt')),
          pictures: body.getAll('image[]') as Blob[],
        })
      } else {
        const json = JSON.parse(String(body)) as {
          model: string
          prompt: string
        }
        sent.push({ url, model: json.model, prompt: json.prompt, pictures: [] })
      }
      const next = answers.shift()
      if (!next) throw new Error('no answer left')
      return next(init)
    })
  )
  setPicturesEnv({
    uid: 1,
    imageModels: [SUNBURST, FLARE],
    prices: new Map([
      [SUNBURST, price(SUNBURST, 30)],
      [FLARE, price(FLARE, 10)],
    ]),
    groupRatio: 1,
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  document.body.replaceChildren()
  useBearDrawStore.setState({ projects: [], live: {} })
})

describe('the button and the panel (G-01, G-02, G-14)', () => {
  test('sits on the tools bar after 圈选, before 上传; not while only looking', () => {
    start()
    const view = render(<Page />)
    const tools = [
      ...document.querySelectorAll<HTMLElement>('.bd-cv-tools > button'),
    ].map((b) => b.dataset.tool ?? b.dataset.ui)
    expect(tools.slice(0, 5)).toEqual([
      'select',
      'hand',
      'mark',
      'generator',
      'upload',
    ])
    expect(generatorButton().getAttribute('aria-label')).toBe(
      'Draw one directly'
    )
    view.rerender(<Page readOnly='pictures' />)
    expect(generatorButton().hidden).toBe(true)
    view.rerender(<Page readOnly />)
    expect(generatorButton().hidden).toBe(true)
  })

  test('its icon is not 上传图片’s, and its tip says what it does (12-02)', () => {
    start()
    render(<Page />)
    const upload =
      document.querySelector<HTMLButtonElement>('[data-ui="upload"]')
    const icon = (b: Element | null) => b?.querySelector('svg')?.innerHTML
    expect(icon(generatorButton())).toBeTruthy()
    expect(icon(generatorButton())).not.toBe(icon(upload))
    expect(generatorButton().getAttribute('aria-label')).toBe(
      'Draw one directly'
    )
    expect(generatorButton().title).toBe(
      'Draw one directly · as written, on the canvas, not in the chat'
    )
    expect(upload?.title).toBe('Upload pictures · or drop them on the canvas')
  })

  test('opens with the words focused; pressed again it only focuses them; × and Esc close it', async () => {
    start()
    const { user } = await open()
    expect(document.activeElement).toBe(words())
    await user.type(words(), 'a red bicycle')
    generatorButton().focus()
    await user.click(generatorButton())
    expect(
      screen.getAllByRole('form', { name: 'Draw one directly' })
    ).toHaveLength(1)
    expect(document.activeElement).toBe(words())
    expect(words()).toHaveValue('a red bicycle')

    await user.click(within(panel()).getByRole('button', { name: 'Close' }))
    expect(panelEl()).toBeNull()
    expect(document.activeElement).toBe(generatorButton())

    await user.click(generatorButton())
    await screen.findByRole('form', { name: 'Draw one directly' })
    await user.keyboard('{Escape}')
    expect(panelEl()).toBeNull()
    expect(document.activeElement).toBe(generatorButton())
  })

  test('Esc first folds the reference menu, then closes the panel', async () => {
    start()
    const { user } = await open()
    await user.click(
      within(panel()).getByRole('button', { name: 'Reference pictures' })
    )
    expect(
      screen.getByRole('menuitem', { name: 'Upload pictures' })
    ).toBeVisible()
    await user.keyboard('{Escape}')
    expect(
      screen.queryByRole('menuitem', { name: 'Upload pictures' })
    ).toBeNull()
    expect(panelEl()).not.toBeNull()
    // a press elsewhere in the panel folds it too
    await user.click(
      within(panel()).getByRole('button', { name: 'Reference pictures' })
    )
    await user.click(words())
    expect(
      screen.queryByRole('menuitem', { name: 'Upload pictures' })
    ).toBeNull()
    await user.keyboard('{Escape}')
    expect(panelEl()).toBeNull()
  })

  test('nothing to generate while the words are empty; at most 15800 characters', async () => {
    start()
    const { user } = await open()
    expect(goButton()).toBeDisabled()
    await user.type(words(), '   ')
    expect(goButton()).toBeDisabled()
    await user.type(words(), 'a cup')
    expect(goButton()).toBeEnabled()
    expect(words()).toHaveAttribute('maxLength', '15800')
  })

  test('closes when the canvas becomes only looking (a narrow window)', async () => {
    start()
    const { view } = await open()
    view.rerender(<Page readOnly='pictures' />)
    expect(panelEl()).toBeNull()
  })

  test('says what is sent besides the words: PNG, medium quality, one picture', async () => {
    start()
    await open()
    expect(panel()).toHaveTextContent('PNG · Medium quality · 1 picture')
  })
})

describe('references (G-03, G-05, G-06)', () => {
  test('uploads: several at once, the same file once, each removable, at most MAX_REFS (10)', async () => {
    start()
    const { user } = await open()
    const input = panelEl()?.querySelector('input[type=file]')
    expect(input?.getAttribute('accept')).toBe(
      'image/png,image/jpeg,image/webp,image/gif,image/avif'
    )
    expect(input).toHaveAttribute('multiple')
    await upload(['a.png', 'b.png'])
    expect(refNames()).toEqual(['Reference picture 1', 'Reference picture 2'])
    await upload(['a.png'])
    expect(refNames()).toHaveLength(2)
    expect(MAX_REFS).toBe(10)
    const more = [...'cdefghijkl'].map((c) => `${c}.png`)
    await upload(more)
    expect(refNames()).toHaveLength(10)
    expect(panel()).toHaveTextContent('At most 10 reference pictures')
    expect(
      within(panel()).getByRole('button', { name: 'Reference pictures' })
    ).toBeDisabled()
    await user.click(
      within(panel()).getByRole('button', {
        name: 'Remove reference picture 2',
      })
    )
    expect(refNames()).toHaveLength(9)
    expect(
      within(panel()).getByRole('button', { name: 'Reference pictures' })
    ).toBeEnabled()
  })

  test('uploads add up to at most 128 MiB: the ones past it are dropped and the panel says so', async () => {
    start()
    await open()
    const MiB = 1024 * 1024
    await upload(['a.png', 'b.png', 'c.png'], {
      'a.png': 60 * MiB,
      'b.png': 60 * MiB,
      'c.png': 9 * MiB,
    })
    await waitFor(() => expect(refNames()).toHaveLength(2))
    expect(panel()).toHaveTextContent(
      'Reference pictures can add up to at most 128 MiB; the last ones were not added'
    )
    // exactly 128 MiB together still fits
    await upload(['d.png'], { 'd.png': 8 * MiB })
    await waitFor(() => expect(refNames()).toHaveLength(3))
  })

  test('ten picked on the canvas: 参考图 stays, off, and says at most 10; one removed, it is back on', async () => {
    const ids = [...'abcdefghij']
    expect(ids).toHaveLength(MAX_REFS)
    start(ids.map((id, i) => picture(id, { x: i * 1000 })))
    const { user } = await open()
    for (const id of ids) await pickOnCanvas(user, id)
    expect(refNames()).toHaveLength(10)
    const add = within(panel()).getByRole('button', {
      name: 'Reference pictures',
    })
    expect(add).toBeVisible()
    expect(add).toBeDisabled()
    expect(add).toHaveAccessibleDescription('At most 10 reference pictures')
    await user.click(add)
    expect(screen.queryByRole('menuitem')).toBeNull()
    await user.click(
      within(panel()).getByRole('button', {
        name: 'Remove reference picture 10',
      })
    )
    expect(add).toBeEnabled()
    expect(panel()).not.toHaveTextContent('At most 10 reference pictures')
  })

  test('从画布选择: the panel steps aside, a click on a finished picture adds it once; Esc adds none', async () => {
    start([picture('a'), picture('b', { x: 1000 })])
    const { user } = await open()
    await pickOnCanvas(user, null)
    expect(refNames()).toEqual([])
    await pickOnCanvas(user, 'b')
    expect(refNames()).toEqual(['Reference picture 1'])
    await pickOnCanvas(user, 'b')
    expect(refNames()).toEqual(['Reference picture 1'])
    expect(document.activeElement).toBe(words())
  })
})

describe('the price (G-09)', () => {
  test('in dollars, from the model and the references; the ratio does not change it', async () => {
    start([picture('a')])
    const { user } = await open()
    await user.type(words(), 'x')
    const sunburst = goButton().textContent
    expect(sunburst).toMatch(/^Generate · ≈\$0\.0\d+$/)
    await user.click(
      within(panel()).getByRole('button', { name: 'Aspect ratio' })
    )
    await user.click(screen.getByRole('button', { name: '16:9' }))
    expect(goButton().textContent).toBe(sunburst)
    await user.click(
      within(panel()).getByRole('button', { name: 'Image model: Auto' })
    )
    await user.click(
      screen.getByRole('menuitemradio', { name: /^GPT Image 2.6 Flare/ })
    )
    const flare = goButton().textContent
    expect(flare).not.toBe(sunburst)
    await pickOnCanvas(user, 'a')
    expect(goButton().textContent).not.toBe(flare)
  })

  test('no price known: 生成 1 张', async () => {
    setPicturesEnv({
      uid: 1,
      imageModels: [SUNBURST],
      prices: new Map(),
      groupRatio: 1,
    })
    start()
    const { user } = await open()
    await user.type(words(), 'x')
    expect(goButton().textContent).toBe('Generate 1 picture')
  })

  test('no image model on the account: generating is off and the panel says why (G-13)', async () => {
    env.imageModels = []
    start()
    const { user } = await open()
    await user.type(words(), 'x')
    expect(goButton()).toBeDisabled()
    expect(panel()).toHaveTextContent(
      'This account has no image model, so nothing can be drawn here.'
    )
  })
})

describe('the image model (one pick with the composer)', () => {
  test('picked in the panel, it is the project’s pick; picked elsewhere, the panel shows it', async () => {
    start()
    const { user } = await open()
    await user.click(
      within(panel()).getByRole('button', { name: 'Image model: Auto' })
    )
    await user.click(
      screen.getByRole('menuitemradio', { name: /^GPT Image 2.6 Flare/ })
    )
    expect(readImageModelPick('p')).toBe(FLARE)
    // picked, the menu folds (J)
    expect(screen.queryByRole('menuitemradio')).toBeNull()
    act(() => writeImageModelPick('p', null))
    expect(
      within(panel()).getByRole('button', { name: 'Image model: Auto' })
    ).toBeVisible()
  })
})

describe('generating (G-10, G-11, G-15)', () => {
  test('waits in the middle of the view, the panel aside; then the picture is there, selected, in no message, in the project’s cost', async () => {
    start()
    const { user } = await open()
    await user.type(words(), 'a red bicycle')
    await user.click(
      within(panel()).getByRole('button', { name: 'Image model: Auto' })
    )
    await user.click(
      screen.getByRole('menuitemradio', { name: /^GPT Image 2.6 Flare/ })
    )
    await user.click(
      within(panel()).getByRole('button', { name: 'Aspect ratio' })
    )
    await user.click(screen.getByRole('button', { name: '16:9' }))
    const { answer, release } = later()
    answers.push(answer)
    await user.click(goButton())

    await waitFor(() => expect(sent).toHaveLength(1))
    expect(panelEl()?.hidden).toBe(true)
    const [waiting] = generated()
    expect(waiting.status).toBe('pending')
    expect(waiting.x + waiting.w / 2).toBeCloseTo(250, 0)
    expect(waiting.y + waiting.h / 2).toBeCloseTo(150, 0)
    await waitFor(() => nodeEl(waiting.id))
    expect(nodeEl(waiting.id).querySelector('.bd-cv-media')).not.toBeNull()

    // the button again: the panel is back, its button off while it draws
    await user.click(generatorButton())
    expect(panelEl()?.hidden).toBe(false)
    expect(goButton()).toBeDisabled()
    expect(goButton()).toHaveTextContent('Drawing…')
    // the canvas works meanwhile: 撤销 has nothing from the drawing
    expect(historySteps('p').undo).toBe(false)

    await act(async () => release())
    await waitFor(() => expect(panelEl()).toBeNull())
    expect(sent[0]).toMatchObject({
      url: '/v1/images/generations',
      model: FLARE,
      prompt: 'a red bicycle\nAspect ratio 16:9 (wide landscape).',
    })
    const [pic] = generated()
    expect(pic.status).toBe('ready')
    expect(nodeEl(pic.id).classList.contains('is-sel')).toBe(true)
    expect(project().messages).toEqual([])
    // 300 * 5 + 1000 * 10 per 1M tokens
    expect(project().cost).toBeCloseTo(0.0115, 6)
    expect(pic.meta).toMatchObject({ model: FLARE, cost: 0.0115 })
    expect(pic.meta.sent?.prompt).toBe(sent[0].prompt)
    // drawing it is not a step of 撤销
    expect(historySteps('p').undo).toBe(false)
  })

  test('with references: the edit endpoint, the pictures in the order picked, the prompt says what they are for', async () => {
    start([picture('a'), picture('b', { x: 1000 })])
    files.set('img-b', blobOf('B'))
    const { user } = await open()
    await pickOnCanvas(user, 'b')
    await upload(['u.png'])
    await user.type(words(), 'combine them')
    answers.push(done)
    await user.click(goButton())
    await waitFor(() => expect(panelEl()).toBeNull())
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toBe('/v1/images/edits')
    expect(sent[0].model).toBe(SUNBURST)
    expect(await sent[0].pictures[0].text()).toBe('B')
    expect(await sent[0].pictures[1].text()).toBe('u.png')
    expect(sent[0].prompt).toMatch(
      /^Image 1 is reference「b」\. Image 2 is reference \(user picture 1\)\. They are references for a new picture/
    )
    expect(sent[0].prompt).toContain('\ncombine them')
  })

  test('a failure: the waiting picture goes, the panel is back with the words, the references, why and the model; sent once, not charged', async () => {
    start([picture('a')])
    files.set('img-a', blobOf('A'))
    const { user } = await open()
    await pickOnCanvas(user, 'a')
    await user.type(words(), 'a red bicycle')
    answers.push(() =>
      Response.json(
        { error: { message: 'Too many requests' } },
        { status: 429 }
      )
    )
    await user.click(goButton())
    await waitFor(() => expect(panelEl()?.hidden).toBe(false))
    expect(words()).toHaveValue('a red bicycle')
    expect(refNames()).toEqual(['Reference picture 1'])
    expect(noteLines(panel())).toBe(WHY)
    expect(sent).toHaveLength(1)
    expect(generated()).toEqual([])
    expect(project().cost).toBe(0)
    expect(goButton()).toBeEnabled()
  })

  test('deleting the waiting picture cancels the request: nothing charged, and 撤销 does not bring it back', async () => {
    start()
    const { user } = await open()
    await user.type(words(), 'a red bicycle')
    answers.push(hanging)
    await user.click(goButton())
    await waitFor(() => expect(sent).toHaveLength(1))
    const [waiting] = generated()
    await waitFor(() => nodeEl(waiting.id))
    await act(async () => press(nodeEl(waiting.id)))
    const canvas = document.querySelector<HTMLElement>('.bd-cv')
    canvas?.focus()
    await act(async () => {
      canvas?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Delete',
          bubbles: true,
          cancelable: true,
        })
      )
    })
    await waitFor(() => expect(panelEl()?.hidden).toBe(false))
    expect(generated()).toEqual([])
    expect(project().cost).toBe(0)
    const fetched = vi.mocked(fetch).mock.calls[0][1] as RequestInit
    expect(fetched.signal?.aborted).toBe(true)
    await act(async () => {
      canvas?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'z',
          metaKey: true,
          bubbles: true,
          cancelable: true,
        })
      )
    })
    expect(generated()).toEqual([])
  })

  test(`a canvas holding ${MAX_ITEMS} objects takes no more: the canvas says so, nothing is sent`, async () => {
    const shapes = Array.from({ length: MAX_ITEMS }, (_, i) =>
      shapeItem(`s${i}`, { x: (i % 40) * 240, y: Math.floor(i / 40) * 160 })
    )
    start(shapes)
    const { user } = await open()
    await user.type(words(), 'a red bicycle')
    await user.click(goButton())
    expect(document.querySelector('.bd-cv-toast')?.textContent).toBe(
      'At most 1,000 objects'
    )
    expect(sent).toEqual([])
    expect(generated()).toEqual([])
    expect(panelEl()?.hidden).toBe(false)
  })

  test('once there it is a picture like any other: deleting it is a step of 撤销', async () => {
    start()
    const { user } = await open()
    await user.type(words(), 'a red bicycle')
    answers.push(done)
    await user.click(goButton())
    await waitFor(() => expect(panelEl()).toBeNull())
    const [pic] = generated()
    // its menu says the model, the price and the time, and offers what was sent
    await act(async () => {
      nodeEl(pic.id).dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      )
    })
    const head = document.querySelector('.bd-cv-menu-head')?.textContent ?? ''
    expect(head).toContain('GPT Image 2.6 Sunburst')
    expect(head).toMatch(/\$0\.03\d/)
    expect(head).toContain('a red bicycle')
    const items = [...document.querySelectorAll('.bd-cv-menu-item > span')].map(
      (x) => x.textContent
    )
    expect(items).toContain('Prompt sent to the image model')
    await act(async () => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Escape',
          bubbles: true,
          cancelable: true,
        })
      )
    })
    const canvas = document.querySelector<HTMLElement>('.bd-cv')
    canvas?.focus()
    await act(async () => {
      canvas?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Delete',
          bubbles: true,
          cancelable: true,
        })
      )
    })
    expect(generated()).toEqual([])
    await act(async () => {
      canvas?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'z',
          metaKey: true,
          bubbles: true,
          cancelable: true,
        })
      )
    })
    expect(generated().map((n) => n.id)).toEqual([pic.id])
  })
})

/** Answers 429 when `release` is called. */
function failsLater() {
  let release: () => void = () => {}
  const answer: Answer = () =>
    new Promise((resolve) => {
      release = () =>
        resolve(
          Response.json(
            { error: { message: 'Too many requests' } },
            { status: 429 }
          )
        )
    })
  return { answer, release: () => release() }
}

const WHY =
  "Too many requests, or the model's quota is used up; try again later | GPT Image 2.6 Sunburst · Not charged"

/** A failure's lines, each its own element, joined with ` | `. */
function noteLines(el: Element | null | undefined): string {
  return [...(el?.querySelectorAll('.bd-note-line') ?? [])]
    .map((l) => l.textContent)
    .join(' | ')
}

/** A toast's words: its text, or what its element shows. */
function toastText(x: unknown): string {
  if (typeof x === 'string') return x
  const shown = render(x as ReactElement, {
    container: document.createElement('div'),
  })
  const text = noteLines(shown.container) || shown.container.textContent
  shown.unmount()
  return text ?? ''
}

/** Everything the user could read: the page, and the toasts. */
function told(): string {
  const toasts = [toast, toast.warning, toast.error, toast.success]
    .flatMap((fn) => vi.mocked(fn).mock.calls)
    .map((c) => toastText(c[0]))
  return [document.body.textContent ?? '', ...toasts].join('\n')
}

const settleUi = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 50))
  })

describe('⌘ or Ctrl Enter draws; Enter is a new line (12-02)', () => {
  test.each([
    ['Ctrl', '{Control>}{Enter}{/Control}'],
    ['⌘', '{Meta>}{Enter}{/Meta}'],
  ])('%s Enter draws the words once', async (_, keys) => {
    start()
    const { user } = await open()
    await user.type(words(), 'a red{Enter}bicycle')
    expect(words()).toHaveValue('a red\nbicycle')
    expect(sent).toHaveLength(0)
    answers.push(done)
    await user.keyboard(keys)
    await waitFor(() =>
      expect(generated().map((n) => n.status)).toEqual(['ready'])
    )
    expect(sent.map((x) => x.prompt)).toEqual(['a red\nbicycle'])
  })

  test('the Enter that picks a word in an input method draws nothing', async () => {
    start()
    const { user } = await open()
    await user.type(words(), 'a red bicycle')
    fireEvent.keyDown(words(), {
      key: 'Enter',
      ctrlKey: true,
      isComposing: true,
    })
    fireEvent.keyDown(words(), { key: 'Enter', metaKey: true, keyCode: 229 })
    await settleUi()
    expect(sent).toHaveLength(0)
    expect(generated()).toEqual([])
  })

  test('nothing to draw: the keys do nothing', async () => {
    start()
    const { user } = await open()
    await user.click(words())
    await user.keyboard('{Control>}{Enter}{/Control}')
    await settleUi()
    expect(sent).toHaveLength(0)
  })

  test('the button’s tip names the keys', async () => {
    start()
    const { user } = await open()
    await user.type(words(), 'a red bicycle')
    await user.hover(goButton())
    expect(
      await screen.findByText('Start drawing (Ctrl Enter)')
    ).toBeInTheDocument()
    expect(goButton()).toHaveAttribute(
      'aria-keyshortcuts',
      'Meta+Enter Control+Enter'
    )
  })
})

describe('a connection that dropped: the usage log is a link (12-02)', () => {
  const CHARGE = 'May have been charged; see the usage log'
  const english = en.translation as Record<string, string>
  beforeEach(() => {
    i18next.addResource('en', 'translation', CHARGE, english[CHARGE])
  })
  afterEach(() => {
    i18next.addResource('en', 'translation', CHARGE, CHARGE)
  })
  const dropped: Answer = () => Promise.reject(new TypeError('Failed to fetch'))

  test('in the panel', async () => {
    start()
    const { user } = await open()
    await user.type(words(), 'a red bicycle')
    answers.push(dropped)
    await user.click(goButton())
    await waitFor(() => expect(panelEl()?.hidden).toBe(false))
    const note = panelEl()?.querySelector('.bd-gen-note')
    expect(noteLines(note)).toBe(
      'Timed out or the connection dropped; this picture was not drawn | GPT Image 2.6 Sunburst · Check “Usage logs” to see whether you were charged'
    )
    const link = within(note as HTMLElement).getByRole('link', {
      name: 'Usage logs',
    })
    expect(link).toHaveAttribute('href', '/usage-logs')
    expect(link).toHaveAttribute('target', '_blank')
  })

  test('in the toast, the panel closed meanwhile', async () => {
    start()
    const { user } = await open()
    await user.type(words(), 'a red bicycle')
    let drop: () => void = () => {}
    answers.push(
      () =>
        new Promise((_, reject) => {
          drop = () => reject(new TypeError('Failed to fetch'))
        })
    )
    await user.click(goButton())
    await waitFor(() => expect(sent).toHaveLength(1))
    await user.click(generatorButton())
    await user.click(within(panel()).getByRole('button', { name: 'Close' }))
    await act(async () => drop())
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    const shown = render(
      vi.mocked(toast.error).mock.calls[0][0] as ReactElement,
      {
        container: document.createElement('div'),
      }
    )
    const link = within(shown.container).getByRole('link', {
      name: 'Usage logs',
    })
    expect(link).toHaveAttribute('href', '/usage-logs')
    shown.unmount()
  })
})

describe('a failure while the panel is not there (D)', () => {
  // fable--break-generator-ui, first test
  test('closed with × while it draws: a toast says why, with the model, not charged', async () => {
    start([picture('a')])
    const { user } = await open()
    await user.type(words(), 'a red bicycle')
    const { answer, release } = failsLater()
    answers.push(answer)
    await user.click(goButton())
    await waitFor(() => expect(sent).toHaveLength(1))
    expect(generated().map((n) => n.status)).toEqual(['pending'])
    // the button again brings the panel back; the user closes it
    await user.click(generatorButton())
    await user.click(within(panel()).getByRole('button', { name: 'Close' }))
    expect(panelEl()).toBeNull()

    await act(async () => release())
    await waitFor(() => expect(generated()).toEqual([]))
    await settleUi()
    expect(
      `waiting=${generated().length} panel=${panelEl() ? 'open' : 'closed'} reasonShown=${told().includes(WHY)}`
    ).toBe('waiting=0 panel=closed reasonShown=true')
    expect(toastText(vi.mocked(toast.error).mock.calls[0][0])).toBe(WHY)
  })

  // fable--break-generator-ui, second test
  test('the window went narrow while it draws: a toast says why', async () => {
    start()
    const { user, view } = await open()
    await user.type(words(), 'a red bicycle')
    const { answer, release } = failsLater()
    answers.push(answer)
    await user.click(goButton())
    await waitFor(() => expect(sent).toHaveLength(1))
    view.rerender(<Page readOnly='pictures' />)

    await act(async () => release())
    await waitFor(() => expect(generated()).toEqual([]))
    await settleUi()
    expect(
      `waiting=${generated().length} reasonShown=${told().includes(WHY)}`
    ).toBe('waiting=0 reasonShown=true')
  })

  test('the panel there: it says why itself, no toast', async () => {
    start()
    const { user } = await open()
    await user.type(words(), 'a red bicycle')
    const { answer, release } = failsLater()
    answers.push(answer)
    await user.click(goButton())
    await waitFor(() => expect(sent).toHaveLength(1))
    await act(async () => release())
    await waitFor(() => expect(panelEl()?.hidden).toBe(false))
    expect(noteLines(panel())).toBe(WHY)
    expect(vi.mocked(toast.error)).not.toHaveBeenCalled()
  })

  test('the words and references come back the next time it opens; drawn, they go; each project keeps its own', async () => {
    const other: Project = { ...project0(), id: 'q' }
    start([picture('a')], [other])
    files.set('img-a', blobOf('A'))
    const { user, view } = await open()
    await pickOnCanvas(user, 'a')
    await user.type(words(), 'a red bicycle')
    const { answer, release } = failsLater()
    answers.push(answer)
    await user.click(goButton())
    await waitFor(() => expect(sent).toHaveLength(1))
    await user.click(generatorButton())
    await user.click(within(panel()).getByRole('button', { name: 'Close' }))
    await act(async () => release())
    await waitFor(() => expect(generated()).toEqual([]))

    // another project: its own, empty panel
    view.rerender(<Page id='q' />)
    await user.click(generatorButton())
    await screen.findByRole('form', { name: 'Draw one directly' })
    expect(words()).toHaveValue('')
    expect(refNames()).toEqual([])
    await user.click(within(panel()).getByRole('button', { name: 'Close' }))

    // back: what was asked is there again
    view.rerender(<Page id='p' />)
    await user.click(generatorButton())
    await screen.findByRole('form', { name: 'Draw one directly' })
    expect(words()).toHaveValue('a red bicycle')
    expect(refNames()).toEqual(['Reference picture 1'])

    // drawn this time: the next panel starts empty
    answers.push(done)
    await user.click(goButton())
    await waitFor(() => expect(panelEl()).toBeNull())
    await user.click(generatorButton())
    await screen.findByRole('form', { name: 'Draw one directly' })
    expect(words()).toHaveValue('')
    expect(refNames()).toEqual([])
  })
})

describe('picking a picture takes the press from any tool (E)', () => {
  const toolButton = (tool: string) => {
    const b = document.querySelector<HTMLButtonElement>(`[data-tool="${tool}"]`)
    if (!b) throw new Error(`no ${tool} tool`)
    return b
  }
  const toolNow = () =>
    document.querySelector<HTMLElement>('.bd-cv')?.dataset.tool

  // neon--break-generator-pick-tool
  test('with the rect, 圈选 or hand tool on, 从画布选择 picks the picture and makes nothing', async () => {
    const results: string[] = []
    for (const tool of ['rect', 'mark', 'hand'] as const) {
      cleanup()
      document.body.replaceChildren()
      start([picture('a')])
      const user = userEvent.setup()
      render(<Page />)
      await user.click(toolButton(tool))
      await user.click(generatorButton())
      const form = await screen.findByRole('form', {
        name: 'Draw one directly',
      })
      await user.click(
        within(form).getByRole('button', { name: 'Reference pictures' })
      )
      await user.click(
        screen.getByRole('menuitem', { name: 'Pick from the canvas' })
      )
      await act(async () => press(nodeEl('a')))
      await settleUi()
      const refs = form.querySelectorAll('.bd-ref img').length
      results.push(
        `${tool}(refs:${refs},hidden:${form.hidden},items:${project().scene.items.length})`
      )
      // the tool is still the one picked
      expect(toolNow()).toBe(tool)
    }
    expect(`pick-non-select actual=${results.join(';')}`).toBe(
      'pick-non-select actual=rect(refs:1,hidden:false,items:1);mark(refs:1,hidden:false,items:1);hand(refs:1,hidden:false,items:1)'
    )
  })

  test('对比’s second picture with the rect tool on: it compares, no rect is made', async () => {
    start([picture('a'), picture('b', { x: 1000 })])
    const user = userEvent.setup()
    render(<Page />)
    await user.click(toolButton('rect'))
    await act(async () => {
      nodeEl('a').dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      )
    })
    const item = [
      ...document.querySelectorAll<HTMLElement>('.bd-cv-menu-item'),
    ].find((x) => x.textContent?.includes('Compare…'))
    if (!item) throw new Error('no 对比 in the menu')
    await act(async () => item.click())
    expect(document.querySelector('.bd-cv-toast')?.textContent).toBe(
      'Click another picture to compare · Esc to cancel'
    )
    await act(async () => press(nodeEl('b')))
    expect(document.querySelector('.bd-cv-cmp')).not.toBeNull()
    expect(project().scene.items.map((it) => it.id)).toEqual(['a', 'b'])
    expect(toolNow()).toBe('rect')
  })
})

describe('what the second review found (Codex, 12-02)', () => {
  test('the next draft stays when the request before it finishes', async () => {
    start()
    const hold = later()
    answers.push(hold.answer)
    const { user } = await open()
    await user.type(words(), 'first')
    await user.click(goButton())
    await waitFor(() => expect(sent).toHaveLength(1))
    await user.click(generatorButton())
    fireEvent.change(words(), { target: { value: 'second draft' } })
    await act(async () => hold.release())
    expect(panelEl()?.querySelector('textarea')?.value).toBe('second draft')
  })

  test('storage full with the panel closed: the page still says the picture lasts only here', async () => {
    renderHook(() => useBearDrawAlerts('p'))
    start()
    const hold = later()
    answers.push(hold.answer)
    const { putImage } = await import('@/features/draw/lib/storage')
    vi.mocked(putImage).mockRejectedValueOnce(
      new DOMException('full', 'QuotaExceededError')
    )
    const { user } = await open()
    await user.type(words(), 'a cup')
    await user.click(goButton())
    await waitFor(() => expect(sent).toHaveLength(1))
    await user.click(generatorButton())
    await user.click(within(panel()).getByRole('button', { name: 'Close' }))
    await act(async () => hold.release())
    expect(generated()[0]?.status).toBe('ready')
    expect(toast.warning).toHaveBeenCalled()
  })

  test('the usage that came back is paid even when the picture cannot be stored', async () => {
    start()
    answers.push(done)
    const { putImage } = await import('@/features/draw/lib/storage')
    vi.mocked(putImage).mockRejectedValueOnce(
      new DOMException('unavailable', 'UnknownError')
    )
    const { user } = await open()
    await user.type(words(), 'a cup')
    await user.click(goButton())
    await waitFor(() => expect(generated()[0]?.status).toBe('ready'))
    expect(project().cost).toBeGreaterThan(0)
    expect(document.body).not.toHaveTextContent('Not charged')
  })
})

describe('the request before and the next draft (second review 2)', () => {
  test('it fails while the panel holds the next draft: a toast says why, the next draft stays as written', async () => {
    start()
    let fail: () => void = () => {}
    answers.push(
      () =>
        new Promise<Response>((resolve) => {
          fail = () =>
            resolve(
              Response.json(
                { error: { message: 'Too many requests' } },
                { status: 429 }
              )
            )
        })
    )
    const { user } = await open()
    await user.type(words(), 'first')
    await user.click(goButton())
    await waitFor(() => expect(sent).toHaveLength(1))
    await user.click(generatorButton())
    fireEvent.change(words(), { target: { value: 'second draft' } })
    await act(async () => fail())
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(toastText(vi.mocked(toast.error).mock.calls[0][0])).toContain(
      "Too many requests, or the model's quota is used up"
    )
    expect(words()).toHaveValue('second draft')
    expect(panelEl()?.querySelector('.bd-gen-note')).toBeNull()
  })

  test('the user selected something else meanwhile: it stays selected; the panel closes as before', async () => {
    start([picture('a', { x: 2000 })])
    const hold = later()
    answers.push(hold.answer)
    const { user } = await open()
    await user.type(words(), 'a cup')
    await user.click(goButton())
    await waitFor(() => expect(sent).toHaveLength(1))
    await act(async () => press(nodeEl('a')))
    expect(nodeEl('a').classList.contains('is-sel')).toBe(true)
    await act(async () => hold.release())
    await waitFor(() => expect(panelEl()).toBeNull())
    const [pic] = generated()
    expect(pic.status).toBe('ready')
    expect(nodeEl('a').classList.contains('is-sel')).toBe(true)
    expect(nodeEl(pic.id).classList.contains('is-sel')).toBe(false)
  })
})
