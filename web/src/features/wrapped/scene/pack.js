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
import { CARD_H, CARD_W, createBuilders } from './builders.js'
import { cutPack, packHTML, UP } from './pack-face.js'
import { zipStored } from './zip.js'

/*
 * The 年度卡包 scene: the pack, the reveal, the constellation and the album,
 * ported from the approved prototype (f1-pack-b.html of 2026-12-29, the B
 * 微光 look, its "app" script). Same motion and timings; what changed:
 * - it lives in `root`, the element React gives it, and leaves with destroy();
 * - the buttons are React's (glass): the scene says which show through
 *   onUi(), and React calls the returned commands;
 * - the reward overlay and the toast are React's too;
 * - the cards are engraved plates (builders.js): a plate has no rarity tiers,
 *   no holographic film and no glitter. The light on it is a glare under the
 *   pointer and a glint that runs along the engraved lines.
 */
/* a card's height over its width */
const RATIO = CARD_H / CARD_W
export function mountPack(root, opts) {
  const L = createBuilders(opts.report),
    R = L.R,
    CARDS = L.CARDS,
    LEG = L.LEG
  const $ = (key) => root.querySelector(`[data-wp="${key}"]`)
  const stage = $('stage')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduced) {
    root.classList.add('rm')
  }
  /* every listener and timer the scene starts, so destroy() can stop them */
  let gone = false
  const offs = []
  const on = (target, type, fn, o) => {
    target.addEventListener(type, fn, o)
    offs.push(() => target.removeEventListener(type, fn, o))
  }
  const loose = new Set()
  const after = (fn, ms) => {
    const id = setTimeout(() => {
      loose.delete(id)
      fn()
    }, ms)
    loose.add(id)
    return id
  }
  /* what React shows: the dock's buttons, 跳过, the name, the focus view's 关闭 */
  const ui = {
    phase: 'pack',
    tear: true,
    next: null,
    keep: false,
    skip: false,
    who: true,
    album: false,
    focus: false,
  }
  const emit = () => opts.onUi({ ...ui })
  const svgURL = (s) =>
    'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s)
  const esc = (s) =>
    String(s).replaceAll(
      /[&<>"]/g,
      (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]
    )

  /* ---------- bitmaps: every face is rasterised once at 2x and reused ---------- */
  const bmp = {},
    rq = []
  let rbusy = false
  /* decode() keeps the SVG decode off the click that asked for it */
  function loadImg(src) {
    const im = new Image()
    im.src = src
    return im.decode().then(() => im)
  }
  /* hand the main thread back between heavy steps (scheduler.yield where it exists) */
  const yieldToMain = () =>
    globalThis.scheduler && 'yield' in globalThis.scheduler
      ? globalThis.scheduler.yield()
      : new Promise((r) => setTimeout(r, 0))
  /* Every card face waits for the card font (opts.fontReady never rejects:
     a font that fails or comes late leaves the system fonts), so that all
     cards have the same type. The pack itself and the page's text do not
     wait: they swap fonts as HTML does. Until then a face is blank, and it
     is painted once the wait is over; nothing shows a card before that. */
  let fontIn = !opts.fontReady
  const BLANK =
    'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='
  const waiting = new Map()
  /* small: [[key, width], ...], smaller bitmaps of the same picture */
  function face(key, build, wpx, small) {
    if (!fontIn) {
      waiting.set(key, [build, wpx, small])
      return BLANK
    }
    if (bmp[key]) {
      return bmp[key]
    }
    const url = svgURL(build())
    if (!rq.some((q) => q.key === key)) {
      rq.push({ key, url, wpx, small })
      pump()
    }
    return url
  }
  /* A canvas at a smaller width, by halves: each half averages four pixels
     into one, so fine grooves turn into an even tone. Drawn small in one
     step, they turn into moire. */
  function shrink(from, w) {
    let cur = from
    const step = (width) => {
      const c = document.createElement('canvas')
      c.width = width
      c.height = Math.round((width * cur.height) / cur.width)
      const g = c.getContext('2d')
      g.imageSmoothingQuality = 'high'
      g.drawImage(cur, 0, 0, c.width, c.height)
      cur = c
    }
    while (cur.width / 2 >= w) {
      step(Math.round(cur.width / 2))
    }
    if (cur.width > w) {
      step(w)
    }
    return cur
  }
  const spent = []
  async function keep(key, canvas) {
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'))
    if (blob && !gone) {
      /* A picture asked for again while it was being made is made twice.
         The first may still be on show, so it is let go with the scene. */
      if (bmp[key]) {
        spent.push(bmp[key])
      }
      bmp[key] = URL.createObjectURL(blob)
      root.querySelectorAll(`img[data-k="${key}"]`).forEach((el) => {
        el.src = bmp[key]
      })
    }
  }
  async function pump() {
    if (rbusy) {
      return
    }
    rbusy = true
    while (rq.length) {
      const q = rq.shift()
      try {
        const im = await loadImg(q.url)
        const c = document.createElement('canvas')
        c.width = Math.round(q.wpx)
        c.height = Math.round(q.wpx * RATIO)
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height)
        await keep(q.key, c)
        for (const [key, w] of q.small || []) {
          await keep(key, shrink(c, w))
        }
      } catch {
        /* keep the SVG */
      }
      await yieldToMain()
      if (gone) {
        return
      }
    }
    rbusy = false
  }
  const DPR = Math.min(3, Math.max(1, window.devicePixelRatio || 1))
  const FW = (() => {
    const stageW = Math.min(480, innerWidth * 0.88, (innerHeight - 234) / RATIO)
    const albumW = albumFit(innerWidth, innerHeight).LW
    return Math.round(Math.min(2048, Math.max(360, stageW, albumW) * DPR))
  })()
  /* A small card gets its own bitmap, shrunk from the large one. TBW: the
     album's small cards and the sheet's; NW: the squares of the nine-picture
     tile. Until it is made, the large one stands in. */
  const TBW = Math.round(
    Math.min(1024, Math.max(200, albumFit(innerWidth, innerHeight).TW) * DPR)
  )
  const NW = Math.round(72 * DPR)
  const fullKey = (i) => 'f' + i,
    thumbKey = (i) => 't' + i,
    nineKey = (i) => 'n' + i
  const fullSrc = (i) =>
    face(fullKey(i), () => L.cardSVG(i), FW, [
      [thumbKey(i), Math.min(TBW, FW)],
      [nineKey(i), Math.min(NW, FW)],
    ])
  const thumbSrc = (i) => bmp[thumbKey(i)] || fullSrc(i)
  /* The nine pictures of the year, in the order of a nine-picture post: the
     cover, the cards with the gold plate in the middle of the three rows of
     three, the closing plate. The album shows these nine and 保存图片 saves
     them. A card is its place among the cards (i); the cover and the closing
     plate have a key. */
  const NINE = [
    { key: 'cover', name: '封面', svg: () => L.coverSVG() },
    ...[0, 1, 2, LEG, 3, 4, 5].map((i) => ({ i })),
    { key: 'end', name: '封底', svg: () => L.endSVG() },
  ]
  const plateOf = (key) => NINE.find((p) => p.svg && p.key === key)
  /* The cover and the closing plate small, as the cards are: one bitmap for
     the album and the sheet's single pictures, a smaller one for the sheet's
     nine-picture tiles. The large one is made when the plate is opened. */
  const plateKey = (p) => `t${p.key}`,
    plateNineKey = (p) => `n${p.key}`,
    plateFullKey = (p) => `f${p.key}`
  const plateSrc = (p) =>
    face(plateKey(p), p.svg, Math.min(TBW, FW), [
      [plateNineKey(p), Math.min(NW, FW)],
    ])
  const plateFullSrc = (p) => face(plateFullKey(p), p.svg, FW)
  /* the gold card's back is gold */
  const backKey = (i) => (CARDS[i].legend ? 'backg' : 'back')
  const backSrc = (i) => face(backKey(i), () => L.backSVG(CARDS[i].legend), FW)
  const fontWait = opts.fontReady
    ? opts.fontReady.then(() => {
        if (gone || fontIn) {
          return
        }
        fontIn = true
        waiting.forEach(([build, wpx, small], key) => {
          const src = face(key, build, wpx, small)
          root.querySelectorAll(`img[data-k="${key}"]`).forEach((el) => {
            el.src = src
          })
        })
        waiting.clear()
        /* a card that went live during the wait gets its glint now */
        if (live) {
          etch(live)
        }
      })
    : Promise.resolve()

  /* ---------- constellation ---------- */
  /* sizes in viewBox units per mode: big = 900 px behind the card (desktop), small = 180 px tall under it (phone), album = the 160 px header index */
  const SKY_R = {
    big: [7, 11, 18, 26],
    small: [3.2, 4.4, 8, 11],
    album: [3.6, 5, 9, 12],
  }
  /* desktop: the dipper is split around the card, the handle (α δ ε) to its left and the bowl (ζ η γ β) to its right,
   every star at least 24 px clear of the card's box; the ε–ζ line runs behind the card. Positions are viewport px. */
  let skyPos = {}
  function bigLayout() {
    const gap = W * 0.53 + 24 + 12,
      top = 64 + 30 /* .53: room for the legend's 1.06 landing pop */
    const k = Math.max(
      2,
      Math.min(
        7.5,
        (SX - gap - 40) / 48,
        (VW - SX - gap - 40) / 37,
        (SY - top) / 43,
        (VH - 90 - SY) / 43
      )
    )
    const pos = {}
    ;['a', 'd', 'e'].forEach((key) => {
      const [x, y] = UP(key)
      pos[key] = [
        Math.round(SX - gap - (48 - x) * k),
        Math.round(SY + (y - 43) * k),
      ]
    })
    ;['z', 'h', 'g', 'b'].forEach((key) => {
      const [x, y] = UP(key)
      pos[key] = [
        Math.round(SX + gap + (x - 63) * k),
        Math.round(SY + (y - 43) * k),
      ]
    })
    return pos
  }
  function skySVG(cls, lit, mode) {
    const [r, ra, h, ha] = SKY_R[mode],
      P = mode === 'big' ? (k) => skyPos[k] : UP
    const vb = mode === 'big' ? `0 0 ${VW} ${VH}` : '-14 -14 128 114'
    const seg = L.UMI_LINES.map(
      ([a, b]) => `M${P(a).join(' ')}L${P(b).join(' ')}`
    )
    const lines =
      `<path class="ln0" vector-effect="non-scaling-stroke" d="${seg.join('')}"/>` +
      seg
        .map(
          (d) =>
            `<path class="ln" pathLength="1" vector-effect="non-scaling-stroke" d="${d}"/>`
        )
        .join('')
    const stars = L.STAR_OF.map((k, i) => {
      const [x, y] = P(k),
        big = k === 'a',
        on = lit ? ' lit' : ''
      return (
        `<circle class="halo${on}" data-i="${i}" cx="${x}" cy="${y}" r="${big ? ha : h}"/><circle class="st${on}" data-i="${i}" cx="${x}" cy="${y}" r="${big ? ra : r}"/>` +
        (mode === 'album'
          ? `<circle class="hit" data-i="${i}" cx="${x}" cy="${y}" r="11"><title>${esc(CARDS[i].name)}</title></circle>`
          : '')
      )
    }).join('')
    return `<svg class="${cls}" viewBox="${vb}" aria-hidden="true">${lines}${stars}</svg>`
  }
  const skyMode = () =>
    innerWidth >= 860 && innerHeight >= 640 ? 'big' : 'small'
  const litSet = new Set()
  let sky = null,
    skyM = '',
    skyDrawn = false
  function buildSky() {
    const m = skyMode(),
      key = m === 'big' ? `big|${W}|${SX}|${SY}|${VW}|${VH}` : m
    if (key === skyM) {
      return
    }
    const on = sky && sky.classList.contains('on')
    skyM = key
    if (m === 'big') {
      skyPos = bigLayout()
    }
    $('skyHost').innerHTML = skySVG('sky ' + m, false, m)
    sky = $('skyHost').firstElementChild
    litSet.forEach((i) =>
      sky
        .querySelectorAll(`[data-i="${i}"]`)
        .forEach((e) => e.classList.add('lit'))
    )
    if (on) {
      sky.classList.add('on')
    }
    if (skyDrawn) {
      sky.classList.add('drawn')
    }
  }
  const lightStar = (i) => {
    litSet.add(i)
    sky
      .querySelectorAll(`[data-i="${i}"]`)
      .forEach((e) => e.classList.add('lit'))
  }
  const drawSky = () => {
    skyDrawn = true
    sky.classList.add('drawn')
  }
  function clearSky() {
    litSet.clear()
    skyDrawn = false
    sky.classList.remove('on', 'drawn')
    sky.querySelectorAll('.lit').forEach((e) => e.classList.remove('lit'))
  }
  function starXY(i) {
    if (skyMode() === 'big') {
      return skyPos[L.STAR_OF[i]]
    }
    const r = sky.getBoundingClientRect(),
      k = r.width / 128,
      [x, y] = UP(L.STAR_OF[i])
    return [r.left + (x + 14) * k, r.top + (y + 14) * k]
  }

  /* ---------- pack ---------- */
  const pack = document.createElement('div')
  pack.className = 'pack in'
  pack.innerHTML = packHTML()
  stage.appendChild(pack)
  const strip = pack.querySelector('.pk-strip'),
    seam = pack.querySelector('.pk-seam')
  if (reduced) {
    pack.classList.remove('in')
  }

  /* ---------- cards ---------- */
  function makeCard(i, solo) {
    const c = CARDS[i],
      el = document.createElement('div')
    el.className = `card r${c.tier}${solo ? ' solo' : ''}${c.legend ? ' legend' : ''}`
    el.dataset.i = i
    el.innerHTML = `<i class="shadow"></i><div class="tilt"><div class="flip">${solo ? '' : `<div class="face back"><img alt="" data-k="${backKey(i)}" src="${backSrc(i)}" draggable="false"><i class="tell"></i></div>`}
    <div class="face front"><img alt="${esc(c.name)}" data-k="${fullKey(i)}" src="${fullSrc(i)}" draggable="false"><i class="shine"></i><i class="glare"></i><i class="sweepband"></i>${c.legend ? '<i class="band"></i>' : ''}</div></div></div>`
    return el
  }
  /* The cover or the closing plate enlarged: a plate with the glare under the
     pointer. It has no back to turn and no engraved glint. */
  function makePlate(p) {
    const el = document.createElement('div')
    el.className = 'card r0 solo'
    el.innerHTML = `<i class="shadow"></i><div class="tilt"><div class="flip"><div class="face front"><img alt="${esc(p.name)}" data-k="${plateFullKey(p)}" src="${plateFullSrc(p)}" draggable="false"><i class="glare"></i></div></div></div>`
    return el
  }
  /* A card is read out, and reached by Tab, only once it is face up and on
     the table: the deck's cards, the legend's too, say nothing before. */
  const sayable = (el) => {
    const on = el.classList.contains('up') && !el.classList.contains('hidden')
    if (on) {
      el.removeAttribute('aria-hidden')
    } else {
      el.setAttribute('aria-hidden', 'true')
    }
    el.tabIndex = on ? 0 : -1
  }
  const watch = new MutationObserver((changes) =>
    changes.forEach((m) => sayable(m.target))
  )
  const els = CARDS.map((_, i) => {
    const el = makeCard(i, false)
    el.classList.add('hidden', 'instant')
    el.setAttribute('role', 'button')
    el.setAttribute('aria-label', L.cardText(i))
    sayable(el)
    watch.observe(el, { attributes: true, attributeFilter: ['class'] })
    el.addEventListener('click', (e) => {
      e.stopPropagation()
      if (phase === 'reveal' && L.ORDER[pos] === i) {
        advance()
      }
    })
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        if (phase === 'reveal') {
          advance()
        }
      }
    })
    stage.appendChild(el)
    return el
  })

  /* ---------- layout ---------- */
  let VW, VH, W, H, SX, SY, PW, PH, SH
  function measure() {
    VW = innerWidth
    VH = innerHeight
    /* desktop keeps 170 px below the card; phone also keeps room for the 180 px constellation under it */
    const avail = VH - 64 - (skyMode() === 'big' ? 170 : 270)
    W = Math.round(Math.min(480, VW * 0.88, avail / RATIO))
    H = Math.round(W * RATIO)
    SY = Math.round(64 + avail / 2)
    SX = VW / 2
    PW = Math.round(Math.min(380, VW * 0.66, (VH - 240) / 1.6))
    PH = Math.round(PW * 1.6)
    SH = Math.round(PH * 0.1)
    const r = root.style
    ;[
      ['--W', W],
      ['--H', H],
      ['--SY', SY],
      ['--PW', PW],
      ['--PH', PH],
      ['--SH', SH],
    ].forEach(([k, v]) => r.setProperty(k, v + 'px'))
    cutPack(pack, PW, PH, SH)
    buildSky()
  }
  function place(el, x, y, s, r, z) {
    s = s == null ? 1 : s
    r = r || 0
    el.style.transform =
      `translate3d(${Math.round(x - W / 2)}px,${Math.round(y - H / 2)}px,0)` +
      (r || s !== 1 ? ` rotate(${r.toFixed(2)}deg) scale(${s.toFixed(4)})` : '')
    if (z != null) {
      el.style.zIndex = z
    }
  }

  /* ---------- live foil: one card at a time ---------- */
  let live = null,
    raf = 0,
    lastMove = 0
  const st = { x: 50, y: 50, tx: 50, ty: 50, gl: 0, tgl: 0 }
  function setLive(el) {
    if (live && live !== el) {
      unlive(live)
    }
    live = el
    if (!el) {
      return
    }
    el.classList.add('live')
    etch(el)
    lastMove = performance.now()
    st.x = st.tx = 50
    st.y = st.ty = 50
    st.gl = st.tgl = 0
  }
  /* The glint's mask: the card's own emblem, made once for a card. It waits for the card fonts as the
     faces do: a mask set in other type would light letters beside the ones the face shows. */
  function etch(el) {
    const shine = el.querySelector('.shine')
    if (fontIn && shine && !shine.style.getPropertyValue('--etch')) {
      shine.style.setProperty(
        '--etch',
        `url("${svgURL(L.etchSVG(+el.dataset.i))}")`
      )
    }
  }
  function unlive(el) {
    el.classList.remove('live', 'idle', 'sweep1')
    const tl = el.querySelector('.tilt')
    if (tl) {
      tl.style.transform = ''
    }
    const fr = el.querySelector('.front')
    if (fr) {
      ;['--px', '--py', '--hyp', '--gl'].forEach((k) =>
        fr.style.removeProperty(k)
      )
    }
    if (live === el) {
      live = null
    }
  }
  function frame() {
    raf = 0
    if (!live || reduced) {
      return
    }
    st.x += (st.tx - st.x) * 0.14
    st.y += (st.ty - st.y) * 0.14
    st.gl += (st.tgl - st.gl) * 0.14
    const fr = live.querySelector('.front'),
      tl = live.querySelector('.tilt')
    fr.style.setProperty('--px', st.x.toFixed(2) + '%')
    fr.style.setProperty('--py', st.y.toFixed(2) + '%')
    fr.style.setProperty(
      '--hyp',
      Math.min(1, Math.hypot(st.x - 50, st.y - 50) / 50).toFixed(3)
    )
    fr.style.setProperty('--gl', st.gl.toFixed(3))
    tl.style.transform = `rotateX(${((50 - st.y) * 0.16).toFixed(2)}deg) rotateY(${((st.x - 50) * 0.16).toFixed(2)}deg)`
    if (
      Math.abs(st.tx - st.x) +
        Math.abs(st.ty - st.y) +
        Math.abs(st.tgl - st.gl) >
      0.05
    ) {
      raf = requestAnimationFrame(frame)
    }
  }
  const kick = () => {
    if (!raf) {
      raf = requestAnimationFrame(frame)
    }
  }
  on(
    window,
    'pointermove',
    (e) => {
      if (!live || reduced) {
        return
      }
      const r = live.getBoundingClientRect()
      const inside =
        e.clientX >= r.left &&
        e.clientX <= r.right &&
        e.clientY >= r.top &&
        e.clientY <= r.bottom
      if (inside) {
        lastMove = performance.now()
        live.classList.remove('idle', 'sweep1')
        st.tx = Math.max(
          0,
          Math.min(100, ((e.clientX - r.left) / r.width) * 100)
        )
        st.ty = Math.max(
          0,
          Math.min(100, ((e.clientY - r.top) / r.height) * 100)
        )
        st.tgl = 1
      } else {
        st.tx = 50
        st.ty = 50
        st.tgl = 0
      }
      kick()
    },
    { passive: true }
  )
  const idleTimer = setInterval(() => {
    if (
      !live ||
      reduced ||
      live.classList.contains('idle') ||
      live.classList.contains('sweep1')
    ) {
      return
    }
    if (performance.now() - lastMove > 1200) {
      st.tx = 50
      st.ty = 50
      st.tgl = 0
      kick()
      live.classList.add('idle')
    }
  }, 300)

  /* ---------- timers ---------- */
  const timers = []
  const later = (fn, ms) => {
    const id = setTimeout(fn, ms)
    timers.push(id)
    return id
  }
  const clearTimers = () => {
    while (timers.length) {
      clearTimeout(timers.pop())
    }
  }
  /* the prototype's buttons by id, now flags for React */
  const FLAG = { tearBtn: 'tear', keepBtn: 'keep', skipBtn: 'skip', who: 'who' }
  const setFlag = (id, v) => {
    if (id === 'nextBtn') {
      ui.next = v ? ui.next || '翻开' : null
    } else if (id === 'saveBtn' || id === 'againBtn' || id === 'rewardSlot') {
      ui.album = v
    } else {
      ui[FLAG[id]] = v
    }
  }
  const show = (...ids) => {
    ids.forEach((id) => setFlag(id, true))
    emit()
  }
  const hide = (...ids) => {
    ids.forEach((id) => setFlag(id, false))
    emit()
  }
  const nextLabel = (tx) => {
    ui.next = tx
    emit()
  }

  /* ---------- tear ---------- */
  let phase = 'pack',
    tearing = false,
    sx = 0,
    prog = 0
  on(strip, 'pointerdown', (e) => {
    if (phase !== 'pack') {
      return
    }
    tearing = true
    sx = e.clientX
    strip.setPointerCapture(e.pointerId)
    strip.classList.add('dragging')
  })
  on(strip, 'pointermove', (e) => {
    if (!tearing) {
      return
    }
    prog = Math.max(0, Math.min(1, (e.clientX - sx) / (PW * 0.75)))
    seam.style.setProperty('--p', prog)
    strip.style.transform = `rotate(${(-prog * 5).toFixed(2)}deg) translateY(${(-prog * 4).toFixed(1)}px)`
    if (prog >= 1) {
      tearing = false
      tear()
    }
  })
  const endTear = () => {
    if (!tearing) {
      return
    }
    tearing = false
    strip.classList.remove('dragging')
    if (prog > 0.55) {
      tear()
    } else {
      strip.style.transform = ''
      seam.style.setProperty('--p', 0)
    }
  }
  on(strip, 'pointerup', endTear)
  on(strip, 'pointercancel', endTear)
  function tearButton() {
    if (phase !== 'pack') {
      return
    }
    if (reduced) {
      return tear()
    }
    const t0 = performance.now()
    const run = (tm) => {
      if (gone) {
        return
      }
      const p = Math.min(1, (tm - t0) / 520)
      seam.style.setProperty('--p', 1 - (1 - p) ** 3)
      if (p < 1) {
        requestAnimationFrame(run)
      } else {
        tear()
      }
    }
    requestAnimationFrame(run)
  }
  function scraps() {
    for (let k = 0; k < 14; k++) {
      const s = document.createElement('i')
      s.className = 'scrap'
      const q = s.style
      q.setProperty('--x', (8 + Math.random() * 84).toFixed(1) + '%')
      q.setProperty('--s', (6 + Math.random() * 8).toFixed(1) + 'px')
      q.setProperty(
        '--dx',
        ((Math.random() - 0.35) * PW * 0.9).toFixed(0) + 'px'
      )
      q.setProperty('--dy', (-(50 + Math.random() * 140)).toFixed(0) + 'px')
      q.setProperty('--r', ((Math.random() - 0.5) * 620).toFixed(0) + 'deg')
      q.setProperty('--t', (800 + Math.random() * 600).toFixed(0) + 'ms')
      pack.querySelector('.pk-float').appendChild(s)
      after(() => s.remove(), 1600)
    }
  }
  let pos = 0,
    busy = false,
    skipping = false
  const up = new Set()
  let tearQueued = false
  function tear() {
    if (phase !== 'pack') {
      return
    }
    // the cards come out with their faces painted: a tear before the font
    // is settled waits for it (at most the font's patience)
    if (!fontIn) {
      if (!tearQueued) {
        tearQueued = true
        void fontWait.then(() => {
          tearQueued = false
          if (!gone) {
            tear()
          }
        })
      }
      return
    }
    phase = 'opening'
    ui.phase = phase
    hide('tearBtn')
    try {
      if (navigator.vibrate) {
        navigator.vibrate(10)
      }
    } catch {
      /* no haptics */
    }
    const s0 = (PW * 0.86) / W
    if (reduced) {
      pack.classList.add('fade')
      els.forEach((el) => el.classList.add('instant'))
      stackPlace()
      els.forEach((el) => el.classList.remove('hidden'))
      requestAnimationFrame(() =>
        els.forEach((el) => el.classList.remove('instant'))
      )
      later(startReveal, 220)
      return
    }
    strip.classList.remove('dragging')
    strip.style.transform = ''
    strip.classList.add('fly')
    pack.classList.remove('in')
    pack.classList.add('open')
    scraps()
    els.forEach((el, i) => {
      el.classList.add('instant')
      place(el, SX, SY + PH * 0.1, s0, 0, 4 + i)
    })
    later(() => {
      els.forEach((el) => el.classList.remove('instant', 'hidden'))
      requestAnimationFrame(() =>
        L.ORDER.forEach((ci, d) =>
          place(
            els[ci],
            SX + (3 - d) * 2,
            SY - PH * 0.42,
            s0,
            (3 - d) * 0.8,
            4 + (7 - d)
          )
        )
      )
    }, 250)
    later(() => pack.classList.add('drop'), 700)
    later(stackPlace, 900)
    later(startReveal, 1460)
  }
  function stackPlace() {
    L.ORDER.forEach((ci, k) => {
      if (k < pos) {
        return
      }
      const d = Math.min(3, k - pos)
      place(els[ci], SX + d * 1.5, SY + d * 3, 1, d * 0.5, 40 - (k - pos))
    })
  }

  /* ---------- reveal ---------- */
  function startReveal() {
    phase = 'reveal'
    ui.phase = phase
    pos = 0
    busy = false
    sky.classList.add('on')
    show('nextBtn', 'skipBtn')
    hide('who')
    becomeTop(L.ORDER[0])
  }
  function becomeTop(i) {
    const el = els[i]
    nextLabel('翻开')
    if (CARDS[i].legend) {
      legendTell()
    }
  }
  function advance() {
    if (phase !== 'reveal' || busy) {
      return
    }
    const i = L.ORDER[pos]
    if (!up.has(i)) {
      if (CARDS[i].legend) {
        revealLegend()
      } else {
        reveal(i)
      }
    } else if (!CARDS[i].legend) {
      send(i)
    }
  }
  function reveal(i) {
    const el = els[i]
    busy = true
    up.add(i)
    el.classList.add('up')
    nextLabel('下一张')
    later(
      () => {
        setLive(el)
        busy = false
      },
      reduced ? 200 : 560
    )
  }
  /* the card flies into its own star (by collector number) and lights it */
  function send(i, instant) {
    const el = els[i]
    unlive(el)
    if (instant || reduced) {
      el.classList.add('hidden')
      lightStar(i)
    } else {
      const [x, y] = starXY(i)
      el.classList.add('leaving')
      place(el, x, y, 0.06, 0, 60)
      later(() => el.classList.add('hidden'), 600)
      later(() => lightStar(i), 420)
    }
    pos++
    if (pos < L.ORDER.length) {
      stackPlace()
      becomeTop(L.ORDER[pos])
    }
  }
  function legendTell() {
    const el = els[LEG]
    busy = true
    $('warm').classList.add('half')
    el.style.zIndex = 45
    el.classList.add('tell-gold')
    later(
      () => {
        busy = false
        if (skipping) {
          revealLegend()
        }
      },
      reduced ? 200 : 900
    )
  }
  function sparks() {
    for (let k = 0; k < 16; k++) {
      const s = document.createElement('i')
      s.className = 'spark'
      const a = (k / 16) * Math.PI * 2 + Math.random() * 0.3,
        r0 = W * 0.45,
        r1 = W * (0.75 + Math.random() * 0.45)
      const q = s.style
      q.setProperty('--x0', (SX + Math.cos(a) * r0).toFixed(0) + 'px')
      q.setProperty('--y0', (SY + Math.sin(a) * r0 * 1.3).toFixed(0) + 'px')
      q.setProperty('--x1', (SX + Math.cos(a) * r1).toFixed(0) + 'px')
      q.setProperty('--y1', (SY + Math.sin(a) * r1 * 1.3).toFixed(0) + 'px')
      q.setProperty('--t', (700 + Math.random() * 500).toFixed(0) + 'ms')
      stage.appendChild(s)
      after(() => s.remove(), 1400)
    }
  }
  function revealLegend() {
    const el = els[LEG]
    if (up.has(LEG) || busy) {
      return
    }
    busy = true
    up.add(LEG)
    hide('nextBtn', 'skipBtn')
    const land = () => {
      lightStar(LEG)
      drawSky()
      $('warm').classList.add('on')
    }
    if (reduced) {
      el.classList.add('up')
      el.classList.remove('tell-gold')
      later(() => {
        setLive(el)
        land()
        busy = false
        show('keepBtn')
      }, 220)
      return
    }
    el.classList.add('dip')
    later(() => {
      el.classList.remove('dip')
      el.classList.add('slow', 'up')
    }, 120)
    later(() => {
      el.classList.add('banding')
      const g = $('gflash')
      g.classList.remove('go')
      void g.offsetWidth
      g.classList.add('go')
    }, 120 + 550)
    later(() => {
      el.classList.remove('slow', 'tell-gold', 'banding')
      setLive(el)
      el.classList.add('sweep1', 'pop')
      $('bloom').classList.add('on')
      sparks()
      land()
      busy = false
      show('keepBtn')
    }, 120 + 1100)
    later(
      () => {
        el.classList.remove('pop')
        el.classList.add('shake')
      },
      120 + 1100 + 700
    )
    later(() => el.classList.remove('shake', 'sweep1'), 120 + 1100 + 1600)
  }
  function skip() {
    if (phase !== 'reveal') {
      return
    }
    if (up.has(LEG) || skipping) {
      toAlbum()
      return
    }
    const wasTop = L.ORDER[pos] === LEG
    skipping = true
    clearTimers()
    busy = false
    while (pos < L.ORDER.length && L.ORDER[pos] !== LEG) {
      const i = L.ORDER[pos]
      up.add(i)
      els[i].classList.add('up')
      send(i, true)
    }
    if (wasTop) {
      revealLegend()
    }
  }
  on(window, 'keydown', (e) => {
    if (e.key === 'Escape') {
      if (rwOpen) {
        opts.closeReward()
      } else if (focusOn) {
        closeFocus()
      }
      return
    }
    if (
      phase === 'reveal' &&
      (e.key === 'ArrowRight' || e.key === ' ') &&
      document.activeElement === document.body
    ) {
      e.preventDefault()
      advance()
    }
  })

  /* ---------- album ---------- */
  const album = $('album'),
    focusEl = $('focus')
  let albumLegend = null,
    focusOn = false
  const albumGeom = () => albumFit(VW, VH)
  /* desktop album (legend left, 4 x 2 grid right: the cover, six cards, the closing plate) from 900 px wide,
   scaled to fit the height above the bottom bar. Below 860 px tall the header is compact (matches the CSS
   media query). Thumbnails stay >= 150 px so their text stays >= 12 px, except in a window too narrow
   for four of them beside the legend. */
  function albumFit(vw, vh) {
    if (vw >= 900) {
      const compact = vh < 860,
        top = compact ? 76 + 107 + 16 : 88 + 143 + 20,
        bot = compact ? 108 : 130,
        AH = vh - top - bot
      const cols = 4,
        TG = 20
      let LW = Math.floor(AH / RATIO),
        TW = Math.floor((AH - TG) / 2 / RATIO)
      const room = vw - 48 - 48 - (cols - 1) * TG
      if (LW + cols * TW > room) {
        const k = room / (LW + cols * TW)
        LW = Math.floor(LW * k)
        TW = Math.floor(TW * k)
      }
      TW = Math.max(Math.min(150, Math.floor((room - 220) / cols)), TW)
      LW = Math.max(220, Math.min(LW, room - cols * TW))
      return {
        stack: false,
        LW,
        TW,
        cols,
        TG,
        AW: LW + 48 + cols * TW + (cols - 1) * TG,
      }
    }
    const LW2 = Math.round(Math.min(260, vw * 0.62)),
      TG = 14,
      TW2 = Math.floor((Math.min(vw - 48, 520) - TG) / 2)
    return {
      stack: true,
      LW: LW2,
      TW: TW2,
      cols: 2,
      TG,
      AW: Math.max(LW2, 2 * TW2 + TG),
    }
  }
  function layoutAlbum() {
    const g = albumGeom(),
      s = album.style
    s.setProperty('--LW', g.LW + 'px')
    s.setProperty('--TW', g.TW + 'px')
    s.setProperty('--cols', g.cols)
    s.setProperty('--TGa', g.TG + 'px')
    s.setProperty('--AW', g.AW + 'px')
    const body = album.querySelector('.alb-body')
    if (body) {
      body.classList.toggle('stack', g.stack)
    }
  }
  function buildAlbum() {
    /* beside the gold plate, the other eight of the nine in their order */
    const thumbs = NINE.filter((p) => p.i !== LEG)
      .map((p, k) => {
        const rise = `class="thumb rise" style="--d:${200 + k * 60}ms"`
        return p.svg
          ? `<button ${rise} data-p="${p.key}" aria-label="${esc(L.plateText(p.key))}"><img alt="" data-k="${plateKey(p)}" src="${plateSrc(p)}"><i class="tsweep"></i></button>`
          : `<button ${rise} data-i="${p.i}" aria-label="${esc(L.cardText(p.i))}"><img alt="" data-k="${thumbKey(p.i)}" src="${thumbSrc(p.i)}"><i class="tsweep"></i></button>`
      })
      .join('')
    album.innerHTML = `<div class="alb-wrap"><div class="alb-head rise"><div class="alb-ttl"><h1>2026 年度卡包</h1></div>${skySVG('alb-sky', true, 'album')}</div>
    <div class="alb-body"><div class="alb-legend rise" style="--d:80ms"></div><div class="alb-thumbs">${thumbs}</div></div></div>`
    albumLegend = makeCard(LEG, true)
    albumLegend.classList.add('inflow')
    album.querySelector('.alb-legend').appendChild(albumLegend)
    album
      .querySelectorAll('.thumb')
      .forEach((b) =>
        b.addEventListener('click', () =>
          openFocus(b.dataset.p || +b.dataset.i)
        )
      )
    // the legend is a button too, for the keyboard and for screen readers
    albumLegend.setAttribute('role', 'button')
    albumLegend.setAttribute('aria-label', L.cardText(LEG))
    albumLegend.tabIndex = 0
    albumLegend.addEventListener('click', () => openFocus(LEG))
    albumLegend.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        openFocus(LEG)
      }
    })
    /* the header constellation indexes the cards: hover or tap a star to lift its card */
    const target = (i) =>
      i === LEG
        ? album.querySelector('.alb-legend')
        : album.querySelector(`.thumb[data-i="${i}"]`)
    const lift = (i, on) => {
      const el = target(i)
      if (el) {
        el.classList.toggle('lift', on)
      }
      album
        .querySelectorAll(`.alb-sky .st[data-i="${i}"]`)
        .forEach((e) => e.classList.toggle('hot', on))
    }
    album.querySelectorAll('.alb-sky .hit').forEach((h) => {
      const i = +h.dataset.i
      h.addEventListener('pointerenter', () => lift(i, true))
      h.addEventListener('pointerleave', () => lift(i, false))
      h.addEventListener('click', () => {
        const el = target(i)
        lift(i, true)
        if (el && el.scrollIntoView) {
          el.scrollIntoView({
            block: 'nearest',
            behavior: reduced ? 'auto' : 'smooth',
          })
        }
        after(() => lift(i, false), 1400)
      })
    })
    layoutAlbum()
  }
  function toAlbum() {
    if (phase === 'album') {
      return
    }
    clearTimers()
    busy = false
    phase = 'album'
    ui.phase = phase
    if (live) {
      unlive(live)
    }
    hide('nextBtn', 'keepBtn', 'skipBtn')
    show('who')
    $('warm').classList.remove('on', 'half')
    $('bloom').classList.remove('on')
    els.forEach((el) => {
      el.classList.add('hidden')
      el.classList.remove('tell-gold')
    })
    sky.classList.remove('on')
    pack.classList.add('gone')
    root.classList.add('album-mode')
    buildAlbum()
    requestAnimationFrame(() =>
      requestAnimationFrame(() => album.classList.add('on'))
    )
    setLive(albumLegend)
    later(() => show('saveBtn', 'againBtn'), reduced ? 0 : 900)
  }
  /* the reward overlay is React's: while it is open the album's legend rests */
  let rwOpen = false
  function setRewardOpen(open) {
    if (open === rwOpen) {
      return
    }
    rwOpen = open
    if (open) {
      if (focusOn) {
        closeFocus()
      }
      if (live) {
        unlive(live)
      }
    } else if (phase === 'album' && albumLegend) {
      setLive(albumLegend)
    }
  }
  /* the enlarged card as large as the window lets it be; set again when the window changes */
  function sizeFocus(el) {
    const fw = Math.round(Math.min(440, VW * 0.88, (VH - 120) / RATIO))
    el.style.width = fw + 'px'
    el.style.height = Math.round(fw * RATIO) + 'px'
  }
  // The enlarged card is modal: the album behind it is inert, the focus
  // moves onto the card (read out as its text) and back where it came from.
  // i is a card's place, or 'cover' or 'end' for the two plates.
  let focusFrom = null
  let focusI = null
  function openFocus(i) {
    if (focusOn) {
      return
    }
    focusOn = true
    focusI = i
    ui.focus = true
    emit()
    focusFrom = document.activeElement
    const plate = plateOf(i)
    const el = plate ? makePlate(plate) : makeCard(i, true)
    el.classList.add('inflow')
    sizeFocus(el)
    el.setAttribute('role', 'img')
    el.setAttribute('aria-label', plate ? L.plateText(i) : L.cardText(i))
    el.tabIndex = -1
    focusEl.innerHTML = ''
    focusEl.appendChild(el)
    focusEl.setAttribute('role', 'dialog')
    focusEl.setAttribute('aria-modal', 'true')
    focusEl.setAttribute('aria-label', plate ? plate.name : CARDS[i].name)
    el.addEventListener('click', (e) => e.stopPropagation())
    focusEl.classList.add('on')
    album.inert = true
    el.focus({ preventScroll: true })
    setLive(el)
  }
  function closeFocus() {
    if (!focusOn) {
      return
    }
    focusOn = false
    ui.focus = false
    emit()
    const el = focusEl.querySelector('.card')
    if (el) {
      unlive(el)
    }
    focusEl.classList.remove('on')
    focusEl.removeAttribute('role')
    focusEl.removeAttribute('aria-modal')
    focusEl.removeAttribute('aria-label')
    album.inert = false
    if (focusFrom && focusFrom.isConnected) {
      focusFrom.focus({ preventScroll: true })
    }
    focusFrom = null
    after(() => {
      if (!focusOn) {
        focusEl.innerHTML = ''
      }
    }, 320)
    if (albumLegend) {
      setLive(albumLegend)
    }
  }
  on(focusEl, 'click', closeFocus)

  /* ---------- replay ---------- */
  function again() {
    clearTimers()
    if (live) {
      unlive(live)
    }
    closeFocus()
    phase = 'pack'
    ui.phase = phase
    pos = 0
    busy = false
    skipping = false
    up.clear()
    album.classList.remove('on')
    root.classList.remove('album-mode')
    after(() => {
      if (phase === 'pack') {
        album.innerHTML = ''
      }
    }, 520)
    hide('saveBtn', 'againBtn', 'rewardSlot')
    clearSky()
    measure()
    els.forEach((el) => {
      el.className = el.className
        .replaceAll(
          /\b(up|live|idle|sweep1|tell-gold|leaving|banding|slow|dip|pop|shake)\b/g,
          ''
        )
        .trim()
      el.classList.add('hidden', 'instant')
      el.style.zIndex = ''
    })
    requestAnimationFrame(() =>
      els.forEach((el) => el.classList.remove('instant'))
    )
    pack.classList.remove('drop', 'open', 'fade', 'gone')
    void pack.offsetWidth
    if (!reduced) {
      pack.classList.add('in')
    }
    strip.classList.remove('fly')
    strip.style.transform = ''
    seam.style.setProperty('--p', 0)
    prog = 0
    show('tearBtn')
  }

  /* ---------- saved pictures: the plates themselves, from the same SVG ---------- */
  /* JPEG at this quality is about a tenth of the PNG's size, and a plate has no transparency to keep */
  const JPEG = 0.92
  const toJpeg = (c) => new Promise((r) => c.toBlob(r, 'image/jpeg', JPEG))
  const sheet = (w, h) => {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    return c
  }
  /* A picture is made once. One that could not be made may be tried again. */
  const drawn = new Map()
  function once(key, make) {
    if (!drawn.has(key)) {
      const made = make()
      drawn.set(key, made)
      made
        .then((blob) => blob || drawn.delete(key))
        .catch(() => drawn.delete(key))
    }
    return drawn.get(key)
  }
  const jpeg = (key, svg, w, h) =>
    once(key, async () => {
      const im = await loadImg(svgURL(svg()))
      const c = sheet(w, h)
      c.getContext('2d').drawImage(im, 0, 0, w, h)
      return toJpeg(c)
    })
  const file = (what, type = 'jpg') => `小熊API-2026-${what}-${R.name}.${type}`
  const cardPic = (i) => ({
    name: CARDS[i].name,
    file: file(CARDS[i].name),
    blob: () => jpeg('c' + i, () => L.cardSVG(i), CARD_W, CARD_H),
  })
  /* twice the drawing's size: seven plates share it, and a small plate still reads when the picture is opened */
  const posterPic = () => ({
    name: '全套合图',
    file: file('全套合图'),
    blob: () => jpeg('poster', () => L.posterSVG(), CARD_W * 2, CARD_W * 2),
  })
  /* the cover or the closing plate alone */
  const platePic = (p) => ({
    name: p.name,
    file: file(p.name),
    blob: () => jpeg(p.key, p.svg, CARD_W, CARD_H),
  })
  const ninePics = () =>
    NINE.map((p, k) => {
      const one = p.svg ? platePic(p) : cardPic(p.i)
      return { ...one, file: file(`九宫格${k + 1}-${one.name}`) }
    })
  /* The nine whole plates on one picture, three by three in the order of
     the post, on the black of 全套合图. A plate is two thirds of its saved
     size: nine of them make a picture as heavy as four single ones. */
  const GRID = { w: 720, h: 960, gap: 16, pad: 40 }
  const gridPic = () => ({
    name: '九宫格合图',
    file: file('九宫格合图'),
    blob: () =>
      once('grid', async () => {
        const { w, h, gap, pad } = GRID
        const c = sheet(pad * 2 + w * 3 + gap * 2, pad * 2 + h * 3 + gap * 2)
        const g = c.getContext('2d')
        g.fillStyle = '#0B0B0D'
        g.fillRect(0, 0, c.width, c.height)
        for (const [k, p] of NINE.entries()) {
          const svg = p.svg ? p.svg() : L.cardSVG(p.i)
          const im = await loadImg(svgURL(svg))
          const x = pad + (k % 3) * (w + gap)
          const y = pad + Math.floor(k / 3) * (h + gap)
          g.drawImage(im, x, y, w, h)
          await yieldToMain()
          /* the page was left: the other plates and the large JPEG are not made for nobody */
          if (gone) {
            return null
          }
        }
        return toJpeg(c)
      }),
  })
  /* What a target of 保存图片 is made of: card i, the cover ('cover') or the
     closing plate ('end') alone, the nine of a post ('nine'), the nine on
     one picture ('grid'), or the picture of all seven. Each with its name,
     its file name and its JPEG. */
  function picturesOf(target) {
    if (target === 'nine') {
      return ninePics()
    }
    if (target === 'grid') {
      return [gridPic()]
    }
    const plate = plateOf(target)
    if (plate) {
      return [platePic(plate)]
    }
    return Number.isInteger(target) && CARDS[target]
      ? [cardPic(target)]
      : [posterPic()]
  }
  async function blobsOf(target) {
    await fontWait
    const pics = picturesOf(target)
    const blobs = []
    for (const pic of pics) {
      const blob = await pic.blob()
      if (!blob) {
        return null
      }
      blobs.push(blob)
      await yieldToMain()
    }
    return pics.map((pic, k) => ({ ...pic, blob: blobs[k] }))
  }
  /* What 保存图片 offers one by one: the nine of a post in their order, so
     that each stands where the nine-picture tile shows it. target is what
     save() takes: a card's place, 'cover' or 'end'. key goes on the <img> as
     data-k: a face asked for before the fonts are in is blank, and the scene
     fills such pictures in by that key. */
  const faces = () =>
    NINE.map((p) =>
      p.svg
        ? { target: p.key, name: p.name, src: plateSrc(p), key: plateKey(p) }
        : {
            target: p.i,
            name: CARDS[p.i].name,
            src: thumbSrc(p.i),
            key: thumbKey(p.i),
          }
    )
  /* The nine of a post as small pictures, in their order */
  const nineFaces = () =>
    NINE.map((p) =>
      p.svg
        ? {
            name: p.name,
            src: bmp[plateNineKey(p)] || plateSrc(p),
            key: plateNineKey(p),
          }
        : {
            name: CARDS[p.i].name,
            src: bmp[nineKey(p.i)] || fullSrc(p.i),
            key: nineKey(p.i),
          }
    )
  /* The picture of all seven as an object URL to show small, or null when
     it could not be drawn. Saving it uses the same picture. */
  let posterURL = null
  async function poster() {
    try {
      const got = await blobsOf()
      if (got && !posterURL && !gone) {
        posterURL = URL.createObjectURL(got[0].blob)
      }
      return posterURL
    } catch {
      return null
    }
  }
  /* 保存图片 on a computer: resolves true once the target's file is handed
     to the browser, false when a picture could not be drawn or the scene is
     gone. One picture is its JPEG; the nine of a post go as one ZIP, because
     a browser may refuse a run of downloads and tells the page nothing. */
  async function save(target) {
    try {
      const pics = await blobsOf(target)
      if (!pics || gone) {
        return false
      }
      let out = pics[0]
      if (pics.length > 1) {
        const blob = await zipStored(
          pics.map((pic) => ({ name: pic.file, blob: pic.blob }))
        )
        if (gone) {
          return false
        }
        out = { blob, file: file('九宫格', 'zip') }
      }
      const a = document.createElement('a')
      a.href = URL.createObjectURL(out.blob)
      a.download = out.file
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      return true
    } catch {
      return false
    }
  }
  /* 保存图片 on a phone: the same pictures as data URLs, to show full size
     and press long. In-app browsers (WeChat) take no download, and their
     long press saves a data URL where it may refuse a blob one. */
  async function showPictures(target) {
    try {
      const pics = await blobsOf(target)
      if (!pics || gone) {
        return null
      }
      return await Promise.all(
        pics.map(
          (pic) =>
            new Promise((resolve, reject) => {
              const reader = new FileReader()
              reader.addEventListener('load', () =>
                resolve({ name: pic.name, src: reader.result })
              )
              reader.addEventListener('error', reject)
              reader.readAsDataURL(pic.blob)
            })
        )
      )
    } catch {
      return null
    }
  }

  /* ---------- go ---------- */
  let rz = 0
  on(window, 'resize', () => {
    cancelAnimationFrame(rz)
    rz = requestAnimationFrame(() => {
      els.forEach((e) => e.classList.add('instant'))
      measure()
      if (phase === 'reveal' || phase === 'opening') {
        stackPlace()
      }
      if (phase === 'album') {
        layoutAlbum()
      }
      const open = focusOn && focusEl.querySelector('.card')
      if (open) {
        sizeFocus(open)
      }
      requestAnimationFrame(() =>
        els.forEach((e) => e.classList.remove('instant'))
      )
    })
  })
  measure()
  els.forEach((el) => place(el, SX, SY, 1, 0, 4))
  requestAnimationFrame(() =>
    els.forEach((el) => el.classList.remove('instant'))
  )
  // an account that has picked its reward has opened the pack before: it
  // comes back to the album, as the prototype's claimed state did
  if (opts.start === 'album') {
    hide('tearBtn')
    toAlbum()
  }
  emit()

  function destroy() {
    gone = true
    watch.disconnect()
    clearTimers()
    loose.forEach(clearTimeout)
    loose.clear()
    clearInterval(idleTimer)
    cancelAnimationFrame(raf)
    cancelAnimationFrame(rz)
    offs.forEach((off) => off())
    ;[...Object.values(bmp), ...spent].forEach((u) => URL.revokeObjectURL(u))
    if (posterURL) {
      URL.revokeObjectURL(posterURL)
    }
    pack.remove()
    els.forEach((el) => el.remove())
    stage.querySelectorAll('.spark').forEach((el) => el.remove())
    album.innerHTML = ''
    focusEl.innerHTML = ''
    $('skyHost').innerHTML = ''
    root.classList.remove('rm', 'album-mode')
  }
  return {
    tear: tearButton,
    advance,
    keep: toAlbum,
    skip,
    again,
    save,
    show: showPictures,
    focused: () => (focusOn ? focusI : null),
    faces,
    nineFaces,
    poster,
    closeFocus,
    setRewardOpen,
    destroy,
  }
}
