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
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { putImage } from '@/features/draw/lib/storage'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import type { ComposerHandle } from '../components/composer/composer'
import { useProjectActions } from '../components/project/use-project-actions'
import type { Attachment, ImageItem, Project } from '../types'
import { picture } from './canvas-fixture'

/*
 * A picture tool's sentence and 接着改 put the picture in the composer as
 * it looks on the canvas (12-03): one cropped, mirrored, turned or
 * colour-adjusted there goes as a stored copy of what it shows, so the
 * planner and the image model never see what was cut away. Its own file
 * otherwise. The picture store is a fake; nothing is drawn.
 */

const files = vi.hoisted(() => new Map<string, Blob>())

vi.mock('@/features/draw/lib/images', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/images')>()),
  prepareImage: vi.fn(async (blob: Blob) => ({ w: 512, h: 1024, thumb: blob })),
  primeImageUrls: vi.fn(),
  fullImageBlob: vi.fn(async (id: string) => files.get(id) ?? null),
}))
vi.mock('@/features/draw/lib/storage', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/storage')>()),
  putImage: vi.fn(async (_uid: number, id: string, blob: Blob) => {
    files.set(id, blob)
  }),
  requestPersistence: vi.fn(),
}))
// The picture as it looks, drawn: marked so the test can tell which went.
vi.mock('../lib/picture-raster', () => ({
  drawPicture: vi.fn(
    async () => new Blob(['as it looks'], { type: 'image/png' })
  ),
}))

const CROP = { x: 0, y: 0, w: 0.5, h: 1 }

/** 首图 (1024 × 1024, file i1) on the canvas, changed by `over`. */
function actions(over: Partial<ImageItem> = {}) {
  const p: Project = {
    id: 'p1',
    title: 'Set',
    createdAt: 1,
    updatedAt: 100,
    cost: 0,
    messages: [],
    transcript: [],
    scene: {
      v: 2,
      background: null,
      items: [
        picture('n1', {
          natural: { w: 1024, h: 1024 },
          img: { id: 'i1', w: 1024, h: 1024 },
          label: '首图',
          ...over,
        }),
      ],
    },
    layout: 'split',
  }
  useBearDrawStore.getState().init(1, [p])
  const composer: ComposerHandle = {
    focus: vi.fn(),
    setText: vi.fn(),
    appendText: vi.fn(),
    setSkill: vi.fn(),
    applyPreset: vi.fn(),
    addRefs: vi.fn(() => true),
    addFiles: vi.fn(),
  }
  const { result } = renderHook(() =>
    useProjectActions({
      projectId: 'p1',
      narrow: false,
      composerRef: { current: composer },
      focusCanvas: vi.fn(),
      canvasOpening: vi.fn(),
      compareOnCanvas: vi.fn(),
      setSheet: vi.fn(),
      balanceUsd: 5,
      busy: false,
      goHome: vi.fn(),
    })
  )
  return { act: result, composer }
}

const added = (composer: ComposerHandle) =>
  vi.mocked(composer.addRefs).mock.calls.map((c) => c[0])

beforeEach(() => {
  files.clear()
  files.set('i1', new Blob(['the file'], { type: 'image/png' }))
})
afterEach(() => {
  useBearDrawStore.setState({ projects: [] })
})

describe('a picture tool on a picture changed on the canvas', () => {
  test.each([
    ['cropped', { crop: CROP, w: 512 }],
    ['mirrored', { flipX: true }],
    ['turned', { rotation: 30 }],
    ['adjusted', { adjustments: { contrast: 20 } }],
  ])(
    '%s: the composer gets a stored copy as it looks, at its size, still that canvas picture; then the sentence',
    async (_, over: Partial<ImageItem>) => {
      const a = actions(over)
      act(() => a.act.current.onEdit(['n1'], '去掉这张图的背景'))
      await vi.waitFor(() => expect(a.composer.addRefs).toHaveBeenCalled())
      const [[ref]] = added(a.composer) as Attachment[][]
      expect(ref).toMatchObject({
        nodeId: 'n1',
        label: '首图',
        w: 512,
        h: 1024,
      })
      expect(ref.id).not.toBe('i1')
      // Kept in the picture store, where the planner and the image model read it.
      expect(vi.mocked(putImage)).toHaveBeenCalledWith(
        1,
        ref.id,
        expect.any(Blob),
        expect.any(Blob)
      )
      expect(await files.get(ref.id)?.text()).toBe('as it looks')
      expect(await files.get('i1')?.text()).toBe('the file')
      expect(a.composer.appendText).toHaveBeenCalledWith('去掉这张图的背景')
    }
  )

  test('the same tool pressed twice on the same look: stored once, the same copy both times', async () => {
    const a = actions({ crop: CROP, w: 512 })
    act(() => a.act.current.onEdit(['n1'], '把这张图变清晰'))
    act(() => a.act.current.onEdit(['n1'], '把这张图变清晰'))
    await vi.waitFor(() => expect(a.composer.addRefs).toHaveBeenCalledTimes(2))
    const [[one], [two]] = added(a.composer) as Attachment[][]
    expect(two.id).toBe(one.id)
    expect(vi.mocked(putImage)).toHaveBeenCalledTimes(1)
  })

  test('cropped again since: another copy, of the new look', async () => {
    const a = actions({ crop: CROP, w: 512 })
    act(() => a.act.current.onEdit(['n1']))
    await vi.waitFor(() => expect(a.composer.addRefs).toHaveBeenCalledTimes(1))
    useBearDrawStore.getState().updateProject('p1', (p) => ({
      ...p,
      scene: {
        ...p.scene,
        items: p.scene.items.map((it) =>
          it.kind === 'image' ? { ...it, crop: { ...CROP, x: 0.5 } } : it
        ),
      },
    }))
    act(() => a.act.current.onEdit(['n1']))
    await vi.waitFor(() => expect(a.composer.addRefs).toHaveBeenCalledTimes(2))
    const [[one], [two]] = added(a.composer) as Attachment[][]
    expect(two.id).not.toBe(one.id)
  })

  test('as it is on the canvas: its own file, at once, nothing stored', () => {
    const a = actions()
    act(() => a.act.current.onEdit(['n1'], '把这张图变清晰'))
    expect(added(a.composer)).toEqual([
      [{ id: 'i1', w: 1024, h: 1024, nodeId: 'n1', label: '首图' }],
    ])
    expect(vi.mocked(putImage)).not.toHaveBeenCalled()
  })
})
