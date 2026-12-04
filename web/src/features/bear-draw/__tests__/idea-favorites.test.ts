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

import { useBearDrawStore } from '@/stores/bear-draw-store'

/*
 * Saving ideas of the 创意 wall (H-24), after the replica's "favorites
 * persist reversible ids without replacing unrelated saved items": saved
 * and unsaved, kept per account across a reload, and apart from the
 * saved skills.
 */

const store = () => useBearDrawStore.getState()
const reload = (uid: number) => store().init(uid, [])

beforeEach(() => {
  localStorage.clear()
  useBearDrawStore.setState({ favorites: [], ideaFavorites: [] })
  reload(1)
})

describe('saved ideas', () => {
  test('saving and unsaving, newest first, kept across a reload', () => {
    store().toggleIdeaFavorite('g1')
    store().toggleIdeaFavorite('g2')
    expect(store().ideaFavorites).toEqual(['g2', 'g1'])

    reload(1)
    expect(store().ideaFavorites).toEqual(['g2', 'g1'])

    store().toggleIdeaFavorite('g2')
    reload(1)
    expect(store().ideaFavorites).toEqual(['g1'])
  })

  test('the saved skills stay as they are, and the other way round', () => {
    store().toggleFavorite('taobao-main-set')
    store().toggleIdeaFavorite('g1')
    store().toggleIdeaFavorite('g1')
    reload(1)
    expect(store().favorites).toEqual(['taobao-main-set'])
    expect(store().ideaFavorites).toEqual([])

    store().toggleIdeaFavorite('g3')
    store().toggleFavorite('taobao-main-set')
    reload(1)
    expect(store().favorites).toEqual([])
    expect(store().ideaFavorites).toEqual(['g3'])
  })

  test('each account keeps its own; a damaged list reads as none', () => {
    store().toggleIdeaFavorite('g1')
    reload(2)
    expect(store().ideaFavorites).toEqual([])

    localStorage.setItem('bear-draw.ideaFavs.2', '{"not":"a list"}')
    reload(2)
    expect(store().ideaFavorites).toEqual([])

    reload(1)
    expect(store().ideaFavorites).toEqual(['g1'])
  })

  test('two tabs saving different ideas one after the other: both are kept, and each tab hears of the other', async () => {
    // a second tab: its own store, opened before this tab saved anything
    vi.resetModules()
    const { useBearDrawStore: otherStore } =
      await import('@/stores/bear-draw-store')
    const other = () => otherStore.getState()
    other().init(1, [])

    store().toggleIdeaFavorite('photo-to-figure')
    other().toggleIdeaFavorite('crochet-doll')
    other().toggleFavorite('taobao-main-set')
    store().toggleFavorite('xhs-cover')
    expect(
      JSON.parse(localStorage.getItem('bear-draw.ideaFavs.1') ?? '')
    ).toEqual(['crochet-doll', 'photo-to-figure'])
    expect(JSON.parse(localStorage.getItem('bear-draw.favs.1') ?? '')).toEqual([
      'xhs-cover',
      'taobao-main-set',
    ])

    // the browser tells the first tab its storage changed
    for (const key of ['bear-draw.ideaFavs.1', 'bear-draw.favs.1']) {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key,
          newValue: localStorage.getItem(key),
        })
      )
    }
    expect(store().ideaFavorites).toEqual(['crochet-doll', 'photo-to-figure'])
    expect(store().favorites).toEqual(['xhs-cover', 'taobao-main-set'])
  })
})
