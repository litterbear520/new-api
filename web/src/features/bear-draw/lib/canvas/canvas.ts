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
import { useNightSeaStore } from '@/stores/night-sea-store'

import type { Scene } from '../../types'
import { createActions } from './actions'
import { createCamera } from './camera'
import { createCommands } from './commands'
import { createCompare } from './compare'
import type { Ctx, Fx } from './context'
import { createMaking } from './create'
import { createDrag } from './drag'
import { clamp, MAX_S, MIN_S } from './geometry'
import { createGroups } from './groups'
import { createImageBar } from './image-bar'
import { readToolPrefs } from './image-tools'
import { createInput } from './input'
import { DEFAULT_LABELS, mergeLabels } from './labels'
import { createMarkPanel } from './mark-panel'
import { createMarks } from './marks'
import { createMedia } from './media'
import { createMenuItems } from './menu-items'
import { createMenus } from './menus'
import { createMinimap } from './minimap'
import { createNodes } from './nodes'
import { createObjects } from './objects'
import { createPointer } from './pointer'
import { contentBounds, measure, toWorld } from './query'
import { createReconcile } from './reconcile'
import { createRename } from './rename'
import { createSelection } from './selection'
import type { CanvasApi, CanvasOptions, CanvasTheme, MarkState } from './types'
import { applyStaticLabels, buildDom } from './ui'
import { createView } from './view'
import { wireCanvas } from './wire'

/*
 * The drawing page's infinite canvas, framework-free. It shows the scene
 * the page gives it (setScene): frames hold sets of pictures in rows;
 * pictures can be dragged between frames or left free, resized, circled
 * (圈选), compared, downloaded; texts, shapes, lines and frames can be
 * made, selected, moved, resized and turned, texts typed in place;
 * objects can be grouped, restacked, locked, duplicated, copied and
 * pasted; a picture can be cropped, colour-adjusted, mirrored, turned and
 * vectorized from its toolbar, whose tools the user picks (on narrow cards
 * only those four, the canvas otherwise only looked at). What the user changes
 * goes back to the page as an edit of the scene (onCommit). See types.ts
 * for the API.
 */
export function createCanvas(
  root: HTMLElement,
  opts: CanvasOptions = {}
): CanvasApi {
  // Filled right below; the modules only call it after creation.
  const fx = {} as Fx
  // Until the page gives a store: kept while this canvas lives.
  const drafts = new Map<string, MarkState[]>()
  const empty: Scene = { v: 2, background: null, items: [] }
  const c: Ctx = {
    o: opts,
    L: mergeLabels(DEFAULT_LABELS, opts.labels),
    d: buildDom(root),
    scene: empty,
    nodes: new Map(),
    frames: new Map(),
    objs: new Map(),
    gOrder: [],
    kids: new Map(),
    missing: new Set(),
    marks: {
      get: (id) => drafts.get(id),
      set: (id, marks) => drafts.set(id, marks),
    },
    readOnly: false,
    pictureTools: false,
    steps: { undo: false, redo: false },
    cam: { x: 80, y: 80, s: 1 },
    W: 0,
    H: 0,
    rect: { left: 0, top: 0 },
    sel: new Set(),
    tool: 'select',
    G: null,
    stale: false,
    hoverId: null,
    hoverG: null,
    pick: null,
    markShape: 'free',
    markCleared: null,
    raf: 0,
    camAnim: 0,
    epoch: 0,
    later: new Set(),
    timers: { mov: 0, cam: 0, flow: 0, toast: 0, focus: 0, settle: 0 },
    follow: null,
    fitTarget: null,
    settleUntil: 0,
    camInit: false,
    quiet: false,
    alive: true,
    spaceDown: false,
    pointerInside: false,
    miniOn: !!opts.minimap,
    miniMap: null,
    miniDrag: null,
    menuEl: null,
    menuOpener: null,
    cmp: null,
    cmpAsk: null,
    renaming: null,
    editing: null,
    clip: null,
    tbKey: '',
    tbRoom: '',
    tbFocus: null,
    tbW: 0,
    tbH: 0,
    tbStale: false,
    zoomTxt: '',
    theme: 'light',
    themeExplicit: false,
    touches: new Map(),
    gesture: { s: 1, p: null },
    colors: { ink: '#111', accent: '#3b82f6' },
    toolPrefs: readToolPrefs(),
    picture: null,
    dialog: null,
    fx,
  }
  const d = c.d

  function applyTheme(theme: CanvasTheme) {
    c.theme = theme === 'dark' ? 'dark' : 'light'
    d.el.classList.toggle('bd-cv-dark', c.theme === 'dark')
    paintBackground()
    fx.readColors()
    fx.invalidate()
  }

  /**
   * The project's background (C-43), or the theme's while it has none:
   * the night sea shows only then.
   */
  function paintBackground() {
    const bg = c.scene.background
    d.el.style.background = bg ?? ''
    d.el.classList.toggle('has-bg', !!bg)
    // The night palette (base.css) for the canvas itself, under the night sea.
    d.el.classList.toggle(
      'bd-night',
      !bg && c.theme === 'dark' && useNightSeaStore.getState().on
    )
    const swatch = d.bgBtn.querySelector<HTMLElement>('.bd-cv-swatch')
    if (swatch) swatch.style.background = bg ?? ''
  }

  const nodes = createNodes(c)
  const groups = createGroups(c)
  const drag = createDrag(c)
  const pointer = createPointer(c)
  Object.assign(fx, {
    // How each kind of object is shown.
    kinds: {
      image: nodes.view,
      frame: groups.view,
      ...createObjects(c).kinds,
    },
    ...createReconcile(c),
    ...createView(c),
    ...createSelection(c),
    placeNode: nodes.placeNode,
    placeFrame: groups.placeFrame,
    setTitle: groups.setTitle,
    endGesture: pointer.endGesture,
    ...createMedia(c),
    ...createCamera(c),
    ...drag,
    ...createMarks(c),
    ...createMarkPanel(c),
    ...createActions(c),
    ...createMenus(c),
    ...createMenuItems(c),
    ...createRename(c),
    ...createMaking(c),
    ...createCommands(c),
    ...createCompare(c),
    ...createMinimap(c),
    ...createImageBar(c),
    applyTheme,
    paintBackground,
  } satisfies Fx)

  const unwire = wireCanvas(c, pointer, createInput(c), onResize)

  /**
   * The pane may still be opening (its width animates): until the user
   * moves the camera, every new size fits the content again.
   */
  function onResize() {
    const w = d.el.clientWidth
    const hh = d.el.clientHeight
    if (!w || !hh) return
    const resized = w !== c.W || hh !== c.H
    c.W = w
    c.H = hh
    measure(c)
    if (!c.camInit && contentBounds(c)) {
      c.camInit = true
      c.fitTarget ??= 'all'
    }
    if (resized && c.fitTarget) fx.focus(c.fitTarget, { animate: false })
    // More of the world may show: sharpen it once the size rests.
    else if (resized) fx.moving()
    if (c.cmp) fx.renderCompare()
    fx.invalidate()
  }

  // Follows the page theme until the page sets one (setTheme).
  const detectTheme = (): CanvasTheme =>
    document.documentElement.classList.contains('dark') &&
    root.closest('.bd-night')
      ? 'dark'
      : 'light'
  const mo = new MutationObserver(() => {
    if (!c.themeExplicit && detectTheme() !== c.theme) applyTheme(detectTheme())
    fx.readColors()
    fx.invalidate()
  })
  mo.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['class'],
  })

  // The page's controls on the toolbar changed: its size, at the next frame.
  const props = new MutationObserver(() => {
    c.tbStale = true
    fx.invalidate()
  })
  props.observe(d.tbProps, {
    childList: true,
    subtree: true,
    attributes: true,
    characterData: true,
  })

  applyStaticLabels(d, c.L)
  fx.setMini(c.miniOn)
  fx.setTool('select')
  fx.setReadOnly(opts.readOnly ?? false)
  applyTheme(detectTheme())

  function destroy() {
    if (!c.alive) return
    // A gesture going on changes nothing; a camera move not reported yet is.
    fx.endGesture('cancel')
    // Text being typed is kept, as when it loses the focus.
    fx.commitText()
    fx.flushCamera()
    fx.endPicture()
    // A reference being picked is not picked.
    if (c.pick) fx.cancelPick()
    c.dialog?.close()
    fx.dropCompare()
    for (const n of c.nodes.values()) fx.syncAdjusted(n, true)
    c.alive = false
    if (c.raf) cancelAnimationFrame(c.raf)
    fx.stopCam()
    for (const t of Object.values(c.timers)) window.clearTimeout(t)
    for (const t of c.later) window.clearTimeout(t)
    c.later.clear()
    for (const n of c.nodes.values()) n.dead = true
    unwire()
    mo.disconnect()
    props.disconnect()
    d.el.remove()
  }

  return {
    el: d.el,
    propsSlot: d.tbProps,
    setScene: fx.setScene,
    reset: fx.reset,
    select: (ids) => fx.setSel(ids),
    getSelection: () => [...c.sel],
    focus: (ids, opt) => {
      c.follow = null
      window.clearTimeout(c.timers.focus)
      fx.focus(ids, { animate: true, ...opt })
    },
    setTool: fx.setTool,
    getTool: () => c.tool,
    setReadOnly: fx.setReadOnly,
    setSteps: fx.setSteps,
    zoomTo: fx.zoomTo,
    zoomIn: fx.zoomIn,
    zoomOut: fx.zoomOut,
    fit: fx.fit,
    getCamera: () => ({ ...c.cam }),
    setCamera: (cam, opt) => {
      const to = {
        x: Number(cam.x) || 0,
        y: Number(cam.y) || 0,
        s: Number(cam.s) || 1,
      }
      c.fitTarget = null
      if (opt?.animate) {
        fx.animateCam(to)
        return
      }
      fx.stopCam()
      c.cam.x = to.x
      c.cam.y = to.y
      c.cam.s = clamp(to.s, MIN_S, MAX_S)
      fx.cameraChanged()
      fx.invalidate()
    },
    compare: (a, b) => fx.compare(a, b, true, true),
    openTool: fx.openTool,
    closeCompare: () => fx.closeCompare(),
    pickPicture: () => fx.pickReference(),
    cancelPick: () => fx.cancelPick(),
    viewCenter: () => toWorld(c, { x: c.W / 2, y: c.H / 2 }),
    clearMarks: (id) => fx.clearMarks(id),
    setMinimap: (on) => fx.setMini(!!on),
    toast: (message, ms) => fx.toast(message, ms),
    setTheme: (theme) => {
      c.themeExplicit = true
      applyTheme(theme)
    },
    getTheme: () => c.theme,
    setLabels: (labels) => {
      c.L = mergeLabels(c.L, labels)
      applyStaticLabels(d, c.L)
      c.tbKey = ''
      for (const g of c.frames.values()) fx.setTitle(g)
      for (const n of c.nodes.values()) {
        if (n.status === 'failed') fx.renderMedia(n, false)
      }
      if (c.tool === 'mark') fx.renderPanel()
      fx.invalidate()
    },
    destroy,
  }
}
