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
 * The 年度卡包's cards: one account's report in, SVG strings out. Each card is
 * one picture of 1080 x 1440 and the picture is a nameplate, each card of a
 * metal of its own: cobalt, emerald, bronze, violet, red, silver and gold;
 * the cover, the back plate and the cards' backs are black (the gold card's
 * back is gold). From the top: the
 * maker's line, an emblem engraved from the account's own numbers, the card's
 * name, its headline, a band of three stamped fields (a name over its value)
 * and the owner's line. The emblem stands in a window sunk into the plate,
 * of a shape of its own on each card, and the window's floor is worked as a
 * watch dial is; the words stay on the brushed face. Three cards set their
 * words another way (see CARDS).
 * A nine-picture post shows each picture as its centre square (rows 180 to
 * 1260): the emblem, its window, the name, the headline and the fields all
 * sit inside that square. No DOM besides an optional canvas for measuring text.
 */
export const CARD_W = 1080
export const CARD_H = 1440
const W = CARD_W,
  H = CARD_H,
  M = 84,
  TAU = Math.PI * 2
/* where an emblem sits */
const C = { x: 540, y: 508, R: 288 }
/* the rows of a card's words: the maker's line, the card's name, its headline's baseline,
   the band of fields (its top rule, the names, the values, its bottom rule), the owner's line.
   A chat app shows a card in a grid of nine as its middle square, rows 180 to 1260: all but the
   maker's and the owner's lines stand inside it. */
const ROW = {
  head: 140,
  name: 866,
  hero: 1046,
  band: 1098,
  label: 1142,
  value: 1204,
  bandEnd: 1226,
  foot: 1336,
}
/* a card laid the other way up: its words move up by LIFT, its emblem down by DROP */
const LIFT = -608,
  DROP = 426
/* the three line weights of the set */
const HAIR = 2,
  LINE = 4,
  BOLD = 8
const f = (n) => String(Math.round(n * 100) / 100)
const esc = (s) =>
  String(s).replaceAll(
    /[&<>"]/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]
  )
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi)
/* a = 0 at the top, clockwise */
const P = (cx, cy, r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)]
const pt = (p) => `${f(p[0])} ${f(p[1])}`
const line = (a, b, attr) => `<path d="M${pt(a)}L${pt(b)}" ${attr}/>`
const circle = (cx, cy, r, attr) =>
  `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" ${attr}/>`

/* ---------- plates ---------- */
const SKINS = {
  night: {
    plate: ['#2C2B31', '#131216'],
    ink: '#EFEBE0',
    ink2: 'rgba(239,235,224,.6)',
    ink3: 'rgba(239,235,224,.3)',
    accent: 'url(#foil)',
    turn: 'rgba(58,36,6,.36)',
    coin: 'rgba(52,32,6,.82)',
    text: '#F5F2E9',
    sub: 'rgba(245,242,233,.82)',
    mark: 'rgba(245,242,233,.6)',
    hole: '#060607',
    screw: ['#4A4950', '#17161A'],
    struck: 'rgba(206,202,192,.5)',
    shade: ['#000', 0.9],
    lip: ['#fff', 0.24],
    brush: [0.17, 0.34],
    sheen: 0.11,
    vig: ['#000', 0.34],
    edge: [0.3, 0.6],
  },
  gold: {
    plate: ['#E3C06C', '#BC9443'],
    ink: '#33210A',
    ink2: 'rgba(51,33,10,.64)',
    ink3: 'rgba(51,33,10,.38)',
    accent: '#33210A',
    turn: 'rgba(51,33,10,.3)',
    text: '#33210A',
    sub: '#3D2810',
    /* small letters cut in gold: a deep shade and a thin lip, or the light eats their hairlines */
    fine: [0.62, 0.14],
    mark: 'rgba(51,33,10,.66)',
    hole: '#1B1306',
    screw: ['#F1D78F', '#8E6A26'],
    struck: 'rgba(60,38,8,.6)',
    shade: ['#4A300B', 0.5],
    lip: ['#FFF6D6', 0.8],
    brush: [0.42, 0.26],
    sheen: 0.34,
    vig: ['#5A3A0A', 0.46],
    edge: [0.6, 0.4],
  },
  /* an emblem alone, as the mask of the light that runs along its lines */
  etch: {
    ink: '#fff',
    ink2: 'rgba(255,255,255,.6)',
    ink3: 'rgba(255,255,255,.3)',
    accent: '#fff',
    turn: 'rgba(0,0,0,.3)',
    hole: '#fff',
    mask: true,
  },
}

/* ---------- a metal of its own for each card ---------- */
/* A coloured plate is worked like a watch dial where its emblem stands:
   finish: how the metal is worked there, a key of FINISH;
   inlay: the window sunk round the emblem that holds the finish, a key of INLAY; without one the finish covers the plate;
   well: the window's floor, from light to dark;
   em: the emblem moved by (x, y) and scaled to stand in its window. */
/* the dark metals keep the night plate's ivory engraving and gold inlay; their screws are steel */
const deep = (plate, hole, more) => ({
  ...SKINS.night,
  plate,
  hole,
  screw: ['#D9DCE1', '#5C6069'],
  brush: [0.2, 0.3],
  sheen: 0.17,
  vig: ['#000', 0.42],
  ...more,
})
Object.assign(SKINS, {
  cobalt: deep(['#2B55C4', '#101F5A'], '#050A1E', {
    finish: 'sunray',
    inlay: 'slot',
    well: ['#2046B4', '#11256C'],
    em: [158, -48, 1.1],
  }),
  emerald: deep(['#1C7D61', '#09382B'], '#03130E', {
    finish: 'hobnail',
    inlay: 'panel',
    well: ['#115541', '#04241B'],
  }),
  bronze: deep(['#93502A', '#421C0A'], '#1A0A03', {
    finish: 'perlage',
    inlay: 'oct',
    well: ['#7A3B1C', '#321406'],
    em: [0, 0, 0.84],
  }),
  violet: deep(['#51349A', '#190F3D'], '#0A0518', {
    finish: 'stars',
    inlay: 'arch',
    well: ['#1F1450', '#07041A'],
    em: [0, -164, 0.86],
  }),
  /* the red plate has no window: its waves run under the whole face */
  ruby: deep(['#AC262B', '#520C11'], '#1E0406', {
    finish: 'waves',
    brush: [0, 0],
    sheen: 0.22,
  }),
  /* silver, engraved dark as the gold plate is; plain: its serial is struck without the lip of light */
  silver: {
    ...SKINS.gold,
    plate: ['#E1E4E9', '#A7ACB6'],
    ink: '#1D2026',
    ink2: 'rgba(29,32,38,.64)',
    ink3: 'rgba(29,32,38,.36)',
    accent: 'url(#foil)',
    turn: 'rgba(8,16,48,.4)',
    coin: 'rgba(52,32,6,.82)',
    text: '#1D2026',
    sub: '#2A2E36',
    mark: 'rgba(29,32,38,.64)',
    hole: '#0E1014',
    screw: ['#F6F7F9', '#868C96'],
    struck: 'rgba(20,22,28,.95)',
    shade: ['#1D2026', 0.5],
    lip: ['#fff', 0.9],
    vig: ['#343944', 0.4],
    brush: [0.5, 0.2],
    sheen: 0.42,
    finish: 'snail',
    inlay: 'hex',
    well: ['#D3D7DD', '#9CA1AB'],
    em: [0, -28, 1],
    plain: true,
  },
})
Object.assign(SKINS, {
  /* the silver plate of an account in the lower half of the ranking: the pyramid of places under a pediment */
  silverLow: { ...SKINS.silver, inlay: 'tri', em: [0, 22, 0.86] },
  /* the gold plate as 年度称号 wears it: a sunray in its dial */
  goldDial: {
    ...SKINS.gold,
    finish: 'sunray',
    inlay: 'dial',
    well: ['#DDB75F', '#B0883A'],
    em: [0, -6, 0.97],
    struck: 'rgba(44,26,4,.96)',
    plain: true,
  },
})

/* ---------- type ---------- */
/* The three card faces (fonts/OFL.txt). An SVG drawn as an image cannot load
   a file, so each picture carries them as data URLs; until setCardFonts runs
   the system's serifs stand in. */
const NUM = "LBNum,'Bodoni 72',Didot,Georgia,serif",
  NUM_W = 600
const SONG =
  "'Songti SC','Noto Serif CJK SC','Source Han Serif SC',STSong,SimSun,serif"
const ZH = `LBSong,${SONG}`
/* one Latin and numeral face for everything under headline size, ahead of the Chinese face */
const TXT = `LBText,LBSong,Georgia,${SONG}`
/* an account's name may hold any character: the Chinese face's few glyphs would mix with the system's */
const NAME = `LBText,Georgia,${SONG}`
const SIZE = {
  label: 30,
  line: 36,
  name: 44,
  value: 58,
  unit: 64,
  hero: 200,
  zh: 176,
}
export const CARD_FONTS = [
  { key: 'num', family: 'LBNum', weight: '600' },
  { key: 'text', family: 'LBText', weight: '500' },
  { key: 'song', family: 'LBSong', weight: '500 900' },
]
let FONT_CSS = ''
/* urls: {num, text, song}, each a data URL */
export function setCardFonts(urls) {
  FONT_CSS = CARD_FONTS.filter((face) => urls && urls[face.key])
    .map(
      (face) =>
        `@font-face{font-family:${face.family};src:url(${urls[face.key]}) format("woff2");font-weight:${face.weight}}`
    )
    .join('')
}
let mctx = null
try {
  if (typeof document !== 'undefined' && document.createElement) {
    const c = document.createElement('canvas')
    mctx = c.getContext && c.getContext('2d')
  }
} catch {
  mctx = null
}
/* a rough em width per glyph, where no canvas can measure */
function roughEm(ch, family) {
  if (ch.codePointAt(0) > 0x2e80) {
    return 1
  }
  if (/[,.]/.test(ch)) {
    return 0.26
  }
  return family === NUM ? 0.62 : 0.53
}
function width(text, family, weight, size, track) {
  const n = [...text].length
  let w = 0
  if (mctx) {
    mctx.font = `${weight} ${f(size)}px ${family}`
    w = mctx.measureText(text).width
  } else {
    for (const ch of text) w += roughEm(ch, family) * size
  }
  return w + (track || 0) * Math.max(n - 1, 0)
}
/* how far right of its origin a line's first glyph starts to ink */
function bearing(text, family, weight, size) {
  if (!mctx) {
    return 0
  }
  mctx.font = `${weight} ${f(size)}px ${family}`
  const left = mctx.measureText(text).actualBoundingBoxLeft
  return Number.isFinite(left) ? -left : 0
}
/* a line no wider than max: what does not fit ends in an ellipsis */
function fitted(s, family, weight, size, track, max) {
  const chars = [...String(s)]
  if (width(chars.join(''), family, weight, size, track) <= max) {
    return chars.join('')
  }
  while (
    chars.length > 1 &&
    width(`${chars.join('')}…`, family, weight, size, track) > max
  ) {
    chars.pop()
  }
  return `${chars.join('')}…`
}

/* ---------- numbers and words ---------- */
const nf = new Intl.NumberFormat('en-US')
/* a large count as its figures and its unit: 53.08 亿, 2,123 万, 682.4 万, 75.47 万, 9,480 */
const bigParts = (n) => {
  if (n >= 1e12) return [(n / 1e12).toFixed(2), '万亿']
  if (n >= 1e8) return [(n / 1e8).toFixed(2), '亿']
  if (n >= 1e7) return [nf.format(Math.round(n / 1e4)), '万']
  if (n >= 1e6) return [(n / 1e4).toFixed(1), '万']
  if (n >= 1e4) return [(n / 1e4).toFixed(2), '万']
  return [nf.format(n), '']
}
/* an amount without its sign: whole yuan from a hundred up */
const yuan = (n) => {
  if (n >= 100) return nf.format(Math.round(n))
  return n ? n.toFixed(2) : '0'
}
const pct = (x) => `${Math.round((x || 0) * 100)}%`
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const dayNo = (s) => Math.round(Date.parse(`${s}T00:00:00Z`) / 864e5)
/* a day number's weekday, Monday 0 */
const weekday = (n) => (((n + 3) % 7) + 7) % 7
/* 2026-12-24 as 12.24 */
const dot = (s) => `${+s.slice(5, 7)}.${s.slice(8, 10)}`

/* ---------- logo (exact brand paths) ---------- */
const LOGO_C = ['#D97757', '#EFA585', '#FBE9DA', '#1F1A17']
const LOGO = {
  body: 'M0 11.95H3V4.5H4.5V3H7.5V4.5H9V6H15V4.5H16.5V3H19.5V4.5H21V11.95H24V15.05H21V18.08H19.5V21H16.5V18.08H7.5V21H4.5V18.08H3V15.05H0Z',
  ears: 'M4.5 4.5H7.5V6H4.5ZM16.5 4.5H19.5V6H16.5Z',
  muzzle: 'M9.75 11.95H14.25V15.05H9.75Z',
  ink: 'M6 9.1H7.488V11.95H6ZM10.875 11.95H13.125V13.3H10.875ZM16.51 9.1H18V11.95H16.51Z',
}
function logoPaths(mono) {
  const c = mono ? [mono, mono, mono, mono] : LOGO_C
  return `<path d="${LOGO.body}" fill="${c[0]}"/><path d="${LOGO.ears}" fill="${c[1]}"/><path d="${LOGO.muzzle}" fill="${c[2]}"/><path d="${LOGO.ink}" fill="${c[3]}"/>`
}
export const logoSVG = (mono) =>
  `<svg class="logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true">${logoPaths(mono)}</svg>`

/* ---------- 小熊座: the Little Dipper's stars (7 stars = 7 cards) ---------- */
/* the scene's own drawing of it, in the pack's face and the sky behind the cards */
export const UMI = {
  a: [0, 0],
  d: [0.27, 0.1],
  e: [0.48, 0.25],
  z: [0.63, 0.44],
  h: [0.95, 0.52],
  g: [1, 0.86],
  b: [0.68, 0.8],
}
export const UMI_LINES = [
  ['a', 'd'],
  ['d', 'e'],
  ['e', 'z'],
  ['z', 'h'],
  ['h', 'g'],
  ['g', 'b'],
  ['b', 'z'],
]
export const STAR_OF = ['d', 'e', 'z', 'h', 'g', 'b', 'a']

/* The bear, struck as dots: 16 x 12 cells of the logo; eyes and nose stay blank, the muzzle is struck lighter */
const BEAR = (() => {
  const body = LOGO.body
    .slice(1, -1)
    .split(/(?=[HV])/)
    .reduce((pts, step, k) => {
      if (k === 0) return [step.split(' ').map(Number)]
      const [x, y] = pts.at(-1)
      pts.push(step[0] === 'H' ? [+step.slice(1), y] : [x, +step.slice(1)])
      return pts
    }, [])
  const inside = (x, y) => {
    let c = false
    for (let i = 0, j = body.length - 1; i < body.length; j = i++) {
      const [xi, yi] = body[i],
        [xj, yj] = body[j]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
        c = !c
      }
    }
    return c
  }
  const box = (x, y, b) =>
    x >= b[0] - 0.01 && x <= b[2] + 0.01 && y >= b[1] && y <= b[3]
  const blank = [
    [6, 9.1, 7.488, 11.95],
    [10.875, 11.95, 13.125, 13.3],
    [16.51, 9.1, 18, 11.95],
  ]
  const muzzle = [9.75, 11.95, 14.25, 15.05]
  const dots = []
  for (let j = 0; j < 12; j++) {
    for (let i = 0; i < 16; i++) {
      const x = 0.75 + 1.5 * i,
        y = 3.75 + 1.5 * j
      if (inside(x, y) && !blank.some((b) => box(x, y, b))) {
        dots.push([i, j, box(x, y, muzzle) ? 0.6 : 1])
      }
    }
  }
  return dots
})()
/* x, y: the mark's top left; w: its width. 12 rows of 16 columns. */
const hallmark = (x, y, w, fill) => {
  const p = w / 16
  let h = ''
  for (const [i, j, k] of BEAR) {
    h += circle(
      x + (i + 0.5) * p,
      y + (j + 0.5) * p,
      p * 0.45 * k,
      `fill="${fill}"`
    )
  }
  return h
}

/* The Dipper as the scene draws it, fitted about (cx, cy) in a box w wide: a dot a star, larger the
   brighter, and the pole star alone with rays */
const BRIGHT = { h: 0.02, d: 0.027, e: 0.027, z: 0.027, g: 0.036, b: 0.046 }
function compass(p, L, fill) {
  let s = ''
  const waist = L * 0.1
  for (let q = 0; q < 16; q++) {
    /* a point of the star, long or short by turns, or the waist between two points */
    const point = q % 4 === 0 ? L : L * 0.5
    s +=
      (q ? 'L' : 'M') + pt(P(p[0], p[1], q % 2 ? waist : point, (q / 16) * TAU))
  }
  return `<path d="${s}Z" fill="${fill}"/>`
}
function dipperMark(cx, cy, w, ink, pole) {
  const at = (k) => [cx + (UMI[k][0] - 0.5) * w, cy + (UMI[k][1] - 0.43) * w]
  const reach = (k) => (k === 'a' ? 0.075 : BRIGHT[k] + 0.024) * w
  let h = ''
  for (const [a, b] of UMI_LINES) {
    const p = at(a),
      q = at(b)
    const len = Math.hypot(q[0] - p[0], q[1] - p[1])
    const ux = (q[0] - p[0]) / len,
      uy = (q[1] - p[1]) / len
    h += line(
      [p[0] + ux * reach(a), p[1] + uy * reach(a)],
      [q[0] - ux * reach(b), q[1] - uy * reach(b)],
      `stroke="${ink}" stroke-width="${Math.max(w * 0.009, HAIR)}"`
    )
  }
  for (const k of Object.keys(BRIGHT)) {
    h += circle(at(k)[0], at(k)[1], BRIGHT[k] * w, `fill="${ink}"`)
  }
  return h + compass(at('a'), w * 0.17, pole)
}

/* ---------- emblems: (data, S skin, o {uid}) -> svg, drawn about C ---------- */
const EM = {}

/* 全年 Token: the year as one unbroken groove, a turn a week; the groove swings as far as that
   day's tokens, the weekdays stand round the rim and the largest day carries a gold bead */
EM.groove = (d, S) => {
  const { x: cx, y: cy, R } = C
  const start = dayNo(d.siteOpened),
    end = dayNo(`${d.year}-12-31`),
    n = Math.max(end - start + 1, 1)
  const by = new Map(d.daily.map((x) => [dayNo(x.date) - start, x.tokens]))
  const max = d.daily.reduce((top, x) => Math.max(top, x.tokens), 1)
  /* a turn a week, or as many weeks as keep the groove to sixteen turns */
  const per = 7 * Math.max(1, Math.ceil(n / 7 / 16)),
    turns = Math.max(n / per, 1)
  /* a turn a week: the weekdays' names stand in a ring round the record */
  const named = per === 7
  const rim = named ? R - 46 : R
  const rIn = R * 0.25,
    rOut = rim - 18
  const pitch = (rOut - rIn) / turns
  const fat = clamp(pitch * 0.7, 3, 11)
  const at = (t) => P(cx, cy, rIn + (rOut - rIn) * (t / n), (t / per) * TAU)
  const run = (t0, t1) => {
    let p = ''
    const steps = Math.max(2, Math.ceil(((t1 - t0) / per) * 60))
    for (let q = 0; q <= steps; q++) {
      p += (q ? 'L' : 'M') + pt(at(t0 + ((t1 - t0) * q) / steps))
    }
    return p
  }
  let h = circle(
    cx,
    cy,
    rim,
    `fill="none" stroke="${S.ink}" stroke-width="${LINE}"`
  )
  /* the whole groove as a hairline, and each day with tokens cut as deep as its count */
  h += `<path d="${run(0, n)}" fill="none" stroke="${S.ink3}" stroke-width="${HAIR}"/>`
  const top = d.daily.reduce((a, x) => (x.tokens > a.tokens ? x : a), {
    tokens: 0,
  })
  const topDay = top.tokens ? dayNo(top.date) - start : -1
  let gold = ''
  for (let i = 0; i < n; i++) {
    const v = by.get(i) || 0
    if (!v) continue
    const wide = Math.max(2, fat * Math.sqrt(v / max))
    const cut = `<path d="${run(i + 0.06, i + 0.94)}" fill="none" stroke-linecap="butt" stroke-width="${f(i === topDay ? fat : wide)}"`
    if (i === topDay) gold = `${cut} stroke="${S.accent}"/>`
    else h += `${cut} stroke="${S.ink}"/>`
  }
  h += gold
  if (named) {
    h += circle(
      cx,
      cy,
      R,
      `fill="none" stroke="${S.ink}" stroke-width="${HAIR}"`
    )
    const first = weekday(start)
    for (let w = 0; w < 7; w++) {
      const slot = (w - first + 7) % 7
      const p = P(cx, cy, (rim + R) / 2, ((slot + 0.5) / 7) * TAU)
      h += line(
        P(cx, cy, rim, (slot / 7) * TAU),
        P(cx, cy, R, (slot / 7) * TAU),
        `stroke="${S.ink}" stroke-width="${HAIR}"`
      )
      h += `<text x="${f(p[0])}" y="${f(p[1] + 11)}" text-anchor="middle" font-family="${ZH}" font-weight="700" font-size="30" fill="${S.ink}">${'一二三四五六日'[w]}</text>`
    }
  }
  /* the label and the spindle hole */
  h += circle(cx, cy, R * 0.15, `fill="${S.accent}"`)
  h += circle(cx, cy, 9, `fill="${S.hole}"`)
  return h
}

/* A hundred marks shared among the models by their tokens, the main model's first: its share
   rounded and at least one, the others' rounded down, then the marks left over given to the
   largest remainders of a half or more. The ring draws these and the fields say them, so the two
   agree. None for a year without tokens. */
const modelMarks = (d) => {
  if (!(d.total > 0) || !d.models.length) return null
  const parts = d.models.map((m) => (m.tokens / d.total) * 100)
  const marks = parts.map(Math.floor)
  marks[0] = clamp(Math.round(parts[0]), 1, 100)
  let left = 100 - marks.reduce((s, v) => s + v, 0)
  const order = parts
    .map((p, k) => [p - Math.floor(p), k])
    .slice(1)
    .sort((a, b) => b[0] - a[0])
  for (const [rest, k] of order) {
    if (left <= 0 || rest < 0.5) break
    marks[k]++
    left--
  }
  return marks
}

/* 主力模型: a hundred marks round a ring, one for each hundredth of the year's tokens. A model's
   marks stand together, the main model's first, long and gold; the smaller the model the shorter.
   The main model's share stands in the middle in figures. */
EM.share = (d, S) => {
  const { x: cx, y: cy, R } = C
  const marks = modelMarks(d) || []
  const main = marks.length ? marks[0] : null
  const LEN = [0.42, 0.28, 0.19, 0.12]
  let h = '',
    j = 0
  const mark = (len, col, wide) => {
    const a = ((j + 0.5) / 100) * TAU
    h += line(
      P(cx, cy, R * (1 - len), a),
      P(cx, cy, R, a),
      `stroke="${col}" stroke-width="${wide}"`
    )
    j++
  }
  marks.forEach((count, k) => {
    for (let q = 0; q < count && j < 100; q++) {
      mark(LEN[Math.min(k, 3)], k ? S.ink : S.accent, k ? LINE : BOLD)
    }
  })
  /* what the listed models leave: the models too small to list */
  while (j < 100) mark(0.06, S.ink2, LINE)
  h += circle(
    cx,
    cy,
    R * 0.5,
    `fill="none" stroke="${S.ink3}" stroke-width="${HAIR}"`
  )
  if (main !== null) {
    /* named like a field: the share is of the tokens, not of the calls */
    h += text(
      cx,
      cy - 62,
      '占 Token',
      ZH,
      600,
      SIZE.label,
      S.sub || S.ink,
      'text-anchor="middle" letter-spacing="3"'
    )
    h += `<text x="${f(cx)}" y="${f(cy + 52)}" text-anchor="middle" fill="${S.ink}"><tspan font-family="${NUM}" font-weight="${NUM_W}" font-size="112" letter-spacing="-2">${main}</tspan><tspan font-family="${NUM}" font-weight="${NUM_W}" font-size="56" dx="4">%</tspan></text>`
  }
  return h
}

/* a closed outline through pts with its corners rounded to r */
function rounded(pts, r) {
  const n = pts.length
  let p = ''
  for (let k = 0; k < n; k++) {
    const v = pts[k],
      a = pts[(k + n - 1) % n],
      b = pts[(k + 1) % n]
    const toward = (q) => {
      const len = Math.hypot(q[0] - v[0], q[1] - v[1])
      const t = Math.min(r, len / 2) / len
      return [v[0] + (q[0] - v[0]) * t, v[1] + (q[1] - v[1]) * t]
    }
    p += `${k ? 'L' : 'M'}${pt(toward(a))}Q${pt(v)} ${pt(toward(b))}`
  }
  return `${p}Z`
}

/* 总调用: a calendar, a column a week from Monday down; a day is punched as large as its calls,
   the busiest day is the gold one and one line runs round the longest run of days */
EM.days = (d, S) => {
  const { x: cx, y: cy, R } = C
  const end = dayNo(`${d.year}-12-31`)
  /* from the account's first week, and no fewer than eight weeks */
  const start = Math.max(
    dayNo(d.siteOpened),
    Math.min(dayNo(d.since), end - 55)
  )
  const w0 = start - weekday(start)
  const weeks = Math.floor((end - w0) / 7) + 1
  /* a long year stands in several bands of weeks */
  let bands = 1
  while (weeks / bands > 27) bands++
  const per = Math.ceil(weeks / bands)
  const gap = 0.9
  const pitch = Math.min(
    (2 * R + 180) / per,
    (2 * R * 0.84) / (bands * 7 + (bands - 1) * gap),
    70
  )
  const wide = per * pitch,
    tall = (bands * 7 + (bands - 1) * gap) * pitch
  const x0 = cx - wide / 2 + pitch / 2,
    y0 = cy - tall / 2 + pitch / 2 + 22
  const where = (n) => {
    const week = Math.floor((n - w0) / 7),
      band = Math.floor(week / per)
    return [
      x0 + (week - band * per) * pitch,
      y0 + (band * (7 + gap) + weekday(n)) * pitch,
    ]
  }
  const by = new Map(d.daily.map((x) => [dayNo(x.date), x.requests]))
  const max = d.daily.reduce((top, x) => Math.max(top, x.requests), 1)
  const busy = dayNo(d.busiestDay.date)
  /* the longest run of days with calls */
  let run = [0, -1],
    from = null
  for (let n = start; n <= end + 1; n++) {
    if (by.get(n) > 0) {
      if (from === null) from = n
    } else if (from !== null) {
      if (n - from > run[1] - run[0] + 1) run = [from, n - 1]
      from = null
    }
  }
  let h = ''
  const ring = `fill="none" stroke="${S.ink2}" stroke-width="${HAIR + 1}"`
  if (run[1] - run[0] >= 2) {
    const col = (n) => Math.floor((n - w0) / 7)
    const c0 = col(run[0]),
      c1 = col(run[1]),
      r0 = weekday(run[0]),
      r1 = weekday(run[1])
    const half = pitch / 2
    const corner = ([c, r]) => [x0 - half + c * pitch, y0 - half + r * pitch]
    const joined = c1 === c0 || c1 > c0 + 1 || r0 <= r1
    if (bands === 1 && joined) {
      /* one line round all its days, stepping where a week begins or ends part way */
      let pts =
        c1 === c0
          ? [
              [c0, r0],
              [c0 + 1, r0],
              [c0 + 1, r1 + 1],
              [c0, r1 + 1],
            ]
          : [
              [c0, r0],
              [c0 + 1, r0],
              [c0 + 1, 0],
              [c1 + 1, 0],
              [c1 + 1, r1 + 1],
              [c1, r1 + 1],
              [c1, 7],
              [c0, 7],
            ]
      /* a step of no height is no step */
      pts = pts.filter((p, k) => {
        const a = pts[(k + pts.length - 1) % pts.length],
          b = pts[(k + 1) % pts.length]
        const same = (u, v) => u[0] === v[0] && u[1] === v[1]
        const flat =
          (a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1])
        return !same(a, p) && !flat
      })
      h += `<path d="${rounded(pts.map(corner), pitch * 0.42)}" ${ring}/>`
    } else {
      /* its days in one week column share a ring */
      for (let a = run[0]; a <= run[1];) {
        let b = a
        while (b < run[1] && weekday(b + 1) !== 0) b++
        const p = where(a),
          q = where(b),
          r = pitch * 0.46
        h += `<rect x="${f(p[0] - r)}" y="${f(p[1] - r)}" width="${f(r * 2)}" height="${f(q[1] - p[1] + r * 2)}" rx="${f(r)}" ${ring}/>`
        a = b + 1
      }
    }
  }
  let own = ''
  for (let n = start; n <= end; n++) {
    const [x, y] = where(n),
      v = by.get(n) || 0
    if (n === busy && v) {
      own =
        circle(x, y, pitch * 0.42 + 5, `fill="${S.hole}"`) +
        circle(x, y, pitch * 0.42, `fill="${S.accent}"`)
    } else if (v) {
      h += circle(
        x,
        y,
        pitch * (0.13 + 0.25 * Math.sqrt(v / max)),
        `fill="${S.ink}"`
      )
    } else {
      /* a day without a call: a dark socket in a worked floor, the pilot hole alone elsewhere */
      h += S.inlay
        ? circle(
            x,
            y,
            Math.max(pitch * 0.12, 4),
            `fill="${S.hole}" fill-opacity=".7"`
          ) +
          circle(
            x,
            y,
            Math.max(pitch * 0.12, 4),
            `fill="none" stroke="${S.ink2}" stroke-width="${HAIR}"`
          )
        : circle(
            x,
            y,
            Math.max(pitch * 0.08, 3),
            `fill="none" stroke="${S.ink3}" stroke-width="${HAIR}"`
          )
    }
  }
  /* each month's name over the week its first day falls in; the opening month, which starts part
     way, gives way where the next begins within two weeks of it */
  const opening = new Date(start * 864e5).getUTCMonth() + 1
  const months = []
  for (let m = 1; m <= 12; m++) {
    const n = dayNo(`${d.year}-${String(m).padStart(2, '0')}-01`)
    const first = Math.max(n, start)
    if (first > end || (n < start && m !== opening)) continue
    const week = Math.floor((first - w0) / 7)
    if (week < per) months.push([m, week])
  }
  if (months.length > 1 && months[1][1] - months[0][1] < 2) months.shift()
  for (const [m, week] of months) {
    h += `<text x="${f(x0 + week * pitch - pitch * 0.3)}" y="${f(y0 - pitch / 2 - 24)}" fill="${S.ink}"><tspan font-family="${NUM}" font-weight="${NUM_W}" font-size="36">${m}</tspan><tspan dx="5" font-family="${ZH}" font-weight="600" font-size="28">月</tspan></text>`
  }
  return h + own
}

/* 最晚一次: a 24-hour dial of the year's hours around a moon lit as far as the night's share;
   the gold hand stands at the latest call of any night, the small hours are hatched in the ring */
EM.moon = (d, S) => {
  const { x: cx, y: cy, R } = C
  /* the hours' numerals stand in a ring round the dial */
  const rim = R - 46
  const max = Math.max(...d.hours, 1)
  let h =
    circle(cx, cy, R, `fill="none" stroke="${S.ink}" stroke-width="${LINE}"`) +
    circle(cx, cy, rim, `fill="none" stroke="${S.ink}" stroke-width="${HAIR}"`)
  /* 0 to 5 o'clock, the hours the night's share counts */
  for (let q = 1; q < 30; q++) {
    const a = (q / 30) * (5 / 24) * TAU
    if (Math.abs(a) < 0.11) continue
    h += line(
      P(cx, cy, rim + 8, a),
      P(cx, cy, R - 8, a),
      `stroke="${S.ink2}" stroke-width="${HAIR}"`
    )
  }
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * TAU
    if (k % 6 === 0) {
      const p = P(cx, cy, (rim + R) / 2, a)
      h += `<text x="${f(p[0])}" y="${f(p[1] + 11)}" text-anchor="middle" font-family="${NUM}" font-weight="${NUM_W}" font-size="32" fill="${S.ink}">${k}</text>`
    } else {
      h += line(
        P(cx, cy, rim - 14, a),
        P(cx, cy, rim, a),
        `stroke="${S.ink}" stroke-width="${HAIR}"`
      )
    }
  }
  for (let k = 0; k < 24; k += 6) {
    const a = (k / 24) * TAU
    h += line(
      P(cx, cy, rim - 26, a),
      P(cx, cy, rim, a),
      `stroke="${S.ink}" stroke-width="${BOLD}"`
    )
  }
  const r0 = rim * 0.5,
    span = rim * 0.3
  d.hours.forEach((v, k) => {
    const a = ((k + 0.5) / 24) * TAU
    h += line(
      P(cx, cy, r0, a),
      P(cx, cy, r0 + 6 + span * (v / max), a),
      `stroke="${S.ink}" stroke-width="${BOLD}"`
    )
  })
  const m = rim * 0.38,
    share = clamp(d.nightShare, 0.02, 1)
  const rx = m * Math.abs(1 - 2 * share)
  h +=
    share >= 0.999
      ? circle(cx, cy, m, `fill="${S.accent}"`)
      : `<path d="M${f(cx)} ${f(cy - m)}A${f(m)} ${f(m)} 0 0 1 ${f(cx)} ${f(cy + m)}A${f(rx)} ${f(m)} 0 0 ${share < 0.5 ? 0 : 1} ${f(cx)} ${f(cy - m)}Z" fill="${S.accent}"/>`
  h += circle(cx, cy, m, `fill="none" stroke="${S.ink}" stroke-width="${LINE}"`)
  if (d.latest !== null && d.latest !== undefined) {
    /* a needle from the moon out to the ring, wide at its foot */
    const a = (d.latest / 1440) * TAU
    const needle = (grow) => {
      const foot = m + 12 - grow,
        tip = rim - 6 + grow
      const l = P(cx, cy, foot, a - (9 + grow) / foot),
        r = P(cx, cy, foot, a + (9 + grow) / foot)
      const tl = P(cx, cy, tip, a - (1.5 + grow) / tip),
        tr = P(cx, cy, tip, a + (1.5 + grow) / tip)
      return `M${pt(l)}L${pt(tl)}L${pt(tr)}L${pt(r)}Z`
    }
    h += `<path d="${needle(5)}" fill="${S.hole}"/><path d="${needle(0)}" fill="${S.accent}"/>`
  }
  return h
}

/* 全年省下: the official price as a cash coin; what was paid is the square hole, and as many of the
   hundred notches of its edge as hundredths were paid stand in the plate's own ink */
EM.saved = (d, S) => {
  const { x: cx, y: cy, R } = C
  const m = d.money
  const ratio = clamp(m.spentCny / Math.max(m.officialCny, 0.01), 0, 1)
  const body = R - 44
  /* the hole's area to the coin's as the paid to the price, and never too small to see */
  const side = body * clamp(Math.sqrt(Math.PI * ratio), 0.36, 0.9)
  const paid = ratio > 0 ? Math.max(Math.round(ratio * 100), 1) : 0
  let h = ''
  for (let k = 0; k < 100; k++) {
    const a = ((k + 0.5) / 100) * TAU
    h += line(
      P(cx, cy, R - 24, a),
      P(cx, cy, R, a),
      `stroke="${k < paid ? S.ink : S.accent}" stroke-width="${BOLD}"`
    )
  }
  const sq = (q) =>
    `M${f(cx - q)} ${f(cy - q)}h${f(2 * q)}v${f(2 * q)}h${f(-2 * q)}Z`
  const disc = `M${f(cx - body)} ${f(cy)}a${f(body)} ${f(body)} 0 1 0 ${f(body * 2)} 0a${f(body)} ${f(body)} 0 1 0 ${f(-body * 2)} 0Z`
  /* The hole's dark floor hides the plate's waves. The mask leaves the hole open and cuts the legend
     out of the coin (see below), or the light would fill the hole and wash the legend out. */
  if (!S.mask) h += `<path d="${sq(side / 2)}" fill="${S.hole}"/>`
  h += `<path fill-rule="evenodd" d="${disc}${sq(side / 2)}" fill="${S.accent}"${S.mask ? ' mask="url(#legend)"' : ''}/>`
  /* the raised rims: round the edge and round the hole */
  h += circle(
    cx,
    cy,
    body - 22,
    `fill="none" stroke="${S.turn}" stroke-width="${LINE}"`
  )
  h += `<path d="${sq(side / 2 + 18)}" fill="none" stroke="${S.turn}" stroke-width="${LINE}"/>`
  h += `<path d="${sq(side / 2)}" fill="none" stroke="${S.ink}" stroke-width="${HAIR + 1}"/>`
  /* its legend, read top, bottom, right, left as a cash coin's is */
  const reach = (side / 2 + 18 + body - 22) / 2
  const size = clamp((body - 22 - side / 2 - 18) * 0.72, 30, 92)
  const seat = [
    [0, -reach],
    [0, reach],
    [reach, 0],
    [-reach, 0],
  ]
  let legend = ''
  ;[...'小熊通宝'].forEach((ch, k) => {
    legend += `<text x="${f(cx + seat[k][0])}" y="${f(cy + seat[k][1] + size * 0.36)}" text-anchor="middle" font-family="${ZH}" font-weight="900" font-size="${f(size)}" fill="${S.mask ? '#000' : S.coin || S.turn}">${ch}</text>`
  })
  return S.mask
    ? `<mask id="legend" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${legend}</mask>${h}`
    : h + legend
}

/* 年度排名: a dot an account, the first place alone at the top and each row one wider; the
   account's own dot is the gold one, those ahead of it are solid and those behind it are rings.
   A large site stands several accounts to a dot. */
EM.rank = (d, S) => {
  const { x: cx, y: cy, R } = C
  const of = Math.max(d.ranks.tokens.of, 1),
    place = clamp(d.ranks.tokens.place, 1, of)
  /* 35 rows hold 630 dots */
  const unit = Math.ceil(of / 630)
  const dots = Math.ceil(of / unit),
    mine = Math.ceil(place / unit) - 1
  let rows = 1
  while ((rows * (rows + 1)) / 2 < dots) rows++
  const pitch = Math.min(116, (2 * R - 36) / Math.max(rows - 1, 1))
  const rise = pitch * 0.866
  const top = cy - ((rows - 1) * rise) / 2
  const r = Math.max(pitch * 0.3, 2.5)
  let h = '',
    own = '',
    k = 0
  for (let row = 0; row < rows; row++) {
    /* the last row may be short: it fills its places from the left */
    const held = Math.min(row + 1, dots - k)
    for (let col = 0; col < held; col++, k++) {
      const x = cx + (col - row / 2) * pitch,
        y = top + row * rise
      if (k === mine) {
        const big = Math.max(pitch * 0.44, 13)
        own =
          circle(x, y, big + 7, `fill="${S.hole}"`) +
          circle(x, y, big, `fill="${S.accent}"`)
      } else if (k < mine) {
        h += circle(x, y, r, `fill="${S.ink}"`)
      } else {
        const wide = Math.min(LINE, r * 0.4)
        h += circle(
          x,
          y,
          r - wide / 2,
          `fill="none" stroke="${S.ink2}" stroke-width="${f(wide)}"`
        )
      }
    }
  }
  return h + own
}

/* 年度排名, the other way: the place itself, as large as the plate takes it */
EM.place = (d, S) => {
  const { x: cx, y: cy } = C
  /* The mask leaves the figures out: light over dark figures on pale metal would wash the place
     away. The light runs round the window's rim instead. */
  if (S.mask) {
    return `<path d="${INLAY.hex(cx, cy)}" fill="none" stroke="${S.ink}" stroke-width="10"/>`
  }
  const of = Math.max(d.ranks.tokens.of, 1),
    place = String(clamp(d.ranks.tokens.place, 1, of))
  const size = [0, 560, 360, 240][Math.min(place.length, 3)]
  const zh = place.length > 1 ? 64 : 84
  const mid = cy - 54
  const base = mid + size * 0.34
  const half = width(place, NUM, NUM_W, size, 0) / 2
  let h = `<text x="${f(cx)}" y="${f(base)}" text-anchor="middle" font-family="${NUM}" font-weight="${NUM_W}" font-size="${size}" fill="${S.ink}">${place}</text>`
  const small = `font-family="${ZH}" font-weight="700" font-size="${zh}" fill="${S.ink}"`
  h += `<text x="${f(cx - half - 26)}" y="${f(base)}" text-anchor="end" ${small}>第</text><text x="${f(cx + half + 26)}" y="${f(base)}" ${small}>名</text>`
  h += `<text x="${f(cx)}" y="${f(mid + 262)}" text-anchor="middle" font-family="${ZH}" font-weight="600" font-size="52" letter-spacing="4" fill="${S.sub || S.ink}">共 ${of} 位</text>`
  return h
}

/* 年度称号: the sky about the pole on a 24-hour dial. The pole star stands in the middle and the
   Little Dipper is turned about it to the hour of the account's latest call. */
EM.ursa = (d, S) => {
  const { x: cx, y: cy, R } = C
  const rim = R - 18
  let h = ''
  for (const q of [0.34, 0.68]) {
    h += circle(
      cx,
      cy,
      rim * q,
      `fill="none" stroke="${S.ink3}" stroke-width="${HAIR}"`
    )
  }
  h += circle(cx, cy, R, `fill="none" stroke="${S.ink}" stroke-width="${LINE}"`)
  h += circle(
    cx,
    cy,
    rim,
    `fill="none" stroke="${S.ink}" stroke-width="${HAIR}"`
  )
  for (let t = 0; t < 96; t++) {
    const a = (t / 96) * TAU
    /* a tick's length and weight: the quarter days, the hours, the quarter hours */
    let tick = [10, HAIR]
    if (t % 24 === 0) tick = [34, BOLD]
    else if (t % 4 === 0) tick = [22, LINE]
    h += line(
      P(cx, cy, rim - tick[0], a),
      P(cx, cy, rim, a),
      `stroke="${S.ink}" stroke-width="${tick[1]}"`
    )
  }
  /* the stars as they stand from the pole, the bowl's far corner out at the hour */
  const far = Object.keys(BRIGHT).reduce((a, k) =>
    Math.hypot(UMI[k][0] - UMI.a[0], UMI[k][1] - UMI.a[1]) >
    Math.hypot(UMI[a][0] - UMI.a[0], UMI[a][1] - UMI.a[1])
      ? k
      : a
  )
  const reachOf = (k) => Math.hypot(UMI[k][0] - UMI.a[0], UMI[k][1] - UMI.a[1])
  const w = (rim - 58) / reachOf(far)
  const lies = Math.atan2(UMI[far][0] - UMI.a[0], -(UMI[far][1] - UMI.a[1]))
  const turn = ((d.latest ?? d.peakHour * 60) / 1440) * TAU - lies
  const at = (k) => {
    const x = (UMI[k][0] - UMI.a[0]) * w,
      y = (UMI[k][1] - UMI.a[1]) * w
    return [
      cx + x * Math.cos(turn) - y * Math.sin(turn),
      cy + x * Math.sin(turn) + y * Math.cos(turn),
    ]
  }
  const clear = (k) => (k === 'a' ? 0.13 : BRIGHT[k] * 1.5 + 0.03) * w
  for (const [a, b] of UMI_LINES) {
    const p = at(a),
      q = at(b)
    const len = Math.hypot(q[0] - p[0], q[1] - p[1])
    const ux = (q[0] - p[0]) / len,
      uy = (q[1] - p[1]) / len
    h += line(
      [p[0] + ux * clear(a), p[1] + uy * clear(a)],
      [q[0] - ux * clear(b), q[1] - uy * clear(b)],
      `stroke="${S.ink}" stroke-width="${LINE}"`
    )
  }
  for (const k of Object.keys(BRIGHT)) {
    h += circle(at(k)[0], at(k)[1], BRIGHT[k] * w * 1.5, `fill="${S.ink}"`)
  }
  return h + compass([cx, cy], R * 0.22, S.ink)
}

/* ---------- the plate itself ---------- */
/* u keeps the ids apart where several plates share one picture (the poster) */
/* k: the plate's place among the nine of a post, across then down. Each plate has its own brushing,
   and the light falls across the nine as across one sheet. */
function defs(S, u, k = 4) {
  const lit = clamp(0.2 + 0.2 * (k % 3) + 0.07 * Math.floor(k / 3), 0.14, 0.8)
  const stop = (at, colour, opacity) =>
    `<stop offset="${f(clamp(at, 0, 1))}" stop-color="${colour}" stop-opacity="${opacity}"/>`
  return `<defs>
<linearGradient id="pl${u}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${W}" y2="${H}"><stop offset="0" stop-color="${S.plate[0]}"/><stop offset="1" stop-color="${S.plate[1]}"/></linearGradient>
<linearGradient id="sheen${u}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${W}" y2="0" gradientTransform="rotate(14 540 720)">${stop(0, '#000', 0.2)}${stop(lit - 0.2, '#fff', 0)}${stop(lit, '#fff', S.sheen)}${stop(lit + 0.16, '#fff', 0)}${stop(0.82, '#000', 0)}${stop(1, '#000', 0.26)}</linearGradient>
<radialGradient id="scr${u}" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="${S.screw[0]}"/><stop offset="1" stop-color="${S.screw[1]}"/></radialGradient>
<radialGradient id="vig${u}" gradientUnits="userSpaceOnUse" cx="460" cy="600" r="1000"><stop offset=".45" stop-color="${S.vig[0]}" stop-opacity="0"/><stop offset="1" stop-color="${S.vig[0]}" stop-opacity="${S.vig[1]}"/></radialGradient>
<linearGradient id="foil" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1080" y2="560"><stop offset="0" stop-color="#94702E"/><stop offset=".24" stop-color="#C29B4D"/><stop offset=".44" stop-color="#E6CB88"/><stop offset=".5" stop-color="#F4E4B0"/><stop offset=".57" stop-color="#DEBF76"/><stop offset=".8" stop-color="#B58D43"/><stop offset="1" stop-color="#8C692A"/></linearGradient>
<linearGradient id="sink${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".8"/><stop offset=".5" stop-color="#000" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="${S.edge[0]}"/></linearGradient>
<filter id="bl${u}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.014 0.85" numOctaves="2" seed="${4 + k * 3}"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  2.4 0 0 0 -1.2"/></filter>
<filter id="bd${u}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.018 1.05" numOctaves="2" seed="${19 + k * 5}"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.4 0 0 0 -1.2"/></filter>
<filter id="gr${u}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .06 0"/></filter>
<filter id="eng${u}" x="-3%" y="-3%" width="106%" height="106%"><feOffset in="SourceAlpha" dx="-1.8" dy="-2.2" result="a"/><feFlood flood-color="${S.shade[0]}" flood-opacity="${S.shade[1]}"/><feComposite in2="a" operator="in" result="sh"/><feOffset in="SourceAlpha" dx="1.6" dy="2" result="b"/><feFlood flood-color="${S.lip[0]}" flood-opacity="${S.lip[1]}"/><feComposite in2="b" operator="in" result="hl"/><feMerge><feMergeNode in="sh"/><feMergeNode in="hl"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="cut${u}" x="-3%" y="-3%" width="106%" height="106%"><feOffset in="SourceAlpha" dx="-1.2" dy="-1.5" result="a"/><feFlood flood-color="${S.shade[0]}" flood-opacity="${S.fine ? S.fine[0] : S.shade[1]}"/><feComposite in2="a" operator="in" result="sh"/><feOffset in="SourceAlpha" dx="${S.fine ? 0.8 : 1.2}" dy="${S.fine ? 1 : 1.5}" result="b"/><feFlood flood-color="${S.lip[0]}" flood-opacity="${S.fine ? S.fine[1] : S.lip[1]}"/><feComposite in2="b" operator="in" result="hl"/><feMerge><feMergeNode in="sh"/><feMergeNode in="hl"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>`
}
/* ---------- inlays: a window sunk into the plate round the emblem, worked in its own finish ---------- */
const poly = (cx, cy, r, n, turn = 0) =>
  `${Array.from({ length: n }, (_, k) => `${k ? 'L' : 'M'}${pt(P(cx, cy, r, turn + (k / n) * TAU))}`).join('')}Z`
const INLAY = {
  /* (cx, cy): the middle of the emblem. A card with its emblem below has from 642 to 1236 for the
     window, which keeps it clear of the fields' rule and inside the square a nine-picture post shows */
  /* milled in from the right-hand frame, its round end about the dial */
  slot: (cx, cy) =>
    `M${W + 80} ${f(cy - 340)}H${f(cx)}a340 340 0 0 0 0 680H${W + 80}Z`,
  panel: (cx, cy) => {
    const w = 456,
      t = 298,
      b = 290,
      q = 40
    return `M${f(cx - w + q)} ${f(cy - t)}H${f(cx + w - q)}a${q} ${q} 0 0 1 ${q} ${q}V${f(cy + b - q)}a${q} ${q} 0 0 1 -${q} ${q}H${f(cx - w + q)}a${q} ${q} 0 0 1 -${q} -${q}V${f(cy - t + q)}a${q} ${q} 0 0 1 ${q} -${q}Z`
  },
  oct: (cx, cy) => poly(cx, cy, 312, 8, TAU / 16),
  arch: (cx, cy) =>
    `M${f(cx - 290)} ${f(cy + 290)}V${f(cy)}a290 290 0 0 1 580 0V${f(cy + 290)}Z`,
  hex: (cx, cy) => poly(cx, cy - 54, 380, 6, 0),
  /* a pediment over the pyramid of places */
  tri: (cx, cy) =>
    rounded(
      [
        [cx, cy - 310],
        [cx + 334, cy + 268],
        [cx - 334, cy + 268],
      ],
      54
    ),
  dial: (cx, cy) =>
    `M${f(cx - 298)} ${f(cy)}a298 298 0 1 0 596 0a298 298 0 1 0 -596 0Z`,
}
/* a seeded run of numbers from 0 to 1, the same on every draw */
const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
/* ---------- finishes: how a plate's face was worked, each about the emblem's middle (cx, cy);
   u: the picture's own tag for what a finish defines ---------- */
const FINISH = {
  /* brushed outward from the middle, as a dial is: two bright lobes turn with the light */
  sunray(cx, cy) {
    const r = rng(11),
      N = 420,
      far = 2100
    let h = ''
    for (let k = 0; k < N; k++) {
      const a0 = (k / N) * TAU,
        a1 = ((k + 1.2) / N) * TAU
      const v = Math.cos(2 * (a0 - 0.95)) * 0.15 + (r() - 0.5) * 0.16
      h += `<path d="M${f(cx)} ${f(cy)}L${pt(P(cx, cy, far, a0))}L${pt(P(cx, cy, far, a1))}Z" fill="${v > 0 ? '#fff' : '#000'}" fill-opacity="${f(Math.abs(v))}"/>`
    }
    return h
  },
  /* clous de Paris: small four-sided studs in rows */
  hobnail(_cx, _cy, u) {
    const q = 34
    return `<defs><pattern id="hob${u}" width="${q}" height="${q}" patternUnits="userSpaceOnUse" patternTransform="rotate(45 540 720)"><path d="M0 0H${q}L${q / 2} ${q / 2}Z" fill="#fff" fill-opacity=".13"/><path d="M0 0L${q / 2} ${q / 2}L0 ${q}Z" fill="#fff" fill-opacity=".04"/><path d="M${q} 0V${q}L${q / 2} ${q / 2}Z" fill="#000" fill-opacity=".1"/><path d="M0 ${q}L${q / 2} ${q / 2}L${q} ${q}Z" fill="#000" fill-opacity=".2"/></pattern></defs><rect width="${W}" height="${H}" fill="url(#hob${u})"/>`
  },
  /* perlage: small turned spots in rows, each over the last */
  perlage(_cx, _cy, u) {
    const q = 46,
      r = 30,
      g = 0.22
    const h = `<defs><linearGradient id="dent${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="${g}"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${g}"/></linearGradient></defs>`
    const rise = q * 0.8
    let tile = ''
    for (let gy = -1; gy <= 3; gy++) {
      for (let gx = -1; gx <= 2; gx++) {
        tile += `<circle cx="${f((gx + (((gy % 2) + 2) % 2) / 2) * q)}" cy="${f(gy * rise)}" r="${r}" fill="url(#dent${u})" stroke="#000" stroke-opacity=".16" stroke-width="1.5"/>`
      }
    }
    return `${h}<defs><pattern id="prl${u}" width="${q}" height="${f(2 * rise)}" patternUnits="userSpaceOnUse">${tile}</pattern></defs><rect width="${W}" height="${H}" fill="url(#prl${u})"/>`
  },
  /* aventurine: flecks that catch the light in a dark glass */
  stars() {
    const r = rng(37)
    const tint = ['#FFFFFF', '#FFE9B8', '#CFE0FF', '#F6D58A']
    let h = ''
    for (let k = 0; k < 900; k++) {
      const big = r() < 0.06
      h += `<circle cx="${f(r() * W)}" cy="${f(r() * H)}" r="${f(big ? 2.2 + r() * 1.6 : 0.7 + r() * 1.3)}" fill="${tint[Math.floor(r() * 4)]}" fill-opacity="${f(big ? 0.55 + r() * 0.4 : 0.12 + r() * 0.5)}"/>`
    }
    return h
  },
  /* flinqué: waves cut round the middle under clear enamel */
  waves(cx, cy, u) {
    const n = 36,
      steps = n * 10
    let d = ''
    for (let k = 0; k <= steps; k++) {
      const a = (k / steps) * TAU
      const rad = 100 + 2.6 * Math.sin(n * a)
      d += `${k ? 'L' : 'M'}${f(rad * Math.sin(a))} ${f(-rad * Math.cos(a))}`
    }
    let h = `<defs><path id="wv${u}" d="${d}Z" fill="none" vector-effect="non-scaling-stroke"/></defs>`
    let k = 0
    for (let rad = 60; rad < 1700; rad *= 1.052, k++) {
      h += `<use href="#wv${u}" transform="translate(${f(cx)} ${f(cy)}) scale(${f(rad / 100)})" stroke="${k % 2 ? '#fff' : '#000'}" stroke-opacity="${k % 2 ? 0.12 : 0.24}" stroke-width="2.6"/>`
    }
    return h
  },
  /* turned on a lathe: fine rings round the middle, and the light falls across them in two lobes */
  snail(cx, cy) {
    const r = rng(53)
    let h = ''
    for (let rad = 4; rad < 1500; rad += 5) {
      const v = (r() - 0.5) * 0.22
      h += circle(
        cx,
        cy,
        rad,
        `fill="none" stroke="${v > 0 ? '#fff' : '#000'}" stroke-opacity="${f(Math.abs(v))}" stroke-width="5"`
      )
    }
    const N = 120,
      far = 2100
    for (let k = 0; k < N; k++) {
      const a0 = (k / N) * TAU,
        a1 = ((k + 1.05) / N) * TAU
      const v = Math.cos(2 * (a0 - 0.95)) * 0.16
      h += `<path d="M${f(cx)} ${f(cy)}L${pt(P(cx, cy, far, a0))}L${pt(P(cx, cy, far, a1))}Z" fill="${v > 0 ? '#fff' : '#000'}" fill-opacity="${f(Math.abs(v))}"/>`
    }
    return h
  },
}
function plate(S, u, k = 4, cy = C.y, cx = C.x) {
  let h = `<rect width="${W}" height="${H}" fill="url(#pl${u})"/>`
  if (S.finish && !S.inlay) {
    h += `<clipPath id="pc${u}"><rect width="${W}" height="${H}"/></clipPath><g clip-path="url(#pc${u})">${FINISH[S.finish](cx, cy, u)}</g>`
  }
  h += `<rect width="${W}" height="${H}" filter="url(#bl${u})" opacity="${S.brush[0]}"/><rect width="${W}" height="${H}" filter="url(#bd${u})" opacity="${S.brush[1]}"/>`
  if (S.inlay) {
    const d = INLAY[S.inlay](cx, cy)
    const [c0, c1] = S.well || S.plate
    h += `<clipPath id="pc${u}"><path d="${d}"/></clipPath><linearGradient id="wl${u}" gradientUnits="userSpaceOnUse" x1="0" y1="${f(cy - 340)}" x2="${W}" y2="${f(cy + 340)}"><stop offset="0" stop-color="${c0}"/><stop offset="1" stop-color="${c1}"/></linearGradient>`
    /* the wall of the window: the side toward the light is in shade, the far side is lit */
    h += `<linearGradient id="ww${u}" gradientUnits="userSpaceOnUse" x1="${f(cx - 300)}" y1="${f(cy - 300)}" x2="${f(cx + 300)}" y2="${f(cy + 300)}"><stop offset="0" stop-color="#000" stop-opacity=".78"/><stop offset=".44" stop-color="#000" stop-opacity=".22"/><stop offset=".56" stop-color="#fff" stop-opacity=".1"/><stop offset="1" stop-color="#fff" stop-opacity=".5"/></linearGradient><filter id="ws${u}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="13"/></filter>`
    const open = S.inlay === 'slot'
    if (open) {
      h += `<clipPath id="pf${u}"><rect width="${W - 41}" height="${H}"/></clipPath><g clip-path="url(#pf${u})">`
    }
    h += `<g clip-path="url(#pc${u})"><rect width="${W}" height="${H}" fill="url(#wl${u})"/>${FINISH[S.finish](cx, cy, u)}<path d="${d}" fill="none" stroke="#000" stroke-opacity=".62" stroke-width="34" transform="translate(10 12)" filter="url(#ws${u})"/><path d="${d}" fill="none" stroke="url(#ww${u})" stroke-width="20"/></g>`
    h += `<path d="${d}" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="3"/><path d="${d}" fill="none" stroke="#fff" stroke-opacity=".3" stroke-width="2.5" transform="translate(-2 -2.5)"/>`
    if (open) h += '</g>'
  }
  h += `<rect width="${W}" height="${H}" fill="url(#vig${u})"/><rect width="${W}" height="${H}" fill="url(#sheen${u})"/><rect width="${W}" height="${H}" filter="url(#gr${u})"/>`
  /* the plate's chamfer, lit from the top left */
  const b = 10
  h += `<path d="M0 0H${W}L${W - b} ${b}H${b}V${H - b}L0 ${H}Z" fill="#fff" fill-opacity="${S.edge[0] * 0.8}"/><path d="M${W} 0V${H}H0L${b} ${H - b}H${W - b}V${b}Z" fill="#000" fill-opacity="${S.edge[1]}"/>`
  /* the frame, stepping in round the four screws: a rule and a hairline inside it */
  const frame = (e, q) =>
    `M${q} ${e}H${W - q}A${q - e} ${q - e} 0 0 0 ${W - e} ${q}V${H - q}A${q - e} ${q - e} 0 0 0 ${W - q} ${H - e}H${q}A${q - e} ${q - e} 0 0 0 ${e} ${H - q}V${q}A${q - e} ${q - e} 0 0 0 ${q} ${e}Z`
  h += `<g fill="none" filter="url(#cut${u})"><path d="${frame(30, 98)}" stroke="${S.ink2}" stroke-width="3"/><path d="${frame(41, 104)}" stroke="${S.ink3}" stroke-width="${HAIR}"/></g>`
  /* four slotted screws, each turned its own way */
  ;[
    [54, 54],
    [W - 54, 54],
    [54, H - 54],
    [W - 54, H - 54],
  ].forEach(([x, y], n) => {
    const turn = ((k * 53 + n * 97 + 23) % 180) - 90
    h += `${
      circle(x, y, 23, `fill="url(#sink${u})"`) +
      circle(x, y, 18, `fill="url(#scr${u})"`)
    }<g transform="rotate(${turn} ${x} ${y})"><rect x="${x - 18}" y="${y - 3}" width="36" height="6" fill="${S.hole}"/><rect x="${x - 17}" y="${y + 3}" width="34" height="1.5" fill="#fff" fill-opacity="${S.edge[0] * 0.7}"/></g>`
  })
  return h
}
const text = (x, y, s, family, weight, size, fill, more) =>
  `<text x="${f(x)}" y="${f(y)}" font-family="${family}" font-weight="${weight}" font-size="${size}" fill="${fill}" ${more || ''}>${esc(s)}</text>`
/* one picture: the card faces go in once, however many plates it holds */
const picture = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${FONT_CSS ? `<style>${FONT_CSS}</style>` : ''}${body}</svg>`

/* a model's name too long for one line: its two halves, broken after the hyphen nearest the middle */
function halves(name) {
  let best = null
  for (let i = 1; i < name.length - 1; i++) {
    if (name[i - 1] !== '-') continue
    const worst = Math.max(i, name.length - i)
    if (!best || worst < best.worst) {
      best = { worst, lines: [name.slice(0, i), name.slice(i)] }
    }
  }
  return best && best.lines
}

/** The card builders for one report: plain data in, SVG strings out */
export function createBuilders(R) {
  const year = R.year || 2026
  const models = [...(R.models || [])].sort((a, b) => b.tokens - a.tokens)
  const main = R.mainModel || models[0] || { name: '—', tokens: 0, days: 0 }
  if (!models.length) models.push(main)
  const m = R.money || { spentCny: 0, officialCny: 0, savedCny: 0 }
  const rk = R.ranks
  /* the place among every account that called this year; a report without it gives the place among the active ones */
  const pool = R.ranksAll && R.ranksAll.tokens ? R.ranksAll : rk
  const place = pool.tokens
  const busiest = R.busiestDay
  const days = Math.max(R.activeDays || 0, 1)
  /* the latest call of any night, where the report has it */
  /* a call the report names, where its day is a day of the calendar and its time is whole */
  const called = (c) => {
    if (
      !c ||
      !/^\d{4}-\d\d-\d\d$/.test(c.date) ||
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(c.time)
    ) {
      return null
    }
    const day = new Date(`${c.date}T00:00:00Z`)
    return !Number.isNaN(day.getTime()) &&
      day.toISOString().slice(0, 10) === c.date
      ? c
      : null
  }
  const late = called(R.latestCall)
  /* 全年省下's amounts in the headline's precision, cents under a hundred yuan saved. The official
     price is written as the saving and the payment added up, so the plate's own figures agree. */
  const cents = m.savedCny < 100,
    q = cents ? 100 : 1
  const amount = (v) =>
    (v / q).toLocaleString('en-US', {
      minimumFractionDigits: cents ? 2 : 0,
      maximumFractionDigits: cents ? 2 : 0,
    })
  const savedQ = Math.round(m.savedCny * q),
    spentQ = Math.round(m.spentCny * q)
  const priceQ = savedQ > 0 ? savedQ + spentQ : Math.round(m.officialCny * q)
  const dated = (s) => {
    const t = new Date(`${s}T00:00:00Z`)
    return `${t.getUTCMonth() + 1} 月 ${t.getUTCDate()} 日 ${WEEK[t.getUTCDay()]}`
  }
  /* what the emblems read */
  const d = {
    year,
    siteOpened: R.siteOpened || R.since,
    since: R.since || R.siteOpened,
    peakHour: R.peakHour || 0,
    daily: R.daily || [],
    hours: Array.from({ length: 24 }, (_, k) => (R.hours && R.hours[k]) || 0),
    nightShare: R.nightShare || 0,
    latest: late ? +late.time.slice(0, 2) * 60 + +late.time.slice(3) : null,
    busiestDay: busiest,
    models,
    tokens: R.tokens || 0,
    /* the whole the models' shares are of */
    total: Math.max(
      R.tokens || 0,
      models.reduce((sum, x) => sum + (x.tokens || 0), 0)
    ),
    money: m,
    ranks: { tokens: place },
  }
  /* each model's hundredths of the year's tokens, as the ring draws them */
  const marks = modelMarks(d)
  /* a field: a name over a figure, with what stands before and after the figure */
  const count = (k, n, u) => {
    const [v, unit] = n < 1e7 ? [nf.format(n), ''] : bigParts(n)
    return { k, v, u: unit + (u || '') }
  }
  const active = R.activeDays || 0
  const nightCalls = d.hours.slice(0, 5).reduce((sum, n) => sum + n, 0)
  const hour = (h) => `${String(h).padStart(2, '0')}:00`
  const ranked = (k, key) =>
    pool[key] && { k, pre: '第', v: String(pool[key].place), u: '名' }
  const peakDay = busiest && {
    k: `${dot(busiest.date)} 最忙`,
    v: nf.format(busiest.requests),
    u: '次',
  }
  /* every field a card may carry: one that says nothing of this account is left out */
  const F = {
    active: active > 1 && { k: '活跃', v: nf.format(active), u: '天' },
    streak: R.streak > 1 && { k: '连续', v: nf.format(R.streak), u: '天' },
    busiest: active > 1 && peakDay,
    perDay: active > 1 && {
      k: '日均',
      v: nf.format(Math.round((R.requests || 0) / days)),
      u: '次',
    },
    night: R.nightShare >= 0.005 && { k: '凌晨', v: pct(R.nightShare) },
    nightCalls: nightCalls > 0 && {
      k: '凌晨',
      v: nf.format(nightCalls),
      u: '次',
    },
    nights: R.lateNights > 0 && {
      k: '熬夜',
      v: nf.format(R.lateNights),
      u: '晚',
    },
    latest: late && { k: '最晚', v: late.time },
    lateModel: late && late.model && { k: '模型', v: String(late.model) },
    peak: { k: '高峰', v: hour(R.peakHour || 0) },
    weekend: R.weekendShare >= 0.005 && { k: '周末', v: pct(R.weekendShare) },
    models: { k: '模型', v: nf.format(models.length), u: '个' },
    first: { k: '首次', v: dot(R.since || d.siteOpened) },
    calls: count('调用', R.requests || 0, '次'),
    tokens: { ...count('', R.tokens || 0), k: 'Token' },
    mainShare: marks && { k: '主力', v: `${marks[0]}%` },
    /* the main model's own counts, for an account with no second model to name */
    mainCalls: main.requests > 0 && count('调用', main.requests, '次'),
    mainTokens: main.tokens > 0 && { ...count('', main.tokens), k: 'Token' },
    /* cached input over all input */
    cache: R.cacheTokens > 0 &&
      R.promptTokens > 0 && {
        k: '缓存命中',
        v: pct(Math.min(R.cacheTokens / R.promptTokens, 1)),
      },
    siteShare: R.site &&
      R.site.share >= 0.05 && { k: '占全站', v: pct(R.site.share) },
    number: R.userNumber && {
      k: '用户',
      pre: '第',
      v: String(R.userNumber),
      u: '号',
    },
  }
  const pick = (n, ...list) => list.filter(Boolean).slice(0, n)
  const title = R.title && R.title.id
  /* what earned the title, in the account's own figures. Every place is on the 年度排名 plate, among
     one set of accounts; a title is won among the active ones, and a place here would be of another set. */
  const earned =
    {
      nightShift: pick(3, F.nightCalls, F.nights, F.latest, F.peak),
      weekend: pick(3, F.weekend, F.active, F.calls),
      taster: pick(3, F.models, F.mainShare, F.calls),
      /* the day that won it is said even where it is the account's only day */
      sprinter: pick(3, peakDay, F.perDay, F.active, F.calls),
      regular: pick(3, F.streak, F.active, F.perDay),
    }[title] || pick(3, F.first, F.calls, F.models)
  /* the other counts the account stands highest in */
  const others = [
    ['调用', 'requests'],
    ['活跃', 'activeDays'],
    ['连续', 'streak'],
    ['模型数', 'models'],
    ['夜猫', 'nightShare'],
  ]
    .filter(([, key]) => pool[key] && pool[key].value > 0)
    .sort((a, b) => pool[a[1]].place - pool[b[1]].place)
  /* a place in the lower half is no field to show */
  const top = others
    .filter(([, key]) => pool[key].place * 2 <= pool[key].of)
    .map(([k, key]) => ranked(k, key))
  /* the whole count where it is short enough to read, or rounded with the whole beside it */
  const exact = (R.tokens || 0) < 1e7
  const [tk, tu] = exact ? [nf.format(R.tokens || 0), ''] : bigParts(R.tokens)
  /* the second and third models, each with a hundredth or more to say */
  const second = models
    .slice(1, 3)
    .map((x, k) => ({ x, share: marks ? marks[k + 1] : 0 }))
    .filter(({ share }) => share > 0)
    .map(({ x, share }) => ({ k: String(x.name), v: `${share}%`, id: true }))

  const CARDS = [
    {
      name: '全年 Token',
      emblem: 'groove',
      flip: true,
      hero: tk,
      unit: tu,
      side: exact ? '' : nf.format(R.tokens),
      /* a report without the two parts says only their sum */
      cells: pick(
        3,
        R.promptTokens != null && count('输入', R.promptTokens),
        R.completionTokens != null && count('输出', R.completionTokens),
        F.cache
      ),
    },
    {
      name: '总调用',
      emblem: 'days',
      hero: nf.format(R.requests),
      unit: '次',
      side: F.perDay ? `日均 ${F.perDay.v} 次` : '',
      cells: pick(3, F.active, F.streak, F.busiest, F.first, F.peak, F.models),
    },
    {
      name: '主力模型',
      emblem: 'share',
      flip: true,
      hero: String(main.name),
      model: true,
      /* the share the ring says in figures, for the card read out */
      said: marks ? `占 Token ${marks[0]}%` : '',
      side: main.days > 1 ? `用了 ${nf.format(main.days)} 天` : '',
      cells: pick(3, ...second, F.models, F.mainCalls, F.mainTokens),
    },
    late
      ? {
          name: '最晚一次',
          emblem: 'moon',
          flip: true,
          hero: late.time,
          side: dated(late.date),
          cells: pick(3, F.night, F.nights, F.lateModel, F.peak, F.weekend),
        }
      : {
          name: '夜猫指数',
          emblem: 'moon',
          flip: true,
          hero: pct(R.nightShare),
          unit: '在凌晨',
          cells: pick(3, F.peak, F.weekend, F.active),
        },
    {
      name: '全年省下',
      /* the saving is worked out from the official prices, not billed */
      note: '估算',
      emblem: 'saved',
      hero: yuan(m.savedCny),
      pre: '¥',
      /* an account that paid nothing saved the whole price: the price would say the headline twice */
      cells: pick(
        3,
        F.tokens,
        m.spentCny >= 0.005 && { k: '官方价', pre: '¥', v: amount(priceQ) },
        m.spentCny >= 0.005 && { k: '实付', pre: '¥', v: amount(spentQ) },
        F.calls,
        F.models
      ),
    },
    {
      name: '年度排名',
      note: 'Token 用量',
      noteRight: true,
      emblem: 'rank',
      flip: true,
      hero: String(place.place),
      pre: '第',
      unit: '名',
      aside: `共 ${place.of} 位`,
      cells: pick(3, F.siteShare, ...top, F.number, F.first, F.models),
    },
    {
      name: '年度称号',
      emblem: 'ursa',
      hero: (R.title && R.title.name) || '小熊伙伴',
      zh: true,
      side: R.userNumber ? `第 ${R.userNumber} 号用户` : '',
      cells: earned,
      gold: true,
    },
  ].map((c) => ({ ...c, tier: c.gold ? 2 : 0, legend: !!c.gold }))
  /* Each card's metal, and the three whose words are set another way:
     column: the fields stand one under another beside the emblem;
     split: the fields stand under the emblem, the headline over it;
     great: the place itself is the emblem, and no headline repeats it. */
  ;[
    'cobalt',
    'emerald',
    'bronze',
    'violet',
    'ruby',
    'silver',
    'goldDial',
  ].forEach((metal, i) => {
    CARDS[i].metal = metal
  })
  CARDS[0].column = true
  CARDS[3].split = true
  /* an account in the upper half of the ranking wears its place as large as the plate takes it;
     a place of four figures or more does not fit the window and keeps the pyramid */
  if (
    d.ranks.tokens.place * 2 <= Math.max(d.ranks.tokens.of, 1) &&
    d.ranks.tokens.place < 1000
  ) {
    Object.assign(CARDS[5], { emblem: 'place', great: true })
  } else CARDS[5].metal = 'silverLow'
  const LEG = 6
  const cellText = (c) => [c.k, (c.pre || '') + c.v + (c.u || '')].join(' ')
  /* a card read out: its numbers are pixels of an image, so they are also this text */
  const cardText = (i) => {
    const c = CARDS[i]
    const hero =
      c.pre === '¥'
        ? `¥${c.hero}`
        : [c.pre, c.hero, c.unit].filter(Boolean).join(' ')
    return [
      c.note ? `${c.name}（${c.note}）` : c.name,
      hero,
      c.said,
      c.aside || c.side,
      ...c.cells.map(cellText),
    ]
      .filter(Boolean)
      .join('，')
  }
  /* A card's place among the nine pictures of a post, across then down: the cover, three cards,
     the gold plate in the middle, three cards, the closing plate. The cards beside and above the
     gold plate are the ones laid the other way up, so the nine alternate like a chessboard. */
  const PLACE = [1, 2, 3, 5, 6, 7, 4]
  /* reveal order: the six dark plates as numbered, the gold one last */
  const ORDER = [0, 1, 2, 3, 4, 5, LEG]

  const room = W - 2 * M
  /* the headline of card c, no wider than max; over: the tallest its figures may stand */
  function headline(c, S, max = room) {
    const paint = `fill="${S.text}"`
    if (c.model) {
      /* a model's name in the numerals' face, as its id writes it: one line, or two where that sets it larger */
      const sized = (s, top) => {
        let size = top
        while (size > 44 && width(s, NUM, NUM_W, size, 0) > max) size -= 4
        return size
      }
      let lines = [c.hero],
        size = sized(c.hero, 168)
      const two = halves(c.hero)
      if (two) {
        const longer = two[0].length > two[1].length ? two[0] : two[1]
        const twoSize = sized(longer, 82)
        if (twoSize > size) {
          lines = two
          size = twoSize
        }
      }
      /* a name has letters below the line: it stands clear of the band */
      const base = ROW.hero - (lines.length > 1 ? 6 : size * 0.12)
      /* the face's hyphen is a hairline: struck heavier, it still parts the name at a phone's size */
      const hyphens = (shown) =>
        esc(shown).replaceAll(
          '-',
          `<tspan stroke="${S.text}" stroke-width="${f(size * 0.035)}">-</tspan>`
        )
      return lines
        .map((s, k) => {
          const shown = fitted(s, NUM, NUM_W, size, 0, max)
          const y = base - (lines.length - 1 - k) * size * 1.08
          return `<text x="${f(M - bearing(shown, NUM, NUM_W, size))}" y="${f(y)}" font-family="${NUM}" font-weight="${NUM_W}" font-size="${size}" ${paint}>${hyphens(shown)}</text>`
        })
        .join('')
    }
    const fam = c.zh ? ZH : NUM,
      wt = c.zh ? 900 : NUM_W,
      track = c.zh ? 8 : -3
    const sign = c.pre === '¥'
    const small = `font-family="${ZH}" font-weight="700" font-size="${SIZE.unit}"`
    const extra =
      (c.unit ? width(c.unit, ZH, 700, SIZE.unit, 2) + 16 : 0) +
      (c.pre && !sign ? width(c.pre, ZH, 700, SIZE.unit, 0) + 14 : 0)
    /* the yuan sign stands at three fifths of the figures, its top level with theirs */
    const signW = (size) =>
      sign ? width('¥', NUM, NUM_W, size * 0.6, 0) + size * 0.03 : 0
    let size = c.zh ? SIZE.zh : SIZE.hero
    while (
      size > 90 &&
      width(c.hero, fam, wt, size, track) * 1.03 + extra + signW(size) > max
    ) {
      size -= 4
    }
    const big = `font-family="${fam}" font-weight="${wt}" font-size="${size}" letter-spacing="${track}"`
    let lead = bearing(c.hero, fam, wt, size)
    let t = ''
    if (sign) {
      const lift = f(size * 0.75 * 0.4)
      lead = bearing('¥', NUM, NUM_W, size * 0.6)
      t += `<tspan font-family="${NUM}" font-weight="${NUM_W}" font-size="${f(size * 0.6)}" letter-spacing="0" dy="-${lift}">¥</tspan><tspan dx="${f(size * 0.03)}" dy="${lift}" ${big}>${esc(c.hero)}</tspan>`
    } else if (c.pre) {
      lead = bearing(c.pre, ZH, 700, SIZE.unit)
      t += `<tspan ${small}>${esc(c.pre)}</tspan><tspan dx="14" ${big}>${esc(c.hero)}</tspan>`
    } else {
      t += `<tspan ${big}>${esc(c.hero)}</tspan>`
    }
    if (c.unit) {
      t += `<tspan dx="16" ${small} letter-spacing="2">${esc(c.unit)}</tspan>`
    }
    return `<text x="${f(M - lead)}" y="${c.zh ? ROW.hero - 12 : ROW.hero}" ${paint}>${t}</text>`
  }

  /* ---------- the stamped fields ---------- */
  const SMALL = 34
  /* what stands before and after a field's figure, and how wide the two are */
  const beforeW = (c) => {
    if (!c.pre) return 0
    return c.pre === '¥'
      ? width('¥', NUM, NUM_W, 40, 0) + 4
      : width(c.pre, ZH, 600, SMALL, 0) + 8
  }
  const afterW = (c) => (c.u ? width(c.u, ZH, 600, SMALL, 0) + 8 : 0)
  /* a field's figure at a size, as the spans of one line */
  function figure(c, size, max) {
    const v = fitted(c.v, NUM, NUM_W, size, 0, max - beforeW(c) - afterW(c))
    const num = `font-family="${NUM}" font-weight="${NUM_W}"`
    const zh = `font-family="${ZH}" font-weight="600" font-size="${SMALL}"`
    let t = ''
    if (c.pre === '¥') {
      t += `<tspan ${num} font-size="40">¥</tspan><tspan dx="4" ${num} font-size="${size}">${esc(v)}</tspan>`
    } else {
      if (c.pre) t += `<tspan ${zh}>${esc(c.pre)}</tspan>`
      t += `<tspan ${c.pre ? 'dx="8" ' : ''}${num} font-size="${size}">${esc(v)}</tspan>`
    }
    if (c.u) t += `<tspan dx="8" ${zh}>${esc(c.u)}</tspan>`
    return t
  }
  /* the largest size a field's figure fits max at */
  const figureSize = (c, max) => {
    let size = SIZE.value
    while (
      size > 30 &&
      beforeW(c) + width(c.v, NUM, NUM_W, size, 0) + afterW(c) > max
    ) {
      size -= 2
    }
    return size
  }
  /* a field's name: a model's stands as its id writes it, in the text face */
  const labelFace = (c) =>
    c.id ? [TXT, 500, SIZE.label, 0.5] : [ZH, 600, SIZE.label, 3]
  /* A band of fields between two rules, from x0 to x1: a name over a figure, the figures of one size.
     Fields share the width evenly where their names fit, and by need where a long name does not. */
  function band(cells, x0, x1, top, S) {
    const tall = ROW.bandEnd - ROW.band
    const rule = `fill="none" stroke="${S.ink2}" stroke-width="${HAIR}"`
    let h =
      line([x0, top], [x1, top], rule) +
      line([x0, top + tall], [x1, top + tall], rule)
    const n = Math.max(cells.length, 1),
      total = x1 - x0
    const pad = (k) => (k ? 28 : 0) + 24
    const need = cells.map((c, k) => {
      const [fam, wt, size, track] = labelFace(c)
      return (
        Math.max(
          width(c.k, fam, wt, size, track),
          beforeW(c) + width(c.v, NUM, NUM_W, 44, 0) + afterW(c)
        ) + pad(k)
      )
    })
    let wide = cells.map(() => total / n)
    const sum = need.reduce((a, b) => a + b, 0)
    if (need.some((w) => w > total / n) && sum <= total) {
      wide = need.map((w) => w + (total - sum) / n)
    }
    const size = Math.min(
      ...cells.map((c, k) => figureSize(c, wide[k] - pad(k))),
      SIZE.value
    )
    let x = x0
    cells.forEach((c, k) => {
      if (k) h += line([x, top + 20], [x, top + tall - 20], rule)
      const at = x + (k ? 28 : 0),
        max = wide[k] - pad(k)
      const [fam, wt, ls, track] = labelFace(c)
      h += text(
        at,
        top + (ROW.label - ROW.band),
        fitted(c.k, fam, wt, ls, track, max),
        fam,
        wt,
        ls,
        S.sub,
        `letter-spacing="${track}"`
      )
      h += `<text x="${f(at)}" y="${top + (ROW.value - ROW.band)}" fill="${S.text}">${figure(c, size, max)}</text>`
      x += wide[k]
    })
    return h
  }
  /* A list of fields, a line each: the name on the left, the figure on the right, a hairline under it */
  function list(cells, top, pitch, S) {
    let h = ''
    cells.forEach((c, k) => {
      const y = top + k * pitch
      h += text(M, y, c.k, ZH, 600, SIZE.line, S.sub, 'letter-spacing="4"')
      const max = room - width(c.k, ZH, 600, SIZE.line, 4) - 60
      h += `<text x="${W - M}" y="${y}" text-anchor="end" fill="${S.text}">${figure(c, Math.min(figureSize(c, max), 50), max)}</text>`
      h += line(
        [M, y + 24],
        [W - M, y + 24],
        `fill="none" stroke="${S.ink3}" stroke-width="${HAIR}"`
      )
    })
    return h
  }
  /* The fields one under another beside the emblem, about the line y = mid: a name over a figure */
  function column(cells, x, wide, mid, pitch, S) {
    const rule = `fill="none" stroke="${S.ink2}" stroke-width="${HAIR}"`
    const size = Math.min(
      ...cells.map((c) => figureSize(c, wide - 24)),
      SIZE.value
    )
    const top = mid - ((cells.length - 1) * pitch) / 2
    let h = ''
    cells.forEach((c, k) => {
      const y = top + k * pitch
      if (k) h += line([x, y - pitch / 2], [x + wide - 60, y - pitch / 2], rule)
      const [fam, wt, ls, track] = labelFace(c)
      h += text(
        x,
        y - 18,
        fitted(c.k, fam, wt, ls, track, wide - 24),
        fam,
        wt,
        ls,
        S.sub,
        `letter-spacing="${track}"`
      )
      h += `<text x="${f(x)}" y="${f(y + 44)}" fill="${S.text}">${figure(c, size, wide - 24)}</text>`
    })
    return h
  }
  const wordmark = `${year} 年度回顾`
  /* the maker's line across the top of a plate, the quietest on it; no: the card's number of seven */
  const maker = (S, no) =>
    `${hallmark(
      M,
      ROW.head - 38,
      52,
      S.mark
    )}<text x="${M + 72}" y="${ROW.head}" font-family="${ZH}" font-weight="600" font-size="${SIZE.label}" fill="${S.sub}"><tspan letter-spacing="8">小熊</tspan><tspan dx="2" letter-spacing="3">API</tspan></text>` +
    `<text x="${W - M}" y="${ROW.head}" text-anchor="end" font-family="${ZH}" font-weight="600" font-size="${SIZE.label}" fill="${S.sub}" letter-spacing="6">${esc(wordmark)}${no ? `<tspan dx="22" font-family="${NUM}" font-weight="${NUM_W}" font-size="32" letter-spacing="2">${no}</tspan>` : ''}</text>`
  /* The account's number struck into the plate with punches, a figure at a time: no two stand quite alike.
     x: where the number ends. */
  function serial(x, y, S, u) {
    if (!R.userNumber) return ''
    const marks = [...String(R.userNumber).padStart(4, '0')]
    const pitch = 25
    const struck = (fill) => {
      let h = text(
        x - marks.length * pitch - 4,
        y,
        'No.',
        NUM,
        NUM_W,
        SIZE.line,
        fill,
        'text-anchor="end" letter-spacing="1"'
      )
      marks.forEach((ch, k) => {
        /* the same account's punches fall the same way on every plate */
        const seed = (R.userNumber * 31 + k * 17) % 13
        const cx = x - (marks.length - 1 - k) * pitch
        const turn = ((seed % 7) - 3) * 0.7,
          dy = ((seed % 5) - 2) * 0.8
        h += `<text x="${f(cx)}" y="${f(y + dy)}" text-anchor="middle" transform="rotate(${f(turn)} ${f(cx)} ${y})" font-family="${NUM}" font-weight="${NUM_W}" font-size="${SIZE.line}" fill="${fill}">${esc(ch)}</text>`
      })
      return h
    }
    /* on a pale plate the lip of light beside each thin stroke washes the figures out: a faint lip under them instead */
    if (S.plain) {
      return `<g transform="translate(1.2 1.6)" opacity=".5">${struck('#fff')}</g><g stroke="${S.struck}" stroke-width="1.1">${struck(S.struck)}</g>`
    }
    return `<g filter="url(#eng${u})">${struck(S.struck)}</g>`
  }
  /* the owner's line across the foot: whose plate, and the account's number */
  const owner = (S, u, name = R.name) =>
    text(
      M,
      ROW.foot,
      fitted(name, NAME, 500, SIZE.line, 2, 560),
      NAME,
      500,
      SIZE.line,
      S.sub,
      'letter-spacing="2"'
    ) + (S.plain ? '' : serial(W - M - 10, ROW.foot, S, u))

  /* Where card i's emblem stands and how large: its middle (ex, ey) and the transform that puts it there.
     A poster's small plate (bare) keeps the emblem in the middle, and lower where the place is the emblem. */
  const standing = (i, bare) => {
    const c = CARDS[i]
    const [mx, my, ms] = SKINS[c.metal].em || [0, 0, 1]
    const low = c.great ? 190 : 44
    const ex = C.x + (bare ? 0 : mx),
      ey = C.y + (bare ? low : (c.flip ? DROP : 0) + my)
    return {
      ex,
      ey,
      stand: `transform="translate(${f(ex - C.x * ms)} ${f(ey - C.y * ms)}) scale(${ms})"`,
    }
  }
  /* ---------- one card: all of a picture but its outer tag ---------- */
  /* bare: the card's name, emblem and headline alone and larger, as the poster's small plates show it */
  function cardBody(i, u, bare) {
    const c = CARDS[i]
    const S = SKINS[c.metal]
    const k = PLACE[i]
    const flip = c.flip && !bare
    const { ex, ey, stand } = standing(i, bare)
    let h = defs(S, u, k) + plate(S, u, k, ey, ex)
    const named = `<text x="${M}" y="${ROW.name}" font-family="${ZH}" font-weight="700" font-size="${SIZE.name}" fill="${S.text}" letter-spacing="5">${esc(c.name)}${c.note && !c.noteRight ? `<tspan dx="16" font-weight="500" font-size="${SIZE.line}" letter-spacing="3" fill="${S.sub}">${esc(c.note)}</tspan>` : ''}</text>`
    if (bare) {
      /* the words a third larger, the band's room theirs */
      const z = 1.36,
        base = c.great ? 1296 + (ROW.hero - ROW.name) * 1.36 : 1296
      return (
        `${
          h
        }<g ${stand} filter="url(#eng${u})">${EM[c.emblem](d, S, { uid: u })}</g>` +
        `<g filter="url(#cut${u})" transform="translate(${f(M * (1 - z))} ${f(base - ROW.hero * z)}) scale(${z})">${named}${c.great ? '' : headline(c, S, room / z)}</g>`
      )
    }
    h += `<g filter="url(#eng${u})" ${stand}>${EM[c.emblem](d, S, { uid: u })}</g>`
    h += `<g filter="url(#cut${u})">`
    h += `<g${flip ? ` transform="translate(0 ${LIFT})"` : ''}>`
    h += named
    const side = c.noteRight ? c.note : c.side
    if (side) {
      const taken =
        width(c.name, ZH, 700, SIZE.name, 5) +
        (c.note && !c.noteRight ? width(c.note, ZH, 500, SIZE.line, 3) + 16 : 0)
      h += text(
        W - M,
        ROW.name,
        fitted(side, TXT, 500, SIZE.line, 1, room - taken - 48),
        TXT,
        500,
        SIZE.line,
        S.sub,
        'letter-spacing="1" text-anchor="end"'
      )
    }
    /* what stands at the far end of the headline's line */
    const aside = c.aside ? width(c.aside, ZH, 600, SIZE.unit, 2) : 0
    if (!c.great) h += headline(c, S, room - (aside ? aside + 40 : 0))
    if (c.aside && !c.great) {
      h += text(
        W - M,
        ROW.hero,
        c.aside,
        ZH,
        600,
        SIZE.unit,
        S.sub,
        'letter-spacing="2" text-anchor="end"'
      )
    }
    if (!c.column && !c.split) {
      h += band(c.cells, M, W - M, ROW.band - (c.great ? 190 : 0), S)
    }
    h += `</g>`
    if (c.split) h += band(c.cells, M, W - M, ROW.band, S)
    if (c.column) h += column(c.cells, M, 262, ey, 196, S)
    h += maker(S, `${String(ORDER.indexOf(i) + 1).padStart(2, '0')}/07`)
    h += owner(S, u)
    /* a pale plate's serial lies outside the cut of the words: see serial */
    return `${h}</g>${S.plain ? serial(W - M - 10, ROW.foot, S, u) : ''}`
  }
  /* each picture is built once for a set of fonts */
  let cache = {},
    cachedWith = FONT_CSS
  const once = (key, build) => {
    if (cachedWith !== FONT_CSS) {
      cache = {}
      cachedWith = FONT_CSS
    }
    return (cache[key] ??= build())
  }
  const cardSVG = (i) => once(`c${i}`, () => picture(W, H, cardBody(i, i)))
  /* card i's emblem alone, white on nothing: the mask of the light that runs along its lines */
  const etchSVG = (i) =>
    once(`e${i}`, () =>
      picture(
        W,
        H,
        `<g ${standing(i).stand}>${EM[CARDS[i].emblem](d, SKINS.etch, { uid: 'e' })}</g>`
      )
    )
  /* a plate with no card on it; k: its place among the nine */
  /* over: what lies on the plate and is not cut into it */
  const blank = (u, S, inner, k, over = '') =>
    picture(
      W,
      H,
      `${defs(S, u, k)}${plate(S, u, k)}<g filter="url(#cut${u})">${inner(S)}</g>${over}`
    )
  /* the cards' back: the mark alone; the gold card's back is gold */
  const backSVG = (gold) =>
    once(gold ? 'backg' : 'back', () =>
      blank(gold ? 'bg' : 'b', SKINS[gold ? 'gold' : 'night'], (S) =>
        hallmark(330, 562, 420, S.ink)
      )
    )
  /* the cover names the set: a rivet of each card's metal, in the order the cards turn */
  const rivets = (y) => {
    const r = 15,
      pitch = 52
    const x0 = 540 - 3 * pitch
    let h = ''
    ORDER.forEach((i, k) => {
      const m = SKINS[CARDS[i].metal]
      const x = x0 + k * pitch
      h += `<radialGradient id="sw${k}" cx=".36" cy=".32" r=".8"><stop offset="0" stop-color="${m.plate[0]}"/><stop offset="1" stop-color="${m.plate[1]}"/></radialGradient>`
      h += `${circle(x + 1.5, y + 2.5, r + 3, 'fill="#000" fill-opacity=".75"')}${circle(x, y, r, `fill="url(#sw${k})"`)}<path d="M${f(x - r * 0.62)} ${f(y - r * 0.2)}A${f(r * 0.66)} ${f(r * 0.66)} 0 0 1 ${f(x + r * 0.2)} ${f(y - r * 0.62)}" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2" stroke-linecap="round"/>`
    })
    return h
  }
  /* the two plates that open and close a nine-picture post */
  const first = called(R.firstRequest)
  /* the first: whose year it is, and how it began */
  const coverSVG = () =>
    once('cover', () =>
      blank(
        'v',
        SKINS.night,
        (S) => {
          let size = 96
          while (size > 56 && width(R.name, NAME, 500, size, 3) > room) {
            size -= 4
          }
          return (
            hallmark(370, 236, 340, S.ink) +
            text(
              540,
              770,
              year,
              NUM,
              NUM_W,
              240,
              'url(#foil)',
              'text-anchor="middle" letter-spacing="-2"'
            ) +
            text(
              540,
              924,
              fitted(R.name, NAME, 500, size, 3, room),
              NAME,
              500,
              size,
              S.text,
              'text-anchor="middle" letter-spacing="3"'
            ) +
            band(
              first
                ? pick(
                    3,
                    { k: '首次调用', v: dot(first.date) },
                    { k: '时间', v: first.time },
                    first.model && { k: '模型', v: String(first.model) }
                  )
                : pick(3, F.first, F.active, F.models),
              M,
              W - M,
              ROW.band,
              S
            ) +
            maker(S) +
            owner(S, 'v', `${dot(R.since || d.siteOpened)} – 12.31`)
          )
        },
        0,
        rivets(992)
      )
    )
  /* the last: the year's title over the year in six lines */
  const endSVG = () =>
    once('end', () =>
      blank(
        'n',
        SKINS.night,
        (S) => {
          const rows = pick(
            6,
            F.tokens,
            F.calls,
            F.active,
            { k: '主力', v: String(main.name) },
            F.latest,
            /* an estimate wherever it is said: this picture is posted alone too */
            { k: '估算省下', pre: '¥', v: yuan(m.savedCny) },
            place.place * 2 <= place.of && {
              k: '排名',
              pre: '第',
              v: String(place.place),
              u: '名',
            },
            F.models,
            F.first
          )
          return (
            dipperMark(540, 404, 270, S.ink, 'url(#foil)') +
            text(
              540,
              716,
              (R.title && R.title.name) || '小熊伙伴',
              ZH,
              900,
              132,
              S.text,
              'text-anchor="middle" letter-spacing="10"'
            ) +
            list(rows, 812, 70, S) +
            maker(S) +
            text(
              M,
              ROW.foot,
              'api.little-bear.app',
              TXT,
              500,
              SIZE.line,
              'url(#foil)',
              'letter-spacing="2"'
            ) +
            serial(W - M - 10, ROW.foot, S, 'n')
          )
        },
        8
      )
    )
  /* all seven in one square picture: a grid of four by three, the gold plate over four cells,
     the last two cells for whose year this is */
  const posterSVG = () =>
    once('poster', () => {
      const S = SKINS.night
      const side = 48,
        gx = 20,
        gy = (gx * 4) / 3,
        s = (W - 2 * side - 3 * gx) / 4,
        ch = (s * 4) / 3,
        head = (W - 3 * ch - 2 * gy) / 2
      const col = (k) => side + k * (s + gx),
        row = (k) => head + k * (ch + gy)
      const put = (i, x, y, w, bare) =>
        `<g transform="translate(${f(x)} ${f(y)}) scale(${Math.round((w / W) * 100000) / 100000})"><rect x="8" y="16" width="${W - 16}" height="${H - 8}" fill="#000" opacity=".6" filter="url(#psh)"/>${cardBody(i, `p${i}`, bare)}</g>`
      let b = put(LEG, col(0), row(0), 2 * s + gx)
      b += put(0, col(2), row(0), s, true) + put(1, col(3), row(0), s, true)
      b += put(2, col(2), row(1), s, true) + put(3, col(3), row(1), s, true)
      b += put(4, col(0), row(2), s, true) + put(5, col(1), row(2), s, true)
      /* whose year: the name first, then the maker and where to find it */
      const lx = col(2),
        ly = row(2),
        lw = 2 * s + gx
      let size = 56
      while (size > 32 && width(R.name, NAME, 500, size, 2) > lw) size -= 2
      b += hallmark(lx, ly + 34, 84, S.ink)
      b += text(
        lx,
        ly + 196,
        fitted(R.name, NAME, 500, size, 2, lw),
        NAME,
        500,
        size,
        S.text,
        'letter-spacing="2"'
      )
      b += `<text x="${f(lx)}" y="${f(ly + 252)}" font-family="${ZH}" font-weight="600" font-size="32" fill="${S.sub}" letter-spacing="3">小熊API ${esc(wordmark)}</text>`
      b += text(
        lx,
        ly + 300,
        'api.little-bear.app',
        TXT,
        500,
        30,
        'url(#foil)',
        'letter-spacing="1.5"'
      )
      return picture(
        W,
        W,
        `<defs><filter id="psh" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="16"/></filter></defs><rect width="${W}" height="${W}" fill="#0B0B0D"/>${b}`
      )
    })

  return {
    R,
    CARDS,
    cardText,
    ORDER,
    LEG,
    cardSVG,
    etchSVG,
    backSVG,
    coverSVG,
    endSVG,
    posterSVG,
    STAR_OF,
    UMI_LINES,
  }
}
