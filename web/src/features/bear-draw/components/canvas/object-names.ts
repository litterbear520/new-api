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
import type { TFunction } from 'i18next'

import type { Item } from '../../types'

/*
 * What the canvas's panels and toolbar call an object (图层, the kind on
 * the selection's toolbar).
 */

/** By kind: the tools' names, whose keys ("(T)") are cut off. */
const KIND_NAMES: Record<Item['kind'], string> = {
  text: 'Text (T)',
  image: 'Picture',
  frame: 'Frame (F)',
  group: 'Group (layer)',
  shape: 'Rectangle (R)',
  line: 'Line (L)',
}

/** The object's kind: 文字, 矩形, 椭圆, 线条, 画框, 编组, 图片. */
export function kindName(it: Item, t: TFunction): string {
  const name =
    it.kind === 'shape' && it.shape === 'ellipse'
      ? 'Ellipse (O)'
      : KIND_NAMES[it.kind]
  return t(name).replace(/\s*\([A-Z]\)$/, '')
}

/**
 * What a layer row calls its object, as the replica's layer list does: its
 * name, a frame's title, a text's first 32 characters, else its kind.
 */
export function layerName(it: Item, t: TFunction): string {
  if (it.label) return it.label
  if (it.kind === 'frame' && it.title) return it.title
  if (it.kind === 'text' && it.text.trim()) return it.text.slice(0, 32)
  return kindName(it, t)
}
