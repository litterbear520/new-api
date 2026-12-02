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
import type { Scene } from '../../types'
import { belowAll } from '../canvas-model'
import { adjustItem } from '../scene/ops'
import { settleScene } from '../scene/settle'

/**
 * Puts these frames where addFrame would put them now, with what they
 * hold: the lowest first, each below everything except itself and the
 * ones still to come. For frames that came while the user moved things,
 * so that they stay below what was moved.
 */
export function placeBelowAll(scene: Scene, ids: ReadonlySet<string>): Scene {
  const order = scene.items.filter(
    (it) => ids.has(it.id) && it.kind === 'frame' && !it.frameId
  )
  let next = scene
  order.forEach((f, k) => {
    const later = new Set(order.slice(k).map((it) => it.id))
    const rest = next.items.filter((it) => !later.has(it.id))
    next = adjustItem(next, f.id, belowAll({ ...next, items: rest }))
  })
  return settleScene(next)
}
