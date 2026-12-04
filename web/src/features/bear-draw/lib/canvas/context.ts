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
import type {
  FrameItem,
  GroupItem,
  ImageItem,
  Item,
  ItemKind,
  LineItem,
  Scene,
  ShapeItem,
  TextItem,
} from '../../types'
import type { Pool } from './dom'
import type { HomeToolId, ToolOpening, ToolPrefs } from './image-tools'
import type { CanvasLabels } from './labels'
import type {
  ActionPayload,
  ActionSpec,
  Camera,
  CommitBurst,
  CanvasOptions,
  CanvasTheme,
  FocusOptions,
  MakeTool,
  MarkStore,
  MenuItem,
  NodeStatus,
  Point,
  ReadOnly,
  Rect,
  SceneEdit,
  Tool,
  UV,
} from './types'

/*
 * Internal state of one canvas. The modules (view, nodes, pointer, marks…)
 * share this context; calls between modules go through `fx`, filled by
 * createCanvas, so the modules never import each other.
 *
 * A record holds the object it shows (`it`: the scene's, or what a gesture
 * makes of it), its elements, and what belongs to showing it only: where
 * it is drawn (its box, or under the pointer while it is held), the files
 * read for it, decode tokens.
 */

export type MarkRec = {
  n: number
  pts: UV[]
  closed: boolean
  note: string
  /** Badge position (0–1). */
  ax: number
  ay: number
}

export type NodeRec = {
  id: string
  it: ImageItem
  /** What it shows: a finished picture waits until a file of it is read. */
  status: NodeStatus
  /** The stored picture its files belong to. */
  file: string | null
  /** Object URLs of its files, once read. */
  thumb: string | null
  full: string | null
  /** Files being read for it now ("<file>:<size>"). */
  reading: Set<string>
  /** Width of the decoded thumbnail (0 until it has shown). */
  thumbW: number
  /** The file being decoded to replace what is shown. */
  want: string | null
  /** Where it is drawn (world): its box, or where a gesture shows it. */
  ax: number
  ay: number
  dw: number
  dh: number
  marks: MarkRec[]
  el: HTMLDivElement
  media: HTMLDivElement
  svg: SVGSVGElement | null
  imgEl: HTMLImageElement | null
  /** The file now on screen. */
  shown: string | null
  /** Bumps on every render so late image decodes are dropped. */
  tok: number
  /** Width and height last written to the element. */
  sizedW: number
  sizedH: number
  /** 调色: which adjusted part it shows (media.ts), and its URL once made. */
  adjKey: string | null
  adj: string | null
  /** The file it last showed an adjusted part of: its parts go with it. */
  adjFile: string | null
  dead: boolean
}

export type FrameRec = {
  id: string
  it: FrameItem
  /** Where it is drawn: its box, or where a gesture shows it. */
  x: number
  y: number
  w: number
  h: number
  el: HTMLDivElement
  tEl: HTMLDivElement
}

/** A text, shape, line or group: one element at its box (objects.ts). */
export type ObjRec = {
  id: string
  it: TextItem | ShapeItem | LineItem | GroupItem
  /** Where it is drawn: its box, or where a gesture shows it. */
  x: number
  y: number
  w: number
  h: number
  el: HTMLDivElement
}

/** How one kind of object is shown (see kinds in canvas.ts). */
export type KindView = {
  /** Shows a new object. */
  add: (it: Item) => void
  /**
   * Draws it from this object, at `at` instead of its box when the user
   * holds it; true when it now shows elsewhere or at another size.
   */
  update: (it: Item, at?: Point) => boolean
  remove: (id: string) => void
  has: (id: string) => boolean
  /** The ids it shows. */
  ids: () => Iterable<string>
  /** The element that stacks with the others, in the scene's order. */
  el: (id: string) => HTMLElement | undefined
}

/**
 * What releasing a gesture now would make of a scene: the scene, and
 * where the pictures the user holds are drawn meanwhile (under the
 * pointer; `scene` has them where they land).
 */
export type Preview = {
  scene: Scene
  held?: ReadonlyMap<string, Point>
}

/** A gesture's change of any scene; pure, so the same scene gives the same preview. */
export type Shaper = (scene: Scene) => Preview

export type Corner = 'nw' | 'ne' | 'sw' | 'se'

export type PanGesture = { type: 'pan'; last: Point }
/** A touch, or any press when only looking: a tap selects, a move pans. */
export type TapGesture = {
  type: 'tap'
  start: Point
  last: Point
  node: NodeRec | null
  /** The text, shape, line or group pressed (a group for its members). */
  obj: string | null
  /** The frame whose title was pressed. */
  title: string | null
  shift: boolean
  moved: boolean
}
export type MarqueeGesture = {
  type: 'marquee'
  start: Point
  base: Set<string>
  moved: boolean
}
/** Where dragged pictures would drop: a frame and the place among its pictures. */
export type DropPlace = { frameId: string; index: number }

/*
 * The gestures that change the scene keep only what the pointer did and
 * what they noted when they began; what that makes of the scene is worked
 * out from the newest scene each time (drag.ts, shaper).
 */

export type DragGesture = {
  type: 'drag'
  /** Screen points. */
  start: Point
  last: Point
  /** The pictures held, in reading order. */
  ids: string[]
  /** The one pressed: it stays under the pointer. */
  primary: string
  /** Where each was when pressed (world). */
  orig: ReadonlyMap<string, Point>
  /** How far the pointer moved since (world). */
  dx: number
  dy: number
  started: boolean
  /** Click on one of several selected: select only it if it doesn't move. */
  collapse: string | null
  to: DropPlace | null
  /** The frames there when it began; frames that came since are no drop place. */
  frames0: ReadonlySet<string>
}
export type FrameDragGesture = {
  type: 'fdrag'
  id: string
  start: Point
  /** Where the frame was when pressed (world). */
  ox: number
  oy: number
  dx: number
  dy: number
  moved: boolean
  frames0: ReadonlySet<string>
}
export type ResizeGesture = {
  type: 'resize'
  id: string
  corner: Corner
  /** The corner that stays (world). */
  ax: number
  ay: number
  /** The pointer (world), once it moved. */
  at: Point | null
  frames0: ReadonlySet<string>
}
/**
 * Moving a selection that is not pictures alone: everything selected moves
 * with what it holds, locked objects stay, objects go into or out of the
 * frames they end up wholly inside or outside.
 */
export type MoveGesture = {
  type: 'move'
  start: Point
  last: Point
  /** The selection when pressed. */
  ids: string[]
  /** The object pressed: it stays under the pointer. */
  primary: string
  /** Where it was when pressed (world). */
  ox: number
  oy: number
  dx: number
  dy: number
  started: boolean
  /** A click (no move) selects only this: one of several, or a group's member. */
  collapse: string | null
  frames0: ReadonlySet<string>
}
/**
 * Resizing one object that is not a picture by its bottom-right corner,
 * along its own sides when it is turned; a group scales what it holds.
 */
export type SizeGesture = {
  type: 'size'
  id: string
  /** Screen point pressed. */
  start: Point
  /** The object's box and turn when pressed. */
  from: { x: number; y: number; w: number; h: number; rotation?: number }
  /** How far the pointer moved since (world). */
  dx: number
  dy: number
  moved: boolean
  frames0: ReadonlySet<string>
}
/** Turning one object about its centre; Shift keeps to 15° steps. */
export type RotateGesture = {
  type: 'rotate'
  id: string
  /** The object's centre when pressed (world). */
  center: Point
  /** The pointer's angle around the centre when pressed (radians). */
  a0: number
  /** The object's turn when pressed (degrees). */
  r0: number
  /** The turn now, 0 ≤ deg < 360; null until the pointer moves. */
  deg: number | null
  frames0: ReadonlySet<string>
}
/** Gestures that change the scene. */
export type EditGesture =
  | DragGesture
  | FrameDragGesture
  | ResizeGesture
  | MoveGesture
  | SizeGesture
  | RotateGesture
export type MarkGesture = {
  type: 'mark'
  n: NodeRec
  pts: UV[]
  /** Where the stroke began, for a box. */
  from: UV
  last: Point
  path: SVGPathElement
  halo: SVGPathElement
}
export type PinchGesture = { type: 'pinch'; d0: number; s0: number; wm: Point }
export type Gesture =
  | PanGesture
  | TapGesture
  | MarqueeGesture
  | DragGesture
  | FrameDragGesture
  | ResizeGesture
  | MoveGesture
  | SizeGesture
  | RotateGesture
  | MarkGesture
  | PinchGesture

/** One picture of 对比: what it shows, and that picture's pixel size. */
export type CompareSide = { src: string; w: number; h: number }

export type CompareState = {
  el: HTMLDivElement
  A: NodeRec
  B: NodeRec
  /** The pictures shown: full files, or as they look (pictureBlob). */
  a: CompareSide
  b: CompareSide
  /** Of those, the object URLs made for the comparison: they go with it. */
  made: string[]
  same: boolean
  mode: 'slide' | 'side'
  p: number
  /** Gets the focus back when the comparison closes. */
  opener: HTMLElement | null
}

/**
 * Text typed on the canvas: a text object's own element made editable, or
 * a new text not in the scene until it is committed.
 */
export type TextEdit = {
  /** The text object; null for a new one. */
  id: string | null
  el: HTMLElement
  /** Where a new text goes (world). */
  at: Point
  old: string
  /** A turned text is typed in this box over the canvas instead. */
  pop?: HTMLElement
}

/** Objects copied (⌘C) to paste on the canvas of the same project. */
export type Clip = {
  /** The project shown when they were copied (Ctx.epoch). */
  epoch: number
  /** What was copied with everything inside it, in stacking order. */
  items: Item[]
  /** The copied objects that no other copied object holds. */
  roots: string[]
  /** Pastes so far: each lands a little further down and right. */
  pastes: number
  /** Written to the clipboard: a paste brings these back only while it is there. */
  token: string
}

/** The picture tools that open on one picture (image-bar.ts). */
export type PictureToolKind =
  | 'transform'
  | 'crop'
  | 'adjust'
  | 'vectorize'
  | 'quick'
  | 'text'
  | 'split'

/**
 * The one picture tool open, on one picture (image-bar.ts): 翻转与旋转 or
 * 裁剪 on its toolbar, 调色's and 改文字's panel beside it, 矢量化's
 * dialog, 快捷编辑's panel in the toolbar's place, 拆分图层 while it
 * works. Opening
 * one ends the one before. Whenever the scene, the selection, read-only,
 * the tool or the project changes, checkPicture decides whether it still
 * fits, and endPicture is the one way it ends. The session itself is the
 * ticket: what comes back late for it (its code, pixels, 自动, a worker)
 * is dropped unless it is still `c.picture`.
 */
export type PictureSession = {
  kind: PictureToolKind
  id: string
  /**
   * The picture the tool works on: while its code loads, the newest one
   * (the tool opens on that); then as it was when the tool opened.
   */
  seen: ImageItem
  /** The tool once its code has loaded; 翻转与旋转 has none. */
  tool: PictureTool | null
}

/** What a picture tool is given when it opens (crop.ts, adjust-panel.ts, vectorize.ts). */
export type PictureOpen = {
  /** The picture it works on. */
  seen: ImageItem
  /** Its session is still the one open. */
  live: () => boolean
  /** Ends its session (endPicture). */
  end: () => void
}

/** A loaded picture tool. */
export type PictureTool = {
  /** 裁剪's form; image-bar.ts puts it on the toolbar. */
  bar?: HTMLElement
  /** The form's first field takes the focus (once it is on the toolbar). */
  focus?: () => void
  /** A dialog: the canvas leaves the keys alone. */
  modal?: boolean
  /**
   * A press on the canvas off the tool's own elements; true when the tool
   * takes it (the canvas then does nothing with it).
   */
  press?: (e: PointerEvent) => boolean
  /** The picture changed in ways the tool follows (调色 undone, mirrored). */
  sync?: (it: ImageItem) => void
  /** Keeps the box's lines and handles their screen size (each frame). */
  place?: () => void
  /** Esc: what was typed is dropped (the tool then ends). */
  cancel?: () => void
  /** Takes the tool away; what was not saved is dropped. Called once, by endPicture. */
  close: () => void
}

export type MenuAt = {
  x: number
  y: number
  align?: 'center' | 'right'
  above?: boolean
}

export type Dom = {
  root: HTMLElement
  el: HTMLDivElement
  grid: HTMLDivElement
  world: HTMLDivElement
  nodesL: HTMLDivElement
  titlesL: HTMLDivElement
  hov: HTMLDivElement
  hovLabel: HTMLDivElement
  selL: HTMLDivElement
  mq: HTMLDivElement
  sizeL: HTMLDivElement
  tb: HTMLDivElement
  /** On the toolbar: where the page puts its controls for the selection. */
  tbProps: HTMLDivElement
  /** On the toolbar: the action buttons. */
  tbActs: HTMLDivElement
  unionBox: HTMLDivElement
  handles: HTMLDivElement[]
  /** A turned object's own outline (selection-view.ts). */
  turnBox: HTMLDivElement
  /** The rotation handle. */
  rot: HTMLDivElement
  ui: HTMLDivElement
  tools: HTMLDivElement
  toolBtns: HTMLButtonElement[]
  uploadBtn: HTMLButtonElement
  generatorBtn: HTMLButtonElement
  assetsBtn: HTMLButtonElement
  /** 导出 PNG, then 更多导出格式 (not on narrow cards). */
  exportPngBtn: HTMLButtonElement
  exportMoreBtn: HTMLButtonElement
  /** The bar at the bottom left: background, layers, undo, redo, zoom. */
  foot: HTMLDivElement
  bgBtn: HTMLButtonElement
  layersBtn: HTMLButtonElement
  undoBtn: HTMLButtonElement
  redoBtn: HTMLButtonElement
  miniBtn: HTMLButtonElement
  zoomBtn: HTMLButtonElement
  zoomPct: HTMLSpanElement
  miniBox: HTMLDivElement
  miniCv: HTMLCanvasElement
  panel: HTMLDivElement
  toastEl: HTMLDivElement
  dropEl: HTMLDivElement
  dropTxt: HTMLSpanElement
  probe: HTMLSpanElement
  boxPool: Pool
  badgePool: Pool
  ghostPool: Pool
}

/** Functions one module offers the others (see createCanvas). */
export type Fx = {
  kinds: Partial<Record<ItemKind, KindView>>
  setScene: (scene: Scene, mine?: boolean) => string[]
  reset: (scene: Scene, camera: Camera | null, marks?: MarkStore) => void
  /**
   * Sends the user's change to the page (once, on release); `select`: what
   * is selected once it shows (default: the selection now). False when it
   * was not sent (only looking) or the page found it changed nothing.
   */
  commit: (
    edit: SceneEdit,
    select?: readonly string[],
    burst?: CommitBurst
  ) => boolean
  /**
   * A picture tool's edit (裁剪, 调色, 翻转与旋转): sent also while only
   * the pictures' tools may change the canvas (narrow cards).
   */
  commitPicture: (edit: SceneEdit) => void
  /**
   * Draws the scene, or what the gesture makes of it; `page`: the page
   * gave a new scene. Returns the ids shown now and not before.
   */
  show: (page?: boolean) => string[]
  /**
   * The one way a gesture ends: 'commit' keeps what it did (a release),
   * 'cancel' drops it. Either way the canvas then shows the scene.
   */
  endGesture: (how: 'commit' | 'cancel') => void
  /** The pointer moved during a gesture: shown again in the next frame. */
  reshow: () => void
  invalidate: () => void
  /** A timeout that destroy clears. */
  later: (fn: () => void, ms: number) => void
  frame: () => void
  moving: () => void
  flowing: () => void
  settle: () => void
  /** The camera or its fitting changed: reported once it rests. */
  cameraChanged: () => void
  flushCamera: (send?: boolean) => void
  toast: (message: string, ms?: number) => void
  hideToast: () => void
  setSel: (ids: string[] | string | null) => void
  setTool: (tool: Tool) => void
  setReadOnly: (mode: ReadOnly) => void
  setSteps: (steps: { undo: boolean; redo: boolean }) => void
  placeNode: (n: NodeRec) => void
  placeFrame: (g: FrameRec) => void
  setTitle: (g: FrameRec) => void
  renderMedia: (n: NodeRec, reveal: boolean) => void
  /**
   * The one way a picture's look changes: its object changed or a file of
   * it was read (see media.ts).
   */
  refreshPicture: (n: NodeRec, redraw: boolean, reveal: boolean) => void
  /** The full picture's object URL, read first when needed. */
  fullUrl: (n: NodeRec) => Promise<string | null>
  stopCam: () => void
  zoomAt: (px: number, py: number, scale: number) => void
  animateCam: (to: Camera, duration?: number) => void
  focus: (target: string[] | string | null, opt?: FocusOptions) => void
  scheduleFocus: () => void
  sharpen: () => void
  /** Shows a picture's 调色, or its files again; `gone`: it leaves. */
  syncAdjusted: (n: NodeRec, gone?: boolean) => void
  keepFraming: () => void
  zoomTo: (scale: number, opt?: { animate?: boolean }) => void
  zoomIn: () => void
  zoomOut: () => void
  fit: () => void
  startDrag: (n: NodeRec, pt: Point, collapse: string | null) => void
  dragMove: (g: DragGesture, pt: Point) => void
  startFrameDrag: (g: FrameRec, pt: Point) => void
  frameDragMove: (g: FrameDragGesture, pt: Point) => void
  startMove: (id: string, pt: Point, collapse: string | null) => void
  moveMove: (g: MoveGesture, pt: Point) => void
  startResize: (corner: Corner) => void
  resizeMove: (g: ResizeGesture, pt: Point) => void
  startSize: (pt: Point) => void
  sizeMove: (g: SizeGesture, pt: Point) => void
  startRotate: (pt: Point) => void
  rotateMove: (g: RotateGesture, pt: Point, snap: boolean) => void
  /** Where the dragged pictures would drop, for the pointer now. */
  aim: () => void
  /** What the gesture makes of a scene; null while it changes nothing. */
  shaper: (g: Gesture) => Shaper | null
  /** None of what the gesture holds is in this scene. */
  lost: (g: Gesture, scene: Scene) => boolean
  editEnd: (g: EditGesture, keep: boolean) => void
  marqueeMove: (g: MarqueeGesture, pt: Point) => void
  loadMarks: (n: NodeRec) => void
  saveMarks: (n: NodeRec) => void
  renderMarks: (n: NodeRec) => void
  startMark: (n: NodeRec, pt: Point) => void
  markMove: (g: MarkGesture, pt: Point) => void
  /** `keep`: the stroke becomes a mark. */
  markEnd: (g: MarkGesture, keep: boolean) => void
  undoMark: () => void
  clearMarks: (id?: string) => void
  renderPanel: () => void
  act: (id: string, extra?: Partial<ActionPayload>) => void
  startPick: (id: string) => void
  /** Picking a reference (CanvasApi.pickPicture): resolves with its id. */
  pickReference: () => Promise<string | null>
  /** Ends picking; a reference being picked resolves with null. */
  cancelPick: () => void
  closeMenu: (restore?: boolean, ring?: boolean) => void
  openMenu: (
    items: MenuItem[],
    at: MenuAt,
    head?: HTMLElement | null,
    key?: string,
    trigger?: HTMLElement | null
  ) => void
  openMore: (p: ActionPayload) => void
  onContextMenu: (e: MouseEvent) => void
  startRename: (gid: string) => void
  commitRename: () => void
  /** A press with a creation tool at world point `at`. */
  make: (tool: MakeTool, at: Point) => void
  editText: (id: string) => void
  commitText: () => void
  dropText: () => void
  /** A command on the selection (commands.ts); false when it is none. */
  command: (id: string) => boolean
  /** Arrow keys: moves the selection; false when nothing moves. */
  nudge: (dx: number, dy: number) => boolean
  /** Tab: selects the next object (back: the one before); false past the end. */
  tabTo: (back: boolean) => boolean
  /** Copies the selection to paste on this canvas, marked on `clipboard`. */
  copy: (clipboard?: Pick<DataTransfer, 'setData'> | null) => boolean
  /** Pastes what was copied; `token`: what the clipboard holds (null: unknown). */
  paste: (token?: string | null) => boolean
  /** `original`: `a` shows its file as drawn (对比原图), not as it looks. */
  compare: (
    a: string,
    b: string,
    quiet?: boolean,
    original?: boolean
  ) => boolean
  closeCompare: (instant?: boolean) => void
  /** The canvas goes: 对比, and any fading out, let their files go now. */
  dropCompare: () => void
  renderCompare: () => void
  setMini: (on: boolean) => void
  drawMini: () => void
  readColors: () => void
  applyTheme: (theme: CanvasTheme) => void
  /** Shows the scene's background (or the theme's). */
  paintBackground: () => void
  /** The editable picture toolbar (image-bar.ts). */
  fillPictureBar: (n: NodeRec, actions: ActionSpec[]) => void
  pictureKey: (n: NodeRec) => string
  /** Ends the picture tool open, if any (the one way it ends). */
  endPicture: () => void
  /** Ends the picture tool open when it no longer fits the canvas. */
  checkPicture: () => void
  /** Opens a tool on a picture from outside the canvas (CanvasApi.openTool). */
  openTool: (id: string, tool: HomeToolId) => ToolOpening
}

/**
 * The next finished picture clicked: compared with the picture picked for
 * 对比, or handed to the page as a reference (图像生成器's 从画布选择).
 */
export type PickTarget =
  | { kind: 'compare'; id: string }
  | { kind: 'reference'; done: (id: string | null) => void }

export type Ctx = {
  o: CanvasOptions
  L: CanvasLabels
  d: Dom
  /** The scene shown: the newest the page gave. */
  scene: Scene
  nodes: Map<string, NodeRec>
  frames: Map<string, FrameRec>
  objs: Map<string, ObjRec>
  /** Frame ids, bottom to top. */
  gOrder: string[]
  /** Each frame's picture ids in its order. */
  kids: Map<string, string[]>
  /** Files that are not stored ("<file id>:<size>"); not asked for again. */
  missing: Set<string>
  marks: MarkStore
  readOnly: boolean
  /** While read-only, a finished picture's tools still change it (narrow cards). */
  pictureTools: boolean
  /** There is a step to undo, one to redo (setSteps). */
  steps: { undo: boolean; redo: boolean }
  cam: Camera
  /** Canvas size in px. */
  W: number
  H: number
  /** Canvas position on the page. */
  rect: { left: number; top: number }
  sel: Set<string>
  tool: Tool
  G: Gesture | null
  /** The gesture moved since it was last shown. */
  stale: boolean
  hoverId: string | null
  hoverG: string | null
  /** The next finished picture clicked is picked (see PickTarget). */
  pick: PickTarget | null
  /** 圈选 draws free-hand circles or boxes. */
  markShape: 'free' | 'box'
  /** The marks 「清空」 just removed and their picture: 撤销 brings them back. */
  markCleared: { id: string; marks: MarkRec[] } | null
  raf: number
  camAnim: number
  /** Bumps when another project opens: results asked for before are dropped. */
  epoch: number
  /** Timeouts of fx.later, cleared by destroy. */
  later: Set<number>
  timers: {
    mov: number
    cam: number
    flow: number
    toast: number
    focus: number
    settle: number
  }
  /** New frames pull the camera along for a moment. */
  follow: { ids: string[]; until: number } | null
  /**
   * What the camera was last fitted to ('all' or ids). The camera fits it
   * again whenever the canvas changes size, until the user moves it.
   */
  fitTarget: string[] | 'all' | null
  settleUntil: number
  camInit: boolean
  /** Showing a project as it opens: nothing animates in or pulls the camera. */
  quiet: boolean
  alive: boolean
  spaceDown: boolean
  pointerInside: boolean
  miniOn: boolean
  miniMap: { b: Rect; k: number; ox: number; oy: number } | null
  miniDrag: { b: Rect | null; sx: number; sy: number; moved: boolean } | null
  menuEl: HTMLDivElement | null
  /** Gets the focus back when the menu closes. */
  menuOpener: HTMLElement | null
  cmp: CompareState | null
  /** The 对比 waiting for its full pictures: only the last one asked opens. */
  cmpAsk: object | null
  renaming: { g: FrameRec; nm: HTMLElement; old: string } | null
  editing: TextEdit | null
  clip: Clip | null
  /** Selection the toolbar was built for. */
  tbKey: string
  /** The picture bar the view last made room for (toolbar.ts placePictureBar). */
  tbRoom: string
  /** A toolbar action to focus once the toolbar shows again. */
  tbFocus: string | null
  tbW: number
  tbH: number
  /** The page changed its controls on the toolbar: measure it again. */
  tbStale: boolean
  zoomTxt: string
  theme: CanvasTheme
  themeExplicit: boolean
  touches: Map<number, Point>
  /** Safari trackpad pinch. */
  gesture: { s: number; p: Point | null }
  /** Minimap colours, read from the tokens. */
  colors: { ink: string; accent: string }
  /** The picture toolbar's pinned tools (image-tools.ts). */
  toolPrefs: ToolPrefs
  /** The picture tool open. */
  picture: PictureSession | null
  /**
   * 自定义工具栏 or 导出 is open: the canvas leaves the keys alone. Closing
   * gives the focus back to what opened it unless `refocus` is false;
   * `refresh` shows it again for the scene now (导出).
   */
  dialog: { close: (refocus?: boolean) => void; refresh?: () => void } | null
  fx: Fx
}
