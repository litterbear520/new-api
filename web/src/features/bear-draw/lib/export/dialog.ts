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
  blocksDownloads,
  openSaveSheet,
} from '../../components/canvas/save-sheet-state'
import type { Scene } from '../../types'
import { packableSets } from '../canvas-model'
import type { Ctx } from '../canvas/context'
import { esc, focusEl, h, report } from '../canvas/dom'
import { ICONS } from '../canvas/icons'
import type { CanvasLabels } from '../canvas/labels'
import { download, packSet, packSets } from '../export'
import { selectedItems, selectionRoots } from '../scene/ops'
import { nothingIn } from './drawing'
import { FORMATS, type FormatId } from './formats'
import { type Exported, exportDrawing, LoadFailed } from './run'

/*
 * 导出 (E-01, E-02, E-12, E-13), loaded the first time it is used: 导出 PNG
 * at once, and the dialog with every format (文件格式, a note on what some
 * formats do, 导出, a line saying how it goes). What goes out is what was
 * selected when 导出 PNG or the dialog was asked for (Asked), with all it
 * holds, else the whole canvas: for 导出 PNG as the canvas was then, for
 * the dialog as it is when 导出 is pressed. With a set in it (nothing
 * selected: the latest set shown) the list also has 套图打包, which packs
 * it as 导出这一组 does (C-96), several sets in one ZIP. The dialog follows
 * the canvas while it is open. One export runs at a time on a canvas
 * (Exporting); the dialog shows it however often it is opened.
 */

type Choice = FormatId | 'set-zip'

/** The canvas and its selection when an export was asked for (a press, ⌘E). */
export type Asked = { scene: Scene; ids: readonly string[] }

/** How an export that ran ended. */
type Ended = 'done' | 'empty' | 'load-failed' | 'failed'

/**
 * How an export went: 'busy', another was running; 'gone', another project
 * opened or the canvas went meanwhile.
 */
type Outcome = Ended | 'busy' | 'gone'

const FOCUSABLE = 'button:not([disabled]), select'

/**
 * A canvas's export, for the project shown when it began (`epoch`): the
 * one running (`job`) and how the last one ended. Another project or the
 * canvas going ends it: what a job of it brings back later is neither
 * downloaded nor told, and holds up nothing. The dialog open now draws its
 * button and status line from it (`show`); `ended` is for that dialog.
 */
type Exporting = {
  epoch: number
  job: object | null
  ended: Exclude<Ended, 'done'> | null
  show: (() => void) | null
}

const states = new WeakMap<Ctx, Exporting>()

/** The canvas's export for the project it shows. */
function exportingOf(c: Ctx): Exporting {
  const now = states.get(c)
  if (now && now.epoch === c.epoch && c.alive) return now
  const fresh: Exporting = {
    epoch: c.epoch,
    job: null,
    ended: null,
    show: null,
  }
  states.set(c, fresh)
  return fresh
}

/** The format picked last, picked again when the dialog next opens. */
let lastChoice: Choice = 'png'

/**
 * The sets 套图打包 packs (packableSets): the outermost ones in the
 * selection and all it holds; with nothing selected, the page's latest.
 */
export function setsOf(c: Ctx, ids: readonly string[]): string[] {
  const packable = packableSets(c.scene)
  if (!ids.length) {
    const id = c.o.latestSet?.()
    return id && packable.has(id) ? [id] : []
  }
  const sets = selectedItems(c.scene, ids).filter((it) => packable.has(it.id))
  return selectionRoots(
    c.scene,
    sets.map((f) => f.id)
  ).map((f) => f.id)
}

/** What the dialog's status line or the toast says. */
function said(L: CanvasLabels, how: Exclude<Ended, 'done'>): string {
  if (how === 'empty') return L.exportEmpty
  if (how === 'load-failed') return L.exportLoadFailed
  return L.exportFailed
}

/** The note under the list: what the format does beyond the obvious. */
function noteOf(L: CanvasLabels, choice: string, picked: boolean): string {
  if (choice === 'jpeg') return L.exportNoteJpeg
  if (choice === 'pdf' || choice === 'pptx' || choice === 'pptx-editable') {
    return L.exportNotePages
  }
  if (choice === 'set-zip') {
    return picked ? L.exportNoteSetPicked : L.exportNoteSetLatest
  }
  return ''
}

/** WeChat and QQ ignore downloads: the file goes to the long-press sheet. */
function toSheet(file: Exported) {
  openSaveSheet([
    {
      key: file.fileName,
      label: file.fileName.replace(/\.[^.]+$/, ''),
      w: file.w,
      h: file.h,
      read: () => Promise.resolve(file.blob),
    },
  ])
}

/**
 * Makes the file of `ids` in `scene` and downloads it (`sheet`: hands it
 * to the long-press sheet) while `mine()`.
 */
async function make(
  c: Ctx,
  { scene, ids }: Asked,
  choice: Choice,
  sets: readonly string[],
  mine: () => boolean,
  sheet: boolean
): Promise<Ended | 'gone'> {
  const name = c.o.exportName?.() ?? ''
  try {
    if (choice === 'set-zip') {
      let pack = null
      if (sets.length > 1) pack = await packSets(scene, sets, name)
      else if (sets.length) pack = await packSet(scene, sets[0])
      if (!mine()) return 'gone'
      if (!pack) return 'failed'
      download(pack.file, pack.name)
      return 'done'
    }
    const file = await exportDrawing(c, scene, [...ids], choice, name)
    if (!mine()) return 'gone'
    if (file === 'empty') return 'empty'
    if (sheet) toSheet(file)
    else download(file.blob, file.fileName)
    return 'done'
  } catch (err) {
    report(err)
    if (!mine()) return 'gone'
    return err instanceof LoadFailed ? 'load-failed' : 'failed'
  }
}

/**
 * Exports `asked` (no ids: the canvas) as `choice` and downloads the file
 * (make), unless another export runs on the canvas.
 */
async function run(
  c: Ctx,
  asked: Asked,
  choice: Choice,
  sets: readonly string[],
  sheet = false
): Promise<Outcome> {
  const state = exportingOf(c)
  if (state.job) return 'busy'
  const job = {}
  const mine = () => exportingOf(c).job === job
  state.job = job
  state.ended = null
  state.show?.()
  const how = await make(c, asked, choice, sets, mine, sheet)
  if (how === 'gone' || !mine()) return 'gone'
  state.job = null
  state.ended = how === 'done' ? null : how
  state.show?.()
  return how
}

/**
 * 导出 PNG (⌘E, the tools bar): what was selected, else the canvas, as
 * `asked`; the toast says what went out. In WeChat and QQ the long-press
 * sheet shows it instead, and the toast goes.
 */
export function exportPng(c: Ctx, asked: Asked) {
  const L = c.L
  const sheet = blocksDownloads(navigator.userAgent)
  c.fx.toast(L.exporting)
  void run(c, asked, 'png', [], sheet).then((how) => {
    if (how === 'gone' || how === 'busy') return
    if (how !== 'done') c.fx.toast(said(L, how))
    else if (sheet) c.fx.hideToast()
    else c.fx.toast(asked.ids.length ? L.exportedSelection : L.exportedCanvas)
  })
}

/**
 * The formats dialog for `ids`, selected when it was asked for (导出所选),
 * else the canvas (导出). Modal over the canvas: the focus stays in it,
 * Esc or a press beside it closes it, and the focus goes back to `opener`.
 */
export function openExport(
  c: Ctx,
  opener: HTMLElement | null,
  ids: readonly string[]
) {
  const L = c.L
  const title = ids.length ? L.exportSelection : L.export
  const choices: Array<[Choice, string]> = [
    ...FORMATS.map((f): [Choice, string] => [f.id, L[f.label]]),
    ['set-zip', L.formatSetZip],
  ]
  // 套图打包 while the canvas has a set to pack (show).
  const offered = (id: Choice) => id !== 'set-zip' || setsOf(c, ids).length > 0
  const picked = offered(lastChoice) ? lastChoice : 'png'
  const options = choices
    .filter(([id]) => offered(id))
    .map(
      ([id, name]) =>
        `<option value="${id}"${id === picked ? ' selected' : ''}>${esc(name)}</option>`
    )
    .join('')

  const scrim = h('div', 'bd-cv-dlg-scrim')
  const dlg = h('div', 'bd-cv-dlg bd-cv-export')
  dlg.setAttribute('role', 'dialog')
  dlg.setAttribute('aria-modal', 'true')
  dlg.setAttribute('aria-label', title)
  dlg.innerHTML = `<header class="bd-cv-dlg-head"><div><h2>${esc(title)}</h2></div><button type="button" class="bd-cv-dlg-btn is-icon" data-dlg="close" aria-label="${esc(L.close)}" title="${esc(L.close)}">${ICONS.x}</button></header><footer class="bd-cv-dlg-foot"><label><span>${esc(L.fileFormat)}</span><select data-dlg="format">${options}</select></label><button type="button" class="bd-cv-dlg-btn is-primary" data-dlg="export">${ICONS.download}<span>${esc(L.export)}</span></button></footer><p class="bd-cv-export-note"></p><p class="bd-cv-export-status" role="status"></p>`
  scrim.append(dlg)
  const select = dlg.querySelector<HTMLSelectElement>('[data-dlg="format"]')
  const button = dlg.querySelector<HTMLButtonElement>('[data-dlg="export"]')
  const note = dlg.querySelector<HTMLElement>('.bd-cv-export-note')
  const status = dlg.querySelector<HTMLElement>('[role="status"]')
  if (!select || !button || !note || !status) throw new Error('Export markup')

  let open = true

  /**
   * 套图打包 in the list, the note, the button and the status line, as the
   * canvas, the format picked and the canvas's export are now: when the
   * dialog opens, the canvas changes, another format is picked, an export
   * ends.
   */
  function show() {
    if (!select || !button || !note || !status) return
    const zip = select.querySelector('option[value="set-zip"]')
    if (offered('set-zip')) {
      if (!zip) select.add(new Option(L.formatSetZip, 'set-zip'))
    } else zip?.remove()
    const { job, ended } = exportingOf(c)
    const empty = select.value !== 'set-zip' && nothingIn(c.scene, ids)
    note.textContent = noteOf(L, select.value, ids.length > 0)
    // A button turned off drops the focus: it stays in the dialog (Esc).
    const held = document.activeElement === button
    button.disabled = !!job || empty
    if (held && button.disabled) focusEl(select)
    let line = ''
    if (job) line = L.exporting
    else if (ended) line = said(L, ended)
    else if (empty) line = L.exportEmpty
    status.textContent = line
    status.classList.toggle('is-error', !job && !!line)
  }

  async function go() {
    if (!select || exportingOf(c).job) return
    const choice = choices.find(([id]) => id === select.value)?.[0]
    if (!choice) return
    lastChoice = choice
    // The canvas as it is now, and the sets it has now.
    const how = await run(c, { scene: c.scene, ids }, choice, setsOf(c, ids))
    if (how === 'gone' || how === 'busy') return
    if (open && how === 'done') close()
    // Closed meanwhile and not opened again: a toast says how it ended.
    else if (!open && how !== 'done' && !exportingOf(c).show) {
      c.fx.toast(said(L, how))
    }
  }

  function close(refocus = true) {
    open = false
    scrim.remove()
    if (c.dialog === handle) c.dialog = null
    const state = exportingOf(c)
    if (state.show === show) state.show = null
    if (!refocus) return
    if (opener?.isConnected && !opener.closest('[hidden]')) {
      focusEl(opener)
      return
    }
    // A toolbar's button drawn again: the toolbar gives it the focus.
    const act = opener?.dataset.act
    if (act && opener?.closest('.bd-cv-tb')) c.tbFocus = act
    focusEl(c.d.el)
    c.fx.invalidate()
  }

  /** Closed by the user (关闭, Esc, beside it): the toast says one goes on. */
  function dismiss() {
    if (exportingOf(c).job) c.fx.toast(L.exportGoesOn)
    close()
  }

  button.addEventListener('click', () => void go())
  dlg
    .querySelector('[data-dlg="close"]')
    ?.addEventListener('click', () => dismiss())
  select.addEventListener('change', () => {
    const state = exportingOf(c)
    state.ended = null
    show()
  })
  scrim.addEventListener('pointerdown', (e) => {
    if (e.target === scrim) dismiss()
  })
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      dismiss()
      return
    }
    if (e.key === 'Tab') {
      // The focus stays in the dialog.
      const list = [...dlg.querySelectorAll<HTMLElement>(FOCUSABLE)]
      const t = e.target instanceof HTMLElement ? e.target : null
      const at = t ? list.indexOf(t) : -1
      e.preventDefault()
      const step = e.shiftKey ? -1 : 1
      list[(at + step + list.length) % list.length]?.focus()
    }
  })
  scrim.addEventListener('wheel', (e) => e.stopPropagation())

  const handle = { close, refresh: show }
  c.dialog = handle
  // Opened again while one runs: it shows that one until it ends.
  const state = exportingOf(c)
  state.ended = null
  state.show = show
  show()
  c.fx.closeMenu()
  c.d.ui.append(scrim)
  focusEl(select)
}
