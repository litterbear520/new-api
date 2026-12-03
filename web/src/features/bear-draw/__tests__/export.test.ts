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
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { primeImageUrls, revokeImageUrls } from '@/features/draw/lib/images'
import { getImageBlob } from '@/features/draw/lib/storage'

import { SKILLS } from '../data/skills'
import { addFrame, frame, type NewImage } from '../lib/canvas-model'
import {
  coverCrop,
  exportFileName,
  exportGroup,
  parseSize,
  safeName,
} from '../lib/export'
import { drawPicture } from '../lib/picture-raster'
import { sceneFromLegacy } from '../lib/scene/migrate'
import { createContainer, setHidden } from '../lib/scene/ops'
import { settleScene } from '../lib/scene/settle'
import type { CanvasNode, Project, Scene } from '../types'

vi.mock('@/features/draw/lib/storage', () => ({ getImageBlob: vi.fn() }))
// The drawing itself is checked in picture-raster.test.ts.
vi.mock('../lib/picture-raster', () => ({
  drawPicture: vi.fn(async () => new Blob(['drawn'], { type: 'image/png' })),
}))

describe('parseSize', () => {
  test('reads W×H, also with x', () => {
    expect(parseSize('800×800')).toEqual({ w: 800, h: 800 })
    expect(parseSize('1080x1440')).toEqual({ w: 1080, h: 1440 })
  })

  test('anything else means "keep the original size"', () => {
    expect(parseSize('750 宽')).toBeNull()
    expect(parseSize(undefined)).toBeNull()
    expect(parseSize('8×8')).toBeNull()
  })

  test('every built-in deliverable size is W×H', () => {
    const sizes = SKILLS.flatMap((s) => s.deliverables.map((d) => d.size))
    expect(sizes.filter((s) => !parseSize(s))).toEqual([])
  })
})

describe('coverCrop', () => {
  test('a 2:3 picture cut to 4:5 loses equal strips at top and bottom', () => {
    expect(coverCrop(1024, 1536, 1080, 1350)).toEqual({
      sx: 0,
      sy: 128,
      sw: 1024,
      sh: 1280,
    })
  })

  test('a 3:2 picture cut to a square keeps the middle', () => {
    expect(coverCrop(1536, 1024, 800, 800)).toEqual({
      sx: 256,
      sy: 0,
      sw: 1024,
      sh: 1024,
    })
  })
})

describe('exportFileName', () => {
  test('platform, number, label and size', () => {
    expect(
      exportFileName({
        prefix: '淘宝',
        index: 0,
        label: '首图',
        w: 800,
        h: 800,
        png: false,
      })
    ).toBe('淘宝-1-首图-800x800.jpg')
  })

  test('characters file systems refuse become spaces; transparent is PNG', () => {
    expect(
      exportFileName({
        prefix: 'A/B: C',
        index: 1,
        label: '卖点*图?',
        w: 600,
        h: 600,
        png: true,
      })
    ).toBe('A B C-2-卖点 图-600x600.png')
  })

  test('no prefix or label falls back to 小熊画图 and skips the label', () => {
    expect(
      exportFileName({
        prefix: ' ',
        index: 2,
        label: '',
        w: 1,
        h: 2,
        png: false,
      })
    ).toBe('小熊画图-3-1x2.jpg')
  })

  test('safeName strips dots at the ends and caps the length', () => {
    expect(safeName('..hidden..')).toBe('hidden')
    expect([...safeName('图'.repeat(80))]).toHaveLength(60)
  })
})

describe('exportGroup', () => {
  const jpeg = (n: number) =>
    new Blob([new Uint8Array([0xff, 0xd8, n])], { type: 'image/jpeg' })
  const node = (id: string, status: CanvasNode['status']): CanvasNode => ({
    id,
    groupId: 'g1',
    status,
    img: status === 'ready' ? { id: `img-${id}`, w: 1024, h: 1024 } : undefined,
    w: 1024,
    h: 1024,
    label: id === 'n1' ? '首图' : '细节图',
    meta: {},
  })
  const project = (children: string[]): Project => ({
    id: 'p1',
    title: '保温杯',
    createdAt: 0,
    updatedAt: 0,
    cost: 0,
    messages: [],
    transcript: [],
    scene: sceneFromLegacy(
      [{ id: 'g1', title: '主图套图', platform: '淘宝', children }],
      [node('n1', 'ready'), node('n2', 'pending'), node('n3', 'ready')].map(
        (n) => ({ ...n, groupId: children.includes(n.id) ? 'g1' : null })
      )
    ),
  })
  let saved: Blob | null = null
  let savedName = ''

  beforeEach(() => {
    saved = null
    savedName = ''
    vi.mocked(getImageBlob).mockImplementation(async (id) =>
      jpeg(id === 'img-n1' ? 1 : 3)
    )
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: (blob: Blob) => {
        saved = blob
        return 'blob:zip'
      },
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: () => undefined,
    })
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement
    ) {
      savedName = this.download
    })
  })

  /** The downloaded ZIP's bytes as text, enough to find the file names. */
  async function savedText(): Promise<string> {
    if (!saved) throw new Error('Nothing was downloaded')
    return new TextDecoder().decode(await saved.arrayBuffer())
  }

  test('ready pictures go into one ZIP in frame order, named for upload', async () => {
    const count = await exportGroup(project(['n1', 'n2', 'n3']), 'g1')
    expect(count).toBe(2)
    expect(savedName).toBe('主图套图.zip')
    const text = await savedText()
    expect(text).toContain('淘宝-1-首图-1024x1024.jpg')
    expect(text).toContain('淘宝-2-细节图-1024x1024.jpg')
  })

  test('a picture edited on the canvas goes as it looks; the others as they are', async () => {
    const p = project(['n1', 'n3'])
    const turned: Project = {
      ...p,
      scene: {
        ...p.scene,
        items: p.scene.items.map((it) =>
          it.id === 'n1' && it.kind === 'image' ? { ...it, rotation: 90 } : it
        ),
      },
    }
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 1024, height: 600, close: () => {} }))
    )
    const context = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(
        () =>
          ({
            fillRect: () => {},
            drawImage: () => {},
          }) as never
      )
    const encode = vi
      .spyOn(HTMLCanvasElement.prototype, 'toBlob')
      .mockImplementation(function (
        this: HTMLCanvasElement,
        done: BlobCallback,
        type?: string
      ) {
        done(new Blob([`${this.width}x${this.height}`], { type }))
      })
    try {
      expect(await exportGroup(turned, 'g1')).toBe(2)
      const [file, look] = vi.mocked(drawPicture).mock.calls[0]
      expect(new Uint8Array(await file.arrayBuffer())).toEqual(
        new Uint8Array([0xff, 0xd8, 1])
      )
      expect(look.rotation).toBe(90)
      expect(vi.mocked(drawPicture)).toHaveBeenCalledTimes(1)
      const text = await savedText()
      expect(text).toContain('淘宝-1-首图-1024x600.jpg')
      expect(text).toContain('淘宝-2-细节图-1024x1024.jpg')
    } finally {
      vi.unstubAllGlobals()
      context.mockRestore()
      encode.mockRestore()
    }
  })

  test('nothing ready: no download and 0', async () => {
    const count = await exportGroup(project(['n2']), 'g1')
    expect(count).toBe(0)
    expect(saved).toBeNull()
  })

  test('hidden pictures are left out; a hidden set packs nothing', async () => {
    const p = project(['n1', 'n2', 'n3'])
    const one = { ...p, scene: setHidden(p.scene, ['n3'], true) }
    expect(await exportGroup(one, 'g1')).toBe(1)
    expect(savedName).toBe('淘宝-1-首图-1024x1024.jpg')
    saved = null
    const none = { ...p, scene: setHidden(p.scene, ['g1'], true) }
    expect(await exportGroup(none, 'g1')).toBe(0)
    expect(saved).toBeNull()
  })

  test('a picture missing from storage is left out', async () => {
    vi.mocked(getImageBlob).mockImplementation(async (id) =>
      id === 'img-n1' ? null : jpeg(3)
    )
    const count = await exportGroup(project(['n1', 'n3']), 'g1')
    expect(count).toBe(1)
    // one picture left: it downloads as itself, not as a ZIP
    expect(savedName).toBe('淘宝-1-细节图-1024x1024.jpg')
    expect(saved?.type).toBe('image/jpeg')
  })

  test('a picture kept only in memory (full storage) is still packed', async () => {
    vi.mocked(getImageBlob).mockImplementation(async (id) =>
      id === 'img-n1' ? null : jpeg(3)
    )
    primeImageUrls('img-n1', jpeg(1))
    try {
      const count = await exportGroup(project(['n1', 'n3']), 'g1')
      expect(count).toBe(2)
      expect(await savedText()).toContain('淘宝-1-首图-1024x1024.jpg')
    } finally {
      revokeImageUrls(['img-n1'])
    }
  })

  describe('pictures of the set put in a group', () => {
    const pic = (id: string): NewImage => ({
      id,
      label: id,
      status: 'ready',
      img: { id: `img-${id}`, w: 1024, h: 1024 },
      natural: { w: 1024, h: 1024 },
      meta: {},
    })
    const grouped = (members: string[]): Scene => {
      const set = addFrame(
        { v: 2, background: null, items: [] },
        {
          id: 'g1',
          title: '主图套图',
          subtitle: '3 pictures',
          platform: '淘宝',
        },
        ['a', 'b', 'c'].map(pic)
      )
      return settleScene(createContainer(set, members, 'group', 'grp'))
    }

    test.each([
      ['some of them', ['a', 'b']],
      ['all of them', ['a', 'b', 'c']],
    ])(
      'with %s grouped, the set still counts and packs every picture, in layer order',
      async (_name, members) => {
        const scene = grouped(members)
        expect(scene.items.find((it) => it.id === 'grp')).toMatchObject({
          frameId: 'g1',
        })
        expect(frame(scene, 'g1')?.subtitle).toBe('3 pictures')
        const count = await exportGroup({ ...project([]), scene }, 'g1')
        expect(count).toBe(3)
        const text = await savedText()
        const at = ['a', 'b', 'c'].map((id) =>
          text.indexOf(`淘宝-${id.charCodeAt(0) - 96}-${id}-1024x1024.jpg`)
        )
        expect(at.every((i) => i >= 0)).toBe(true)
        expect([...at].sort((x, y) => x - y)).toEqual(at)
      }
    )
  })
})
