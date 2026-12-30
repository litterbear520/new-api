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
 * one picture of 1080 x 1440 and the picture is the plate: six dark anodised
 * plates and one gold plate, each with an emblem engraved from the account's
 * own numbers. WeChat shows a picture of a nine-picture post as its centre
 * square (rows 180 to 1260): the emblem, the card's name, its headline and
 * the hallmark all sit inside that square. No DOM besides an optional canvas
 * for measuring text.
 */
export const CARD_W = 1080
export const CARD_H = 1440
const W = CARD_W,
  H = CARD_H,
  M = 84,
  TAU = Math.PI * 2,
  DEG = Math.PI / 180
/* where an emblem sits */
const C = { x: 540, y: 590, R: 350 }
/* the rows of a card's words: its name, its headline's baseline, the line under it */
const ROW = { name: 986, hero: 1192, sub: 1276 }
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
const pt = (p) => f(p[0]) + ' ' + f(p[1])
const line = (a, b, attr) => `<path d="M${pt(a)}L${pt(b)}" ${attr}/>`
const circle = (cx, cy, r, attr) =>
  `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" ${attr}/>`
const arc = (cx, cy, r, a0, a1) => {
  const p0 = P(cx, cy, r, a0),
    p1 = P(cx, cy, r, a1)
  return `M${pt(p0)}A${f(r)} ${f(r)} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${pt(p1)}`
}

/* ---------- plates ---------- */
const SKINS = {
  night: {
    plate: ['#2C2B31', '#131216'],
    ink: '#EFEBE0',
    ink2: 'rgba(239,235,224,.6)',
    ink3: 'rgba(239,235,224,.3)',
    accent: 'url(#foil)',
    turn: 'rgba(58,36,6,.36)',
    text: '#F5F2E9',
    sub: 'rgba(245,242,233,.74)',
    mark: 'rgba(245,242,233,.6)',
    hole: '#060607',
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
    sub: 'rgba(51,33,10,.84)',
    mark: 'rgba(51,33,10,.66)',
    hole: '#1B1306',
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
  },
}

/* ---------- type ---------- */
/* The three card faces (fonts/OFL.txt). An SVG drawn as an image cannot load
   a file, so each picture carries them as data URLs; until setCardFonts runs
   the system's serifs stand in. */
const NUM = "LBNum,'Bodoni 72',Didot,Georgia,serif",
  NUM_W = 600
const SONG =
  "'Songti SC','Noto Serif CJK SC','Source Han Serif SC',STSong,SimSun,serif"
const ZH = 'LBSong,' + SONG
/* one Latin and numeral face for everything under headline size, ahead of the Chinese face */
const TXT = 'LBText,LBSong,Georgia,' + SONG
/* an account's name may hold any character: the Chinese face's few glyphs would mix with the system's */
const NAME = 'LBText,Georgia,' + SONG
const SIZE = { mark: 30, sub: 38, name: 48, unit: 72, hero: 232, zh: 200 }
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
    mctx.font = `${weight} ${size}px ${family}`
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
  mctx.font = `${weight} ${size}px ${family}`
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
    width(chars.join('') + '…', family, weight, size, track) > max
  ) {
    chars.pop()
  }
  return chars.join('') + '…'
}

/* ---------- numbers and words ---------- */
const nf = new Intl.NumberFormat('en-US')
const trim = (n) => n.toFixed(2).replace(/\.?0+$/, '')
const big = (n) => {
  if (n >= 1e12) return trim(Math.round(n / 1e10) / 100) + ' 万亿'
  if (n >= 1e8) return trim(Math.round(n / 1e6) / 100) + ' 亿'
  if (n >= 1e4) return Math.round(n / 1e4) + ' 万'
  return nf.format(n)
}
/* an amount without its sign: whole yuan from a hundred up */
const yuan = (n) => (n >= 100 ? nf.format(Math.round(n)) : (n || 0).toFixed(2))
const pct = (x) => Math.round((x || 0) * 100) + '%'
/* a share just short of all: 99.9%, never a rounded-up 100% */
const pctBelow = (x) =>
  x >= 0.995 && x < 1 ? (Math.floor(x * 1000) / 10).toFixed(1) + '%' : pct(x)
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const dayNo = (s) => Math.round(Date.parse(s + 'T00:00:00Z') / 864e5)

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
/* the line weight for marks that far apart */
function weightFor(pitch, bold, line) {
  if (pitch > bold) {
    return BOLD
  }
  return pitch > line ? LINE : HAIR
}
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

/* 总调用: the year as one unbroken groove; the groove swings as far as that day's calls */
EM.groove = (d, S) => {
  const { x: cx, y: cy, R } = C
  const start = dayNo(d.siteOpened),
    end = dayNo(d.year + '-12-31'),
    n = Math.max(end - start + 1, 1)
  const by = new Map(d.daily.map((x) => [dayNo(x.date) - start, x.requests]))
  const max = d.daily.reduce((top, x) => Math.max(top, x.requests), 1)
  const env = (i) => {
    const v = by.get(i) || 0
    return v ? 0.15 + 0.85 * (v / max) : 0
  }
  /* a turn a week, or as many weeks as keep the groove to sixteen turns */
  const per = 7 * Math.max(1, Math.ceil(n / 7 / 16)),
    turns = Math.max(n / per, 1)
  const rIn = R * 0.27,
    rOut = R - 26
  const pitch = (rOut - rIn) / turns
  const amp = Math.min(pitch * 0.42, 16)
  const wide = weightFor(pitch, 30, 13)
  /* nine points to a swing of the groove */
  const STEP = per / (49 * 9)
  const at = (t, a) =>
    P(
      cx,
      cy,
      rIn + (rOut - rIn) * (t / n) + a * amp * Math.sin((t * TAU * 49) / per),
      (t / per) * TAU
    )
  let dpath = ''
  for (let t = 0; t <= n + 1e-9; t += STEP) {
    const u = t - 0.5,
      i = Math.floor(u),
      s = u - i,
      e = s * s * (3 - 2 * s)
    dpath += (dpath ? 'L' : 'M') + pt(at(t, env(i) * (1 - e) + env(i + 1) * e))
  }
  let h = circle(
    cx,
    cy,
    R,
    `fill="none" stroke="${S.ink}" stroke-width="${LINE}"`
  )
  h += `<path d="${dpath}" fill="none" stroke="${S.ink}" stroke-width="${wide}" stroke-linejoin="round" stroke-linecap="round"/>`
  /* the groove's two ends */
  for (const t of [0, n]) {
    const p = at(t, 0)
    h += circle(p[0], p[1], wide * 1.5, `fill="${S.ink}"`)
  }
  /* the label and the spindle hole */
  h += circle(cx, cy, R * 0.17, `fill="${S.accent}"`)
  h += circle(cx, cy, 10, `fill="${S.hole}"`)
  return h
}

/* 主力模型: a hundred marks round a ring, one for each hundredth of the year's tokens. A model's
   marks stand together, the main model's first, long and gold; the smaller the model the shorter. */
EM.share = (d, S) => {
  const { x: cx, y: cy, R } = C
  const total =
    Math.max(
      d.tokens,
      d.models.reduce((s, m) => s + m.tokens, 0)
    ) || 1
  const parts = d.models.map((m) => (m.tokens / total) * 100)
  const marks = parts.map(Math.floor)
  if (marks.length) marks[0] = clamp(Math.round(parts[0]), 1, 100)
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
  const LEN = [0.42, 0.25, 0.18, 0.12]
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
  while (j < 100) mark(0.07, S.ink2, LINE)
  h += circle(
    cx,
    cy,
    R * 0.5,
    `fill="none" stroke="${S.ink3}" stroke-width="${HAIR}"`
  )
  return h
}

/* 最忙的一天: a mark a day across the year, as tall as that day's calls; the busiest day is the one
   gold mark. A long year stands several days to a mark, each as tall as its busiest. */
EM.wave = (d, S) => {
  const { x: cx, y: cy, R } = C
  const start = dayNo(d.siteOpened),
    end = dayNo(d.year + '-12-31'),
    n = Math.max(end - start + 1, 1)
  const per = Math.ceil(n / 76),
    cols = Math.ceil(n / per)
  const vals = Array.from({ length: cols }, () => 0)
  for (const x of d.daily) {
    const k = Math.floor((dayNo(x.date) - start) / per)
    if (k >= 0 && k < cols) vals[k] = Math.max(vals[k], x.requests)
  }
  const max = Math.max(...vals, 1)
  const mine = clamp(
    Math.floor((dayNo(d.busiestDay.date) - start) / per),
    0,
    cols - 1
  )
  const pitch = Math.min((2 * R) / cols, 26)
  const wide = weightFor(pitch, 15, 7.5)
  const x0 = cx - ((cols - 1) * pitch) / 2
  let h = ''
  vals.forEach((v, k) => {
    if (k === mine) return
    const half = v ? 5 + (R * 0.86 - 5) * (v / max) : 0
    h += line(
      [x0 + k * pitch, cy - half],
      [x0 + k * pitch, cy + half],
      `stroke="${v ? S.ink : S.ink2}" stroke-width="${wide}" stroke-linecap="round"`
    )
  })
  h += line(
    [x0 + mine * pitch, cy - R],
    [x0 + mine * pitch, cy + R],
    `stroke="${S.accent}" stroke-width="${Math.max(wide, BOLD)}" stroke-linecap="round"`
  )
  return h
}

/* 夜猫指数: a 24-hour dial of the year's hours around a moon lit as far as the night's share */
EM.moon = (d, S) => {
  const { x: cx, y: cy, R } = C
  const max = Math.max(...d.hours, 1)
  let h = circle(
    cx,
    cy,
    R,
    `fill="none" stroke="${S.ink}" stroke-width="${LINE}"`
  )
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * TAU,
      six = k % 6 === 0
    h += line(
      P(cx, cy, R - (six ? 34 : 18), a),
      P(cx, cy, R, a),
      `stroke="${S.ink}" stroke-width="${six ? BOLD : HAIR}"`
    )
  }
  /* the hours the share counts, 0 to 5 o'clock: a second line inside the ring */
  h += `<path d="${arc(cx, cy, R - 16, 0, (5 / 24) * TAU)}" fill="none" stroke="${S.ink}" stroke-width="${LINE}"/>`
  const r0 = R * 0.52,
    span = R * 0.32
  d.hours.forEach((v, k) => {
    const a = ((k + 0.5) / 24) * TAU
    h += line(
      P(cx, cy, r0, a),
      P(cx, cy, r0 + 6 + span * (v / max), a),
      `stroke="${S.ink}" stroke-width="${BOLD}"`
    )
  })
  const m = R * 0.42,
    share = clamp(d.nightShare, 0.02, 1)
  const rx = m * Math.abs(1 - 2 * share)
  h +=
    share >= 0.999
      ? circle(cx, cy, m, `fill="${S.accent}"`)
      : `<path d="M${f(cx)} ${f(cy - m)}A${f(m)} ${f(m)} 0 0 1 ${f(cx)} ${f(cy + m)}A${f(rx)} ${f(m)} 0 0 ${share < 0.5 ? 0 : 1} ${f(cx)} ${f(cy - m)}Z" fill="${S.accent}"/>`
  h += circle(cx, cy, m, `fill="none" stroke="${S.ink}" stroke-width="${LINE}"`)
  return h
}

/* 全年省下: the official price as a coin, what was paid as the hole punched in it */
EM.saved = (d, S, o) => {
  const { x: cx, y: cy, R } = C
  const m = d.money
  const ratio = clamp(m.spentCny / Math.max(m.officialCny, 0.01), 0.004, 0.92)
  const body = R - 32
  const r = body * Math.sqrt(ratio)
  const [sx, sy] = P(cx, cy, Math.max(body - r - 36, 0), 42 * DEG)
  const id = 'sv' + o.uid
  const round = (x, y, q) =>
    `M${f(x - q)} ${f(y)}a${f(q)} ${f(q)} 0 1 0 ${f(q * 2)} 0a${f(q)} ${f(q)} 0 1 0 ${f(-q * 2)} 0Z`
  const coin = round(cx, cy, body) + round(sx, sy, r)
  /* the reeded edge */
  let h = ''
  for (let k = 0; k < 120; k++) {
    const a = (k / 120) * TAU
    h += line(
      P(cx, cy, R - 20, a),
      P(cx, cy, R, a),
      `stroke="${S.accent}" stroke-width="${BOLD}"`
    )
  }
  h += `<path fill-rule="evenodd" d="${coin}" fill="${S.accent}"/>`
  /* the face is turned on a lathe: fine rings about its centre */
  let rings = ''
  for (let q = 22; q < body - 10; q += 16) {
    rings += circle(cx, cy, q, '')
  }
  h += `<clipPath id="${id}"><path clip-rule="evenodd" d="${coin}"/></clipPath>`
  h += `<g clip-path="url(#${id})" fill="none" stroke="${S.turn}" stroke-width="${HAIR}">${rings}</g>`
  h += circle(sx, sy, r, `fill="none" stroke="${S.ink}" stroke-width="${LINE}"`)
  return h
}

/* 年度排名: a dot an account, the first place alone at the top and each row one wider; the
   account's own dot is the gold one. A large site stands several accounts to a dot. */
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
    /* the last row may be short: it stands in the middle */
    const held = Math.min(row + 1, dots - k)
    for (let col = 0; col < held; col++, k++) {
      const x = cx + (col - (held - 1) / 2) * pitch,
        y = top + row * rise
      if (k === mine) {
        const big = Math.max(pitch * 0.44, 13)
        own =
          circle(x, y, big + 7, `fill="${S.hole}"`) +
          circle(x, y, big, `fill="${S.accent}"`)
      } else {
        h += circle(x, y, r, `fill="${S.ink}"`)
      }
    }
  }
  return h + own
}

/* 年度称号: the Little Dipper on a dial about the pole */
EM.ursa = (d, S) => {
  const { x: cx, y: cy, R } = C
  const rim = R - 16
  let h = ''
  for (const q of [0.3, 0.55, 0.8]) {
    h += circle(
      cx,
      cy,
      rim * q,
      `fill="none" stroke="${S.ink3}" stroke-width="${HAIR}"`
    )
  }
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU
    h += line(
      P(cx, cy, rim * 0.3, a),
      P(cx, cy, rim, a),
      `stroke="${S.ink3}" stroke-width="${HAIR}"`
    )
  }
  h += circle(cx, cy, R, `fill="none" stroke="${S.ink}" stroke-width="${LINE}"`)
  h += circle(
    cx,
    cy,
    rim,
    `fill="none" stroke="${S.ink}" stroke-width="${HAIR}"`
  )
  for (let t = 0; t < 72; t++) {
    const a = (t / 72) * TAU,
      hour = t % 6 === 0
    h += line(
      P(cx, cy, rim - (hour ? 26 : 12), a),
      P(cx, cy, rim, a),
      `stroke="${S.ink}" stroke-width="${hour ? LINE : HAIR}"`
    )
  }
  return h + dipperMark(cx, cy + 6, R * 1.02, S.ink, S.ink)
}

/* ---------- the plate itself ---------- */
/* u keeps the ids apart where several plates share one picture (the poster) */
function defs(S, u) {
  return `<defs>
<linearGradient id="pl${u}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${W}" y2="${H}"><stop offset="0" stop-color="${S.plate[0]}"/><stop offset="1" stop-color="${S.plate[1]}"/></linearGradient>
<linearGradient id="sheen${u}" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${W}" y2="0" gradientTransform="rotate(14 540 720)"><stop offset="0" stop-color="#000" stop-opacity=".2"/><stop offset=".16" stop-color="#fff" stop-opacity="0"/><stop offset=".22" stop-color="#fff" stop-opacity="0"/><stop offset=".36" stop-color="#fff" stop-opacity="${S.sheen}"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset=".8" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".26"/></linearGradient>
<radialGradient id="vig${u}" gradientUnits="userSpaceOnUse" cx="460" cy="600" r="1000"><stop offset=".45" stop-color="${S.vig[0]}" stop-opacity="0"/><stop offset="1" stop-color="${S.vig[0]}" stop-opacity="${S.vig[1]}"/></radialGradient>
<linearGradient id="foil" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="1080" y2="560"><stop offset="0" stop-color="#94702E"/><stop offset=".24" stop-color="#C29B4D"/><stop offset=".44" stop-color="#E6CB88"/><stop offset=".5" stop-color="#F4E4B0"/><stop offset=".57" stop-color="#DEBF76"/><stop offset=".8" stop-color="#B58D43"/><stop offset="1" stop-color="#8C692A"/></linearGradient>
<linearGradient id="sink${u}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".8"/><stop offset=".5" stop-color="#000" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="${S.edge[0]}"/></linearGradient>
<filter id="bl${u}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.014 0.85" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  2.4 0 0 0 -1.2"/></filter>
<filter id="bd${u}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.018 1.05" numOctaves="2" seed="19"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.4 0 0 0 -1.2"/></filter>
<filter id="gr${u}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .06 0"/></filter>
<filter id="eng${u}" x="-3%" y="-3%" width="106%" height="106%"><feOffset in="SourceAlpha" dx="-1.8" dy="-2.2" result="a"/><feFlood flood-color="${S.shade[0]}" flood-opacity="${S.shade[1]}"/><feComposite in2="a" operator="in" result="sh"/><feOffset in="SourceAlpha" dx="1.6" dy="2" result="b"/><feFlood flood-color="${S.lip[0]}" flood-opacity="${S.lip[1]}"/><feComposite in2="b" operator="in" result="hl"/><feMerge><feMergeNode in="sh"/><feMergeNode in="hl"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
<filter id="cut${u}" x="-3%" y="-3%" width="106%" height="106%"><feOffset in="SourceAlpha" dx="-1.2" dy="-1.5" result="a"/><feFlood flood-color="${S.shade[0]}" flood-opacity="${S.shade[1]}"/><feComposite in2="a" operator="in" result="sh"/><feOffset in="SourceAlpha" dx="1.2" dy="1.5" result="b"/><feFlood flood-color="${S.lip[0]}" flood-opacity="${S.lip[1]}"/><feComposite in2="b" operator="in" result="hl"/><feMerge><feMergeNode in="sh"/><feMergeNode in="hl"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>`
}
function plate(S, u) {
  let h = `<rect width="${W}" height="${H}" fill="url(#pl${u})"/>`
  h += `<rect width="${W}" height="${H}" filter="url(#bl${u})" opacity="${S.brush[0]}"/><rect width="${W}" height="${H}" filter="url(#bd${u})" opacity="${S.brush[1]}"/>`
  h += `<rect width="${W}" height="${H}" fill="url(#vig${u})"/><rect width="${W}" height="${H}" fill="url(#sheen${u})"/><rect width="${W}" height="${H}" filter="url(#gr${u})"/>`
  /* the plate's chamfer, lit from the top left */
  h += `<path d="M2.5 ${H}V2.5H${W}" fill="none" stroke="#fff" stroke-opacity="${S.edge[0]}" stroke-width="5"/><path d="M${W - 2.5} 0V${H - 2.5}H0" fill="none" stroke="#000" stroke-opacity="${S.edge[1]}" stroke-width="5"/>`
  /* four countersunk holes */
  for (const [x, y] of [
    [56, 56],
    [W - 56, 56],
    [56, H - 56],
    [W - 56, H - 56],
  ]) {
    h +=
      circle(x, y, 21, `fill="url(#sink${u})"`) +
      circle(x, y, 11, `fill="${S.hole}"`)
  }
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
  const savedRatio = m.officialCny > 0 ? m.savedCny / m.officialCny : 0
  const rk = R.ranks
  /* the place among every account that called this year; a report without it gives the place among the active ones */
  const all = R.ranksAll && R.ranksAll.tokens
  const place = all || rk.tokens
  const busiest = R.busiestDay
  const busy = new Date(busiest.date + 'T00:00:00Z')
  /* what the emblems read */
  const d = {
    year,
    siteOpened: R.siteOpened || R.since,
    daily: R.daily || [],
    hours: Array.from({ length: 24 }, (_, k) => (R.hours && R.hours[k]) || 0),
    peakHour: R.peakHour || 0,
    nightShare: R.nightShare || 0,
    busiestDay: busiest,
    models,
    tokens: R.tokens || 0,
    money: m,
    ranks: { tokens: place },
  }
  const title = R.title && R.title.id
  const titleLine =
    {
      sprinter: `最忙那天冲了 ${nf.format(busiest.requests)} 次`,
      nightShift: `${pct(R.nightShare)} 的调用在凌晨`,
      weekend: `${pct(R.weekendShare)} 的调用在周末`,
      taster: `用过 ${rk.models.value} 个模型`,
      regular: `连续 ${R.streak} 天没断`,
    }[title] || '这一年，小熊记得你'

  const CARDS = [
    {
      name: '总调用',
      emblem: 'groove',
      hero: nf.format(R.requests),
      unit: '次',
      sub: `${big(R.tokens)} Token`,
    },
    {
      name: '主力模型',
      emblem: 'share',
      hero: String(main.name),
      model: true,
      sub: `全年 ${pct(main.tokens / Math.max(R.tokens, 1))} 的 Token`,
    },
    {
      name: '最忙的一天',
      emblem: 'wave',
      hero: nf.format(busiest.requests),
      unit: '次',
      sub: `${busy.getUTCMonth() + 1} 月 ${busy.getUTCDate()} 日 ${WEEK[busy.getUTCDay()]}`,
    },
    {
      name: '夜猫指数',
      emblem: 'moon',
      hero: pct(R.nightShare),
      unit: '在凌晨',
      sub: `全天最忙 ${d.peakHour} 点`,
    },
    {
      name: '全年省下',
      /* the saving is worked out from the official prices, not billed */
      note: '估算',
      emblem: 'saved',
      hero: yuan(m.savedCny),
      pre: '¥',
      sub: `比官方价省 ${pctBelow(savedRatio)}`,
    },
    {
      name: '年度排名',
      emblem: 'rank',
      hero: String(place.place),
      pre: '第',
      unit: '名',
      sub: `Token 用量，共 ${place.of} 位${all ? '' : '活跃'}用户`,
    },
    {
      name: '年度称号',
      emblem: 'ursa',
      hero: (R.title && R.title.name) || '小熊伙伴',
      zh: true,
      sub: titleLine,
      gold: true,
    },
  ].map((c) => ({ ...c, tier: c.gold ? 2 : 0, legend: !!c.gold }))
  const LEG = 6
  /* a card read out: its numbers are pixels of an image, so they are also this text */
  const cardText = (i) => {
    const c = CARDS[i]
    const hero =
      c.pre === '¥'
        ? '¥' + c.hero
        : [c.pre, c.hero, c.unit].filter(Boolean).join(' ')
    return [c.note ? `${c.name}（${c.note}）` : c.name, hero, c.sub].join('，')
  }
  /* reveal order: the six dark plates as numbered, the gold one last */
  const ORDER = [0, 1, 2, 3, 4, 5, LEG]

  /* the hallmark, at the headline's foot in the corner of the square a crop keeps */
  const bx = W - M - 96,
    by = ROW.hero - 72
  const room = bx - M - 44
  /* the headline of card c */
  function headline(c, S) {
    const paint = `fill="${S.text}"`
    if (c.model) {
      /* a model's name in the numerals' face, as its id writes it: one line, or two where that sets it larger */
      const sized = (s, top) => {
        let size = top
        while (size > 44 && width(s, NUM, NUM_W, size, 0) > room) size -= 4
        return size
      }
      let lines = [c.hero],
        size = sized(c.hero, 188)
      const two = halves(c.hero)
      if (two) {
        const longer = two[0].length > two[1].length ? two[0] : two[1]
        const twoSize = sized(longer, 92)
        if (twoSize > size) {
          lines = two
          size = twoSize
        }
      }
      return lines
        .map((s, k) => {
          const shown = fitted(s, NUM, NUM_W, size, 0, room)
          const y = ROW.hero - (lines.length - 1 - k) * size * 1.08
          return `<text x="${f(M - bearing(shown, NUM, NUM_W, size))}" y="${f(y)}" font-family="${NUM}" font-weight="${NUM_W}" font-size="${size}" ${paint}>${esc(shown)}</text>`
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
      width(c.hero, fam, wt, size, track) * 1.03 + extra + signW(size) > room
    ) {
      size -= 4
    }
    const big = `font-family="${fam}" font-weight="${wt}" font-size="${size}" letter-spacing="${track}"`
    let lead = bearing(c.hero, fam, wt, size)
    let t = ''
    if (sign) {
      const lift = f(size * 0.75 * 0.4)
      lead = bearing('¥', NUM, NUM_W, size * 0.6)
      t += `<tspan font-family="${NUM}" font-weight="${NUM_W}" font-size="${f(size * 0.6)}" dy="-${lift}">¥</tspan><tspan dx="${f(size * 0.03)}" dy="${lift}" ${big}>${esc(c.hero)}</tspan>`
    } else if (c.pre) {
      lead = bearing(c.pre, ZH, 700, SIZE.unit)
      t += `<tspan ${small}>${esc(c.pre)}</tspan><tspan dx="14" ${big}>${esc(c.hero)}</tspan>`
    } else {
      t += `<tspan ${big}>${esc(c.hero)}</tspan>`
    }
    if (c.unit) {
      t += `<tspan dx="16" ${small} letter-spacing="2">${esc(c.unit)}</tspan>`
    }
    return `<text x="${f(M - lead)}" y="${ROW.hero}" ${paint}>${t}</text>`
  }
  const wordmark = `小熊API ${year}`

  /* ---------- one card: all of a picture but its outer tag ---------- */
  /* bare: the card's name, emblem and headline alone, as the poster's small plates show it */
  function cardBody(i, u, bare) {
    const c = CARDS[i]
    const S = SKINS[c.gold ? 'gold' : 'night']
    let h = defs(S, u) + plate(S, u)
    if (bare) h += `<g transform="translate(0 70)">`
    h += `<g filter="url(#eng${u})">${EM[c.emblem](d, S, { uid: u })}</g>`
    h += `<g filter="url(#cut${u})">`
    h += `<text x="${M}" y="${ROW.name}" font-family="${ZH}" font-weight="600" font-size="${SIZE.name}" fill="${S.text}" letter-spacing="5">${esc(c.name)}${c.note ? `<tspan dx="16" font-weight="500" font-size="36" letter-spacing="3" fill="${S.sub}">${esc(c.note)}</tspan>` : ''}</text>`
    h += headline(c, S)
    if (!bare) h += hallmark(bx, by, 96, S.ink)
    h += `</g>`
    if (bare) return h + `</g>`
    if (c.gold) {
      /* whose title it is */
      h += text(
        W - M,
        ROW.name,
        fitted(R.name, NAME, 500, 40, 2, 500),
        NAME,
        500,
        40,
        S.sub,
        'letter-spacing="2" text-anchor="end"'
      )
    }
    h += text(
      M,
      ROW.sub,
      c.sub,
      TXT,
      500,
      SIZE.sub,
      S.sub,
      'letter-spacing="1"'
    )
    h += text(
      W - M,
      ROW.sub,
      wordmark,
      TXT,
      500,
      SIZE.mark,
      S.mark,
      'letter-spacing="3" text-anchor="end"'
    )
    return h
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
  const cardSVG = (i) => once('c' + i, () => picture(W, H, cardBody(i, i)))
  /* card i's emblem alone, white on nothing: the mask of the light that runs along its lines */
  const etchSVG = (i) =>
    once('e' + i, () =>
      picture(W, H, EM[CARDS[i].emblem](d, SKINS.etch, { uid: 'e' }))
    )
  /* a plate with no card on it */
  const blank = (u, S, inner) =>
    picture(
      W,
      H,
      `${defs(S, u)}${plate(S, u)}<g filter="url(#cut${u})">${inner(S)}</g>`
    )
  /* the cards' back: the mark alone; the gold card's back is gold */
  const backSVG = (gold) =>
    once(gold ? 'backg' : 'back', () =>
      blank(gold ? 'bg' : 'b', SKINS[gold ? 'gold' : 'night'], (S) =>
        hallmark(330, 562, 420, S.ink)
      )
    )
  /* the two plates that open and close a nine-picture post */
  const coverSVG = () =>
    once('cover', () =>
      blank(
        'v',
        SKINS.night,
        (S) =>
          hallmark(310, 300, 460, S.ink) +
          text(
            540,
            962,
            year,
            NUM,
            NUM_W,
            250,
            'url(#foil)',
            'text-anchor="middle" letter-spacing="-2"'
          ) +
          text(
            540,
            1100,
            fitted(R.name, NAME, 500, 66, 3, W - 2 * M),
            NAME,
            500,
            66,
            S.text,
            'text-anchor="middle" letter-spacing="3"'
          )
      )
    )
  const endSVG = () =>
    once('end', () =>
      blank(
        'n',
        SKINS.night,
        (S) =>
          dipperMark(540, 520, 520, S.ink, 'url(#foil)') +
          `<text x="540" y="968" text-anchor="middle" font-family="${ZH}" font-weight="700" font-size="124" fill="${S.text}"><tspan letter-spacing="8">小熊</tspan><tspan dx="6" letter-spacing="2">API</tspan></text>` +
          text(
            540,
            1068,
            'api.little-bear.app',
            TXT,
            500,
            46,
            'url(#foil)',
            'text-anchor="middle" letter-spacing="2"'
          )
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
        `<g transform="translate(${f(x)} ${f(y)}) scale(${Math.round((w / W) * 100000) / 100000})"><rect x="8" y="16" width="${W - 16}" height="${H - 8}" fill="#000" opacity=".6" filter="url(#psh)"/>${cardBody(i, 'p' + i, bare)}</g>`
      let b = put(LEG, col(0), row(0), 2 * s + gx)
      b += put(0, col(2), row(0), s, true) + put(1, col(3), row(0), s, true)
      b += put(2, col(2), row(1), s, true) + put(3, col(3), row(1), s, true)
      b += put(4, col(0), row(2), s, true) + put(5, col(1), row(2), s, true)
      const lx = col(2),
        ly = row(2)
      b += hallmark(lx, ly + 66, 96, S.ink)
      b += text(
        lx,
        ly + 206,
        wordmark,
        TXT,
        500,
        44,
        S.text,
        'letter-spacing="3"'
      )
      b += text(
        lx,
        ly + 266,
        fitted(R.name, NAME, 500, 44, 2, 2 * s + gx),
        NAME,
        500,
        44,
        S.text,
        'letter-spacing="2"'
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
