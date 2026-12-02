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
import { afterEach, describe, expect, test } from 'vitest'

import { imagesIn } from '../lib/canvas-model'
import { layoutFrame } from '../lib/scene/layout'
import { sceneFromLegacy } from '../lib/scene/migrate'
import type {
  CanvasGroup,
  CanvasNode,
  FrameItem,
  ImageItem,
  Project,
  Scene,
} from '../types'
import { cleanUp, drawnBox, showScene } from './canvas-fixture'
import { liveCanvas, type LiveInput } from './live-canvas.fixture'

const node = (id: string, over: Partial<CanvasNode> = {}): CanvasNode => ({
  id,
  groupId: null,
  status: 'ready',
  w: 800,
  h: 800,
  label: id,
  meta: {},
  ...over,
})

/** A frame with its pictures, each pointing back at it. */
function set(
  id: string,
  kids: CanvasNode[],
  over: Partial<CanvasGroup> = {}
): [CanvasGroup, CanvasNode[]] {
  return [
    { id, title: id, children: kids.map((n) => n.id), ...over },
    kids.map((n) => ({ ...n, groupId: id })),
  ]
}

type Placed = { x: number; y: number; w: number; h: number }

const box = (scene: Scene, id: string): Placed | undefined => {
  const it = scene.items.find((x) => x.id === id)
  return it && { x: it.x, y: it.y, w: it.w, h: it.h }
}
const ids = (scene: Scene) => scene.items.map((it) => it.id)

describe('sceneFromLegacy', () => {
  test('an empty project is an empty scene', () => {
    expect(sceneFromLegacy([], [])).toStrictEqual({
      v: 2,
      background: null,
      items: [],
    })
  })

  test('pictures outside frames keep their place and order', () => {
    const scene = sceneFromLegacy(
      [],
      [
        node('a', { x: 10, y: 20 }),
        node('b', { x: 2000, y: -100, w: 400, h: 200 }),
      ]
    )
    expect(ids(scene)).toEqual(['a', 'b'])
    expect(box(scene, 'a')).toEqual({ x: 10, y: 20, w: 800, h: 800 })
    expect(box(scene, 'b')).toEqual({ x: 2000, y: -100, w: 400, h: 200 })
    expect(scene.items.every((it) => it.frameId === undefined)).toBe(true)
  })

  test('a frame lays out its three pictures in one row', () => {
    const [g, kids] = set('g', [node('a'), node('b'), node('c')], {
      x: 100,
      y: 200,
    })
    const scene = sceneFromLegacy([g], kids)
    expect(ids(scene)).toEqual(['g', 'a', 'b', 'c'])
    expect(box(scene, 'g')).toEqual({ x: 100, y: 200, w: 2544, h: 880 })
    expect(box(scene, 'a')).toEqual({ x: 140, y: 240, w: 800, h: 800 })
    expect(box(scene, 'b')).toEqual({ x: 972, y: 240, w: 800, h: 800 })
    expect(box(scene, 'c')).toEqual({ x: 1804, y: 240, w: 800, h: 800 })
    const frame = scene.items[0]
    expect(frame).toMatchObject({
      kind: 'frame',
      title: 'g',
      layoutMode: 'auto',
    })
    expect(scene.items.slice(1).every((it) => it.frameId === 'g')).toBe(true)
  })

  test('a frame of seven pictures wraps after the fifth', () => {
    const kids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => node(id))
    const [g, inFrame] = set('frame', kids, { x: 0, y: 0 })
    const scene = sceneFromLegacy([g], inFrame)
    expect(box(scene, 'e')).toEqual({ x: 3368, y: 40, w: 800, h: 800 })
    expect(box(scene, 'f')).toEqual({ x: 40, y: 880, w: 800, h: 800 })
    expect(box(scene, 'g')).toEqual({ x: 872, y: 880, w: 800, h: 800 })
    expect(box(scene, 'frame')).toEqual({ x: 0, y: 0, w: 4208, h: 1720 })
  })

  test('a resized picture shows at its width; others at most 1200 wide', () => {
    const scene = sceneFromLegacy(
      [],
      [
        node('sized', { w: 2048, h: 1024, dw: 600, x: 0, y: 0 }),
        node('big', { w: 3000, h: 1500, x: 0, y: 0 }),
      ]
    )
    expect(box(scene, 'sized')).toEqual({ x: 0, y: 0, w: 600, h: 300 })
    // The pixel size stays with the picture; only a resized one is marked.
    const sized = scene.items.find((it) => it.id === 'sized')
    expect(sized).toMatchObject({ natural: { w: 2048, h: 1024 }, sized: true })
    expect(box(scene, 'big')).toEqual({ x: 0, y: 0, w: 1200, h: 600 })
  })

  test('frames without a position stack below, lined up with the first', () => {
    const [g1, k1] = set('g1', [node('a')])
    const [g2, k2] = set('g2', [])
    const scene = sceneFromLegacy([g1, g2], [...k1, ...k2])
    expect(box(scene, 'g1')).toEqual({ x: 0, y: 0, w: 880, h: 880 })
    expect(box(scene, 'g2')).toEqual({ x: 0, y: 1200, w: 640, h: 360 })

    const [g0, k0] = set('g0', [node('z')], { x: 500, y: 100 })
    const [left, kl] = set('left', [], { x: -2000, y: 0 })
    const after = sceneFromLegacy([g0, left, g1], [...k0, ...kl, ...k1])
    expect(box(after, 'g1')).toMatchObject({ x: 500, y: 1300 })
  })

  test('a frame with a stored position stays there', () => {
    const [g, kids] = set('g', [node('a')], { x: -300, y: 75.5 })
    const scene = sceneFromLegacy([g], kids)
    expect(box(scene, 'g')).toMatchObject({ x: -300, y: 75.5 })
    expect(box(scene, 'a')).toMatchObject({ x: -260, y: 115.5 })
  })

  test('children decides the frame; pictures only naming it come after', () => {
    const groups: CanvasGroup[] = [
      { id: 'g1', title: 'one', x: 0, y: 0, children: ['a'] },
      { id: 'g2', title: 'two', x: 0, y: 2000, children: ['b'] },
    ]
    const scene = sceneFromLegacy(groups, [
      node('c', { groupId: 'g1' }),
      node('a', { groupId: 'g2' }),
      node('b', { groupId: 'g2' }),
    ])
    // c and a swap turns: g1 lays out a before c.
    expect(ids(scene)).toEqual(['g1', 'g2', 'a', 'c', 'b'])
    const frameOf = (id: string) =>
      scene.items.find((it) => it.id === id)?.frameId
    expect(frameOf('a')).toBe('g1')
    expect(frameOf('c')).toBe('g1')
    expect(box(scene, 'c')).toMatchObject({ x: 872, y: 40 })
  })

  test('frames come first; pictures keep the order they were stored in', () => {
    // An upload, two drawn sets, then a second upload into the first frame.
    const groups: CanvasGroup[] = [
      { id: 'up', title: 'uploads', children: ['u1', 'u2'] },
      { id: 'g1', title: 'one', children: ['n0', 'n1'] },
      { id: 'g2', title: 'two', children: ['n2'] },
    ]
    const scene = sceneFromLegacy(groups, [
      node('u1', { groupId: 'up' }),
      node('n0', { groupId: 'g1' }),
      node('n1', { groupId: 'g1' }),
      node('n2', { groupId: 'g2' }),
      node('u2', { groupId: 'up' }),
    ])
    expect(ids(scene)).toEqual(['up', 'g1', 'g2', 'u1', 'n0', 'n1', 'n2', 'u2'])
  })

  test('a frame whose children are in another order lays them out in it', () => {
    const g: CanvasGroup = {
      id: 'g',
      title: 'g',
      x: 0,
      y: 0,
      children: ['b', 'a'],
    }
    const scene = sceneFromLegacy(
      [g],
      [
        node('a', { groupId: 'g' }),
        node('x', { x: 0, y: 5000 }),
        node('b', { groupId: 'g' }),
      ]
    )
    // The frame's two turns (first and third picture) go to b, then a.
    expect(ids(scene)).toEqual(['g', 'b', 'x', 'a'])
    expect(box(scene, 'b')).toMatchObject({ x: 40, y: 40 })
    expect(box(scene, 'a')).toMatchObject({ x: 872, y: 40 })
  })

  test('a picture naming a missing frame goes on the canvas by itself', () => {
    const [g, kids] = set('g', [node('a')], { x: 0, y: 0 })
    const scene = sceneFromLegacy(
      [g],
      [
        ...kids,
        node('kept', { groupId: 'gone', x: 7, y: 8 }),
        node('lost', { groupId: 'gone' }),
      ]
    )
    expect(ids(scene)).toEqual(['g', 'a', 'kept', 'lost'])
    expect(scene.items[2].frameId).toBeUndefined()
    expect(scene.items[3].frameId).toBeUndefined()
    expect(box(scene, 'kept')).toMatchObject({ x: 7, y: 8 })
    expect(box(scene, 'lost')).toMatchObject({ x: 0, y: 1200 })
  })

  test('status, picture, label and meta come across unchanged', () => {
    const meta = {
      model: 'gpt-image-2',
      cost: 0.04,
      prompt: '白底主图',
      size: '800×800',
      upload: true,
      parentId: 'a',
    }
    const img = { id: 'file-1', w: 1024, h: 1024, clear: true }
    const scene = sceneFromLegacy(
      [],
      [
        node('s', { status: 'stopped', label: '首图', meta, img, x: 0, y: 0 }),
        node('p', { status: 'pending', x: 0, y: 0 }),
      ]
    )
    expect(scene.items[0]).toMatchObject({
      kind: 'image',
      status: 'stopped',
      label: '首图',
      meta,
      img,
    })
    expect(scene.items[1]).toMatchObject({ status: 'pending', meta: {} })
    expect(scene.items[1]).not.toHaveProperty('img')
  })

  test('every frame and picture keeps its id; none is lost', () => {
    const [g1, k1] = set('g1', [node('a'), node('b')])
    const [g2, k2] = set('g2', [node('c')])
    const nodes = [...k1, ...k2, node('d'), node('e', { groupId: 'x' })]
    const scene = sceneFromLegacy([g1, g2], nodes)
    expect(ids(scene).sort()).toEqual(
      ['g1', 'g2', ...nodes.map((n) => n.id)].sort()
    )
  })

  test('the same project gives the same scene every time', () => {
    const [g1, k1] = set('g1', [node('a'), node('b', { dw: 333 })])
    const [g2, k2] = set('g2', [node('c')])
    const nodes = [...k1, ...k2, node('d'), node('e', { x: 1, y: 2 })]
    expect(sceneFromLegacy([g1, g2], nodes)).toStrictEqual(
      sceneFromLegacy([g1, g2], nodes)
    )
  })

  test('laying the frames out again moves nothing', () => {
    const kids = ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) =>
      node(id, { w: 600 + i * 137, h: 500 + i * 91, dw: i % 2 ? 333 : 0 })
    )
    const [g1, k1] = set('g1', kids, { x: 12.5, y: -7.25 })
    const [g2, k2] = set('g2', [node('x', { w: 3000, h: 1777 })])
    const scene = sceneFromLegacy([g1, g2], [...k1, ...k2])
    const frames = scene.items.filter(
      (it): it is FrameItem => it.kind === 'frame'
    )
    expect(frames).toHaveLength(2)
    for (const frame of frames) {
      const children = scene.items.filter((it) => it.frameId === frame.id)
      const laid = layoutFrame(frame, children)
      expect(laid.frame).toBe(frame)
      laid.children.forEach((c, i) => expect(c).toBe(children[i]))
    }
  })
})

/* ------------------------------------------------------------------ */
/* The old canvas as the reference                                     */
/* ------------------------------------------------------------------ */

type Shown = Placed & { frame: string | null; children?: string[] }

afterEach(cleanUp)

/** Where the live build's canvas showed each frame and picture it was given. */
function shownByLive(input: LiveInput) {
  const live = liveCanvas(input)
  const out: Record<string, Shown> = {}
  for (const id of [...live.frames(), ...live.pictures()].map((it) => it.id)) {
    const n = live.getNode(id)
    if (n?.type === 'group') {
      const { x, y, w, h, children } = n
      out[id] = { x, y, w, h, frame: null, children: [...children] }
    } else if (n?.type === 'image') {
      out[id] = { x: n.x, y: n.y, w: n.dw, h: n.dh, frame: n.groupId }
    }
  }
  return out
}

/** Where this canvas draws each frame and picture of the scene. */
function shownByCanvas(scene: Scene) {
  const { cv } = showScene(scene)
  const out: Record<string, Shown> = {}
  for (const it of scene.items) {
    const box = drawnBox(cv, it.id)
    if (!box) continue
    out[it.id] =
      it.kind === 'frame'
        ? {
            ...box,
            frame: null,
            children: imagesIn(scene, it.id).map((c) => c.id),
          }
        : { ...box, frame: it.frameId ?? null }
  }
  return out
}

/** A project from before the scene, handed to the live canvas as it was then. */
const oldCanvas = (groups: CanvasGroup[], nodes: CanvasNode[]) =>
  shownByLive({
    groups: groups.map((g) => ({
      id: g.id,
      title: g.title,
      subtitle: g.subtitle ?? '',
      x: g.x,
      y: g.y,
      children: [...g.children],
    })),
    images: nodes.map((n) => ({
      id: n.id,
      groupId: n.groupId,
      w: n.w,
      h: n.h,
      dw: n.dw,
      x: n.x,
      y: n.y,
      label: n.label,
      status: 'pending',
      meta: n.meta,
    })),
  })

function shownBy(scene: Scene) {
  const out: Record<string, Shown> = {}
  for (const it of scene.items) {
    const { x, y, w, h } = it
    out[it.id] =
      it.kind === 'frame'
        ? {
            x,
            y,
            w,
            h,
            frame: null,
            children: scene.items
              .filter((c) => c.frameId === it.id)
              .map((c) => c.id),
          }
        : { x, y, w, h, frame: it.frameId ?? null }
  }
  return out
}

const odd = (id: string, w: number, h: number, dw?: number) =>
  node(id, { w, h, dw })

const samples: Array<[string, CanvasGroup[], CanvasNode[]]> = [
  (() => {
    const kids = [
      odd('a', 1024, 1536, 333),
      odd('b', 3000, 1000),
      odd('c', 777, 1333),
      odd('d', 2048, 2048, 901.7),
      odd('e', 640, 480),
      odd('f', 1200, 1200),
      odd('g', 5000, 300, 2600),
    ]
    const [g, inFrame] = set('g1', kids, { x: 100.25, y: -50 })
    return [
      'a placed frame with wrapping rows and odd sizes',
      [g],
      [...inFrame, node('free', { x: -900, y: 30, w: 512, h: 768 })],
    ]
  })(),
  (() => {
    const [g1, k1] = set('g1', [odd('a', 800, 600), odd('b', 1600, 900)])
    const [g2, k2] = set('g2', [odd('c', 999, 1001, 444.4)], {
      x: -700,
      y: 3000,
    })
    const [g3] = set('g3', [])
    return [
      'unplaced frames and pictures stacked below the content',
      [g1, g2, g3],
      [
        ...k1,
        node('placed', { x: 5000, y: 7000, w: 300, h: 300 }),
        node('free1', { w: 1500, h: 700 }),
        ...k2,
        node('free2', { w: 640, h: 640 }),
      ],
    ]
  })(),
  [
    'children, groupId and missing frames disagree',
    [
      { id: 'g1', title: 'one', x: 300, y: 400, children: ['a', 'b', 'nope'] },
      { id: 'g2', title: 'two', children: ['c', 'a'] },
    ],
    [
      node('a', { groupId: 'g1' }),
      node('b', { groupId: 'g2' }),
      node('c', { groupId: 'g2' }),
      node('f', { w: 2000, h: 900 }),
      ...['d1', 'd2', 'd3', 'd4', 'd5'].map((id) =>
        node(id, { groupId: 'g1', w: 1100, h: 700 })
      ),
      node('e', { groupId: 'gone' }),
      node('h', { groupId: 'gone', x: -40, y: -40 }),
    ],
  ],
  [
    'repeated frame and picture ids',
    [
      { id: 'g1', title: 'one', children: ['a'] },
      { id: 'g2', title: 'two', children: ['b'] },
      { id: 'g1', title: 'again', x: 50, y: 60, children: ['c'] },
      { id: 'g3', title: 'three', children: [] },
    ],
    [
      node('a', { groupId: 'g1' }),
      node('b', { groupId: 'g2' }),
      node('c', { groupId: 'g1' }),
      node('a', { groupId: 'g1', w: 1600, h: 400 }),
      node('z', { w: 0, h: 0 }),
    ],
  ],
  (() => {
    // The perf kit's project (draw-lovart-perf/seed.js): 6 sets of 4, unplaced.
    const sets = Array.from({ length: 6 }, (_, s) =>
      set(
        `g${s}`,
        Array.from({ length: 4 }, (_, j) =>
          odd(`n${s * 4 + j}`, 1024, j % 2 ? 1536 : 1024)
        ),
        { subtitle: '共 4 张 · 淘宝', platform: '淘宝' }
      )
    )
    return [
      'six sets of four as the perf kit stores them',
      sets.map(([g]) => g),
      sets.flatMap(([, kids]) => kids),
    ]
  })(),
]

describe('sceneFromLegacy matches the old canvas', () => {
  test.each(samples)('%s', (_name, groups, nodes) => {
    const scene = sceneFromLegacy(groups, nodes)
    expect(shownBy(scene)).toStrictEqual(oldCanvas(groups, nodes))
    const images = scene.items.filter(
      (it): it is ImageItem => it.kind === 'image'
    )
    expect(new Set(images.map((it) => it.id))).toEqual(
      new Set(nodes.map((n) => n.id))
    )
  })

  test.each(samples)('%s, shown from the scene', (_name, groups, nodes) => {
    const p: Project = {
      id: 'p',
      title: 'p',
      createdAt: 0,
      updatedAt: 0,
      cost: 0,
      messages: [],
      transcript: [],
      scene: sceneFromLegacy(groups, nodes),
    }
    const shown = shownByCanvas(p.scene)
    expect(shown).toStrictEqual(oldCanvas(groups, nodes))
  })
})
