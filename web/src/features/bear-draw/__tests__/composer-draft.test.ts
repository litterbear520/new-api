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
  type ComposerDraft,
  composerDraftOf,
  readComposerDraft,
  writeComposerDraft,
} from '../lib/composer-draft'

/*
 * What is written in a project's box, kept per project in this tab
 * (S-26, batch ⑦ design 3.5 and change 4).
 */

const draft: ComposerDraft = {
  v: 1,
  text: '给保温杯做主图',
  refs: [
    { id: 'u-1', w: 800, h: 800, nodeId: 'n1', label: '正面' },
    { id: 'u-2', w: 600, h: 900, name: 'side.png' },
  ],
  skillId: 'taobao-main-set',
  preset: {
    id: 'id-photo',
    title: '证件照',
    needsPhoto: true,
    hint: '一张正脸照片',
    prompt: '把这张照片做成蓝底证件照',
  },
  ratio: '3:4',
}

const KEY = 'bear-draw.composer:p1'

beforeEach(() => sessionStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('a project’s box draft', () => {
  test('reads back as it was written, per project', () => {
    writeComposerDraft('p1', draft)
    expect(readComposerDraft('p1')).toEqual(draft)
    expect(readComposerDraft('p2')).toBeNull()
  })

  test('an emptied box removes it', () => {
    writeComposerDraft('p1', draft)
    writeComposerDraft('p1', { v: 1, text: '', refs: [] })
    expect(sessionStorage.getItem(KEY)).toBeNull()
    expect(readComposerDraft('p1')).toBeNull()
  })

  test('damaged JSON, an older shape or another type reads as none', () => {
    for (const raw of [
      '{"v":1,"text":',
      JSON.stringify({ text: 'no version', refs: [] }),
      JSON.stringify({ v: 2, text: 'later', refs: [] }),
      JSON.stringify({ v: 1, text: 'x', refs: [{ id: 3 }] }),
      JSON.stringify({ v: 1, text: 'x', refs: [], preset: 'id-photo' }),
      JSON.stringify({ v: 1, text: 'x', refs: [], ratio: '5:1' }),
      JSON.stringify('text'),
      JSON.stringify([draft]),
      'null',
    ]) {
      sessionStorage.setItem(KEY, raw)
      expect(readComposerDraft('p1')).toBeNull()
    }
    expect(composerDraftOf(undefined)).toBeNull()
  })

  test('when sessionStorage throws, what this tab keeps in memory wins', () => {
    writeComposerDraft('p1', draft)
    const later = { ...draft, text: '换成蓝色' }
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    writeComposerDraft('p1', later)
    expect(readComposerDraft('p1')).toEqual(later)

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    expect(readComposerDraft('p1')).toEqual(later)

    vi.restoreAllMocks()
    // storage works again: the next write lands there and memory lets go
    writeComposerDraft('p1', draft)
    expect(JSON.parse(sessionStorage.getItem(KEY) ?? 'null')).toEqual(draft)
    expect(readComposerDraft('p1')).toEqual(draft)
  })
})
