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
const rank = (place: number, of: number, value = 1) => ({
  value,
  beat: 1 - place / of,
  place,
  of,
})
/** A picture's words, without its markup */
const words = (svg: string) =>
  svg.replace(/<style>.*?<\/style>/s, '').replaceAll(/<[^>]+>/g, '')
const fields = (c: { cells: { k: string }[] }) => c.cells.map((x) => x.k)
/** The rows the rules of a card's band of fields stand on. Words set over the emblem are drawn
    in a group moved up by 608. */
const rules = (svg: string) => {
  const at = svg.indexOf('<g transform="translate(0 -608)">')
  const end = at < 0 ? -1 : svg.indexOf('</g>', at)
  return [...svg.matchAll(/<path d="M84 ([\d.]+)L996 \1"/g)].map(
    (m) => +m[1] - (m.index > at && m.index < end ? 608 : 0)
  )
}
/** A window's outline: the first clip path of a card's picture */
const windowOf = (svg: string) =>
  svg.match(/<clipPath id="pc\d+"><path d="([^"]+)"\/>/)?.[1]
/** The rows a window's outline reaches from and to. An arc counts by its ends, and a half
    circle drawn sideways also by its top and bottom. */
const rows = (d: string) => {
  let x = 0
  let y = 0
  const ys: number[] = []
  for (const [, op, rest] of d.matchAll(/([MLHVQa])([^MLHVQaZ]*)/g)) {
    const n = rest
      .trim()
      .split(/[\s,]+/)
      .map(Number)
    if (op === 'H') x = n[0]
    else if (op === 'V') y = n[0]
    else if (op === 'a') {
      if (Math.abs(n[5]) === 2 * n[0]) ys.push(y - n[1], y + n[1])
      x += n[5]
      y += n[6]
    } else {
      // M and L end where they say; Q's first pair is the corner it rounds
      for (let k = 0; k < n.length; k += 2) ys.push(n[k + 1])
      x = n.at(-2) ?? x
      y = n.at(-1) ?? y
    }
    ys.push(y)
  }
  return [Math.min(...ys), Math.max(...ys)]
}

describe('the seven plates', () => {
  test('seven plates, the gold one turned last', () => {
    const b = createBuilders(makeReport())
    expect(b.CARDS.map((c) => c.name)).toEqual([
      '全年 Token',
      '总调用',
      '主力模型',
      '最晚一次',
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

  test('each plate is of a metal of its own, and the cards’ backs stay black', () => {
    const b = createBuilders(makeReport())
    const metal = (svg: string) =>
      svg.match(
        /<linearGradient id="pl\w+"[^>]*><stop offset="0" stop-color="([^"]+)"/
      )?.[1]
    const metals = b.CARDS.map((_, i) => metal(b.cardSVG(i)))
    expect(metals).toEqual([
      '#2B55C4',
      '#1C7D61',
      '#93502A',
      '#51349A',
      '#AC262B',
      '#E1E4E9',
      metal(b.backSVG(true)),
    ])
    expect(metals).not.toContain(metal(b.backSVG()))
    expect(metal(b.coverSVG())).toBe(metal(b.backSVG()))
    expect(metal(b.endSVG())).toBe(metal(b.backSVG()))
  })

  test('the cover carries a rivet of each card’s metal, in the order the cards turn', () => {
    const b = createBuilders(makeReport())
    const rivets = [
      ...b
        .coverSVG()
        .matchAll(
          /<radialGradient id="sw\d"[^>]*><stop offset="0" stop-color="([^"]+)"/g
        ),
    ].map((m) => m[1])
    expect(rivets).toEqual([
      '#2B55C4',
      '#1C7D61',
      '#93502A',
      '#51349A',
      '#AC262B',
      '#E1E4E9',
      '#E3C06C',
    ])
  })

  test('all but the red plate hold the emblem in a window sunk into the plate, of a shape of its own', () => {
    const b = createBuilders(makeReport())
    const windows = b.CARDS.map((_, i) => windowOf(b.cardSVG(i)))
    expect(windows[4]).toBeUndefined()
    const cut = windows.filter((d): d is string => !!d)
    expect(cut).toHaveLength(6)
    // no two outlines are drawn with the same commands
    expect(new Set(cut.map((d) => d.replaceAll(/[-\d.\s]+/g, ''))).size).toBe(6)
    // the red plate's waves run under its whole face
    expect(b.cardSVG(4)).toContain('<use href="#wv4"')
  })

  test('a window stands inside the square a nine-picture post shows and clear of the fields’ rules', () => {
    const lowRank = { ranksAll: { tokens: rank(31, 35) } }
    for (const over of [{}, lowRank]) {
      const b = createBuilders(makeReport(over))
      b.CARDS.forEach((_, i) => {
        const svg = b.cardSVG(i)
        const d = windowOf(svg)
        if (!d) return
        const [top, bottom] = rows(d)
        expect(top).toBeGreaterThanOrEqual(200)
        expect(bottom).toBeLessThanOrEqual(1240)
        for (const rule of rules(svg)) {
          expect(rule < top - 20 || rule > bottom + 20).toBe(true)
        }
      })
    }
  })

  test('an ordinary year draws every picture with whole numbers in it', () => {
    for (const svg of pictures()) expect(svg).not.toMatch(broken)
  })

  test('a year of one call draws too, and its plates leave out what says nothing', () => {
    const day = { date: '2026-12-30', requests: 1, tokens: 12 }
    const over = {
      requests: 1,
      tokens: 12,
      promptTokens: 10,
      completionTokens: 2,
      cacheTokens: 0,
      activeDays: 1,
      streak: 1,
      since: day.date,
      daily: [day],
      busiestDay: day,
      hours: Array.from({ length: 24 }, (_, h) => (h === 15 ? 1 : 0)),
      peakHour: 15,
      nightShare: 0,
      weekendShare: 0,
      latestCall: { time: '15:02', date: day.date, model: 'gpt-5.5' },
      lateNights: 0,
      models: [],
      mainModel: null,
      money: { spentCny: 0, officialCny: 0, savedCny: 0 },
      title: null,
    }
    for (const svg of pictures(over)) expect(svg).not.toMatch(broken)
    // no 活跃 1 天, 连续 1 天, 凌晨 0%, 熬夜 0 晚
    expect(fields(card('总调用', over))).toEqual(['首次', '高峰', '模型'])
    expect(fields(card('最晚一次', over))).toEqual(['模型', '高峰'])
    // paid nothing: the price is the saving, so the plate does not say it twice
    expect(fields(card('全年省下', over))).toEqual(['Token', '调用', '模型'])
    expect(fields(card('全年 Token', over))).toEqual(['输入', '输出'])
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
      activeDays: 365,
      requests: 13_456_789,
      tokens: 1_460_000_000_000,
      daily,
    }
    for (const svg of pictures(over)) expect(svg).not.toMatch(broken)
    const total = card('总调用', over)
    expect(total.hero).toBe('13,456,789')
    expect(total.svg).not.toContain('font-size="200"')
    expect(card('总调用').svg).toContain('font-size="200"')
    expect(card('全年 Token', over).text).toMatch(
      /^全年 Token，1\.46 万亿，1,460,000,000,000，/
    )
  })

  test('a card is read out with its numbers and its fields', () => {
    expect(card('总调用').text).toBe(
      '总调用，2,400 次，日均 80 次，活跃 30天，连续 30天，11.20 最忙 180次'
    )
  })

  test('the number is struck with a lip of light on the dark plates, and plainly on silver and gold', () => {
    const b = createBuilders(makeReport())
    const lipped = (i: number) =>
      new RegExp(`<g filter="url\\(#eng${i}\\)"><text[^>]*>No\\.<`).test(
        b.cardSVG(i)
      )
    expect([0, 1, 2, 3, 4, 5, 6].map(lipped)).toEqual([
      true,
      true,
      true,
      true,
      true,
      false,
      false,
    ])
  })

  test('every plate says whose it is and carries the account’s number struck in four figures', () => {
    const b = createBuilders(makeReport({ name: '测试小熊', userNumber: 12 }))
    for (let i = 0; i < 7; i++) {
      const said = words(b.cardSVG(i))
      expect(said).toContain('测试小熊')
      expect(said).toContain('No.0012')
      expect(said).toContain(`0${i + 1}/07`)
    }
  })

  test('the words stand over the emblem on four of the dark plates', () => {
    const b = createBuilders(makeReport())
    // in a nine-picture post these are the four beside and above the gold plate
    expect(b.CARDS.map((c) => !!c.flip)).toEqual([
      true,
      false,
      true,
      true,
      false,
      true,
      false,
    ])
  })

  test('an emblem and the mask of its light stand in the same place, at the same size', () => {
    for (const over of [{}, { ranksAll: { tokens: rank(31, 35) } }]) {
      const b = createBuilders(makeReport(over))
      b.CARDS.forEach((_, i) => {
        const stand = b.etchSVG(i).match(/<g (transform="[^"]+")>/)?.[1]
        expect(stand).toBeTruthy()
        expect(b.cardSVG(i)).toContain(`filter="url(#eng${i})" ${stand}>`)
      })
      // 总调用 stands where every emblem is drawn; 主力模型 lower and smaller, inside its window
      expect(b.etchSVG(1)).toContain('transform="translate(0 0) scale(1)"')
      expect(b.etchSVG(2)).toContain(
        'transform="translate(86.4 507.28) scale(0.84)"'
      )
    }
  })

  test('all but the maker’s and the owner’s lines sit inside the square a nine-picture post shows', () => {
    // rows 180 to 1260 of the 1440; the lowest thing in it is the band's bottom rule
    const b = createBuilders(makeReport())
    for (let i = 0; i < 7; i++) {
      // 全年 Token sets its fields in a column, with no band
      expect(rules(b.cardSVG(i))).toHaveLength(i === 0 ? 0 : 2)
      for (const rule of rules(b.cardSVG(i))) {
        expect(rule).toBeGreaterThan(180)
        expect(rule).toBeLessThan(1260)
      }
    }
    const upright = b.cardSVG(1)
    expect(upright).toContain('<path d="M84 1098L996 1098"')
    expect(upright).toContain('<path d="M84 1226L996 1226"')
  })

  test('the figures of one band are of one size', () => {
    const svg = card('年度称号', {
      title: { id: 'sprinter', name: '冲刺手' },
      busiestDay: { date: '2026-11-20', requests: 123_456_789_012, tokens: 1 },
    }).svg
    const band = svg.slice(svg.indexOf('M84 1098L996 1098'))
    const sizes = [
      ...band.matchAll(/font-weight="600" font-size="(\d+)">[\d,]+<\/tspan>/g),
    ].map((m) => m[1])
    expect(sizes.length).toBeGreaterThan(1)
    expect(new Set(sizes).size).toBe(1)
    expect(+sizes[0]).toBeLessThan(58)
  })
})

describe('the 全年 Token plate', () => {
  test('rounds a large count in its headline and writes it in full beside the name', () => {
    const c = card('全年 Token', {
      tokens: 5_307_948_646,
      promptTokens: 5_286_716_851,
      completionTokens: 21_231_795,
      cacheTokens: 4_969_513_840,
    })
    expect(c.text).toBe(
      '全年 Token，53.08 亿，5,307,948,646，输入 52.87亿，输出 2,123万，缓存命中 94%'
    )
  })

  test('writes a count under ten million in full, once', () => {
    const c = card('全年 Token', {
      tokens: 754_698,
      promptTokens: 724_510,
      completionTokens: 30_188,
      cacheTokens: 0,
    })
    expect(c.text).toBe('全年 Token，754,698，输入 724,510，输出 30,188')
  })
})

describe('the 全年 Token plate’s fields', () => {
  const column = (svg: string) =>
    [
      ...svg.matchAll(
        /<text x="84" y="([\d.]+)" fill="[^"]+"><tspan font-family="[^"]+" font-weight="600" font-size="(\d+)">([^<]+)</g
      ),
    ].map((m) => ({ y: +m[1], size: +m[2], v: m[3] }))

  test('stand one under another beside the dial, inside the square a post shows', () => {
    const c = card('全年 Token')
    expect(fields(c)).toEqual(['输入', '输出', '缓存命中'])
    const col = column(c.svg)
    expect(col).toHaveLength(3)
    expect(col[0].y).toBeGreaterThan(642)
    expect(col[2].y).toBeLessThan(1240)
    expect(col[1].y - col[0].y).toBe(196)
    expect(col[2].y - col[1].y).toBe(196)
    // the dial stands to the right of them, in a slot that runs out under the frame
    expect(windowOf(c.svg)).toMatch(/^M1160 /)
    expect(c.svg).toContain('scale(1.1)')
  })

  test('are of one size, and a long figure sets all three smaller', () => {
    const short = column(
      card('全年 Token', {
        tokens: 1_500,
        promptTokens: 1_200,
        completionTokens: 300,
        cacheTokens: 600,
      }).svg
    )
    expect(short.map((x) => x.size)).toEqual([58, 58, 58])
    const long = column(
      card('全年 Token', {
        tokens: 271_562_507,
        promptTokens: 268_303_757,
        completionTokens: 3_258_750,
      }).svg
    )
    expect(long.map((x) => x.v)).toContain('3,258,750')
    expect(new Set(long.map((x) => x.size)).size).toBe(1)
    expect(long[0].size).toBeLessThan(short[0].size)
  })
})

describe('a report without the parts of its tokens', () => {
  test('says the sum alone, never 输入 0', () => {
    const c = card('全年 Token', {
      promptTokens: undefined,
      completionTokens: undefined,
      cacheTokens: undefined,
    })
    expect(c.text).toBe('全年 Token，5,100,000')
  })
})

describe('a call the report names in part', () => {
  test('a latest call with no day or no such time is left out, and the plate shows the night’s share', () => {
    for (const latestCall of [
      { time: '28:90', date: '', model: 'gpt-5.5' },
      { time: '03:41', date: '', model: 'gpt-5.5' },
      { time: '03:41', date: '2026-13-01', model: 'gpt-5.5' },
      { time: '03:41', date: '2026-02-30', model: 'gpt-5.5' },
    ]) {
      const b = createBuilders(makeReport({ latestCall }))
      expect(b.CARDS[3].name).toBe('夜猫指数')
      for (const i of b.ORDER) expect(b.cardSVG(i)).not.toMatch(broken)
    }
  })

  test('a first call with no day leaves the cover its other fields', () => {
    const b = createBuilders(
      makeReport({
        firstRequest: { time: '21:08', model: 'gpt-5.5' } as never,
      })
    )
    expect(words(b.coverSVG())).toContain('首次')
    expect(words(b.coverSVG())).not.toContain('首次调用')
    expect(b.coverSVG()).not.toMatch(broken)
  })

  test('a first call with no model leaves that field out', () => {
    const b = createBuilders(
      makeReport({
        firstRequest: { time: '21:08', date: '2026-10-20' } as never,
      })
    )
    expect(words(b.coverSVG())).toContain('首次调用')
    expect(words(b.coverSVG())).not.toContain('模型')
    expect(b.coverSVG()).not.toMatch(broken)
  })
})

describe('the 最晚一次 plate', () => {
  test('its headline is the clock time of the latest call, with the day and the model', () => {
    expect(card('最晚一次').text).toBe(
      '最晚一次，03:41，11 月 14 日 周六，凌晨 12%，熬夜 9晚，模型 gpt-5.5'
    )
  })

  test('the gold hand stands at that time on the 24-hour dial', () => {
    // 03:41 is 221 minutes of 1440 round a dial about (540, 508); the needle ends 6 inside the hours' ring at 242
    const svg = card('最晚一次').svg
    const a = (221 / 1440) * 2 * Math.PI
    const tip = [540 + 236 * Math.sin(a), 508 - 236 * Math.cos(a)]
    const needle =
      svg.match(
        /<path d="M[\d. ]+L([\d.]+) ([\d.]+)L([\d.]+) ([\d.]+)L[\d. ]+Z" fill="url\(#foil\)"\/>/
      ) ?? []
    expect(needle).toHaveLength(5)
    expect((+needle[1] + +needle[3]) / 2).toBeCloseTo(tip[0], 0)
    expect((+needle[2] + +needle[4]) / 2).toBeCloseTo(tip[1], 0)
  })

  test('the clock stands between the time and the fields, which close the plate', () => {
    for (const c of [
      card('最晚一次'),
      card('夜猫指数', { latestCall: undefined }),
    ]) {
      expect(rules(c.svg)).toEqual([1098, 1226])
      const [top, bottom] = rows(windowOf(c.svg) ?? '')
      // under the headline's baseline at 438, over the band
      expect(top).toBeGreaterThan(438 + 20)
      expect(bottom).toBeLessThan(1098 - 20)
    }
  })

  test('a report built before the latest call was counted shows the night’s share', () => {
    const b = createBuilders(
      makeReport({ latestCall: undefined, lateNights: undefined })
    )
    expect(b.CARDS[3].name).toBe('夜猫指数')
    expect(b.cardText(3)).toBe(
      '夜猫指数，12% 在凌晨，高峰 22:00，周末 30%，活跃 30天'
    )
    expect(b.cardSVG(3)).not.toMatch(broken)
  })
})

describe('the 全年省下 plate', () => {
  const money = (spentCny: number, officialCny: number) => ({
    money: { spentCny, officialCny, savedCny: officialCny - spentCny },
  })

  test('a large saving is in whole yuan, a small one keeps its cents', () => {
    expect(card('全年省下', money(48, 2962.4)).hero).toBe('2,914')
    expect(card('全年省下', money(0.5, 0.92)).hero).toBe('0.42')
  })

  test('the yuan sign is set smaller than the figures and read out with them', () => {
    const saved = card('全年省下', money(48, 2962.4))
    expect(saved.text).toBe(
      '全年省下（估算），¥2,914，Token 5,100,000，官方价 ¥2,962，实付 ¥48'
    )
    expect(saved.svg).toMatch(
      /font-size="120" letter-spacing="0" dy="-[\d.]+">¥<\/tspan>/
    )
  })

  test('the price less the payment is the saving, in the figures as the plate writes them', () => {
    // Codex: ¥100 less ¥99.60 beside a saving of ¥0.80
    expect(card('全年省下', money(99.6, 100.4)).text).toBe(
      '全年省下（估算），¥0.80，Token 5,100,000，官方价 ¥100.40，实付 ¥99.60'
    )
    expect(
      card('全年省下', {
        money: { spentCny: 50.4, officialCny: 200.6, savedCny: 150.2 },
      }).text
    ).toBe('全年省下（估算），¥150，Token 5,100,000，官方价 ¥200，实付 ¥50')
    // nothing saved: the price stands as the report gives it
    expect(
      card('全年省下', {
        money: { spentCny: 120, officialCny: 80, savedCny: 0 },
      }).text
    ).toBe('全年省下（估算），¥0，Token 5,100,000，官方价 ¥80.00，实付 ¥120.00')
  })

  test('says on the card, on the picture of all seven and when read out that the saving is an estimate', () => {
    const b = createBuilders(makeReport())
    const i = b.CARDS.findIndex((c) => c.name === '全年省下')
    expect(b.cardSVG(i)).toMatch(/>全年省下<tspan [^>]+>估算<\/tspan>/)
    expect(b.posterSVG()).toMatch(/>全年省下<tspan [^>]+>估算<\/tspan>/)
    expect(b.cardText(i)).toMatch(/^全年省下（估算），¥/)
  })

  test('a year with no priced use says ¥0 and draws', () => {
    const none = card('全年省下', money(0, 0))
    expect(none.text).toBe(
      '全年省下（估算），¥0，Token 5,100,000，调用 2,400次，模型 2个'
    )
    expect(none.svg).not.toMatch(broken)
  })

  test('its coin reads 小熊通宝 round a square hole', () => {
    const b = createBuilders(makeReport())
    const emblem = words(b.etchSVG(4))
    expect(emblem).toBe('小熊通宝')
  })

  test('the hole has a dark floor on the face and stays open in the mask of the light', () => {
    const b = createBuilders(makeReport())
    const floor =
      /<path d="M[\d.]+ [\d.]+h[\d.]+v[\d.]+h-[\d.]+Z" fill="([^"]+)"\/>/
    expect(b.cardSVG(4).match(floor)?.[1]).toBe('#1E0406')
    expect(b.etchSVG(4)).not.toMatch(floor)
    expect(b.etchSVG(4)).toContain('fill-rule="evenodd"')
  })

  test('the mask of the light cuts the legend out of the coin, so the light leaves it dark', () => {
    const mask = createBuilders(makeReport()).etchSVG(4)
    const cut = mask.match(/<mask id="legend"[^>]*>(.*?)<\/mask>/s)?.[1] ?? ''
    expect(words(cut)).toBe('小熊通宝')
    expect(cut.match(/<text [^>]*fill="#000"/g)).toHaveLength(4)
    expect(mask.replace(/<mask.*?<\/mask>/s, '')).not.toContain('<text')
    expect(mask).toMatch(/<path fill-rule="evenodd"[^>]* mask="url\(#legend\)"/)
    expect(createBuilders(makeReport()).cardSVG(4)).not.toContain('<mask')
  })
})

describe('the 年度排名 plate', () => {
  test('counts every account that called when the report has that place', () => {
    const all = card('年度排名', { ranksAll: { tokens: rank(9, 134) } })
    expect(all.hero).toBe('9')
    expect(all.aside).toBe('共 134 位')
    expect(all.text).toMatch(/^年度排名（Token 用量），第 9 名，共 134 位，/)
  })

  test('in the lower half draws a dot an account, the account’s own in gold, under a pediment', () => {
    const b = createBuilders(makeReport({ ranksAll: { tokens: rank(25, 40) } }))
    const i = b.CARDS.findIndex((c) => c.name === '年度排名')
    const emblem = b.etchSVG(i)
    // 39 others, and the account's own dot with the ring that sets it apart
    expect(emblem.match(/<circle/g)).toHaveLength(41)
    // the 24 ahead of it are solid, the 15 behind it are rings
    expect(emblem.match(/<circle [^>]*fill="none"/g)).toHaveLength(15)
    const svg = b.cardSVG(i)
    expect(svg).toMatch(/<circle [^>]*fill="url\(#foil\)"/)
    // the headline says the place, and the window is the three-cornered one
    expect(words(svg)).toContain('第25名')
    expect(windowOf(svg)).toContain('Q')
  })

  test('in the upper half the place itself is the emblem, as large as the plate takes it, and no headline repeats it', () => {
    const one = card('年度排名', { ranksAll: { tokens: rank(2, 35) } })
    expect(one.svg).toContain('font-size="560" fill="#1D2026">2</text>')
    expect(words(one.svg).match(/共 35 位/g)).toHaveLength(1)
    expect(words(one.svg)).not.toContain('第2名')
    expect(rules(one.svg)).toEqual([300, 428])
    expect(one.svg).not.toMatch(/<circle [^>]*fill="url\(#foil\)"/)
    // read out as before
    expect(one.text).toMatch(/^年度排名（Token 用量），第 2 名，共 35 位，/)
    // two figures are set smaller; the half way place is still the upper half
    const two = card('年度排名', { ranksAll: { tokens: rank(17, 35) } })
    expect(two.svg).toContain('font-size="360" fill="#1D2026">17</text>')
    const low = card('年度排名', { ranksAll: { tokens: rank(18, 35) } })
    expect(low.svg).not.toContain('font-size="360"')
    expect(words(low.svg)).toContain('第18名')
  })

  test('the light runs round the window of a place worn large, not over its figures', () => {
    const b = createBuilders(makeReport({ ranksAll: { tokens: rank(2, 35) } }))
    const i = b.CARDS.findIndex((c) => c.name === '年度排名')
    const mask = b.etchSVG(i)
    expect(words(mask)).toBe('')
    expect(mask).not.toContain('<text')
    // the rim is the window's own outline, moved with the emblem as the face's window is
    const rim = mask.match(/<path d="([^"]+)" fill="none" stroke="#fff"/)?.[1]
    const down = Number(
      mask.match(/<g transform="translate\(0 ([\d.-]+)\)/)?.[1]
    )
    expect(rows(rim ?? '').map((y) => y + down)).toEqual(
      rows(windowOf(b.cardSVG(i)) ?? '')
    )
  })

  test('a place of four figures keeps the pyramid: it would not fit the window', () => {
    const fits = card('年度排名', { ranksAll: { tokens: rank(999, 2000) } })
    expect(fits.svg).toContain('font-size="240" fill="#1D2026">999</text>')
    const b = createBuilders(
      makeReport({ ranksAll: { tokens: rank(1000, 2000) } })
    )
    const i = b.CARDS.findIndex((c) => c.name === '年度排名')
    expect(b.CARDS[i].great).toBeUndefined()
    expect(b.cardSVG(i)).not.toContain('font-size="240"')
    expect(words(b.cardSVG(i))).toContain('第1000名')
    expect(windowOf(b.cardSVG(i))).toContain('Q')
    expect(b.posterSVG()).not.toMatch(broken)
    expect(words(b.posterSVG())).toContain('第1000名')
  })

  test('the first and the last place both draw', () => {
    for (const place of [1, 2000]) {
      const svg = card('年度排名', {
        ranksAll: { tokens: rank(place, 2000) },
      }).svg
      expect(svg).not.toMatch(broken)
    }
  })

  test('its fields are the account’s share of the site and its better places, never a place in the lower half', () => {
    const c = card('年度排名', {
      site: { share: 0.28 },
      ranksAll: {
        tokens: rank(2, 35),
        requests: rank(3, 35),
        activeDays: rank(30, 35),
        streak: rank(4, 35),
        models: rank(20, 35),
        nightShare: rank(1, 35, 0),
      },
    })
    expect(
      c.cells.map((x) => `${x.k} ${x.pre ?? ''}${x.v}${x.u ?? ''}`)
    ).toEqual(['占全站 28%', '调用 第3名', '连续 第4名'])
    const low = card('年度排名', {
      site: { share: 0.001 },
      ranksAll: { tokens: rank(31, 35), requests: rank(28, 35) },
    })
    expect(fields(low)).toEqual(['用户', '首次', '模型'])
  })
})

describe('the 总调用 plate', () => {
  test('a day without a call is a dark socket in the window’s floor', () => {
    const quiet = card('总调用', {
      daily: [{ date: '2026-12-24', requests: 9, tokens: 100 }],
      activeDays: 1,
    })
    const sockets = quiet.svg.match(
      /<circle [^>]*fill="#03130E" fill-opacity=".7"/g
    )
    expect(sockets?.length).toBeGreaterThan(50)
    // the mask of the light keeps the pilot holes
    const b = createBuilders(makeReport())
    expect(b.etchSVG(1)).not.toContain('fill-opacity=".7"')
  })
})

describe('the 主力模型 plate', () => {
  const model = (name: string) => {
    const main = { name, family: 'x', tokens: 9, days: 3 }
    return card('主力模型', { models: [main], mainModel: main })
  }

  test('a model’s name is set as its id writes it, on one line when it is short', () => {
    expect(words(model('gpt-5.5').svg)).toContain('gpt-5.5')
    expect(model('gpt-5.5').svg).toMatch(
      />gpt<tspan [^>]+>-<\/tspan>5\.5<\/text>/
    )
  })

  /** The maker's mark before the headline: its path, where it stands, its size, and where the name starts */
  const mark = (svg: string) => {
    const m = svg.match(
      /<path d="([^"]+)" fill-rule="evenodd" fill="([^"]+)" transform="translate\(([\d.]+) ([\d.]+)\) scale\(([\d.]+)\)"\/>(<text x="([\d.-]+)" y="([\d.]+)"[^>]* fill="([^"]+)")/
    )
    return (
      m && {
        d: m[1],
        fill: m[2],
        x: +m[3],
        y: +m[4],
        size: +m[5] * 24,
        nameX: +m[7],
        nameY: +m[8],
        nameFill: m[9],
      }
    )
  }

  test('a model whose maker is known wears the maker’s mark before its name, in the name’s colour', () => {
    const makers = {
      openai: [
        'gpt-5.5',
        'GPT-6.2-sol',
        'chatgpt-5o-latest',
        'codex-mini',
        'o3',
      ],
      claude: [
        'claude-opus-4-8',
        'bear-opus-4-8',
        'bear-sonnet-5',
        'bear-haiku-5',
        'opus-4.8',
      ],
      gemini: ['gemini-3-pro-preview'],
      deepseek: ['deepseek-chat'],
      zhipu: ['glm-5'],
    }
    const paths = new Set<string>()
    for (const names of Object.values(makers)) {
      const drawn = names.map((name) => mark(model(name).svg))
      for (const m of drawn) {
        expect(m).not.toBeNull()
        if (!m) continue
        expect(m.d).toBe(drawn[0]?.d)
        expect(m.fill).toBe(m.nameFill)
        // it stands on the left margin, and the name starts clear of it
        expect(m.x).toBe(84)
        expect(m.size).toBeGreaterThanOrEqual(64)
        expect(m.size).toBeLessThanOrEqual(108)
        expect(m.nameX).toBeGreaterThan(m.x + m.size + 8)
        expect(m.y).toBeLessThan(m.nameY)
      }
      paths.add(drawn[0]?.d ?? '')
    }
    // five makers, five different marks
    expect(paths.size).toBe(5)
    // beside a short name it stands on the name's own line, not below its baseline
    const short = mark(model('gpt-5.5').svg)
    expect((short?.y ?? 0) + (short?.size ?? 0)).toBeLessThanOrEqual(
      short?.nameY ?? 0
    )
  })

  test('a model of any other maker has no mark, and its name starts on the margin as before', () => {
    for (const name of [
      'qwen-max-latest',
      'grok-5',
      'omni-moderation',
      'kimi-k3',
      'bear-draw',
      '',
    ]) {
      const svg = model(name).svg
      expect(mark(svg)).toBeNull()
      expect(svg).not.toContain('fill-rule="evenodd"')
    }
  })

  test('a long name beside its mark is set smaller or on two lines, and starts after the mark on each', () => {
    for (const name of [
      'claude-opus-4-8-20261101-thinking',
      'gemini-3-pro-preview-image-generation',
      'deepseek-reasoner-v4-long-context-preview-2026',
    ]) {
      const svg = model(name).svg
      const m = mark(svg)
      expect(m).not.toBeNull()
      if (!m) continue
      const head = svg.slice(svg.indexOf('fill-rule="evenodd"'))
      const lines = [
        ...head.matchAll(/<text x="([\d.-]+)" y="([\d.]+)"[^>]*>/g),
      ].slice(0, 2)
      // two lines: the mark is as tall as both, and both start after it
      expect(lines[1][1]).toBe(lines[0][1])
      expect(+lines[1][2]).toBeGreaterThan(+lines[0][2])
      expect(+lines[0][1]).toBeGreaterThan(m.x + m.size + 8)
      expect(m.y).toBeLessThan(+lines[0][2])
      expect(m.y + m.size).toBeGreaterThan(+lines[0][2])
      expect(svg).not.toMatch(broken)
    }
  })

  test('the small plate of the picture of all seven wears the same mark', () => {
    const main = { name: 'gpt-5.5', family: 'x', tokens: 9, days: 3 }
    const b = createBuilders(makeReport({ models: [main], mainModel: main }))
    const own = mark(b.cardSVG(2))
    expect(own).not.toBeNull()
    expect(b.posterSVG()).toContain(`<path d="${own?.d}" fill-rule="evenodd"`)
  })

  test('the main model’s share of the tokens is its count of the hundred marks, and stands in figures in the ring', () => {
    const models = [
      { name: 'a', family: 'x', tokens: 62, days: 3 },
      { name: 'b', family: 'x', tokens: 30, days: 3 },
      { name: 'c', family: 'x', tokens: 8, days: 3 },
    ]
    const b = createBuilders(
      makeReport({ models, mainModel: models[0], tokens: 100 })
    )
    const emblem = b.cardSVG(2)
    expect(
      emblem.match(/stroke="url\(#foil\)" stroke-width="8"/g)
    ).toHaveLength(62)
    expect(
      emblem.match(/L[\d. ]+" stroke="#EFEBE0" stroke-width="4"/g)
    ).toHaveLength(38)
    expect(emblem).toMatch(/font-size="112" letter-spacing="-2">62<\/tspan>/)
    // Codex: a model with a tenth of the calls and most of the tokens read as 87% of the calls
    expect(words(emblem)).toContain('占 Token')
    expect(words(b.posterSVG())).toContain('占 Token')
    // the second and third models are fields, each under its own name
    // and the card read out says the share the ring shows
    expect(b.cardText(2)).toBe(
      '主力模型，a，占 Token 62%，用了 3 天，b 30%，c 8%，模型 3个'
    )
  })

  test('the shares the fields say are the marks the ring draws, and a model under a hundredth has no field', () => {
    const split = (...tokens: number[]) => {
      const models = tokens.map((n, k) => ({
        name: 'abc'[k],
        family: 'x',
        tokens: n,
        days: 3,
      }))
      return createBuilders(
        makeReport({
          models,
          mainModel: models[0],
          tokens: tokens.reduce((sum, n) => sum + n, 0),
        })
      )
    }
    // 50.5 and 49.5 hundredths: 51 marks and 49, never 51% beside 50%
    const even = split(101, 99)
    expect(even.cardText(2)).toBe(
      '主力模型，a，占 Token 51%，用了 3 天，b 49%，模型 2个，Token 101'
    )
    expect(
      even.cardSVG(2).match(/stroke="url\(#foil\)" stroke-width="8"/g)
    ).toHaveLength(51)
    expect(split(99_999, 1).cardText(2)).toBe(
      '主力模型，a，占 Token 100%，用了 3 天，模型 2个，Token 99,999'
    )
  })

  test('an account of one model shows that model’s own counts, and its days once', () => {
    const main = {
      name: 'a',
      family: 'x',
      requests: 40,
      tokens: 9000,
      days: 3,
    }
    const b = createBuilders(
      makeReport({ models: [main], mainModel: main, tokens: 9000 })
    )
    expect(b.cardText(2)).toBe(
      '主力模型，a，占 Token 100%，用了 3 天，模型 1个，调用 40次，Token 9,000'
    )
  })

  test('a year without tokens draws the ring with no share in it', () => {
    const main = { name: 'a', family: 'image', tokens: 0, days: 1 }
    const b = createBuilders(
      makeReport({ models: [main], mainModel: main, tokens: 0 })
    )
    expect(b.cardSVG(2)).not.toMatch(/font-size="112"/)
    expect(b.cardSVG(2)).not.toMatch(broken)
    expect(b.cardText(2)).toBe('主力模型，a，模型 1个')
  })

  test('a long name breaks once, after a hyphen, into two lines of like length', () => {
    const said = words(model('claude-opus-5-5-20261101-thinking').svg)
    expect(said).toContain('claude-opus-5-5-20261101-thinking')
    const svg = model('claude-opus-5-5-20261101-thinking').svg
    expect(svg.match(/font-size="\d+" fill="#F5F2E9">claude/g)).toHaveLength(1)
    expect(svg).toMatch(/fill="#F5F2E9">20261101<tspan/)
  })

  test('a name is written as text, never as markup', () => {
    expect(model('a<b>&"c').svg).toContain('a&lt;b&gt;&amp;&quot;c')
  })
})

describe('the 年度称号 plate', () => {
  test('says the title and the account’s own figures that earned it, never a place', () => {
    const title = card('年度称号', {
      title: { id: 'nightShift', name: '守夜人' },
      hours: Array.from({ length: 24 }, (_, h) => (h < 5 ? 120 : 60)),
      ranksAll: { tokens: rank(5, 40), nightShare: rank(7, 40) },
    })
    expect(title.hero).toBe('守夜人')
    expect(title.text).toBe(
      '年度称号，守夜人，第 12 号用户，凌晨 600次，熬夜 9晚，最晚 03:41'
    )
    expect(card('年度称号').text).toBe(
      '年度称号，老熟客，第 12 号用户，连续 30天，活跃 30天，日均 80次'
    )
  })

  test('a title won on an account’s only day still says that day’s calls', () => {
    const day = { date: '2026-12-23', requests: 500, tokens: 9000 }
    const sprint = card('年度称号', {
      title: { id: 'sprinter', name: '冲刺手' },
      activeDays: 1,
      requests: 500,
      daily: [day],
      busiestDay: day,
    })
    expect(sprint.text).toBe(
      '年度称号，冲刺手，第 12 号用户，12.23 最忙 500次，调用 500次'
    )
  })

  test('an account with no title is 小熊伙伴', () => {
    const none = card('年度称号', { title: null })
    expect(none.hero).toBe('小熊伙伴')
    expect(fields(none)).toEqual(['首次', '调用', '模型'])
  })

  test('its Dipper is turned about the pole star to the hour of the latest call', () => {
    const at = (time: string) =>
      createBuilders(
        makeReport({ latestCall: { time, date: '2026-11-14', model: 'm' } })
      ).etchSVG(6)
    expect(at('03:41')).not.toBe(at('15:41'))
    // the pole star stays in the middle of the dial
    for (const svg of [at('03:41'), at('15:41')]) {
      expect(svg).toMatch(/<path d="M540 444\.64L/)
    }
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
    expect(poster).toContain('>api.little-bear.app</text>')
    // whose year it is stands against the picture's right edge: the name, the brand and the
    // address end there (a plate's own words end at its margin, 996 on its own drawing)
    const edge = 1080 - 48
    const ends = [
      ...poster.matchAll(/<text x="([\d.]+)"[^>]*text-anchor="end"[^>]*>/g),
    ]
      .map((m) => +m[1])
      .filter((x) => x >= edge)
    expect(ends).toHaveLength(3)
    expect(Math.max(...ends)).toBeLessThanOrEqual(edge + 3)
  })

  test('the cover says the year, the account and how its year began; the closing plate the title and the site', () => {
    const b = createBuilders(makeReport({ name: '测试<小熊>' }))
    expect(b.coverSVG()).toContain('>2026</text>')
    expect(b.coverSVG()).toContain('>测试&lt;小熊&gt;</text>')
    expect(words(b.coverSVG())).toContain('首次调用11.01时间21:08模型gpt-5.5')
    expect(b.endSVG()).toContain('>老熟客</text>')
    expect(b.endSVG()).toContain('>api.little-bear.app</text>')
  })

  test('the closing plate lists the year in six lines, and a place only from the upper half', () => {
    const lines = (over: Parameters<typeof makeReport>[0]) =>
      [
        ...createBuilders(makeReport(over))
          .endSVG()
          .matchAll(/letter-spacing="4">([^<]+)<\/text>/g),
      ].map((m) => m[1])
    // the saving is an estimate on this picture too: it is posted alone
    expect(lines({})).toEqual([
      'Token',
      '调用',
      '活跃',
      '主力',
      '最晚',
      '估算省下',
    ])
    expect(lines({ activeDays: 1, latestCall: undefined })).toEqual([
      'Token',
      '调用',
      '主力',
      '估算省下',
      '排名',
      '模型',
    ])
    expect(
      lines({
        activeDays: 1,
        latestCall: undefined,
        ranksAll: { tokens: rank(31, 35) },
      })
    ).toEqual(['Token', '调用', '主力', '估算省下', '模型', '首次'])
  })

  test('a long account name is set smaller, then cut to the plate’s width with an ellipsis', () => {
    const b = createBuilders(makeReport({ name: 'x'.repeat(48) }))
    for (const svg of [b.coverSVG(), b.cardSVG(b.LEG), b.posterSVG()]) {
      expect(svg).toMatch(/>x{5,40}…<\/text>/)
      expect(svg).not.toContain('x'.repeat(48))
    }
  })
})
