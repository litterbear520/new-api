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
import { STORAGE_KEYS } from '../../constants'

/*
 * The picture tools of the picture toolbar (T-01 … T-07), in the replica's
 * order (studio/image-toolbar.js imageTools) without GIF动图, and which of
 * them the user pinned to the bar. The pins are kept in this browser for
 * every project.
 */

/** Lucide icons (ISC licence), as in icons.ts. */
const ic = (paths: string) =>
  `<svg class="bd-cv-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`

export const TOOL_ICONS = {
  quickEdit: ic(
    '<path d="M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0L14.06 8.5A2 2 0 0 0 15.5 9.94l6.14 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z"/>'
  ),
  upscale: ic(
    '<circle cx="12" cy="12" r="3"/><path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/>'
  ),
  removeBg: ic(
    '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>'
  ),
  splitLayers: ic(
    '<path d="M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z"/><path d="M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12"/><path d="M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17"/>'
  ),
  expand: ic(
    '<path d="m15 15 6 6"/><path d="m15 9 6-6"/><path d="M21 16v5h-5"/><path d="M21 8V3h-5"/><path d="M3 16v5h5"/><path d="m3 21 6-6"/><path d="M3 8V3h5"/><path d="M9 9 3 3"/>'
  ),
  erase: ic(
    '<path d="M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21"/><path d="m5.082 11.09 8.828 8.828"/>'
  ),
  crop: ic(
    '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>'
  ),
  adjust: ic(
    '<path d="M10 5H3"/><path d="M12 19H3"/><path d="M14 3v4"/><path d="M16 17v4"/><path d="M21 12h-9"/><path d="M21 19h-5"/><path d="M21 5h-7"/><path d="M8 10v4"/><path d="M8 12H3"/>'
  ),
  angles: ic(
    '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>'
  ),
  vectorize: ic(
    '<path d="M15.707 21.293a1 1 0 0 1-1.414 0l-1.586-1.586a1 1 0 0 1 0-1.414l5.586-5.586a1 1 0 0 1 1.414 0l1.586 1.586a1 1 0 0 1 0 1.414z"/><path d="m18 13-1.375-6.874a1 1 0 0 0-.746-.776L3.235 2.028a1 1 0 0 0-1.207 1.207L5.35 15.879a1 1 0 0 0 .776.746L13 18"/><path d="m2.3 2.3 7.286 7.286"/><circle cx="11" cy="11" r="2"/>'
  ),
  editText: ic(
    '<path d="M12 4v16"/><path d="M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2"/><path d="M9 20h6"/>'
  ),
  transform: ic(
    '<path d="M8 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h3"/><path d="M16 3h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-3"/><path d="M12 20v2"/><path d="M12 14v2"/><path d="M12 8v2"/><path d="M12 2v2"/>'
  ),
  moveObject: ic(
    '<path d="M12 2v20"/><path d="m15 19-3 3-3-3"/><path d="m19 9 3 3-3 3"/><path d="M2 12h20"/><path d="m5 9-3 3 3 3"/><path d="m9 5 3-3 3 3"/>'
  ),
  mockup: ic(
    '<path d="M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"/>'
  ),
  flipY: ic(
    '<path d="M21 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v3"/><path d="M21 16v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3"/><path d="M4 12H2"/><path d="M10 12H8"/><path d="M16 12h-2"/><path d="M22 12h-2"/>'
  ),
  rotate: ic(
    '<path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/>'
  ),
  back: ic('<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>'),
  grid: ic(
    '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>'
  ),
}

export const IMAGE_TOOLS = [
  'upscale',
  'removeBg',
  'splitLayers',
  'expand',
  'erase',
  'crop',
  'adjust',
  'angles',
  'vectorize',
  'editText',
  'transform',
  'moveObject',
  'mockup',
] as const

export type ImageToolId = (typeof IMAGE_TOOLS)[number]

/** A tool the page can open on a picture: one of these, or 快捷编辑. */
export type HomeToolId = ImageToolId | 'quick'

/**
 * Opening a tool from outside the canvas (CanvasApi.openTool): open, not
 * yet (the picture is not read in), or never here (locked, a narrow card's
 * 拆分图层, a tool the page gave nothing for).
 */
export type ToolOpening = 'open' | 'wait' | 'no'

/**
 * The tools that change the picture here, in this order on narrow cards'
 * toolbar.
 */
export const PICTURE_TOOLS = [
  'crop',
  'adjust',
  'transform',
  'vectorize',
] as const satisfies readonly ImageToolId[]

/**
 * The tools that put the picture and their sentence (labels.toolPrompts)
 * into the chat's box (M-01 … M-07); the user sends it.
 */
export const PROMPT_TOOLS = [
  'upscale',
  'removeBg',
  'expand',
  'erase',
  'angles',
  'moveObject',
  'mockup',
] as const satisfies readonly ImageToolId[]

export type PromptToolId = (typeof PROMPT_TOOLS)[number]

export const isPromptTool = (id: ImageToolId): id is PromptToolId =>
  (PROMPT_TOOLS as readonly ImageToolId[]).includes(id)

/**
 * 更多 on narrow cards, where only a picture's own tools change the
 * canvas: those that fill the chat's box, and 改文字.
 */
export const NARROW_MORE: readonly ImageToolId[] = IMAGE_TOOLS.filter(
  (id) => isPromptTool(id) || id === 'editText'
)

/** The bar's tools in the user's order, and whether they show their names. */
export type ToolPrefs = { pins: ImageToolId[]; names: boolean }

/** The tools that work, so that a picture's bar is not a row of greyed ones. */
export const DEFAULT_PREFS: ToolPrefs = {
  pins: ['crop', 'adjust', 'transform'],
  names: true,
}

const known = new Set<unknown>(IMAGE_TOOLS)

/**
 * Settings read back: pins in their order without repeats or tools this
 * build does not know (none pinned is fine); the defaults for anything
 * that is not settings.
 */
export function toolPrefs(raw: unknown): ToolPrefs {
  const v =
    typeof raw === 'object' && raw !== null
      ? (raw as Record<string, unknown>)
      : {}
  const pins = Array.isArray(v.pins)
    ? [...new Set(v.pins.filter((k): k is ImageToolId => known.has(k)))]
    : [...DEFAULT_PREFS.pins]
  const names = typeof v.names === 'boolean' ? v.names : DEFAULT_PREFS.names
  return { pins, names }
}

export function readToolPrefs(): ToolPrefs {
  try {
    const text = localStorage.getItem(STORAGE_KEYS.imageTools)
    return toolPrefs(text ? JSON.parse(text) : null)
  } catch {
    return toolPrefs(null)
  }
}

export function writeToolPrefs(prefs: ToolPrefs) {
  try {
    localStorage.setItem(STORAGE_KEYS.imageTools, JSON.stringify(prefs))
  } catch {
    // Private mode or full: the bar keeps them until the page reloads.
  }
}
