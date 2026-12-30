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

const card = (name: string, over: Parameters<typeof makeReport>[0] = {}) => {
  const b = createBuilders(makeReport(over))
  const i = b.CARDS.findIndex((c) => c.name === name)
  return { ...b.CARDS[i], svg: b.cardSVG(i), text: b.cardText(i) }
}
/** Every picture the builders make for a report */
const pictures = (over: Parameters<typeof makeReport>[0] = {}) => {
  const b = createBuilders(makeReport(over))
  return [
    ...b.CARDS.map((_, i) => b.cardSVG(i)),
    ...b.CARDS.map((_, i) => b.etchSVG(i)),
    b.backSVG(),
    b.coverSVG(),
    b.endSVG(),
    b.posterSVG(),
  ]
}
const broken = /NaN|undefined|Infinity/
const rank = (place: number, of: number) => ({
  value: 1,
  beat: 1 - place / of,
  place,
  of,
})

describe('the seven plates', () => {
  test('six dark plates and the gold one, turned last', () => {
    const b = createBuilders(makeReport())
    expect(b.CARDS.map((c) => c.name)).toEqual([
      '总调用',
      '主力模型',
      '最忙的一天',
      '夜猫指数',
      '全年省下',
      '年度排名',
      '年度称号',
    ])
    expect(b.CARDS.map((c) => c.legend)).toEqual([
      ...Array.from({ length: 6 }, () => false),
      true,
    ])
    expect(b.ORDER).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(b.LEG).toBe(6)
  })

  test('an ordinary year draws every picture with whole numbers in it', () => {
    for (const svg of pictures()) expect(svg).not.toMatch(broken)
  })

  test('a year of one call draws too', () => {
    const day = { date: '2026-12-30', requests: 1, tokens: 12 }
    const svgs = pictures({
      requests: 1,
      tokens: 12,
      since: day.date,
      daily: [day],
      busiestDay: day,
      hours: Array.from({ length: 24 }, (_, h) => (h === 3 ? 1 : 0)),
      nightShare: 1,
      models: [],
      mainModel: null,
      money: { spentCny: 0, officialCny: 0, savedCny: 0 },
      title: null,
    })
    for (const svg of svgs) expect(svg).not.toMatch(broken)
  })

  test('a whole year of heavy use draws too, and its headline is set smaller to fit', () => {
    const daily = Array.from({ length: 365 }, (_, k) => ({
      date: new Date(Date.UTC(2026, 0, 1 + k)).toISOString().slice(0, 10),
      requests: 20_000 + ((k * 7919) % 30_000),
      tokens: 4_000_000_000,
    }))
    const over = {
      siteOpened: '2026-01-01',
      since: '2026-01-01',
      requests: 13_456_789,
      tokens: 1_460_000_000_000,
      daily,
    }
    for (const svg of pictures(over)) expect(svg).not.toMatch(broken)
    const total = card('总调用', over)
    expect(total.hero).toBe('13,456,789')
    expect(total.sub).toBe('1.46 万亿 Token')
    expect(total.svg).not.toContain('font-size="232"')
    expect(card('总调用').svg).toContain('font-size="232"')
  })

  test('a card is read out with its numbers', () => {
    expect(card('年度排名').text).toBe(
      '年度排名，第 5 名，Token 用量，共 40 位活跃用户'
    )
  })
})

describe('the 全年省下 plate', () => {
  const money = (spentCny: number, officialCny: number) => ({
    money: { spentCny, officialCny, savedCny: officialCny - spentCny },
  })

  test('a share just short of all reads 99.9%, not a rounded 100%', () => {
    expect(card('全年省下', money(2.23, 2962)).sub).toBe('比官方价省 99.9%')
  })

  test('a large saving is in whole yuan, a small one keeps its cents', () => {
    expect(card('全年省下', money(48, 2962.4)).hero).toBe('2,914')
    expect(card('全年省下', money(0.5, 0.92)).hero).toBe('0.42')
  })

  test('the yuan sign is set smaller than the figures and read out with them', () => {
    const saved = card('全年省下', money(48, 2962.4))
    expect(saved.text).toBe('全年省下（估算），¥2,914，比官方价省 98%')
    expect(saved.svg).toMatch(/font-size="139.2" dy="-[\d.]+">¥<\/tspan>/)
  })

  test('says on the card, on the picture of all seven and when read out that the saving is an estimate', () => {
    const b = createBuilders(makeReport())
    const i = b.CARDS.findIndex((c) => c.name === '全年省下')
    expect(b.cardSVG(i)).toMatch(/>全年省下<tspan [^>]+>估算<\/tspan>/)
    expect(b.posterSVG()).toMatch(/>全年省下<tspan [^>]+>估算<\/tspan>/)
    expect(b.cardText(i)).toMatch(/^全年省下（估算），¥/)
  })

  test('a year with no priced use says ¥0.00 and 0%', () => {
    const none = card('全年省下', money(0, 0))
    expect(none.text).toContain('¥0.00')
    expect(none.sub).toBe('比官方价省 0%')
    expect(none.svg).not.toMatch(broken)
  })
})

describe('the 年度排名 plate', () => {
  test('counts every account that called when the report has that place', () => {
    const all = card('年度排名', { ranksAll: { tokens: rank(9, 134) } })
    expect(all.hero).toBe('9')
    expect(all.sub).toBe('Token 用量，共 134 位用户')
  })

  test('draws a dot an account, the account’s own in gold', () => {
    const b = createBuilders(makeReport({ ranksAll: { tokens: rank(5, 40) } }))
    const emblem = b.etchSVG(b.CARDS.findIndex((c) => c.name === '年度排名'))
    // 39 others, and the account's own dot with the ring that sets it apart
    expect(emblem.match(/<circle/g)).toHaveLength(41)
  })

  test('the first and the last place both draw', () => {
    for (const place of [1, 2000]) {
      const svg = card('年度排名', {
        ranksAll: { tokens: rank(place, 2000) },
      }).svg
      expect(svg).not.toMatch(broken)
    }
  })
})

describe('the 主力模型 plate', () => {
  const model = (name: string) => {
    const main = { name, family: 'x', tokens: 9, days: 3 }
    return card('主力模型', { models: [main], mainModel: main })
  }

  test('a model’s name is set as its id writes it, on one line when it is short', () => {
    expect(model('gpt-5.5').svg).toContain('>gpt-5.5</text>')
  })

  test('the main model’s share of the tokens is its count of the hundred marks', () => {
    const models = [
      { name: 'a', family: 'x', tokens: 62, days: 3 },
      { name: 'b', family: 'x', tokens: 30, days: 3 },
      { name: 'c', family: 'x', tokens: 8, days: 3 },
    ]
    const b = createBuilders(
      makeReport({ models, mainModel: models[0], tokens: 100 })
    )
    const emblem = b.cardSVG(1)
    expect(
      emblem.match(/stroke="url\(#foil\)" stroke-width="8"/g)
    ).toHaveLength(62)
    expect(
      emblem.match(/L[\d. ]+" stroke="#EFEBE0" stroke-width="4"/g)
    ).toHaveLength(38)
  })

  test('a long name breaks once, after a hyphen, into two lines of like length', () => {
    const svg = model('claude-opus-5-5-20261101-thinking').svg
    expect(svg).toContain('>claude-opus-5-5-</text>')
    expect(svg).toContain('>20261101-thinking</text>')
  })

  test('a name is written as text, never as markup', () => {
    expect(model('a<b>&"c').svg).toContain('a&lt;b&gt;&amp;&quot;c')
  })
})

describe('the 年度称号 plate', () => {
  test('says the title and the figure that earned it', () => {
    const title = card('年度称号', {
      title: { id: 'nightShift', name: '守夜人' },
      nightShare: 0.252,
    })
    expect(title.hero).toBe('守夜人')
    expect(title.sub).toBe('25% 的调用在凌晨')
  })

  test('an account with no title is 小熊伙伴', () => {
    const none = card('年度称号', { title: null })
    expect(none.hero).toBe('小熊伙伴')
    expect(none.sub).toBe('这一年，小熊记得你')
  })
})

describe('the pictures for a post', () => {
  test('the picture of all seven holds seven plates and carries the fonts once', async () => {
    const { setCardFonts } = await import('../scene/builders.js')
    setCardFonts({
      num: 'data:n',
      text: 'data:t',
      song: 'data:s',
    })
    const poster = createBuilders(makeReport()).posterSVG()
    setCardFonts({})
    expect(poster.match(/<style>/g)).toHaveLength(1)
    expect(poster.match(/<linearGradient id="plp\d"/g)).toHaveLength(7)
    expect(poster).toContain('viewBox="0 0 1080 1080"')
  })

  test('the cover says the year and the account, the closing plate the site', () => {
    const b = createBuilders(makeReport({ name: '测试<小熊>' }))
    expect(b.coverSVG()).toContain('>2026</text>')
    expect(b.coverSVG()).toContain('>测试&lt;小熊&gt;</text>')
    expect(b.endSVG()).toContain('>api.little-bear.app</text>')
  })

  test('a long account name is cut to the plate’s width with an ellipsis', () => {
    const b = createBuilders(makeReport({ name: 'x'.repeat(48) }))
    for (const svg of [b.coverSVG(), b.cardSVG(b.LEG), b.posterSVG()]) {
      expect(svg).toMatch(/>x{5,40}…<\/text>/)
      expect(svg).not.toContain('x'.repeat(48))
    }
  })

  test('the account’s name is on the cover and the gold plate, not on the dark ones', () => {
    const b = createBuilders(makeReport({ name: '测试小熊' }))
    expect(b.cardSVG(b.LEG)).toContain('>测试小熊</text>')
    expect(b.cardSVG(0)).not.toContain('测试小熊')
  })

  test('a card’s name, headline and hallmark sit inside the square a nine-picture post shows', () => {
    const svg = createBuilders(makeReport()).cardSVG(0)
    // rows 180 to 1260 of the 1440
    expect(svg).toContain('y="986" font-family="LBSong')
    expect(svg).toContain('y="1192" fill=')
  })
})

describe('the 夜猫指数 plate', () => {
  test('marks on its dial the hours its share counts, 0 to 5 o’clock', () => {
    // a 24-hour dial of radius 350 about (540, 590); the second line runs at 334
    const svg = card('夜猫指数').svg
    const end = [
      540 + 334 * Math.sin((5 / 24) * 2 * Math.PI),
      590 - 334 * Math.cos((5 / 24) * 2 * Math.PI),
    ].map((v) => String(Math.round(v * 100) / 100))
    expect(svg).toContain(`M540 256A334 334 0 0 1 ${end.join(' ')}"`)
  })
})
