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
import type { CanvasLabels } from '../canvas/labels'
import type { Drawing } from './drawing'

/*
 * The formats a drawing exports to (E-03 to E-10). Each loads its code and
 * library only when it is used (E-13); a load that failed is tried again
 * on the next call.
 */

export type FormatId =
  | 'png'
  | 'jpeg'
  | 'svg'
  | 'html'
  | 'pdf'
  | 'pptx'
  | 'pptx-editable'
  | 'psd'

export type Encode = (d: Drawing) => Promise<Blob>

export type Format = {
  id: FormatId
  /** Its name in 导出's list of formats. */
  label: Extract<keyof CanvasLabels, `format${string}`>
  /** The file name's ending. */
  ext: string
  encode: () => Promise<Encode>
}

export const FORMATS: readonly Format[] = [
  {
    id: 'png',
    label: 'formatPng',
    ext: 'png',
    encode: async () => (await import('./png')).png,
  },
  {
    id: 'jpeg',
    label: 'formatJpeg',
    ext: 'jpg',
    encode: async () => (await import('./png')).jpeg,
  },
  {
    id: 'svg',
    label: 'formatSvg',
    ext: 'svg',
    encode: async () => (await import('./svg')).svg,
  },
  {
    id: 'html',
    label: 'formatHtml',
    ext: 'html',
    encode: async () => (await import('./svg')).html,
  },
  {
    id: 'pdf',
    label: 'formatPdf',
    ext: 'pdf',
    encode: async () => (await import('./pdf')).pdf,
  },
  {
    id: 'pptx',
    label: 'formatPptx',
    ext: 'pptx',
    encode: async () => (await import('./pptx')).pptx,
  },
  {
    id: 'pptx-editable',
    label: 'formatPptxEditable',
    ext: 'pptx',
    encode: async () => (await import('./pptx')).editablePptx,
  },
  {
    id: 'psd',
    label: 'formatPsd',
    ext: 'psd',
    encode: async () => (await import('./psd')).psd,
  },
]

export function formatOf(id: FormatId): Format {
  const format = FORMATS.find((f) => f.id === id)
  if (!format) throw new Error(`No format ${id}`)
  return format
}
