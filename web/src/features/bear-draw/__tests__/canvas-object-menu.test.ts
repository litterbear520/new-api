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
  cleanUp,
  frameItem,
  groupItem,
  picture,
  scene,
  shapeItem,
  showScene,
  textItem,
} from './canvas-fixture'
import { menuOf, shown } from './canvas-page.fixture'

/*
 * The right-click menu (C-41) offers what applies to the selection: by
 * kind and how many are selected. A picture keeps its own items. Every
 * selection can be exported (导出所选, E-12), but on narrow cards.
 */

beforeEach(() => {
  HTMLImageElement.prototype.decode = () => Promise.resolve()
})
afterEach(() => {
  cleanUp()
  vi.restoreAllMocks()
})

const ARRANGE = [
  'Make a copy',
  'Copy',
  'Bring to front',
  'Bring forward',
  'Send backward',
  'Send to back',
  'Lock',
]

const start = () =>
  showScene(
    scene([
      shapeItem('s'),
      textItem('t', { x: 400 }),
      groupItem('g'),
      shapeItem('m1', { frameId: 'g', x: 1000 }),
      shapeItem('m2', { frameId: 'g', x: 1300 }),
      shapeItem('locked', { x: 2000, locked: true }),
      frameItem('set', { y: 2000 }),
      picture('p', { frameId: 'set', meta: { prompt: 'a cat' } }),
      frameItem('f', {
        y: 4000,
        origin: 'user',
        layoutMode: undefined,
        color: '#fff',
      }),
    ])
  )

describe('the menu of', () => {
  test('one object: copies, restacking, lock and delete; no grouping', () => {
    const v = start()
    expect(menuOf(v.cv, shown(v.cv, 's'))).toEqual([
      'Export selection',
      ...ARRANGE,
      'Delete',
    ])
  })

  test('a group: also ungroup', () => {
    const v = start()
    expect(menuOf(v.cv, shown(v.cv, 'm1'))).toEqual([
      'Export selection',
      'Ungroup',
      ...ARRANGE,
      'Delete',
    ])
  })

  test('several objects: also auto arrange and group', () => {
    const v = start()
    v.cv.select(['s', 't'])
    expect(menuOf(v.cv, shown(v.cv, 's'))).toEqual([
      'Export selection',
      'View these',
      'Auto arrange',
      'Group objects',
      ...ARRANGE,
      'Delete',
    ])
  })

  test('a locked object: unlock and copies only', () => {
    const v = start()
    expect(menuOf(v.cv, shown(v.cv, 'locked'))).toEqual([
      'Export selection',
      'Unlock',
      'Make a copy',
      'Copy',
    ])
  })

  test('a picture: its own items as before, then the new ones', () => {
    const v = start()
    expect(menuOf(v.cv, shown(v.cv, 'p'))).toEqual([
      'Keep editing',
      'Circle what to change',
      'Compare…',
      'Download',
      'Export selection',
      'Copy description',
      'View larger',
      ...ARRANGE,
      'Delete',
    ])
  })

  test('a set and a hand-drawn frame: their two ways to delete', () => {
    const v = start()
    v.cv.select(['set'])
    const title = (id: string) =>
      v.cv.el.querySelector(`[data-cv-title="${id}"]`) ?? v.cv.el
    expect(menuOf(v.cv, title('set'))).toEqual([
      'Export this set',
      'Export selection',
      'View this set',
      'Rename',
      ...ARRANGE,
      'Delete frame',
      'Delete this set',
    ])
    expect(menuOf(v.cv, title('f')).slice(-2)).toEqual([
      'Delete frame',
      'Delete frame and contents',
    ])
  })

  test('while only looking: none of the changes', () => {
    const v = start()
    v.cv.setReadOnly(true)
    expect(menuOf(v.cv, shown(v.cv, 's'))).toEqual(['Export selection'])
    expect(menuOf(v.cv, shown(v.cv, 'p'))).toEqual([
      'Keep editing',
      'Circle what to change',
      'Compare…',
      'Download',
      'Export selection',
      'Copy description',
      'View larger',
    ])
  })

  test('narrow cards: no 导出所选; 下载 stays', () => {
    const v = start()
    v.cv.setReadOnly('pictures')
    expect(menuOf(v.cv, shown(v.cv, 's'))).toEqual([])
    const picture = menuOf(v.cv, shown(v.cv, 'p'))
    expect(picture).toContain('Download')
    expect(picture).not.toContain('Export selection')
  })
})
