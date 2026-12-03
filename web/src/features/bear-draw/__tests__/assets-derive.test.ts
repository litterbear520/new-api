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

import {
  coverOf,
  fileRows,
  missingKeys,
  projectionOf,
  shownName,
} from '../lib/assets/derive'
import { newKit } from '../lib/assets/kits'
import type { Kit, LibraryFile } from '../lib/assets/types'
import { addFrame, type NewImage } from '../lib/canvas-model'
import type { Project, Scene } from '../types'

/* The values 我的素材 works out from kits, files and projects. */

const file = (id: string, at: number): LibraryFile => ({
  id,
  name: `${id}.png`,
  type: 'image/png',
  bytes: 10,
  w: 100,
  h: 100,
  at,
  origin: 'upload',
})

const pic = (
  id: string,
  img: string,
  status: NewImage['status'],
  upload = false
): NewImage => ({
  id,
  status,
  img: { id: img, w: 10, h: 10 },
  natural: { w: 10, h: 10 },
  label: `图${id}`,
  meta: upload ? { upload: true } : {},
})

function project(
  id: string,
  pictures: NewImage[],
  refs: string[] = []
): Project {
  const empty: Scene = { v: 2, background: null, items: [] }
  return {
    id,
    title: `项目${id}`,
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages: [
      {
        id: 'm',
        role: 'user',
        at: 1,
        mode: 'agent',
        text: '',
        refs: refs.map((r) => ({ id: r, w: 1, h: 1 })),
      },
    ],
    transcript: [],
    scene: addFrame(empty, { id: `f-${id}`, title: 'x' }, pictures),
  }
}

function kit(name: string, groups: string[][]): Kit {
  const k = newKit('product', `k-${name}`, 1)
  return {
    ...k,
    name,
    groups: groups.map((files, i) => ({ ...k.groups[i], files })),
  }
}

describe('what 我的素材 shows', () => {
  test('a kit without a name shows as untitled; spaces do not count', () => {
    expect(shownName(kit('  ', [[], []]))).toBe('Untitled')
    expect(shownName(kit(' 小熊杯 ', [[], []]))).toBe('小熊杯')
  })

  test('the cover is the first file still there, group by group', () => {
    const k = kit('a', [['gone', 'b'], ['c']])
    expect(coverOf(k, [file('c', 1), file('b', 2)])?.id).toBe('b')
    expect(coverOf(k, [])).toBeNull()
  })

  test('the file list: library files newest first, then each finished canvas picture once', () => {
    const k = kit('杯子', [['l1'], []])
    const rows = fileRows(
      [file('l1', 1), file('l2', 5)],
      [k],
      [
        project('A', [
          pic('n1', 'u-up', 'ready', true),
          pic('n2', 'i-drawn', 'ready'),
          pic('n3', 'i-wait', 'pending'),
        ]),
        project('B', [pic('n4', 'u-up', 'ready', true)]),
      ]
    )
    expect(rows).toEqual([
      { where: 'library', file: file('l2', 5), kits: [] },
      {
        where: 'library',
        file: file('l1', 1),
        kits: [{ id: k.id, name: '杯子' }],
      },
      {
        where: 'project',
        img: { id: 'u-up', w: 10, h: 10 },
        name: '图n1',
        made: 'upload',
        projects: [
          { id: 'A', name: '项目A' },
          { id: 'B', name: '项目B' },
        ],
      },
      {
        where: 'project',
        img: { id: 'i-drawn', w: 10, h: 10 },
        name: '图n2',
        made: 'drawn',
        projects: [{ id: 'A', name: '项目A' }],
      },
    ])
  })

  test('the brand kit the planner reads: name, colours, font, the description cut to 4000, the logo copy', () => {
    const k: Kit = {
      ...newKit('brand', 'k-b', 1),
      name: '北屿',
      description: 'd'.repeat(5000),
      brand: { colors: ['#1F3A5F'], fonts: '优雅衬线' },
    }
    const logo = { id: 'ac-logo', w: 200, h: 100, clear: true }
    expect(projectionOf(k, logo)).toEqual({
      name: '北屿',
      colors: ['#1F3A5F'],
      fonts: '优雅衬线',
      tone: '',
      points: [],
      notes: 'd'.repeat(4000),
      logo,
    })
  })

  test('the keys a library lacks', () => {
    const has = (key: string) => key === 'bear-draw.asset.3.a'
    expect(missingKeys(3, [file('a', 1), file('b', 1)], has)).toEqual([
      'bear-draw.asset.3.b',
    ])
  })
})
