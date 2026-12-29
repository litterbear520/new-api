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
 * The 年度卡包's card faces, ported from the approved prototype
 * (f1-pack.html of 2026-12-29, its "builders" script) with only the
 * data source changed: one account's report in, SVG strings out. No DOM
 * besides an optional canvas for measuring text.
 */
/* The look (B 微光): every colour of the cards and the art comes from here */
export const TH = {
  scheme: 'dark',
  rond: 0,
  rx: 52,
  winRx: 26,
  plateRx: 46,
  ruleK: 0.12,
  nameW: 600,
  holoK: 0.35,
  glowBlur: 10,
  metal: [
    ['#5F6368', '#C4C7C5', '#8E918F'],
    ['#4C8DF6', '#B69CFF', '#E58CA8'],
    ['#B8894A', '#FFF1CC', '#E8C27E'],
  ],
  holo: ['#8AB4F8', '#B69CFF', '#F2A7C0', '#8AB4F8', '#B69CFF'],
  tier: [
    {
      txt: '#E3E3E3',
      stock: ['#1F2023', '#161618'],
      frame: [{ i: 22, w: 2, c: '#FFFFFF', k: 0.1 }],
      plate: ['#26272B', '#1E1F22'],
      plateLine: '#FFFFFF',
      plateLineK: 0.07,
      plateLineW: 2,
      logoMono: '#8E918F',
      winLine: '#FFFFFF',
      winLineK: 0.08,
    },
    {
      txt: '#E8EAED',
      stock: ['#1D2030', '#15161C'],
      frame: [
        { i: 20, w: 6, c: 'url(#metal)', k: 0.7, glow: true },
        { i: 20, w: 3, c: 'url(#metal)' },
        { i: 30, w: 1.5, c: '#FFFFFF', k: 0.1 },
      ],
      plate: ['#262838', '#1D1F2A'],
      plateLine: 'url(#metal)',
      plateLineK: 0.5,
      plateLineW: 2,
      logoMono: 'url(#metal)',
      winLine: 'url(#metal)',
      winLineK: 0.45,
    },
    {
      txt: '#F4F1EA',
      stock: ['#1F1A16', '#141110'],
      frame: [
        { i: 20, w: 8, c: 'url(#metal)', k: 0.75, glow: true },
        { i: 20, w: 4, c: 'url(#metal)' },
        { i: 31, w: 1.5, c: '#FFF1CC', k: 0.5 },
      ],
      plate: ['#2A231C', '#1C1814'],
      plateLine: 'url(#metal)',
      logoMono: 'url(#metal)',
    },
  ],
  chip: {
    bg: '#0E0E10',
    bgK: 0.62,
    line: '#FFFFFF',
    lineK: 0.14,
    txt: '#E3E3E3',
    txtK: 0.92,
  },
  art: {
    main: '#5B8DEF',
    mainL: '#A8C7FA',
    mainC: '#E8EAED',
    mainK: '#0B0C10',
    hi: '#F2D59B',
    hiL: '#FFF6E0',
    hiD: '#9A7234',
    hiTxt: '#2A1F0A',
    cool: '#B69CFF',
    ink: '#E3E3E3',
    paper: '#F1F3F4',
    alt: '#C4C7C5',
    moon: '#E8EAED',
    star: '#FFFFFF',
    starK: 1,
    shade: '#000000',
    shadeK: 1,
    win: '#0B0C10',
    sky: '#4C7DFF',
    skyK: 0.18,
    fl0: '#1A1D28',
    fl0K: 0.75,
    fl1: '#050507',
    fl1K: 0.95,
    lineK: 0.2,
    ringK: 0.13,
  },
  legend: {
    txt: '#F4F1EA',
    accent: '#F2D59B',
    stock: ['#120B1A', '#0B0A10'],
    night: ['#11163A', '#2A0E2E', '#0D0A12'],
    star: '#FFFFFF',
    starK: 1,
    trail: (k, n, peak) =>
      peak
        ? '#FFF1CC'
        : TH.mix(['#7CACF8', '#B69CFF', '#F2A7C0'], k / Math.max(1, n - 1)),
    polaris: '#FFF6E0',
    core: '#FFFFFF',
    polRing: '#F2D59B',
    polGlow: '#F6E2B8',
    dip: '#E3E3E3',
    dipK: 0.5,
    dipStar: '#F1F3F4',
    gsh: ['#E8C27E', '#FFF6E0'],
    scrim: '#0C0A12',
    scrimK: [0.9, 0.96],
    tscrimK: 0.55,
    title: ['#FFF6E0', '#F2D59B', '#C9984F'],
    titleKey: '#0C0A12',
    shadow: '#000000',
    shadowK: 0.65,
    titleHiK: 0.6,
    stampBg: '#0E0E10',
    stampBgK: 0.85,
    stampLine: '#F2D59B',
    stampTxt: '#F2D59B',
    plateFill: '#0C0A12',
    plateK: 0.55,
    plateLine: 'url(#metal)',
    plateLineK: 0.8,
    plateLineW: 2,
    logoMono: 'url(#metal)',
  },

  scal: (cx, cy, r, n, amp, rot) => {
    let d = ''
    for (let k = 0; k <= 120; k++) {
      const a = (k / 120) * Math.PI * 2 + (rot || 0),
        rr = (r * (1 + amp * Math.cos(n * a))) / (1 + amp)
      d +=
        (k ? 'L' : 'M') +
        f(cx + Math.cos(a) * rr) +
        ' ' +
        f(cy + Math.sin(a) * rr)
    }
    return d + 'Z'
  },
  arcs: (cx, cy, r, w, cols, gap) =>
    cols
      .map((c, k) => {
        const g = gap == null ? 0.07 : gap,
          a0 = -Math.PI / 2 + (k * Math.PI * 2) / cols.length + g,
          a1 = a0 + (Math.PI * 2) / cols.length - 2 * g
        return `<path d="M${f(cx + Math.cos(a0) * r)} ${f(cy + Math.sin(a0) * r)}A${r} ${r} 0 0 1 ${f(cx + Math.cos(a1) * r)} ${f(cy + Math.sin(a1) * r)}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`
      })
      .join(''),
  mix: (stops, t) => {
    t = Math.max(0, Math.min(1, t))
    const seg = (stops.length - 1) * t,
      i = Math.min(stops.length - 2, Math.floor(seg)),
      u = seg - i
    const h = (c) => [1, 3, 5].map((j) => parseInt(c.slice(j, j + 2), 16))
    const A = h(stops[i]),
      B = h(stops[i + 1])
    return (
      '#' +
      A.map((v, j) =>
        Math.round(v + (B[j] - v) * u)
          .toString(16)
          .padStart(2, '0')
      ).join('')
    )
  },

  gem: (cx, cy, tier, s) => {
    if (tier === 0) {
      return `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(s * 0.3)}" fill="none" stroke="url(#metal)" stroke-width="${f(s * 0.1)}"/>`
    }
    if (tier === 1) {
      return `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(s * 0.4)}" fill="url(#metal)"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(s * 0.62)}" fill="none" stroke="url(#metal)" stroke-opacity=".35" stroke-width="${f(s * 0.06)}"/>`
    }
    return `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(s * 0.62)}" fill="url(#metal)" fill-opacity=".22"/><circle cx="${f(cx)}" cy="${f(cy)}" r="${f(s * 0.4)}" fill="url(#metal)"/>`
  },
  back: {
    stock: ['#17171A', '#0F0F11'],
    lat: '#FFFFFF',
    latK: 0.03,
    glow: '#3D63D8',
    glowK: 0.3,
    noise: 0,
    frame: [{ i: 30, w: 2, c: '#FFFFFF', k: 0.1 }],
    corner: null,
    defs: `<linearGradient id="bring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4C8DF6"/><stop offset=".5" stop-color="#9B72CB"/><stop offset="1" stop-color="#D96570"/></linearGradient><filter id="bblur" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="16"/></filter>`,
    under: (cx, cy) =>
      `<circle cx="${cx}" cy="${cy}" r="306" fill="none" stroke="url(#bring)" stroke-width="26" opacity=".6" filter="url(#bblur)"/><circle cx="${cx}" cy="${cy}" r="306" fill="none" stroke="url(#bring)" stroke-width="3"/>`,
    dip: '#E3E3E3',
    dipK: 0.35,
    dipStar: '#F1F3F4',
    dipStarK: 0.85,
    medal: (cx, cy) =>
      `<circle cx="${cx}" cy="${cy}" r="226" fill="#101012" stroke="#FFFFFF" stroke-opacity=".1" stroke-width="2"/>`,
    txt: '#C4C7C5',
    txtK: 0.85,
  },
  glitter: [255, 228, 27, 190, 50],
  share: {
    bg: ['#1D2547', '#121318', '#0B0B0D'],
    card: '#1E1F22',
    shadow: 'rgba(0,0,0,.6)',
    edge: 'rgba(255,255,255,.12)',
    txt: '#E3E3E3',
    txt2: 'rgba(227,227,227,.7)',
  },
}

/* Ranks are over the accounts with at least 100 requests in 2026 */
const PW = '位活跃用户'

/* ---------- format ---------- */
const nf = new Intl.NumberFormat('zh-CN')
function big(n) {
  if (n >= 1e8) {
    return { v: (n / 1e8).toFixed(n >= 1e9 ? 1 : 2), u: '亿' }
  }
  if (n >= 1e4) {
    return { v: (n / 1e4).toFixed(n >= 1e6 ? 0 : 1), u: '万' }
  }
  return { v: nf.format(n), u: '' }
}
const bigS = (n) => {
  const b = big(n || 0)
  return b.v + (b.u ? ' ' + b.u : '')
}
const yuan = (n) =>
  '¥' + (n >= 100 ? nf.format(Math.round(n)) : (n || 0).toFixed(2))
const pct = (x) => Math.round((x || 0) * 100) + '%'
/* a share just short of all: 99.9%, never a rounded-up 100% */
const pctBelow = (x) =>
  x >= 0.995 && x < 1 ? (Math.floor(x * 1000) / 10).toFixed(1) + '%' : pct(x)
function md(d) {
  const [, m, dd] = d.split('-')
  return +m + ' 月 ' + +dd + ' 日'
}
function wk(d) {
  return '周' + '日一二三四五六'[new Date(d + 'T12:00:00Z').getUTCDay()]
}
function prettyModel(name) {
  const out = []
  for (const p of String(name || '—').split('-')) {
    if (
      /^\d+(\.\d+)?$/.test(p) &&
      out.length &&
      /^\d+(\.\d+)?$/.test(out.at(-1))
    ) {
      out[out.length - 1] += '.' + p
    } else {
      out.push(p)
    }
  }
  const cap = out.map((p) => {
    if (p === 'gpt') return 'GPT'
    return /^\d/.test(p) ? p : p[0].toUpperCase() + p.slice(1)
  })
  if (cap[0] === 'GPT' && /^\d/.test(cap[1] || '')) {
    cap.splice(0, 2, 'GPT-' + cap[1])
  }
  return cap.join(' ')
}
const D = '零一二三四五六七八九'
function cn(n) {
  n = Math.floor(n)
  if (n < 0 || n > 99) {
    return String(n)
  }
  if (n < 10) {
    return D[n]
  }
  if (n < 20) {
    return '十' + (n % 10 ? D[n % 10] : '')
  }
  return D[Math.floor(n / 10)] + '十' + (n % 10 ? D[n % 10] : '')
}
/* 四千多次 / 两千次: 两 before 百, 千 and 万; 多 only when n is not an exact multiple of the unit */
function approxTimes(n) {
  n = Math.floor(n)
  const lead = (k) => (k === 2 ? '两' : cn(k)),
    more = (base) => (n % base ? '多' : '')
  if (n >= 1e6) {
    return nf.format(Math.floor(n / 1e4)) + ' 万' + more(1e4) + '次'
  }
  if (n >= 1e4) {
    return lead(Math.floor(n / 1e4)) + '万' + more(1e4) + '次'
  }
  if (n >= 1000) {
    return lead(Math.floor(n / 1000)) + '千' + more(1000) + '次'
  }
  if (n >= 100) {
    return lead(Math.floor(n / 100)) + '百' + more(100) + '次'
  }
  if (n >= 20) {
    return cn(Math.floor(n / 10) * 10) + more(10) + '次'
  }
  return cn(n) + '次'
}
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const f = (n) => (Math.round(n * 100) / 100).toString()
/* the 年度排名 card's line, by place */
function stairsFlavor(place) {
  if (place === 1) return '站上最高那级，风声都不一样。'
  return place <= 3 ? '离最高那级，只差几步。' : '台阶一步步爬，今年没白忙。'
}
/* a rough em width per glyph, where no canvas can measure */
function glyphWidth(c, ch) {
  if (c > 0x2e80) return 1
  if (/[0-9]/.test(ch)) return 0.6
  if (/[A-Z]/.test(ch)) return 0.66
  if (/[a-z]/.test(ch)) return 0.54
  return ch === ' ' ? 0.3 : 0.5
}
function hash(s) {
  let h = 2166136261
  for (const ch of String(s)) {
    h ^= ch.codePointAt(0)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const CJK = /[\u3400-\u9fff]/

/* ---------- type ---------- */
const ZH =
  "'PingFang SC','Hiragino Sans GB','Microsoft YaHei UI','Microsoft YaHei',sans-serif"
const NUM =
  "GSFlex,-apple-system,system-ui,'Segoe UI Variable Display','Segoe UI',Roboto,'PingFang SC','Microsoft YaHei',sans-serif"
const MONO =
  "GSFlex,ui-sans-serif,-apple-system,system-ui,'Segoe UI',Roboto,'PingFang SC','Microsoft YaHei',sans-serif"
const SERIF = TH.serif || ZH
let mctx = null
try {
  if (typeof document !== 'undefined' && document.createElement) {
    const c = document.createElement('canvas')
    mctx = c.getContext && c.getContext('2d')
  }
} catch {
  mctx = null
}
function measure(s, size, weight, fam, ls) {
  const n = [...s].length,
    extra = (ls || 0) * n
  if (mctx) {
    mctx.font = `${weight} ${size}px ${fam}`
    return mctx.measureText(s).width + extra
  }
  let w = 0
  for (const ch of s) {
    const c = ch.codePointAt(0)
    w += glyphWidth(c, ch)
  }
  return w * size + extra
}
/* fit a text to a width: returns {size, w, ls, squeeze} */
function fit(s, o) {
  const fam = o.fam || ZH,
    w = o.w || 400
  let size = o.size,
    ls = o.lsEm ? o.lsEm * size : o.ls || 0,
    mw = measure(s, size, w, fam, ls)
  if (o.max) {
    const min = o.min || size
    while (mw > o.max && size > min) {
      size = Math.max(min, size * 0.95)
      ls = o.lsEm ? o.lsEm * size : ls
      mw = measure(s, size, w, fam, ls)
    }
  }
  return {
    size,
    ls,
    w: o.max ? Math.min(mw, o.max) : mw,
    squeeze: !!(o.max && mw > o.max),
  }
}
function T(x, y, str, o) {
  const s = String(str),
    fam = o.fam || ZH,
    w = o.w || 400,
    F = fit(s, o)
  const svg =
    `<text x="${f(x)}" y="${f(y)}" font-family="${fam}" font-size="${f(F.size)}" font-weight="${w}" fill="${o.fill || TXT}"` +
    (fam === MONO ? ` data-mono="1"` : '') +
    (o.op != null ? ` fill-opacity="${o.op}"` : '') +
    (o.anchor ? ` text-anchor="${o.anchor}"` : '') +
    (F.ls ? ` letter-spacing="${f(F.ls)}"` : '') +
    (o.attrs || '') +
    (F.squeeze
      ? ` textLength="${f(o.max)}" lengthAdjust="spacingAndGlyphs"`
      : '') +
    `>${esc(s)}</text>`
  return { svg, w: F.w, size: F.size }
}
const t = (x, y, s, o) => T(x, y, s, o).svg

/* An SVG drawn as an image cannot load a font file, so each card carries GSFlex as a data URL. Until setCardFont runs, the cards use the system stack. */
const fontCSS = (url) =>
  `<style>${url ? `@font-face{font-family:GSFlex;src:url(${url}) format("woff2");font-weight:400 800}` : ''}text{font-variation-settings:'ROND' ${TH.rond || 0}}</style>`
let FONT_CSS = fontCSS('')
export function setCardFont(url) {
  FONT_CSS = fontCSS(url)
}

/* ---------- palette ---------- */
const IV = TH.tier[0].txt
let TXT = IV
/* the logo keeps its brand colours; everything else comes from the theme */
const LOGO_C = ['#D97757', '#EFA585', '#FBE9DA', '#1F1A17']
const METAL = TH.metal
let STAMP,
  MAIN,
  MAIN_L,
  MAIN_C,
  MAIN_K,
  HI,
  HI_L,
  HI_D,
  HI_TXT,
  COOL,
  A_INK,
  A_PAPER,
  A_ALT,
  MOON,
  STAR,
  STAR_K,
  SHADE,
  SHADE_K,
  WIN,
  SKY,
  SKY_K,
  FL0,
  FL0_K,
  FL1,
  FL1_K,
  LINE_K,
  RING_K
function applyPalette(i) {
  const p = { ...TH.art, ...TH.cardArt?.[i] }
  STAMP = p.stamp || null
  MAIN = p.main
  MAIN_L = p.mainL
  MAIN_C = p.mainC
  MAIN_K = p.mainK
  HI = p.hi
  HI_L = p.hiL
  HI_D = p.hiD
  HI_TXT = p.hiTxt
  COOL = p.cool
  A_INK = p.ink
  A_PAPER = p.paper
  A_ALT = p.alt
  MOON = p.moon
  STAR = p.star
  STAR_K = p.starK
  SHADE = p.shade
  SHADE_K = p.shadeK
  WIN = p.win
  SKY = p.sky
  SKY_K = p.skyK
  FL0 = p.fl0
  FL0_K = p.fl0K
  FL1 = p.fl1
  FL1_K = p.fl1K
  LINE_K = p.lineK
  RING_K = p.ringK
}
applyPalette(0)
const TIER = ['普通', '稀有', '传说']

/* ---------- logo (exact brand paths) ---------- */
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
/* the logo sprite: (x,y) is the top-left of its 24-unit square; the bear's feet sit at y + size * 21/24 */
const logoG = (x, y, size, mono) =>
  `<g transform="translate(${f(x)} ${f(y)}) scale(${f(size / 24)})" shape-rendering="crispEdges">${logoPaths(mono)}</g>`
const bearOn = (cx, ground, size) =>
  logoG(cx - size / 2, ground - (size * 21) / 24, size)
const logoSVG = (mono) =>
  `<svg class="logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" shape-rendering="crispEdges" aria-hidden="true">${logoPaths(mono)}</svg>`

/* ---------- 小熊座: the Little Dipper's stars (7 stars = 7 cards) ---------- */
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

/* ---------- data ---------- */
export function createBuilders(R) {
  const rk = R.ranks
  const lastDay = String(R.lastRequest || R.since).slice(0, 10)
  const days = (R.daily || []).filter(
    (d) => d.date >= R.since && d.date <= lastDay
  )
  const main = R.mainModel ||
    (R.models && R.models[0]) || { name: '—', tokens: 0, days: 0 }
  const m = R.money || { spentCny: 0, officialCny: 0, savedCny: 0 }
  const savedRatio = m.officialCny > 0 ? m.savedCny / m.officialCny : 0
  const zhe = m.officialCny > 0 ? (m.spentCny / m.officialCny) * 10 : 10
  /* an account that ran mostly on free credit pays next to nothing: the stamp says 不到 0.1 折, never 0.0 折 */
  const zheTiny = zhe < 0.1
  const rankTxt = (r) => (r ? `${r.of} ${PW}中第 ${r.place} 名` : '')
  /* the rank chip, same pattern on every card: 第 6 / 11 名 */
  const chipRank = (r) => (r ? `第 ${r.place} / ${r.of} 名` : '')
  const tierOf = (b) => (b >= 0.75 ? 1 : 0)
  const TITLE_RANK = {
    sprinter: 'peakDay',
    nightShift: 'nightShare',
    weekend: 'weekendShare',
    taster: 'models',
    regular: 'streak',
  }
  const titleR = rk[TITLE_RANK[R.title && R.title.id]] || rk.requests
  const titleLine =
    {
      sprinter: `最忙那天冲了 ${nf.format(R.busiestDay.requests)} 次`,
      nightShift: `${pct(R.nightShare)} 的调用在凌晨`,
      weekend: `${pct(R.weekendShare)} 的调用在周末`,
      taster: `用过 ${rk.models.value} 个模型`,
      regular: `连续 ${R.streak} 天没断`,
    }[R.title && R.title.id] || ''
  const titleFlavor =
    {
      sprinter: '那一天，你把油门踩到了底。',
      nightShift: '城市睡了，你和模型还在说话。',
      weekend: '周末也不打烊，小熊一直在线。',
      taster: '每个新模型，你都想先尝一口。',
      regular: '一天不落，小熊每天都等你。',
    }[R.title && R.title.id] || '这一年，小熊记得你。'
  const share = R.site && R.site.share ? R.site.share : 0
  const sharePct =
    share * 100 < 0.01 ? '<0.01%' : (share * 100).toFixed(2) + '%'
  const serial = 'No.' + String(R.userNumber).padStart(3, '0')
  const modelName = prettyModel(main.name)
  const modelSplit =
    modelName.length > 9 ? modelName.match(/^(\S+?)[- ](.+)$/) : null

  const CARDS = [
    {
      name: '总调用',
      star: 'δ UMi',
      accent: TH.art.main,
      tier: tierOf(rk.requests.beat),
      art: artMosaic,
      type: '全年调用',
      chip: chipRank(rk.requests),
      hero: nf.format(R.requests),
      unit: '次',
      sub: `${bigS(R.tokens)} Token · 占全站 ${sharePct}`,
      flavor: `${approxTimes(R.requests)}敲门，小熊每次都在。`,
    },
    {
      name: '主力模型',
      star: 'ε UMi',
      accent: TH.art.main,
      tier: tierOf(rk.models.beat),
      art: artOrbit,
      type: 'Token 最多',
      chip: `用过 ${rk.models.value} 个模型`,
      hero: modelSplit ? modelSplit[2] : modelName,
      heroTop: modelSplit ? modelSplit[1] : '',
      unit: '',
      sub: `占你 ${pct(main.tokens / Math.max(R.tokens, 1))} 的 Token · 用了 ${main.days || 0} 天`,
      flavor: '认准一颗星，就一直跟着走。',
    },
    {
      name: '最忙的一天',
      star: 'ζ UMi',
      accent: TH.art.main,
      tier: tierOf(rk.peakDay.beat),
      art: artRidge,
      type: '单日最高',
      chip: chipRank(rk.peakDay),
      hero: nf.format(R.busiestDay.requests),
      unit: '次',
      sub: `${md(R.busiestDay.date)} ${wk(R.busiestDay.date)} · ${bigS(R.busiestDay.tokens)} Token`,
      flavor: '那一天，请求排成了山。',
    },
    {
      name: '夜猫指数',
      star: 'η UMi',
      accent: TH.art.main,
      tier: tierOf(rk.nightShare.beat),
      art: artDial,
      type: '0–5 点',
      chip: chipRank(rk.nightShare),
      hero: pct(R.nightShare),
      unit: '在凌晨',
      sub: `全天最忙在 ${R.peakHour} 点`,
      flavor:
        R.nightShare >= 0.15
          ? '凌晨的屏幕，比路灯还亮。'
          : '天黑就收工，作息比小熊还规律。',
    },
    {
      name: '全年省下',
      star: 'γ UMi',
      accent: TH.art.main,
      tier: savedRatio >= 0.8 ? 1 : 0,
      art: artJar,
      type: '全年账单',
      chip: '估算',
      hero: yuan(m.savedCny),
      unit: '',
      sub: `比官方价省 ${pctBelow(savedRatio)} · 实付 ${yuan(m.spentCny)}`,
      flavor:
        m.savedCny >= 30
          ? '省下的钱，够买很多罐蜂蜜。'
          : '省一点是一点，小熊帮你记着。',
    },
    {
      name: '年度排名',
      star: 'β UMi',
      accent: TH.art.main,
      tier: tierOf(rk.tokens.beat),
      art: artStairs,
      type: 'Token 排名',
      chip: `${rk.tokens.of} ${PW}`,
      hero: `第 ${rk.tokens.place}`,
      unit: '名',
      sub: `调用第 ${rk.requests.place} · 单日最高第 ${rk.peakDay.place} · 连续使用第 ${rk.streak.place}`,
      flavor: stairsFlavor(rk.tokens.place),
    },
    {
      name: '年度称号',
      star: 'α UMi',
      accent: TH.legend.accent,
      tier: 2,
      legend: true,
      type: '2026 年度',
      chip: serial,
      hero: (R.title && R.title.name) || '小熊伙伴',
      unit: '',
      sub: [titleLine, rankTxt(titleR)].filter(Boolean).join(' · '),
      flavor: titleFlavor,
    },
  ]
  const LEG = 6
  /* a card read out: its numbers are pixels of an image, so they are also this text */
  const cardText = (i) => {
    const c = CARDS[i]
    const hero = [c.heroTop, c.hero, c.unit].filter(Boolean).join(' ')
    return [c.name, c.type + ' ' + hero, c.sub, c.chip, c.flavor]
      .filter(Boolean)
      .join('，')
  }
  /* reveal order: commons first, rares later, the legend last (stable by collector number) */
  const ORDER = [
    ...[0, 1, 2, 3, 4, 5].sort(
      (a, b) => CARDS[a].tier - CARDS[b].tier || a - b
    ),
    LEG,
  ]

  /* ---------- shared bits ---------- */
  const AWW = 920,
    AWH = 650
  const artCache = {}
  const chipBox =
    {} /* art-space box of the chip per card, so art can avoid it */
  function polyFrom(d) {
    return d
      .replaceAll('Z', '')
      .split(/(?=[MHV])/)
      .reduce((pts, cmd) => {
        const v = cmd.slice(1).trim().split(/\s+/).map(Number)
        const last = pts.at(-1) || [0, 0]
        if (cmd[0] === 'M') {
          pts.push([v[0], v[1]])
        } else if (cmd[0] === 'H') {
          pts.push([v[0], last[1]])
        } else {
          pts.push([last[0], v[0]])
        }
        return pts
      }, [])
  }
  const BODY = polyFrom(LOGO.body)
  function inPoly(x, y, P) {
    let c = false
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      const [xi, yi] = P[i],
        [xj, yj] = P[j]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
        c = !c
      }
    }
    return c
  }
  function polyArea(P) {
    let a = 0
    for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
      a += (P[j][0] + P[i][0]) * (P[j][1] - P[i][1])
    }
    return Math.abs(a / 2)
  }
  const inR = (x, y, r) =>
    x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]
  const R_INK = [
    [6, 9.1, 1.488, 2.85],
    [10.875, 11.95, 2.25, 1.35],
    [16.51, 9.1, 1.49, 2.85],
  ]
  const R_MUZ = [[9.75, 11.95, 4.5, 3.1]],
    R_EAR = [
      [4.5, 4.5, 3, 1.5],
      [16.5, 4.5, 3, 1.5],
    ]
  function starfield(seed, n, box, col, k) {
    const r = rng(seed)
    let s = ''
    col = col || STAR
    k = k == null ? STAR_K : k
    for (let i = 0; i < n; i++) {
      s += `<circle cx="${f(box[0] + r() * box[2])}" cy="${f(box[1] + r() * box[3])}" r="${f(1.6 + r() * 2.4)}" fill="${col}" fill-opacity="${f((0.18 + r() * 0.4) * k)}"/>`
    }
    return s
  }
  function sparkle(x, y, r, fill, q) {
    q = q || r * 0.22
    return `<path d="M${f(x)} ${f(y - r)}L${f(x + q)} ${f(y - q)}L${f(x + r)} ${f(y)}L${f(x + q)} ${f(y + q)}L${f(x)} ${f(y + r)}L${f(x - q)} ${f(y + q)}L${f(x - r)} ${f(y)}L${f(x - q)} ${f(y - q)}Z" fill="${fill}"/>`
  }
  const moon = (id, cx, cy, r) =>
    `<mask id="${id}"><circle cx="${cx}" cy="${cy}" r="${r}" fill="#fff"/><circle cx="${cx + r * 0.42}" cy="${cy - r * 0.3}" r="${r * 0.86}" fill="#000"/></mask><circle cx="${cx}" cy="${cy}" r="${r}" fill="${MOON}" fill-opacity=".92" mask="url(#${id})"/>`
  /* the 24-unit pixel star (card back lattice) */
  const PSTAR = [
    [10, 10, 4, 4],
    [11, 6, 2, 4],
    [11, 14, 2, 4],
    [6, 11, 4, 2],
    [14, 11, 4, 2],
  ]
  const pstarRects = (fill) =>
    PSTAR.map(
      (q) =>
        `<rect x="${q[0]}" y="${q[1]}" width="${q[2]}" height="${q[3]}" fill="${fill}"/>`
    ).join('')
  /* the rare holo mask: a 60-unit tile holding three pixel stars of three sizes */
  const PSTAR3 = [
    [4, 4, 1.5],
    [34, 26, 1],
    [14, 42, 0.5],
  ]
  const pstar3Rects = (fill) =>
    PSTAR3.map(([ox, oy, k]) =>
      PSTAR.map(
        (q) =>
          `<rect x="${f(ox + (q[0] - 6) * k)}" y="${f(oy + (q[1] - 6) * k)}" width="${f(q[2] * k)}" height="${f(q[3] * k)}" fill="${fill}"/>`
      ).join('')
    ).join('')
  const pstarTile = () =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 60" width="60" height="60" shape-rendering="crispEdges">${pstar3Rects('#000')}</svg>`

  /* ---------- art recipe: one sky, one ground line at 78%, inks terracotta / ivory / gold (+ one cool accent on rare cards) ---------- */
  const GY = Math.round(AWH * 0.78)
  /* the bear as an actor: one bear pixel (1.5 logo units) = 12 card units = 1.2cqw */
  const ACTOR = 192,
    ACTOR_H = (ACTOR * 21) / 24
  const ink2 = (c) => (c.tier === 1 ? COOL : STAMP || HI)
  function skyBG(seed) {
    return (
      `<defs><linearGradient id="skyg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${SKY}" stop-opacity="${SKY_K}"/><stop offset="1" stop-color="${SKY}" stop-opacity="0"/></linearGradient></defs>` +
      `<rect width="${AWW}" height="${GY}" fill="url(#skyg)"/>${starfield(seed, 34, [0, 0, AWW, GY - 24])}`
    )
  }
  /* the floor: a warm ground gradient under the line; artWindow adds a faint mirrored reflection of the art on top of it */
  const ground = () =>
    `<defs><linearGradient id="flg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${FL0}" stop-opacity="${FL0_K}"/><stop offset="1" stop-color="${FL1}" stop-opacity="${FL1_K}"/></linearGradient></defs>` +
    `<rect y="${GY}" width="${AWW}" height="${AWH - GY}" fill="url(#flg)"/><line x1="0" y1="${GY}" x2="${AWW}" y2="${GY}" stroke="${A_INK}" stroke-opacity="${LINE_K}" stroke-width="2"/>`
  const reflection =
    () => `<defs><clipPath id="flc"><rect y="${GY}" width="${AWW}" height="${AWH - GY}"/></clipPath>
    <linearGradient id="rfg" gradientUnits="userSpaceOnUse" x1="0" y1="${GY}" x2="0" y2="${AWH}"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <mask id="rfm" maskUnits="userSpaceOnUse" x="0" y="${GY}" width="${AWW}" height="${AWH - GY}"><rect y="${GY}" width="${AWW}" height="${AWH - GY}" fill="url(#rfg)"/></mask>
    <filter id="rbl" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="2.5"/></filter></defs>
  <g clip-path="url(#flc)" mask="url(#rfm)" opacity=".15"><use href="#artsrc" xlink:href="#artsrc" transform="matrix(1 0 0 -1 0 ${2 * GY})" filter="url(#rbl)"/></g>`

  /* ---------- art: all draw in a 920 x 650 box (the window shows y 5..645) ---------- */
  function artMosaic() {
    /* the logo built from whole-unit tiles standing on the ground line: about 1,200 tiles at most, one tile = k calls */
    const S = 26,
      ox = Math.round((AWW - 24 * S) / 2),
      oy = GY - 21 * S,
      area = polyArea(BODY)
    const req = Math.max(1, R.requests | 0),
      target = Math.min(1200, req)
    const u = Math.max(8, Math.round(S * Math.sqrt(area / target)))
    const P = { t0: '', t1: '', t2: '', e: '', m: '', ink: '', all: '' }
    const x0 = ox,
      y0 = oy + 3 * S
    for (let ay = y0; ay < oy + 21 * S; ay += u) {
      for (let ax = x0; ax < ox + 24 * S; ax += u) {
        const lx = (ax + u / 2 - ox) / S,
          ly = (ay + u / 2 - oy) / S
        if (!inPoly(lx, ly, BODY)) continue
        const cell = `M${ax} ${ay}h${u}v${u}h-${u}z`
        let k
        if (R_INK.some((q) => inR(lx, ly, q))) k = 'ink'
        else if (R_MUZ.some((q) => inR(lx, ly, q))) k = 'm'
        else if (R_EAR.some((q) => inR(lx, ly, q))) k = 'e'
        else k = 't' + (hash(ax * 7 + ':' + ay) % 3)
        P[k] += cell
        P.all += cell
      }
    }
    return (
      skyBG(101) +
      ground() +
      `<defs><pattern id="bv" x="${x0}" y="${y0}" width="${u}" height="${u}" patternUnits="userSpaceOnUse"><path d="M0 0H${u}V2H2V${u}H0Z" fill="#fff" fill-opacity=".16"/><path d="M${u} 0V${u}H0V${u - 2}H${u - 2}V0Z" fill="#000" fill-opacity=".24"/></pattern></defs>
    <g shape-rendering="crispEdges"><path d="${P.t0}" fill="${MAIN}"/><path d="${P.t1}" fill="${MAIN}" fill-opacity=".86"/><path d="${P.t2}" fill="${MAIN}" fill-opacity=".93"/>
    <path d="${P.e}" fill="${MAIN_L}"/><path d="${P.m}" fill="${MAIN_C}"/><path d="${P.ink}" fill="${MAIN_K}"/><path d="${P.all}" fill="url(#bv)"/></g>`
    )
  }
  function artOrbit(c, bare) {
    const cx = 330,
      cy = GY - 186,
      rot = -10,
      rad = (rot * Math.PI) / 180,
      cool = c.tier === 1
    const col = (fam) =>
      ({ claude: MAIN, gpt: A_ALT, image: HI, gemini: cool ? COOL : A_ALT })[
        fam
      ] || A_ALT
    const others = (R.models || [])
      .filter((x) => x.name !== main.name)
      .sort((a, b) => b.tokens - a.tokens)
      .slice(0, 15)
    const chip = chipBox[1]
    let s =
      skyBG(hash(main.name)) +
      `<defs><radialGradient id="og" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${HI}" stop-opacity=".2"/><stop offset="1" stop-color="${HI}" stop-opacity="0"/></radialGradient>
    <radialGradient id="ob" cx=".38" cy=".34" r=".7"><stop offset="0" stop-color="${A_PAPER}"/><stop offset=".4" stop-color="${HI_L}"/><stop offset="1" stop-color="${HI}"/></radialGradient>
    <clipPath id="ringBack"><rect x="0" y="0" width="${AWW}" height="${cy}"/></clipPath><clipPath id="ringFront"><rect x="0" y="${cy}" width="${AWW}" height="${AWH - cy}"/></clipPath></defs>`
    s += `<circle cx="${cx}" cy="${cy}" r="220" fill="url(#og)"/>`
    const RX = [165, 255, 345, 435, 525]
    RX.forEach((rx) => {
      s += `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${f(rx * 0.3)}" transform="rotate(${rot} ${cx} ${cy})" fill="none" stroke="${A_INK}" stroke-opacity="${RING_K}" stroke-width="2"/>`
    })
    const mainT = Math.max(main.tokens || 0, 1),
      labels = [],
      sats = []
    others.forEach((mo, j) => {
      const rx = RX[Math.min(4, Math.floor(j / 3))],
        ry = rx * 0.3,
        r = Math.max(14, 56 * Math.sqrt(Math.max(mo.tokens, 0) / mainT))
      let th = ((hash(mo.name) % 360) * Math.PI) / 180,
        x = 0,
        y = 0
      for (let tries = 0; tries < 12; tries++) {
        const ex = rx * Math.cos(th),
          ey = ry * Math.sin(th)
        x = cx + ex * Math.cos(rad) - ey * Math.sin(rad)
        y = cy + ex * Math.sin(rad) + ey * Math.cos(rad)
        const inWin = x > 40 + r && x < 880 - r && y > 30 + r && y < GY - 4 - r
        const onChip =
          chip &&
          x + r > chip[0] - 10 &&
          x - r < chip[0] + chip[2] + 10 &&
          y + r > chip[1] - 10 &&
          y - r < chip[1] + chip[3] + 10
        if (inWin && !onChip) {
          break
        }
        th += Math.PI / 6
      }
      const k = col(mo.family)
      s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 2.1)}" fill="${k}" fill-opacity=".12"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${k}" fill-opacity=".92"/>`
      sats.push({ x, y, r })
      if (j < 2) {
        labels.push({ x, y, r, name: prettyModel(mo.name) })
      }
    })
    /* the main planet with a terracotta ring: back half, planet, front half */
    const ring = `<ellipse cx="${cx}" cy="${cy}" rx="150" ry="34" transform="rotate(-16 ${cx} ${cy})" fill="none" stroke="${MAIN}" stroke-width="9" stroke-opacity=".9"/>`
    s += `<g clip-path="url(#ringBack)">${ring}</g><circle cx="${cx}" cy="${cy}" r="86" fill="url(#ob)"/><g clip-path="url(#ringFront)">${ring}</g>`
    s += ground()
    /* label the two largest satellites only where the label box clears the planet and its ring, the chip, every satellite and the other label; otherwise drop it */
    if (!bare) {
      const taken = [[cx - 162, cy - 92, 324, 184]]
      if (chip) {
        taken.push([chip[0] - 12, chip[1] - 12, chip[2] + 24, chip[3] + 24])
      }
      const hit = (a, b) =>
        a[0] < b[0] + b[2] &&
        b[0] < a[0] + a[2] &&
        a[1] < b[1] + b[3] &&
        b[1] < a[1] + a[3]
      labels.forEach((L) => {
        const w = measure(L.name, 35, 500, NUM, 0) * 1.08,
          g = L.r + 12
        const d = g * 0.75,
          cands = [
            [L.x + g, L.y - 18],
            [L.x - g - w, L.y - 18],
            [L.x - w / 2, L.y - g - 36],
            [L.x - w / 2, L.y + g],
            [L.x + d, L.y - d - 36],
            [L.x + d, L.y + d],
            [L.x - d - w, L.y - d - 36],
            [L.x - d - w, L.y + d],
          ]
        for (const [bx, by] of cands) {
          const box = [bx - 4, by - 4, w + 8, 44]
          if (bx < 24 || bx + w > 896 || by < 20 || by + 40 > GY - 6) {
            continue
          }
          if (taken.some((q) => hit(box, q))) {
            continue
          }
          if (
            sats.some((q) =>
              hit(box, [q.x - q.r - 4, q.y - q.r - 4, 2 * q.r + 8, 2 * q.r + 8])
            )
          ) {
            continue
          }
          taken.push(box)
          s += t(bx, by + 28, L.name, { size: 35, w: 500, fam: NUM, op: 0.85 })
          break
        }
      })
    }
    return s
  }
  function artRidge(c, bare) {
    const n = days.length
    if (!n) {
      return skyBG(77) + ground()
    }
    let xr = 880
    const X = (i) => 40 + (xr - 40) * (n === 1 ? 0.5 : i / (n - 1))
    const avg = (arr, i, k) => {
      let s = 0,
        c2 = 0
      for (let j = i - k; j <= i + k; j++) {
        if (j >= 0 && j < arr.length) {
          s += arr[j]
          c2++
        }
      }
      return s / c2
    }
    const req = days.map((d) => d.requests)
    const ridge = (hgt, k) => {
      const v = k ? req.map((_, i) => avg(req, i, k)) : req
      const mx = Math.max(1, ...v)
      return { Y: (x) => GY - hgt * Math.pow(Math.max(x, 0) / mx, 0.6), v }
    }
    const back = ridge(200, 4),
      mid = ridge(230, 2),
      front = ridge(260, 0)
    /* the bear stands on flat ground clear of every ridge and of the flag, preferring the stretch near the 12月 label.
     When the series has no stretch that wide, the ridges end earlier and the bear stands on the flat ground after them. */
    const pi = Math.max(
      0,
      days.findIndex((d) => d.date === R.busiestDay.date)
    )
    const hAt = (x) => {
      const u = n === 1 ? 0 : ((x - 40) / (xr - 40)) * (n - 1)
      if (u < 0 || u > n - 1) {
        return 0
      }
      const i0 = Math.floor(u),
        i1 = Math.min(n - 1, i0 + 1),
        k = u - i0
      return Math.max(
        ...[back, mid, front].map(
          (r) => GY - (r.Y(r.v[i0]) * (1 - k) + r.Y(r.v[i1]) * k)
        )
      )
    }
    const dec = days.findIndex((d) => d.date.slice(5) === '12-01'),
      decX = dec >= 0 ? X(dec) : AWW / 2
    let best = null
    for (let bx = ACTOR / 2 + 20; bx <= AWW - ACTOR / 2 - 20; bx += 4) {
      if (Math.abs(bx - X(pi)) < ACTOR / 2 + 70) {
        continue
      }
      let hm = 0
      for (let x = bx - ACTOR / 2 + 4; x <= bx + ACTOR / 2 - 4; x += 4) {
        hm = Math.max(hm, hAt(x))
      }
      const score = hm + Math.abs(bx - decX) * 0.02
      if (!best || score < best.score) {
        best = { bx, hm, score }
      }
    }
    let bearX = best ? best.bx : 760
    if (!best || best.hm > 24) {
      xr = AWW - 40 - ACTOR - 40
      bearX = xr + 20 + ACTOR / 2
    }
    const area = (r) =>
      `M${f(X(0))} ${GY}` +
      r.v.map((v, i) => `L${f(X(i))} ${f(r.Y(v))}`).join('') +
      `L${f(X(n - 1))} ${GY}Z`
    const line = (r) =>
      r.v.map((v, i) => `${i ? 'L' : 'M'}${f(X(i))} ${f(r.Y(v))}`).join('')
    const px = X(pi),
      py = front.Y(req[pi] || 0)
    const ch = chipBox[2]
    let s =
      skyBG(77) +
      (px > 300 ? moon('rmoon', 92, 104, 32) : moon('rmoon', 470, 104, 32)) +
      `<defs><linearGradient id="rg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${MAIN}"/><stop offset="1" stop-color="${MAIN}" stop-opacity=".55"/></linearGradient>
    <clipPath id="snow"><rect x="0" y="0" width="${AWW}" height="${f(py + 30)}"/></clipPath></defs>`
    s += `<path d="${area(back)}" fill="${MAIN}" fill-opacity=".25"/><path d="${area(mid)}" fill="${MAIN}" fill-opacity=".5"/>`
    s += `<path d="${area(front)}" fill="url(#rg)"/><path d="${area(front)}" fill="${A_PAPER}" fill-opacity=".92" clip-path="url(#snow)"/>`
    s += `<path d="${line(front)}" fill="none" stroke="${A_PAPER}" stroke-opacity=".5" stroke-width="2.5" stroke-linejoin="round"/>`
    s += ground()
    let lastRight = -1e9
    if (!bare) {
      days.forEach((d, i) => {
        if (d.date.slice(8) !== '01') return
        const x = X(i),
          lab = `${+d.date.slice(5, 7)}月`,
          w = measure(lab, 36, 500, ZH)
        if (x - w / 2 < 16 || x + w / 2 > 904 || x - w / 2 < lastRight + 24) {
          return
        }
        lastRight = x + w / 2
        s +=
          `<line x1="${f(x)}" y1="${GY}" x2="${f(x)}" y2="${GY + 12}" stroke="${A_INK}" stroke-opacity=".5" stroke-width="2"/>` +
          t(x, GY + 56, lab, { size: 36, w: 500, op: 0.85, anchor: 'middle' })
      })
    }
    /* the flag on the peak, kept clear of the rank chip (top right) */
    const top = py - 100,
      fx = ch && px + 72 > ch[0] - 10 && top < ch[1] + ch[3] + 10 ? -1 : 1
    s += `<line x1="${f(px)}" y1="${f(py)}" x2="${f(px)}" y2="${f(top)}" stroke="${A_INK}" stroke-width="4"/><path d="M${f(px)} ${f(top)}h${72 * fx}l${-14 * fx} 20l${14 * fx} 20h${-72 * fx}z" fill="${HI}" stroke="${A_PAPER}" stroke-opacity=".6" stroke-width="2"/>`
    if (!bare) {
      const lab = R.busiestDay.date.slice(5).replace('-', '·'),
        lw = measure(lab, 40, 700, NUM, 0) * 1.05
      const hitChip = (x, y) =>
        ch &&
        x + lw / 2 > ch[0] - 12 &&
        x - lw / 2 < ch[0] + ch[2] + 12 &&
        y > ch[1] - 12 &&
        y - 34 < ch[1] + ch[3] + 12
      const cands = [
        [px + 36 * fx, top - 18],
        [px - 40 * fx, top - 18],
        [px + 120 * fx, top + 34],
        [px - 90 * fx, top + 34],
      ]
      for (const [x0, y] of cands) {
        const x = Math.min(Math.max(x0, 20 + lw / 2), 900 - lw / 2)
        if (y - 34 < 16 || hitChip(x, y)) {
          continue
        }
        s += t(x, y, lab, { size: 40, w: 700, fam: NUM, anchor: 'middle' })
        break
      }
    }
    s += bearOn(bearX, GY, ACTOR)
    return s
  }
  function artDial(c, bare) {
    const cx = 460,
      cy = 236,
      r0 = 96,
      r1 = 200,
      rw = 212,
      hours = R.hours || Array.from({ length: 24 }, () => 0),
      max = Math.max(1, ...hours)
    const night = c.tier === 1 ? COOL : A_ALT
    const A = (h) => (h / 24) * Math.PI * 2 - Math.PI / 2,
      P = (a, r) => `${f(cx + Math.cos(a) * r)} ${f(cy + Math.sin(a) * r)}`
    let s =
      skyBG(55) +
      `<defs><radialGradient id="dg" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${HI}" stop-opacity=".14"/><stop offset="1" stop-color="${HI}" stop-opacity="0"/></radialGradient>
    <linearGradient id="pk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${HI_L}"/><stop offset="1" stop-color="${HI}"/></linearGradient></defs>
    <circle cx="${cx}" cy="${cy}" r="260" fill="url(#dg)"/>` +
      ground()
    s += `<path d="M${cx} ${cy}L${P(A(0), rw)}A${rw} ${rw} 0 0 1 ${P(A(5), rw)}Z" fill="${SHADE}" fill-opacity="${f(0.3 * SHADE_K)}"/>`
    s += `<circle cx="${cx}" cy="${cy}" r="${rw}" fill="none" stroke="${A_INK}" stroke-opacity="${f(RING_K * 1.2)}" stroke-width="2"/>`
    for (let h = 0; h < 24; h++) {
      const a = A(h),
        L2 = h % 6 === 0 ? 18 : 9
      s += `<line x1="${f(cx + Math.cos(a) * rw)}" y1="${f(cy + Math.sin(a) * rw)}" x2="${f(cx + Math.cos(a) * (rw + L2))}" y2="${f(cy + Math.sin(a) * (rw + L2))}" stroke="${A_INK}" stroke-opacity="${h % 6 === 0 ? 0.55 : 0.3}" stroke-width="2"/>`
    }
    hours.forEach((v, i) => {
      const a0 = A(i) + 0.025,
        a1 = A(i + 1) - 0.025,
        rr = r0 + (r1 - r0) * Math.sqrt(Math.max(v, 0) / max)
      const nt = i < 5,
        peak = i === R.peakHour
      const barFill = (pk, n) => {
        if (pk) return 'url(#pk)'
        return n ? night : MAIN
      }
      const barOpacity = (pk, n) => {
        if (pk) return 1
        return n ? 0.8 : 0.6
      }
      s += `<path d="M${P(a0, r0)}L${P(a0, rr)}A${f(rr)} ${f(rr)} 0 0 1 ${P(a1, rr)}L${P(a1, r0)}A${r0} ${r0} 0 0 0 ${P(a0, r0)}Z" fill="${barFill(peak, nt)}" fill-opacity="${barOpacity(peak, nt)}"/>`
    })
    s += moon('dmoon', cx, cy, 34)
    /* hour labels sit inside the ring, between the moon and the bars, so the chip never crowds them */
    if (!bare) {
      ;[
        [0, '0'],
        [6, '6'],
        [12, '12'],
        [18, '18'],
      ].forEach(([h, lab]) => {
        const a = A(h)
        s += t(cx + Math.cos(a) * 66, cy + Math.sin(a) * 66 + 13, lab, {
          size: 36,
          w: 600,
          fam: NUM,
          op: 0.85,
          anchor: 'middle',
        })
      })
    }
    return s
  }
  function artJar(c, bare) {
    /* a pixel honey jar filled to the saved share, the bear beside it, and the discount in a round stamp */
    const g = 22,
      rows = 12,
      jx = 400,
      jy = GY - (rows + 3) * g
    const fill = Math.max(
      savedRatio > 0 ? 1 : 0,
      Math.round(rows * Math.min(1, savedRatio))
    )
    const px = (cx, cy, col, op) =>
      `<rect x="${jx + cx * g}" y="${jy + cy * g}" width="${g}" height="${g}" fill="${col}"${op != null ? ` fill-opacity="${op}"` : ''}/>`
    let s = skyBG(31) + ground()
    s += `<g shape-rendering="crispEdges">`
    for (let x = 1; x <= 7; x++) {
      s += px(x, 0, MAIN)
      s += px(x, 1, MAIN, 0.7)
    }
    for (let x = 2; x <= 6; x++) {
      s += px(x, 2, A_INK, 0.14)
    }
    for (let r = 0; r < rows; r++) {
      const y = 3 + r,
        from = r === 0 || r === rows - 1 ? 1 : 0,
        to = r === 0 || r === rows - 1 ? 7 : 8
      const honey = r >= rows - fill,
        topHoney = r === rows - fill
      for (let x = from; x <= to; x++) {
        if (honey) {
          s +=
            r > rows - 3
              ? px(x, y, MAIN, 0.9)
              : px(x, y, HI, topHoney ? 1 : 0.8)
        } else {
          s += px(x, y, A_INK, 0.08)
        }
        if (x === from || x === to) {
          s += px(x, y, SHADE, f(0.18 * SHADE_K))
        }
      }
    }
    for (let r = 2; r < rows - 2; r++) {
      s += px(1, 3 + r, A_PAPER, 0.22)
    }
    s += `</g>`
    const lvlY = jy + (3 + rows - fill) * g
    s += `<line x1="${jx + 9 * g + 8}" y1="${lvlY}" x2="${jx + 9 * g + 40}" y2="${lvlY}" stroke="${A_INK}" stroke-width="3"/>`
    if (!bare) {
      s += t(jx + 9 * g + 50, lvlY + 13, pctBelow(savedRatio), {
        size: 36,
        w: 700,
        fam: NUM,
      })
    }
    s += bearOn(200, GY, ACTOR)
    const sx = 790,
      sy = 176,
      k = ink2(c)
    s +=
      `<g transform="rotate(-10 ${sx} ${sy})"><circle cx="${sx}" cy="${sy}" r="90" fill="${k}" fill-opacity=".1" stroke="${k}" stroke-width="4"/><circle cx="${sx}" cy="${sy}" r="77" fill="none" stroke="${k}" stroke-width="1.5" stroke-dasharray="4 6"/>` +
      (bare ? sparkle(sx, sy, 30, k) : zheStamp(sx, sy, k)) +
      `</g>`
    return s
  }
  function zheStamp(sx, sy, k) {
    if (!zheTiny) {
      return t(sx, sy + 22, `${zhe.toFixed(1)} 折`, {
        size: 60,
        w: 700,
        fam: NUM,
        fill: k,
        anchor: 'middle',
        max: 140,
        min: 40,
      })
    }
    return (
      t(sx, sy - 18, '不到', {
        size: 30,
        w: 600,
        fam: ZH,
        fill: k,
        anchor: 'middle',
      }) +
      t(sx, sy + 38, '0.1 折', {
        size: 52,
        w: 700,
        fam: NUM,
        fill: k,
        anchor: 'middle',
        max: 140,
        min: 36,
      })
    )
  }
  function artStairs(c, bare) {
    const of = Math.max(1, rk.tokens.of | 0),
      place = Math.max(1, Math.min(of, rk.tokens.place | 0))
    const x0 = 60,
      x1 = 860,
      w = (x1 - x0) / of,
      h = Math.min(30, 250 / of),
      j = of - place
    let s =
      skyBG(66) +
      ground() +
      `<defs><linearGradient id="stn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${A_INK}" stop-opacity=".16"/><stop offset="1" stop-color="${A_INK}" stop-opacity=".05"/></linearGradient></defs>`
    for (let k = 0; k < of; k++) {
      const x = x0 + k * w,
        y = GY - (k + 1) * h,
        me = k === j
      s +=
        `<rect x="${f(x)}" y="${f(y)}" width="${f(w + 0.5)}" height="${f(GY - y)}" fill="${me ? MAIN : 'url(#stn)'}" fill-opacity="${me ? 0.6 : 1}"/>` +
        `<line x1="${f(x)}" y1="${f(y)}" x2="${f(x + w)}" y2="${f(y)}" stroke="${me ? MAIN : A_INK}" stroke-opacity="${me ? 1 : 0.3}" stroke-width="3"/>`
    }
    const topY = GY - of * h
    if (j !== of - 1) {
      s += sparkle(x1 - w / 2, topY - 28, 16, HI)
    }
    const bx = Math.min(
        Math.max(x0 + j * w + w / 2, x0 + ACTOR / 2),
        x1 - ACTOR / 2
      ),
      feet = GY - (j + 1) * h
    s += bearOn(bx, feet, ACTOR)
    if (j === of - 1) {
      s += sparkle(bx + ACTOR / 2 + 20, feet - ACTOR_H + 20, 16, HI)
    }
    /* a rank medal on two ribbon tails, top left: the numeral is the Token place */
    const ex = 112,
      ey = 104,
      mr = 58,
      num = String(place)
    s += `<defs><linearGradient id="md" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${HI_L}"/><stop offset=".45" stop-color="${HI}"/><stop offset="1" stop-color="${HI_D}"/></linearGradient></defs>`
    s +=
      `<path d="M${ex - 34} ${ey + 30}L${ex - 54} ${ey + 112}L${ex - 36} ${ey + 100}L${ex - 22} ${ey + 118}L${ex - 4} ${ey + 40}Z" fill="${MAIN}" fill-opacity=".75"/>` +
      `<path d="M${ex + 34} ${ey + 30}L${ex + 54} ${ey + 112}L${ex + 36} ${ey + 100}L${ex + 22} ${ey + 118}L${ex + 4} ${ey + 40}Z" fill="${MAIN}"/>`
    s +=
      `<circle cx="${ex}" cy="${ey + 4}" r="${mr}" fill="${SHADE}" fill-opacity="${f(0.35 * SHADE_K)}"/><circle cx="${ex}" cy="${ey}" r="${mr}" fill="url(#md)"/>` +
      `<circle cx="${ex}" cy="${ey}" r="${mr - 11}" fill="none" stroke="${HI_TXT}" stroke-opacity=".35" stroke-width="2.5"/>`
    s +=
      bare && num.length > 1
        ? sparkle(ex, ey, 30, HI_TXT, 7)
        : t(ex, ey + 29, num, {
            size: num.length > 1 ? 64 : 80,
            w: 800,
            fam: NUM,
            fill: HI_TXT,
            anchor: 'middle',
          })
    return s
  }

  /* ---------- 小熊座: the Little Dipper (7 stars = 7 cards) ---------- */
  function dipper(x0, y0, s, o) {
    const P = (k) => [x0 + UMI[k][0] * s, y0 + UMI[k][1] * s]
    let lines = '',
      stars = ''
    UMI_LINES.forEach(([a, b]) => {
      const p = P(a),
        q = P(b)
      lines += `M${f(p[0])} ${f(p[1])}L${f(q[0])} ${f(q[1])}`
    })
    Object.keys(UMI).forEach((k) => {
      const [x, y] = P(k)
      let r = o.r
      if (k === 'a') r = o.ra
      else if (k === 'b') r = o.r * 1.25
      stars += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}"/>`
    })
    return { lines, stars, P }
  }

  /* legend: circumpolar star trails around Polaris, one trail per active day */
  const POL = [220, 300]
  function legendGeo() {
    if (artCache.legGeo) {
      return artCache.legGeo
    }
    const [px, py] = POL
    const act = days.filter((d) => d.requests > 0)
    const maxR = Math.max(1, ...act.map((d) => d.requests)),
      n = Math.max(1, act.length)
    const r = rng(hash(R.name || 'x'))
    const trails = act.map((d, i) => {
      const rad = 100 + (i + 1) * (1220 / n),
        span =
          ((12 + (150 * Math.log1p(d.requests)) / Math.log1p(maxR)) * Math.PI) /
          180
      const a0 = r() * Math.PI * 2,
        a1 = a0 + span
      const p0 = [px + Math.cos(a0) * rad, py + Math.sin(a0) * rad],
        p1 = [px + Math.cos(a1) * rad, py + Math.sin(a1) * rad]
      return {
        d: `M${f(p0[0])} ${f(p0[1])}A${f(rad)} ${f(rad)} 0 ${span > Math.PI ? 1 : 0} 1 ${f(p1[0])} ${f(p1[1])}`,
        peak: d.date === R.busiestDay.date,
        k: d.requests / maxR,
      }
    })
    const dip = dipper(px, py, 520, { r: 9, ra: 14 })
    return (artCache.legGeo = { px, py, trails, dip })
  }
  function polaris(fill) {
    const [x, y] = POL
    return (
      `<circle cx="${x}" cy="${y}" r="110" fill="url(#pol)"/>` +
      [90, 130, 175]
        .map(
          (r, k) =>
            `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${TH.legend.polRing}" stroke-opacity="${[0.12, 0.08, 0.05][k]}" stroke-width="2"/>`
        )
        .join('') +
      `<g transform="rotate(45 ${x} ${y})">${sparkle(x, y, 34, fill, 6)}</g>` +
      sparkle(x, y, 70, fill, 9) +
      `<circle cx="${x}" cy="${y}" r="8" fill="${TH.legend.core}"/>`
    )
  }
  const INNER = `<rect x="22" y="22" width="956" height="1353" rx="${TH.rx - 17}"/>`
  function legendBack(frozen) {
    const G = legendGeo()
    let s = `<rect width="1000" height="1397" fill="url(#night)"/>${starfield(hash(R.name || 'y') + 9, 60, [0, 0, 1000, 900], TH.legend.star, TH.legend.starK)}`
    G.trails.forEach((tr, k) => {
      s += `<path d="${tr.d}" fill="none" stroke="${TH.legend.trail(k, G.trails.length, tr.peak)}" stroke-opacity="${f(tr.peak ? 0.85 : 0.2 + 0.4 * tr.k)}" stroke-width="${tr.peak ? 6 : 3}" stroke-linecap="round"/>`
    })
    if (frozen) {
      G.trails.forEach((tr) => {
        s += `<path d="${tr.d}" fill="none" stroke="url(#gsh)" stroke-width="${tr.peak ? 6 : 3}" stroke-linecap="round" style="mix-blend-mode:screen"/>`
      })
    }
    return s
  }
  function legendFrontArt() {
    const G = legendGeo()
    return (
      `<path d="${G.dip.lines}" stroke="${TH.legend.dip}" stroke-opacity="${TH.legend.dipK}" stroke-width="3" fill="none"/><g fill="${TH.legend.dipStar}">${G.dip.stars}</g>` +
      polaris(TH.legend.polaris)
    )
  }
  /* the line work only, white on transparent: the mask for the etched-gold foil. Clipped to the inner frame, faded out from 52% to 62% of the height, and kept off the stamp. */
  function etchSVG() {
    const G = legendGeo()
    let s = ''
    G.trails.forEach((tr) => {
      s += `<path d="${tr.d}" fill="none" stroke="#fff" stroke-width="${tr.peak ? 7 : 4}" stroke-linecap="round"/>`
    })
    s +=
      `<path d="${G.dip.lines}" stroke="#fff" stroke-width="4" fill="none"/><g fill="#fff">${G.dip.stars}</g>` +
      sparkle(POL[0], POL[1], 70, '#fff', 9)
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1397" preserveAspectRatio="none"><defs>
    <linearGradient id="fd" x1="0" y1="0" x2="0" y2="1"><stop offset=".52" stop-color="#fff"/><stop offset=".62" stop-color="#000"/></linearGradient>
    <mask id="mk" maskUnits="userSpaceOnUse" x="0" y="0" width="1000" height="1397"><rect width="1000" height="1397" fill="url(#fd)"/><rect x="700" y="715" width="280" height="110" fill="#000"/></mask>
    <clipPath id="ic">${INNER}</clipPath></defs><g clip-path="url(#ic)" mask="url(#mk)">${s}</g></svg>`
  }

  /* ---------- the card frame: drawn from the theme ---------- */
  function metalDef(id, tier) {
    const q = METAL[tier]
    return `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${q[0]}"/><stop offset=".35" stop-color="${q[1]}"/><stop offset=".5" stop-color="${q[2]}"/><stop offset=".7" stop-color="${q[1]}"/><stop offset="1" stop-color="${q[0]}"/></linearGradient>`
  }
  const lin2 = (id, a, b) =>
    `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`
  const NZ = `<filter id="nz" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter>`
  const COMMON_DEFS = (c, tier) => {
    const P = TH.tier[tier]
    return (
      FONT_CSS +
      metalDef('metal', tier) +
      `<radialGradient id="gloss" cx=".22" cy=".08" r=".95"><stop offset="0" stop-color="${P.gloss || '#fff'}" stop-opacity="${P.glossK || 0}"/><stop offset="1" stop-color="${P.gloss || '#fff'}" stop-opacity="0"/></radialGradient>
   <linearGradient id="holo" x1="0" y1="0" x2="1" y2=".6">${TH.holo.map((h, k) => `<stop offset="${f(k / (TH.holo.length - 1))}" stop-color="${h}"/>`).join('')}</linearGradient>
   ${lin2('plate', P.plate[0], P.plate[1])}${lin2('stk', P.stock[0], P.stock[1])}${NZ}
   <filter id="fglow" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="${TH.glowBlur || 9}"/></filter>
   <clipPath id="cardclip"><rect width="1000" height="1397" rx="${TH.rx}"/></clipPath><clipPath id="inner">${INNER}</clipPath>
   <pattern id="pst" width="60" height="60" patternUnits="userSpaceOnUse">${pstar3Rects('#fff')}</pattern>` +
      (TH.defs ? TH.defs(tier) : '')
    )
  }
  function stock(legend, tier) {
    const P = legend ? TH.legend : TH.tier[tier]
    return (
      `<g clip-path="url(#cardclip)"><rect width="1000" height="1397" fill="${legend ? 'url(#lstk)' : 'url(#stk)'}"/>` +
      (P.glossK
        ? `<rect width="1000" height="1397" fill="url(#gloss)"/>`
        : '') +
      (P.noise
        ? `<rect width="1000" height="1397" filter="url(#nz)" opacity="${P.noise}"/>`
        : '') +
      (P.extra ? P.extra(tier) : '') +
      `</g>`
    )
  }
  /* frames climb the rarity ladder; each theme lists its rings as {i: inset, w: width, c: colour, k: opacity, glow} */
  const ring = (q) =>
    `<rect x="${q.i}" y="${q.i}" width="${1000 - 2 * q.i}" height="${1397 - 2 * q.i}" rx="${f(q.rx != null ? q.rx : Math.max(4, TH.rx - q.i * 0.75))}" fill="none" stroke="${q.c}" stroke-opacity="${q.k == null ? 1 : q.k}" stroke-width="${q.w}"${q.glow ? ' filter="url(#fglow)"' : ''}/>`
  const keylines = (tier) => (TH.tier[tier].frame || []).map(ring).join('')
  const gem = (cx, cy, tier, s) => TH.gem(cx, cy, tier, s)
  function nameplate(c, i, h, nameSize, translucent) {
    const P = translucent ? TH.legend : TH.tier[c.tier],
      open = P.plateFill === 'none'
    const num = `${String(i + 1).padStart(3, '0')}/007`,
      nw = measure(num, 35, 500, MONO, 0),
      y = 40,
      nx = open ? 48 : 68,
      ex = open ? 888 : 876,
      lx = open ? 904 : 892
    return (
      (open
        ? ''
        : `<rect x="40" y="${y}" width="920" height="${h}" rx="${Math.min(TH.plateRx, h / 2)}" fill="${translucent ? P.plateFill : 'url(#plate)'}"${P.plateK != null ? ` fill-opacity="${P.plateK}"` : ''}${P.plateLine ? ` stroke="${P.plateLine}" stroke-opacity="${P.plateLineK == null ? 1 : P.plateLineK}" stroke-width="${P.plateLineW || 2.5}"` : ''}/>`) +
      (P.plateHi
        ? `<line x1="58" y1="${y + 3}" x2="942" y2="${y + 3}" stroke="${P.plateHi}" stroke-opacity=".12" stroke-width="2"/>`
        : '') +
      (P.plateRule
        ? `<line x1="48" y1="${y + h + 8}" x2="952" y2="${y + h + 8}" stroke="${P.plateRule}" stroke-opacity="${P.plateRuleK == null ? 1 : P.plateRuleK}" stroke-width="2"/>`
        : '') +
      t(nx, y + h / 2 + nameSize * 0.36, c.name, {
        size: nameSize,
        w: TH.nameW || 700,
        lsEm: 0.02,
        max: 800 - nw - 90,
        min: 44,
      }) +
      t(ex, y + h / 2 + 12, num, {
        size: 35,
        w: 500,
        fam: MONO,
        op: 0.78,
        anchor: 'end',
      }) +
      logoG(lx, y + h / 2 - 24, 48, P.logoMono || 'url(#metal)')
    )
  }
  function heroLines(c, x, baseY, sz) {
    const cjk = CJK.test(c.hero),
      max = cjk ? Math.min(160, sz.max) : sz.max
    const u = c.unit ? measure(c.unit, sz.unit, 600, ZH, 0) + 16 : 0
    let s = '',
      room = 904 - u
    if (c.heroTop) {
      /* a long model name: the family ("GPT") sits inline before the number as a baseline prefix at about 40% size */
      let size = max,
        ps,
        pw,
        hw
      for (;;) {
        ps = Math.max(sz.top, size * 0.4)
        pw = measure(c.heroTop, ps, 600, NUM, 0)
        hw = measure(c.hero, size, 700, NUM, -0.03 * size)
        if (pw + size * 0.12 + hw <= room || size <= sz.min) {
          break
        }
        size = Math.max(sz.min, size * 0.95)
      }
      s += t(x, baseY, c.heroTop, { size: ps, w: 600, fam: NUM, op: 0.78 })
      const hx = x + pw + size * 0.12
      const h = T(hx, baseY, c.hero, {
        size,
        w: 700,
        fam: NUM,
        lsEm: -0.03,
        max: 904 + x - hx - u,
        min: sz.min,
      })
      return (
        s +
        h.svg +
        (c.unit
          ? t(hx + h.w + 16, baseY, c.unit, { size: sz.unit, w: 600, op: 0.78 })
          : '')
      )
    }
    const h = T(x, baseY, c.hero, {
      size: max,
      w: 700,
      fam: NUM,
      lsEm: cjk ? 0 : -0.03,
      max: room,
      min: sz.min,
    })
    s +=
      h.svg +
      (c.unit
        ? t(x + h.w + 16, baseY, c.unit, { size: sz.unit, w: 600, op: 0.78 })
        : '')
    return s
  }
  function svgWrap(inner, defs) {
    return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1000 1397" width="1000" height="1397"><defs>${defs}</defs>${inner}</svg>`
  }
  function artWindow(c, i, AW, variant, frozen) {
    const bare = variant !== 'full',
      key = 'art' + i + (bare ? 'b' : ''),
      P = TH.tier[c.tier],
      wr = TH.winRx
    applyPalette(i)
    const prev = TXT
    TXT = A_INK
    const art = artCache[key] || (artCache[key] = c.art(c, bare))
    TXT = prev
    return (
      `<clipPath id="aw"><rect x="${AW[0]}" y="${AW[1]}" width="${AW[2]}" height="${AW[3]}" rx="${wr}"/></clipPath>` +
      (P.bevel
        ? `<rect x="${AW[0] - 6}" y="${AW[1] - 6}" width="${AW[2] + 12}" height="${AW[3] + 12}" rx="${wr + 6}" fill="${P.bevel}"/>`
        : '') +
      `<g clip-path="url(#aw)"><rect x="${AW[0]}" y="${AW[1]}" width="${AW[2]}" height="${AW[3]}" fill="${WIN}"/>
     <g transform="translate(${AW[0]} ${AW[1] + (AW[3] - AWH) / 2})"><g id="artsrc">${art}</g>${reflection()}</g>` +
      (frozen && c.tier === 1
        ? `<mask id="pm"><rect x="${AW[0]}" y="${AW[1]}" width="${AW[2]}" height="${AW[3]}" fill="url(#pst)"/></mask><rect x="${AW[0]}" y="${AW[1]}" width="${AW[2]}" height="${AW[3]}" fill="url(#holo)" mask="url(#pm)" opacity="${TH.holoK || 0.3}"/>`
        : '') +
      (P.winInner
        ? `<rect x="${AW[0]}" y="${AW[1]}" width="${AW[2]}" height="${AW[3]}" fill="none" stroke="${P.winInner}" stroke-opacity="${P.winInnerK}" stroke-width="4"/>`
        : '') +
      `</g>` +
      (P.winLine
        ? `<rect x="${AW[0]}" y="${AW[1]}" width="${AW[2]}" height="${AW[3]}" rx="${wr}" fill="none" stroke="${P.winLine}" stroke-opacity="${P.winLineK}" stroke-width="${P.winLineW || 2}"/>`
        : '')
    )
  }
  /* the art-space chip box: computed before the art so the art can avoid it */
  function chipGeom(c, i) {
    if (!c.chip || c.legend) {
      return null
    }
    const w = measure(c.chip, 35, 500, ZH, 0) + 40
    const box = [904 - w, 14, w, 46]
    chipBox[i] = box
    return box
  }
  function chip(c, box, AW) {
    const x = AW[0] + box[0],
      y = AW[1] + (AW[3] - AWH) / 2 + box[1],
      C = TH.chip
    return (
      `<rect x="${f(x)}" y="${f(y)}" width="${f(box[2])}" height="${box[3]}" rx="23" fill="${C.bg}" fill-opacity="${C.bgK}" stroke="${C.line}" stroke-opacity="${C.lineK}" stroke-width="2"/>` +
      t(x + box[2] / 2, y + 35, c.chip, {
        size: 35,
        w: 500,
        anchor: 'middle',
        op: C.txtK,
        fill: C.txt,
      })
    )
  }
  /* footer: set code and star, then the rarity gem directly left of its word, the owner on the right */
  function footer(c, y, tier) {
    const a = T(48, y, `LB26 · ${c.star} ·`, {
        size: 35,
        w: 500,
        fam: MONO,
        op: 0.78,
      }),
      gx = 48 + a.w + 32
    return (
      a.svg +
      gem(gx, y - 12, tier, 32) +
      t(gx + 26, y, TIER[tier], { size: 35, w: 500, op: 0.9 }) +
      t(952, y, R.name, {
        size: 35,
        w: 500,
        fam: MONO,
        op: 0.78,
        anchor: 'end',
        max: 380,
        min: 35,
      })
    )
  }
  function cardSVG(i, variant, opt) {
    opt = opt || {}
    const c = CARDS[i],
      tier = c.tier
    const key = `${i}|${variant}|${opt.frozen ? 1 : 0}|${opt.stamp ? 1 : 0}`
    if (artCache[key]) {
      return artCache[key]
    }
    let defs = COMMON_DEFS(c, tier),
      s = ''
    TXT = (c.legend ? TH.legend : TH.tier[tier]).txt
    if (c.legend) {
      const LG = TH.legend
      defs +=
        lin2('lstk', LG.stock[0], LG.stock[1]) +
        `<linearGradient id="night" x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stop-color="${LG.night[0]}"/><stop offset=".5" stop-color="${LG.night[1]}"/><stop offset="1" stop-color="${LG.night[2]}"/></linearGradient>
      <radialGradient id="pol" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${LG.polGlow}" stop-opacity="${LG.polGlowK == null ? 0.5 : LG.polGlowK}"/><stop offset="1" stop-color="${LG.polGlow}" stop-opacity="0"/></radialGradient>
      <linearGradient id="gsh" x1="0" y1="0" x2="1" y2=".6"><stop offset="0" stop-color="${LG.gsh[0]}" stop-opacity="0"/><stop offset=".32" stop-color="${LG.gsh[1]}"/><stop offset=".5" stop-color="${LG.gsh[0]}" stop-opacity=".2"/><stop offset="1" stop-color="${LG.gsh[0]}" stop-opacity="0"/></linearGradient>
      <linearGradient id="scrim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${LG.scrim}" stop-opacity="0"/><stop offset=".4" stop-color="${LG.scrim}" stop-opacity="0"/><stop offset=".6" stop-color="${LG.scrim}" stop-opacity="${LG.scrimK[0]}"/><stop offset="1" stop-color="${LG.scrim}" stop-opacity="${LG.scrimK[1]}"/></linearGradient>
      <linearGradient id="tscrim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${LG.scrim}" stop-opacity="${LG.tscrimK == null ? 0.55 : LG.tscrimK}"/><stop offset="1" stop-color="${LG.scrim}" stop-opacity="0"/></linearGradient>
      <linearGradient id="gt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${LG.title[0]}"/><stop offset=".45" stop-color="${LG.title[1]}"/><stop offset="1" stop-color="${LG.title[2]}"/></linearGradient>
      <linearGradient id="gth" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity="${LG.titleHiK == null ? 0.7 : LG.titleHiK}"/><stop offset=".4" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>
      <filter id="ds" x="-10%" y="-20%" width="120%" height="150%"><feDropShadow dx="0" dy="8" stdDeviation="7" flood-color="${LG.shadow}" flood-opacity="${LG.shadowK}"/></filter>`
      s +=
        stock(true) +
        `<g clip-path="url(#inner)">${legendBack(opt.frozen)}<rect width="1000" height="240" fill="url(#tscrim)"/><rect width="1000" height="1397" fill="url(#scrim)"/>${legendFrontArt()}</g>`
      s += keylines(2) + nameplate(c, i, 92, 54, true)
      s += t(48, 781, c.type, { size: 35, w: 500, op: 0.78 })
      if (opt.stamp) {
        const sw = measure(c.chip, 36, 600, MONO, 2.2) + 36
        s +=
          `<rect x="${f(952 - sw)}" y="740" width="${f(sw)}" height="58" rx="8" fill="${LG.stampBg}" fill-opacity="${LG.stampBgK}" stroke="${LG.stampLine}" stroke-width="3"/>` +
          t(952 - sw / 2, 781, c.chip, {
            size: 36,
            w: 600,
            fam: MONO,
            fill: LG.stampTxt,
            anchor: 'middle',
            ls: 2.2,
          })
      }
      /* embossed title: dark keyline + drop shadow, gold face, a top highlight */
      const F = fit(c.hero, {
          size: 280,
          w: 700,
          lsEm: 0.02,
          max: 904,
          min: 150,
        }),
        by = 1080
      const ta = `x="48" y="${by}" font-family="${ZH}" font-size="${f(F.size)}" font-weight="700" letter-spacing="${f(F.ls)}"${F.squeeze ? ` textLength="904" lengthAdjust="spacingAndGlyphs"` : ''}`
      defs += `<clipPath id="thalf"><rect x="0" y="${f(by - F.size * 0.95)}" width="1000" height="${f(F.size * 0.5)}"/></clipPath>`
      s +=
        (LG.titleKey
          ? `<text ${ta} fill="${LG.titleKey}" stroke="${LG.titleKey}" stroke-width="10" stroke-linejoin="round" filter="url(#ds)">${esc(c.hero)}</text>`
          : `<text ${ta} fill="url(#gt)" filter="url(#ds)">${esc(c.hero)}</text>`) +
        `<text ${ta} fill="url(#gt)">${esc(c.hero)}</text>` +
        (LG.titleHiK === 0
          ? ''
          : `<text ${ta} fill="url(#gth)" clip-path="url(#thalf)">${esc(c.hero)}</text>`)
      s += t(48, 1185, c.sub, { size: 40, w: 500, max: 904, min: 36 })
      s += t(48, 1245, c.flavor, {
        size: 40,
        w: 400,
        fam: SERIF,
        op: 0.78,
        max: 904,
        min: 36,
      })
      s +=
        `<line x1="48" y1="1272" x2="952" y2="1272" stroke="${TXT}" stroke-opacity="${TH.ruleK}" stroke-width="2"/>` +
        footer(c, 1320, tier)
      return (artCache[key] = svgWrap(s, defs))
    }
    const AW = variant === 'full' ? [40, 150, 920, 640] : [40, 196, 920, 660]
    const cb = variant === 'full' ? chipGeom(c, i) : null
    s += stock(false, tier) + keylines(tier)
    if (variant === 'thumb') {
      s += nameplate(c, i, 132, 80, false).replace(
        /<text[^>]*data-mono="1"[^]*?<\/text>/,
        ''
      )
      s += artWindow(c, i, AW, variant, opt.frozen)
      s += heroLines(c, 48, 1110, { max: 200, min: 100, unit: 80, top: 80 })
      s +=
        t(48, 1306, `${String(i + 1).padStart(3, '0')}/007`, {
          size: 80,
          w: 500,
          fam: MONO,
          op: 0.78,
        }) + gem(860, 1278, tier, 80)
      return (artCache[key] = svgWrap(s, defs))
    }
    s += nameplate(c, i, 92, 54, false)
    s += artWindow(c, i, AW, variant, opt.frozen)
    if (cb) {
      s += chip(c, cb, AW)
    }
    s += t(48, 846, c.type, { size: 35, w: 500, op: 0.78, max: 600, min: 35 })
    s += heroLines(c, 48, 1018, { max: 190, min: 100, unit: 50, top: 42 })
    s += t(48, 1086, c.sub, { size: 38, w: 400, op: 0.92, max: 904, min: 36 })
    s += `<line x1="48" y1="1122" x2="952" y2="1122" stroke="${TXT}" stroke-opacity="${TH.ruleK}" stroke-width="2"/>`
    s += t(48, 1188, c.flavor, {
      size: 40,
      w: 400,
      fam: SERIF,
      op: 0.78,
      max: 904,
      min: 36,
    })
    s += footer(c, 1316, tier)
    return (artCache[key] = svgWrap(s, defs))
  }

  /* ---------- card back: identical for all seven, rotationally symmetric ---------- */
  function backSVG() {
    if (artCache.back) {
      return artCache.back
    }
    const B = TH.back,
      cx = 500,
      cy = 698.5,
      rT = 250,
      rB = 278
    const dw = 300,
      dx = cx - dw / 2,
      dy = 92
    const dp = dipper(dx, dy, dw, { r: 9, ra: 16 })
    const corner = (x, y, sx, sy) =>
      `<path d="M${x + sx * 14} ${y}h${sx * 70}M${x} ${y + sy * 14}v${sy * 70}" stroke="${B.corner}" stroke-width="2.5" fill="none"/><rect x="${x - 8}" y="${y - 8}" width="16" height="16" transform="rotate(45 ${x} ${y})" fill="${B.corner}"/>`
    const dip = `<path d="${dp.lines}" stroke="${B.dip}" stroke-opacity="${B.dipK}" stroke-width="4" fill="none"/><g fill="${B.dipStar}" fill-opacity="${B.dipStarK}">${dp.stars}</g>`
    const s = `<defs>${FONT_CSS}${metalDef('metal', B.metalTier || 0)}${lin2('bstk', B.stock[0], B.stock[1])}${NZ}
    <pattern id="lat" width="60" height="60" patternUnits="userSpaceOnUse" patternTransform="rotate(45 ${cx} ${cy})"><g transform="translate(18 18)">${pstarRects(B.lat)}</g></pattern>
    <radialGradient id="bglow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${B.glow}" stop-opacity="${B.glowK}"/><stop offset="1" stop-color="${B.glow}" stop-opacity="0"/></radialGradient>
    <clipPath id="cardclip"><rect width="1000" height="1397" rx="${TH.rx}"/></clipPath>${B.defs || ''}
    <path id="arcT" d="M${cx - rT} ${cy}A${rT} ${rT} 0 0 1 ${cx + rT} ${cy}"/><path id="arcB" d="M${cx - rB} ${cy}A${rB} ${rB} 0 0 0 ${cx + rB} ${cy}"/></defs>
    <g clip-path="url(#cardclip)"><rect width="1000" height="1397" fill="url(#bstk)"/><rect width="1000" height="1397" fill="url(#lat)" opacity="${B.latK}"/>
    ${B.noise ? `<rect width="1000" height="1397" filter="url(#nz)" opacity="${B.noise}"/>` : ''}<circle cx="${cx}" cy="${cy}" r="460" fill="url(#bglow)"/>${B.under ? B.under(cx, cy) : ''}</g>
    ${(B.frame || []).map(ring).join('')}
    ${B.corner ? corner(66, 66, 1, 1) + corner(934, 66, -1, 1) + corner(66, 1331, 1, -1) + corner(934, 1331, -1, -1) : ''}
    ${dip}<g transform="rotate(180 ${cx} ${cy})">${dip}</g>
    ${B.medal(cx, cy)}
    <text font-family="${MONO}" font-size="36" font-weight="500" fill="${B.txt}" fill-opacity="${B.txtK}" letter-spacing="8" text-anchor="middle"><textPath href="#arcT" xlink:href="#arcT" startOffset="50%">小熊API · 2026</textPath></text>
    <text font-family="${MONO}" font-size="36" font-weight="500" fill="${B.txt}" fill-opacity="${B.txtK}" letter-spacing="8" text-anchor="middle"><textPath href="#arcB" xlink:href="#arcB" startOffset="50%">小熊座 · LB26</textPath></text>
    ${logoG(cx - 140, cy - 140, 280)}`
    return (artCache.back = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1000 1397" width="1000" height="1397">${s}</svg>`)
  }

  return {
    TH,
    R,
    CARDS,
    cardText,
    ORDER,
    LEG,
    TIER,
    serial,
    cardSVG,
    backSVG,
    etchSVG,
    logoSVG,
    pstarTile,
    legendGeo,
    measure,
    UMI,
    UMI_LINES,
    STAR_OF,
    fmt: { nf, bigS, yuan, pct },
    ZH,
    NUM,
    MONO,
    savedRatio,
  }
}

export { logoSVG }
