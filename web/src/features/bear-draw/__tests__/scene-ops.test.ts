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

import { updateImage } from '../lib/canvas-model'
import {
  bounds,
  FRAME_PRESETS,
  layoutFrame,
  MAX_ITEMS,
  presetSize,
} from '../lib/scene/layout'
import {
  adjustItem,
  applyFramePreset,
  assignFrame,
  bringForward,
  bringToFront,
  createContainer,
  duplicate,
  enclosedIds,
  groupTarget,
  insertItem,
  moveItems,
  removeItem,
  removeWithContents,
  selectedItems,
  selectionRoots,
  sendBackward,
  sendToBack,
  setAspectLocked,
  setFrameFit,
  setFrameLayout,
  setFrameSize,
  setHidden,
  setLocked,
  ungroup,
  validCrop,
  visibleItems,
  withDescendants,
} from '../lib/scene/ops'
import { settleScene } from '../lib/scene/settle'
import type {
  FrameItem,
  GroupItem,
  ImageItem,
  Item,
  Scene,
  TextItem,
} from '../types'

const img = (
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  more: Partial<ImageItem> = {}
): ImageItem => ({
  id,
  kind: 'image',
  label: id,
  natural: { w, h },
  status: 'ready',
  meta: {},
  x,
  y,
  w,
  h,
  ...more,
})
const text = (
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  more: Partial<TextItem> = {}
): TextItem => ({
  id,
  kind: 'text',
  text: id,
  size: 32,
  color: '#000000',
  x,
  y,
  w,
  h,
  ...more,
})
const frame = (
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  more: Partial<FrameItem> = {}
): FrameItem => ({ id, kind: 'frame', origin: 'user', x, y, w, h, ...more })
const group = (
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
  more: Partial<GroupItem> = {}
): GroupItem => ({ id, kind: 'group', x, y, w, h, ...more })
const scene = (...items: Item[]): Scene => ({ v: 2, background: null, items })

function get(s: Scene, id: string): Item {
  const it = s.items.find((i) => i.id === id)
  if (!it) throw new Error(`no item ${id}`)
  return it
}
const has = (s: Scene, id: string) => s.items.some((i) => i.id === id)
const ids = (list: readonly Item[]) => list.map((i) => i.id)
const box = (s: Scene, id: string) => {
  const { x, y, w, h } = get(s, id)
  return [x, y, w, h]
}
const at = (s: Scene, id: string) => [get(s, id).x, get(s, id).y]

/* ------------------------------------------------------------------ */
/* Ported from the Lovart replica's tests/selection.test.mjs           */
/* ------------------------------------------------------------------ */

const poster = img('paper', 0, 0, 300, 300)
const title = text('title', 20, 30, 140, 24)
const rotated = text('rotated', 50, 64, 40, 20, { rotation: 90 })
const hidden = text('hidden', 20, 30, 140, 24, { hidden: true })

describe('replica selection cases', () => {
  test('a marquee takes what it wholly holds after turning, never the big backdrop or hidden objects', () => {
    const s = scene(poster, title, rotated, hidden)
    expect(enclosedIds(s, { x: 15, y: 25, w: 160, h: 75 })).toEqual([
      'title',
      'rotated',
    ])
    expect(enclosedIds(s, { x: 15, y: 25, w: 160, h: 60 })).toEqual(['title'])
  })

  test('the export list keeps stacking order; a selected frame brings its visible children', () => {
    const s = scene(
      frame('frame', 0, 0, 300, 300),
      poster,
      { ...title, frameId: 'frame' },
      rotated,
      hidden
    )
    const pick = (sel: string | string[]) => ids(selectedItems(s, sel))
    expect(pick(['rotated', 'title', 'title'])).toEqual(['title', 'rotated'])
    expect(pick(['frame', 'title', 'rotated'])).toEqual([
      'frame',
      'title',
      'rotated',
    ])
    expect(pick('frame')).toEqual(['frame', 'title'])
    expect(pick([])).toEqual(['frame', 'paper', 'title', 'rotated'])
  })

  test('auto arrange lays the objects out in rows in stacking order', () => {
    const blue = img('blue', 200, 400, 1254, 1254)
    const red = img('red', 2100, 900, 1254, 1254)
    const other = img('other', 200, 400, 25, 25)
    let s = createContainer(
      scene(red, other, blue),
      ['red', 'blue'],
      'frame',
      'f'
    )
    // The selection's box starts at (200, 400); the frame starts LAY.pad (40)
    // above and left of it so its first row sits where the objects began.
    // Stacking order, not x: red first at 40, blue at 40 + 1254 + 32 = 1326.
    // Width 40 + 1254 + 32 + 1254 + 40 = 2620, height 40 + 1254 + 40 = 1334.
    // (The replica's single row of padding 200, gap 100 made it 3008 × 1654.)
    expect(box(s, 'f')).toEqual([160, 360, 2620, 1334])
    expect((get(s, 'f') as FrameItem).layoutMode).toBe('auto')
    expect([...at(s, 'red'), ...at(s, 'blue')]).toEqual([200, 400, 1486, 400])
    expect(get(s, 'other').frameId).toBeUndefined()
    expect(ids(s.items)).toEqual(['f', 'red', 'other', 'blue'])

    s = adjustItem(s, 'f', { h: 3008, fixedHeight: true })
    expect(get(s, 'f').h).toBe(3008)
    s = setFrameLayout(s, 'f', 'manual')
    s = adjustItem(s, 'blue', { y: get(s, 'blue').y + 120 })
    expect(get(s, 'blue').y).toBe(520)
    s = setFrameLayout(s, 'f', 'auto')
    expect(get(s, 'blue').y).toBe(400)
    expect(get(s, 'f').h).toBe(3008)
    s = adjustItem(s, 'f', { fixedHeight: false })
    expect(get(s, 'f').h).toBe(1334)

    const third = img('generator', 0, 3000, 1024, 1024)
    const three = createContainer(
      scene(blue, red, third),
      ['red', 'generator', 'blue'],
      'frame',
      'another'
    )
    // One row in stacking order: blue at 40, red at 1326, generator at
    // 1326 + 1254 + 32 = 2612. Width 2612 + 1024 + 40 = 3676; the row is as
    // tall as the tallest, 40 + 1254 + 40 = 1334.
    expect(box(three, 'another').slice(2)).toEqual([3676, 1334])
    expect(get(three, 'generator').x).toBe(get(three, 'another').x + 2612)
    expect(get(three, 'red').y).toBe(get(three, 'generator').y)
  })

  test('nested groups: create, move, select members, hide and ungroup without losing children', () => {
    let s = scene(
      img('a', 300, 420, 60, 78),
      img('b', 410, 550, 50, 50),
      img('c', 120, 300, 30, 30)
    )
    s = createContainer(s, ['b', 'a'], 'group', 'g')
    expect(box(s, 'g')).toEqual([300, 420, 160, 180])
    s = createContainer(s, ['g', 'a', 'c'], 'group', 'outer')
    expect(selectionRoots(s, ['outer', 'g', 'a'])).toEqual([get(s, 'outer')])
    expect(groupTarget(s, 'a')).toBe('outer')
    expect(groupTarget(s, 'a', ['a'])).toBe('a')
    expect(groupTarget(s, 'b', ['g'])).toBe('g')
    expect(ids(withDescendants(s, ['outer']))).toEqual([
      'outer',
      'g',
      'a',
      'b',
      'c',
    ])
    s = adjustItem(s, 'outer', {
      x: get(s, 'outer').x + 50,
      y: get(s, 'outer').y + 20,
    })
    expect([...at(s, 'a'), ...at(s, 'b'), ...at(s, 'c')]).toEqual([
      350, 440, 460, 570, 170, 320,
    ])
    expect(ids(visibleItems(setHidden(s, 'g', true)))).toEqual(['outer', 'c'])
    s = adjustItem(s, 'a', { x: 342 })
    expect(get(s, 'g').x).toBe(342)
    expect(get(s, 'a').frameId).toBe('g')
    s = ungroup(s, 'g')
    expect(has(s, 'g')).toBe(false)
    expect([get(s, 'a').frameId, get(s, 'b').frameId]).toEqual([
      'outer',
      'outer',
    ])
    s = ungroup(s, 'outer')
    expect(['a', 'b', 'c'].map((id) => get(s, id).frameId)).toEqual([
      undefined,
      undefined,
      undefined,
    ])
    expect([...at(s, 'a'), ...at(s, 'b')]).toEqual([342, 440, 460, 570])
    s = createContainer(s, ['b', 'a'], 'group', 'delete')
    s = removeItem(s, 'delete')
    expect(ids(s.items)).toEqual(['c'])
  })

  test('an empty selection, a locked object or an oversized frame leaves the scene as it is', () => {
    const a = poster
    const locked = { ...title, locked: true }
    expect(withDescendants(scene(a, locked), [])).toEqual([])
    const s1 = scene(a, locked)
    expect(createContainer(s1, ['paper', 'title'], 'group', 'x')).toBe(s1)
    // 300 + 32768 cannot share a row; 32768 + 2 × 40 is wider than 32768.
    const s2 = scene(a, { ...title, w: 32768 })
    expect(createContainer(s2, ['paper', 'title'], 'frame', 'x')).toBe(s2)
    let s3 = createContainer(
      scene(a, title),
      ['paper', 'title'],
      'group',
      'hidden-parent'
    )
    s3 = setHidden(s3, 'hidden-parent', true)
    expect(createContainer(s3, ['paper', 'title'], 'frame', 'x')).toBe(s3)
    expect(ids(s3.items)).toEqual(['hidden-parent', 'paper', 'title'])
  })
})

/* ------------------------------------------------------------------ */
/* Auto layout                                                         */
/* ------------------------------------------------------------------ */

describe('layoutFrame (the old canvas’s rows)', () => {
  const squares = (n: number) =>
    Array.from({ length: n }, (_, i) => img(`p${i}`, 0, 0, 800, 800))

  test('places children like the old canvas: five per row, then a new row', () => {
    const { frame: f, children } = layoutFrame(
      frame('f', 100, 200, 10, 10),
      squares(6)
    )
    // Old canvas: child at frame + flow position; flow starts at pad 40,
    // steps 800 + gap 32, wraps after five with rowGap 40.
    expect(children.slice(0, 5).map((c) => [c.x, c.y])).toEqual(
      [0, 1, 2, 3, 4].map((i) => [140 + i * 832, 240])
    )
    expect([children[5].x, children[5].y]).toEqual([140, 240 + 800 + 40])
    expect([f.w, f.h]).toEqual([
      40 + 5 * 800 + 4 * 32 + 40,
      40 + 800 + 40 + 800 + 40,
    ])
  })

  test('a row wraps before it passes 5400', () => {
    const wide = Array.from({ length: 4 }, (_, i) =>
      img(`w${i}`, 0, 0, 1600, 900)
    )
    const { children } = layoutFrame(frame('f', 0, 0, 10, 10), wide)
    // 40 + 3 × (1600 + 32) = 4936; a fourth would end at 6536 > 5360.
    expect(children.map((c) => c.y)).toEqual([40, 40, 40, 40 + 900 + 40])
  })

  test('fixed sides keep their size; an empty frame takes the placeholder size', () => {
    const fixed = frame('f', 0, 0, 999, 777, {
      fixedWidth: true,
      fixedHeight: true,
    })
    expect(layoutFrame(fixed, squares(2)).frame).toBe(fixed)
    expect(
      layoutFrame(frame('f', 0, 0, 999, 777, { fixedHeight: true }), squares(1))
        .frame.w
    ).toBe(880)
    expect(layoutFrame(frame('f', 0, 0, 1, 1), []).frame).toMatchObject({
      w: 640,
      h: 360,
    })
  })

  test('children already in place and an unchanged frame come back as the same objects', () => {
    const first = layoutFrame(frame('f', 0, 0, 1, 1), squares(2))
    const again = layoutFrame(first.frame, first.children)
    expect(again.frame).toBe(first.frame)
    again.children.forEach((c, i) => expect(c).toBe(first.children[i]))
  })

  test('a turned child is placed by its upright outer box', () => {
    const turned = img('t', 0, 0, 100, 50, { rotation: 90 })
    const { children } = layoutFrame(frame('f', 0, 0, 1, 1), [turned])
    // The 50 × 100 outer box starts 25 right of x and 25 above y.
    expect([children[0].x, children[0].y]).toEqual([40 - 25, 40 + 25])
  })
})

describe('frame presets', () => {
  test('lists the replica’s seven presets', () => {
    expect(FRAME_PRESETS.map((p) => p.name)).toEqual([
      '1:1',
      '2:3',
      '9:16',
      '3:2',
      '16:9',
      'A4',
      '网页',
    ])
  })

  test('a ratio keeps the width within 32768 on both sides; A4 and 网页 have fixed sizes', () => {
    expect(presetSize('16:9', 1600)).toEqual({ w: 1600, h: 900 })
    expect(presetSize('9:16', 32768)).toEqual({ w: 18432, h: 32768 })
    expect(presetSize('A4', 50)).toEqual({ w: 1024, h: 1754 })
    expect(presetSize('网页', 50)).toEqual({ w: 1366, h: 768 })
  })

  test('applying a preset sizes the frame and fixes both sides; none clears the name', () => {
    let s = scene(frame('f', 0, 0, 1600, 500, { layoutMode: 'auto' }))
    s = applyFramePreset(s, 'f', '1:1')
    expect(get(s, 'f')).toMatchObject({
      w: 1600,
      h: 1600,
      fixedWidth: true,
      fixedHeight: true,
      layoutPreset: '1:1',
    })
    s = applyFramePreset(s, 'f')
    expect('layoutPreset' in get(s, 'f')).toBe(false)
  })

  test('typing a size fixes that side; with the aspect locked the other side follows', () => {
    const s = scene(frame('f', 0, 0, 400, 200, { layoutPreset: '2:3' }))
    expect(get(setFrameSize(s, 'f', 'w', 500), 'f')).toMatchObject({
      w: 500,
      h: 200,
      fixedWidth: true,
    })
    expect('layoutPreset' in get(setFrameSize(s, 'f', 'w', 500), 'f')).toBe(
      false
    )
    const locked = scene(
      frame('f', 0, 0, 400, 200, { aspectLocked: true, layoutPreset: '2:3' })
    )
    expect(get(setFrameSize(locked, 'f', 'w', 800), 'f')).toMatchObject({
      w: 800,
      h: 400,
      fixedWidth: true,
      fixedHeight: true,
      layoutPreset: '2:3',
    })
    for (const bad of [0, 40000, Number.NaN]) {
      expect(setFrameSize(s, 'f', 'w', bad)).toBe(s)
    }
    const tall = scene(frame('f', 0, 0, 1, 32768, { aspectLocked: true }))
    expect(setFrameSize(tall, 'f', 'w', 2)).toBe(tall)
  })

  test('fit to content frees a side and unlocks the aspect, and the frame re-sizes', () => {
    const s = scene(
      frame('f', 0, 0, 5000, 3000, {
        layoutMode: 'auto',
        fixedWidth: true,
        fixedHeight: true,
        aspectLocked: true,
        layoutPreset: '1:1',
      }),
      img('a', 40, 40, 100, 100, { frameId: 'f' })
    )
    const fit = get(setFrameFit(s, 'f', 'w', false), 'f') as FrameItem
    expect([
      fit.w,
      fit.h,
      fit.fixedWidth,
      fit.aspectLocked,
      fit.layoutPreset,
    ]).toEqual([180, 3000, undefined, undefined, undefined])
  })

  test('an auto frame locks its aspect only with both sides fixed', () => {
    const auto = scene(
      frame('f', 0, 0, 10, 10, { layoutMode: 'auto', fixedWidth: true })
    )
    expect(setAspectLocked(auto, 'f', true)).toBe(auto)
    const manual = scene(frame('f', 0, 0, 10, 10))
    expect(
      (get(setAspectLocked(manual, 'f', true), 'f') as FrameItem).aspectLocked
    ).toBe(true)
  })
})

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

describe('queries', () => {
  test('bounds covers turned boxes in whole units; no objects, no bounds', () => {
    expect(
      bounds([
        img('a', 0.5, 0, 10, 10),
        img('b', 20, 0, 100, 50, { rotation: 90 }),
      ])
    ).toEqual({ left: 0.5, top: -25, w: 95, h: 100 })
    expect(bounds([])).toBeNull()
  })

  test('validCrop accepts a part of the picture and nothing else', () => {
    expect(validCrop({ x: 0.2, y: 0, w: 0.8, h: 1 })).toBe(true)
    expect(validCrop({ x: 0.5, y: 0, w: 0.6, h: 1 })).toBe(false)
    expect(validCrop({ x: 0, y: 0, w: 0, h: 1 })).toBe(false)
    expect(validCrop({ x: -0.1, y: 0, w: 0.5, h: 1 })).toBe(false)
    expect(validCrop({ x: Number.NaN, y: 0, w: 0.5, h: 1 })).toBe(false)
    expect(validCrop(null)).toBe(false)
  })

  test('a hidden frame hides everything inside it at every level', () => {
    const s = setHidden(nested(), 'F', true)
    expect(ids(visibleItems(s))).toEqual(['loose'])
    expect(enclosedIds(s, { x: -1e5, y: -1e5, w: 2e5, h: 2e5 })).toEqual([
      'loose',
    ])
    expect(ids(selectedItems(s, 'F'))).toEqual([])
  })
})

/** A manual frame F holding group G (a, b) and picture c, plus a loose picture. */
function nested(): Scene {
  return scene(
    frame('F', 0, 0, 1000, 1000),
    group('G', 100, 100, 200, 200, { frameId: 'F' }),
    img('a', 100, 100, 100, 100, { frameId: 'G' }),
    img('b', 200, 200, 100, 100, { frameId: 'G' }),
    img('c', 600, 600, 100, 100, { frameId: 'F' }),
    img('loose', 2000, 0, 100, 100)
  )
}

/* ------------------------------------------------------------------ */
/* Containers                                                          */
/* ------------------------------------------------------------------ */

describe('frames and groups', () => {
  test('an auto frame around a group and a picture places the group as one, members kept together', () => {
    let s = scene(
      img('a', 500, 500, 100, 100),
      img('b', 650, 520, 50, 50),
      img('c', 0, 0, 80, 80)
    )
    s = createContainer(s, ['a', 'b'], 'group', 'G')
    s = createContainer(s, ['G', 'c'], 'frame', 'F')
    // Stacking order G, c. Frame at (0 - 40, 0 - 40); G's box (500, 500,
    // 200, 100) moves to the first slot (0, 0), c to 0 + 200 + 32.
    expect(box(s, 'F')).toEqual([
      -40,
      -40,
      40 + 200 + 32 + 80 + 40,
      40 + 100 + 40,
    ])
    expect(box(s, 'G')).toEqual([0, 0, 200, 100])
    expect([...at(s, 'a'), ...at(s, 'b'), ...at(s, 'c')]).toEqual([
      0, 0, 150, 20, 232, 0,
    ])
    expect(get(s, 'G').frameId).toBe('F')
  })

  test('a new container inside a frame stays in it and the frame lays it out', () => {
    let s = createContainer(
      scene(img('a', 0, 0, 100, 100), img('b', 200, 0, 100, 100)),
      ['a', 'b'],
      'frame',
      'F'
    )
    s = createContainer(s, ['a', 'b'], 'group', 'G')
    expect(get(s, 'G').frameId).toBe('F')
    expect(box(s, 'G')).toEqual([0, 0, 232, 100])
    expect(ids(s.items)).toEqual(['F', 'G', 'a', 'b'])
  })

  test('a group can be ungrouped only when it is an unlocked group', () => {
    const s = createContainer(
      scene(img('a', 0, 0, 10, 10), img('b', 20, 0, 10, 10)),
      ['a', 'b'],
      'group',
      'G'
    )
    const locked = setLocked(s, 'G', true)
    expect(ungroup(locked, 'G')).toBe(locked)
    expect(ungroup(s, 'a')).toBe(s)
  })

  test('switching a manual frame to auto lays its children out', () => {
    const s = scene(
      frame('F', 0, 0, 1000, 1000),
      img('a', 500, 500, 100, 100, { frameId: 'F' })
    )
    const auto = setFrameLayout(s, 'F', 'auto')
    expect(at(auto, 'a')).toEqual([40, 40])
    expect(box(auto, 'F')).toEqual([0, 0, 180, 180])
    expect(setFrameLayout(s, 'a', 'auto')).toBe(s)
  })

  test('assignFrame gives a loose object to the frame that wholly holds it; group members stay', () => {
    const s = scene(
      frame('F', 0, 0, 500, 500),
      img('a', 10, 10, 50, 50),
      img('b', 450, 450, 100, 100)
    )
    expect(get(assignFrame(s, 'a'), 'a').frameId).toBe('F')
    expect(assignFrame(s, 'b')).toBe(s)
    const g = scene(
      frame('F', 0, 0, 500, 500),
      group('G', 10, 10, 50, 50),
      img('a', 10, 10, 50, 50, { frameId: 'G' })
    )
    expect(assignFrame(g, 'a')).toBe(g)
  })

  test('resizing a group scales and moves what is inside', () => {
    const s = scene(
      group('G', 0, 0, 100, 100),
      img('a', 0, 0, 50, 50, { frameId: 'G' }),
      img('b', 50, 50, 50, 50, { frameId: 'G' })
    )
    const big = adjustItem(s, 'G', { w: 200, h: 200 })
    expect([box(big, 'a'), box(big, 'b'), box(big, 'G')]).toEqual([
      [0, 0, 100, 100],
      [100, 100, 100, 100],
      [0, 0, 200, 200],
    ])
    // The pictures keep the size they were scaled to when their pixels change.
    expect(get(big, 'a')).toMatchObject({ sized: true })
  })

  test('a picture resized in an auto frame stays in it, and the frame lays out again', () => {
    const s = settleScene(
      scene(
        frame('F', 0, 0, 1, 1, { layoutMode: 'auto' }),
        img('a', 0, 0, 800, 800, { frameId: 'F' }),
        img('b', 0, 0, 800, 800, { frameId: 'F' })
      )
    )
    const big = adjustItem(s, 'a', { w: 1600, h: 1600 })
    expect(get(big, 'a')).toMatchObject({ frameId: 'F', sized: true })
    expect(box(big, 'a')).toEqual([40, 40, 1600, 1600])
    expect(box(big, 'b')).toEqual([1672, 40, 800, 800])
    expect(box(big, 'F')).toEqual([0, 0, 2512, 1680])
  })
})

describe('a picture given a size', () => {
  const waiting = img('p', 0, 0, 1024, 1024, { status: 'pending' })

  test('is marked as sized by the user', () => {
    const s = adjustItem(scene(waiting), 'p', { w: 500, h: 500 })
    expect(get(s, 'p')).toMatchObject({ w: 500, h: 500, sized: true })
    // Moving it is no sizing.
    expect(
      get(adjustItem(scene(waiting), 'p', { x: 9 }), 'p')
    ).not.toHaveProperty('sized')
  })

  test('keeps its width when its pixels arrive at another shape', () => {
    const s = adjustItem(scene(waiting), 'p', { w: 500, h: 500 })
    const arrived = updateImage(s, 'p', (it) => ({
      ...it,
      status: 'ready',
      img: { id: 'img-p', w: 1536, h: 1024 },
      natural: { w: 1536, h: 1024 },
    }))
    expect(box(arrived, 'p')).toEqual([0, 0, 500, 500 / 1.5])
  })
})

describe('insertItem', () => {
  test('an object goes on top and joins the frame that wholly holds it', () => {
    const s = scene(frame('F', 0, 0, 500, 500))
    const inside = insertItem(s, img('a', 10, 10, 50, 50))
    expect(ids(inside.items)).toEqual(['F', 'a'])
    expect(get(inside, 'a').frameId).toBe('F')
    expect(
      get(insertItem(s, img('b', 450, 0, 100, 100)), 'b').frameId
    ).toBeUndefined()
  })

  test('a frame goes to the bottom and takes in the loose objects it covers', () => {
    const s = scene(img('a', 10, 10, 50, 50), img('b', 900, 0, 50, 50))
    const next = insertItem(s, frame('F', 0, 0, 500, 500))
    expect(ids(next.items)).toEqual(['F', 'a', 'b'])
    expect([get(next, 'a').frameId, get(next, 'b').frameId]).toEqual([
      'F',
      undefined,
    ])
    expect(get(next, 'b')).toBe(s.items[1])
  })

  test('an auto frame lays out what it takes in', () => {
    const next = insertItem(
      scene(img('a', 300, 300, 50, 50)),
      frame('F', 0, 0, 500, 500, { layoutMode: 'auto' })
    )
    expect(at(next, 'a')).toEqual([40, 40])
    expect(box(next, 'F')).toEqual([0, 0, 130, 130])
  })

  test('a member added to a group makes the group fit it', () => {
    const s = scene(
      group('G', 0, 0, 10, 10),
      img('a', 0, 0, 10, 10, { frameId: 'G' })
    )
    expect(
      box(insertItem(s, img('b', 90, 90, 10, 10, { frameId: 'G' })), 'G')
    ).toEqual([0, 0, 100, 100])
  })

  test('a taken id or a full canvas adds nothing', () => {
    const s = scene(img('a', 0, 0, 1, 1))
    expect(insertItem(s, img('a', 5, 5, 1, 1))).toBe(s)
    const full = scene(
      ...Array.from({ length: MAX_ITEMS }, (_, i) => img(`i${i}`, 0, 0, 1, 1))
    )
    expect(insertItem(full, img('new', 0, 0, 1, 1))).toBe(full)
  })
})

describe('removing', () => {
  test('deleting a frame leaves its objects on the canvas, in the frame around it', () => {
    const s = scene(
      frame('outer', 0, 0, 1000, 1000),
      frame('inner', 10, 10, 500, 500, { frameId: 'outer' }),
      img('a', 20, 20, 10, 10, { frameId: 'inner' })
    )
    const next = removeItem(s, 'inner')
    expect(ids(next.items)).toEqual(['outer', 'a'])
    expect(get(next, 'a').frameId).toBe('outer')
    expect(box(next, 'a')).toEqual([20, 20, 10, 10])
  })

  test('deleting a group deletes what is inside it', () => {
    expect(ids(removeItem(nested(), 'G').items)).toEqual(['F', 'c', 'loose'])
  })

  test('deleting a frame with its contents removes every level inside it', () => {
    expect(ids(removeWithContents(nested(), 'F').items)).toEqual(['loose'])
  })

  test('deleting the last member removes the group; an auto frame closes the gap', () => {
    const s = scene(
      group('G', 0, 0, 10, 10),
      img('a', 0, 0, 10, 10, { frameId: 'G' })
    )
    expect(removeItem(s, 'a').items).toEqual([])
    const f = createContainer(
      scene(img('a', 0, 0, 100, 100), img('b', 200, 0, 100, 100)),
      ['a', 'b'],
      'frame',
      'F'
    )
    const left = removeItem(f, 'a')
    expect(at(left, 'b')).toEqual([
      get(left, 'F').x + 40,
      get(left, 'F').y + 40,
    ])
    expect(get(left, 'F').w).toBe(180)
  })

  test('locked or missing objects are not deleted', () => {
    const s = scene(img('a', 0, 0, 10, 10, { locked: true }))
    expect(removeItem(s, 'a')).toBe(s)
    expect(removeWithContents(s, 'a')).toBe(s)
    expect(removeItem(s, 'nope')).toBe(s)
  })
})

/* ------------------------------------------------------------------ */
/* Canvas actions                                                      */
/* ------------------------------------------------------------------ */

describe('moveItems', () => {
  test('moving a frame moves everything inside it; nothing else changes', () => {
    const s = nested()
    const next = moveItems(s, 'F', 10, 5)
    expect(['F', 'G', 'a', 'b', 'c'].map((id) => at(next, id))).toEqual([
      [10, 5],
      [110, 105],
      [110, 105],
      [210, 205],
      [610, 605],
    ])
    expect(get(next, 'loose')).toBe(get(s, 'loose'))
    expect(s).toEqual(nested())
  })

  test('locked and hidden objects stay where they are', () => {
    const s = scene(
      img('a', 0, 0, 10, 10, { locked: true }),
      img('b', 0, 0, 10, 10, { hidden: true }),
      img('c', 0, 0, 10, 10)
    )
    const next = moveItems(s, ['a', 'b', 'c'], 5, 5)
    expect([at(next, 'a'), at(next, 'b'), at(next, 'c')]).toEqual([
      [0, 0],
      [0, 0],
      [5, 5],
    ])
    expect(get(next, 'a')).toBe(s.items[0])
    expect(moveItems(s, 'a', 5, 5)).toBe(s)
  })

  test('a selected child moves once, with its selected container', () => {
    expect(at(moveItems(nested(), ['G', 'a'], 1, 1), 'a')).toEqual([101, 101])
  })

  test('an object moved wholly into a frame joins it; moved out, it leaves', () => {
    const s = scene(frame('F', 0, 0, 500, 500), img('a', 600, 0, 50, 50))
    const into = moveItems(s, 'a', -500, 10)
    expect(get(into, 'a').frameId).toBe('F')
    expect(get(moveItems(into, 'a', 1000, 0), 'a').frameId).toBeUndefined()
  })

  test('moving a member of a group makes the group fit again', () => {
    expect(box(moveItems(nested(), 'b', 100, 0), 'G')).toEqual([
      100, 100, 300, 200,
    ])
  })

  test('two pictures moved out of an auto frame together keep their distance', () => {
    const s = settleScene(
      scene(
        frame('F', 0, 0, 1, 1, { layoutMode: 'auto' }),
        img('a', 0, 0, 800, 800, { frameId: 'F' }),
        img('b', 0, 0, 800, 800, { frameId: 'F' })
      )
    )
    expect([at(s, 'a'), at(s, 'b')]).toEqual([
      [40, 40],
      [872, 40],
    ])
    const out = moveItems(s, ['a', 'b'], 3000, 0)
    expect([at(out, 'a'), at(out, 'b')]).toEqual([
      [3040, 40],
      [3872, 40],
    ])
    expect([get(out, 'a').frameId, get(out, 'b').frameId]).toEqual([
      undefined,
      undefined,
    ])
  })

  test('no distance, no change', () => {
    const s = nested()
    expect(moveItems(s, 'F', 0, 0)).toBe(s)
  })
})

describe('stacking order', () => {
  const abcd = () =>
    scene(
      img('a', 0, 0, 1, 1),
      img('b', 0, 0, 1, 1),
      img('c', 0, 0, 1, 1),
      img('d', 0, 0, 1, 1)
    )

  test('to front, to back, one up, one down', () => {
    expect(ids(bringToFront(abcd(), 'b').items)).toEqual(['a', 'c', 'd', 'b'])
    expect(ids(sendToBack(abcd(), 'c').items)).toEqual(['c', 'a', 'b', 'd'])
    expect(ids(bringForward(abcd(), 'b').items)).toEqual(['a', 'c', 'b', 'd'])
    expect(ids(sendBackward(abcd(), 'c').items)).toEqual(['a', 'c', 'b', 'd'])
  })

  test('already on top or at the bottom, or locked: the same scene', () => {
    const s = abcd()
    expect(bringToFront(s, 'd')).toBe(s)
    expect(bringForward(s, 'd')).toBe(s)
    expect(sendToBack(s, 'a')).toBe(s)
    expect(sendBackward(s, 'a')).toBe(s)
    const locked = setLocked(s, 'b', true)
    expect(bringToFront(locked, 'b')).toBe(locked)
  })

  test('a container moves with everything inside it, their order kept', () => {
    expect(ids(bringToFront(nested(), 'G').items)).toEqual([
      'F',
      'c',
      'loose',
      'G',
      'a',
      'b',
    ])
    expect(ids(sendToBack(nested(), 'c').items)).toEqual([
      'c',
      'F',
      'G',
      'a',
      'b',
      'loose',
    ])
  })

  test('a restack keeps every object itself', () => {
    const s = abcd()
    const next = bringToFront(s, 'a')
    for (const it of s.items) expect(next.items).toContain(it)
  })
})

describe('duplicate', () => {
  const name = (id: string) => `${id}-copy`

  test('copies a group with its members 25 right and down, members inside the copy', () => {
    const s = nested()
    const next = duplicate(s, 'G', name)
    expect(ids(next.items).slice(6)).toEqual(['G-copy', 'a-copy', 'b-copy'])
    expect(box(next, 'a-copy')).toEqual([125, 125, 100, 100])
    expect(get(next, 'a-copy').frameId).toBe('G-copy')
    expect(get(next, 'G-copy').frameId).toBe('F')
    s.items.forEach((it, i) => expect(next.items[i]).toBe(it))
  })

  test('a copy in an auto frame is laid out by the frame', () => {
    const s = createContainer(
      scene(img('a', 0, 0, 100, 100), img('b', 200, 0, 100, 100)),
      ['a', 'b'],
      'frame',
      'F'
    )
    const next = duplicate(s, 'a', name)
    // Third in the row: 40 + 2 × (100 + 32) from the frame's left.
    expect(get(next, 'a-copy').x).toBe(get(next, 'F').x + 304)
    expect(get(next, 'F').w).toBe(40 + 3 * 100 + 2 * 32 + 40)
  })

  test('a taken or repeated name, nothing selected or a full canvas copies nothing', () => {
    const s = nested()
    expect(duplicate(s, 'a', () => 'b')).toBe(s)
    expect(duplicate(s, 'G', () => 'same')).toBe(s)
    expect(duplicate(s, [], name)).toBe(s)
    const full = scene(
      ...Array.from({ length: MAX_ITEMS }, (_, i) => img(`i${i}`, 0, 0, 1, 1))
    )
    expect(duplicate(full, 'i0', name)).toBe(full)
  })
})

describe('lock and hide', () => {
  test('setting a flag and clearing it; clearing what is not set changes nothing', () => {
    const s = scene(img('a', 0, 0, 1, 1), img('b', 0, 0, 1, 1))
    const locked = setLocked(s, 'a', true)
    expect(get(locked, 'a').locked).toBe(true)
    expect(get(locked, 'b')).toBe(s.items[1])
    expect('locked' in get(setLocked(locked, 'a', false), 'a')).toBe(false)
    expect(setLocked(s, 'a', false)).toBe(s)
    expect(setHidden(s, ['a', 'b'], false)).toBe(s)
    expect(ids(visibleItems(setHidden(s, ['a', 'b'], true)))).toEqual([])
  })
})

describe('immutability', () => {
  test('no operation changes the scene it is given', () => {
    const s = nested()
    const before = structuredClone(s)
    moveItems(s, 'F', 5, 5)
    adjustItem(s, 'G', { w: 400 })
    removeItem(s, 'F')
    removeWithContents(s, 'F')
    ungroup(s, 'G')
    duplicate(s, 'F', (id) => `${id}2`)
    createContainer(s, ['c', 'loose'], 'frame', 'new')
    setFrameLayout(s, 'F', 'auto')
    insertItem(s, img('z', 10, 10, 1, 1))
    bringToFront(s, 'F')
    setHidden(s, 'F', true)
    expect(s).toEqual(before)
  })

  test('operations that do not apply return the scene they were given', () => {
    const s = nested()
    const same = [
      adjustItem(s, 'nope', { x: 1 }),
      adjustItem(s, 'a', { x: 100 }),
      ungroup(s, 'nope'),
      setFrameLayout(s, 'a', 'auto'),
      removeItem(s, 'nope'),
      createContainer(s, ['a'], 'group', 'x'),
      createContainer(s, ['a', 'c'], 'group', 'loose'),
      moveItems(s, 'nope', 1, 1),
      bringToFront(s, 'loose'),
      applyFramePreset(s, 'a', '1:1'),
      setFrameSize(s, 'a', 'w', 10),
      setFrameFit(s, 'a', 'w', true),
      setAspectLocked(s, 'a', true),
      assignFrame(s, 'a'),
    ]
    for (const out of same) expect(out).toBe(s)
  })
})

describe('stacking: what a frame or group holds paints above it', () => {
  test('an object moved into a frame above it goes up to just above the frame', () => {
    const s = scene(
      text('t', 900, 900, 50, 20),
      img('x', 2000, 0, 10, 10),
      frame('f', 0, 0, 400, 400)
    )
    const moved = moveItems(s, ['t'], -880, -880)
    expect(get(moved, 't').frameId).toBe('f')
    expect(ids(moved.items)).toEqual(['x', 'f', 't'])
  })

  test('an unchanged scene is itself; a restack is not lifted (the user put it there)', () => {
    const s = scene(
      text('under', 900, 900, 50, 20),
      frame('f', 0, 0, 400, 400),
      text('a', 10, 10, 50, 20, { frameId: 'f' })
    )
    expect(moveItems(s, ['under'], 0, 0)).toBe(s)
    expect(assignFrame(s, 'a')).toBe(s)
    expect(ids(sendToBack(s, ['a']).items)).toEqual(['a', 'under', 'f'])
  })
})
