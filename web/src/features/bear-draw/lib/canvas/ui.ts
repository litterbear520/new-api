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
import type { Corner, Dom } from './context'
import { h, keys, mkPool } from './dom'
import { ICONS } from './icons'
import type { CanvasLabels } from './labels'
import { rovingToolbar, setTabStop } from './roving'
import type { MakeTool, Tool } from './types'

/*
 * The canvas DOM. One transformed world layer holds every object;
 * a screen-space overlay holds frame titles, selection, handles, mark
 * badges and the floating toolbar, so they keep a constant size. The fixed
 * UI (bottom bars, minimap, 圈选 panel, toast) sits on top.
 */

/** The creation tools, in toolbar order. */
export const MAKE_TOOLS: readonly Tool[] = [
  'text',
  'rect',
  'ellipse',
  'line',
  'frame',
] satisfies MakeTool[]
export const TOOLS: readonly Tool[] = ['select', 'hand', 'mark', ...MAKE_TOOLS]
export const CORNERS: readonly Corner[] = ['nw', 'ne', 'sw', 'se']

const TOOL_ICON: Record<Tool, string> = {
  select: ICONS.select,
  hand: ICONS.hand,
  mark: ICONS.lasso,
  text: ICONS.type,
  rect: ICONS.square,
  ellipse: ICONS.circle,
  line: ICONS.line,
  frame: ICONS.frame,
}

function button(cls: string, html: string): HTMLButtonElement {
  const b = h('button', cls, html)
  b.type = 'button'
  return b
}

/** An icon button of the bars; `edit`: it changes the canvas (hidden while only looking). */
function uiButton(ui: string, icon: string, edit = false): HTMLButtonElement {
  const b = button('is-icon', icon)
  b.dataset.ui = ui
  if (edit) b.dataset.edit = '1'
  return b
}

export function buildDom(root: HTMLElement): Dom {
  if (getComputedStyle(root).position === 'static') {
    root.style.position = 'relative'
  }
  const el = h('div', 'bd-cv')
  el.tabIndex = 0
  el.dataset.tool = 'select'
  el.setAttribute('role', 'application')
  const grid = h('div', 'bd-cv-grid')
  const world = h('div', 'bd-cv-world')
  // Every object, stacked in the scene's order.
  const nodesL = h('div', 'bd-cv-nodes')
  world.append(nodesL)

  const ov = h('div', 'bd-cv-overlay')
  const titlesL = h('div', 'bd-cv-titles')
  const ghostL = h('div', 'bd-cv-ghosts')
  const badgeL = h('div', 'bd-cv-badges')
  const selL = h('div', 'bd-cv-selwrap')
  const hov = h('div', 'bd-cv-hov')
  const hovLabel = h('div', 'bd-cv-hov-label')
  const mq = h('div', 'bd-cv-mq')
  const sizeL = h('div', 'bd-cv-size')
  const tb = h('div', 'bd-cv-tb')
  tb.setAttribute('role', 'toolbar')
  // The page's controls for the selection (tbProps), then the actions.
  const tbProps = h('div', 'bd-cv-tb-props')
  const tbActs = h('div', 'bd-cv-tb-acts')
  tb.append(tbProps, tbActs)
  rovingToolbar(tb)
  const unionBox = h('div', 'bd-cv-sel is-union')
  const handles = CORNERS.map((k) => {
    const e = h('div', `bd-cv-hd is-${k}`)
    e.dataset.cvHandle = k
    return e
  })
  const turnBox = h('div', 'bd-cv-turn')
  turnBox.style.display = 'none'
  const rot = h('div', 'bd-cv-hd is-rot')
  rot.dataset.cvRotate = '1'
  ov.append(titlesL, ghostL, hov, hovLabel, badgeL, selL, mq, tb)
  selL.append(unionBox, turnBox, ...handles, rot, sizeL)

  // The tools, in the replica's order (C-52, G-01), 圈选 after the hand: icons,
  // their names as tips. What changes the canvas hides while only looking.
  const tools = h('div', 'bd-cv-bar bd-cv-tools')
  tools.setAttribute('role', 'toolbar')
  const toolBtns = TOOLS.map((t) => {
    const b = button('is-icon', TOOL_ICON[t])
    b.dataset.tool = t
    b.setAttribute('aria-pressed', 'false')
    if (MAKE_TOOLS.includes(t)) b.dataset.edit = '1'
    return b
  })
  const tool = (t: Tool) => toolBtns[TOOLS.indexOf(t)]
  // The page's 图像生成器: one picture from the words as written.
  const generatorBtn = uiButton('generator', ICONS.wandSparkles, true)
  generatorBtn.setAttribute('aria-haspopup', 'dialog')
  const uploadBtn = uiButton('upload', ICONS.upload, true)
  // 我的素材 (C-55): pictures of 我的素材, after the making tools.
  const assetsBtn = uiButton('assets', ICONS.folder, true)
  assetsBtn.setAttribute('aria-haspopup', 'dialog')
  // 导出 (C-56) after a line: a PNG at once; the other formats in a dialog,
  // from the small arrow beside it (⋯ is 更多操作 on the bars).
  const exportSep = h('i', 'bd-cv-bar-sep')
  const exportPngBtn = uiButton('export-png', ICONS.download)
  const exportMoreBtn = uiButton('export-more', ICONS.chevron)
  exportMoreBtn.classList.add('is-split')
  exportMoreBtn.setAttribute('aria-haspopup', 'dialog')
  tools.append(
    tool('select'),
    tool('hand'),
    tool('mark'),
    generatorBtn,
    uploadBtn,
    tool('frame'),
    tool('rect'),
    tool('ellipse'),
    tool('line'),
    tool('text'),
    assetsBtn,
    exportSep,
    exportPngBtn,
    exportMoreBtn
  )
  rovingToolbar(tools)
  setTabStop(tools)

  // Bottom left (C-57): background, layers, undo, redo, zoom out, the zoom,
  // zoom in, then the minimap.
  const foot = h('div', 'bd-cv-bar bd-cv-foot')
  foot.setAttribute('role', 'toolbar')
  const bgBtn = uiButton('bg', '<i class="bd-cv-swatch"></i>', true)
  bgBtn.setAttribute('aria-haspopup', 'dialog')
  const layersBtn = uiButton('layers', ICONS.layers, true)
  layersBtn.setAttribute('aria-haspopup', 'dialog')
  const undoBtn = uiButton('undo', ICONS.undo, true)
  const redoBtn = uiButton('redo', ICONS.redo, true)
  undoBtn.disabled = true
  redoBtn.disabled = true
  const zoomOutBtn = uiButton('zoom-out', ICONS.minus)
  const zoomInBtn = uiButton('zoom-in', ICONS.plus)
  const miniBtn = uiButton('mini', ICONS.map)
  miniBtn.setAttribute('aria-pressed', 'false')
  const zoomBtn = button('bd-cv-zoom-pct', '')
  zoomBtn.dataset.ui = 'zoom'
  zoomBtn.setAttribute('aria-haspopup', 'menu')
  zoomBtn.setAttribute('aria-expanded', 'false')
  const zoomPct = h('span')
  zoomPct.textContent = '100%'
  zoomBtn.append(zoomPct)
  const miniSep = h('i', 'bd-cv-bar-sep')
  foot.append(
    bgBtn,
    layersBtn,
    undoBtn,
    redoBtn,
    zoomOutBtn,
    zoomBtn,
    zoomInBtn,
    miniSep,
    miniBtn
  )
  rovingToolbar(foot)
  setTabStop(foot)

  const miniBox = h('div', 'bd-cv-mini')
  miniBox.hidden = true
  const miniCv = h('canvas')
  miniBox.append(miniCv)
  const panel = h('div', 'bd-cv-panel')
  panel.hidden = true
  const toastEl = h('div', 'bd-cv-toast')
  toastEl.setAttribute('role', 'status')
  toastEl.setAttribute('aria-live', 'polite')
  const dropEl = h('div', 'bd-cv-drop')
  dropEl.hidden = true
  const dropTxt = h('span')
  const dropInner = h('div', '', ICONS.upload)
  dropInner.append(dropTxt)
  dropEl.append(dropInner)

  const ui = h('div', 'bd-cv-ui')
  ui.append(tools, foot, miniBox, panel, toastEl, dropEl)
  const probe = h('span', 'bd-cv-probe')
  el.append(grid, world, ov, ui, probe)
  root.append(el)

  return {
    root,
    el,
    grid,
    world,
    nodesL,
    titlesL,
    hov,
    hovLabel,
    selL,
    mq,
    sizeL,
    tb,
    tbProps,
    tbActs,
    unionBox,
    handles,
    turnBox,
    rot,
    ui,
    tools,
    toolBtns,
    uploadBtn,
    generatorBtn,
    assetsBtn,
    exportPngBtn,
    exportMoreBtn,
    foot,
    bgBtn,
    layersBtn,
    undoBtn,
    redoBtn,
    miniBtn,
    zoomBtn,
    zoomPct,
    miniBox,
    miniCv,
    panel,
    toastEl,
    dropEl,
    dropTxt,
    probe,
    boxPool: mkPool(selL, 'bd-cv-sel'),
    badgePool: mkPool(badgeL, 'bd-cv-badge'),
    ghostPool: mkPool(ghostL, 'bd-cv-ghost'),
  }
}

/** A bar button's name: its tip and what assistive tech reads. */
function name(b: HTMLButtonElement, label: string, tip = label) {
  b.title = tip
  b.setAttribute('aria-label', label)
}

/** Text of the parts built once (bars, names for assistive tech). */
export function applyStaticLabels(d: Dom, L: CanvasLabels) {
  d.el.setAttribute('aria-label', L.canvas)
  d.tb.setAttribute('aria-label', L.pictureActions)
  d.tools.setAttribute('aria-label', L.canvasTools)
  d.foot.setAttribute('aria-label', L.zoom)
  const names: Record<Tool, [string, string]> = {
    select: [L.select, L.selectTip],
    hand: [L.hand, L.handTip],
    mark: [L.mark, L.markTip],
    text: [L.text, L.text],
    rect: [L.rect, L.rect],
    ellipse: [L.ellipse, L.ellipse],
    line: [L.line, L.line],
    frame: [L.frame, L.frame],
  }
  for (const b of d.toolBtns) {
    const tool = TOOLS.find((t) => t === b.dataset.tool)
    if (tool) name(b, names[tool][0], names[tool][1])
  }
  name(d.uploadBtn, L.upload, L.uploadTip)
  name(d.generatorBtn, L.generator, L.generatorTip)
  name(d.assetsBtn, L.assets, L.assetsTip)
  name(d.exportPngBtn, L.exportPng, L.exportPngTip(keys('E')))
  name(d.exportMoreBtn, L.exportMore)
  name(d.bgBtn, L.background)
  name(d.layersBtn, L.layers)
  name(d.undoBtn, L.undo)
  name(d.redoBtn, L.redo)
  for (const b of d.foot.querySelectorAll<HTMLButtonElement>('[data-ui]')) {
    if (b.dataset.ui === 'zoom-out') name(b, L.zoomOut)
    if (b.dataset.ui === 'zoom-in') name(b, L.zoomIn)
  }
  name(d.miniBtn, L.minimap)
  name(d.zoomBtn, L.zoom)
  d.miniCv.setAttribute('aria-label', L.minimap)
  d.dropTxt.textContent = L.dropHint
}
