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

import { DECOR_END, GIFT_END, seasonAt, snowsOn } from '../season'

describe('seasonAt', () => {
  test('the decorations end on 28 December, 00:00 Taipei time', () => {
    expect(DECOR_END).toBe(Date.UTC(2026, 11, 27, 16))
    expect(seasonAt(DECOR_END - 1, null)).toEqual({ decor: true, gift: true })
    expect(seasonAt(DECOR_END, null)).toEqual({ decor: false, gift: true })
  })

  test('the gift is asked for until 1 January, 00:00 Taipei time', () => {
    expect(GIFT_END).toBe(Date.UTC(2026, 11, 31, 16))
    expect(seasonAt(GIFT_END - 1, null).gift).toBe(true)
    expect(seasonAt(GIFT_END, null)).toEqual({ decor: false, gift: false })
  })

  test('a preview switch shows the decorations late, or hides it all', () => {
    expect(seasonAt(GIFT_END + 1, 'on')).toEqual({ decor: true, gift: false })
    expect(seasonAt(DECOR_END - 1, 'off')).toEqual({
      decor: false,
      gift: false,
    })
    expect(seasonAt(DECOR_END, 'anything else').decor).toBe(false)
  })
})

describe('snowsOn', () => {
  test('every page but the one for pictures', () => {
    for (const path of ['/', '/dashboard', '/wallet', '/sign-in', '/drawing']) {
      expect(snowsOn(path)).toBe(true)
    }
    for (const path of ['/draw', '/draw/', '/draw/42']) {
      expect(snowsOn(path)).toBe(false)
    }
  })
})
