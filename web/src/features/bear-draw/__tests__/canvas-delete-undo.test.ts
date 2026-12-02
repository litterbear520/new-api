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
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import {
  type ActionContext,
  runCanvasAction,
} from '../components/canvas/canvas-actions'
import {
  clearCanvasHistory,
  historySteps,
  recordStep,
  stepCanvas,
  takeBack,
} from '../components/canvas/canvas-history'
import {
  deleteImage,
  frames,
  image,
  images,
  imagesIn,
  updateImage,
} from '../lib/canvas-model'
import type { ActionPayload, CanvasApi } from '../lib/canvas/types'
import { sceneFromLegacy } from '../lib/scene/migrate'
import { removeItem } from '../lib/scene/ops'
import type { CanvasGroup, CanvasNode, FrameItem, Project } from '../types'

/* Delete on the canvas, then 撤销 from the toast puts it all back. */

vi.mock('sonner', () => ({ toast: vi.fn() }))

const node = (id: string, groupId: string | null): CanvasNode => ({
  id,
  groupId,
  status: 'ready',
  img: { id: `img-${id}`, w: 800, h: 800 },
  w: 800,
  h: 800,
  label: id,
  meta: {},
})

const set = (id: string, children: string[]): CanvasGroup => ({
  id,
  title: id,
  subtitle: `${children.length} · 淘宝`,
  x: 0,
  y: 0,
  children,
})

const project = (): Project =>
  ({
    id: 'p1',
    title: 'p1',
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages: [],
    transcript: [],
    scene: sceneFromLegacy(
      [set('g1', ['a', 'b', 'c']), set('g2', ['d'])],
      [
        node('a', 'g1'),
        node('b', 'g1'),
        node('c', 'g1'),
        node('d', 'g2'),
        node('free', null),
      ]
    ),
  }) as unknown as Project

const t = ((k: string) => k) as unknown as TFunction

function ctx(): ActionContext {
  return {
    project: findProject('p1') as Project,
    cb: {
      onEdit: vi.fn(),
      onMarked: vi.fn(),
      onUpload: vi.fn(),
      onExport: vi.fn(),
    },
    cv: {} as CanvasApi,
    t,
    pickFiles: vi.fn(),
  }
}

/** What the canvas sends for 删除 with these pictures selected. */
function deletePictures(ids: string[]) {
  const scene = findProject('p1')?.scene
  const kind = ids.length > 1 ? 'multi' : 'image'
  const pictures = ids.flatMap((id) => (scene && image(scene, id)) || [])
  const p: ActionPayload = { ids, kind, images: pictures }
  return runCanvasAction(ctx(), 'delete', p)
}

/** What the canvas sends for 删除 with the frame selected. */
function deleteSet(id: string) {
  const scene = findProject('p1')?.scene
  const p: ActionPayload = {
    ids: [id],
    kind: 'frame',
    frame: scene?.items.find((it): it is FrameItem => it.id === id),
    images: scene ? imagesIn(scene, id) : [],
  }
  return runCanvasAction(ctx(), 'delete', p)
}

/** The 撤销 button of the n-th toast. */
function undo(n = 0) {
  const opts = vi.mocked(toast).mock.calls[n]?.[1] as {
    action: { label: string; onClick: () => void }
  }
  opts.action.onClick()
}

const shape = (p: Project | null) =>
  p && {
    pictures: images(p.scene).map((n) => `${n.id}:${n.frameId ?? null}`),
    frames: frames(p.scene).map(
      (f) =>
        `${f.id}[${imagesIn(p.scene, f.id).map((n) => n.id)}] ${f.subtitle}`
    ),
  }

describe('deleting on the canvas can be undone', () => {
  beforeEach(() => {
    clearCanvasHistory()
    useBearDrawStore.setState({ uid: null, loaded: false, projects: [] })
    useBearDrawStore.getState().init(1, [project()])
  })
  afterEach(() => vi.clearAllMocks())

  test('a picture: a toast with 撤销, no confirmation; 撤销 puts it back in its place', () => {
    const before = findProject('p1')
    expect(deletePictures(['b'])).toBe(false)
    const after = findProject('p1')
    expect(after && image(after.scene, 'b')).toBeUndefined()
    expect(toast).toHaveBeenCalledTimes(1)
    const [message, opts] = vi.mocked(toast).mock.calls[0]
    expect(message).toBe('Picture deleted')
    expect(opts).toMatchObject({ action: { label: 'Undo' } })
    undo()
    expect(shape(findProject('p1'))).toEqual(shape(before))
    // Back in its place: the frame lays it out where it was.
    expect(findProject('p1')?.scene).toEqual(before?.scene)
  })

  test('after the toast’s 撤销, 重做 deletes it again', () => {
    const before = findProject('p1')?.scene
    deletePictures(['b'])
    const after = findProject('p1')?.scene
    undo()
    expect(findProject('p1')?.scene).toEqual(before)
    expect(historySteps('p1')).toEqual({ undo: false, redo: true })
    stepCanvas('p1', 'redo')
    expect(findProject('p1')?.scene).toEqual(after)
  })

  test('a whole set comes back with its frame, pictures and count', () => {
    const before = findProject('p1')
    deleteSet('g1')
    const after = findProject('p1')
    expect(after && frames(after.scene).map((f) => f.id)).toEqual(['g2'])
    expect(vi.mocked(toast).mock.calls[0][0]).toBe('Set deleted')
    undo()
    expect(shape(findProject('p1'))).toEqual(shape(before))
    expect(findProject('p1')?.scene).toEqual(before?.scene)
  })

  test('undoing one delete leaves a later one alone', () => {
    deletePictures(['a', 'free'])
    expect(vi.mocked(toast).mock.calls[0][0]).toBe('Pictures deleted')
    deletePictures(['c'])
    undo(0)
    const p = findProject('p1')
    expect(shape(p)).toEqual({
      pictures: ['a:g1', 'b:g1', 'd:g2', 'free:null'],
      frames: ['g1[a,b] 2 · 淘宝', 'g2[d] 1 · 淘宝'],
    })
    // A second press does nothing more.
    undo(0)
    expect(findProject('p1')?.scene).toBe(p?.scene)
  })

  test('a picture comes back to its place in its frame though objects below it went since', () => {
    deletePictures(['b'])
    deleteSet('g2')
    undo(0)
    expect(shape(findProject('p1'))).toEqual({
      pictures: ['a:g1', 'b:g1', 'c:g1', 'free:null'],
      frames: ['g1[a,b,c] 3 · 淘宝'],
    })
  })

  test('a picture comes back first in its frame after an empty frame below it went', () => {
    const p = {
      ...project(),
      scene: sceneFromLegacy(
        [set('earlier', []), set('f', ['a', 'b'])],
        [node('a', 'f'), node('b', 'f')]
      ),
    }
    useBearDrawStore.getState().init(1, [p])
    const deleted = deleteImage(p.scene, 'a')
    const step = recordStep('p1', {
      before: p.scene,
      after: deleted,
      selBefore: ['a'],
      selAfter: [],
    })
    const later = removeItem(deleted, 'earlier')
    useBearDrawStore.getState().updateProject('p1', (q) => ({
      ...q,
      scene: later,
    }))
    expect(step && takeBack('p1', step)).toBe(true)
    const back = findProject('p1')?.scene
    expect(back && imagesIn(back, 'f').map((it) => it.id)).toEqual(['a', 'b'])
  })

  test('a picture that finished drawing while deleted comes back drawn', () => {
    useBearDrawStore.getState().updateProject('p1', (p) => ({
      ...p,
      scene: updateImage(p.scene, 'b', ({ img: _drawn, ...n }) => ({
        ...n,
        status: 'pending',
      })),
    }))
    deletePictures(['b'])
    // The drawing ends while b is gone: only its chat item gets the picture.
    useBearDrawStore.getState().updateProject('p1', (p) => ({
      ...p,
      messages: [
        {
          id: 'm1',
          role: 'agent',
          parts: [
            {
              id: 'part1',
              type: 'progress',
              items: [
                {
                  id: 'it1',
                  nodeId: 'b',
                  label: 'b',
                  model: 'image-model',
                  prompt: '',
                  status: 'done',
                  img: { id: 'img-new', w: 600, h: 900 },
                  cost: 0.04,
                  secs: 12,
                },
              ],
            },
          ],
        },
      ] as unknown as Project['messages'],
    }))
    undo()
    const p = findProject('p1')
    const b = p && image(p.scene, 'b')
    expect(b?.status).toBe('ready')
    expect(b?.img?.id).toBe('img-new')
    expect(b?.natural).toEqual({ w: 600, h: 900 })
    // Its box follows the picture it got, in its frame's rows.
    expect([b?.w, b?.h]).toEqual([600, 900])
  })

  // Codex UNDO-SHAPE.
  test('a set with a shape in it comes back with the shape in its frame', () => {
    useBearDrawStore.getState().updateProject('p1', (p) => ({
      ...p,
      scene: {
        ...p.scene,
        items: [
          ...p.scene.items,
          {
            id: 'shape',
            kind: 'shape',
            frameId: 'g1',
            x: 0,
            y: 0,
            w: 300,
            h: 100,
            color: '#fff',
          },
        ],
      },
    }))
    deleteSet('g1')
    undo()
    const p = findProject('p1')
    expect(p?.scene.items.find((it) => it.id === 'shape')?.frameId).toBe('g1')
  })
})
