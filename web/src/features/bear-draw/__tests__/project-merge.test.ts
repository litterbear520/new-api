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

import {
  addFrame,
  appendImages,
  deleteImage,
  frame,
  image,
  images,
  imagesIn,
  type NewImage,
  updateImage,
} from '../lib/canvas-model'
import {
  CONFLICT,
  mergeOrder,
  mergeOverStored,
  mergeProjects,
  mergeScenes,
  ownChanges,
  rebase,
} from '../lib/project-merge'
import { emptyHistory, push, undo } from '../lib/scene/history'
import { layoutFrame } from '../lib/scene/layout'
import { cropped } from '../lib/scene/look'
import { sceneFromLegacy } from '../lib/scene/migrate'
import {
  adjustItem,
  bringToFront,
  createContainer,
  insertItem,
  type SplitPart,
  splitImage,
} from '../lib/scene/ops'
import { settleScene } from '../lib/scene/settle'
import type {
  CanvasGroup,
  CanvasNode,
  ImageItem,
  Item,
  Message,
  Project,
  Scene,
} from '../types'
import { cleanUp, drag, shapeItem, showScene, textItem } from './canvas-fixture'

const user = (id: string, text: string): Message => ({
  id,
  role: 'user',
  at: 1,
  mode: 'agent',
  text,
  refs: [],
})

const reply = (id: string): Message => ({
  id,
  role: 'agent',
  mode: 'agent',
  parts: [{ id: `${id}-t`, type: 'text', text: 'done' }],
  status: 'done',
  startedAt: 1,
  cost: 0,
})

const node = (id: string, patch: Partial<ImageItem> = {}): ImageItem => ({
  id,
  kind: 'image',
  x: 0,
  y: 0,
  w: 100,
  h: 100,
  status: 'ready',
  natural: { w: 100, h: 100 },
  label: id,
  meta: {},
  ...patch,
})

const canvas = (...items: Item[]): Scene => ({
  v: 2,
  background: null,
  items,
})

const base: Project = {
  id: 'p1',
  title: 'start',
  createdAt: 1,
  updatedAt: 1,
  cost: 1,
  messages: [user('u1', 'hi'), reply('a1')],
  transcript: [],
  scene: canvas(node('n1'), node('n2')),
}
const [n1, n2] = base.scene.items

describe('merging two tabs’ changes to one project', () => {
  test('a rename here and a reply stored by another tab both stay', () => {
    const mine = { ...base, title: 'renamed', updatedAt: 3 }
    const theirs = {
      ...base,
      updatedAt: 2,
      messages: [...base.messages, user('u2', 'more'), reply('a2')],
    }
    const merged = mergeProjects(base, mine, theirs)
    expect(merged?.title).toBe('renamed')
    expect(merged?.messages.map((m) => m.id)).toEqual(['u1', 'a1', 'u2', 'a2'])
    expect(merged?.updatedAt).toBe(3)
  })

  test('the same picture moved here and finished there keeps both edits', () => {
    const mine = { ...base, scene: canvas(node('n1', { x: 40, y: 50 }), n2) }
    const theirs = {
      ...base,
      scene: canvas(n1, node('n2', { status: 'failed' })),
    }
    const merged = mergeProjects(base, mine, theirs)
    expect(merged?.scene.items).toEqual([
      node('n1', { x: 40, y: 50 }),
      node('n2', { status: 'failed' }),
    ])
  })

  test('调色 here and the same picture moved, cropped or adjusted otherwise there: both stay with the picture (T-28)', () => {
    const mine = {
      ...base,
      scene: canvas(node('n1', { adjustments: { exposure: 30 } }), n2),
    }
    const moved = {
      ...base,
      scene: canvas(
        node('n1', { x: 40, y: 50 }),
        node('n2', { adjustments: { tint: -8 } })
      ),
    }
    const merged = mergeProjects(base, mine, moved)
    expect(merged?.scene.items).toEqual([
      node('n1', { x: 40, y: 50, adjustments: { exposure: 30 } }),
      node('n2', { adjustments: { tint: -8 } }),
    ])
    // Both tabs changed the same settings in different ways: no merge.
    const other = {
      ...base,
      scene: canvas(node('n1', { adjustments: { exposure: -10 } }), n2),
    }
    expect(mergeProjects(base, mine, other)).toBeNull()
  })

  test('a cropped picture split in a set here, another picture moved there: the layers keep the picture’s place (拆分图层 D)', () => {
    const start = settleScene(
      canvas(
        {
          kind: 'frame',
          id: 'f',
          origin: 'set',
          layoutMode: 'auto',
          x: 0,
          y: 0,
          w: 1,
          h: 1,
        },
        node('a', {
          frameId: 'f',
          img: { id: 'img-a', w: 400, h: 300 },
          natural: { w: 400, h: 300 },
          w: 400,
          h: 300,
        }),
        node('b', {
          frameId: 'f',
          natural: { w: 400, h: 300 },
          w: 400,
          h: 300,
        }),
        node('c', { natural: { w: 400, h: 300 }, x: 5000 })
      )
    )
    const was = settleScene(
      updateImage(start, 'a', (it) => ({
        ...it,
        ...cropped(it, { x: 0.25, y: 0, w: 0.5, h: 1 }),
      }))
    )
    expect(image(was, 'b')?.x).toBe(image(start, 'b')?.x)
    const parts: SplitPart[] = [
      {
        id: 'bg',
        label: '背景',
        img: { id: 'f-bg', w: 200, h: 300 },
        part: { x: 0, y: 0, w: 1, h: 1 },
        cutout: false,
      },
    ]
    const cut = image(was, 'a') as ImageItem
    const mine = settleScene(splitImage(was, 'a', cut, parts, 'g'))
    expect(mine).not.toBe(was)
    const theirs = adjustItem(was, 'c', { x: 6000 })
    const merged = mergeScenes(was, mine, theirs)
    if (merged === CONFLICT) throw new Error('conflict')
    const g = merged.items.find((it) => it.id === 'g')
    expect(g).toMatchObject({ kind: 'group', slot: { x: 0.25, w: 0.5 } })
    expect(image(merged, 'c')?.x).toBe(6000)
    // b stays where the picture's whole file left it room.
    expect(image(merged, 'b')?.x).toBe(image(was, 'b')?.x)
  })

  test('a background chosen here and a picture finished there both stay', () => {
    const mine = { ...base, scene: { ...base.scene, background: '#fdf2d8' } }
    const theirs = {
      ...base,
      scene: canvas(n1, node('n2', { status: 'failed' })),
    }
    const merged = mergeProjects(base, mine, theirs)
    expect(merged?.scene.background).toBe('#fdf2d8')
    expect(merged?.scene.items[1]).toMatchObject({ status: 'failed' })
    // Back to the theme there, a picture moved here: both stay too.
    const was = { ...base, scene: { ...base.scene, background: '#fdf2d8' } }
    const back = mergeProjects(
      was,
      { ...was, scene: { ...was.scene, items: [node('n1', { x: 9 }), n2] } },
      { ...was, scene: { ...was.scene, background: null } }
    )
    expect(back?.scene.background).toBeNull()
    expect(back?.scene.items[0]).toMatchObject({ x: 9 })
  })

  test('renamed differently in both tabs cannot be merged', () => {
    const mine = { ...base, title: 'mine' }
    const theirs = { ...base, title: 'theirs' }
    expect(mergeProjects(base, mine, theirs)).toBeNull()
  })

  test('messages added in both tabs cannot be merged', () => {
    const mine = { ...base, messages: [...base.messages, user('u2', 'here')] }
    const theirs = {
      ...base,
      messages: [...base.messages, user('u3', 'there')],
    }
    expect(mergeProjects(base, mine, theirs)).toBeNull()
  })

  test('a picture deleted here that the other tab changed cannot be merged', () => {
    const mine = { ...base, scene: canvas(n2) }
    const theirs = { ...base, scene: canvas(node('n1', { label: 'new' }), n2) }
    expect(mergeProjects(base, mine, theirs)).toBeNull()
  })

  test('money spent in both tabs adds up', () => {
    const mine = {
      ...base,
      cost: 1.5,
      scene: canvas(node('n1', { x: 1 }), n2),
    }
    const theirs = { ...base, cost: 1.25, title: 'other' }
    expect(mergeProjects(base, mine, theirs)?.cost).toBe(1.75)
  })
})

/*
 * A frame and its pictures. Before the scene a project stored the frame
 * (groups) and the pictures (nodes) without where a frame puts them; the
 * scene stores those places too. Two tabs must still merge what the old
 * format merged: the `head` projects are the same edits in that format.
 */
describe('two tabs changing one frame', () => {
  const legacyNode = (
    id: string,
    over: Partial<CanvasNode> = {}
  ): CanvasNode => ({
    id,
    groupId: 'f1',
    status: 'ready',
    img: { id: `img-${id}`, w: 800, h: 800 },
    w: 800,
    h: 800,
    label: id,
    meta: {},
    ...over,
  })
  const set = (nodes: CanvasNode[]) => {
    const groups: CanvasGroup[] = [
      {
        id: 'f1',
        title: '主图',
        subtitle: `${nodes.length} · 淘宝`,
        x: 0,
        y: 0,
        children: nodes.map((n) => n.id),
      },
    ]
    const p: Project = {
      ...base,
      messages: [],
      scene: sceneFromLegacy(groups, nodes),
    }
    const head = { ...base, messages: [], groups, nodes } as unknown as Project
    return { p, head, groups, nodes }
  }
  /** The same edit in the old format: groups and nodes changed. */
  const headEdit = (
    head: Project,
    change: { groups?: CanvasGroup[]; nodes?: CanvasNode[] }
  ) => ({ ...head, ...change }) as unknown as Project
  const three = () => set([legacyNode('a'), legacyNode('b'), legacyNode('c')])

  afterEach(cleanUp)

  /** The user drags frame f1 by its title on the canvas; the move is written back. */
  function dragged(p: Project, x: number, y: number): Project {
    const { cv, scene: now } = showScene(p.scene)
    const f = frame(p.scene, 'f1')
    const title = cv.el.querySelector('[data-cv-title="f1"]')
    if (!f || !title) throw new Error('no frame')
    drag(cv, title, [f.x + 10, f.y - 20], [x + 10, y - 20])
    return { ...p, scene: now() }
  }

  /** The frame and its pictures where the frame lays them out. */
  const laidOut = (s: Scene) => {
    const f = frame(s, 'f1')
    if (!f) return false
    const kids = s.items.filter((it) => it.frameId === 'f1')
    const laid = layoutFrame(f, kids)
    return laid.frame === f && laid.children.every((c, i) => c === kids[i])
  }

  test('a frame moved in one tab and a picture deleted from it in the other', () => {
    const { p, head, groups, nodes } = three()
    const moved = dragged(p, 500, 300)
    const deleted = { ...p, scene: deleteImage(p.scene, 'a') }
    const merged = mergeProjects(p, moved, deleted)
    expect(merged && imagesIn(merged.scene, 'f1').map((it) => it.id)).toEqual([
      'b',
      'c',
    ])
    expect(merged && frame(merged.scene, 'f1')).toMatchObject({
      x: 500,
      y: 300,
      subtitle: '2 · 淘宝',
    })
    expect(merged && laidOut(merged.scene)).toBe(true)
    // The other way round too.
    expect(mergeProjects(p, deleted, moved)?.scene).toEqual(merged?.scene)

    const headMoved = headEdit(head, {
      groups: [{ ...groups[0], x: 500, y: 300 }],
    })
    const headDeleted = headEdit(head, {
      groups: [{ ...groups[0], children: ['b', 'c'], subtitle: '2 · 淘宝' }],
      nodes: nodes.slice(1),
    })
    expect(mergeProjects(head, headMoved, headDeleted)).not.toBeNull()
  })

  test('a frame moved in one tab while a picture in it arrives at another size in the other', () => {
    const { p, head, groups, nodes } = set([
      legacyNode('a', { status: 'pending', img: undefined, w: 1024, h: 1024 }),
      legacyNode('b'),
      legacyNode('c'),
    ])
    const img = { id: 'img-new', w: 1536, h: 1024 }
    const arrived = {
      ...p,
      scene: updateImage(p.scene, 'a', (it) => ({
        ...it,
        status: 'ready' as const,
        img,
        natural: { w: img.w, h: img.h },
      })),
    }
    const moved = dragged(p, 500, 0)
    const merged = mergeProjects(p, arrived, moved)
    expect(merged && images(merged.scene)[0]).toMatchObject({
      status: 'ready',
      img,
      w: 1200,
      h: 800,
    })
    expect(merged && frame(merged.scene, 'f1')).toMatchObject({ x: 500, y: 0 })
    expect(merged && laidOut(merged.scene)).toBe(true)

    const headArrived = headEdit(head, {
      nodes: nodes.map((n) =>
        n.id === 'a' ? { ...n, status: 'ready', img, w: 1536, h: 1024 } : n
      ),
    })
    const headMoved = headEdit(head, { groups: [{ ...groups[0], x: 500 }] })
    expect(mergeProjects(head, headArrived, headMoved)).not.toBeNull()
  })

  test('a picture deleted in one tab while another of the frame arrives at another size in the other', () => {
    const { p, head, groups, nodes } = set([
      legacyNode('a', { status: 'pending', img: undefined, w: 1024, h: 1024 }),
      legacyNode('b'),
      legacyNode('c'),
    ])
    const img = { id: 'i1', w: 1536, h: 1024 }
    const arrived = {
      ...p,
      scene: updateImage(p.scene, 'a', (it) => ({
        ...it,
        status: 'ready' as const,
        img,
        natural: { w: img.w, h: img.h },
      })),
    }
    const deleted = { ...p, scene: deleteImage(p.scene, 'c') }
    const merged = mergeProjects(p, arrived, deleted)
    expect(
      merged && images(merged.scene).map((it) => [it.id, it.status, it.w, it.h])
    ).toEqual([
      ['a', 'ready', 1200, 800],
      ['b', 'ready', 800, 800],
    ])
    expect(merged && laidOut(merged.scene)).toBe(true)

    const headArrived = headEdit(head, {
      nodes: nodes.map((n) =>
        n.id === 'a' ? { ...n, status: 'ready', img, w: 1536, h: 1024 } : n
      ),
    })
    const headDeleted = headEdit(head, {
      groups: [{ ...groups[0], children: ['a', 'b'], subtitle: '2 · 淘宝' }],
      nodes: nodes.slice(0, 2),
    })
    expect(mergeProjects(head, headArrived, headDeleted)).not.toBeNull()
  })

  test('two pictures of one frame deleted in two tabs both go', () => {
    // The old format could not merge this (both changed the frame's children).
    const { p } = set([legacyNode('a'), legacyNode('b')])
    const one = { ...p, scene: deleteImage(p.scene, 'a') }
    const two = { ...p, scene: deleteImage(p.scene, 'b') }
    const merged = mergeProjects(p, one, two)
    expect(merged && imagesIn(merged.scene, 'f1')).toEqual([])
    expect(merged && frame(merged.scene, 'f1')).toMatchObject({
      w: 640,
      h: 360,
      subtitle: '0 · 淘宝',
    })
  })
})

describe('the record a tab writes', () => {
  test('fields the tab did not touch keep the stored value, not the copy settled for display', () => {
    const raw = {
      ...base,
      messages: [
        user('u1', 'hi'),
        { ...reply('a1'), status: 'running' as const },
      ],
    }
    const view = { ...raw, messages: [raw.messages[0], reply('a1')] }
    const cur = { ...view, title: 'renamed' }
    const record = ownChanges(raw, view, cur)
    expect(record.title).toBe('renamed')
    expect(record.messages).toBe(raw.messages)
  })
})

describe('two tabs add and restack canvas objects', () => {
  const pic = (id: string, over: Partial<NewImage> = {}): NewImage => ({
    id,
    status: 'ready',
    img: { id: `img-${id}`, w: 800, h: 800 },
    natural: { w: 800, h: 800 },
    label: id,
    meta: {},
    ...over,
  })
  const start = () => {
    let s: Scene = { v: 2, background: null, items: [] }
    s = addFrame(s, { id: 'f1', title: '主图' }, [pic('a'), pic('b')])
    s = insertItem(s, shapeItem('s0', { x: 0, y: 5000 }))
    return settleScene(insertItem(s, textItem('t0', { x: 1000, y: 7000 })))
  }
  const on = (s: Scene): Project => ({ ...base, scene: s })
  const ids = (p: Project | null) => p?.scene.items.map((it) => it.id)

  test('each adds an object: both stay, the first tab’s below', () => {
    const b = start()
    const mine = insertItem(b, shapeItem('sA', { x: 3000, y: 5000 }))
    const theirs = insertItem(b, textItem('tB', { x: 4000, y: 7000 }))
    expect(ids(mergeProjects(on(b), on(mine), on(theirs)))).toEqual([
      'f1',
      'a',
      'b',
      's0',
      't0',
      'sA',
      'tB',
    ])
  })

  test('one adds an object, the drawing adds a picture to the set in the other', () => {
    const b = start()
    const mine = insertItem(b, shapeItem('sA', { x: 3000, y: 5000 }))
    const theirs = appendImages(b, 'f1', [pic('c')])
    const merged = mergeProjects(on(b), on(mine), on(theirs))
    expect(ids(merged)).toEqual(['f1', 'a', 'b', 's0', 't0', 'sA', 'c'])
    expect(merged && imagesIn(merged.scene, 'f1').map((it) => it.id)).toEqual([
      'a',
      'b',
      'c',
    ])
  })

  test('one brings an object to the front, the other adds one: the new one on top', () => {
    const b = start()
    const mine = bringToFront(b, ['s0'])
    const theirs = insertItem(b, textItem('tB', { x: 4000, y: 7000 }))
    expect(ids(mergeProjects(on(b), on(mine), on(theirs)))).toEqual([
      'f1',
      'a',
      'b',
      't0',
      's0',
      'tB',
    ])
  })

  test('both restack differently: no merge', () => {
    const b = start()
    const mine = bringToFront(b, ['s0'])
    const theirs = bringToFront(b, ['f1'])
    expect(mergeProjects(on(b), on(mine), on(theirs))).toBeNull()
  })

  /* Two pictures of a set grouped (⌘G): the set places the group. */
  const grouped = () => {
    let s: Scene = { v: 2, background: null, items: [] }
    s = addFrame(s, { id: 'f1', title: '主图' }, [
      pic('a', { status: 'pending', img: undefined }),
      pic('b'),
      pic('c'),
    ])
    return settleScene(createContainer(s, ['b', 'c'], 'group', 'g'))
  }
  const arrived = (s: Scene) =>
    updateImage(s, 'a', (it) => ({
      ...it,
      status: 'ready',
      img: { id: 'img-a', w: 1536, h: 1024 },
      natural: { w: 1536, h: 1024 },
    }))

  test('a group in a set: one tab moves the set, a picture of it arrives at another size in the other', () => {
    const b = grouped()
    expect(b.items.find((it) => it.id === 'g')?.frameId).toBe('f1')
    const mine = settleScene(adjustItem(b, 'f1', { x: 5000, y: 300 }))
    const merged = mergeScenes(b, mine, arrived(b))
    if (merged === CONFLICT) throw new Error('no merge')
    expect(frame(merged, 'f1')).toMatchObject({ x: 5000, y: 300 })
    expect(images(merged).find((it) => it.id === 'a')).toMatchObject({
      x: 5040,
      status: 'ready',
    })
    // The group's pictures keep their places in it.
    const [gb, gc] = ['b', 'c'].map((id) =>
      images(merged).find((it) => it.id === id)
    )
    const [ob, oc] = ['b', 'c'].map((id) =>
      images(b).find((it) => it.id === id)
    )
    expect(gb && gc && gc.x - gb.x).toBe(ob && oc && oc.x - ob.x)
    expect(settleScene(merged)).toBe(merged)
  })

  test('the same two changes in one tab: undoing the move reports no clash', () => {
    const b = grouped()
    const moved = settleScene(adjustItem(b, 'f1', { x: 5000, y: 300 }))
    const h = push(emptyHistory, {
      before: b,
      after: moved,
      selBefore: [],
      selAfter: [],
    })
    const done = undo(h, arrived(moved))
    expect(done?.conflicts).toEqual([])
    expect(done && frame(done.scene, 'f1')).toMatchObject({ x: b.items[0].x })
  })
})

describe('the order of a merged list (mergeOrder)', () => {
  function rng(seed: number) {
    let a = seed >>> 0
    return () => {
      a = (a + 0x6d2b79f5) >>> 0
      let t = a
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  /** One tab's list: some ids deleted, maybe restacked, some added anywhere. */
  function edited(
    list: string[],
    tag: string,
    restack: boolean,
    r: () => number
  ) {
    let out = list.filter(() => r() > 0.2)
    if (restack) {
      out = out
        .map((id) => [r(), id] as const)
        .sort((x, y) => x[0] - y[0])
        .map(([, id]) => id)
    }
    const adds = Math.floor(r() * 4)
    for (let k = 0; k < adds; k++) {
      out.splice(Math.floor(r() * (out.length + 1)), 0, `${tag}${k}`)
    }
    return out
  }

  test('random lists: every kept id once; the side that restacked decides the old ids’ order', () => {
    const rules = { ordered: true, theirsWin: false }
    for (let seed = 1; seed <= 2000; seed++) {
      const r = rng(seed)
      const base = Array.from(
        { length: Math.floor(r() * 9) },
        (_, i) => `o${i}`
      )
      const which = r()
      const mine = edited(base, 'm', which < 0.33, r)
      const theirs = edited(base, 't', which > 0.66, r)
      const kept = new Set([
        ...base.filter((id) => mine.includes(id) && theirs.includes(id)),
        ...mine.filter((id) => !base.includes(id)),
        ...theirs.filter((id) => !base.includes(id)),
      ])
      const out = mergeOrder(base, mine, theirs, kept, rules)
      const label = `seed ${seed}: ${base} | ${mine} | ${theirs} -> ${out}`
      expect(out, label).not.toBeNull()
      expect([...(out ?? [])].sort(), label).toEqual([...kept].sort())
      const old = (list: string[]) =>
        list.filter((id) => base.includes(id) && kept.has(id))
      let lead = base
      if (which < 0.33) lead = mine
      if (which > 0.66) lead = theirs
      expect(old(out ?? []), label).toEqual(old(lead))
    }
  })
})

describe('money spent in two tabs on every path of a merge (I)', () => {
  /** A seeded stream of numbers in [0, 1): no property library here. */
  function numbers(seed: number) {
    let a = seed >>> 0
    return () => {
      a = (a + 0x6d2b79f5) >>> 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  // neon--break-two-tab-rebase-cost (the rebase part)
  test('rebase adds what the other tab spent', () => {
    const at = (cost: number) => ({ ...base, cost })
    expect(rebase(at(0), at(0.02), at(0.03)).cost).toBe(0.05)
  })

  test('any spending on both sides: the start plus both, whichever side comes first', () => {
    const next = numbers(20261202)
    const dollars = () => Math.round(next() * 100000) / 1000
    for (let i = 0; i < 500; i++) {
      const start = { ...base, cost: dollars() }
      const spentHere = dollars()
      const spentThere = dollars()
      // the other fields change too, on one side or the other
      const mine: Project = {
        ...start,
        cost: start.cost + spentHere,
        title: next() < 0.5 ? start.title : `mine ${i}`,
        updatedAt: 2,
      }
      const theirs: Project = {
        ...start,
        cost: start.cost + spentThere,
        scene:
          next() < 0.5 ? start.scene : { ...start.scene, background: '#fff' },
        updatedAt: 3,
      }
      const want = start.cost + spentHere + spentThere
      const merged = mergeProjects(start, mine, theirs)
      const swapped = mergeProjects(start, theirs, mine)
      expect(merged?.cost).toBeCloseTo(want, 9)
      expect(swapped?.cost).toBeCloseTo(want, 9)
      expect(rebase(start, mine, theirs).cost).toBeCloseTo(want, 9)
      expect(rebase(start, theirs, mine).cost).toBeCloseTo(want, 9)
      // a merged save stored while this tab spent more (adoptMerged)
      const later = dollars()
      const latest = { ...mine, cost: mine.cost + later }
      expect(rebase(mine, latest, merged as Project).cost).toBeCloseTo(
        want + later,
        9
      )
    }
  })
})

describe('a save over another tab’s: only what both changed is theirs (second review 1)', () => {
  function numbers(seed: number) {
    let a = seed >>> 0
    return () => {
      a = (a + 0x6d2b79f5) >>> 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  test('two new titles: theirs stays, the picture drawn here and both sides’ money stay', () => {
    const start = { ...base, title: 'start', cost: 0, scene: canvas() }
    const mine = {
      ...start,
      title: 'A',
      cost: 0.0315,
      scene: canvas(node('g1', { meta: { generator: true } })),
    }
    const theirs = { ...start, title: 'B' }
    expect(mergeProjects(start, mine, theirs)).toBeNull()
    const { project, lost } = mergeOverStored(start, mine, theirs)
    expect(lost).toBe(true)
    expect(project.title).toBe('B')
    expect(images(project.scene).map((n) => [n.id, n.status])).toEqual([
      ['g1', 'ready'],
    ])
    expect(project.cost).toBe(0.0315)
  })

  test('any titles, canvas objects and money on both sides: what this tab drew stays, money adds up', () => {
    const next = numbers(20261202)
    const pick = <T>(list: readonly T[]) =>
      list[Math.floor(next() * list.length)]
    const dollars = () => Math.round(next() * 100000) / 1000
    for (let i = 0; i < 400; i++) {
      const shapes = [1, 2, 3].map((k) => shapeItem(`s${k}`, { x: k * 300 }))
      // a chat picture waiting in the stored copy, or none (the 图像生成器's
      // waiting picture is in no record)
      const chat = next() < 0.5
      const waiting = node('c1', { status: 'pending', img: undefined })
      const start: Project = {
        ...base,
        title: 'start',
        cost: dollars(),
        scene: settleScene(canvas(...shapes, ...(chat ? [waiting] : []))),
      }
      const drawn = chat
        ? node('c1', { img: { id: 'img-c1', w: 100, h: 100 } })
        : node('g1', {
            img: { id: 'img-g1', w: 100, h: 100 },
            meta: { generator: true },
          })
      /** One side's changes: a title, moved, added or deleted shapes, money. */
      const side = (name: string, own: Item[]) => {
        const kept = start.scene.items.flatMap((it): Item[] => {
          if (it.kind !== 'shape') return [it]
          const r = next()
          if (r < 0.2) return []
          if (r < 0.5) return [{ ...it, x: it.x + 1 + Math.floor(next() * 50) }]
          return [it]
        })
        const added = next() < 0.5 ? [shapeItem(`${name}-new`)] : []
        const items: Item[] = [...kept, ...added, ...own]
        return {
          ...start,
          title: pick([start.title, `${name} title`, 'same title']),
          cost: start.cost + dollars(),
          scene: settleScene(canvas(...items)),
        }
      }
      const mineSide = side('mine', [])
      const mine: Project = {
        ...mineSide,
        // this tab's picture is done: finished in place, or added
        scene: settleScene({
          ...mineSide.scene,
          items: chat
            ? mineSide.scene.items.map((it) => (it.id === 'c1' ? drawn : it))
            : [...mineSide.scene.items, drawn],
        }),
      }
      // the other tab may move the waiting picture, never sees it drawn
      const theirsSide = side('theirs', [])
      const theirs: Project = {
        ...theirsSide,
        scene: settleScene({
          ...theirsSide.scene,
          items: theirsSide.scene.items.map((it) =>
            it.id === 'c1' && next() < 0.5 ? { ...it, x: it.x + 7 } : it
          ),
        }),
      }
      const label = `case ${i}: ${mine.title} | ${theirs.title}`
      const { project, lost } = mergeOverStored(start, mine, theirs)
      const kept = image(project.scene, drawn.id)
      expect(kept?.status, label).toBe('ready')
      expect(kept?.img?.id, label).toBe(drawn.img?.id)
      expect(project.cost, label).toBeCloseTo(
        mine.cost + theirs.cost - start.cost,
        9
      )
      // a title both changed differently is theirs; one side's change stays
      const both =
        mine.title !== start.title &&
        theirs.title !== start.title &&
        mine.title !== theirs.title
      if (both) expect(project.title, label).toBe(theirs.title)
      else {
        const want = theirs.title !== start.title ? theirs.title : mine.title
        expect(project.title, label).toBe(want)
      }
      // nothing either side added is lost
      for (const it of [...mine.scene.items, ...theirs.scene.items]) {
        if (!start.scene.items.some((x) => x.id === it.id)) {
          expect(
            project.scene.items.some((x) => x.id === it.id),
            `${label}: ${it.id}`
          ).toBe(true)
        }
      }
      if (!both) {
        expect(lost, label).toBe(mergeProjects(start, mine, theirs) === null)
      }
    }
  })
})
