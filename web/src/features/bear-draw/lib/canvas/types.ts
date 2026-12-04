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
import type { FrameItem, ImageItem, ImageRef, Ratio, Scene } from '../../types'
import type { TextLine } from '../text-edit'
import type { HomeToolId, ToolOpening } from './image-tools'
import type { CanvasLabels } from './labels'

/*
 * Public types of the infinite canvas (lib/canvas/canvas.ts). The canvas
 * shows a scene it is given and never keeps its own copy of the objects:
 * what the user changes comes back as an edit for the page to apply to
 * its newest scene. World units are picture pixels at 100%; screen points
 * are px inside the canvas.
 */

/** What a picture on the canvas shows; 'stopped' shows as 'failed'. */
export type NodeStatus = 'pending' | 'ready' | 'failed'
/** The creation tools: a press on the canvas puts one of these there. */
export type MakeTool = 'text' | 'rect' | 'ellipse' | 'line' | 'frame'
export type Tool = 'select' | 'hand' | 'mark' | MakeTool
export type CanvasTheme = 'light' | 'dark'
export type Camera = { x: number; y: number; s: number }
export type Point = { x: number; y: number }
export type Rect = { x: number; y: number; w: number; h: number }
/** A point on a picture, both coordinates 0–1. */
export type UV = [number, number]

/** A picture's small copy (shown zoomed out) or the picture itself. */
export type FileSize = 'thumb' | 'full'

/** A 圈选 mark as kept (points 0–1). */
export type MarkState = { pts: UV[]; closed: boolean; note: string }

/** A 圈选 mark handed to the page (points in picture pixels). */
export type MarkInfo = {
  n: number
  note: string
  closed: boolean
  points: Array<[number, number]>
}

/** Where 圈选 marks wait until they are sent, by picture id. */
/**
 * A line under a picture that was not drawn: words, or words with a link
 * (`link` opens `href` in a new tab).
 */
export type NoteLine =
  | string
  | { before: string; link: string; href: string; after: string }

export type MarkStore = {
  get: (id: string) => readonly MarkState[] | undefined
  set: (id: string, marks: MarkState[]) => void
}

/** A change the user made, applied to the newest scene on release. */
export type SceneEdit = (scene: Scene) => Scene

/**
 * Edits that make one step of 撤销 together, like a run of arrow-key
 * nudges: the same `op` on the same objects, each at most `within` ms
 * after the one before.
 */
export type CommitBurst = {
  op: string
  ids: readonly string[]
  at: number
  within: number
}

/** 'object': one text, shape, line or group. */
export type SelectionKind = 'frame' | 'image' | 'object' | 'multi'

/**
 * Built-in action ids: edit, cite, mark, compare, compare-source, download,
 * copy-prompt, more, retry, delete, delete-frame, delete-frame-all, export,
 * fit, rename, fit-all, zoom-100, upload, drop-files (also pasted files),
 * mark-done, undo, redo, export-png (⌘E and the tool bar's 导出 PNG: the
 * selection, else the canvas), export-more (the tool bar's 更多导出格式) and
 * export-selection (导出所选), and the commands on the selection (group,
 * ungroup, front, forward, backward, back, lock, duplicate, copy, paste).
 * For the page to do: background and layers (open its panel at `anchor`),
 * save (⌘S), export (导出这一组), chat (C), sent-prompt (what the image model
 * was sent), generator (the tool bar's 图像生成器). Pages may add their own.
 */
export type ActionId = string

export type ActionPayload = {
  ids: string[]
  kind: SelectionKind | null
  /** The pictures meant: the selected ones, or the selected frame's. */
  images: ImageItem[]
  /** Set when exactly one picture is meant. */
  image?: ImageItem
  frame?: FrameItem
  /** Under the toolbar button that was pressed (screen px). */
  anchor?: Point
  /** Where files were dropped or the menu was opened (world units). */
  worldPoint?: Point
  files?: File[]
  /** mark-done: the marks and the picture with them drawn on (PNG). */
  marks?: MarkInfo[]
  png?: Blob | null
  /** The picture could not be read; png holds only the marks. */
  marksOnly?: boolean
  /** rename: the new frame title. */
  title?: string
  /** save-svg: 矢量化's picture (image/svg+xml). */
  svg?: Blob
  /** edit from a picture tool: its sentence for the chat's box (M-01 … M-07). */
  prompt?: string
}

/** 快捷编辑's change of one picture, for the page to draw (M-20 … M-25). */
export type QuickEditRequest = {
  /** The picture as it is now; it goes out as it looks. */
  it: ImageItem
  /** What the user typed. */
  text: string
  /**
   * Where the new picture waits (world), as big as it waits: right of the
   * picture, top edges level, as wide, at `ratio` (quick-edit.ts
   * quickEditBox).
   */
  box: Rect
  /** The ratio of the list nearest the picture's: the new one's. */
  ratio: Ratio
  /** The panel is still there to say why it failed (else the page says it). */
  open: () => boolean
}

export type QuickEditResult =
  | { status: 'done'; id: string }
  | { status: 'failed'; lines: readonly NoteLine[] }
  /** Its waiting picture was deleted, or the project was. */
  | { status: 'cancelled' }

/** 改文字's reading of one picture (M-10, M-13). */
export type ReadTextResult =
  /** Its lines, and the picture as it looks as they were read in it (PNG). */
  | { status: 'done'; lines: readonly TextLine[]; png: Blob }
  | { status: 'failed'; lines: readonly NoteLine[] }
  | { status: 'cancelled' }

/** 改文字's changes of one picture, for the page to draw (M-12). */
export type TextEditRequest = {
  /** The picture as it was read. */
  it: ImageItem
  /** What the image model is told (text-edit.ts textEditBrief). */
  brief: string
  /** The picture as the words were read in it: what goes out. */
  png: Blob
  /** The panel is still there to say why it failed (else the page says it). */
  open: () => boolean
}

/** See CanvasOptions.readOnly. */
export type ReadOnly = boolean | 'pictures'

/** A button of the floating toolbar. */
export type ActionSpec = {
  id: ActionId
  label: string
  /** SVG markup. */
  icon?: string
  title?: string
  primary?: boolean
  iconOnly?: boolean
  /** Picture states it shows for (default: ready only). */
  statuses?: NodeStatus[]
  /** Several pictures: only for exactly this many. */
  exactly?: number
  /** Several pictures: only for this many or fewer, all of them finished. */
  upTo?: number
}

export type MenuItem =
  | { sep: true }
  | {
      sep?: false
      id?: ActionId
      label: string
      /** Its tip, when it says more than the label. */
      title?: string
      /** SVG markup. */
      icon?: string
      kbd?: string
      danger?: boolean
      disabled?: boolean
      payload?: Partial<ActionPayload>
      /** Runs instead of the action. */
      run?: () => void
    }

export type FocusOptions = {
  animate?: boolean
  /** Do not zoom in further than this (default 1 = 100%). */
  maxScale?: number
  duration?: number
}

export type CanvasOptions = {
  /** UI text; English by default. */
  labels?: Partial<CanvasLabels>
  minimap?: boolean
  /** Move the camera to new frames (default true). */
  autoFocus?: boolean
  /**
   * Only looking: pan, zoom, select and the actions that leave the canvas
   * as it is (download, cite, compare, copy the prompt, export).
   * 'pictures' (narrow cards): that, and a finished picture's own tools
   * (裁剪, 调色, 翻转与旋转, 矢量化, 快捷编辑, and those that fill the
   * chat's box) on its toolbar.
   */
  readOnly?: ReadOnly
  imageActions?: ActionSpec[]
  frameActions?: ActionSpec[]
  multiActions?: ActionSpec[]
  /**
   * 快捷编辑: draws the change as one picture, without the planner; it is
   * on the canvas (shown) when this resolves done. Without it 快捷编辑 is
   * off.
   */
  quickEdit?: (request: QuickEditRequest) => Promise<QuickEditResult>
  /**
   * 改文字: reads the lines of words in the picture as it looks (the
   * signal: the panel closed). Without it, or editText, 改文字 is off.
   */
  readText?: (it: ImageItem, signal: AbortSignal) => Promise<ReadTextResult>
  /**
   * 改文字: draws the picture with its words changed, as one new picture
   * in the middle of the view; it is on the canvas when this resolves done.
   */
  editText?: (request: TextEditRequest) => Promise<QuickEditResult>
  /**
   * Stores a picture made on the canvas (拆分图层's layers, 合并图层's
   * picture). Without it those two are off.
   */
  storePicture?: (png: Blob) => Promise<ImageRef>
  /**
   * What one picture drawn from one picture at `ratio` is likely to cost
   * (USD), as 直接画一张 estimates it: 快捷编辑 and 改文字 show it on their
   * button. null, or none: not known.
   */
  estimateEdit?: (ratio: Ratio) => number | null
  /** Money in the picture menu and on those buttons (default "$0.034"). */
  formatCost?: (usd: number) => string
  /** What exported files are named after: the project's name. */
  exportName?: () => string
  /**
   * The set 导出 packs (套图打包) when nothing is selected: the one drawn
   * last with a finished picture; null, or none: no set to pack.
   */
  latestSet?: () => string | null
  /** Runs before the built-in behaviour; returning false skips it. */
  onAction?: (id: ActionId, payload: ActionPayload) => boolean | void
  /**
   * The user changed the canvas: apply `edit` to the newest scene and
   * show the result (setScene). Sent once, when the pointer is released.
   * `selection` is what is selected once the edit shows (a new object is).
   * `burst`: it joins the edit before it into one step of 撤销 (see
   * CommitBurst). False when the newest scene came out the same (the edit
   * did not apply there).
   */
  onCommit?: (
    edit: SceneEdit,
    selection: readonly string[],
    burst?: CommitBurst
  ) => boolean | void
  /**
   * The camera came to rest (debounced): where it is, or null while it
   * only follows fits (the next visit fits again).
   */
  onCamera?: (camera: Camera | null) => void
  /** The selection changed: the user's doing, select(), or its objects went. */
  onSelect?: (ids: string[]) => void
  /** A picture's file, once it is in memory. */
  fileUrl?: (it: ImageItem, size: FileSize) => string | null
  /** Reads a picture's file into memory (null when it is not stored). */
  loadFile?: (it: ImageItem, size: FileSize) => Promise<string | null>
  /** A picture's content was (re)drawn. */
  onRendered?: (el: HTMLElement, it: ImageItem, status: NodeStatus) => void
  /** Fills a waiting picture's slot (default: dots and "Drawing now"). */
  renderPending?: (slot: HTMLElement, it: ImageItem) => void
  /** Lines saying why a picture was not drawn (default: labels.failedNote). */
  failedNote?: (it: ImageItem) => readonly NoteLine[] | null
  /** Whether 实际生图提示词 has something to show (default: meta.sent). */
  sentPrompt?: (it: ImageItem) => boolean
  /**
   * Shows a finished picture over its waiting slot. `img` is already in
   * `media`; `old` goes away once the returned promise settles.
   */
  revealer?: (
    media: HTMLElement,
    img: HTMLImageElement,
    old: Element[],
    it: ImageItem
  ) => Promise<void> | null | undefined
}

export type CanvasApi = {
  el: HTMLDivElement
  /**
   * Empty, on the floating toolbar before its buttons: the page puts its
   * controls for the selection here. It shows, moves and hides with the
   * toolbar (hidden during gestures, while only looking for objects other
   * than pictures).
   */
  propsSlot: HTMLDivElement
  /**
   * Shows this scene. Objects keep their elements by id; only those whose
   * object is another reference are updated. Every object shows but
   * hidden ones (and what hidden frames and groups hold). Returns the ids
   * it shows now and did not before. `mine`: the user's own edit (undo,
   * redo, a panel), so new frames do not pull the camera along.
   */
  setScene: (scene: Scene, mine?: boolean) => string[]
  /**
   * Another project: its scene, its saved camera (null fits everything)
   * and where its 圈选 marks wait. A camera move not reported yet is
   * reported first (onCamera, for the last project); selection, gestures,
   * menus and the comparison go, and results still being read for the
   * last project are dropped.
   */
  reset: (scene: Scene, camera: Camera | null, marks?: MarkStore) => void
  select: (ids: string[] | string | null) => void
  getSelection: () => string[]
  /** Frames the given ids, or everything for 'all' / null. */
  focus: (ids: string[] | string | null, opt?: FocusOptions) => void
  setTool: (tool: Tool) => void
  getTool: () => Tool
  setReadOnly: (mode: ReadOnly) => void
  /** Whether 撤销 and 重做 have a step to take (their buttons are off without). */
  setSteps: (steps: { undo: boolean; redo: boolean }) => void
  zoomTo: (scale: number, opt?: { animate?: boolean }) => void
  zoomIn: () => void
  zoomOut: () => void
  fit: () => void
  getCamera: () => Camera
  setCamera: (camera: Camera, opt?: { animate?: boolean }) => void
  /**
   * Opens 对比原图 once the pictures are read: `a`, the original, as it was
   * drawn; `b` as it looks. False while either is not a finished picture
   * on the canvas.
   */
  compare: (a: string, b: string) => boolean
  /**
   * Selects picture `id` and opens `tool` on it, as its button does (the
   * home page's tools): 'wait' while the picture is not read in yet, 'no'
   * when the tool cannot work on it here.
   */
  openTool: (id: string, tool: HomeToolId) => ToolOpening
  closeCompare: () => void
  /**
   * The next finished picture the user clicks (a note asks for it; Esc, a
   * click on empty canvas or cancelPick resolve with null).
   */
  pickPicture: () => Promise<string | null>
  cancelPick: () => void
  /** The world point at the middle of the view. */
  viewCenter: () => Point
  clearMarks: (id?: string) => void
  setMinimap: (on: boolean) => void
  /** ms = 0 keeps it until the next toast. */
  toast: (message: string, ms?: number) => void
  setTheme: (theme: CanvasTheme) => void
  getTheme: () => CanvasTheme
  /** New UI text, e.g. after the language changed. */
  setLabels: (labels: Partial<CanvasLabels>) => void
  /** A gesture going on is dropped; a camera move not reported yet is reported. */
  destroy: () => void
}
