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
import { lockedIn } from '../scene/ops'
import { CHANGES_CANVAS } from './actions'
import type { Ctx } from './context'
import { esc, focusEl, translate } from './dom'
import { BARS_BOTTOM, clamp } from './geometry'
import { ICONS } from './icons'
import type { CanvasLabels } from './labels'
import { containable, firstOf, gRect, selNode } from './query'
import { setTabStop } from './roving'
import type { ActionSpec, Rect, SelectionKind } from './types'

/* The floating glass toolbar above the selection. */

export function imageActions(L: CanvasLabels): ActionSpec[] {
  return [
    { id: 'edit', label: L.edit, icon: ICONS.sparkles, primary: true },
    { id: 'mark', label: L.mark, icon: ICONS.lasso },
    { id: 'compare', label: L.compare, icon: ICONS.compare },
    // Only on a picture edited from one that is still here (toolbarList).
    { id: 'compare-source', label: L.compareSource, icon: ICONS.compareSource },
    { id: 'download', label: L.download, icon: ICONS.download },
    { id: 'copy-prompt', label: L.copyPrompt, icon: ICONS.copy },
    { id: 'more', label: L.more, icon: ICONS.more, iconOnly: true },
  ]
}

function failedActions(L: CanvasLabels): ActionSpec[] {
  return [
    {
      id: 'retry',
      label: L.retry,
      icon: ICONS.retry,
      primary: true,
      statuses: ['failed'],
    },
    {
      id: 'delete',
      label: L.delete,
      icon: ICONS.trash,
      iconOnly: true,
      statuses: ['failed'],
    },
  ]
}

/**
 * Several selected (C-60): 自动整理 and 编组 when they can hold them, the
 * pictures' 对比 and 引用到对话, then copies, 下载 and 删除.
 */
function multiActions(L: CanvasLabels): ActionSpec[] {
  return [
    { id: 'arrange', label: L.arrange, icon: ICONS.arrange },
    { id: 'group', label: L.group, icon: ICONS.group },
    {
      id: 'compare',
      label: L.compare,
      icon: ICONS.compare,
      primary: true,
      exactly: 2,
    },
    // As many as one message takes (MAX_REFS).
    { id: 'cite', label: L.cite, icon: ICONS.sparkles, upTo: 4 },
    { id: 'duplicate', label: L.duplicate, icon: ICONS.copyPlus },
    { id: 'download', label: L.download, icon: ICONS.download },
    { id: 'delete', label: L.delete, icon: ICONS.trash },
  ]
}

/**
 * One text, shape, line or group (C-59, C-61): the page's controls come
 * first (tbProps); then copies, 解除编组 for a group, 删除 and the menu.
 */
function objectActions(L: CanvasLabels): ActionSpec[] {
  return [
    { id: 'ungroup', label: L.ungroup, icon: ICONS.ungroup },
    { id: 'duplicate', label: L.duplicate, icon: ICONS.copyPlus },
    { id: 'delete', label: L.delete, icon: ICONS.trash, iconOnly: true },
    { id: 'more', label: L.more, icon: ICONS.more, iconOnly: true },
  ]
}

function frameActions(L: CanvasLabels): ActionSpec[] {
  return [
    {
      id: 'export',
      label: L.exportSet,
      icon: ICONS.folderDown,
      primary: true,
    },
    { id: 'fit', label: L.viewSet, icon: ICONS.scan },
    { id: 'rename', label: L.rename, icon: ICONS.pen },
  ]
}

/**
 * The toolbar for the selection; while only looking, without changes, and
 * none for objects other than pictures (their controls change them).
 */
export function toolbarList(c: Ctx, kind: SelectionKind): ActionSpec[] {
  if (c.readOnly && kind === 'object') return []
  const list = allActions(c, kind)
  if (!c.readOnly) return list
  return list.filter((a) => !CHANGES_CANVAS.has(a.id))
}

function allActions(c: Ctx, kind: SelectionKind): ActionSpec[] {
  if (kind === 'frame') return c.o.frameActions ?? frameActions(c.L)
  if (kind === 'multi') {
    const ids = [...c.sel]
    const allReady = ids.every((id) => c.nodes.get(id)?.status === 'ready')
    const anyReady = ids.some((id) => c.nodes.get(id)?.status === 'ready')
    const contain = !c.readOnly && containable(c) !== null
    return (c.o.multiActions ?? multiActions(c.L)).filter(
      (a) =>
        (!a.exactly || a.exactly === ids.length) &&
        (!a.upTo || (ids.length <= a.upTo && allReady)) &&
        (a.id !== 'compare' || allReady) &&
        ((a.id !== 'arrange' && a.id !== 'group') || contain) &&
        (a.id !== 'download' || anyReady)
    )
  }
  if (kind === 'object') {
    const id = firstOf(c.sel) ?? ''
    const it = c.objs.get(id)?.it
    if (!it) return []
    const locked = lockedIn(c.scene, id)
    return objectActions(c.L).filter(
      (a) =>
        (a.id !== 'ungroup' || (it.kind === 'group' && !locked)) &&
        (a.id !== 'delete' || !locked)
    )
  }
  const n = selNode(c)
  if (!n) return []
  const meta = n.it.meta
  const parent = c.nodes.get(String(meta.parentId ?? ''))
  const hasSource = parent?.status === 'ready'
  let ready = 0
  for (const x of c.nodes.values()) if (x.status === 'ready') ready++
  const list = (c.o.imageActions ?? imageActions(c.L)).filter(
    (a) =>
      (a.statuses ?? ['ready']).includes(n.status) &&
      (a.id !== 'compare-source' || hasSource) &&
      // an edited picture compares with its original (any other pair: the
      // context menu); one picture alone has nothing to compare with
      (a.id !== 'compare' || (!hasSource && ready > 1)) &&
      // uploads have no description to copy
      (a.id !== 'copy-prompt' || Boolean(meta.prompt))
  )
  if (!list.length && n.status === 'failed') return failedActions(c.L)
  return list
}

function buttonHtml(list: ActionSpec[], a: ActionSpec, i: number): string {
  const afterPrimary = i === 1 && list[0].primary
  const firstIcon = a.iconOnly && i > 0 && !list[i - 1].iconOnly
  const sep = afterPrimary || firstIcon ? '<i class="bd-cv-tb-sep"></i>' : ''
  const cls = `bd-cv-tb-btn${a.primary ? ' is-primary' : ''}${a.iconOnly ? ' is-icon' : ''}`
  const text = a.iconOnly ? '' : `<span>${esc(a.label)}</span>`
  return `${sep}<button type="button" class="${cls}" data-act="${esc(a.id)}" title="${esc(a.title || a.label)}" aria-label="${esc(a.label)}">${a.icon ?? ''}${text}</button>`
}

const actOf = (b: Element | null | undefined) =>
  b instanceof HTMLElement ? (b.dataset.act ?? null) : null

const actButton = (tb: HTMLElement, act: string | null) =>
  act
    ? ([...tb.querySelectorAll<HTMLElement>('[data-act]')].find(
        (b) => b.dataset.act === act
      ) ?? null)
    : null

function buildToolbar(c: Ctx, kind: SelectionKind): boolean {
  const list = toolbarList(c, kind)
  const { tb, tbActs } = c.d
  // A rebuild keeps the Tab stop (and the focus) on the same action; the
  // page's controls keep theirs.
  const focused = tbActs.contains(document.activeElement)
  const keep = actOf(
    focused ? document.activeElement : tbActs.querySelector('[tabindex="0"]')
  )
  tbActs.innerHTML = list.map((a, i) => buttonHtml(list, a, i)).join('')
  tb.setAttribute(
    'aria-label',
    kind === 'image' ? c.L.pictureActions : c.L.objectActions
  )
  const same = actButton(tbActs, keep)
  setTabStop(tb, same)
  if (focused) focusEl(same ?? tbActs.querySelector('button') ?? c.d.el)
  measureToolbar(c)
  return list.length > 0
}

function measureToolbar(c: Ctx) {
  c.tbW = c.d.tb.offsetWidth
  c.tbH = c.d.tb.offsetHeight
  c.tbStale = false
}

/** The toolbar goes away: focus on it goes to the canvas, not the page. */
function hideToolbar(c: Ctx) {
  const tb = c.d.tb
  tb.classList.remove('is-on')
  if (tb.contains(document.activeElement)) focusEl(c.d.el)
}

/** After 对比 closes, the button that opened it takes the focus back. */
function refocus(c: Ctx) {
  const act = c.tbFocus
  c.tbFocus = null
  const a = document.activeElement
  if (!act || (a && a !== c.d.el && a !== document.body)) return
  focusEl(actButton(c.d.tb, act))
}

function busy(c: Ctx): boolean {
  const G = c.G
  if (!G) return false
  if (G.type === 'drag' || G.type === 'move') return G.started
  if (G.type === 'fdrag') return G.moved
  if (G.type === 'size') return G.moved
  if (G.type === 'rotate') return G.deg !== null
  return G.type === 'resize' || G.type === 'marquee' || G.type === 'mark'
}

/** Shows the toolbar above `bb` (the selection on screen), or hides it. */
export function placeToolbar(
  c: Ctx,
  kind: SelectionKind | null,
  bb: Rect | null,
  settling: boolean
) {
  const tb = c.d.tb
  const offScreen =
    !bb || bb.x >= c.W || bb.y >= c.H || bb.x + bb.w <= 0 || bb.y + bb.h <= 0
  const quiet =
    busy(c) ||
    settling ||
    c.tool === 'mark' ||
    !!c.cmp ||
    !!c.pick ||
    !!c.editing
  if (!kind || !bb || offScreen || quiet) {
    hideToolbar(c)
    if (!quiet) c.tbFocus = null
    return
  }
  // A picture's state, else what the object is and whether it is locked.
  const states = [...c.sel].map((id) => {
    const n = c.nodes.get(id)
    if (n) return `${id}:${n.status}`
    const lock = lockedIn(c.scene, id) ? '!' : ''
    return `${id}:${c.objs.get(id)?.it.kind ?? 'g'}${lock}`
  })
  const contain = kind === 'multi' && containable(c) ? '+' : ''
  const key = `${kind}${contain}|${states.join(',')}`
  if (key !== c.tbKey) {
    c.tbKey = key
    tb.dataset.has = buildToolbar(c, kind) ? '1' : ''
  } else if (c.tbStale) {
    measureToolbar(c)
  }
  if (!tb.dataset.has) {
    hideToolbar(c)
    c.tbFocus = null
    return
  }
  const W = c.W
  const H = c.H
  const tbW = c.tbW
  const tbH = c.tbH
  const x = clamp(bb.x + bb.w / 2 - tbW / 2, 8, Math.max(8, W - tbW - 8))
  if (kind === 'object') {
    placeBelow(c, x, bb)
    return
  }
  const gap = kind === 'frame' ? 38 : 12
  const y0 = bb.y - tbH - gap
  let y = y0
  // Keep frame titles readable: go above a title band it would cover.
  for (const g of c.frames.values()) {
    const r = gRect(c, g)
    const top = r.y - 30
    if (x < r.x + r.w && x + tbW > r.x && y < r.y && y + tbH > top) {
      y = top - tbH - 6
    }
  }
  // Never under the page's bars at the top.
  const top = BARS_BOTTOM
  if (y < top && y0 >= top) y = y0
  if (y < top) {
    // Below the size label, or inside the picture near its top.
    y = bb.y + bb.h + 36
    if (y + tbH > H - 72) {
      y = clamp(bb.y + 12, top, Math.max(top, H - tbH - 72))
    }
  }
  tb.style.transform = translate(Math.round(x), Math.round(y))
  tb.classList.add('is-on')
  if (c.tbFocus) refocus(c)
}

/**
 * A text's, shape's, line's or group's toolbar (C-63): under the
 * selection, above it near the bottom bars; never under the top bars.
 */
function placeBelow(c: Ctx, x: number, bb: Rect) {
  const below = bb.y + bb.h + 16
  const above = bb.y - c.tbH - 16
  const y = below + c.tbH > c.H - 72 ? above : below
  const top = clamp(y, BARS_BOTTOM, Math.max(BARS_BOTTOM, c.H - c.tbH - 8))
  c.d.tb.style.transform = translate(Math.round(x), Math.round(top))
  c.d.tb.classList.add('is-on')
  if (c.tbFocus) refocus(c)
}
