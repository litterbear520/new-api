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

import { nightReport } from '../night/report'
import { mountNight, type NightScene } from '../night/ride.js'
import type { Tickets } from '../night/tickets.js'
import { makeReport } from './fixture'

const KEY = 'wrapped-night-2026-12'

/** The drawing kit's shape, drawing nothing: the test DOM has no canvas */
function fakeTickets() {
  const blank = () => document.createElement('canvas')
  return {
    load: () => Promise.resolve(),
    labels: ['首班车', '主力车次', '高峰日', '夜班车', '全年里程', '年度乘客'],
    values: () => ['一', '二', '三', '四', '五', '六'],
    description: () => '说明',
    front: blank,
    back: blank,
    pack: blank,
    album: blank,
    calendar: blank,
    calendarData: () => ({}),
    bridge: blank,
    journey: blank,
    unlit: blank,
  }
}

let root: HTMLDivElement
let scene: NightScene | undefined

async function mount(kept?: object) {
  if (kept) localStorage.setItem(KEY, JSON.stringify(kept))
  root = document.createElement('div')
  document.body.append(root)
  scene = mountNight(root, {
    report: nightReport(makeReport(), Date.parse('2026-12-30T12:00:00Z')),
    tickets: fakeTickets() as unknown as Tickets,
    key: KEY,
  })
  // the kit's load, then setup
  await new Promise((resolve) => setTimeout(resolve, 0))
}

const stops = () => [...root.querySelectorAll('#nr-stops button')]

afterEach(() => {
  scene?.destroy()
  scene = undefined
  root.remove()
  localStorage.clear()
})

describe('the night train page', () => {
  test('a star set in another tab shows here and survives this tab’s next save', async () => {
    await mount({ pos: 2, opened: true, fav: [] })
    const next = JSON.stringify({ pos: 4, opened: true, fav: [1] })
    localStorage.setItem(KEY, next)
    dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: next }))

    expect(stops()[1].classList.contains('marked')).toBe(true)
    // the reader stays on the ticket they were reading
    expect(stops()[2].getAttribute('aria-current')).toBe('true')

    root.querySelector<HTMLButtonElement>('#nr-keep')?.click()
    expect(JSON.parse(localStorage.getItem(KEY) ?? 'null')).toEqual({
      pos: 2,
      opened: true,
      fav: [1, 2],
    })
  })

  test('a storage change for another key or a broken value changes nothing', async () => {
    await mount({ pos: 0, opened: true, fav: [3] })
    dispatchEvent(
      new StorageEvent('storage', {
        key: 'wrapped-night-2026-99',
        newValue: '{"fav":[]}',
      })
    )
    dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: '{' }))
    expect(stops()[3].classList.contains('marked')).toBe(true)
  })

  test('leaving while the pack opens throws nothing later', async () => {
    await mount()
    root.querySelector<HTMLButtonElement>('#nr-open')?.click()
    scene?.destroy()
    scene = undefined
    // the opening's end runs on a later tick: an error there would fail the run
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(root.childElementCount).toBe(0)
  })
})
