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
import { vi } from 'vitest'

import type { CanvasApi } from '../lib/canvas/types'

/* Helpers for the tests of the picture toolbar and its tools. */

/** The selection settles and the toolbar is drawn. */
export const settle = () => new Promise((r) => setTimeout(r, 400))
export const nextFrame = () =>
  new Promise<void>((r) => requestAnimationFrame(() => r()))

export function tb(cv: CanvasApi): HTMLElement {
  const el = cv.el.querySelector<HTMLElement>('.bd-cv-tb')
  if (!el) throw new Error('no toolbar')
  return el
}

/** The toolbar's controls as a user reads them: name, and off or on. */
export const controls = (cv: CanvasApi) =>
  [...tb(cv).querySelectorAll<HTMLElement>('button, input, select')].map(
    (b) =>
      `${b.getAttribute('aria-label') ?? b.textContent}${(b as HTMLButtonElement).disabled ? ' (off)' : ''}`
  )

/** A control of the toolbar by its name. */
export function control<T extends HTMLElement = HTMLButtonElement>(
  cv: CanvasApi,
  name: string
): T {
  const el = [
    ...tb(cv).querySelectorAll<HTMLElement>('button, input, select'),
  ].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)
  if (!el) throw new Error(`no control ${name}: ${controls(cv).join(', ')}`)
  return el as T
}

/**
 * jsdom lays nothing out: the toolbar's controls get widths as a browser
 * would give them (an icon 32 px, a named control 40 px and 7 px a
 * letter, a divider 7 px, the bar's padding 8 px). Returns the undo.
 */
export function layOutBar(): () => void {
  const width = (el: Element): number => {
    if (el.classList.contains('bd-cv-tb')) {
      const parts = el.querySelectorAll('.bd-cv-tb-btn, .bd-cv-tb-sep')
      return [...parts].reduce((w, b) => w + width(b), 8)
    }
    if (el.classList.contains('bd-cv-tb-sep')) return 7
    if (!el.classList.contains('bd-cv-tb-btn')) return 0
    if (el.classList.contains('is-icon')) return 32
    return 40 + (el.textContent?.length ?? 0) * 7
  }
  const spy = vi
    .spyOn(HTMLElement.prototype, 'offsetWidth', 'get')
    .mockImplementation(function (this: HTMLElement) {
      return width(this)
    })
  return () => spy.mockRestore()
}

/** The toolbar's width as laid out by layOutBar. */
export const barWidth = (cv: CanvasApi) => tb(cv).offsetWidth

/** Where the toolbar's top-left corner is (screen px). */
export function barAt(cv: CanvasApi) {
  const m = /translate3d\((-?[\d.]+)px,\s*(-?[\d.]+)px/.exec(
    tb(cv).style.transform
  )
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null
}

/** Selects the objects and waits for the toolbar. */
export async function showing(cv: CanvasApi, ids: string[]) {
  cv.select(ids)
  await settle()
  await nextFrame()
}

/** The open menu's items: name, and off. */
export const menuItems = (cv: CanvasApi) =>
  [...cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu [role="menuitem"]')].map(
    (b) =>
      `${b.querySelector('span')?.textContent}${(b as HTMLButtonElement).disabled ? ' (off)' : ''}`
  )

/** Sends a key to whatever has the focus. */
export function press(key: string, opts: KeyboardEventInit = {}) {
  const e = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...opts,
  })
  ;(document.activeElement ?? document.body).dispatchEvent(e)
  return e
}

export const focused = () => document.activeElement as HTMLElement | null

/** The bar's button that opens the tools not on it. */
export const MORE_TOOLS = 'More image tools'

/**
 * Starts a picture tool as a user does: its button on the bar when it is
 * pinned, else from 更多图片工具.
 */
export function pickTool(cv: CanvasApi, name: string) {
  const pinned = [
    ...tb(cv).querySelectorAll<HTMLElement>('[data-pic="tool"]'),
  ].find((b) => b.getAttribute('aria-label') === name)
  if (pinned) {
    // A click focuses a button first, as browsers do.
    pinned.focus()
    pinned.click()
    return
  }
  control(cv, MORE_TOOLS).click()
  const item = [
    ...cv.el.querySelectorAll<HTMLElement>('.bd-cv-menu-item'),
  ].find((b) => b.textContent === name)
  if (!item) throw new Error(`no tool ${name}: ${menuItems(cv).join(', ')}`)
  item.click()
}
