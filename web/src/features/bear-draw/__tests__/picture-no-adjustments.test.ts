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
import { describe, expect, test } from 'vitest'

import { image } from '../lib/canvas-model'
import { adjustedKey } from '../lib/canvas/media'
import { mergeProjects } from '../lib/project-merge'
import { emptyHistory, push, undo } from '../lib/scene/history'
import { isEdited, pictureLook } from '../lib/scene/look'
import { adjustImage } from '../lib/scene/ops'
import { settleScene } from '../lib/scene/settle'
import type { Adjustments, ImageItem, Project, Scene } from '../types'
import { picture, scene } from './canvas-fixture'

/*
 * 调色 with no slider moved is no 调色 (T-28): no field. Two tabs' merge or
 * an undo can each take back one slider of two and leave `{}`; the scenes
 * they make drop it (settleScene), and a picture's look counts an empty or
 * all-zero set as none, so that it shows and downloads as its file.
 */

const project = (s: Scene): Project => ({
  id: 'p1',
  title: 't',
  createdAt: 1,
  updatedAt: 1,
  cost: 0,
  messages: [],
  transcript: [],
  camera: null,
  scene: s,
})

describe('调色 with no slider moved', () => {
  test('two tabs each take back one of two sliders: the merged picture has none', () => {
    const base = project(
      scene([picture('a', { adjustments: { exposure: 20, contrast: 10 } })])
    )
    const mine = {
      ...base,
      scene: adjustImage(base.scene, 'a', { contrast: 10 }),
    }
    const theirs = {
      ...base,
      scene: adjustImage(base.scene, 'a', { exposure: 20 }),
    }
    const merged = mergeProjects(base, mine, theirs)
    const it = image(merged?.scene as Scene, 'a') as ImageItem
    expect(it).not.toHaveProperty('adjustments')
    expect(isEdited(pictureLook(it))).toBe(false)
    expect(adjustedKey(it)).toBeNull()
  })

  test('a step taken back on a picture another tab changed: no empty set left', () => {
    const s0 = scene([picture('a', { adjustments: { contrast: 10 } })])
    const s1 = adjustImage(s0, 'a', { exposure: 20, contrast: 10 })
    const h = push(emptyHistory, {
      before: s0,
      after: s1,
      selBefore: ['a'],
      selAfter: ['a'],
    })
    const undone = undo(h, adjustImage(s1, 'a', { exposure: 20 }))
    expect(image(undone?.scene as Scene, 'a')).not.toHaveProperty('adjustments')
  })

  test.each<[string, Adjustments]>([
    ['empty', {}],
    ['all zero', { exposure: 0, contrast: 0 }],
  ])('%s: settling drops it, the look has none', (_name, adjustments) => {
    const it = { ...picture('a'), adjustments }
    expect(isEdited(pictureLook(it))).toBe(false)
    expect(pictureLook(it).adjustments).toBeUndefined()
    expect(adjustedKey(it)).toBeNull()
    const settled = settleScene({ v: 2, background: null, items: [it] })
    expect(settled.items[0]).not.toHaveProperty('adjustments')
    expect(settleScene(settled)).toBe(settled)
  })

  test('a slider moved is kept by settling, the same object', () => {
    const s = scene([picture('a', { adjustments: { exposure: 5 } })])
    expect(settleScene(s)).toBe(s)
    expect(isEdited(pictureLook(image(s, 'a') as ImageItem))).toBe(true)
  })
})
