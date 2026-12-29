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
/*
 * The 年度奖励 (pick one of three), ported from the approved prototype
 * (reward-b.html of 2026-12-29, the B 微光 look) with the same look, motion
 * and copy. What changed:
 * - the round comes from pay-bridge: the tier, the three offers, the one
 *   refresh, and the coin or the dice, all drawn and stored there before they
 *   show; the page draws nothing of its own;
 * - it runs inside `root` (the album's overlay), not in an iframe;
 * - the dock's buttons, 开店 and 去充值 are React's (glass): the scene says what
 *   shows through onUi() and leaves empty slots in the result panel.
 */

/* =====================================================================
   CONFIG. One array holds every augment of both tiers. Edit values in
   `p`; the card text (`lines`), card value and result panel all read
   from `p`. `{...}` in a line marks the part shown in full ivory.
   ===================================================================== */
const TIERS = {
  p: { mark: '彩色', odds: 1 / 3, oddsText: '1/3' },
  g: { mark: '金', odds: 2 / 3, oddsText: '2/3' },
}
const VALID_DAYS = 30
// Footer: before the tier is shown, during the offer (with the tier), and after the pick.
const FOOTER = VALID_DAYS + ' 天限时额度 · 每账号选一次'
const footOffer = (mark) => FOOTER + ' · 刷新仍为' + mark
const FOOT_DONE = '均为 ' + VALID_DAYS + ' 天限时额度'
const ZH_TIMES = ['', '一', '两', '三', '四', '五']
// A day as pay-bridge counts it, in 台北 time: unix seconds to M月D日
function taipeiDay(s) {
  const d = new Date((s + 8 * 3600) * 1000)
  return d.getUTCMonth() + 1 + '月' + d.getUTCDate() + '日'
}
// Under the slide: until when a pick can be made (the claim window ends at
// a midnight, so its last day is the day before) and that it is final
const pickHint = (endsAt) =>
  (endsAt ? taipeiDay(endsAt - 1) + '前选定 · ' : '') + '选定后不能更改'
// 对冲基金 with a smallest top-up that already reaches the cap: every top-up
// that takes it gets all of it, so the offer reads "满 ¥50 送 $500".
const hedgeFlat = (p) => p.min > 0 && p.min * p.mult >= p.cap
// The offer in one phrase; marked: with the card's {…} highlights
function hedgeOffer(p, marked) {
  const m = (s) => (marked ? `{${s}}` : s)
  if (hedgeFlat(p)) {
    return `单笔充值满 ${m(`¥${p.min}`)} 送 ${m(`$${p.cap}`)}`
  }
  const top = ` · 最多 ${m(`$${p.cap}`)}`
  return p.min > 0
    ? `单笔充值满 ${m(`¥${p.min}`)} 送 ${m(`${p.mult} 倍`)}${top}`
    : `下一笔充值送 ${m(`${p.mult} 倍`)}${top}`
}
export const POOL = [
  /* ---- Prismatic (彩色) ---- */
  {
    id: 'credit66',
    tier: 'p',
    name: '获得 66 刀',
    sub: '六六大顺',
    icon: 'coins',
    p: { credit: 66 },
    value: (p) => ({ main: '$' + p.credit }),
    lines: (p) => ['立刻到账 {$' + p.credit + '}'],
  },
  {
    id: 'hedge',
    tier: 'p',
    name: '对冲基金',
    sub: '杠杆拉满',
    icon: 'chart',
    // min: the smallest top-up, in yuan, that takes it (0: any does);
    // bonusDays: how long the top-up's bonus lasts when not VALID_DAYS.
    // pay-bridge's own numbers replace these through setHedgeTerms.
    p: { credit: 20, mult: 10, cap: 500, days: 14, min: 0, bonusDays: 0 },
    value: (p) =>
      hedgeFlat(p)
        ? { pre: '送', main: '$' + p.cap }
        : { pre: '送', main: '×' + p.mult },
    lines: (p) => [
      '立刻到账 {$' + p.credit + '}',
      p.days + ' 天内' + hedgeOffer(p, true),
      (p.bonusDays ? '加赠 {' + p.bonusDays + ' 天}有效 · ' : '') +
        '该笔充值不退款',
    ],
  },
  {
    id: 'egg',
    tier: 'p',
    name: '金蛋',
    sub: '约一个月 GPT Plus 用量',
    icon: 'egg',
    p: {
      feeds: 10,
      within: 30,
      prize: 350,
      feedSpend: 3,
      crack: 20,
      perFeed: 4,
    },
    value: (p) => ({ main: '$' + p.prize }),
    lines: (p) => [
      p.within + ' 天内喂满 ' + p.feeds + ' 天，孵出 {$' + p.prize + '}',
      '喂食日：当天用满 $' + p.feedSpend,
      '没喂满：{$' + p.crack + '} + 每个喂食日 {$' + p.perFeed + '}',
    ],
  },
  {
    id: 'lux',
    tier: 'p',
    name: '奢侈品订购',
    sub: '包裹分三次送达',
    icon: 'parcel',
    p: { each: 30, later: [7, 14] },
    value: (p) => ({ pre: '共', main: '$' + p.each * (1 + p.later.length) }),
    lines: (p) => [
      '立刻到账 {$' + p.each + '}',
      p.later.map((d) => d + ' 天后 {$' + p.each + '}').join(' · '),
    ],
  },
  {
    id: 'dice',
    tier: 'p',
    name: '意料之中的意外',
    sub: '命运早有安排',
    icon: 'dice',
    p: { dice: 4, per: 2, later: [7, 14] },
    // headline = expected total (a die averages 3.5); the cap is only in the detail line
    value: (p) => ({
      pre: '平均',
      main: '$' + p.dice * 3.5 * p.per * (1 + p.later.length),
    }),
    lines: (p) => [
      '立刻 · ' + p.later.map((d) => d + ' 天后').join(' · '),
      '各掷 {' + p.dice + ' 颗}骰子',
      '点数和 × {$' +
        p.per +
        '} · ' +
        ZH_TIMES[1 + p.later.length] +
        '次最高 $' +
        p.dice * 6 * p.per * (1 + p.later.length),
    ],
  },
  /* ---- Gold (金) ---- */
  {
    id: 'credit33',
    tier: 'g',
    name: '获得 33 刀',
    sub: '稳稳的',
    icon: 'coins',
    p: { credit: 33 },
    value: (p) => ({ main: '$' + p.credit }),
    lines: (p) => ['立刻到账 {$' + p.credit + '}'],
  },
  {
    id: 'dd',
    tier: 'g',
    name: 'DD街区',
    sub: '全场 1 折，只开两天',
    icon: 'shop',
    p: { hours: 48, cap: 44, openWithin: 14 },
    value: () => ({ main: '1 折' }),
    lines: (p) => [
      '开店后 {' + p.hours + ' 小时}全场 1 折',
      '照常扣费，结束返 90%',
      '最多返 {$' + p.cap + '} · ' + p.openWithin + ' 天内可开店',
    ],
  },
  {
    id: 'tree',
    tier: 'g',
    name: '摇钱树',
    sub: '浇水就长钱',
    icon: 'tree',
    p: { credit: 5, daily: 2, maxDays: 20, daySpend: '0.2' },
    value: (p) => ({
      pre: '最高',
      main: '$' + (p.credit + p.daily * p.maxDays),
    }),
    lines: (p) => [
      '立刻到账 {$' + p.credit + '}',
      '每个使用日 {+$' + p.daily + '}，最多 ' + p.maxDays + ' 天',
      '使用日：当天用满 $' + p.daySpend,
    ],
  },
  {
    id: 'bet',
    tier: 'g',
    name: '黄金赌约',
    sub: '怎么抛都不亏',
    icon: 'coin',
    p: { credit: 6, heads: 56, tails: 16 },
    value: (p) => ({ pre: '最高', main: '$' + (p.credit + p.heads) }),
    lines: (p) => [
      '立刻到账 {$' + p.credit + '}，再抛一次硬币',
      '正面 {+$' + p.heads + '} · 反面 {+$' + p.tails + '}',
    ],
  },
  {
    id: 'greed',
    tier: 'g',
    name: '贪财',
    sub: '细水长流',
    icon: 'pouch',
    p: { each: 7, every: 7, later: 4 },
    value: (p) => ({ pre: '共', main: '$' + p.each * (1 + p.later) }),
    lines: (p) => [
      '立刻到账 {$' + p.each + '}，之后每 ' + p.every + ' 天 {$' + p.each + '}',
      '共发 ' + (1 + p.later) + ' 次',
    ],
  },
]
const HEDGE = POOL.find((a) => a.id === 'hedge')
/**
 * 对冲基金's numbers as pay-bridge holds them ({mult, cap_usd, min_pay,
 * bonus_days, days}), for the offer card and the lines after the pick.
 * Without them the card keeps the numbers above.
 */
export function setHedgeTerms(terms) {
  if (!terms) return
  HEDGE.p = {
    ...HEDGE.p,
    mult: terms.mult,
    cap: terms.cap_usd,
    min: terms.min_pay || 0,
    days: terms.days || HEDGE.p.days,
    bonusDays: terms.bonus_days !== VALID_DAYS ? terms.bonus_days : 0,
  }
}
const OFFER_SIZE = 3
const FREE_REFRESHES = 1

/* ===== seeded RNG ===== */
function mulberry32(a) {
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
/* ===== the round, as pay-bridge stores it =====
   Nothing is drawn here: the tier, the offers, the refresh and the coin or
   dice of the pick all come in a round from the server. */
function createGame(round) {
  const byId = {}
  POOL.forEach((a) => {
    byId[a.id] = a
  })
  const s = {
    tier: round.tier,
    phase: 'offer',
    offer: [...round.offer],
    refreshesLeft: round.refreshes_left,
    selected: -1,
    chosen: null,
    coin: null,
    dice: null,
    paid: null,
  }
  return {
    byId,
    tier: round.tier,
    get state() {
      return s
    },
    canRefresh() {
      return s.phase === 'offer' && s.refreshesLeft > 0
    },
    // The answer to a refresh: the three new offers, no refresh left.
    apply(r) {
      s.offer = [...r.offer]
      s.refreshesLeft = r.refreshes_left
      s.selected = -1
    },
    select(i) {
      if (s.phase !== 'offer' || i < -1 || i >= s.offer.length) {
        return false
      }
      s.selected = i
      return true
    },
    // The answer to this pick: the stored three stand, the pick in its slot.
    take(r) {
      s.phase = 'result'
      s.chosen = r.picked
      s.coin = r.coin
      s.dice = r.dice
      s.paid = r.paid
      s.refreshesLeft = r.refreshes_left
      s.offer = [...r.offer]
      s.selected = s.offer.indexOf(r.picked)
      if (s.selected < 0) {
        s.offer[0] = r.picked
        s.selected = 0
      }
      return s.chosen
    },
    finish() {
      if (s.phase !== 'result') {
        return false
      }
      s.phase = 'done'
      return true
    },
    // Show an augment that was already claimed: no draw, no refresh.
    restore(r) {
      if (!byId[r.picked]) {
        return false
      }
      s.offer = [r.picked]
      s.selected = 0
      s.chosen = r.picked
      s.phase = 'done'
      s.refreshesLeft = 0
      s.coin = r.coin
      s.dice = r.dice
      s.paid = r.paid
      return true
    },
  }
}

/* ===================================================================== */
/* ===== art ===== */

const LOGO_INNER =
  '<path d="M0 11.95H3V4.5H4.5V3H7.5V4.5H9V6H15V4.5H16.5V3H19.5V4.5H21V11.95H24V15.05H21V18.08H19.5V21H16.5V18.08H7.5V21H4.5V18.08H3V15.05H0Z" fill="#D97757"/><path d="M4.5 4.5H7.5V6H4.5ZM16.5 4.5H19.5V6H16.5Z" fill="#EFA585"/><path d="M9.75 11.95H14.25V15.05H9.75Z" fill="#FBE9DA"/><path d="M6 9.1H7.488V11.95H6ZM10.875 11.95H13.125V13.3H10.875ZM16.51 9.1H18V11.95H16.51Z" fill="#1F1A17"/>'
const LOGO =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true">' +
  LOGO_INNER +
  '</svg>'
// OpenAI mark, official shape (lobehub icons, 24-unit viewBox).
const OPENAI_D =
  'M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z'

const GOLD = {
  H: '#FFF6DA',
  Y: '#FFDC8E',
  G: '#F3B650',
  D: '#C7812F',
  B: '#8A5323',
}
const LEAF = { H: '#DDFBEA', L: '#9BE8C0', M: '#4CC48F', S: '#25875F' }
const TERRA = {
  H: '#F3E8FF',
  Y: '#C9B6FF',
  G: '#9B7FE0',
  D: '#6B52B8',
  B: '#463283',
}

// Pixel painter on an n-unit grid; emits one <path> per colour, merged by row runs.
function pix(draw, n) {
  n = n || 24
  const grid = Array.from({ length: n * n }, () => null)
  const P = {
    px(x, y, c) {
      x |= 0
      y |= 0
      if (c && x >= 0 && y >= 0 && x < n && y < n) {
        grid[y * n + x] = c
      }
    },
    rect(x, y, w, h, c) {
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) P.px(x + i, y + j, c)
      }
    },
    each(fn) {
      for (let y = 0; y < n; y++) {
        for (let x = 0; x < n; x++) fn(x, y)
      }
    },
    disc(cx, cy, r, c) {
      P.each((x, y) => {
        const dx = (x + 0.5 - cx) / r,
          dy = (y + 0.5 - cy) / r,
          d = Math.hypot(dx, dy)
        if (d <= 1) {
          P.px(x, y, typeof c === 'function' ? c(dx, dy, d, x, y) : c)
        }
      })
    },
    sprite(x, y, rows, legend) {
      rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
          if (legend[row[i]]) P.px(x + i, y + j, legend[row[i]])
        }
      })
    },
    line(x0, y0, x1, y1, c, t) {
      t = t || 1
      const dx = Math.abs(x1 - x0),
        dy = -Math.abs(y1 - y0),
        sx = x0 < x1 ? 1 : -1,
        sy = y0 < y1 ? 1 : -1
      let err = dx + dy
      for (;;) {
        P.rect(x0, y0, t, t, c)
        if (x0 === x1 && y0 === y1) {
          break
        }
        const e2 = 2 * err
        if (e2 >= dy) {
          err += dy
          x0 += sx
        }
        if (e2 <= dx) {
          err += dx
          y0 += sy
        }
      }
    },
    poly(pts, c, t) {
      for (let k = 0; k < pts.length - 1; k++) {
        P.line(pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], c, t)
      }
    },
  }
  draw(P)
  const by = {}
  for (let y = 0; y < n; y++) {
    let x = 0
    while (x < n) {
      const c = grid[y * n + x]
      if (!c) {
        x++
        continue
      }
      let e = x
      while (e + 1 < n && grid[y * n + e + 1] === c) {
        e++
      }
      ;(by[c] = by[c] || []).push(
        'M' + x + ' ' + y + 'h' + (e - x + 1) + 'v1h-' + (e - x + 1) + 'z'
      )
      x = e + 1
    }
  }
  return Object.keys(by)
    .map((c) => '<path fill="' + c + '" d="' + by[c].join('') + '"/>')
    .join('')
}
function svg(inner, n, extra, cls) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    n +
    ' ' +
    n +
    '" shape-rendering="crispEdges" aria-hidden="true"' +
    (cls ? ' class="' + cls + '"' : '') +
    '>' +
    inner +
    (extra || '') +
    '</svg>'
  )
}
const shader = (pal) => (dx, dy, d) => {
  const lit = -(dx * 0.6 + dy * 0.8)
  if (d > 0.84) {
    if (lit > 0.3) return pal.G
    return lit > -0.3 ? pal.D : pal.B
  }
  if (lit > 0.6 && d < 0.72) {
    return pal.H
  }
  if (lit > 0.18) {
    return pal.Y
  }
  if (lit > -0.38) {
    return pal.G
  }
  return pal.D
}
const goldShade = shader(GOLD)
function leafShade(dx, dy, d) {
  const lit = -(dx * 0.6 + dy * 0.8)
  if (d > 0.82) {
    return lit > 0.1 ? LEAF.M : LEAF.S
  }
  if (lit > 0.62 && d < 0.6) {
    return LEAF.H
  }
  if (lit > 0.2) {
    return LEAF.L
  }
  if (lit > -0.35) {
    return LEAF.M
  }
  return LEAF.S
}
const DOLLAR = [
  '..#..',
  '.####',
  '#.#..',
  '#.#..',
  '.###.',
  '..#.#',
  '..#.#',
  '####.',
  '..#..',
]
const REFRESH = [
  '..###.#',
  '.#...##',
  '#...###',
  '#......',
  '#.....#',
  '.#...#.',
  '..###..',
]
const LEAF_SPRITE = [
  '.....LL.',
  '...LLLMM',
  '..LLLMM.',
  '.LLLMMS.',
  '.LLMMS..',
  '.LMSS...',
  'S.......',
  '........',
]
const PIPS = {
  1: [[1, 1]],
  2: [
    [0, 0],
    [2, 2],
  ],
  3: [
    [0, 0],
    [1, 1],
    [2, 2],
  ],
  4: [
    [0, 0],
    [2, 0],
    [0, 2],
    [2, 2],
  ],
  5: [
    [0, 0],
    [2, 0],
    [1, 1],
    [0, 2],
    [2, 2],
  ],
  6: [
    [0, 0],
    [2, 0],
    [0, 1],
    [2, 1],
    [0, 2],
    [2, 2],
  ],
}

function coinFace(P) {
  P.disc(12.5, 12.5, 10.6, goldShade)
  P.each((x, y) => {
    const dx = x + 0.5 - 12.5,
      dy = y + 0.5 - 12.5,
      d = Math.hypot(dx, dy)
    if (d > 7.1 && d < 8.2) {
      P.px(x, y, -(dx * 0.6 + dy * 0.8) / d > 0 ? GOLD.D : GOLD.Y)
    }
  })
}
function coinStack(P, x, top, n, w) {
  P.rect(x + 2, top, w - 4, 1, GOLD.Y)
  P.rect(x + 1, top + 1, w - 2, 1, GOLD.Y)
  P.px(x + 2, top + 1, GOLD.H)
  P.px(x + 3, top + 1, GOLD.H)
  P.rect(x, top + 2, w, 1, GOLD.G)
  P.px(x, top + 2, GOLD.D)
  P.px(x + w - 1, top + 2, GOLD.D)
  for (let k = 0; k < n; k++) {
    const y = top + 3 + 2 * k
    P.rect(x, y, w, 1, GOLD.G)
    P.px(x, y, GOLD.D)
    P.px(x + 1, y, GOLD.Y)
    P.px(x + w - 1, y, GOLD.D)
    P.rect(x, y + 1, w, 1, GOLD.D)
    P.px(x, y + 1, GOLD.B)
    P.px(x + w - 1, y + 1, GOLD.B)
  }
}
// Die of side `size` with 2x2 pips on a 3x3 lattice starting at `o` with step `st`.
function drawDie(P, x, y, size, n, o, st) {
  P.rect(x + 1, y, size - 2, size, '#F1F3F4')
  P.rect(x, y + 1, size, size - 2, '#F1F3F4')
  P.rect(x + 1, y + size - 1, size - 2, 1, '#BDC1C6')
  P.rect(x + size - 1, y + 1, 1, size - 2, '#BDC1C6')
  P.rect(x + 1, y, size - 2, 1, '#FFFFFF')
  const c = n === 1 || n === 4 ? '#EA4335' : '#202124'
  PIPS[n].forEach((q) => P.rect(x + o + q[0] * st, y + o + q[1] * st, 2, 2, c))
}
function parcelBody(P) {
  P.rect(3, 10, 18, 11, '#EADBCB')
  P.rect(19, 10, 2, 11, '#C7B29E')
  P.rect(3, 20, 18, 1, '#A8927E')
  P.rect(11, 10, 2, 11, GOLD.G)
  P.rect(12, 10, 1, 11, GOLD.D)
}
function parcelLid(P) {
  P.rect(2, 7, 20, 3, '#F3E6D8')
  P.rect(2, 9, 20, 1, '#B79E8A')
  P.rect(20, 7, 2, 2, '#D8C6B2')
  P.rect(11, 7, 2, 3, GOLD.Y)
  P.px(12, 9, GOLD.D)
  P.rect(7, 3, 4, 1, GOLD.G)
  P.px(7, 4, GOLD.G)
  P.px(7, 5, GOLD.G)
  P.rect(8, 6, 3, 1, GOLD.D)
  P.px(10, 4, GOLD.D)
  P.px(10, 5, GOLD.D)
  P.rect(13, 3, 4, 1, GOLD.G)
  P.px(16, 4, GOLD.D)
  P.px(16, 5, GOLD.D)
  P.rect(13, 6, 3, 1, GOLD.D)
  P.px(13, 4, GOLD.Y)
  P.px(13, 5, GOLD.Y)
  P.rect(11, 4, 2, 3, GOLD.Y)
  P.px(11, 4, GOLD.H)
}
const ICON = {
  coins: svg(
    pix((P) => {
      coinStack(P, 1, 11, 4, 10)
      coinStack(P, 12, 5, 7, 10)
      P.rect(5, 2, 1, 5, GOLD.Y)
      P.rect(3, 4, 5, 1, GOLD.Y)
      P.px(5, 4, GOLD.H)
    }),
    24
  ),
  chart: svg(
    pix((P) => {
      P.rect(1, 21, 22, 1, '#5F6368')
      ;[
        [2, 4],
        [7, 7],
        [12, 10],
        [17, 13],
      ].forEach((b) => {
        const x = b[0],
          h = b[1],
          y = 21 - h
        P.rect(x, y, 4, h, GOLD.G)
        P.rect(x, y, 1, h, GOLD.Y)
        P.rect(x + 3, y, 1, h, GOLD.D)
        P.rect(x, y, 4, 1, GOLD.H)
        P.px(x + 3, y, GOLD.Y)
      })
      const T = '#7DE8DA'
      P.poly(
        [
          [1, 13],
          [6, 9],
          [10, 11],
          [17, 4],
        ],
        T,
        2
      )
      P.rect(14, 2, 7, 2, T)
      P.rect(19, 2, 2, 7, T)
      P.px(20, 2, '#E2FFFA')
    }),
    24
  ),
  shop: svg(
    pix((P) => {
      P.rect(3, 3, 18, 1, '#A8C7FA')
      for (let s = 0; s < 5; s++) {
        const c = s % 2 ? '#E8EAED' : '#5B8DEF',
          x0 = 2 + 4 * s
        P.rect(x0, 4, 4, 5, c)
        P.rect(x0 + 1, 9, 2, 1, c)
      }
      P.rect(3, 10, 18, 11, '#EADBCB')
      P.rect(3, 10, 18, 1, '#B79E8A')
      P.rect(20, 11, 1, 10, '#C7B29E')
      P.rect(5, 13, 5, 8, '#6B4630')
      P.rect(5, 13, 5, 1, '#4F3323')
      P.px(8, 17, GOLD.Y)
      P.rect(11, 12, 5, 3, '#5FD6C8')
      P.rect(11, 12, 5, 1, '#B9F6EE')
      P.px(12, 13, '#E8FFFB')
      P.rect(11, 15, 5, 1, '#C7B29E')
      P.rect(1, 21, 22, 1, '#5F6368')
      P.disc(18.5, 18.5, 6.1, '#1F1A17')
      P.disc(18.5, 18.5, 5.2, goldShade)
      P.sprite(15, 15, REFRESH, { '#': GOLD.B })
    }),
    24
  ),
  tree: svg(
    pix((P) => {
      P.rect(11, 13, 2, 6, '#9A6338')
      P.rect(11, 13, 1, 6, '#B87543')
      P.disc(7.5, 10, 4.3, leafShade)
      P.disc(16.5, 10, 4.3, leafShade)
      P.disc(12, 7, 5.7, leafShade)
      ;[
        [5, 9],
        [16, 6],
        [11, 4],
        [15, 11],
        [8, 12],
      ].forEach((c) => {
        P.px(c[0], c[1], GOLD.Y)
        P.px(c[0] + 1, c[1], GOLD.G)
        P.px(c[0], c[1] + 1, GOLD.G)
        P.px(c[0] + 1, c[1] + 1, GOLD.D)
      })
      P.rect(8, 19, 8, 1, '#A8C7FA')
      P.rect(9, 20, 6, 2, '#5B8DEF')
      P.rect(14, 20, 1, 2, '#3A66C9')
      P.rect(9, 20, 1, 2, '#7CACF8')
    }),
    24
  ),
  egg: svg(
    pix(eggPixels),
    24,
    '<g shape-rendering="geometricPrecision"><path d="' +
      OPENAI_D +
      '" fill="#FFEAB0" fill-opacity=".55" fill-rule="evenodd" transform="translate(7.55 9.95) scale(.4)"/><path d="' +
      OPENAI_D +
      '" fill="#5C3514" fill-rule="evenodd" transform="translate(7.2 9.6) scale(.4)"/></g>'
  ),
  coin: svg(
    pix((P) => {
      coinFace(P)
      P.sprite(11, 9, DOLLAR, { '#': GOLD.Y })
      P.sprite(10, 8, DOLLAR, { '#': GOLD.B })
    }),
    24
  ),
  parcel: svg(
    pix((P) => {
      parcelBody(P)
      parcelLid(P)
    }),
    24
  ),
  dice: svg(
    pix((P) => {
      drawDie(P, 1, 11, 10, 4, 1, 3)
      drawDie(P, 12, 4, 10, 5, 1, 3)
    }),
    24
  ),
  pouch: svg(
    pix((P) => {
      P.disc(12, 15.5, 8.2, shader(TERRA))
      P.rect(9, 6, 6, 3, TERRA.G)
      P.rect(9, 6, 2, 3, TERRA.Y)
      P.rect(14, 6, 1, 3, TERRA.D)
      P.rect(7, 3, 3, 3, TERRA.Y)
      P.rect(14, 3, 3, 3, TERRA.D)
      P.rect(10, 4, 4, 2, TERRA.G)
      P.px(10, 3, GOLD.Y)
      P.px(11, 3, GOLD.G)
      P.px(12, 2, GOLD.Y)
      P.px(13, 3, GOLD.D)
      P.rect(8, 8, 8, 1, GOLD.G)
      P.px(8, 8, GOLD.Y)
      P.px(15, 8, GOLD.D)
      P.px(16, 9, GOLD.G)
      P.px(16, 10, GOLD.D)
      P.sprite(10, 11, DOLLAR, { '#': TERRA.H })
    }),
    24
  ),
  tierP: svg(
    pix((P) => {
      const cols = ['#8AB4F8', '#A58BF5', '#C9B6FF', '#F2A7C0', '#F6E2B8']
      const rows = [
        [8, 15],
        [7, 16],
        [6, 17],
        [5, 18],
      ]
      rows.forEach((r, j) => {
        for (let x = r[0]; x <= r[1]; x++) {
          P.px(x, 5 + j, cols[Math.floor((x + j) / 3) % 5])
        }
      })
      P.rect(5, 8, 14, 1, '#F1F3F4')
      for (let y = 9; y <= 19; y++) {
        const hw = 7 - (y - 9) * 0.7
        if (hw < 0.5) {
          break
        }
        for (let x = Math.round(12 - hw); x < Math.round(12 + hw); x++) {
          P.px(x, y, cols[Math.floor((x - y + 30) / 2) % 5])
        }
      }
      P.px(9, 6, '#FFFFFF')
      P.px(4, 3, '#C9B6FF')
      P.px(20, 12, '#C9B6FF')
      P.px(19, 3, '#FFFFFF')
    }),
    24
  ),
  tierG: svg(
    pix((P) => {
      const bar = (x, y, w) => {
        P.rect(x + 2, y, w - 4, 1, GOLD.H)
        P.rect(x + 1, y + 1, w - 2, 2, GOLD.Y)
        P.px(x + 1, y + 1, GOLD.H)
        P.rect(x, y + 3, w, 4, GOLD.G)
        P.rect(x, y + 3, 1, 4, GOLD.Y)
        P.rect(x + w - 1, y + 3, 1, 4, GOLD.D)
        P.rect(x, y + 6, w, 1, GOLD.D)
        P.px(x + w - 1, y + 6, GOLD.B)
      }
      bar(2, 14, 10)
      bar(12, 14, 10)
      bar(7, 7, 10)
      P.px(5, 4, GOLD.H)
      P.px(4, 5, GOLD.Y)
      P.px(6, 5, GOLD.Y)
      P.px(5, 6, GOLD.Y)
      P.px(19, 3, GOLD.H)
    }),
    24
  ),
}
function eggPixels(P) {
  P.each((x, y) => {
    const cy = 13.5,
      b = y + 0.5 < cy ? 11.5 : 8.5
    const dx = (x + 0.5 - 12) / 8,
      dy = (y + 0.5 - cy) / b,
      d = Math.hypot(dx, dy)
    if (d <= 1) {
      P.px(x, y, goldShade(dx, dy, d))
    }
  })
}
const COIN_FRONT = svg(
  pix(coinFace),
  24,
  '<svg x="6.5" y="6.5" width="12" height="12" viewBox="0 0 24 24">' +
    LOGO_INNER +
    '</svg>'
)
const COIN_BACK = ICON.coin
export const REFRESH_ICON = svg(
  pix((P) => P.sprite(0, 0, REFRESH, { '#': '#E3E3E3' }), 7),
  7
)
const DIE = [0, 1, 2, 3, 4, 5, 6].map((n) =>
  n
    ? svg(
        pix((P) => drawDie(P, 0, 0, 12, n, 2, 3), 12),
        12
      )
    : ''
)
const LEAF_ON = svg(
  pix(
    (P) => P.sprite(0, 0, LEAF_SPRITE, { L: LEAF.L, M: LEAF.M, S: LEAF.S }),
    8
  ),
  8
)
const LEAF_OFF = svg(
  pix(
    (P) =>
      P.sprite(0, 0, LEAF_SPRITE, { L: '#3C4043', M: '#303134', S: '#28292C' }),
    8
  ),
  8
)
const PARCEL_LAYERS =
  svg(pix(parcelBody), 24, '', 'pb') +
  svg(
    pix((P) => coinFace(P)),
    24,
    '',
    'pc'
  ) +
  svg(pix(parcelLid), 24, '', 'lid')

/* crystal facet sheet for prismatic frames: jittered triangulation, fixed seed */
function facetSheet(w, h, cell, rng) {
  const cols = Math.round(w / cell),
    rows = Math.round(h / cell),
    cw = w / cols,
    ch = h / rows,
    P = []
  for (let r = 0; r <= rows; r++) {
    P[r] = []
    for (let c = 0; c <= cols; c++) {
      let x = c * cw,
        y = r * ch
      if (c > 0 && c < cols) {
        x += (rng() - 0.5) * cw * 0.7
      }
      if (r > 0 && r < rows) {
        y += (rng() - 0.5) * ch * 0.7
      }
      P[r][c] = x.toFixed(1) + ',' + y.toFixed(1)
    }
  }
  let out = ''
  const tri = (a, b, c) => {
    const f = rng()
    const fill =
      f < 0.6
        ? 'rgba(6,4,14,' + (0.1 + (f / 0.6) * 0.48).toFixed(2) + ')'
        : 'rgba(255,255,255,' +
          (0.03 + ((f - 0.6) / 0.4) * 0.14).toFixed(2) +
          ')'
    out += '<path d="M' + a + 'L' + b + 'L' + c + 'Z" fill="' + fill + '"/>'
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = P[r][c],
        b = P[r][c + 1],
        d = P[r + 1][c],
        e = P[r + 1][c + 1]
      if (rng() < 0.5) {
        tri(a, b, e)
        tri(a, e, d)
      } else {
        tri(a, b, d)
        tri(b, e, d)
      }
    }
  }
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    w +
    ' ' +
    h +
    '" width="' +
    w +
    '" height="' +
    h +
    '"><g stroke="rgba(6,4,14,.62)" stroke-width=".9" stroke-linejoin="round">' +
    out +
    '</g></svg>'
  )
}
/* octagon geometry shared by the crystal and the gold plate */
function octagon(tableRatio) {
  const R = 50,
    rad = Math.PI / 180,
    mid = Math.cos(22.5 * rad)
  const ang = (i) => (-112.5 + 45 * i) * rad
  const pt = (r, a) => [r * Math.cos(a), r * Math.sin(a)]
  const rt = R * tableRatio,
    rs = rt * mid + (R * mid - rt * mid) * 0.55
  const G = [],
    T = [],
    S = [],
    M = []
  for (let i = 0; i < 8; i++) {
    G.push(pt(R, ang(i)))
    T.push(pt(rt, ang(i)))
    S.push(pt(rs, ang(i) + 22.5 * rad))
    M.push(pt(R * mid, ang(i) + 22.5 * rad))
  }
  return { G, T, S, M, e: R * mid }
}
const f2 = (v) => v.toFixed(2)
const pathOf = (a) =>
  'M' + a.map((p) => f2(p[0]) + ',' + f2(p[1])).join('L') + 'Z'
function shadeFill(pts, bias, rng, hi, lo) {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length,
    cy = pts.reduce((s, p) => s + p[1], 0) / pts.length
  const sh =
    Math.cos(Math.atan2(cy, cx) + (135 * Math.PI) / 180) * 0.8 +
    bias +
    (rng() - 0.5) * 0.3
  return sh > 0
    ? 'rgba(255,' + hi + ',' + f2(0.04 + 0.2 * Math.min(1, sh)) + ')'
    : lo + f2(0.14 + 0.46 * Math.min(1, -sh)) + ')'
}
/* brilliant-cut crown seen from above: table, star, bezel and upper-girdle facets */
function gemSheet(tableRatio, rng) {
  const o = octagon(tableRatio),
    G = o.G,
    T = o.T,
    S = o.S,
    M = o.M
  let out = ''
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8,
      k = (i + 7) % 8
    ;[
      [[T[i], T[j], S[i]], 0.18],
      [[T[i], S[k], G[i], S[i]], 0],
      [[S[i], G[i], M[i]], 0.1],
      [[S[i], M[i], G[j]], -0.12],
    ].forEach((f) => {
      out +=
        '<path d="' +
        pathOf(f[0]) +
        '" fill="' +
        shadeFill(f[0], f[1], rng, '255,255', 'rgba(10,8,16,') +
        '"/>'
    })
  }
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' +
    f2(-o.e) +
    ' ' +
    f2(-o.e) +
    ' ' +
    f2(2 * o.e) +
    ' ' +
    f2(2 * o.e) +
    '"><g stroke="rgba(8,6,16,.55)" stroke-width=".7" stroke-linejoin="round">' +
    out +
    '</g>' +
    '<path d="' +
    pathOf(T) +
    '" fill="none" stroke="rgba(255,255,255,.45)" stroke-width=".8"/>' +
    '<path d="' +
    pathOf(G) +
    '" fill="none" stroke="rgba(255,250,240,.7)" stroke-width="1.6"/></svg>'
  )
}
/* gold plate: eight bevel faces between the rim and the table, lit like metal */
function plateSheet(tableRatio, rng) {
  const o = octagon(tableRatio),
    G = o.G,
    T = o.T
  let out = ''
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8,
      f = [G[i], G[j], T[j], T[i]]
    out +=
      '<path d="' +
      pathOf(f) +
      '" fill="' +
      shadeFill(f, 0, rng, '246,214', 'rgba(50,28,6,') +
      '"/>'
  }
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' +
    f2(-o.e) +
    ' ' +
    f2(-o.e) +
    ' ' +
    f2(2 * o.e) +
    ' ' +
    f2(2 * o.e) +
    '"><g stroke="rgba(255,236,190,.35)" stroke-width=".5" stroke-linejoin="round">' +
    out +
    '</g>' +
    '<path d="' +
    pathOf(T) +
    '" fill="none" stroke="rgba(60,34,8,.7)" stroke-width="1.1"/>' +
    '<path d="' +
    pathOf(G) +
    '" fill="none" stroke="rgba(255,242,206,.8)" stroke-width="1.6"/></svg>'
  )
}
const dataURL = (s) => 'url("data:image/svg+xml,' + encodeURIComponent(s) + '")'

/* ===================================================================== */
/* ===== setup ===== */

export function mountReward(root, opts) {
  const $ = (k) => root.querySelector('[data-r="' + k + '"]')
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches
  // Only for the look of sparks and the rolling dice; the results are the server's.
  const SEED = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0
  const round0 = opts.round
  const game = createGame(round0)
  const TIER = TIERS[game.tier]
  let gone = false
  // The round as pay-bridge last answered it, and its text to tell a new one
  let cur = round0
  let shown = JSON.stringify(round0)
  // Steps are closed on pay-bridge: the offers stay to look at, nothing more
  let closed = !opts.open && !round0.picked
  // The offer the slide is bound to, from its first touch to the pick's answer
  let held = null,
    picking = false
  // A step's answer did not come back: the hint's words while the state is read again
  let unsure = ''
  // A round that came in while a step ran: it is applied once the scene is idle
  let latest = null
  const offs = []
  const on = (target, type, fn, o) => {
    target.addEventListener(type, fn, o)
    offs.push(() => target.removeEventListener(type, fn, o))
  }

  const artRng = mulberry32(2026)
  root.style.setProperty('--facets', dataURL(facetSheet(340, 500, 26, artRng)))
  root.style.setProperty('--gem', dataURL(gemSheet(0.72, artRng)))
  root.style.setProperty('--plate', dataURL(plateSheet(0.72, artRng)))
  root.classList.toggle('t-g', game.tier === 'g')

  const ODDS_HTML =
    '<span class="lbl">概率</span><span data-t="p"><i class="gemlet p"></i>' +
    TIERS.p.mark +
    ' <span class="num">' +
    TIERS.p.oddsText +
    '</span></span><span class="sep">·</span>' +
    '<span data-t="g"><i class="gemlet g"></i>' +
    TIERS.g.mark +
    ' <span class="num">' +
    TIERS.g.oddsText +
    '</span></span>'
  $('odds').innerHTML = ODDS_HTML
  $('foot').textContent = FOOTER
  $('title').innerHTML = '年度奖励<span class="dot">·</span>三选一'
  const HINT = pickHint(opts.endsAt)
  $('hint').textContent = HINT

  const els = {
    stage: $('stage'),
    table: $('table'),
    head: $('head'),
    title: $('title'),
    dock: $('dock'),
    result: $('result'),
    body: $('rbody'),
    sa: $('sa'),
    foot: $('foot'),
    hint: $('hint'),
    odds: $('odds'),
  }
  /* what React shows in the dock */
  const emitUi = () => {
    const st = game.state
    const open = !busy && !closed && !unsure
    opts.onUi({
      phase: st.phase,
      busy,
      closed,
      refreshesLeft: st.refreshesLeft,
      canRefresh: open && !held && game.canRefresh(),
      canPick: open && st.phase === 'offer' && st.selected >= 0,
    })
  }
  // The result panel was rewritten: React puts its buttons into the new slots.
  const panelChanged = () => opts.onPanel(els.body)

  const CW = 340,
    CH = 500 // desktop card size
  function medalHTML(inner) {
    return (
      '<div class="medal"><div class="gem"><div class="irid"></div><div class="cut"></div></div><div class="well">' +
      inner +
      '</div></div>'
    )
  }
  function cardHTML(withBack) {
    return (
      '<div class="burst"></div><div class="tilt"><div class="flip">' +
      '<div class="face front"><div class="frame"><div class="irid"></div><div class="facets"></div><div class="glare"></div></div>' +
      '<div class="body"><div class="tier"><i class="gemlet"></i><span>' +
      TIER.mark +
      '</span></div>' +
      medalHTML('') +
      '<div class="txt"><div class="name"></div><div class="sub"></div><div class="val"><span class="pre"></span><b></b><span class="post"></span></div></div>' +
      '<div class="rule"></div><div class="eff"></div></div>' +
      '<div class="shade"></div><div class="lockfx"><i></i></div><div class="stamp">已领取</div></div>' +
      (withBack
        ? '<div class="face back"><div class="frame"><div class="irid"></div><div class="facets"></div></div><div class="body">' +
          medalHTML(LOGO) +
          '<div class="yr">2026</div></div></div>'
        : '') +
      '</div></div><div class="sparks"></div>'
    )
  }
  function makeCard(kind) {
    const el = document.createElement('div')
    el.className =
      'card' +
      (kind === 'land' ? ' land off' : '') +
      (kind === 'tier' ? ' tiercard off' : '')
    el.setAttribute('role', kind === 'tier' ? 'img' : 'button')
    el.tabIndex = kind === 'slot' ? 0 : -1
    // the landing copy and the tier card start unseen: not read out either
    if (kind !== 'slot') {
      el.setAttribute('aria-hidden', 'true')
    }
    el.innerHTML = cardHTML(kind !== 'land')
    els.table.appendChild(el)
    return {
      el,
      kind,
      tilt: el.querySelector('.tilt'),
      flip: el.querySelector('.flip'),
      angle: kind === 'land' ? 0 : 180,
      W: CW,
      H: CH,
      aug: null,
    }
  }
  const esc = (s) =>
    String(s).replaceAll(
      /[&<>"]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]
    )
  const richLine = (s) => esc(s).replaceAll(/\{([^}]*)\}/g, '<em>$1</em>')
  const plainLine = (s) => s.replaceAll(/[{}]/g, '')
  function fillFace(c, aug) {
    c.aug = aug
    const f = c.el.querySelector('.front'),
      v = aug.value(aug.p)
    f.querySelector('.name').textContent = aug.name
    f.querySelector('.sub').textContent = aug.sub || ''
    f.querySelector('.pre').textContent = v.pre || ''
    f.querySelector('b').textContent = v.main
    f.querySelector('.post').textContent = v.post || ''
    f.querySelector('.eff').innerHTML = aug
      .lines(aug.p)
      .map((l) => '<p>' + richLine(l) + '</p>')
      .join('')
    f.querySelector('.well').innerHTML = ICON[aug.icon]
    c.el.classList.toggle('long', aug.name.replaceAll(/\s/g, '').length > 5)
    c.el.setAttribute(
      'aria-label',
      TIER.mark +
        '，' +
        aug.name +
        '。' +
        aug.lines(aug.p).map(plainLine).join('，')
    )
    fitLines(c)
  }

  function fitLines(c) {
    c.el.querySelectorAll('.eff p').forEach((p) => {
      p.style.fontSize = ''
      let fs = 14
      while (p.scrollWidth > p.clientWidth + 0.5 && fs > 12) {
        fs -= 0.5
        p.style.fontSize = fs + 'px'
      }
    })
  }
  const slots = [0, 1, 2].map(() => makeCard('slot'))
  const detail = makeCard('land')
  const tierCard = makeCard('tier')
  ;(function fillTier() {
    const f = tierCard.el.querySelector('.front')
    f.querySelector('.name').textContent = TIER.mark
    const sub = f.querySelector('.sub')
    sub.className = 'sub todds'
    sub.innerHTML = ODDS_HTML.replace(
      'data-t="' + game.tier + '"',
      'data-t="' + game.tier + '" class="cur"'
    )
    f.querySelector('.well').innerHTML =
      game.tier === 'p' ? ICON.tierP : ICON.tierG
    tierCard.el.setAttribute('aria-label', TIER.mark + ' ' + TIER.oddsText)
  })()
  const UI = {
    intro: null,
    skipped: false,
    pending: null,
    narrow: null,
    tier: 'deck',
    dealt: [false, false, false],
    gathered: false,
    riffle: [0, 0, 0],
    z: [1, 2, 3],
    flown: false,
    g: null,
  }

  /* ===== geometry ===== */
  function safe() {
    const cs = getComputedStyle(els.sa)
    return {
      t: parseFloat(cs.paddingTop) || 0,
      r: parseFloat(cs.paddingRight) || 0,
      b: parseFloat(cs.paddingBottom) || 0,
      l: parseFloat(cs.paddingLeft) || 0,
    }
  }
  // The least height each layout fits in: the wide one with its cards at
  // their smallest (0.62), the narrow one with its detail card at 230.
  const needWide = (sa) => 14 + sa.b + 16 + 62 + 26 + 136 + CH * 0.62
  function needNarrow(vw, sa) {
    const availW = Math.min(480, vw - sa.l - sa.r - 32)
    const mH = Math.round(Math.floor((availW - 20) / 3) * 1.5)
    // the head's 76 above; the foot, the hint and the dock's 126 below
    return 76 + 230 + 14 + mH + 126 + sa.b
  }
  function geo() {
    // The overlay's own box, below its bar: the prototype's iframe. Lower
    // than the scene needs (a phone held sideways), the scene grows to its
    // least height and the overlay scrolls, so the dock stays in reach.
    const vw = root.clientWidth,
      sa = safe()
    const narrow = vw < 760
    const need = Math.ceil(narrow ? needNarrow(vw, sa) : needWide(sa))
    root.style.minHeight = need + 'px'
    const vh = Math.max(root.clientHeight, need)
    const headB = 0
    const g = { vw, vh, narrow, cx: sa.l + (vw - sa.l - sa.r) / 2 }
    if (!narrow) {
      // title 40 + odds 22, gap, cards, footer line, dock, hint line
      const headH = 62,
        gapT = 26,
        gapF = 16,
        lineH = 20,
        gapD = 20,
        dockH = 48,
        gapH = 12
      const below = gapF + lineH + gapD + dockH + gapH + lineH
      const maxH = vh - headB - 14 - (sa.b + 16) - headH - gapT - below
      g.s = Math.max(0.62, Math.min(1, maxH / CH, (vw - 64) / (3 * CW + 56)))
      const groupH = headH + gapT + CH * g.s + below
      // centred in the window as the prototype was, not under the overlay's
      // 60 px bar: half the bar higher than the box's own centre
      g.headTop = Math.max(headB + 12, (vh - groupH) / 2 - 30)
      g.cardsTop = g.headTop + headH + gapT
      g.cy = g.cardsTop + (CH / 2) * g.s
      g.footTop = g.cardsTop + CH * g.s + gapF
      g.dockTop = g.footTop + lineH + gapD
      g.hintTop = g.dockTop + dockH + gapH
      g.gap = 28 * g.s
      g.top = g.cardsTop
      g.bottom = g.cardsTop + CH * g.s
    } else {
      g.headTop = headB + 10
      g.top = g.headTop + 30 + 22 + 14
      g.dockTop = vh - sa.b - 14 - 48
      g.hintTop = g.dockTop - 28
      g.footTop = g.hintTop - 24
      g.bottom = g.footTop - 12
      const availW = Math.min(480, vw - sa.l - sa.r - 32)
      g.mGap = 10
      g.mW = Math.floor((availW - 2 * g.mGap) / 3)
      g.mH = Math.round(g.mW * 1.5)
      g.dW = availW
      g.dHc = 136
      g.rowGap = 14
      g.dH = Math.max(230, Math.min(278, g.bottom - g.top - g.rowGap - g.mH))
      const groupH = g.dH + g.rowGap + g.mH
      g.groupTop = g.top + Math.max(0, (g.bottom - g.top - groupH) / 2)
      g.rowY = g.groupTop + g.dH + g.rowGap + g.mH / 2
      g.cy = (g.top + g.bottom) / 2
    }
    return g
  }
  function size(c, W, H) {
    if (c.W === W && c.H === H) {
      return
    }
    c.W = W
    c.H = H
    c.el.style.width = W + 'px'
    c.el.style.height = H + 'px'
    c.el.style.setProperty('--W', W + 'px')
    c.el.style.setProperty('--H', H + 'px')
  }
  function place(c, x, y, s, r, o, z) {
    c.el.style.transform =
      'translate3d(' +
      (x - c.W / 2).toFixed(1) +
      'px,' +
      (y - c.H / 2).toFixed(1) +
      'px,0) rotate(' +
      r +
      'deg) scale(' +
      s +
      ')'
    c.el.style.opacity = o
    c.el.style.zIndex = z
    c.el.classList.toggle('off', o === 0)
    // a card not seen is not read out either
    if (o === 0) {
      c.el.setAttribute('aria-hidden', 'true')
    } else {
      c.el.removeAttribute('aria-hidden')
    }
  }
  function setTm(ms) {
    els.stage.style.setProperty('--tm', ms + 'ms')
  }
  function chosenCard() {
    const st = game.state
    if (st.selected < 0) {
      return null
    }
    return UI.narrow ? detail : slots[st.selected]
  }

  function layout(instant) {
    const g = geo()
    UI.g = g
    const st = game.state,
      sel = st.selected,
      res = UI.flown,
      done = st.phase === 'done'
    if (UI.narrow !== g.narrow) {
      UI.narrow = g.narrow
      root.classList.toggle('narrow', g.narrow)
      slots.forEach((c) => c.el.classList.toggle('mini', g.narrow))
      ;[...slots, detail].forEach(fitLines)
      instant = true
    }
    if (instant) {
      root.classList.add('noanim')
    }
    els.head.style.top = g.headTop + 'px'
    els.dock.style.top = g.dockTop + 'px'
    els.foot.style.top = g.footTop + 'px'
    els.hint.style.top = g.hintTop + 'px'
    showHint()

    let resCard = null
    if (res && !g.narrow) {
      const cw = CW * g.s,
        pw = 380,
        gap = 44,
        left0 = g.cx - (cw + gap + pw) / 2
      resCard = { x: left0 + cw / 2, y: g.cy }
      els.result.style.width = pw + 'px'
      els.result.style.left = left0 + cw + gap + 'px'
      els.result.style.top =
        Math.max(g.headTop + 70, g.cy - els.result.offsetHeight / 2) + 'px'
    } else if (res) {
      const pw = Math.min(420, g.vw - 32)
      els.result.style.width = pw + 'px'
      els.result.style.left = g.cx - pw / 2 + 'px'
      if (done) {
        const groupH = g.dH + 22 + els.result.offsetHeight
        g.doneTop = g.top + Math.max(0, (g.bottom - g.top - groupH) / 2)
        els.result.style.top = g.doneTop + g.dH + 22 + 'px'
      } else {
        els.result.style.top = g.top + g.dHc + 22 + 'px'
      }
    }

    // tier reveal card
    {
      const ts = g.narrow
        ? Math.min(1, (g.bottom - g.top) / CH, (g.vw - 48) / CW) * 0.92
        : g.s
      let x = g.cx,
        y = g.cy,
        s = ts,
        r = 0,
        o = 1
      if (UI.tier === 'deck') {
        y = g.vh + CH * ts * 0.5 + 60
        r = -6
        s = ts * 0.9
        o = 0
      }
      if (UI.tier === 'gone') {
        y = g.headTop + 20
        s = ts * 0.16
        o = 0
      }
      place(tierCard, x, y, s, r, o, 8)
    }

    slots.forEach((c, i) => {
      let x,
        y,
        s = 1,
        r = 0,
        o = 1,
        z = 1
      if (!g.narrow) {
        size(c, CW, CH)
        s = g.s
        x = g.cx + (i - 1) * (CW * g.s + g.gap)
        y = g.cy
      } else {
        size(c, g.mW, g.mH)
        x = g.cx + (i - 1) * (g.mW + g.mGap)
        y = g.rowY
      }
      if (!UI.dealt[i]) {
        x = g.cx + (i - 1) * 26
        y = g.vh + c.H * s * 0.5 + 60
        r = (i - 1) * -7
        s *= 0.9
        o = 0
      } else if (UI.gathered) {
        x = g.cx + UI.riffle[i] * c.W * s
        y += 6
        r = [-3.5, 1, 4][i] + UI.riffle[i] * 10
        z = UI.z[i]
      } else if (res) {
        if (!g.narrow && i === sel) {
          x = resCard.x
          y = resCard.y
          z = 6
        } else if (!g.narrow) {
          const dir = i < sel ? -1 : 1
          x = g.cx + dir * g.vw * 0.62
          y = g.cy - 70
          r = dir * 22
          s *= 0.92
          o = 0
        } else if (i === sel) {
          s = 0.92
          o = 0
        } else {
          y += 220
          r = (i - 1) * 10
          o = 0
        }
      } else if (sel === i) {
        y -= g.narrow ? 8 : 16 * g.s
        s *= 1.03
        z = 5
      }
      place(c, x, y, s, r, o, z)
      c.el.classList.toggle('sel', !res && sel === i)
      c.el.classList.toggle('dim', !res && sel >= 0 && sel !== i)
      c.el.setAttribute('aria-pressed', String(!res && sel === i))
      c.el.tabIndex = res || o === 0 ? -1 : 0
    })

    if (g.narrow) {
      const compact = res && !done
      detail.el.classList.toggle('compact', compact)
      size(detail, g.dW, compact ? g.dHc : g.dH)
      let y,
        o = sel >= 0 ? 1 : 0,
        s = 1
      if (done) {
        y = g.doneTop + g.dH / 2
      } else if (res) {
        y = g.top + g.dHc / 2
      } else {
        y = g.groupTop + g.dH / 2
        if (sel < 0) {
          s = 0.96
        }
      }
      place(detail, g.cx, y, s, 0, o, 7)
      detail.el.tabIndex = -1
    } else {
      size(detail, Math.min(440, g.vw - 32), 262)
      place(detail, g.cx, g.cy, 0.96, 0, 0, 0)
      detail.el.tabIndex = -1
    }

    if (instant) {
      void root.offsetWidth
      root.classList.remove('noanim')
    }
  }

  /* ===== flips ===== */
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const raf2 = () =>
    new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  function setAngle(c, a, ms) {
    c.angle = a
    c.flip.style.transition = ms
      ? 'transform ' + ms + 'ms cubic-bezier(.3,.6,.2,1)'
      : 'none'
    c.flip.style.transform = 'rotateY(' + a + 'deg)'
  }
  const isFront = (c) => ((c.angle % 360) + 360) % 360 === 0
  function flipTo(c, front) {
    if (isFront(c) === front) {
      return
    }
    if (RM) {
      c.tilt.style.opacity = 0
      setTimeout(() => {
        setAngle(c, c.angle + 180, 0)
        c.tilt.style.opacity = 1
      }, 240)
      return
    }
    setAngle(c, c.angle + 180, 560)
  }

  /* ===== live light: pointer glare, tilt, idle sweep ===== */
  const REST = [
    [0.3, 0.26],
    [0.5, 0.34],
    [0.7, 0.28],
  ]
  const FX = (() => {
    const items = new Map()
    let running = false,
      hovered = null,
      idleTimer = 0,
      idleIdx = 0
    function get(c) {
      let s = items.get(c)
      if (!s) {
        const i = slots.indexOf(c)
        let rest = i >= 0 ? REST[i] : [0.38, 0.3]
        if (RM) rest = [0.3, 0.25]
        s = {
          c,
          rest,
          x: rest[0],
          y: rest[1],
          tx: rest[0],
          ty: rest[1],
          ga: 0,
          tga: 0,
          rx: 0,
          ry: 0,
          trx: 0,
          try_: 0,
          sweep: null,
          live: false,
        }
        items.set(c, s)
        write(s)
      }
      return s
    }
    function write(s) {
      const st = s.c.el.style
      st.setProperty('--mx', s.x.toFixed(4))
      st.setProperty('--my', s.y.toFixed(4))
      st.setProperty('--ga', s.ga.toFixed(3))
      s.c.tilt.style.transform =
        s.rx || s.ry
          ? 'rotateX(' +
            s.rx.toFixed(2) +
            'deg) rotateY(' +
            s.ry.toFixed(2) +
            'deg)'
          : ''
    }
    function tick(now) {
      let moving = false
      items.forEach((s) => {
        if (s.sweep) {
          const p = Math.min(1, (now - s.sweep.t0) / s.sweep.dur),
            e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2
          s.tx = -0.15 + 1.3 * e
          s.ty = 0.12 + 0.76 * e
          s.tga = Math.sin(Math.PI * p) * 0.8
          if (p >= 1) {
            s.sweep = null
            s.tx = s.rest[0]
            s.ty = s.rest[1]
            s.tga = 0
          }
        }
        const k = s.sweep ? 0.35 : 0.14
        const d =
          Math.abs(s.tx - s.x) +
          Math.abs(s.ty - s.y) +
          Math.abs(s.tga - s.ga) +
          Math.abs(s.trx - s.rx) / 8 +
          Math.abs(s.try_ - s.ry) / 8
        if (d > 0.002 || s.sweep) {
          s.x += (s.tx - s.x) * k
          s.y += (s.ty - s.y) * k
          s.ga += (s.tga - s.ga) * k
          s.rx += (s.trx - s.rx) * 0.14
          s.ry += (s.try_ - s.ry) * 0.14
          if (!s.live) {
            s.live = true
            s.c.el.classList.add('live')
          }
          write(s)
          moving = true
        } else if (s.live && hovered !== s) {
          s.x = s.tx
          s.y = s.ty
          s.ga = s.tga
          s.rx = s.trx
          s.ry = s.try_
          write(s)
          s.live = false
          s.c.el.classList.remove('live')
        }
      })
      if (moving || hovered) {
        requestAnimationFrame(tick)
      } else {
        running = false
      }
    }
    function kick() {
      if (!running && !RM) {
        running = true
        requestAnimationFrame(tick)
      }
    }
    function candidates() {
      const st = game.state
      if (busy) {
        return []
      }
      if (st.phase !== 'offer') {
        return [chosenCard()]
      }
      if (UI.narrow) {
        return st.selected >= 0 ? [detail] : [...slots]
      }
      return st.selected >= 0 ? [slots[st.selected]] : [...slots]
    }
    function idle() {
      clearTimeout(idleTimer)
      if (RM) {
        return
      }
      if (gone) {
        return
      }
      idleTimer = setTimeout(() => {
        const list = candidates()
        if (list.length && !hovered && !document.hidden) {
          const c = list[idleIdx++ % list.length]
          if (c) {
            sweep(c, 1700)
          }
        }
        idle()
      }, 3000)
    }
    function sweep(c, dur) {
      if (RM) {
        return
      }
      const s = get(c)
      s.sweep = { t0: performance.now(), dur: dur || 1400 }
      kick()
    }
    function hover(c, e, rect) {
      if (RM) {
        return
      }
      const s = get(c)
      const mx = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
      const my = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height))
      s.sweep = null
      s.tx = mx
      s.ty = my
      s.tga = 0.9
      s.trx = (0.5 - my) * 16
      s.try_ = (mx - 0.5) * 16
      hovered = s
      kick()
    }
    function leave(c) {
      const s = items.get(c)
      if (!s) {
        return
      }
      s.tx = s.rest[0]
      s.ty = s.rest[1]
      s.tga = 0
      s.trx = 0
      s.try_ = 0
      if (hovered === s) {
        hovered = null
      }
      kick()
    }
    function reset() {
      items.forEach((s) => {
        s.sweep = null
        s.tx = s.rest[0]
        s.ty = s.rest[1]
        s.tga = 0
        s.trx = 0
        s.try_ = 0
      })
      hovered = null
      kick()
    }
    function stop() {
      clearTimeout(idleTimer)
    }
    return { get, sweep, hover, leave, reset, idle, stop }
  })()

  /* ===== dock ===== */
  let busy = true
  // The line under the dock: why nothing can be picked, or that a pick is final
  function showHint() {
    const st = game.state
    let note = ''
    if (st.phase === 'offer') note = unsure || (closed ? '年度奖励已截止' : '')
    els.hint.textContent = note || HINT
    els.hint.classList.toggle(
      'on',
      !!note || (st.phase === 'offer' && st.selected >= 0 && !busy)
    )
  }
  function syncDock() {
    showHint()
    emitUi()
  }

  /* ===== flows ===== */
  function fillSlots() {
    game.state.offer.forEach((id, i) => fillFace(slots[i], game.byId[id]))
  }

  function sparkle(c, n) {
    const box = c.el.querySelector('.sparks')
    box.innerHTML = ''
    const cols =
      game.tier === 'p'
        ? [
            '#8AB4F8',
            '#B69CFF',
            '#F2A7C0',
            '#C9B6FF',
            '#F6E2B8',
            '#FFFFFF',
            '#A8C7FA',
          ]
        : ['#FFF6E0', '#F2D59B', '#E8C27E', '#C9984F', '#FFFFFF']
    const rng = mulberry32(SEED + n)
    for (let k = 0; k < n; k++) {
      const side = k % 4,
        t = rng(),
        hw = c.W / 2,
        hh = c.H / 2,
        push = 40 + rng() * 50
      let sx = 0,
        sy = 0,
        dx = 0,
        dy = 0
      if (side === 0) {
        sx = (t - 0.5) * c.W
        sy = -hh
        dx = (t - 0.5) * 30
        dy = -push
      }
      if (side === 1) {
        sx = hw
        sy = (t - 0.5) * c.H
        dx = push
        dy = (t - 0.5) * 30
      }
      if (side === 2) {
        sx = (t - 0.5) * c.W
        sy = hh
        dx = (t - 0.5) * 30
        dy = push
      }
      if (side === 3) {
        sx = -hw
        sy = (t - 0.5) * c.H
        dx = -push
        dy = (t - 0.5) * 30
      }
      const i = document.createElement('i')
      i.style.cssText =
        '--sx:' +
        sx.toFixed(0) +
        'px;--sy:' +
        sy.toFixed(0) +
        'px;--dx:' +
        dx.toFixed(0) +
        'px;--dy:' +
        dy.toFixed(0) +
        'px;--d:' +
        (120 + rng() * 260).toFixed(0) +
        'ms;background:' +
        cols[k % cols.length]
      box.appendChild(i)
    }
    setTimeout(() => {
      box.innerHTML = ''
    }, 1400)
  }
  // One warm light sweep; with `burst`, also the ring and pixel sparks.
  async function lockIn(c, burst) {
    if (RM) {
      c.el.classList.add('locked')
      return sleep(160)
    }
    if (burst) {
      sparkle(c, 16)
      c.el.classList.add('bursting')
    }
    c.el.classList.add('locking')
    await sleep(950)
    c.el.classList.remove('locking', 'bursting')
  }

  /* ===== intro: tier reveal, then the deal (~3.5 s; a tap during the reveal skips to the dealt three) ===== */
  const SKIP = {}
  const skipHooks = new Set()
  // Sleep that ends early, and throws SKIP, once the intro is skipped.
  function iw(ms) {
    if (UI.skipped) {
      return Promise.reject(SKIP)
    }
    return new Promise((res, rej) => {
      const done = () => {
        clearTimeout(t)
        skipHooks.delete(done)
        rej(SKIP)
      }
      const t = setTimeout(() => {
        skipHooks.delete(done)
        res()
      }, ms)
      skipHooks.add(done)
    })
  }
  function skipIntro() {
    if (UI.intro !== 'reveal' || UI.skipped) {
      return
    }
    UI.skipped = true
    skipHooks.forEach((f) => f())
  }
  async function lockFlash(c, burst, ms) {
    if (RM) {
      c.el.classList.add('locked')
      return
    }
    if (burst) {
      sparkle(c, 16)
      c.el.classList.add('bursting')
    }
    c.el.classList.add('locking')
    try {
      await iw(ms)
    } finally {
      setTimeout(
        () => c.el.classList.remove('locking', 'bursting'),
        Math.max(0, 950 - ms)
      )
    }
  }
  async function revealTier() {
    FX.get(tierCard)
    const prism = game.tier === 'p'
    if (RM) {
      UI.tier = 'in'
      setAngle(tierCard, 0, 0)
      tierCard.tilt.style.opacity = 0
      layout(true)
      await raf2()
      tierCard.tilt.style.opacity = 1
      await iw(prism ? 1100 : 800)
      markTier()
      tierCard.tilt.style.opacity = 0
      await iw(260)
      return
    }
    UI.tier = 'deck'
    setAngle(tierCard, 180, 0)
    layout(true)
    await raf2()
    setTm(500)
    UI.tier = 'in'
    layout()
    await iw(500)
    flipTo(tierCard, true)
    await iw(300)
    if (prism) {
      FX.sweep(tierCard, 1100)
      await iw(200)
      await lockFlash(tierCard, true, 560)
      markTier()
      await iw(300) // the held beat
    } else {
      FX.sweep(tierCard, 800)
      await iw(120)
      await lockFlash(tierCard, false, 480)
      markTier()
    }
  }
  async function dealIn() {
    UI.intro = 'deal'
    setTm(420)
    UI.tier = 'gone'
    layout()
    slots.forEach((c) => FX.get(c))
    FX.get(detail)
    if (RM) {
      UI.dealt = [true, true, true]
      slots.forEach((c) => {
        setAngle(c, 0, 0)
        c.tilt.style.opacity = 0
      })
      layout(true)
      await raf2()
      for (const c of slots) {
        c.tilt.style.opacity = 1
        await sleep(80)
      }
      await sleep(200)
      return
    }
    await sleep(120)
    slots.forEach((c) => setAngle(c, 180, 0))
    setTm(520)
    for (let i = 0; i < 3; i++) {
      UI.dealt[i] = true
      layout()
      await sleep(90)
    }
    await sleep(360)
    for (const c of slots) {
      flipTo(c, true)
      setTimeout(() => FX.sweep(c, 1000), 240)
      await sleep(80)
    }
    await sleep(480)
  }
  function markTier() {
    els.odds.classList.add('marked')
    els.odds
      .querySelectorAll('[data-t]')
      .forEach((n) => n.classList.toggle('cur', n.dataset.t === game.tier))
    if (game.state.phase === 'offer') {
      els.foot.textContent = footOffer(TIER.mark)
    }
  }
  // After the pick: the odds no longer matter, the footer only states the validity.
  function markPicked() {
    els.odds.classList.add('gone')
    // 对冲基金: its top-up bonus may last longer than everything else
    const days = cur && cur.picked === 'hedge' && hedgeDays(cur.hedge)
    els.foot.textContent = days
      ? '$' + HEDGE.p.credit + ' 为 ' + VALID_DAYS + ' 天限时额度'
      : FOOT_DONE
  }
  // Jump to the end state of the intro without animation.
  function introEndState() {
    markTier()
    tierCard.el.classList.remove('locking', 'bursting')
    UI.tier = 'gone'
    UI.dealt = [true, true, true]
    slots.forEach((c) => {
      setAngle(c, 0, 0)
      c.tilt.style.opacity = 1
    })
    layout(true)
  }
  async function intro() {
    busy = true
    syncDock()
    fillSlots()
    UI.dealt = [false, false, false]
    slots.forEach((c) => setAngle(c, 180, 0))
    UI.intro = 'reveal'
    try {
      await revealTier()
      await dealIn()
    } catch (e) {
      if (e !== SKIP) {
        throw e
      }
      introEndState()
    }
    UI.intro = null
    settle()
  }

  // Cards are face up: apply a tap that came in during the deal; on phones keep one card open.
  function settle() {
    busy = false
    syncDock()
    const p = UI.pending
    UI.pending = null
    if (p != null) {
      select(p)
    } else if (
      UI.narrow &&
      game.state.phase === 'offer' &&
      game.state.selected < 0
    ) {
      select(1)
    }
    FX.idle()
    flushLatest()
  }

  // The phone's detail card fades out and back in with a new face; a fade
  // cut short (another tap, a refresh) leaves it shown.
  let fadeTimer = 0
  function stopFade() {
    if (!fadeTimer) {
      return
    }
    clearTimeout(fadeTimer)
    fadeTimer = 0
    detail.tilt.style.opacity = 1
  }

  function select(i) {
    const st = game.state
    // the slide is bound to the selected offer: no other can be selected
    if (st.phase !== 'offer' || held) {
      return
    }
    if (busy) {
      if (i >= 0) {
        UI.pending = i
      }
      return
    }
    // The pick is final: only 选这个 (or Enter on it) confirms, a second tap on the card does nothing.
    if (st.selected === i) {
      return
    }
    const wasShown = st.selected >= 0
    game.select(i)
    stopFade()
    if (i >= 0) {
      const aug = game.byId[st.offer[i]]
      if (UI.narrow && wasShown && !RM) {
        detail.tilt.style.opacity = 0
        fadeTimer = setTimeout(() => {
          fadeTimer = 0
          fillFace(detail, aug)
          detail.tilt.style.opacity = 1
        }, 170)
      } else {
        fillFace(detail, aug)
        detail.tilt.style.opacity = 1
      }
      detail.el.setAttribute('aria-label', aug.name)
    }
    setTm(420)
    layout()
    syncDock()
    let c = null
    if (i >= 0) c = UI.narrow ? detail : slots[i]
    if (c) {
      setTimeout(() => FX.sweep(c, 1000), UI.narrow ? 260 : 120)
    }
  }

  // The new three come from the server; the shuffle plays while it answers.
  // The answer may be the stored round as it stands instead: picked in
  // another tab (its claimed panel), or closed (the same three, no more
  // steps). No answer: the same three come back face up, and the state is
  // read again before anything can be picked.
  async function refresh() {
    if (busy || closed || unsure || held || !game.canRefresh()) {
      return
    }
    busy = true
    UI.pending = null
    stopFade()
    game.select(-1)
    syncDock()
    FX.reset()
    let lost = false
    const answer = opts.refresh().then(
      (a) => ({ a }),
      (e) => ({ e })
    )
    // The answer on the table; true once it is the claimed panel
    const land = async () => {
      const { a, e } = await answer
      if (gone) {
        return true
      }
      if (a && a.round.picked) {
        showClaimed(a.round)
        return true
      }
      if (a) {
        keepRound(a.round, a.open)
        game.apply(a.round)
      } else {
        if (e && e.refused && e.result === 'closed') {
          closed = true
        }
        lost = !(e && e.refused)
        opts.onRefreshFailed()
      }
      fillSlots()
      return false
    }
    if (RM) {
      slots.forEach((c) => {
        c.tilt.style.opacity = 0
      })
      await sleep(260)
      if (await land()) {
        return
      }
      layout(true)
      for (const c of slots) {
        c.tilt.style.opacity = 1
        await sleep(80)
      }
      await sleep(240)
    } else {
      setTm(380)
      layout()
      for (const c of slots) {
        flipTo(c, false)
        await sleep(70)
      }
      await sleep(500)
      setTm(320)
      UI.gathered = true
      UI.riffle = [-0.02, 0, 0.02]
      UI.z = [1, 2, 3]
      layout()
      await sleep(330)
      setTm(170)
      UI.riffle = [0.2, -0.17, 0.03]
      UI.z = [3, 1, 2]
      layout()
      await sleep(180)
      UI.riffle = [-0.14, 0.12, -0.04]
      UI.z = [2, 3, 1]
      layout()
      await sleep(180)
      UI.riffle = [0, 0, 0]
      layout()
      await sleep(150)
      if (await land()) {
        return
      }
      setTm(460)
      UI.gathered = false
      layout()
      await sleep(470)
      for (const c of slots) {
        flipTo(c, true)
        setTimeout(() => FX.sweep(c, 1100), 260)
        await sleep(110)
      }
      await sleep(620)
    }
    settle()
    if (lost) {
      void recheck()
    }
  }

  // 滑动选定: the pick goes to the server first, bound to the offer the slide
  // started on. The promise is the slide's: it springs back when this
  // rejects. A moment after the answer (the slide's 已选定), the chosen card
  // flies out as in the prototype. The answer may say otherwise: picked in
  // another tab (its claimed panel, no win played here), new offers or closed
  // (they go on the table and the slide springs back). No answer at all: the
  // state is read again before another pick can start.
  async function pick() {
    const st = game.state
    const id = st.selected >= 0 ? st.offer[st.selected] : null
    if (
      busy ||
      closed ||
      unsure ||
      st.phase !== 'offer' ||
      !id ||
      (held && held !== id)
    ) {
      held = null
      syncDock()
      throw new Error('nothing selected')
    }
    held = id
    picking = true
    busy = true
    UI.pending = null
    syncDock()
    FX.reset()
    let a
    try {
      a = await opts.pick(id)
    } catch (e) {
      picking = false
      held = null
      busy = false
      if (e && e.refused && e.result === 'closed') {
        closed = true
      }
      syncDock()
      FX.idle()
      if (!(e && e.refused)) {
        void recheck()
      }
      throw e
    }
    picking = false
    held = null
    const r = a.round
    if (gone) {
      return r
    }
    if (r.picked === id) {
      keepRound(r, a.open)
      setTimeout(
        () => {
          if (!gone) {
            void confirm(r)
          }
        },
        RM ? 0 : 700
      )
      return r
    }
    busy = false
    if (r.picked) {
      showClaimed(r)
      throw new Error('picked elsewhere')
    }
    reconcile(r, a.open)
    FX.idle()
    throw new Error('the pick did not stand')
  }
  async function confirm(r) {
    const st = game.state
    const moved = r.offer.join() !== st.offer.join()
    const id = game.take(r),
      aug = game.byId[id]
    // refreshed in another tab before this pick: its three, as stored
    if (moved) {
      fillSlots()
      layout(true)
    }
    syncDock()
    FX.reset()
    fillFace(detail, aug)
    els.result.classList.remove('show')
    els.body.innerHTML = resultHTML(aug, st)
    panelChanged()
    markPicked()
    els.title.classList.add('out')
    setTimeout(() => {
      els.title.textContent = '年度奖励'
      els.title.classList.remove('out')
    }, 300)
    const all = [...slots, detail]
    if (RM) {
      all.forEach((c) => {
        c.tilt.style.opacity = 0
      })
      await sleep(260)
      UI.flown = true
      layout(true)
      chosenCard().tilt.style.opacity = 1
      await sleep(280)
    } else if (UI.narrow) {
      detail.tilt.style.opacity = 0
      setTm(620)
      UI.flown = true
      layout()
      setTimeout(() => {
        detail.tilt.style.opacity = 1
      }, 300)
      await sleep(660)
    } else {
      setTm(720)
      UI.flown = true
      layout()
      await sleep(760)
    }
    const cc = chosenCard()
    await lockIn(cc, true)
    cc.el.classList.add('locked')
    els.result.classList.add('show')
    await runResult(aug, st)
    busy = false
    syncDock()
    opts.onFocus('take')
    FX.idle()
    flushLatest()
  }

  /* ===== result panels ===== */
  // A payout as pay-bridge has it (api.ts toPaid): 已到账 only once it is bound
  const wordOf = (paid) => {
    if (paid === 'done' || paid === 'none') return '已到账'
    if (paid === 'paying') return '发放中'
    return '待发放'
  }
  const paidWord = (st) => wordOf(st.paid)
  // 对冲基金: how long its top-up bonus lasts, when that is not the usual days
  const hedgeDays = (h) =>
    h && h.bonus_days && h.bonus_days !== VALID_DAYS ? h.bonus_days : 0
  // 对冲基金 after its top-up: the bonus, a payout of its own, as the parts of a line
  function hedgeLine(h) {
    if (h.state === 'expired') return ['充值加赠已过期']
    // the top-up's own bonus was larger: the hedge is used up, nothing more comes
    if (h.paid === 'none' || h.bonus_usd === 0) {
      return ['这笔充值的赠送已超过对冲基金，不再加赠']
    }
    const bonus = h.bonus_usd == null ? '' : ' $' + h.bonus_usd
    const paid = h.paid || (h.state === 'paid' ? 'done' : 'waiting')
    const days = hedgeDays(h)
    return [
      '充值加赠' + bonus + ' · ' + wordOf(paid),
      days ? days + ' 天有效' : '',
    ]
  }
  const dayOf = taipeiDay
  // A line's parts, joined so that it breaks only between them
  const parts = (...xs) =>
    xs
      .filter(Boolean)
      .map((x) => '<span class="nw">' + x + '</span>')
      .join(' · ')
  const passed = (s) => s != null && s * 1000 <= Date.now()
  const usd = (n) => '$' + Math.round(n * 100) / 100
  // 意料之中的意外: a later roll shows its day, and once due its faces, paid or not
  const rollChip = (d, g) => {
    if (g && g.dice) {
      return [
        '<span class="faces">' +
          g.dice.map((n) => smallIcon(DIE[n])).join('') +
          '</span>',
        usd(g.amount_usd) + ' ' + wordOf(g.paid),
      ]
    }
    const when = g
      ? '<span class="num">' + dayOf(g.due_at) + '</span>'
      : '<span class="num">' + d + '</span> 天后'
    return [smallIcon(ICON.dice), when + '再掷']
  }
  // A parcel or a pouch: its day until it falls due, then its payout's word
  const laterChip = (icon, g, each) => {
    const amount = usd(g.amount_usd == null ? each : g.amount_usd)
    return [
      smallIcon(icon),
      g.paid === 'later'
        ? '<span class="num">' + dayOf(g.due_at) + '</span> ' + amount
        : amount + ' ' + wordOf(g.paid),
    ]
  }
  const laterOf = (r, kind) =>
    ((r && r.later) || []).filter((g) => g.kind === kind)
  // DD街区 not opened, and its days to open it are over
  const shopShut = (s) =>
    !!s &&
    !s.ends_at &&
    s.open_until != null &&
    s.open_until * 1000 <= Date.now()
  const tag = (st) =>
    '<div class="rs-tag">' + paidWord(st) + ' · ' + VALID_DAYS + ' 天有效</div>'
  function nextChips(items) {
    return (
      '<div class="rs-next">' +
      items
        .map(
          (t) => '<span class="it">' + t[0] + '<span>' + t[1] + '</span></span>'
        )
        .join('') +
      '</div>'
    )
  }
  const smallIcon = (s) => s.replace('<svg ', '<svg width="24" height="24" ')
  function resultHTML(aug, st) {
    const p = aug.p
    let h =
      '<div class="rs-kicker"><i class="gemlet' +
      (aug.tier === 'g' ? ' g' : '') +
      '"></i><span>' +
      esc(aug.name) +
      '</span></div>'
    switch (aug.id) {
      case 'credit66':
      case 'credit33':
        h +=
          '<div class="rs-row"><div class="rs-ico">' +
          ICON.coins +
          '</div><div><div class="rs-big" data-count="' +
          p.credit +
          '">$0</div>' +
          tag(st) +
          '</div></div>'
        break
      case 'hedge':
        h +=
          '<div class="rs-row"><div class="rs-ico">' +
          ICON.chart +
          '</div><div><div class="rs-big" data-count="' +
          p.credit +
          '">$0</div>' +
          tag(st) +
          '</div></div>' +
          '<div class="rs-box"><div class="rs-line">' +
          hedgeOffer(p, false).split(' · ')[0] +
          '<br><span class="s">' +
          parts(
            hedgeFlat(p) ? '' : '最多 $' + p.cap,
            p.bonusDays ? p.bonusDays + ' 天有效' : '',
            p.days + ' 天内'
          ) +
          '</span></div>' +
          WALLET_SLOT +
          '</div>' +
          '<div class="rs-line s">该笔充值不退款</div>'
        break
      case 'egg':
        h +=
          '<div class="rs-row"><div class="rs-egg">' +
          ICON.egg +
          '</div><div class="rs-head"><span class="n">$' +
          p.prize +
          '</span><small>约一个月 GPT Plus 用量</small></div></div>' +
          '<div class="cnt-row"><span>' +
          p.within +
          ' 天内喂食日</span><span class="n">0/' +
          p.feeds +
          '</span></div><div class="bar">' +
          Array.from(
            { length: p.feeds },
            (_, i) => '<i' + (i === 0 ? ' class="next"' : '') + '></i>'
          ).join('') +
          '</div>' +
          '<div class="rs-line">喂食日：当天用满 $' +
          p.feedSpend +
          '</div>' +
          '<div class="rs-line s">没喂满：$' +
          p.crack +
          ' + 每个喂食日 $' +
          p.perFeed +
          '</div>'
        break
      case 'lux':
        h +=
          '<div class="rs-row"><div class="parcel">' +
          PARCEL_LAYERS +
          '</div><div><div class="rs-big" data-count="' +
          p.each +
          '">$0</div>' +
          tag(st) +
          '</div></div>' +
          nextChips(
            p.later.map((d) => [
              smallIcon(ICON.parcel),
              '<span class="num">' + d + '</span> 天后 $' + p.each,
            ])
          )
        break
      case 'dice':
        h +=
          '<div class="dice">' +
          st.dice
            .map(() => '<span class="die">' + DIE[1] + '</span>')
            .join('') +
          '</div>' +
          '<div class="sum" id="dsum"></div>' +
          '<div class="rs-big sm-gap" id="dwin">$0</div>' +
          tag(st) +
          nextChips(
            p.later.map((d) => [
              smallIcon(ICON.dice),
              '<span class="num">' + d + '</span> 天后再掷',
            ])
          )
        break
      case 'dd':
        h +=
          '<div class="rs-row"><div class="rs-ico">' +
          ICON.shop +
          '</div><div id="ddbox">' +
          SHOP_SLOT +
          '</div></div>' +
          '<div class="rs-line" id="ddline">开店后 ' +
          p.hours +
          ' 小时全场 1 折</div>' +
          '<div class="rs-line s">照常扣费，结束返 90% · 最多返 $' +
          p.cap +
          '</div>' +
          '<div class="rs-line s" id="ddwhen">' +
          p.openWithin +
          ' 天内可开店</div>'
        break
      case 'tree':
        h +=
          '<div class="rs-row"><div class="rs-ico lg">' +
          ICON.tree +
          '</div><div><div class="rs-big" data-count="' +
          p.credit +
          '">$0</div>' +
          tag(st) +
          '</div></div>' +
          '<div class="cnt-row"><span>使用日</span><span class="n">0/' +
          p.maxDays +
          '</span></div>' +
          '<div class="leaves">' +
          Array.from(
            { length: p.maxDays },
            () => '<span class="leaf">' + LEAF_OFF + '</span>'
          ).join('') +
          '</div>' +
          '<div class="rs-line">每个使用日 +$' +
          p.daily +
          '，最多 ' +
          p.maxDays +
          ' 天</div>' +
          '<div class="rs-line s">使用日：当天用满 $' +
          p.daySpend +
          '</div>'
        break
      case 'bet':
        h =
          '<div class="rs-bet">' +
          h +
          '<div class="coinzone"><div class="coinshadow"></div><div class="toss"><div class="coin"><div class="cf">' +
          COIN_FRONT +
          '</div><div class="edge"></div><div class="cb">' +
          COIN_BACK +
          '</div></div></div></div>' +
          '<div class="rs-out"><span class="rs-side" id="bside">抛硬币</span></div>' +
          '<div class="rs-big" id="btotal">共得 <span data-count="' +
          p.credit +
          '">$0</span></div><div class="rs-out" id="btag">' +
          tag(st) +
          '</div></div>'
        break
      case 'greed': {
        const sched = Array.from({ length: p.later }, (_, k) => [
          smallIcon(ICON.pouch),
          '<span class="num">' + p.every * (k + 1) + '</span> 天后 $' + p.each,
        ])
        h +=
          '<div class="rs-row"><div class="rs-ico">' +
          ICON.pouch +
          '</div><div><div class="rs-big" data-count="' +
          p.each +
          '">$0</div>' +
          tag(st) +
          '</div></div>' +
          nextChips(sched) +
          '<div class="rs-line s">共 ' +
          (1 + p.later) +
          ' 次，合计 $' +
          p.each * (1 + p.later) +
          '</div>'
        break
      }
    }
    return h
  }
  function doneHTML(aug, st, r) {
    const p = aug.p
    // What came at the pick: the config's, or the server's coin and dice.
    const amt = creditedNow(aug, st)
    const later = (arr) => arr.join(' 天和 ') + ' 天后'
    let big = '<div class="rs-big">$' + amt + '</div>',
      line = '',
      extra = ''
    switch (aug.id) {
      case 'credit66':
      case 'credit33':
        line = paidWord(st) + ' · ' + VALID_DAYS + ' 天有效'
        break
      case 'hedge': {
        const h = r && r.hedge
        if (h && h.state !== 'open') {
          line = parts(paidWord(st), ...hedgeLine(h))
          break
        }
        line = parts(
          paidWord(st),
          ...hedgeOffer(p, false).split(' · '),
          hedgeDays(h) ? hedgeDays(h) + ' 天有效' : '',
          h && h.until ? '截至 ' + dayOf(h.until) : p.days + ' 天内'
        )
        extra = '<div class="rs-act">' + WALLET_SLOT + '</div>'
        break
      }
      // Nothing is credited until it hatches or cracks: the egg, and its feeding days.
      case 'egg': {
        const e = r && r.egg
        const need = (e && e.need) || p.feeds
        const fed = '喂食日 ' + Math.min(need, (e && e.feeds) || 0) + '/' + need
        const out = e && e.settled ? e.payout : null
        if (out && out.amount_usd != null) {
          big = '<div class="rs-big">' + usd(out.amount_usd) + '</div>'
          line =
            out.amount_usd >= p.prize
              ? parts(wordOf(out.paid), '已孵出')
              : parts(wordOf(out.paid), '没喂满，蛋裂开了', fed)
          break
        }
        big = '<div class="rs-egg rs-egg-sm">' + ICON.egg + '</div>'
        // its window over, the payout not worked out yet: no past day as a deadline
        if (e && (e.settled || passed(e.until))) {
          line = parts('孵化结算中', fed)
        } else if (e && e.until) {
          line = parts('待孵出', fed, '截至 ' + dayOf(e.until))
        } else {
          line = parts('待孵出', p.within + ' 天内' + fed)
        }
        break
      }
      case 'lux': {
        const parcels = laterOf(r, 'parcel')
        if (!parcels.length) {
          line = paidWord(st) + ' · ' + later(p.later) + '各 $' + p.each
          break
        }
        line = paidWord(st)
        extra = nextChips(parcels.map((g) => laterChip(ICON.parcel, g, p.each)))
        break
      }
      case 'dice': {
        const rolls = laterOf(r, 'dice')
        if (!rolls.length) {
          line = paidWord(st) + ' · ' + later(p.later) + '再掷'
          break
        }
        line = paidWord(st)
        extra = nextChips(p.later.map((d, k) => rollChip(d, rolls[k])))
        break
      }
      case 'dd': {
        big = '<div class="rs-big">1 折</div>'
        const shop = r && r.shop
        /* the shop's line: still to open (until its day), its clock, or what it returned */
        let shopLine = p.openWithin + ' 天内可开店'
        if (clockEnd) {
          shopLine = clockLeft() > 0 ? ddRunning() : ddEnded(r)
        } else if (shopShut(shop)) {
          shopLine = '开店期已过'
        } else if (shop && shop.open_until) {
          shopLine = '开店截至 ' + dayOf(shop.open_until)
        }
        line = '<span id="ddline">' + shopLine + '</span>'
        if (!clockEnd && !shopShut(shop)) {
          extra = '<div class="rs-act" id="ddbox">' + SHOP_SLOT + '</div>'
        }
        break
      }
      case 'tree': {
        const t = r && r.tree
        if (!t) {
          line = parts(
            paidWord(st),
            '每个使用日 +$' + p.daily + '，最多 ' + p.maxDays + ' 天'
          )
          break
        }
        // the use days count until its day; their payouts may come after it.
        // Two lines in the same colour: no grey helper text.
        const ended = !t.settled && passed(t.until)
        line = parts(
          paidWord(st),
          '使用日 ' + Math.min(t.days, t.max) + '/' + t.max,
          ended ? '使用日结算中' : '',
          t.until && !t.settled && !ended ? '截至 ' + dayOf(t.until) : ''
        )
        extra =
          '<div class="rs-line more">' +
          (t.paid_usd || t.waiting_usd
            ? parts(
                '使用日已得 ' + usd(t.paid_usd),
                t.waiting_usd ? usd(t.waiting_usd) + ' 待发放' : ''
              )
            : parts('每个使用日 +$' + p.daily + '，最多 ' + t.max + ' 天')) +
          '</div>'
        break
      }
      case 'bet': {
        let side = ''
        if (amt === p.credit + p.heads) side = '正面'
        else if (amt === p.credit + p.tails) side = '反面'
        big = '<div class="rs-big">共得 $' + amt + '</div>'
        line =
          (side ? side + ' · ' : '') +
          paidWord(st) +
          ' · ' +
          VALID_DAYS +
          ' 天有效'
        break
      }
      case 'greed': {
        const pouches = laterOf(r, 'pouch')
        if (!pouches.length) {
          line =
            paidWord(st) +
            ' · 之后每 ' +
            p.every +
            ' 天 $' +
            p.each +
            '，共 ' +
            (1 + p.later) +
            ' 次'
          break
        }
        line = paidWord(st)
        extra = nextChips(pouches.map((g) => laterChip(ICON.pouch, g, p.each)))
        break
      }
    }
    return (
      '<div class="rs-kicker"><i class="gemlet' +
      (aug.tier === 'g' ? ' g' : '') +
      '"></i><span>' +
      esc(aug.name) +
      '</span></div>' +
      big +
      '<div class="rs-line">' +
      line +
      '</div>' +
      extra
    )
  }
  const ddRunning = () =>
    '1 折进行中 · <span class="rs-clockline" data-clock>' +
    fmtClock(clockLeft()) +
    '</span>'
  // After the 48 hours: the rebate, once pay-bridge has worked it out.
  function ddEnded(r) {
    const b = r && r.shop && r.shop.rebate
    if (!b) {
      return '1 折已结束 · 返现结算中'
    }
    if (b.paid === 'done' || b.paid === 'none') {
      return '1 折已结束 · 已返 ' + usd(b.amount_usd || 0)
    }
    return '1 折已结束 · 返现 ' + usd(b.amount_usd || 0) + ' ' + wordOf(b.paid)
  }
  // 去充值 and 开店 are React's glass buttons, put into these slots.
  const WALLET_SLOT = '<span class="rs-slot" data-slot="wallet"></span>'
  const SHOP_SLOT = '<span class="rs-slot" data-slot="shop"></span>'
  // Dollars credited when the result appears (later payouts, the egg and the shop are not counted).
  function creditedNow(aug, st) {
    const p = aug.p
    switch (aug.id) {
      case 'credit66':
      case 'credit33':
      case 'hedge':
      case 'tree':
        return p.credit
      case 'lux':
      case 'greed':
        return p.each
      case 'dice':
        return st.dice ? diceWin(st) : 0
      case 'bet':
        return st.coin ? betTotal(st) : p.credit
      default:
        return 0
    }
  }
  const betTotal = (st) => {
    const p = game.byId.bet.p
    return p.credit + (st.coin === 'heads' ? p.heads : p.tails)
  }
  const diceSum = (st) => st.dice.reduce((a, b) => a + b, 0)
  const diceWin = (st) => diceSum(st) * game.byId.dice.p.per

  function countUp(el, to, dur, from) {
    if (RM) {
      el.textContent = '$' + to
      return Promise.resolve()
    }
    dur = dur || 1100
    from = from || 0
    return new Promise((res) => {
      const t0 = performance.now()
      const f = (t) => {
        const p = Math.min(1, (t - t0) / dur),
          e = 1 - Math.pow(1 - p, 3)
        el.textContent = '$' + Math.round(from + (to - from) * e)
        if (p < 1) {
          requestAnimationFrame(f)
        } else {
          res()
        }
      }
      requestAnimationFrame(f)
    })
  }
  let clockEnd = 0,
    clockTimer = 0
  const clockLeft = () => Math.max(0, clockEnd - Date.now())
  function fmtClock(ms) {
    const t = Math.ceil(ms / 1000),
      h = Math.floor(t / 3600),
      m = Math.floor((t % 3600) / 60),
      s = t % 60
    return (
      String(h).padStart(2, '0') +
      ':' +
      String(m).padStart(2, '0') +
      ':' +
      String(s).padStart(2, '0')
    )
  }
  // The 48 hours end when pay-bridge says: ends_at of the shop it opened.
  function startClock(endMs) {
    clockEnd = endMs
    clearInterval(clockTimer)
    if (clockLeft() <= 0) {
      return
    }
    clockTimer = setInterval(() => {
      const txt = fmtClock(clockLeft())
      root.querySelectorAll('[data-clock]').forEach((n) => {
        n.textContent = txt
      })
      if (clockLeft() <= 0) {
        clearInterval(clockTimer)
        shopEnded()
      }
    }, 1000)
  }
  // The 48 hours ran out while the panel is up: the line says so, and the
  // round is read again for the rebate (pay-bridge works it out after).
  function shopEnded() {
    const line = els.body.querySelector('#ddline')
    if (line) {
      line.innerHTML = ddEnded(cur)
    }
    const box = els.body.querySelector('#ddbox')
    if (box && box.querySelector('[data-clock]')) {
      box.innerHTML = '<div class="rs-tag">返现结算中</div>'
    }
    opts.onShopEnded()
  }
  // 开店: the shop opens on the server; the promise is the button's. The
  // answer may be a shop too late to open, or one opened elsewhere and over.
  async function openShop() {
    const p = game.byId.dd.p
    if (clockEnd || !els.body.querySelector('#ddbox')) {
      return
    }
    const r = await opts.shop()
    if (gone || clockEnd) {
      return
    }
    const s = r.shop
    if (!s || (!s.ends_at && !shopShut(s))) {
      throw new Error('the shop did not open')
    }
    keepRound(r)
    if (s.ends_at) {
      startClock(s.ends_at * 1000)
    }
    if (game.state.phase === 'done') {
      // Claimed panel: the button goes, the line becomes the running clock.
      redrawDone()
      return
    }
    const box = els.body.querySelector('#ddbox')
    if (!box) {
      return
    }
    if (!s.ends_at || clockLeft() <= 0) {
      box.remove()
      els.body.querySelector('#ddline').innerHTML = s.ends_at
        ? ddEnded(r)
        : '开店期已过'
      els.body.querySelector('#ddwhen')?.remove()
      panelChanged()
      return
    }
    // The refund is paid after the 48 hours, so the badge says 待返.
    box.innerHTML =
      '<div class="rs-big rs-clock" data-clock>' +
      fmtClock(clockLeft()) +
      '</div><div class="rs-tag">待返 $0</div>'
    els.body.querySelector('#ddline').textContent = p.hours + ' 小时内全场 1 折'
    const w = els.body.querySelector('#ddwhen')
    if (w) {
      w.remove()
    }
    panelChanged()
  }
  async function tossCoin(side) {
    const zone = els.body.querySelector('.coinzone'),
      coin = zone.querySelector('.coin')
    const end = side === 'heads' ? 0 : 180
    if (RM) {
      coin.style.transform = 'rotateX(' + end + 'deg)'
      return sleep(200)
    }
    void coin.offsetWidth
    zone.classList.add('tossing')
    coin.style.transition = 'transform 1600ms cubic-bezier(.2,.62,.3,1)'
    coin.style.transform = 'rotateX(' + (1800 + end) + 'deg)'
    await sleep(1640)
  }
  async function rollDice(st) {
    const box = els.body.querySelector('.dice'),
      dice = [...box.querySelectorAll('.die')]
    if (!RM) {
      box.classList.add('rolling')
      const rng = mulberry32(SEED + 99),
        t0 = performance.now()
      while (performance.now() - t0 < 1400) {
        dice.forEach((d) => {
          d.innerHTML = DIE[1 + Math.floor(rng() * 6)]
        })
        await sleep(80)
      }
      box.classList.remove('rolling')
    }
    dice.forEach((d, i) => {
      d.innerHTML = DIE[st.dice[i]]
    })
    const per = game.byId.dice.p.per
    els.body.querySelector('#dsum').innerHTML =
      st.dice.join(' + ') +
      ' = <span class="num">' +
      diceSum(st) +
      '</span> 点 × $' +
      per
    await countUp(els.body.querySelector('#dwin'), diceWin(st), 900)
  }
  async function runResult(aug, st) {
    const P = els.body
    if (aug.id === 'lux') {
      const box = P.querySelector('.parcel')
      if (!RM) {
        await sleep(200)
        box.classList.add('shake')
        await sleep(520)
      }
      box.classList.add('open')
    }
    const counts = [...P.querySelectorAll('[data-count]')].map((el) =>
      countUp(el, +el.dataset.count)
    )
    if (aug.id === 'dice') {
      await rollDice(st)
      return
    }
    if (aug.id === 'bet') {
      await Promise.all(counts)
      await sleep(RM ? 0 : 280)
      await tossCoin(st.coin)
      const p = aug.p,
        heads = st.coin === 'heads'
      P.querySelector('#bside').innerHTML =
        (heads ? '正面' : '反面') +
        ' <span class="num">+$' +
        (heads ? p.heads : p.tails) +
        '</span>'
      P.querySelector('.rs-out').classList.add('show')
      P.querySelector('#btag').classList.add('show')
      await countUp(
        P.querySelector('#btotal [data-count]'),
        betTotal(st),
        900,
        p.credit
      )
      return
    }
    await Promise.race([Promise.all(counts), sleep(700)])
  }

  // 收下: reads the round back from the server (the promise is the button's),
  // then turns the result into the claimed panel.
  async function finish() {
    const st = game.state
    if (busy || st.phase !== 'result') {
      throw new Error('nothing to take')
    }
    busy = true
    syncDock()
    let r
    try {
      r = await opts.reload()
    } catch (e) {
      busy = false
      syncDock()
      throw e
    }
    void claimedPanel(r)
    return r
  }
  async function claimedPanel(r) {
    const st = game.state
    const aug = game.byId[st.chosen]
    keepRound(r)
    game.finish()
    // the payout as it stands now, read back for 收下
    st.paid = r.paid
    syncDock()
    els.result.classList.remove('show')
    await sleep(RM ? 120 : 320)
    if (r.shop && r.shop.ends_at && !clockEnd) {
      startClock(r.shop.ends_at * 1000)
    }
    els.body.innerHTML = doneHTML(aug, st, r)
    panelChanged()
    setTm(560)
    layout(RM)
    await sleep(RM ? 0 : 480)
    ;[slots[st.selected], detail].forEach((c) =>
      c.el.classList.add('locked', 'claimed')
    )
    els.result.classList.add('show')
    busy = false
    syncDock()
    opts.onFocus('back')
    flushLatest()
  }
  function redrawDone() {
    const st = game.state
    els.body.innerHTML = doneHTML(game.byId[st.chosen], st, cur)
    panelChanged()
  }
  // A round picked before (this visit, another tab, another visit): the
  // claimed end state at once, whatever was on the table.
  function showClaimed(r) {
    const aug = game.byId[r.picked]
    keepRound(r)
    unsure = ''
    held = null
    stopFade()
    game.restore(r)
    if (r.shop && r.shop.ends_at && !clockEnd) {
      startClock(r.shop.ends_at * 1000)
    }
    fillFace(slots[0], aug)
    fillFace(detail, aug)
    UI.pending = null
    UI.gathered = false
    UI.riffle = [0, 0, 0]
    UI.tier = 'gone'
    UI.dealt = [true, true, true]
    UI.flown = true
    slots.forEach((c) => {
      setAngle(c, 0, 0)
      c.tilt.style.opacity = 1
      c.el.classList.remove('locking', 'bursting')
    })
    detail.tilt.style.opacity = 1
    FX.get(slots[0])
    FX.get(detail)
    markTier()
    markPicked()
    els.title.textContent = '年度奖励'
    els.body.innerHTML = doneHTML(aug, game.state, r)
    panelChanged()
    busy = false
    syncDock()
    layout(true)
    root.classList.add('noanim')
    ;[slots[0], detail].forEach((c) => c.el.classList.add('locked', 'claimed'))
    els.result.classList.add('show')
    void root.offsetWidth
    root.classList.remove('noanim')
    FX.idle()
  }

  /* ===== a round from outside ===== */
  // What stands now: kept, and for an open round whether steps are closed
  function keepRound(r, open) {
    cur = r
    shown = JSON.stringify(r)
    if (open !== undefined || r.picked) {
      closed = !open && !r.picked
    }
  }
  // A round read again (the overlay reopened, a step's answer lost, the
  // shop's end) replaces what shows, unless it is what shows already.
  function reconcile(r, open) {
    unsure = ''
    const st = game.state
    const same =
      JSON.stringify(r) === shown &&
      (open === undefined || closed === (!open && !r.picked))
    if (same) {
      syncDock()
      return
    }
    if (r.picked) {
      if (st.phase === 'offer') {
        showClaimed(r)
      } else if (st.phase === 'done' && r.picked === st.chosen) {
        keepRound(r)
        st.paid = r.paid
        if (r.shop && r.shop.ends_at && !clockEnd) {
          startClock(r.shop.ends_at * 1000)
        }
        redrawDone()
        layout(true)
      }
      // between the pick and 收下: 收下 reads it again
      return
    }
    if (st.phase !== 'offer') {
      return
    }
    const moved =
      r.offer.join() !== st.offer.join() ||
      r.refreshes_left !== st.refreshesLeft
    keepRound(r, open)
    if (moved) {
      game.apply(r)
      fillSlots()
      layout(true)
      if (UI.narrow) {
        select(1)
      }
    }
    syncDock()
  }
  function update(r, open) {
    if (gone) {
      return
    }
    if (busy) {
      latest = [r, open]
      return
    }
    reconcile(r, open)
  }
  function flushLatest() {
    if (!latest || busy || gone) {
      return
    }
    const [r, open] = latest
    latest = null
    reconcile(r, open)
  }
  // No answer to a step, so it may have been stored: nothing can be picked
  // until the state is read again. Three tries, then the hint says so.
  async function recheck() {
    unsure = '没收到结果，正在重新读取…'
    syncDock()
    for (const wait of [0, 1500, 4000]) {
      await sleep(wait)
      if (gone || !unsure) {
        return
      }
      let s
      try {
        s = await opts.reread()
      } catch {
        continue
      }
      if (gone || !unsure) {
        return
      }
      if (s.round) {
        update(s.round, s.open)
      }
      unsure = ''
      syncDock()
      return
    }
    unsure = '没确认到结果，请关闭后重新打开'
    syncDock()
  }
  // The slide is touched: the selected offer is bound to it, and no other
  // card can be selected, until it lets go or the pick has its answer.
  function hold(on) {
    const st = game.state
    if (on) {
      if (!busy && !held && st.phase === 'offer' && st.selected >= 0) {
        held = st.offer[st.selected]
      }
    } else if (!picking) {
      held = null
    }
    syncDock()
  }

  /* ===== input ===== */
  function bindPointer(c, onTap) {
    let rect = null,
      rectAt = 0
    c.el.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch') {
        rect = c.el.getBoundingClientRect()
        rectAt = performance.now()
      }
    })
    c.el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch' || busy) {
        return
      }
      const st = game.state
      const allowed =
        st.phase === 'offer' ? c !== detail || UI.narrow : c === chosenCard()
      if (!allowed) {
        return
      }
      const now = performance.now()
      if (!rect || now - rectAt > 250) {
        rect = c.el.getBoundingClientRect()
        rectAt = now
      }
      FX.hover(c, e, rect)
    })
    c.el.addEventListener('pointerleave', () => FX.leave(c))
    c.el.addEventListener('click', (e) => {
      e.stopPropagation()
      onTap()
    })
    c.el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        e.stopPropagation()
        onTap()
      }
    })
  }
  slots.forEach((c, i) => bindPointer(c, () => select(i)))
  bindPointer(detail, () => {})
  on(els.stage, 'click', (e) => {
    if (e.target.closest('.card,.result')) {
      return
    }
    if (
      game.state.phase === 'offer' &&
      game.state.selected >= 0 &&
      !busy &&
      !UI.narrow
    ) {
      select(-1)
    }
  })
  // Keys reach the scene only while its overlay is open. Escape that the scene
  // uses (skipping the intro, letting go of a card) does not also close it.
  // No Enter to pick: the pick is the slide's alone.
  on(document, 'keydown', (e) => {
    if (!opts.active()) {
      return
    }
    if (
      UI.intro === 'reveal' &&
      (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape')
    ) {
      e.preventDefault()
      e.stopPropagation()
      skipIntro()
      return
    }
    if (e.target.closest && e.target.closest('button,[role="slider"],a')) {
      return
    }
    const st = game.state
    if (st.phase !== 'offer' || busy) {
      return
    }
    if (e.key === 'Escape' && st.selected >= 0 && !UI.narrow) {
      e.stopPropagation()
      select(-1)
    } else if (e.key === '1' || e.key === '2' || e.key === '3') {
      select(+e.key - 1)
    } else if (e.key === 'r' || e.key === 'R') {
      refresh()
    }
  })
  let rz = 0
  on(window, 'resize', () => {
    cancelAnimationFrame(rz)
    rz = requestAnimationFrame(() => {
      layout(true)
      if (
        UI.narrow &&
        !busy &&
        game.state.phase === 'offer' &&
        game.state.selected < 0
      ) {
        select(1)
      }
    })
  })

  if (round0.picked) {
    showClaimed(round0)
  } else {
    on(root, 'pointerdown', skipIntro, true)
    intro()
  }

  function destroy() {
    gone = true
    FX.stop()
    clearInterval(clockTimer)
    clearTimeout(fadeTimer)
    cancelAnimationFrame(rz)
    offs.forEach((off) => off())
    els.table.innerHTML = ''
    els.body.innerHTML = ''
  }
  return { refresh, pick, hold, update, finish, openShop, destroy }
}
