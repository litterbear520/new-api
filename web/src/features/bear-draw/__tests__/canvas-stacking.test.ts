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
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { addFrame, frames, images } from '../lib/canvas-model'
import type { CanvasApi } from '../lib/canvas/types'
import { groupTarget, visibleItems } from '../lib/scene/ops'
import { settleScene } from '../lib/scene/settle'
import type { Item, Scene } from '../types'
import {
  cleanUp,
  drawnBox,
  frameItem,
  groupItem,
  lineItem,
  picture,
  pointer,
  scene,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'
import { key } from './canvas-page.fixture'

/*
 * The scene's order is the stacking order, and the canvas paints it: a
 * frame the user brings to the front covers the shape under it. Members
 * stay above what holds them, so a set the drawing made shows as before
 * (its frame under its pictures, sets under everything else).
 */

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
})

/** The ids of the objects' elements as they stack, bottom first. */
const painted = (cv: CanvasApi) =>
  [
    ...cv.el.querySelectorAll<HTMLElement>(
      '.bd-cv-nodes > [data-cv-id], .bd-cv-nodes > [data-cv-group]'
    ),
  ].map((el) => el.dataset.cvId ?? el.dataset.cvGroup)

/**
 * What a browser would hit at world point p (camera at 0, 0, 100%): the
 * last element in stacking order whose box holds it, skipping the ones
 * that take no pointer (groups).
 */
function hitAt(cv: CanvasApi, p: { x: number; y: number }): HTMLElement | null {
  const els = [
    ...cv.el.querySelectorAll<HTMLElement>(
      '.bd-cv-nodes > [data-cv-id], .bd-cv-nodes > [data-cv-group]'
    ),
  ].filter((el) => !el.classList.contains('is-group'))
  for (const el of els.reverse()) {
    const id = el.dataset.cvId ?? el.dataset.cvGroup ?? ''
    const b = drawnBox(cv, id)
    if (b && p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h) {
      return el
    }
  }
  return null
}

/** A seeded random number in 0..1. */
function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

/** A scene of every kind in a random order, some inside frames and groups, some hidden. */
function randomScene(rand: () => number): Scene {
  const items: Item[] = []
  const at = () => ({
    x: Math.round(rand() * 600),
    y: Math.round(rand() * 400),
  })
  const n = 4 + Math.floor(rand() * 10)
  for (let i = 0; i < n; i++) {
    const r = rand()
    const box = {
      ...at(),
      w: 60 + Math.round(rand() * 200),
      h: 60 + Math.round(rand() * 150),
    }
    if (r < 0.2) {
      items.push(
        frameItem(`f${i}`, {
          ...box,
          origin: 'user',
          layoutMode: 'manual',
          color: '#ffffff',
        })
      )
    } else if (r < 0.4) {
      items.push(picture(`p${i}`, { ...box, natural: { w: box.w, h: box.h } }))
    } else if (r < 0.6) items.push(shapeItem(`s${i}`, box))
    else if (r < 0.8) items.push(textItem(`t${i}`, box))
    else items.push(lineItem(`l${i}`, { ...at(), w: 200, h: 4 }))
  }
  const containers = items
    .filter((it) => it.kind === 'frame')
    .map((it) => it.id)
  if (rand() < 0.5) {
    items.push(groupItem('g'))
    containers.push('g')
  }
  return scene(
    items.map((it) => {
      const out: Item = { ...it }
      const box = it.kind === 'frame' || it.kind === 'group'
      if (!box && containers.length && rand() < 0.4) {
        out.frameId = containers[Math.floor(rand() * containers.length)]
      }
      if (rand() < 0.15) out.hidden = true
      return out
    })
  )
}

describe('stacking', () => {
  test('a frame brought to the front covers the shape under it', () => {
    const v = showScene(
      scene([
        frameItem('f', {
          layoutMode: 'manual',
          color: '#fff',
          x: 0,
          y: 0,
          w: 300,
          h: 300,
        }),
        shapeItem('s', { x: 400, y: 0 }),
      ])
    )
    expect(painted(v.cv)).toEqual(['f', 's'])
    v.cv.select(['f'])
    v.cv.el.focus()
    key('}', { code: 'BracketRight', metaKey: true, shiftKey: true })
    expect(v.scene().items.map((it) => it.id)).toEqual(['s', 'f'])
    expect(painted(v.cv)).toEqual(['s', 'f'])
  })

  test('a press where the frame covers a shape does not reach the shape', () => {
    const v = showScene(
      scene([
        shapeItem('s', { x: 50, y: 50, w: 100, h: 100 }),
        frameItem('f', {
          layoutMode: 'manual',
          color: '#fff',
          x: 0,
          y: 0,
          w: 300,
          h: 300,
        }),
      ])
    )
    const el = hitAt(v.cv, { x: 100, y: 100 })
    expect(el?.dataset.cvGroup).toBe('f')
    pointer(el as HTMLElement, 'pointerdown', 100, 100)
    pointer(v.cv.el, 'pointerup', 100, 100)
    expect(v.cv.getSelection()).toEqual([])
  })

  test('a set the drawing made stacks as the old canvas painted it', () => {
    let s = scene([])
    s = addFrame(s, { id: 'g1', title: 'one' }, [
      {
        id: 'a',
        status: 'ready',
        img: { id: 'ia', w: 800, h: 800 },
        natural: { w: 800, h: 800 },
        label: 'a',
        meta: {},
      },
    ])
    s = settleScene({
      ...s,
      items: [...s.items, picture('free', { x: 2000, y: 0 })],
    })
    s = addFrame(s, { id: 'g2', title: 'two' }, [
      {
        id: 'b',
        status: 'pending',
        natural: { w: 800, h: 800 },
        label: 'b',
        meta: {},
      },
    ])
    // Frames first, in the order they came, then every picture.
    expect(s.items.map((it) => it.id)).toEqual(['g1', 'g2', 'a', 'free', 'b'])
    expect(frames(s).map((f) => f.id)).toEqual(['g1', 'g2'])
    expect(images(s).map((it) => it.id)).toEqual(['a', 'free', 'b'])
    const v = showScene(s)
    expect(painted(v.cv)).toEqual(['g1', 'g2', 'a', 'free', 'b'])
  })

  test('an object that goes into a frame above it stacks above the frame', () => {
    const v = showScene(
      scene([
        shapeItem('s', { x: 600, y: 600, w: 50, h: 50 }),
        frameItem('f', {
          layoutMode: 'manual',
          color: '#fff',
          x: 0,
          y: 0,
          w: 300,
          h: 300,
        }),
      ])
    )
    const el = v.cv.el.querySelector<HTMLElement>(
      '[data-cv-id="s"]'
    ) as HTMLElement
    pointer(el, 'pointerdown', 620, 620)
    for (let k = 1; k <= 4; k++) {
      pointer(v.cv.el, 'pointermove', 620 - k * 125, 620 - k * 125)
    }
    pointer(v.cv.el, 'pointerup', 120, 120)
    const s = v.scene().items.find((it) => it.id === 's')
    expect(s?.frameId).toBe('f')
    expect(v.scene().items.map((it) => it.id)).toEqual(['f', 's'])
    expect(painted(v.cv)).toEqual(['f', 's'])
  })

  test('a member sent to the back goes under what holds it, as the replica stacks it', () => {
    const v = showScene(
      scene([
        shapeItem('under', { x: 900, y: 900 }),
        frameItem('f', {
          layoutMode: 'manual',
          color: '#fff',
          x: 0,
          y: 0,
          w: 400,
          h: 400,
        }),
        shapeItem('a', { x: 10, y: 10, w: 50, h: 50, frameId: 'f' }),
        shapeItem('b', { x: 100, y: 10, w: 50, h: 50, frameId: 'f' }),
      ])
    )
    v.cv.select(['b'])
    v.cv.el.focus()
    key('{', { code: 'BracketLeft', metaKey: true, shiftKey: true })
    expect(painted(v.cv)).toEqual(['b', 'under', 'f', 'a'])
  })

  test('property: painted bottom to top in the scene order, a press hits the topmost', () => {
    const rand = rng(7)
    for (let round = 0; round < 60; round++) {
      cleanUp()
      const s = randomScene(rand)
      const v = showScene(s)
      const order = visibleItems(v.scene()).map((it) => it.id)
      expect(painted(v.cv)).toEqual(order)
      for (let k = 0; k < 6; k++) {
        const p = { x: Math.round(rand() * 700), y: Math.round(rand() * 500) }
        const top = [...visibleItems(v.scene())]
          .reverse()
          .find(
            (it) =>
              it.kind !== 'group' &&
              p.x >= it.x &&
              p.x < it.x + it.w &&
              p.y >= it.y &&
              p.y < it.y + it.h
          )
        const el = hitAt(v.cv, p)
        expect(el?.dataset.cvId ?? el?.dataset.cvGroup ?? null).toBe(
          top?.id ?? null
        )
        v.cv.select([])
        pointer(el ?? v.cv.el, 'pointerdown', p.x, p.y)
        pointer(v.cv.el, 'pointerup', p.x, p.y)
        const want =
          !top || top.kind === 'frame' ? [] : [groupTarget(v.scene(), top.id)]
        expect(v.cv.getSelection()).toEqual(want)
      }
    }
  })
})
