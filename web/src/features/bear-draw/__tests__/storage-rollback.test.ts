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

import {
  addFrame,
  frame,
  image,
  images,
  imagesIn,
  type NewImage,
  updateImage,
} from '../lib/canvas-model'
import { cropped } from '../lib/scene/look'
import {
  adjustItem,
  bringToFront,
  createContainer,
  duplicate,
  insertCopies,
  insertItem,
  moveItems,
  setHidden,
  setLocked,
  type SplitPart,
  splitImage,
  withDescendants,
} from '../lib/scene/ops'
import { settleScene } from '../lib/scene/settle'
import { loadProjectRecord, saveProject } from '../lib/storage'
import type {
  CanvasGroup,
  CanvasNode,
  ImageItem,
  Project,
  Scene,
  TextItem,
} from '../types'
import {
  cleanUp,
  drawnBox,
  frameItem,
  groupItem,
  lineItem,
  picture,
  scene as settled,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'
import { fakeIndexedDb, type Row } from './fake-indexed-db'
import * as live from './head-storage.fixture'
import { liveCanvas, type LiveInput } from './live-canvas.fixture'

/*
 * The page rolled back to the live build (before the scene) and forward
 * again. The live build opens a project from its groups and nodes and
 * writes its changes only there, carrying the scene along untouched.
 */

const rows = new Map<string, Row>()
vi.stubGlobal('indexedDB', fakeIndexedDb(rows))
beforeEach(() => rows.clear())

type LiveProject = Project & { groups: CanvasGroup[]; nodes: CanvasNode[] }

const pic = (id: string, w = 800, h = 800): NewImage => ({
  id,
  status: 'ready',
  img: { id: `img-${id}`, w, h },
  natural: { w, h },
  label: id,
  meta: {},
})
const text: TextItem = {
  id: 't1',
  kind: 'text',
  x: -500,
  y: -300,
  w: 400,
  h: 60,
  text: '夏日上新',
  size: 48,
  color: '#111111',
}

/** A canvas with two sets, a picture dragged out, one the user sized, and a text. */
function drawn(): Scene {
  let s: Scene = { v: 2, background: null, items: [] }
  s = addFrame(s, { id: 'f1', title: '主图', subtitle: '2 · 淘宝' }, [
    pic('a'),
    pic('b', 1536, 1024),
  ])
  s = addFrame(s, { id: 'f2', title: '详情' }, [pic('c', 1024, 1536), pic('d')])
  s = adjustItem(s, 'c', { x: 9000, y: 100 })
  s = updateImage(s, 'b', (it) => ({ ...it, sized: true, w: 600 }))
  return { ...s, items: [...s.items, text] }
}

const project = (scene: Scene): Project => ({
  id: 'p',
  title: 't',
  createdAt: 1,
  updatedAt: 1,
  cost: 0,
  messages: [
    { id: 'u1', role: 'user', at: 1, mode: 'agent', text: 'hi', refs: [] },
  ],
  transcript: [],
  camera: null,
  scene,
})

async function liveOpens() {
  const record = await live.loadProjectRecord('p')
  if (!record) throw new Error('not stored')
  return record as unknown as { project: LiveProject; rev: number }
}

async function opens() {
  const record = await loadProjectRecord('p')
  if (!record) throw new Error('not stored')
  return record.project
}

/** What the live build handed its canvas, word for word (projectToState). */
function liveState(p: LiveProject): LiveInput {
  return {
    groups: p.groups.map((g) => ({
      id: g.id,
      title: g.title,
      subtitle: g.subtitle ?? '',
      x: g.x,
      y: g.y,
      children: [...g.children],
    })),
    images: p.nodes.map((n) => ({
      id: n.id,
      groupId: n.groupId,
      w: n.w,
      h: n.h,
      dw: n.dw,
      x: n.x,
      y: n.y,
    })),
  }
}

afterEach(cleanUp)

/** Where the live build's canvas showed every frame and picture. */
function shownByLive(input: LiveInput) {
  const old = liveCanvas(input)
  const out: Record<string, unknown> = {}
  for (const g of old.frames()) out[g.id] = [g.x, g.y, g.w, g.h, g.children]
  for (const n of old.pictures()) {
    out[n.id] = [n.x, n.y, n.dw, n.dh, n.groupId]
  }
  return out
}

/** Where this build's canvas draws every frame and picture of the scene. */
function shownByCanvas(scene: Scene) {
  const { cv } = showScene(scene)
  const out: Record<string, unknown> = {}
  for (const it of scene.items) {
    // The live build has texts, shapes, lines and groups nowhere.
    if (it.kind !== 'frame' && it.kind !== 'image') continue
    const b = drawnBox(cv, it.id)
    if (!b) continue
    out[it.id] =
      it.kind === 'frame'
        ? [b.x, b.y, b.w, b.h, imagesIn(scene, it.id).map((c) => c.id)]
        : [b.x, b.y, b.w, b.h, it.frameId ?? null]
  }
  return out
}

/** The live build's addGroup: a new set with no place yet. */
const liveDraws = (
  p: LiveProject,
  id: string,
  kids: string[]
): LiveProject => ({
  ...p,
  groups: [...p.groups, { id, title: id, children: kids }],
  nodes: [
    ...p.nodes,
    ...kids.map((k) => ({
      id: k,
      groupId: id,
      status: 'ready' as const,
      img: { id: `img-${k}`, w: 800, h: 800 },
      w: 800,
      h: 800,
      label: k,
      meta: {},
    })),
  ],
})

describe('rolled back to the live build', () => {
  test('it shows every picture where this build’s canvas shows it', async () => {
    const p = project(drawn())
    expect((await saveProject(1, p, null)).ok).toBe(true)
    const { project: old } = await liveOpens()
    expect(shownByLive(liveState(old))).toEqual(shownByCanvas(p.scene))
    expect(old.nodes.map((n) => n.id)).toEqual(['a', 'b', 'c', 'd'])
  })

  test('only opened there, the project comes back as this build stored it', async () => {
    const p = project(drawn())
    await saveProject(1, p, null)
    await liveOpens()
    expect((await opens()).scene).toEqual(p.scene)
  })
})

describe('forward again after the live build saved the project', () => {
  test('a set it drew is on the canvas, below everything', async () => {
    const p = project(drawn())
    await saveProject(1, p, null)
    const old = await liveOpens()
    const edited = liveDraws(old.project, 'g3', ['x', 'y'])
    expect((await live.saveProject(1, edited, old.rev)).ok).toBe(true)

    const back = await opens()
    expect(images(back.scene).map((it) => it.id)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'x',
      'y',
    ])
    const g3 = frame(back.scene, 'g3')
    const lowest = Math.max(...p.scene.items.map((it) => it.y + it.h))
    expect(g3 && g3.y).toBeGreaterThan(lowest)
    expect(image(back.scene, 'x')?.frameId).toBe('g3')
    // What it had not changed is where it was.
    for (const id of ['f1', 'f2', 'a', 'b', 'c', 'd']) {
      const was = p.scene.items.find((it) => it.id === id)
      const now = back.scene.items.find((it) => it.id === id)
      expect(now && [now.x, now.y, now.w, now.h]).toEqual(
        was && [was.x, was.y, was.w, was.h]
      )
    }
  })

  test('a picture it placed by itself is where it put it', async () => {
    await saveProject(1, project(drawn()), null)
    const old = await liveOpens()
    const free: CanvasNode = {
      id: 'z',
      groupId: null,
      status: 'ready',
      img: { id: 'img-z', w: 800, h: 800 },
      w: 800,
      h: 800,
      x: 0,
      y: 20000,
      label: 'z',
      meta: {},
    }
    const edited = { ...old.project, nodes: [...old.project.nodes, free] }
    await live.saveProject(1, edited, old.rev)
    expect(image((await opens()).scene, 'z')).toMatchObject({
      x: 0,
      y: 20000,
      w: 800,
      h: 800,
    })
  })

  test('a frame it moved and a picture it deleted', async () => {
    await saveProject(1, project(drawn()), null)
    const old = await liveOpens()
    const edited: LiveProject = {
      ...old.project,
      groups: old.project.groups.map((g) =>
        g.id === 'f1' ? { ...g, x: 3000, y: -2000, children: ['b'] } : g
      ),
      nodes: old.project.nodes.filter((n) => n.id !== 'a'),
    }
    await live.saveProject(1, edited, old.rev)
    const back = await opens()
    expect(image(back.scene, 'a')).toBeUndefined()
    expect(frame(back.scene, 'f1')).toMatchObject({
      x: 3000,
      y: -2000,
      subtitle: '1 · 淘宝',
    })
    expect(image(back.scene, 'b')).toMatchObject({
      x: 3040,
      y: -1960,
      w: 600,
      h: 400,
    })
  })

  test('objects the old fields have no place for come back from the scene it left', async () => {
    await saveProject(1, project(drawn()), null)
    const old = await liveOpens()
    await live.saveProject(1, liveDraws(old.project, 'g3', ['x']), old.rev)
    const back = await opens()
    expect(back.scene.items.find((it) => it.id === 't1')).toEqual(text)
  })

  test('the background comes back from the scene it left; it is read as stored', async () => {
    await saveProject(1, project({ ...drawn(), background: '#e3edfb' }), null)
    expect((await opens()).scene.background).toBe('#e3edfb')
    const old = await liveOpens()
    await live.saveProject(1, liveDraws(old.project, 'g3', ['x']), old.rev)
    const back = await opens()
    expect(back.scene.background).toBe('#e3edfb')
    expect(image(back.scene, 'x')).toBeDefined()
  })

  test('a frame’s layout, preset, fill and stroke and a shape’s words come back', async () => {
    const s = drawn()
    const styled: Scene = {
      ...s,
      items: [
        ...s.items.map((it) =>
          it.id === 'f2'
            ? {
                ...it,
                layoutPreset: '1:1',
                fixedWidth: true,
                fixedHeight: true,
                aspectLocked: true,
                color: '#fafafa',
                strokeColor: '#123456',
              }
            : it
        ),
        {
          id: 's1',
          kind: 'shape',
          x: -900,
          y: -300,
          w: 220,
          h: 145,
          color: '#e2e1de',
          text: 'Sale',
        },
      ],
    }
    await saveProject(1, project(styled), null)
    const stored = await opens()
    expect(stored.scene.items.find((it) => it.id === 's1')).toMatchObject({
      text: 'Sale',
    })
    expect(frame(stored.scene, 'f2')).toMatchObject({
      layoutPreset: '1:1',
      aspectLocked: true,
      color: '#fafafa',
      strokeColor: '#123456',
    })
    const old = await liveOpens()
    await live.saveProject(1, liveDraws(old.project, 'g3', ['x']), old.rev)
    const back = await opens()
    expect(back.scene.items.find((it) => it.id === 's1')).toMatchObject({
      text: 'Sale',
    })
    expect(frame(back.scene, 'f2')).toMatchObject({
      layoutPreset: '1:1',
      color: '#fafafa',
      strokeColor: '#123456',
    })
  })

  test('saved again, the scene is current and the old fields follow it', async () => {
    await saveProject(1, project(drawn()), null)
    const old = await liveOpens()
    await live.saveProject(1, liveDraws(old.project, 'g3', ['x']), old.rev)
    const back = await loadProjectRecord('p')
    if (!back) throw new Error('not stored')
    await saveProject(1, { ...back.project, title: 'again' }, back.rev)
    const row = rows.get('p') as Row
    expect(row.rev).toBe(3)
    expect((await opens()).scene).toEqual(back.project.scene)
    // The old fields match the scene again: it is read as it is, here
    // without a picture they still hold.
    const items = back.project.scene.items.filter((it) => it.id !== 'x')
    rows.set('p', { ...row, scene: { ...back.project.scene, items } })
    expect(image((await opens()).scene, 'x')).toBeUndefined()
  })
})

/** Stored here, saved once by the live build (`edit`), read here again. */
async function throughLive(
  s: Scene,
  edit: (p: LiveProject) => LiveProject = (p) => ({ ...p, title: 'renamed' })
): Promise<Scene> {
  await saveProject(1, project(s), null)
  const old = await liveOpens()
  expect((await live.saveProject(1, edit(old.project), old.rev)).ok).toBe(true)
  return (await opens()).scene
}

const byId = (s: Scene, id: string) => s.items.find((it) => it.id === id)

/** What the old fields have no place for, and objects only the scene has. */
function sceneOnly(): Scene {
  return settled([
    frameItem('hand', {
      layoutMode: undefined,
      x: 20000,
      y: 0,
      w: 1024,
      h: 1024,
      color: '#ffffff',
      locked: true,
    }),
    picture('c', {
      x: 20100,
      y: 150,
      w: 400,
      h: 400,
      sized: true,
      frameId: 'hand',
    }),
    shapeItem('under', { x: 9000, y: 0, w: 2000, h: 1000 }),
    groupItem('g'),
    picture('d', { x: 9100, y: 100, frameId: 'g', rotation: 30 }),
    picture('e', { x: 10000, y: 100, frameId: 'g' }),
    picture('r', { x: 30000, y: 0, rotation: 30, locked: true, hidden: true }),
    frameItem('set', { x: 0, y: 3000, locked: true, hidden: true }),
    picture('s1', { frameId: 'set' }),
    picture('top', { x: 20100, y: 150 }),
  ])
}

describe('the live build only renamed the project', () => {
  test('the scene comes back as it was, field by field', async () => {
    const s = sceneOnly()
    expect(await throughLive(s)).toEqual(s)
  })

  test('random scenes come back as they were', async () => {
    for (let seed = 1; seed <= 60; seed++) {
      rows.clear()
      const s = randomScene(seed)
      expect(await throughLive(s), `seed ${seed}`).toEqual(s)
    }
  })
})

describe('the live build drew a set: what it has no place for stays', () => {
  test('a hand-made frame, a group of pictures, the stacking order, turns, locks and hiding', async () => {
    const s = sceneOnly()
    const back = await throughLive(s, (p) => liveDraws(p, 'g3', ['x']))
    expect(image(back, 'x')?.frameId).toBe('g3')
    for (const it of s.items) expect(byId(back, it.id), it.id).toEqual(it)
    const order = (scene: Scene) =>
      scene.items.map((it) => it.id).filter((id) => byId(s, id))
    expect(order(back)).toEqual(order(s))
  })

  test('in random scenes every object it did not touch stays as it was', async () => {
    for (let seed = 1; seed <= 60; seed++) {
      rows.clear()
      const s = randomScene(seed)
      const back = await throughLive(s, (p) => liveDraws(p, 'new', ['x']))
      const label = `seed ${seed}`
      expect(image(back, 'x')?.frameId, label).toBe('new')
      for (const it of s.items) {
        expect(byId(back, it.id), `${label} ${it.id}`).toEqual(it)
      }
      const order = (scene: Scene) =>
        scene.items.map((it) => it.id).filter((id) => byId(s, id))
      expect(order(back), label).toEqual(order(s))
    }
  })

  test('what it changed itself comes in: a picture drawn, one deleted, a set renamed', async () => {
    const s = sceneOnly()
    const pending = addFrame(s, { id: 'f9', title: 'later' }, [
      { ...pic('w'), status: 'pending', img: undefined },
      pic('v'),
    ])
    const back = await throughLive(pending, (p) => ({
      ...p,
      groups: p.groups.map((g) =>
        g.id === 'f9' ? { ...g, title: 'renamed' } : g
      ),
      nodes: p.nodes
        .filter((n) => n.id !== 'v')
        .map((n) =>
          n.id === 'w'
            ? {
                ...n,
                status: 'ready' as const,
                img: { id: 'img-w', w: 800, h: 800 },
              }
            : n
        ),
    }))
    expect(image(back, 'w')).toMatchObject({
      status: 'ready',
      img: { id: 'img-w' },
    })
    expect(image(back, 'v')).toBeUndefined()
    expect(frame(back, 'f9')?.title).toBe('renamed')
    for (const id of ['hand', 'c', 'g', 'd', 'r', 'set']) {
      expect(byId(back, id), id).toEqual(byId(s, id))
    }
  })
})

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

/** Sets, a hand-made frame, loose pictures, texts, shapes, lines, groups, turns, locks. */
function randomScene(seed: number): Scene {
  const r = rng(seed)
  const n = (k: number) => Math.floor(r() * k)
  const at = () => ({ x: n(40) * 100, y: n(40) * 100 })
  let s: Scene = { v: 2, background: r() < 0.3 ? '#e3edfb' : null, items: [] }
  for (let i = n(3); i > 0; i--) {
    const kids = Array.from({ length: n(4) }, (_, k) =>
      pic(`f${i}p${k}`, 400 + n(3) * 400)
    )
    s = addFrame(
      s,
      { id: `f${i}`, title: `set ${i}`, subtitle: `${kids.length} · 淘宝` },
      kids
    )
  }
  for (let i = n(4); i > 0; i--) {
    const id = `o${i}`
    const make = [
      () => picture(id, { ...at(), w: 400, h: 400, sized: true }),
      () => textItem(id, at()),
      () => shapeItem(id, at()),
      () => lineItem(id, at()),
    ][n(4)]
    const it = make()
    s = insertItem(s, it)
  }
  if (r() < 0.5) {
    s = insertItem(
      s,
      frameItem('hand', {
        origin: 'user',
        layoutMode: undefined,
        ...at(),
        w: 1500,
        h: 1500,
      })
    )
  }
  const loose = s.items.filter((it) => !it.frameId && it.kind !== 'frame')
  if (loose.length >= 2 && r() < 0.6) {
    s = createContainer(s, [loose[0].id, loose[1].id], 'group', 'grp')
  }
  for (const it of s.items) {
    if (it.kind === 'group') continue
    const roll = r()
    if (roll < 0.15) s = adjustItem(s, it.id, { rotation: 15 * (1 + n(20)) })
    else if (roll < 0.25) s = setHidden(s, it.id, true)
    else if (roll < 0.3) s = bringToFront(s, [it.id])
  }
  for (const it of s.items) if (r() < 0.15) s = setLocked(s, it.id, true)
  return settleScene(s)
}

describe('a picture cropped, mirrored and turned (T-15, T-34)', () => {
  /** A free picture and one in a set, both cropped, mirrored and turned. */
  function edited(): Scene {
    let s = drawn()
    s = updateImage(s, 'c', (it) => ({
      ...it,
      ...cropped(it, { x: 0.25, y: 0, w: 0.5, h: 0.5 }),
      flipX: true,
      rotation: 30,
    }))
    s = updateImage(s, 'a', (it) => ({
      ...it,
      ...cropped(it, { x: 0, y: 0, w: 1, h: 0.5 }),
      flipY: true,
    }))
    return settleScene(s)
  }
  const look = (s: Scene, id: string) => {
    const it = image(s, id)
    return it && [it.crop, it.flipX, it.flipY, it.rotation, it.w, it.h]
  }

  test('saved and opened again (a reload), it looks the same', async () => {
    const s = edited()
    await saveProject(1, project(s), null)
    const back = (await opens()).scene
    for (const id of ['a', 'c']) expect(look(back, id), id).toEqual(look(s, id))
  })

  test('the live build drew a set meanwhile: the crop, mirroring and turn come back', async () => {
    const s = edited()
    const back = await throughLive(s, (p) => liveDraws(p, 'g3', ['x']))
    for (const id of ['a', 'c']) expect(look(back, id), id).toEqual(look(s, id))
    expect(image(back, 'x')?.frameId).toBe('g3')
  })

  test('the live build moved the cropped picture: its place wins, the crop stays', async () => {
    const s = edited()
    const back = await throughLive(s, (p) => ({
      ...p,
      nodes: p.nodes.map((n) => (n.id === 'c' ? { ...n, x: 7000, y: 50 } : n)),
    }))
    expect(image(back, 'c')).toMatchObject({ x: 7000, y: 50 })
    expect(look(back, 'c')).toEqual(look(s, 'c'))
  })

  test('the live build deleted it: it stays deleted', async () => {
    const back = await throughLive(edited(), (p) => ({
      ...p,
      nodes: p.nodes.filter((n) => n.id !== 'c'),
    }))
    expect(image(back, 'c')).toBeUndefined()
  })
})

describe('a picture with 调色 (T-28)', () => {
  /** A free picture and one in a set, both adjusted. */
  function adjusted(): Scene {
    let s = drawn()
    s = updateImage(s, 'c', (it) => ({
      ...it,
      adjustments: { exposure: 30, vignette: -20 },
    }))
    s = updateImage(s, 'a', (it) => ({ ...it, adjustments: { glow: 15 } }))
    return settleScene(s)
  }
  const settings = (s: Scene, id: string) => image(s, id)?.adjustments

  test('saved and opened again (a reload), the settings come back', async () => {
    const s = adjusted()
    await saveProject(1, project(s), null)
    const back = (await opens()).scene
    expect(settings(back, 'c')).toEqual({ exposure: 30, vignette: -20 })
    expect(settings(back, 'a')).toEqual({ glow: 15 })
  })

  test('the live build drew a set meanwhile: the settings come back', async () => {
    const back = await throughLive(adjusted(), (p) => liveDraws(p, 'g3', ['x']))
    expect(settings(back, 'c')).toEqual({ exposure: 30, vignette: -20 })
    expect(settings(back, 'a')).toEqual({ glow: 15 })
    expect(image(back, 'x')?.frameId).toBe('g3')
  })

  test('the live build moved the adjusted picture: its place wins, the settings stay', async () => {
    const back = await throughLive(adjusted(), (p) => ({
      ...p,
      nodes: p.nodes.map((n) => (n.id === 'c' ? { ...n, x: 7000, y: 50 } : n)),
    }))
    expect(image(back, 'c')).toMatchObject({ x: 7000, y: 50 })
    expect(settings(back, 'c')).toEqual({ exposure: 30, vignette: -20 })
  })
})

describe('the layers of a cropped picture split in a set (拆分图层 D)', () => {
  /** b in set f1, cropped to its right half, split into two layers. */
  function split(): Scene {
    let s = drawn()
    s = settleScene(
      updateImage(s, 'b', (it) => ({
        ...it,
        ...cropped(it, { x: 0.5, y: 0, w: 0.5, h: 1 }),
      }))
    )
    const b = image(s, 'b') as ImageItem
    const parts: SplitPart[] = [
      {
        id: 'bg',
        label: '背景',
        img: { id: 'f-bg', w: 768, h: 1024 },
        part: { x: 0, y: 0, w: 1, h: 1 },
        cutout: false,
      },
      {
        id: 's1',
        label: '主体 1',
        img: { id: 'f-s1', w: 300, h: 300 },
        part: { x: 0.2, y: 0.2, w: 0.4, h: 0.3 },
        cutout: true,
      },
    ]
    return settleScene(splitImage(s, 'b', b, parts, 'g'))
  }
  const slot = (s: Scene) => {
    const g = byId(s, 'g')
    return g?.kind === 'group' ? g.slot : undefined
  }

  test('saved and opened again (a reload), the group keeps the picture’s place', async () => {
    const s = split()
    expect(slot(s)).toBeDefined()
    await saveProject(1, project(s), null)
    const back = (await opens()).scene
    expect(slot(back)).toEqual(slot(s))
    expect(image(back, 'a')).toMatchObject({ x: image(s, 'a')?.x })
    // The subject is still a cut-out, the background still not.
    expect(image(back, 's1')?.meta.cutout).toBe(true)
    expect(image(back, 'bg')?.meta.cutout).toBeUndefined()
  })

  test('the live build drew a set meanwhile: the place comes back', async () => {
    const s = split()
    const back = await throughLive(s, (p) => liveDraws(p, 'g3', ['x']))
    expect(slot(back)).toEqual(slot(s))
    expect(image(back, 'bg')).toMatchObject({ x: image(s, 'bg')?.x })
    expect(image(back, 's1')?.meta.cutout).toBe(true)
  })

  test('a subject dragged apart: after a reload and through the live build, every layer and picture is where it was', async () => {
    const s = settleScene(moveItems(split(), ['s1'], 900, -300))
    const where = (sc: Scene) =>
      ['a', 'b', 'bg', 's1'].map((id) => {
        const it = byId(sc, id)
        return it && [it.x, it.y, it.w, it.h]
      })
    await saveProject(1, project(s), null)
    expect(where((await opens()).scene)).toEqual(where(s))
    const back = await throughLive(s, (p) => liveDraws(p, 'g3', ['x']))
    expect(where(back)).toEqual(where(s))
  })
})

describe('a copy of a split picture’s layers keeps its own place (12-03)', () => {
  /** b in set f1 split into 背景 bg and 主体 s1 (group g), as above. */
  function split(): Scene {
    const s = drawn()
    const b = image(s, 'b') as ImageItem
    const parts: SplitPart[] = [
      {
        id: 'bg',
        label: '背景',
        img: { id: 'f-bg', w: 1536, h: 1024 },
        part: { x: 0, y: 0, w: 1, h: 1 },
        cutout: false,
      },
      {
        id: 's1',
        label: '主体 1',
        img: { id: 'f-s1', w: 300, h: 300 },
        part: { x: 0.2, y: 0.2, w: 0.4, h: 0.3 },
        cutout: true,
      },
    ]
    return settleScene(splitImage(s, 'b', b, parts, 'g'))
  }
  const slotOf = (s: Scene, id: string) => {
    const g = byId(s, id)
    return g?.kind === 'group' ? g.slot?.id : undefined
  }
  const copied = (id: string) => `${id}-copy`

  test.each([
    ['⌘D', (s: Scene) => duplicate(s, ['g'], copied)],
    [
      '⌘C and ⌘V',
      (s: Scene) =>
        insertCopies(s, withDescendants(s, ['g']), 300, 0, copied, false),
    ],
  ])(
    '%s: the copy’s group keeps its place by the copy’s background, after a reload too; moving the copy’s subject leaves its background',
    async (_, copy) => {
      const s = settleScene(copy(split()))
      expect(slotOf(s, 'g-copy')).toBe('bg-copy')
      expect(slotOf(s, 'g')).toBe('bg')
      await saveProject(1, project(s), null)
      const back = (await opens()).scene
      expect(slotOf(back, 'g-copy')).toBe('bg-copy')
      const before = byId(back, 'bg-copy')
      const moved = settleScene(
        adjustItem(back, 's1-copy', { x: (byId(back, 's1-copy')?.x ?? 0) - 40 })
      )
      expect(byId(moved, 'bg-copy')?.x).toBe(before?.x)
      // The original's background did not move either.
      expect(byId(moved, 'bg')?.x).toBe(byId(back, 'bg')?.x)
    }
  )
})

describe('a waiting picture of the 图像生成器 (B)', () => {
  const waiting: ImageItem = {
    kind: 'image',
    id: 'g1',
    x: 20000,
    y: 0,
    w: 1200,
    h: 1200,
    status: 'pending',
    natural: { w: 1024, h: 1024 },
    label: 'a red bicycle',
    meta: {
      generator: true,
      prompt: 'a red bicycle',
      model: 'gpt-image-2.6-sunburst',
      startedAt: 1,
    },
  }

  test('the live build never reads it, nor does this build after; drawn, both read it', async () => {
    const s = drawn()
    const p = project({ ...s, items: [...s.items, waiting] })
    expect((await saveProject(1, p, null)).ok).toBe(true)
    const { project: old } = await liveOpens()
    expect(old.nodes.map((n) => n.id)).toEqual(['a', 'b', 'c', 'd'])
    expect(images(await opens().then((x) => x.scene)).map((n) => n.id)).toEqual(
      ['a', 'b', 'c', 'd']
    )

    const ready: ImageItem = {
      ...waiting,
      status: 'ready',
      img: { id: 'img-g1', w: 1254, h: 1254 },
      natural: { w: 1254, h: 1254 },
      meta: { ...waiting.meta, startedAt: undefined, cost: 0.03 },
    }
    const drawnNow = project({ ...s, items: [...s.items, ready] })
    expect((await saveProject(1, drawnNow, 1)).ok).toBe(true)
    const { project: later } = await liveOpens()
    expect(later.nodes.find((n) => n.id === 'g1')).toMatchObject({
      status: 'ready',
      img: { id: 'img-g1' },
    })
    expect(image((await opens()).scene, 'g1')?.status).toBe('ready')
  })
})
