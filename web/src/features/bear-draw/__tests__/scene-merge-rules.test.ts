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
import {
  createContainer,
  type MergePlan,
  mergeItems,
  mergePlan,
  setHidden,
  setLocked,
  splitImage,
} from '../lib/scene/ops'
import { settleScene } from '../lib/scene/settle'
import type { ImageItem, Scene } from '../types'
import {
  frameItem,
  groupItem,
  picture,
  scene,
  shapeItem,
} from './canvas-fixture'

/*
 * 合并图层's one rule (ops.ts mergePlan, mergeItems), after the fourth
 * batch's review (F): what is selected counts with all it holds, a frame
 * in it or a locked object (hidden ones too) keeps it from merging, and
 * the merged picture goes into the nearest frame or group that held all
 * of it, leaving no empty group and no group of one.
 */

const merged = (): ImageItem =>
  picture('m', { label: '合并图层', sized: true, natural: { w: 300, h: 200 } })

function plan(s: Scene, selection: readonly string[]): MergePlan {
  const p = mergePlan(s, selection)
  if (typeof p === 'string') throw new Error(`not merged: ${p}`)
  return p
}

const where = (s: Scene, id: string) =>
  s.items.find((it) => it.id === id)?.frameId

describe('what can be merged', () => {
  test('a group holding a frame: not merged, the frame stays', () => {
    const base = scene([
      frameItem('f1', { layoutMode: 'manual', origin: 'user', w: 400, h: 300 }),
      picture('p1', {
        frameId: 'f1',
        x: 20,
        y: 20,
        natural: { w: 100, h: 100 },
      }),
      shapeItem('s1', { x: 500, y: 0 }),
      shapeItem('s2', { x: 800, y: 0 }),
    ])
    const s = createContainer(base, ['f1', 's1'], 'group', 'g1')
    expect(where(s, 'f1')).toBe('g1')
    expect(mergePlan(s, ['g1', 's2'])).toBe('frame')
  })

  test('a group with a hidden locked member: locked, nothing merged', () => {
    let s = scene([
      groupItem('g1'),
      shapeItem('vis', { frameId: 'g1', x: 0, y: 0 }),
      shapeItem('hid', { frameId: 'g1', x: 50, y: 0 }),
      shapeItem('other', { x: 200, y: 0 }),
    ])
    s = setHidden(setLocked(s, 'hid', true), ['hid'], true)
    expect(mergePlan(s, ['g1', 'other'])).toBe('locked')
  })

  test('a group with a hidden member that is not locked: it goes with the group, unseen in the picture', () => {
    const s = setHidden(
      scene([
        groupItem('g1'),
        shapeItem('vis', { frameId: 'g1', x: 0, y: 0 }),
        shapeItem('hid', { frameId: 'g1', x: 50, y: 0 }),
        shapeItem('other', { x: 200, y: 0 }),
      ]),
      ['hid'],
      true
    )
    const p = plan(s, ['g1', 'other'])
    expect(p.drawn.map((it) => it.id)).toEqual(['vis', 'other'])
    const next = mergeItems(s, p, merged())
    expect(next.items.map((it) => it.id)).toEqual(['m'])
  })

  test('a group and its own member selected: the group counts once', () => {
    const s = scene([
      groupItem('g1'),
      shapeItem('c1', { frameId: 'g1', x: 0, y: 0 }),
      shapeItem('c2', { frameId: 'g1', x: 100, y: 0 }),
    ])
    const p = plan(s, ['g1', 'c1'])
    expect(p.roots).toEqual(['g1'])
    const next = mergeItems(s, p, merged())
    expect(next.items.map((it) => it.id)).toEqual(['m'])
    expect(where(next, 'm')).toBeUndefined()
  })
})

describe('where the merged picture goes', () => {
  test('a group of split layers and a picture beside it in an auto frame: in that frame', () => {
    const start = scene([
      frameItem('f1'),
      picture('a', { frameId: 'f1', natural: { w: 200, h: 200 }, w: 200 }),
      picture('b', { frameId: 'f1', natural: { w: 200, h: 200 }, w: 200 }),
    ])
    const a = image(start, 'a') as ImageItem
    const split = settleScene(
      splitImage(
        start,
        'a',
        a,
        [
          {
            id: 'bg',
            label: '背景',
            img: { id: 'i1', w: 200, h: 200 },
            part: { x: 0, y: 0, w: 1, h: 1 },
            cutout: false,
          },
          {
            id: 's1',
            label: '主体 1',
            img: { id: 'i2', w: 100, h: 100 },
            part: { x: 0.25, y: 0.25, w: 0.5, h: 0.5 },
            cutout: true,
          },
        ],
        'g1'
      )
    )
    const next = settleScene(
      mergeItems(split, plan(split, ['g1', 'b']), merged())
    )
    expect(where(next, 'm')).toBe('f1')
    expect(next.items.map((it) => it.id)).toEqual(['f1', 'm'])
  })

  test('a group and an object beside it in a manual frame: in that frame', () => {
    const s = scene([
      frameItem('f', {
        layoutMode: 'manual',
        origin: 'user',
        w: 3000,
        h: 3000,
      }),
      shapeItem('a', { frameId: 'f' }),
      groupItem('g', { frameId: 'f' }),
      shapeItem('m1', { frameId: 'g', x: 400 }),
      shapeItem('m2', { frameId: 'g', x: 800 }),
      shapeItem('rest', { frameId: 'f', x: 1200 }),
    ])
    const next = mergeItems(s, plan(s, ['a', 'g']), merged())
    expect(where(next, 'm')).toBe('f')
    expect(next.items.map((it) => it.id)).toEqual(['f', 'm', 'rest'])
  })

  test('members of a group in a frame and an object in that frame: in the frame; the group of one left lets it go', () => {
    const s = scene([
      frameItem('f', {
        layoutMode: 'manual',
        origin: 'user',
        w: 3000,
        h: 3000,
      }),
      groupItem('g', { frameId: 'f' }),
      shapeItem('m1', { frameId: 'g', x: 400 }),
      shapeItem('m2', { frameId: 'g', x: 800 }),
      shapeItem('a', { frameId: 'f' }),
    ])
    const next = mergeItems(s, plan(s, ['m1', 'a']), merged())
    expect(where(next, 'm')).toBe('f')
    expect(next.items.some((it) => it.id === 'g')).toBe(false)
    expect(where(next, 'm2')).toBe('f')
  })

  test('two members of a group of three: in the group, which stays', () => {
    const s = scene([
      groupItem('g'),
      shapeItem('m1', { frameId: 'g', x: 0 }),
      shapeItem('m2', { frameId: 'g', x: 300 }),
      shapeItem('m3', { frameId: 'g', x: 600 }),
    ])
    const next = mergeItems(s, plan(s, ['m1', 'm2']), merged())
    expect(where(next, 'm')).toBe('g')
    expect(next.items.filter((it) => it.frameId === 'g')).toHaveLength(2)
  })

  test('both members of a group of two: the group goes, the picture is loose', () => {
    const s = scene([
      groupItem('g'),
      shapeItem('m1', { frameId: 'g', x: 0 }),
      shapeItem('m2', { frameId: 'g', x: 300 }),
    ])
    const next = mergeItems(s, plan(s, ['m1', 'm2']), merged())
    expect(next.items.map((it) => it.id)).toEqual(['m'])
    expect(where(next, 'm')).toBeUndefined()
  })

  test('a member added to a selected group since: nothing changes', () => {
    const s = scene([
      groupItem('g'),
      shapeItem('m1', { frameId: 'g', x: 0 }),
      shapeItem('m2', { frameId: 'g', x: 300 }),
      shapeItem('o', { x: 900 }),
    ])
    const p = plan(s, ['g', 'o'])
    const later = {
      ...s,
      items: [...s.items, shapeItem('m3', { frameId: 'g', x: 600 })],
    }
    expect(mergeItems(later, p, merged())).toBe(later)
  })
})
