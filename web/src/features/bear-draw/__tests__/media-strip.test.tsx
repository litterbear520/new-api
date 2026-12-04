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
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'

import { MediaStrip } from '../components/start/media-strip'

/*
 * A skill's samples in a row that scrolls sideways (S-14): the arrows
 * follow where the row is scrolled, however it got there (a swipe, a
 * trackpad, a wheel), and neither shows while every picture is in view.
 */

const items = ['a', 'b', 'c'].map((n) => ({ src: `/${n}.webp` }))

/** The row `contentWidth` wide in a view `viewWidth` wide, scrolled to `left`. */
function scrollRow(contentWidth: number, viewWidth: number, left: number) {
  const row = document.querySelector<HTMLElement>('.bd-ms-slides')
  if (!row) throw new Error('no row')
  Object.defineProperty(row, 'scrollWidth', {
    configurable: true,
    value: contentWidth,
  })
  Object.defineProperty(row, 'clientWidth', {
    configurable: true,
    value: viewWidth,
  })
  row.scrollLeft = left
  fireEvent.scroll(row)
}

const arrows = () => ({
  prev: screen.queryByRole('button', { name: 'Previous picture' }) != null,
  next: screen.queryByRole('button', { name: 'Next picture' }) != null,
})

describe('a row of samples', () => {
  test('the arrows follow the scroll position', () => {
    render(<MediaStrip items={items} title='品牌 VI' mode='row' />)

    scrollRow(1500, 390, 0)
    expect(arrows()).toEqual({ prev: false, next: true })

    scrollRow(1500, 390, 500)
    expect(arrows()).toEqual({ prev: true, next: true })

    // scrolled to the far end
    scrollRow(1500, 390, 1110)
    expect(arrows()).toEqual({ prev: true, next: false })
  })

  test('no arrows while every picture is in view', () => {
    render(<MediaStrip items={items} title='品牌 VI' mode='row' />)
    scrollRow(800, 1000, 0)
    expect(arrows()).toEqual({ prev: false, next: false })
  })
})
