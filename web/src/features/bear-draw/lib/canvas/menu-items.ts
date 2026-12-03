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
import { groupTarget, lockedIn, selectionRoots } from '../scene/ops'
import { CHANGES_CANVAS, frameContents } from './actions'
import type { Ctx, NodeRec } from './context'
import { elOf, esc, h, isTyping, keys } from './dom'
import { ICONS } from './icons'
import {
  containable,
  costText,
  firstOf,
  hasSentPrompt,
  local,
  mergeable,
  measure,
  selKind,
  selNode,
  toWorld,
} from './query'
import type { ActionPayload, MenuItem, SelectionKind } from './types'

/* What the right-click and ⋯ menus offer for the selection. */

type Entry = Exclude<MenuItem, { sep: true }>

export function createMenuItems(c: Ctx) {
  /**
   * Group, ungroup, copy, restack and lock, as far as they apply to the
   * selection: a locked selection offers only to unlock (and copy).
   */
  function arrange(): MenuItem[] {
    const L = c.L
    const list = c.scene.items.filter((it) => c.sel.has(it.id))
    if (!list.length) return []
    const locked = list.every((it) => it.locked)
    const copyable = list.some(
      (it) => it.kind !== 'image' || it.status !== 'pending'
    )
    const copies: MenuItem[] = copyable
      ? [
          {
            id: 'duplicate',
            label: L.duplicate,
            icon: ICONS.copyPlus,
            kbd: keys('D'),
          },
          { id: 'copy', label: L.copy, icon: ICONS.copy, kbd: keys('C') },
        ]
      : []
    const lock: Entry = locked
      ? { id: 'lock', label: L.unlock, icon: ICONS.unlock }
      : { id: 'lock', label: L.lock, icon: ICONS.lock }
    if (locked) return [lock, ...copies]
    // Inside something locked: nothing to change here but copies.
    if (list.every((it) => lockedIn(c.scene, it.id))) return copies
    const out: MenuItem[] = []
    if (containable(c)) {
      out.push({ id: 'arrange', label: L.arrange, icon: ICONS.arrange })
    }
    if (selectionRoots(c.scene, [...c.sel]).length > 1) {
      out.push({
        id: 'group',
        label: L.group,
        icon: ICONS.group,
        kbd: keys('G'),
      })
    }
    if (mergeable(c)) {
      out.push({
        id: 'merge',
        label: L.mergeLayers,
        title: L.mergeTip,
        icon: ICONS.layers,
      })
    }
    if (list.some((it) => it.kind === 'group')) {
      out.push({
        id: 'ungroup',
        label: L.ungroup,
        icon: ICONS.ungroup,
        kbd: keys('G', true),
      })
    }
    out.push(
      ...copies,
      { sep: true },
      {
        id: 'front',
        label: L.bringToFront,
        icon: ICONS.toFront,
        kbd: keys(']', true),
      },
      {
        id: 'forward',
        label: L.bringForward,
        icon: ICONS.forward,
        kbd: keys(']'),
      },
      {
        id: 'backward',
        label: L.sendBackward,
        icon: ICONS.backward,
        kbd: keys('['),
      },
      {
        id: 'back',
        label: L.sendToBack,
        icon: ICONS.toBack,
        kbd: keys('[', true),
      },
      lock
    )
    return out
  }

  /** The deletes: none for a locked selection, two ways for a frame. */
  function deletes(kind: SelectionKind | null): MenuItem[] {
    const L = c.L
    const held = (id: string) => !c.sel.has(id) || lockedIn(c.scene, id)
    if (c.scene.items.every((it) => held(it.id))) return []
    const del: Entry = {
      id: 'delete',
      label: L.delete,
      icon: ICONS.trash,
      danger: true,
    }
    if (kind !== 'frame') return [kind === 'image' ? { ...del, kbd: '⌫' } : del]
    const g = c.frames.get(firstOf(c.sel) ?? '')
    // What the key deletes, as it decides it.
    if (g && frameContents('delete')(g.it)) {
      return [
        { id: 'delete-frame', label: L.deleteFrame, icon: ICONS.trash },
        { ...del, label: L.deleteSet },
      ]
    }
    return [
      { ...del, label: L.deleteFrame, kbd: '⌫' },
      {
        id: 'delete-frame-all',
        label: L.deleteFrameAll,
        icon: ICONS.trash,
        danger: true,
      },
    ]
  }

  function defaultMenu(
    kind: SelectionKind | null,
    n: NodeRec | null
  ): MenuItem[] {
    const L = c.L
    const tail = (head: MenuItem[]): MenuItem[] => {
      const parts = [head, arrange(), deletes(kind)].filter((p) => p.length)
      return parts.flatMap((p, i) => (i ? [{ sep: true } as const, ...p] : p))
    }
    // 导出所选 (E-12)
    const exportSel: Entry = {
      id: 'export-selection',
      label: L.exportSelection,
      icon: ICONS.fileDown,
    }
    if (kind === 'frame') {
      return tail([
        { id: 'export', label: L.exportSet, icon: ICONS.folderDown },
        exportSel,
        { id: 'fit', label: L.viewSet, icon: ICONS.scan },
        { id: 'rename', label: L.rename, icon: ICONS.pen },
      ])
    }
    if (kind === 'object') return tail([exportSel])
    if (kind === 'multi') {
      const pictures = [...c.sel].filter((id) => c.nodes.has(id)).length
      const head: MenuItem[] = pictures
        ? [
            {
              id: 'download',
              label: L.downloadCount(pictures),
              icon: ICONS.download,
            },
          ]
        : []
      head.push(exportSel, { id: 'fit', label: L.viewThese, icon: ICONS.scan })
      return tail(head)
    }
    const sent: MenuItem[] =
      n && hasSentPrompt(c, n)
        ? [{ id: 'sent-prompt', label: L.sentPrompt, icon: ICONS.type }]
        : []
    if (n?.status === 'failed') {
      return tail([{ id: 'retry', label: L.retry, icon: ICONS.retry }, ...sent])
    }
    const fit: Entry = { id: 'fit', label: L.viewLarger, icon: ICONS.scan }
    if (n?.status === 'pending') return tail([fit])
    const parent = c.nodes.get(String(n?.it.meta.parentId ?? ''))
    const list: MenuItem[] = [
      { id: 'edit', label: L.edit, icon: ICONS.sparkles },
      { id: 'mark', label: L.markWhat, icon: ICONS.lasso, kbd: 'M' },
    ]
    // the same actions as the toolbar above the picture
    if (parent?.status === 'ready') {
      list.push({
        id: 'compare-source',
        label: L.compareSource,
        icon: ICONS.compareSource,
      })
    }
    list.push(
      { id: 'compare', label: L.compareWith, icon: ICONS.compare },
      { id: 'download', label: L.download, icon: ICONS.download },
      exportSel
    )
    if (n?.it.meta.prompt) {
      list.push({ id: 'copy-prompt', label: L.copyPrompt, icon: ICONS.copy })
    }
    list.push(...sent, { sep: true }, fit)
    return tail(list)
  }

  /**
   * The menu for the selection; while only looking, without changes; on
   * narrow cards without 导出所选.
   */
  function menuItems(kind: SelectionKind | null): MenuItem[] {
    const list = defaultMenu(kind, selNode(c))
    if (!c.readOnly) return list
    // Nothing to paste into while only looking, so nothing to copy either.
    const out = (id: string) =>
      CHANGES_CANVAS.has(id) ||
      id === 'copy' ||
      (c.pictureTools && id === 'export-selection')
    const kept = list.filter((it) => it.sep || !it.id || !out(it.id))
    // No separator left at either end or twice in a row.
    return kept.filter(
      (it, i) => !it.sep || (i > 0 && i < kept.length - 1 && !kept[i + 1]?.sep)
    )
  }

  /** Model, cost, time and description on top of a picture's menu. */
  function metaHead(n: NodeRec | null): HTMLElement | null {
    if (!n) return null
    const m = n.it.meta
    const bits = [
      m.model ? c.L.modelName(m.model) : null,
      m.cost != null ? costText(c, m.cost) : null,
      m.secs != null ? c.L.seconds(Math.round(m.secs)) : null,
    ].filter((b): b is string => !!b)
    if (!bits.length && !m.prompt) return null
    const row = bits.length
      ? `<div class="bd-cv-mh-row">${bits.map((b) => `<span>${esc(b)}</span>`).join('<i>·</i>')}</div>`
      : ''
    const prompt = m.prompt
      ? `<div class="bd-cv-mh-prompt">${esc(m.prompt)}</div>`
      : ''
    return h('div', 'bd-cv-menu-head', row + prompt)
  }

  function openMore(p: ActionPayload) {
    const kind = selKind(c)
    let items = menuItems(kind)
    if (kind === 'image') {
      // What the picture's toolbar has is left out (an edited picture's
      // has 对比原图 only: 对比… stays here).
      const bar = c.d.tbActs
      const onBar = (id: string) =>
        [...bar.querySelectorAll<HTMLElement>('[data-act]')].some(
          (b) => b.dataset.act === id
        )
      items = items.filter((it) => it.sep || !it.id || !onBar(it.id))
    }
    const at = p.anchor ?? { x: c.W / 2, y: c.H / 2 }
    c.fx.openMenu(
      items,
      { x: at.x, y: at.y, align: 'center' },
      metaHead(selNode(c)),
      undefined,
      c.d.tb.querySelector<HTMLElement>('[data-act="more"]')
    )
  }

  function onContextMenu(e: MouseEvent) {
    const t = elOf(e.target)
    if (!t || t.closest('.bd-cv-ui') || isTyping(t)) return
    e.preventDefault()
    measure(c)
    const pt = local(c, e)
    const ne = t.closest<HTMLElement>('.bd-cv-node, .bd-cv-obj')
    const te = t.closest<HTMLElement>('[data-cv-title]')
    if (ne) {
      // A group's member stands for its group, as a click does.
      const id = groupTarget(c.scene, ne.dataset.cvId ?? '', [...c.sel])
      if (!c.sel.has(id)) c.fx.setSel([id])
    } else if (te) {
      c.fx.setSel([te.dataset.cvTitle ?? ''])
    } else {
      const L = c.L
      const worldPoint = toWorld(c, pt)
      const items: MenuItem[] = [
        { id: 'fit-all', label: L.fitAll, icon: ICONS.scan, kbd: '⇧1' },
        { id: 'zoom-100', label: L.zoom100, icon: ICONS.plus, kbd: '⇧0' },
      ]
      if (!c.readOnly) {
        items.push(
          { sep: true },
          {
            id: 'upload',
            label: L.upload,
            icon: ICONS.upload,
            payload: { worldPoint },
          }
        )
        if (c.clip?.epoch === c.epoch) {
          items.push({
            id: 'paste',
            label: L.paste,
            icon: ICONS.paste,
            kbd: keys('V'),
          })
        }
      }
      c.fx.openMenu(items, pt)
      return
    }
    const kind = selKind(c)
    const head = kind === 'image' ? metaHead(selNode(c)) : null
    c.fx.openMenu(menuItems(kind), pt, head)
  }

  return { openMore, onContextMenu }
}
