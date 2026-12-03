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
import { createCanvas } from '../lib/canvas/canvas'
import type {
  Camera,
  CanvasApi,
  CanvasOptions,
  SceneEdit,
} from '../lib/canvas/types'
import { settleScene } from '../lib/scene/settle'
import type {
  FrameItem,
  GroupItem,
  ImageItem,
  Item,
  LineItem,
  Scene,
  ShapeItem,
  TextItem,
} from '../types'

/*
 * The canvas as the page uses it, for tests: it shows a scene, and the
 * user's edits are applied to that scene and shown at once (as the page
 * does with the project). Picture files are in memory as `blob:<file id>`
 * unless a test says otherwise.
 */

export const scene = (items: Item[]): Scene =>
  settleScene({ v: 2, background: null, items })

/** A finished picture outside any frame. */
export function picture(id: string, over: Partial<ImageItem> = {}): ImageItem {
  const w = over.natural?.w ?? over.w ?? 800
  const h = over.natural?.h ?? over.h ?? 800
  return {
    kind: 'image',
    id,
    x: 0,
    y: 0,
    w,
    h,
    natural: { w, h },
    status: 'ready',
    img: { id: `img-${id}`, w, h },
    label: id,
    meta: {},
    ...over,
  }
}

/** A set in auto layout; its pictures name it in frameId. */
export const frameItem = (
  id: string,
  over: Partial<FrameItem> = {}
): FrameItem => ({
  kind: 'frame',
  id,
  x: 0,
  y: 0,
  w: 640,
  h: 360,
  title: id,
  layoutMode: 'auto',
  origin: 'set',
  ...over,
})

export const textItem = (
  id: string,
  over: Partial<TextItem> = {}
): TextItem => ({
  kind: 'text',
  id,
  x: 0,
  y: 0,
  w: 260,
  h: 82,
  text: id,
  size: 32,
  color: '#222222',
  ...over,
})

export const shapeItem = (
  id: string,
  over: Partial<ShapeItem> = {}
): ShapeItem => ({
  kind: 'shape',
  id,
  x: 0,
  y: 0,
  w: 220,
  h: 145,
  color: '#e2e1de',
  ...over,
})

export const lineItem = (
  id: string,
  over: Partial<LineItem> = {}
): LineItem => ({
  kind: 'line',
  id,
  x: 0,
  y: 0,
  w: 220,
  h: 4,
  color: '#393939',
  ...over,
})

/** A group; its members name it in frameId (settleScene fits it to them). */
export const groupItem = (
  id: string,
  over: Partial<GroupItem> = {}
): GroupItem => ({ kind: 'group', id, x: 0, y: 0, w: 1, h: 1, ...over })

export type Shown = {
  cv: CanvasApi
  /** The scene as the user's edits left it. */
  scene: () => Scene
  /** Every edit the canvas sent. */
  edits: SceneEdit[]
  /** The page changes the scene (another tab, the drawing). */
  set: (next: Scene) => string[]
  /** Picture files in memory, by "<file id>:<size>". */
  files: Map<string, string>
  /** The canvas takes this size (its pane opening, the window). */
  resizeTo: (w: number, h: number) => void
}

const made: CanvasApi[] = []

/** Destroys the canvases made since the last call. */
export function cleanUp() {
  for (const cv of made.splice(0)) cv.destroy()
  document.body.replaceChildren()
}

export function showScene(
  first: Scene,
  opts: CanvasOptions & {
    camera?: Camera | null
    /** Width and height in px (default 1000 × 600). */
    size?: [number, number]
    /** Files in memory: default every picture's full file. */
    files?: Map<string, string>
  } = {}
): Shown {
  const root = document.createElement('div')
  document.body.append(root)
  let current = first
  const edits: SceneEdit[] = []
  const files =
    opts.files ??
    new Map(
      first.items.flatMap((it) =>
        it.kind === 'image' && it.img
          ? [[`${it.img.id}:full`, `blob:${it.img.id}`] as const]
          : []
      )
    )
  // jsdom has no layout: the size is set by hand, through ResizeObserver.
  let resized = () => {}
  const real = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver')
  Object.defineProperty(globalThis, 'ResizeObserver', {
    configurable: true,
    writable: true,
    value: class {
      constructor(cb: () => void) {
        resized = cb
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  })
  const cv = createCanvas(root, {
    autoFocus: false,
    fileUrl: (it, size) =>
      (it.img && files.get(`${it.img.id}:${size}`)) || null,
    loadFile: async (it, size) =>
      (it.img && files.get(`${it.img.id}:${size}`)) || null,
    onCommit: (edit) => {
      edits.push(edit)
      const was = current
      current = edit(current)
      cv.setScene(current)
      return current !== was
    },
    ...opts,
  })
  if (real) Object.defineProperty(globalThis, 'ResizeObserver', real)
  else Reflect.deleteProperty(globalThis, 'ResizeObserver')
  made.push(cv)
  const resizeTo = (w: number, h: number) => {
    Object.defineProperty(cv.el, 'clientWidth', {
      value: w,
      configurable: true,
    })
    Object.defineProperty(cv.el, 'clientHeight', {
      value: h,
      configurable: true,
    })
    resized()
  }
  const [w, h] = opts.size ?? [1000, 600]
  resizeTo(w, h)
  cv.reset(
    first,
    opts.camera === undefined ? { x: 0, y: 0, s: 1 } : opts.camera
  )
  return {
    cv,
    scene: () => current,
    edits,
    set: (next) => {
      current = next
      return cv.setScene(next)
    },
    files,
    resizeTo,
  }
}

/**
 * The next animation frame: a gesture's pointer moves are drawn there (at
 * most once a frame), as the user sees them.
 */
export const nextFrame = () =>
  new Promise<void>((r) => requestAnimationFrame(() => r()))

/** The element showing an object: a picture's or a frame's. */
export const elOf = (cv: CanvasApi, id: string) =>
  cv.el.querySelector<HTMLElement>(
    `[data-cv-id="${id}"], [data-cv-group="${id}"]`
  )

/** Where an object is drawn (world units), read from its element. */
export function drawnBox(cv: CanvasApi, id: string) {
  const el = elOf(cv, id)
  if (!el) return null
  const m = /translate3d\(([-\d.e]+)px, ?([-\d.e]+)px/.exec(el.style.transform)
  return {
    x: Number(m?.[1]),
    y: Number(m?.[2]),
    w: Number.parseFloat(el.style.width),
    h: Number.parseFloat(el.style.height),
  }
}

/** Reads a screen box from an element's translate3d, width and height. */
function boxOf(el: HTMLElement) {
  const m = /translate3d\(([-\d.e]+)px, ?([-\d.e]+)px/.exec(el.style.transform)
  return {
    x: Number(m?.[1]),
    y: Number(m?.[2]),
    w: Number.parseFloat(el.style.width),
    h: Number.parseFloat(el.style.height),
  }
}

/** The selection outlines drawn (screen px), once the frame is drawn. */
export const outlines = (cv: CanvasApi) =>
  [
    ...cv.el.querySelectorAll<HTMLElement>(
      '.bd-cv-selwrap > .bd-cv-sel:not(.is-union)'
    ),
  ]
    .filter((el) => el.style.display !== 'none')
    .map(boxOf)

/** The selected ids, as the page hears of them. */
export const selected = (cv: CanvasApi) => [...cv.getSelection()].sort()

/** The pictures' ids in the order their elements stack. */
export const stackOrder = (cv: CanvasApi) =>
  [...cv.el.querySelectorAll<HTMLElement>('.bd-cv-node')].map(
    (el) => el.dataset.cvId
  )

/** A pointer press, move or release on `target` at screen point x, y. */
export function pointer(
  target: Element,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  x: number,
  y: number,
  init: PointerEventInit = {}
) {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      ...init,
    })
  )
}

/** Presses on `target` at `from`, moves in a few steps to `to`; `release` lets go. */
export function drag(
  cv: CanvasApi,
  target: Element,
  from: [number, number],
  to: [number, number],
  release = true
) {
  pointer(target, 'pointerdown', ...from)
  for (let k = 1; k <= 4; k++) {
    const x = from[0] + ((to[0] - from[0]) * k) / 4
    const y = from[1] + ((to[1] - from[1]) * k) / 4
    pointer(cv.el, 'pointermove', x, y)
  }
  if (release) pointer(cv.el, 'pointerup', ...to)
}
