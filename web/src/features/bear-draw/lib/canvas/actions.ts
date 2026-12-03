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
import type { FrameItem, ImageItem } from '../../types'
import { removeObjects } from '../scene/ops'
import type { Ctx, NodeRec } from './context'
import { closest, focusEl, h, report } from './dom'
import { ICONS } from './icons'
import type { CanvasLabels } from './labels'
import {
  editsPictures,
  firstOf,
  kidsOf,
  measure,
  recsOf,
  selKind,
  ticket,
} from './query'
import type { ActionPayload, ActionSpec } from './types'

/*
 * Actions from the toolbar, menus, keys and the 重试 button. The page's
 * onAction runs first; returning false skips the built-in behaviour.
 */

/**
 * Actions that change what is on the canvas: none of them while only
 * looking. 圈选 and 重试 stay: they work on one picture and leave the
 * canvas as it is arranged.
 */
export const CHANGES_CANVAS = new Set([
  'delete',
  'delete-frame',
  'delete-frame-all',
  'rename',
  'upload',
  'drop-files',
  'generator',
  'assets',
  'undo',
  'redo',
  'background',
  'group',
  'ungroup',
  'arrange',
  'front',
  'forward',
  'backward',
  'back',
  'lock',
  'duplicate',
  'paste',
  'merge',
])

/** 导出所选 (E-12): the formats dialog for what is selected. */
export const exportSelection = (
  L: CanvasLabels,
  named = false
): ActionSpec => ({
  id: 'export-selection',
  label: L.exportSelection,
  icon: ICONS.fileDown,
  iconOnly: !named,
})

/**
 * What deleting a frame takes along. The key (and 删除): a set goes with
 * its pictures, a frame the user made leaves what it holds, whatever its
 * layout is now. 删除画框: the frame alone. 删除画框及内容: everything in it.
 */
export function frameContents(
  how: 'delete' | 'delete-frame' | 'delete-frame-all'
): (frame: FrameItem) => boolean {
  if (how === 'delete-frame') return () => false
  if (how === 'delete-frame-all') return () => true
  return (frame) => frame.origin === 'set'
}

function download(it: ImageItem, src: string) {
  const m =
    /^data:image\/(\w+)/.exec(src) ?? /\.(png|jpe?g|webp|gif)(\?|$)/i.exec(src)
  const ext = m ? `.${m[1].toLowerCase().replace('jpeg', 'jpg')}` : '.png'
  const a = document.createElement('a')
  a.href = src
  a.download = (it.label || it.id).replaceAll(/[\\/:*?"<>|\s]+/g, '_') + ext
  document.body.append(a)
  a.click()
  a.remove()
}

/** A file made here (矢量化's SVG) saved under `name`. */
function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text)
  return new Promise((resolve, reject) => {
    const ta = h('textarea')
    ta.value = text
    ta.style.cssText = 'position:fixed;opacity:0'
    document.body.append(ta)
    ta.select()
    try {
      if (document.execCommand('copy')) resolve()
      else reject(new Error('Copy failed'))
    } catch (err) {
      reject(err)
    } finally {
      ta.remove()
    }
  })
}

export function createActions(c: Ctx) {
  const d = c.d

  /** What the action is about: the selection, unless `extra` says. */
  function payload(extra?: Partial<ActionPayload>): ActionPayload {
    const ids = [...c.sel]
    const kind = selKind(c)
    const p: ActionPayload = { ids, kind, images: [] }
    const g = kind === 'frame' ? c.frames.get(ids[0]) : undefined
    if (g) {
      p.frame = g.it
      p.images = kidsOf(c, g.id).map((n) => n.it)
    } else if (kind !== 'frame') {
      p.images = recsOf(c, ids).map((n) => n.it)
      if (p.images.length === 1) p.image = p.images[0]
    }
    return { ...p, ...extra }
  }

  function act(id: string, extra?: Partial<ActionPayload>) {
    // 撤销 and 重做 take back the pictures' tools on narrow cards too.
    const step = id === 'undo' || id === 'redo'
    if (c.readOnly && CHANGES_CANVAS.has(id) && !(step && editsPictures(c))) {
      return
    }
    if (id === 'rename') {
      const gid = extra?.ids?.[0] ?? firstOf(c.sel)
      if (gid != null && c.frames.has(gid)) c.fx.startRename(gid)
      return
    }
    const p = payload(extra)
    let skip = false
    try {
      skip = c.o.onAction?.(id, p) === false
    } catch (err) {
      report(err)
    }
    if (skip || !c.alive) return
    builtin(id, p)
  }

  const rec = (it: ImageItem | undefined): NodeRec | undefined =>
    it && c.nodes.get(it.id)

  function builtin(id: string, p: ActionPayload) {
    switch (id) {
      case 'mark':
        c.fx.setTool('mark')
        break
      case 'compare':
        if (p.images.length === 2) c.fx.compare(p.images[0].id, p.images[1].id)
        else if (p.image) startPick(p.image.id)
        break
      case 'compare-source': {
        const from = String(p.image?.meta.parentId ?? '')
        if (p.image && c.nodes.get(from)?.status === 'ready') {
          c.fx.compare(from, p.image.id, false, true)
        }
        break
      }
      case 'download':
        for (const it of p.images) {
          const n = rec(it)
          if (n?.status !== 'ready') continue
          if (n.full) download(it, n.full)
          else {
            const ok = ticket(c)
            void c.fx.fullUrl(n).then((src) => {
              if (src && ok()) download(it, src)
            })
          }
        }
        break
      case 'copy-prompt': {
        const text = p.image?.meta.prompt
        if (!text) {
          c.fx.toast(c.L.noPrompt)
          break
        }
        const ok = ticket(c)
        const say = (msg: string) => () => {
          if (ok()) c.fx.toast(msg)
        }
        copyText(text).then(say(c.L.promptCopied)).catch(say(c.L.copyFailed))
        break
      }
      case 'more':
        c.fx.openMore(p)
        break
      case 'export-png':
      case 'export-more':
      case 'export-selection':
        startExport(id)
        break
      // Without a page to name it after its project: after the picture.
      case 'save-svg':
        if (p.svg) {
          const name = (p.image?.label || 'svg').replaceAll(
            /[\\/:*?"<>|\s]+/g,
            '_'
          )
          saveFile(p.svg, `${name}-${c.L.vectorFile}.svg`)
        }
        break
      case 'delete':
      case 'delete-frame':
      case 'delete-frame-all': {
        const ids = p.ids
        const contents = frameContents(id)
        c.fx.commit((s) => removeObjects(s, ids, contents), [])
        break
      }
      case 'fit':
        c.fx.focus(p.ids.length ? p.ids : 'all', { maxScale: 1 })
        break
      case 'fit-all':
        c.fx.fit()
        break
      case 'zoom-100':
        c.fx.zoomTo(1)
        break
      default:
        c.fx.command(id)
        break
    }
  }

  /**
   * 导出 (E-01, E-02, E-12): 导出 PNG at once, or the formats dialog (for
   * the selection, else the canvas), loaded with the exporter's code. What
   * it is for is settled now, not once the code has loaded. The dialog's
   * focus goes back to the button that opened it.
   */
  function startExport(id: 'export-png' | 'export-more' | 'export-selection') {
    if (c.dialog) return
    const ok = ticket(c)
    const asked = { scene: c.scene, ids: [...c.sel] }
    const opener =
      id === 'export-more'
        ? d.exportMoreBtn
        : d.tb.querySelector<HTMLElement>('[data-act="export-selection"]')
    import('../export/dialog')
      .then((x) => {
        if (!ok() || c.dialog) return
        if (id === 'export-png') x.exportPng(c, asked)
        else x.openExport(c, opener, asked.ids)
      })
      .catch((err: unknown) => {
        report(err)
        if (ok()) c.fx.toast(c.L.exportLoadFailed)
      })
  }

  /** 对比 with one picture: the next picture clicked is the other. */
  function startPick(id: string) {
    if (c.pick?.kind === 'reference') cancelPick()
    c.pick = { kind: 'compare', id }
    c.fx.toast(c.L.pickToCompare, 0)
    c.fx.invalidate()
  }

  /** The next finished picture clicked, for the page; null when cancelled. */
  function pickReference(): Promise<string | null> {
    cancelPick()
    c.fx.closeMenu()
    c.fx.setSel([])
    return new Promise((resolve) => {
      c.pick = { kind: 'reference', done: resolve }
      c.fx.toast(c.L.pickReference, 0)
      // Esc reaches the canvas from here.
      focusEl(d.el)
      c.fx.invalidate()
    })
  }

  function cancelPick() {
    const was = c.pick
    c.pick = null
    c.fx.hideToast()
    c.fx.invalidate()
    if (was?.kind === 'reference') was.done(null)
  }

  d.tb.addEventListener('click', (e) => {
    const b = closest(e.target, '[data-act]')
    if (!b) return
    measure(c)
    const r = b.getBoundingClientRect()
    const anchor = {
      x: r.left - c.rect.left + r.width / 2,
      y: r.bottom - c.rect.top + 6,
    }
    act(b.dataset.act ?? '', { anchor })
  })

  d.el.addEventListener('click', (e) => {
    const rb = closest(e.target, '[data-cv-retry]')
    const ne = rb?.closest<HTMLElement>('.bd-cv-node')
    const n = ne ? c.nodes.get(ne.dataset.cvId ?? '') : undefined
    if (!n) return
    act('retry', { ids: [n.id], kind: 'image', image: n.it, images: [n.it] })
  })

  return { act, startPick, pickReference, cancelPick }
}
