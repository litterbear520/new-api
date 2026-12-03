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
import type { Rect } from './types'

/* Small DOM helpers shared by the canvas modules (and the halftone). */

export const SVG_NS = 'http://www.w3.org/2000/svg'

/**
 * The key belongs to an input method still composing: its Enter picks a
 * candidate and its Esc drops one, so the field's own keys leave it alone.
 */
export const composingKey = (e: KeyboardEvent): boolean =>
  // oxlint-disable-next-line unicorn/prefer-keyboard-event-key -- Safari's composing keys are keyCode 229
  e.isComposing || e.keyCode === 229

/** The command key as this system shows it. */
const MAC =
  typeof navigator !== 'undefined' &&
  /Mac|iP(hone|ad|od)/.test(navigator.userAgent)

/** A shortcut with the command key, as this system writes it: ⌘D, Ctrl+D. */
export const keys = (k: string, shift = false) =>
  MAC ? `${shift ? '⇧' : ''}⌘${k}` : `Ctrl+${shift ? 'Shift+' : ''}${k}`

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  html?: string
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (html != null) e.innerHTML = html
  return e
}

const ESC: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

/** Text made safe for innerHTML (text and attribute values). */
export const esc = (s: string | number | null | undefined): string =>
  String(s ?? '').replaceAll(/[&<>"']/g, (ch) => ESC[ch] ?? ch)

export const elOf = (t: EventTarget | null): Element | null =>
  t instanceof Element ? t : null

export function closest(
  t: EventTarget | null,
  selector: string
): HTMLElement | null {
  return elOf(t)?.closest<HTMLElement>(selector) ?? null
}

/** A text field has the keyboard: canvas shortcuts stay quiet. */
export const isTyping = (t: EventTarget | null): boolean =>
  closest(
    t,
    'input, textarea, select, [contenteditable]:not([contenteditable="false"])'
  ) != null

/** Inputs that take no text: no undo of their own. */
const NO_TEXT = new Set([
  'range',
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'color',
  'file',
  'image',
])

/** A field one types text into (it undoes its own typing). */
export const takesText = (t: EventTarget | null): boolean => {
  const el = closest(
    t,
    'input, textarea, [contenteditable]:not([contenteditable="false"])'
  )
  return !!el && !(el instanceof HTMLInputElement && NO_TEXT.has(el.type))
}

/** Nothing on the page has the keyboard. */
export const nothingFocused = (): boolean => {
  const a = document.activeElement
  return !a || a === document.body || a === document.documentElement
}

/**
 * A modal dialog outside `el` is open: Base UI hides the rest of the page
 * (aria-hidden or inert), a native one matches :modal.
 */
export function modalOpen(el: HTMLElement): boolean {
  if (el.closest('[inert], [aria-hidden="true"]')) return true
  const outside = (sel: string) =>
    [...document.querySelectorAll(sel)].some((m) => !el.contains(m))
  if (outside('[aria-modal="true"]')) return true
  try {
    return outside('dialog:modal')
  } catch {
    // No :modal (older browsers): their dialogs come from Base UI.
    return false
  }
}

/** Focus without moving the page (the canvas never scrolls into view). */
export function focusEl(e: HTMLElement | null | undefined) {
  e?.focus({ preventScroll: true })
}

export const reduced = (): boolean =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

export const now = (): number => performance.now()

/** Reports an error from a page callback without breaking the canvas. */
export function report(err: unknown) {
  if (typeof reportError === 'function') reportError(err)
}

export const translate = (x: number, y: number) =>
  `translate3d(${x}px,${y}px,0)`

/** An object's transform: at x, y, turned about its centre. */
export const placeAt = (x: number, y: number, rotation?: number) =>
  rotation ? `${translate(x, y)} rotate(${rotation}deg)` : translate(x, y)

/** The box is more than half a unit away from where x, y, w, h draw it. */
export const farFrom = (x: number, y: number, w: number, h: number, r: Rect) =>
  Math.abs(r.x - x) > 0.5 ||
  Math.abs(r.y - y) > 0.5 ||
  Math.abs(r.w - w) > 0.5 ||
  Math.abs(r.h - h) > 0.5

/** Puts a screen-space box at r. */
export function place(e: HTMLElement, r: Rect) {
  e.style.transform = translate(r.x, r.y)
  e.style.width = `${r.w}px`
  e.style.height = `${r.h}px`
}

/** Reused overlay boxes (selection outlines, badges, drop ghosts). */
export type Pool = {
  begin: () => void
  next: () => HTMLDivElement
  end: () => void
}

export function mkPool(parent: HTMLElement, cls: string): Pool {
  const items: HTMLDivElement[] = []
  let used = 0
  return {
    begin() {
      used = 0
    },
    next() {
      let e = items[used]
      if (!e) {
        e = h('div', cls)
        parent.append(e)
        items.push(e)
      }
      if (e.style.display) e.style.display = ''
      used++
      return e
    },
    end() {
      for (let i = used; i < items.length; i++) {
        if (items[i].style.display !== 'none') items[i].style.display = 'none'
      }
    },
  }
}

/**
 * Puts `els` (children of `parent`) in this order, moving only those out
 * of place: an element moved in the DOM restarts its animations.
 */
export function orderChildren(parent: HTMLElement, els: readonly Element[]) {
  let at: ChildNode | null = parent.firstChild
  for (const el of els) {
    if (el === at) at = at.nextSibling
    else if (at) at.before(el)
    else parent.append(el)
  }
}
