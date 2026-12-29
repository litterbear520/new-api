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

import { createBuilders } from '../scene/builders.js'
import { makeReport } from './fixture'

interface Builders {
  CARDS: { name: string; sub: string }[]
  cardSVG: (i: number, mode: string) => string
}

const savingsCard = (spentCny: number, officialCny: number) => {
  const money = { spentCny, officialCny, savedCny: officialCny - spentCny }
  const b = createBuilders(makeReport({ money })) as Builders
  const i = b.CARDS.findIndex((c) => c.name === '全年省下')
  return { svg: b.cardSVG(i, 'full'), sub: b.CARDS[i].sub }
}

describe('the 全年省下 card', () => {
  test('a year paid almost nothing for never says 0.0 折', () => {
    const card = savingsCard(2.23, 2962)
    expect(card.svg).not.toContain('0.0 折')
    expect(card.svg).toContain('不到')
    expect(card.svg).toContain('0.1 折')
  })

  test('a share just short of all reads 99.9%, not a rounded 100%', () => {
    expect(savingsCard(2.23, 2962).sub).toContain('99.9%')
  })

  test('an ordinary discount keeps its one-decimal stamp', () => {
    const card = savingsCard(48, 900)
    expect(card.svg).toContain('0.5 折')
    expect(card.svg).not.toContain('不到')
  })
})
