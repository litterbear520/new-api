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
import type { ImageItem } from '../../types'
import { image } from '../canvas-model'
import { type LookPart, PLACED, sameLook, turnOf } from '../scene/look'
import {
  adjustImage,
  cropImage,
  hiddenIn,
  lockedIn,
  turnImage,
} from '../scene/ops'
import { exportSelection } from './actions'
import type {
  Ctx,
  NodeRec,
  PictureOpen,
  PictureSession,
  PictureTool,
  PictureToolKind,
} from './context'
import { closest, esc, report } from './dom'
import { ICONS } from './icons'
import {
  type HomeToolId,
  IMAGE_TOOLS,
  type ImageToolId,
  isPromptTool,
  NARROW_MORE,
  PICTURE_TOOLS,
  TOOL_ICONS,
  type ToolOpening,
  type ToolPrefs,
  writeToolPrefs,
} from './image-tools'
import { editsPictures, measure, selNode, ticket } from './query'
import type { ActionSpec, MenuItem } from './types'

/*
 * The toolbar of one finished picture while the canvas can be changed
 * (T-01 … T-03): 快捷编辑, the pinned tools, 更多 (the other tools and
 * 自定义工具栏), then the picture's own actions. On narrow cards, where
 * only the pictures' tools change the canvas (c.pictureTools), 快捷编辑,
 * the four that change the picture and 更多 with those that fill the
 * chat's box and 改文字, with no choice of tools. 翻转与旋转 (T-30, T-31)
 * and 裁剪 (T-10 … T-14, crop.ts) take the bar over while they are open,
 * 调色 (T-20 … T-28, adjust-panel.ts) and 改文字 (M-10 … M-13,
 * edit-text.ts) open their panel beside it, 矢量化 (T-40 … T-43,
 * vectorize.ts) is a dialog, 快捷编辑 (M-20 … M-25, quick-edit.ts) a panel
 * in the bar's place. Each is c.picture, one at a time, and it ends as
 * soon as it no longer fits (another selection, the picture gone,
 * waiting, locked, only looking, another project, or the picture no
 * longer showing what the tool works on: STILL). The seven that fill the
 * chat's box (M-01 … M-07) are 接着改 with their sentence; 拆分图层
 * (M-30, M-33, split-layers.ts) is a session too, while it works, and
 * replaces the picture with its layers. A tool whose page hook is missing
 * is off.
 */

/** The tools whose session kind is not their own id. */
const SESSION_KIND: Partial<Record<ImageToolId, PictureToolKind>> = {
  editText: 'text',
  splitLayers: 'split',
}

/**
 * What a tool's picture must still show as when it opened: 裁剪's box is
 * drawn on the part shown as mirrored, 调色 works on the part's pixels
 * (and follows the mirroring), 矢量化 traces the picture as it looks.
 */
const STILL: Record<PictureToolKind, readonly LookPart[]> = {
  transform: [],
  crop: PLACED,
  adjust: ['file', 'crop'],
  vectorize: ['file', 'crop', 'flip', 'turn', 'adjustments'],
  // Sends the picture as it looks when 生成 is pressed.
  quick: ['file'],
  // The lines were read in the picture as it looked, and it goes out so.
  text: ['file', 'crop', 'flip', 'turn', 'adjustments'],
  // Its layers are the picture as it looked, turned as it was.
  split: ['file', 'crop', 'flip', 'turn', 'adjustments'],
}

/** On narrow cards these stay in 更多操作, so that the bar fits a phone. */
const NARROW_LEFT_OUT = new Set(['mark', 'compare', 'compare-source'])

/**
 * Its actions, after the tools (toolbar.ts filters them as before); on
 * narrow cards (`narrow`) without those left out there.
 */
export function pictureActions(L: Ctx['L'], narrow = false): ActionSpec[] {
  const list: ActionSpec[] = [
    { id: 'mark', label: L.mark, icon: ICONS.lasso, iconOnly: true },
    { id: 'compare', label: L.compare, icon: ICONS.compare, iconOnly: true },
    {
      id: 'compare-source',
      label: L.compareSource,
      icon: ICONS.compareSource,
      iconOnly: true,
    },
    {
      id: 'more',
      label: L.moreObjectActions,
      icon: ICONS.more,
      iconOnly: true,
    },
    // 导出所选 after 更多对象操作, as on the original site (T-01).
    exportSelection(L),
    {
      id: 'download',
      label: L.download,
      icon: ICONS.download,
      iconOnly: true,
    },
    {
      id: 'edit',
      label: L.edit,
      icon: ICONS.sparkles,
      iconOnly: true,
      primary: true,
    },
  ]
  return narrow ? list.filter((a) => !NARROW_LEFT_OUT.has(a.id)) : list
}

/** The editable bar shows for one finished picture. */
export const hasPictureBar = (c: Ctx, n: NodeRec | null): n is NodeRec =>
  !!n && editsPictures(c) && n.status === 'ready'

const SEP = '<i class="bd-cv-tb-sep"></i>'

function button(
  attrs: string,
  label: string,
  icon: string,
  opts: { named?: boolean; off?: boolean; title?: string; cls?: string } = {}
): string {
  const cls = `bd-cv-tb-btn${opts.named ? '' : ' is-icon'}${opts.cls ?? ''}`
  const text = opts.named ? `<span>${esc(label)}</span>` : ''
  const off = opts.off ? ' disabled' : ''
  return `<button type="button" class="${cls}" ${attrs} title="${esc(opts.title ?? label)}" aria-label="${esc(label)}"${off}>${icon}${text}</button>`
}

type Turn = Parameters<typeof turnImage>[2]

export function createImageBar(c: Ctx) {
  const d = c.d
  /** Tools on the bar that did not fit (fitTools): first in 更多. */
  let left: ImageToolId[] = []
  /** The bar's width with all its tools when it was last filled. */
  let whole = 0

  /** The page gave what the tool needs. */
  function wired(id: ImageToolId): boolean {
    if (id === 'editText') return !!(c.o.readText && c.o.editText)
    if (id === 'splitLayers') return !!c.o.storePicture
    return true
  }

  /** What the tool's tip says: its name, and for some what it does. */
  function tipOf(id: ImageToolId): string {
    const L = c.L
    if (id === 'editText') return L.editTextTip
    if (id === 'splitLayers') return L.splitLayersTip
    return isPromptTool(id) ? L.promptToolTip(L.toolNames[id]) : L.toolNames[id]
  }

  function toolButton(id: ImageToolId, locked: boolean, named: boolean) {
    const name = c.L.toolNames[id]
    // 调色 shows whether its panel is open.
    const open = id === 'adjust' ? c.picture?.kind === 'adjust' : null
    const pressed = open === null ? '' : ` aria-pressed="${open}"`
    return button(
      `data-pic="tool" data-ptool="${id}"${pressed}`,
      name,
      TOOL_ICONS[id],
      { named, off: !wired(id) || locked, title: tipOf(id) }
    )
  }

  function quickButton(locked: boolean, named: boolean) {
    const L = c.L
    return button('data-pic="quick"', L.quickEdit, TOOL_ICONS.quickEdit, {
      named,
      off: !c.o.quickEdit || locked,
    })
  }

  const actionsHtml = (actions: ActionSpec[]) =>
    actions
      .map((a) =>
        button(`data-act="${esc(a.id)}"`, a.label, a.icon ?? '', {
          title: a.title,
          cls: a.primary ? ' is-primary' : '',
        })
      )
      .join('')

  function toolsHtml(n: NodeRec, actions: ActionSpec[]): string {
    const locked = lockedIn(c.scene, n.id)
    // Narrow cards: 快捷编辑 and the four tools that change the picture, as
    // icons; 更多 holds the ones that fill the chat's box.
    if (c.readOnly) {
      const tools = PICTURE_TOOLS.map((id) => toolButton(id, locked, false))
      const quick = quickButton(locked, false)
      return `${quick}${tools.join('')}${moreHtml()}${SEP}${actionsHtml(actions)}`
    }
    const quick = quickButton(locked, c.toolPrefs.names)
    const pins = c.toolPrefs.pins
      .map((id) => toolButton(id, locked, c.toolPrefs.names))
      .join('')
    return `${quick}${pins}${moreHtml()}${SEP}${actionsHtml(actions)}`
  }

  const moreHtml = () =>
    button(
      'data-pic="tools" aria-haspopup="menu" aria-expanded="false"',
      c.L.moreTools,
      ICONS.grip
    )

  /** The room the bar has: the canvas, 8 px clear of each side. */
  const room = () => c.W - 16

  /**
   * The tools that do not fit go into 更多 (T-02), the last first, so that
   * 更多 and the actions after it stay on the canvas, names shown or not.
   */
  function fitTools() {
    left = []
    whole = d.tb.offsetWidth
    // Not laid out (yet): nothing to measure.
    if (!whole || whole <= room()) return
    const tools = [
      ...d.tbActs.querySelectorAll<HTMLElement>('[data-pic="tool"]'),
    ]
    if (!d.tbActs.querySelector('[data-pic="tools"]')) {
      tools.at(-1)?.insertAdjacentHTML('afterend', moreHtml())
    }
    for (let b = tools.pop(); b && d.tb.offsetWidth > room(); b = tools.pop()) {
      left.unshift(b.dataset.ptool as ImageToolId)
      b.remove()
    }
  }

  function transformHtml(n: NodeRec): string {
    const L = c.L
    const it = n.it
    const pressed = (on: boolean | undefined) =>
      `aria-pressed="${on ? 'true' : 'false'}"`
    return [
      button('data-pic="back"', L.backToTools, TOOL_ICONS.back),
      `<span class="bd-cv-tb-name">${esc(L.toolNames.transform)}</span>`,
      `<label class="bd-cv-tb-angle"><input data-pic="angle" type="text" inputmode="decimal" autocomplete="off" aria-label="${esc(L.rotation)}" value="${turnOf(it.rotation)}"><span>°</span></label>`,
      button('data-pic="rotate90"', L.rotate90, TOOL_ICONS.rotate),
      button(
        `data-pic="flipX" ${pressed(it.flipX)}`,
        L.flipX,
        TOOL_ICONS.transform
      ),
      button(
        `data-pic="flipY" ${pressed(it.flipY)}`,
        L.flipY,
        TOOL_ICONS.flipY
      ),
      button('data-act="download"', L.download, ICONS.download),
    ].join('')
  }

  /**
   * Fills the toolbar for the picture: its tools, or the open tool's bar.
   * The crop form is the crop's own element, put in place once (moving a
   * focused field would blur it).
   */
  function fillPictureBar(n: NodeRec, actions: ActionSpec[]) {
    const s = c.picture
    const acts = d.tbActs
    if (s?.kind === 'crop') {
      const bar = s.tool?.bar
      if (!bar) {
        acts.replaceChildren()
      } else if (acts.firstChild !== bar || acts.childNodes.length !== 1) {
        acts.replaceChildren(bar)
        s.tool?.focus?.()
      }
      return
    }
    if (s?.kind === 'transform') {
      acts.innerHTML = transformHtml(n)
      return
    }
    acts.innerHTML = toolsHtml(n, actions)
    fitTools()
  }

  /** The toolbar's state for the picture, to rebuild it when it changes. */
  function pictureKey(n: NodeRec): string {
    const m = c.picture
    if (m?.kind === 'crop') return `crop:${m.tool ? 1 : 0}`
    if (m?.kind === 'transform') {
      return `turn:${turnOf(n.it.rotation)}:${!!n.it.flipX}:${!!n.it.flipY}`
    }
    const prefs = `${c.toolPrefs.pins.join('+')}:${c.toolPrefs.names}`
    const locked = lockedIn(c.scene, n.id) ? 1 : 0
    const where = c.readOnly ? 'narrow' : 'wide'
    // Filled again for another room, unless everything fits in it.
    const fits = whole > 0 && whole <= room() ? 'all' : room()
    return `tools:${prefs}:${locked}:${where}:${m?.kind ?? ''}:${fits}`
  }

  /** The one way a picture tool ends. */
  function endPicture() {
    const s = c.picture
    if (!s) return
    c.picture = null
    s.tool?.close()
    c.tbKey = ''
    c.fx.invalidate()
  }

  /**
   * Runs whenever the scene, the selection, read-only, the tool or the
   * project changes: ends the picture tool once it no longer fits. A tool
   * still loading opens on the newest picture.
   */
  function checkPicture() {
    const s = c.picture
    if (!s) return
    const n = c.nodes.get(s.id)
    const fits =
      !!n &&
      editsPictures(c) &&
      c.tool === 'select' &&
      c.sel.size === 1 &&
      c.sel.has(s.id) &&
      n.status === 'ready' &&
      !lockedIn(c.scene, s.id) &&
      !hiddenIn(c.scene, s.id)
    if (!fits) {
      endPicture()
    } else if (!s.tool) {
      s.seen = n.it
    } else if (!sameLook(n.it, s.seen, STILL[s.kind])) {
      endPicture()
    } else {
      s.tool.sync?.(n.it)
    }
  }

  /**
   * Opens a picture tool on `n`, ending the one open; `load` brings its
   * code, which starts it only while its session is still the one open.
   */
  function open(
    n: NodeRec,
    kind: PictureToolKind,
    load?: () => Promise<(on: NodeRec, open: PictureOpen) => PictureTool>
  ) {
    endPicture()
    const s: PictureSession = { kind, id: n.id, seen: n.it, tool: null }
    c.picture = s
    c.tbKey = ''
    c.fx.invalidate()
    if (!load) return
    const live = () => c.alive && c.picture === s
    load()
      .then((make) => {
        const on = c.nodes.get(s.id)
        if (!live() || !on) return
        const end = () => {
          if (live()) endPicture()
        }
        s.tool = make(on, { seen: s.seen, live, end })
        c.tbKey = ''
        c.fx.invalidate()
      })
      .catch((err: unknown) => {
        report(err)
        if (live()) endPicture()
      })
  }

  function startCrop(n: NodeRec) {
    open(n, 'crop', () =>
      import('./crop').then(
        ({ cropSession }) =>
          (on, o) =>
            cropSession(c, on, o, (region) => {
              o.end()
              c.fx.commitPicture((s) => cropImage(s, on.id, region, o.seen))
            })
      )
    )
  }

  function startAdjust(n: NodeRec) {
    open(n, 'adjust', () =>
      import('./adjust-panel').then(
        ({ adjustSession }) =>
          (on, o) =>
            adjustSession(c, on, o, (settings) =>
              c.fx.commitPicture((s) => adjustImage(s, on.id, settings))
            )
      )
    )
  }

  function openVectorize(n: NodeRec, opener: HTMLElement | null) {
    if (c.dialog) return
    open(n, 'vectorize', () =>
      import('./vectorize').then(
        ({ vectorize }) =>
          (on, o) =>
            vectorize(c, on, o, opener)
      )
    )
  }

  function runTool(
    id: string | undefined,
    n: NodeRec,
    opener: HTMLElement | null
  ) {
    const tool = IMAGE_TOOLS.find((t) => t === id)
    if (!tool || !wired(tool) || !hasPictureBar(c, n)) return
    // Still the one picture selected (a menu may have opened before).
    if (selNode(c) !== n || lockedIn(c.scene, n.id)) return
    const on = c.picture
    const kind = SESSION_KIND[tool] ?? tool
    // Already open (or loading) on this picture: no second session (改文字
    // would read the words again); the same button again closes 调色's
    // panel.
    if (on?.kind === kind && on.id === n.id) {
      if (tool === 'adjust') endPicture()
      return
    }
    if (isPromptTool(tool)) {
      // 接着改 with the tool's sentence (M-01 … M-07): the user sends it.
      endPicture()
      c.fx.act('edit', { prompt: c.L.toolPrompts[tool] })
      return
    }
    if (tool === 'transform') open(n, 'transform')
    else if (tool === 'editText') startText(n)
    else if (tool === 'splitLayers') startSplit(n)
    else if (tool === 'crop') startCrop(n)
    else if (tool === 'adjust') startAdjust(n)
    else if (tool === 'vectorize') openVectorize(n, opener)
  }

  function startQuick(n: NodeRec) {
    if (!c.o.quickEdit || !hasPictureBar(c, n) || selNode(c) !== n) return
    if (lockedIn(c.scene, n.id) || c.picture?.kind === 'quick') return
    open(n, 'quick', () =>
      import('./quick-edit').then(
        ({ quickEditSession }) =>
          (on, o) =>
            quickEditSession(c, on, o)
      )
    )
  }

  /**
   * A tool asked for from outside the canvas (the home page's tools, H-30):
   * the picture is selected and the tool starts as from its button.
   */
  function openTool(id: string, tool: HomeToolId): ToolOpening {
    const n = c.nodes.get(id)
    if (!n || n.status === 'pending') return 'wait'
    if (!hasPictureBar(c, n) || lockedIn(c.scene, id)) return 'no'
    if (tool === 'quick' ? !c.o.quickEdit : !wired(tool)) return 'no'
    // Narrow cards: the layers could not be moved apart (startSplit).
    if (tool === 'splitLayers' && c.readOnly) return 'no'
    if (c.tool !== 'select') c.fx.setTool('select')
    c.fx.setSel([id])
    if (tool === 'quick') startQuick(n)
    else runTool(tool, n, null)
    if (tool !== 'quick' && isPromptTool(tool)) return 'open'
    return c.picture?.id === id ? 'open' : 'no'
  }

  function startText(n: NodeRec) {
    open(n, 'text', () =>
      import('./edit-text').then(
        ({ textEditSession }) =>
          (on, o) =>
            textEditSession(c, on, o)
      )
    )
  }

  /** Not on narrow cards: there the layers could not be moved apart. */
  function startSplit(n: NodeRec) {
    if (c.readOnly) return
    open(n, 'split', () =>
      import('./split-layers').then(
        ({ splitSession }) =>
          (on, o) =>
            splitSession(c, on, o)
      )
    )
  }

  function openCustomizer(opener: HTMLElement | null) {
    if (c.dialog) return
    const ok = ticket(c)
    import('./tool-customizer')
      .then(({ customizeTools }) => {
        if (!ok() || c.dialog) return
        c.dialog = customizeTools(c, opener, (prefs: ToolPrefs) => {
          writeToolPrefs(prefs)
          c.toolPrefs = prefs
          c.tbKey = ''
          c.fx.invalidate()
        })
      })
      .catch(report)
  }

  /**
   * 更多 (T-02): the bar's tools that did not fit, in their order, then
   * the tools not pinned and 自定义工具栏; on narrow cards NARROW_MORE
   * instead.
   */
  function toggleTools(btn: HTMLElement, n: NodeRec) {
    if (c.menuEl?.dataset.k === 'tools') {
      c.fx.closeMenu(true)
      return
    }
    const L = c.L
    const locked = lockedIn(c.scene, n.id)
    const item = (id: ImageToolId): MenuItem => ({
      label: L.toolNames[id],
      // Only a tip that says more than the item's own name.
      ...(tipOf(id) === L.toolNames[id] ? {} : { title: tipOf(id) }),
      icon: TOOL_ICONS[id],
      disabled: !wired(id) || locked,
      run: () => runTool(id, n, btn.isConnected ? btn : null),
    })
    const items: MenuItem[] = left.map(item)
    if (items.length) items.push({ sep: true })
    if (c.readOnly) {
      items.push(...NARROW_MORE.map(item))
    } else {
      items.push(
        ...IMAGE_TOOLS.filter((id) => !c.toolPrefs.pins.includes(id)).map(item),
        { sep: true },
        {
          label: L.customizeTools,
          icon: TOOL_ICONS.grid,
          run: () => openCustomizer(btn.isConnected ? btn : null),
        }
      )
    }
    measure(c)
    const r = btn.getBoundingClientRect()
    c.fx.openMenu(
      items,
      {
        x: r.left - c.rect.left + r.width / 2,
        y: r.bottom - c.rect.top + 6,
        align: 'center',
      },
      null,
      'tools',
      btn
    )
    c.menuEl?.setAttribute('aria-label', L.moreTools)
    if (c.menuEl) btn.setAttribute('aria-expanded', 'true')
  }

  /** Turns or mirrors the newest copy of the picture: one step of 撤销. */
  function turn(id: string, change: (it: ImageItem) => Turn) {
    c.fx.commitPicture((s) => {
      const it = image(s, id)
      return it ? turnImage(s, id, change(it)) : s
    })
  }

  function setAngle(input: HTMLInputElement, n: NodeRec) {
    const text = input.value.trim()
    const value = Number(text)
    if (!text || !Number.isFinite(value)) {
      input.value = String(turnOf(n.it.rotation))
      return
    }
    if (turnOf(value) === turnOf(n.it.rotation)) {
      input.value = String(turnOf(value))
      return
    }
    turn(n.id, () => ({ rotation: value }))
  }

  d.tb.addEventListener('click', (e) => {
    const b = closest(e.target, '[data-pic]')
    const n = selNode(c)
    if (!b || !hasPictureBar(c, n) || b instanceof HTMLInputElement) return
    if (b instanceof HTMLButtonElement && b.disabled) return
    switch (b.dataset.pic) {
      case 'tool':
        runTool(b.dataset.ptool, n, b)
        break
      case 'quick':
        startQuick(n)
        break
      case 'tools':
        toggleTools(b, n)
        break
      case 'back':
        endPicture()
        break
      case 'rotate90':
        turn(n.id, (it) => ({ rotation: turnOf(it.rotation) + 90 }))
        break
      case 'flipX':
        turn(n.id, (it) => ({ flipX: !it.flipX }))
        break
      case 'flipY':
        turn(n.id, (it) => ({ flipY: !it.flipY }))
        break
      default:
        break
    }
  })
  d.tb.addEventListener('change', (e) => {
    const t = e.target
    const n = selNode(c)
    if (t instanceof HTMLInputElement && t.dataset.pic === 'angle' && n) {
      setAngle(t, n)
    }
  })
  d.tb.addEventListener('keydown', (e) => {
    const t = e.target
    const n = selNode(c)
    if (!(t instanceof HTMLInputElement) || t.dataset.pic !== 'angle' || !n) {
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      setAngle(t, n)
    }
  })

  return {
    fillPictureBar,
    pictureKey,
    endPicture,
    checkPicture,
    openTool,
  }
}
