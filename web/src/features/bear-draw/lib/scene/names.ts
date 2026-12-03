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
import type { Item } from '../../types'

/*
 * What kind of object an object is, in words: the 图层 panel's rows, the
 * kind on the selection's toolbar, an exported file's layers.
 */

/** By kind: the tools' names, keys included ("Text (T)"); the i18n keys. */
export const KIND_NAMES = {
  text: 'Text (T)',
  image: 'Picture',
  frame: 'Frame (F)',
  group: 'Group (layer)',
  rect: 'Rectangle (R)',
  ellipse: 'Ellipse (O)',
  line: 'Line (L)',
} as const

export type KindName = keyof typeof KIND_NAMES

/** Its entry in KIND_NAMES: a shape is a rectangle or an ellipse. */
export function kindOf(it: Item): KindName {
  if (it.kind === 'shape') return it.shape === 'ellipse' ? 'ellipse' : 'rect'
  return it.kind
}

/** A tool's name without its key: "Text (T)" → "Text". */
export const withoutKey = (name: string) => name.replace(/\s*\([A-Z]\)$/, '')
