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
import { createBuilders } from './builders.js'
import { cutPack, packHTML, UP } from './pack-face.js'

/*
 * The 年度卡包 scene: the pack, the reveal, the constellation and the album,
 * ported from the approved prototype (f1-pack-b.html of 2026-12-29, the B
 * 微光 look, its "app" script). Same motion and timings; what changed:
 * - it lives in `root`, the element React gives it, and leaves with destroy();
 * - the buttons are React's (glass): the scene says which show through
 *   onUi(), and React calls the returned commands;
 * - the reward overlay and the toast are React's too.
 */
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
  const ETCH = svgURL(L.etchSVG())
  root.style.setProperty('--pstar', `url("${svgURL(L.pstarTile())}")`)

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
  function face(key, build, wpx) {
    if (!fontIn) {
      waiting.set(key, [build, wpx])
      return BLANK
    }
    if (bmp[key]) {
      return bmp[key]
    }
    const url = svgURL(build())
    if (!rq.some((q) => q.key === key)) {
      rq.push({ key, url, wpx })
      pump()
    }
    return url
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
        c.height = Math.round(q.wpx * 1.397)
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height)
        const blob = await new Promise((r) => c.toBlob(r, 'image/png'))
        if (blob) {
          bmp[q.key] = URL.createObjectURL(blob)
          root.querySelectorAll(`img[data-k="${q.key}"]`).forEach((el) => {
            el.src = bmp[q.key]
          })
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
    const stageW = Math.min(480, innerWidth * 0.88, (innerHeight - 234) / 1.397)
    const albumW = albumFit(innerWidth, innerHeight).LW
    return Math.round(Math.min(2048, Math.max(360, stageW, albumW) * DPR))
  })()
  const TBW = Math.round(
    Math.min(1024, Math.max(200, albumFit(innerWidth, innerHeight).TW) * DPR)
  )
  const fullKey = (i) => 'f' + i,
    thumbKey = (i) => 't' + i
  const fullSrc = (i) => face(fullKey(i), () => L.cardSVG(i, 'full'), FW)
  const thumbSrc = (i) =>
    face(thumbKey(i), () => L.cardSVG(i, 'thumb', { frozen: true }), TBW)
  const backSrc = () => face('back', () => L.backSVG(), FW)
  const fontWait = opts.fontReady
    ? opts.fontReady.then(() => {
        if (gone || fontIn) {
          return
        }
        fontIn = true
        waiting.forEach(([build, wpx], key) => {
          const src = face(key, build, wpx)
          root.querySelectorAll(`img[data-k="${key}"]`).forEach((el) => {
            el.src = src
          })
        })
        waiting.clear()
      })
    : Promise.resolve()

  /* glitter texture, rendered once, half density */
  ;(function glitter() {
    try {
      const c = document.createElement('canvas')
      c.width = c.height = 160
      const g = c.getContext('2d')
      let a = 12345
      const r = () => (a = (a * 1103515245 + 12345) >>> 0) / 4294967296
      for (let i = 0; i < 120; i++) {
        const s = r() < 0.15 ? 2 : 1
        const G2 = L.TH.glitter
        g.fillStyle = `rgba(${G2[0]},${Math.round(G2[1] + r() * G2[2])},${Math.round(G2[3] + r() * G2[4])},${(0.35 + r() * 0.65).toFixed(2)})`
        g.fillRect(Math.floor(r() * 160), Math.floor(r() * 160), s, s)
      }
      root.style.setProperty('--glitter', `url("${c.toDataURL('image/png')}")`)
    } catch {
      /* no glitter */
    }
  })()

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
  function makeCard(i, solo, liveSVG) {
    const c = CARDS[i],
      el = document.createElement('div')
    el.className = `card r${c.tier}${solo ? ' solo' : ''}${c.legend ? ' legend' : ''}`
    el.innerHTML = `<i class="shadow"></i><div class="tilt"><div class="flip">${solo ? '' : `<div class="face back"><img alt="" data-k="back" src="${backSrc()}" draggable="false"><i class="tell"></i></div>`}
    <div class="face front"><img alt="${esc(c.name)}"${liveSVG && fontIn ? ` src="${svgURL(L.cardSVG(i, 'full'))}"` : ` data-k="${fullKey(i)}" src="${fullSrc(i)}"`} draggable="false">${!solo && !c.legend ? '<i class="wipe"></i>' : ''}<i class="shine"></i>${c.tier === 1 ? '<i class="holo-idle"><b></b></i>' : ''}${c.legend ? '<i class="glit"></i>' : ''}<i class="glare"></i><i class="sweepband"></i>${c.legend ? `<i class="band"></i><span class="stamp">${L.serial}</span>` : ''}</div></div></div>`
    if (c.legend) {
      el.querySelector('.shine').style.setProperty('--etch', `url("${ETCH}")`)
    }
    if (solo && c.legend) {
      el.classList.add('stamped')
    }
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
  /* queue the album thumbnails after the faces */
  ;[0, 1, 2, 3, 4, 5].forEach(thumbSrc)

  /* ---------- layout ---------- */
  let VW, VH, W, H, SX, SY, PW, PH, SH
  function measure() {
    VW = innerWidth
    VH = innerHeight
    /* desktop keeps 170 px below the card; phone also keeps room for the 180 px constellation under it */
    const avail = VH - 64 - (skyMode() === 'big' ? 170 : 270)
    W = Math.round(Math.min(480, VW * 0.88, avail / 1.397))
    H = Math.round(W * 1.397)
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
    lastMove = performance.now()
    st.x = st.tx = 50
    st.y = st.ty = 50
    st.gl = st.tgl = 0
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
    if (CARDS[i].tier === 1) {
      el.classList.remove('tell-rare')
      void el.offsetWidth
      el.classList.add('tell-rare')
    }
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
        el.classList.add('stamped')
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
        el.classList.add('stamped', 'shake')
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
  /* desktop album (legend left, 3 x 2 grid right) from 900 px wide, scaled to fit the height above the bottom bar.
   Below 860 px tall the header is compact (matches the CSS media query). Thumbnails stay >= 150 px so their text stays >= 12 px. */
  function albumFit(vw, vh) {
    if (vw >= 900) {
      const compact = vh < 860,
        top = compact ? 76 + 107 + 16 : 88 + 143 + 20,
        bot = compact ? 108 : 130,
        AH = vh - top - bot
      let LW = Math.floor(AH / 1.397),
        TW = Math.floor((AH - 20) / 2 / 1.397)
      const room = vw - 48 - 48 - 40
      if (LW + 3 * TW > room) {
        const k = room / (LW + 3 * TW)
        LW = Math.floor(LW * k)
        TW = Math.floor(TW * k)
      }
      TW = Math.max(150, TW)
      LW = Math.max(220, Math.min(LW, room - 3 * TW))
      return {
        stack: false,
        LW,
        TW,
        cols: 3,
        TG: 20,
        AW: LW + 48 + 3 * TW + 40,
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
    const thumbs = [0, 1, 2, 3, 4, 5]
      .map(
        (i, k) =>
          `<button class="thumb rise" style="--d:${200 + k * 60}ms" data-i="${i}" aria-label="${esc(L.cardText(i))}"><img alt="" data-k="${thumbKey(i)}" src="${thumbSrc(i)}">${CARDS[i].tier === 1 ? '<i class="holo-idle"><b></b></i>' : ''}<i class="tsweep"></i></button>`
      )
      .join('')
    album.innerHTML = `<div class="alb-wrap"><div class="alb-head rise"><div class="alb-ttl"><div class="over">小熊座 · LB26 · ${L.serial}</div><h1>2026 年度卡包 · 7/7</h1></div>${skySVG('alb-sky', true, 'album')}</div>
    <div class="alb-body"><div class="alb-legend rise" style="--d:80ms"></div><div class="alb-thumbs">${thumbs}</div></div></div>`
    albumLegend = makeCard(LEG, true)
    albumLegend.classList.add('inflow')
    album.querySelector('.alb-legend').appendChild(albumLegend)
    album
      .querySelectorAll('.thumb')
      .forEach((b) =>
        b.addEventListener('click', () => openFocus(+b.dataset.i))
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
      el.classList.remove('tell-gold', 'tell-rare')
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
  // The enlarged card is modal: the album behind it is inert, the focus
  // moves onto the card (read out as its text) and back where it came from.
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
    const fw = Math.round(Math.min(440, VW * 0.88, (VH - 120) / 1.397))
    const el = makeCard(i, true, true)
    el.classList.add('inflow')
    el.style.width = fw + 'px'
    el.style.height = Math.round(fw * 1.397) + 'px'
    el.setAttribute('role', 'img')
    el.setAttribute('aria-label', L.cardText(i))
    el.tabIndex = -1
    focusEl.innerHTML = ''
    focusEl.appendChild(el)
    focusEl.setAttribute('role', 'dialog')
    focusEl.setAttribute('aria-modal', 'true')
    focusEl.setAttribute('aria-label', CARDS[i].name)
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
          /\b(up|live|idle|sweep1|stamped|tell-gold|tell-rare|leaving|banding|slow|dip|pop|shake)\b/g,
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

  /* ---------- share PNG: a poster drawn from the same SVG fronts ---------- */
  function rrect(ctx, x, y, w, h, r) {
    ctx.beginPath()
    ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h)
  }
  function drawCard(ctx, im, cx, cy, w, deg) {
    const h = w * 1.397,
      r = (w * L.TH.rx) / 1000
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate((deg * Math.PI) / 180)
    ctx.save()
    ctx.shadowColor = L.TH.share.shadow
    ctx.shadowBlur = w * 0.09
    ctx.shadowOffsetY = w * 0.035
    rrect(ctx, -w / 2, -h / 2, w, h, r)
    ctx.fillStyle = L.TH.share.card
    ctx.fill()
    ctx.restore()
    ctx.save()
    rrect(ctx, -w / 2, -h / 2, w, h, r)
    ctx.clip()
    ctx.drawImage(im, -w / 2, -h / 2, w, h)
    ctx.restore()
    rrect(ctx, -w / 2 + 0.5, -h / 2 + 0.5, w - 1, h - 1, r)
    ctx.lineWidth = 1
    ctx.strokeStyle = L.TH.share.edge
    ctx.stroke()
    ctx.restore()
  }
  const Wc = 1080,
    Hc = 1440
  const loadLogo = () =>
    loadImg(
      svgURL(L.logoSVG().replace('class="logo" ', 'width="96" height="96" '))
    )
  const loadFace = (i) =>
    loadImg(
      svgURL(L.cardSVG(i, 'full', { frozen: true, stamp: CARDS[i].legend }))
    )
  /* the ground every saved picture stands on: the glow, the brand and the name */
  function shareGround(logo) {
    const c = document.createElement('canvas')
    c.width = Wc
    c.height = Hc
    const ctx = c.getContext('2d')
    const g = ctx.createRadialGradient(Wc / 2, 620, 60, Wc / 2, 680, 1000)
    g.addColorStop(0, L.TH.share.bg[0])
    g.addColorStop(0.5, L.TH.share.bg[1])
    g.addColorStop(1, L.TH.share.bg[2])
    ctx.fillStyle = g
    ctx.fillRect(0, 0, Wc, Hc)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(logo, 60, 46, 44, 44)
    ctx.imageSmoothingEnabled = true
    ctx.fillStyle = L.TH.share.txt
    ctx.textBaseline = 'middle'
    ctx.font = `600 30px ${L.ZH}`
    ctx.fillText('小熊API · 2026 年度卡包', 120, 69)
    ctx.textAlign = 'right'
    ctx.font = `500 26px ${L.MONO}`
    ctx.globalAlpha = 0.78
    ctx.fillText(R.name, Wc - 60, 69)
    ctx.globalAlpha = 1
    ctx.textAlign = 'left'
    return [c, ctx]
  }
  function shareFoot(ctx) {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillStyle = L.TH.share.txt2
    ctx.font = `500 22px ${L.MONO}`
    ctx.fillText(
      `小熊座 · LB26 · ${L.serial} · api.little-bear.app`,
      Wc / 2,
      1408
    )
  }
  async function drawShare() {
    const F = L.fmt
    const [leg, logo, ...fan] = await Promise.all([
      loadFace(LEG),
      loadLogo(),
      ...[0, 1, 2, 3, 4, 5].map(loadFace),
    ])
    const [c, ctx] = shareGround(logo)
    const DX = [-330, -230, -130, 130, 230, 330],
      DY = [70, 36, 12, 12, 36, 70],
      ROT = [-12, -8, -4, 4, 8, 12]
    for (const k of [0, 5, 1, 4, 2, 3]) {
      drawCard(ctx, fan[k], 540 + DX[k], 640 + DY[k], 380, ROT[k])
      await yieldToMain()
    }
    drawCard(ctx, leg, 540, 664, 760, -3)
    await yieldToMain()
    const stats = [
      [F.nf.format(R.requests), '全年调用'],
      [F.bigS(R.tokens), '总 Token'],
      [F.yuan(R.money ? R.money.savedCny : 0), '省下（估算）'],
    ]
    stats.forEach(([v, lab], k) => {
      const x = 180 + k * 360
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      ctx.fillStyle = L.TH.share.txt
      let size = 72
      do {
        ctx.font = `700 ${size}px ${L.NUM}`
        size -= 4
      } while (ctx.measureText(v).width > 320 && size > 30)
      ctx.fillText(v, x, 1310)
      ctx.font = `500 26px ${L.ZH}`
      ctx.fillStyle = L.TH.share.txt2
      ctx.fillText(lab, x, 1352)
    })
    shareFoot(ctx)
    return c
  }
  /* one card alone: upright and as large as the ground lets it be */
  async function drawOne(i) {
    const [face, logo] = await Promise.all([loadFace(i), loadLogo()])
    const [c, ctx] = shareGround(logo)
    drawCard(ctx, face, Wc / 2, 734, 820, 0)
    shareFoot(ctx)
    return c
  }
  /* What 保存图片 offers, the legend first: each card's place, name and
     whole face. key goes on the <img> as data-k: a face asked for before the
     font is in is blank, and the scene fills such pictures in by that key. */
  const faces = () =>
    [LEG, 0, 1, 2, 3, 4, 5].map((i) => ({
      i,
      name: CARDS[i].name,
      src: fullSrc(i),
      key: fullKey(i),
    }))
  /* The poster of all seven, drawn once: an object URL to show small, or
     null when it could not be drawn. Saving it uses the same picture. */
  let posterBlob = null,
    posterURL = null
  async function poster() {
    try {
      await fontWait
      if (!posterBlob) {
        const c = await drawShare()
        posterBlob = await new Promise((r) => c.toBlob(r, 'image/png'))
      }
      if (posterBlob && !posterURL && !gone) {
        posterURL = URL.createObjectURL(posterBlob)
      }
      return posterURL
    } catch {
      return null
    }
  }
  /* The picture 保存图片 hands out, with its file name: the poster of all
     seven, or card i alone. Null when it could not be drawn. */
  async function picture(i) {
    await fontWait
    const one = Number.isInteger(i) && CARDS[i]
    let blob = one ? null : posterBlob
    if (!blob) {
      const c = await (one ? drawOne(i) : drawShare())
      blob = await new Promise((r) => c.toBlob(r, 'image/png'))
      if (!one) {
        posterBlob = blob
      }
    }
    if (!blob) {
      return null
    }
    const name = one
      ? `小熊API-2026-${one.name}-${R.name}.png`
      : `小熊API-2026-小熊座-${R.name}.png`
    return { blob, name }
  }
  /* 保存图片 on a computer: resolves true once the PNG is handed to the
     browser, false when it could not be drawn. */
  async function save(i) {
    try {
      const pic = await picture(i)
      if (!pic) {
        return false
      }
      const a = document.createElement('a')
      a.href = URL.createObjectURL(pic.blob)
      a.download = pic.name
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(a.href), 4000)
      return true
    } catch {
      return false
    }
  }
  /* 保存图片 on a phone: the same picture as a data URL, to show full size
     and press long. In-app browsers (WeChat) take no download, and their
     long press saves a data URL where it may refuse a blob one. */
  async function showPicture(i) {
    try {
      const pic = await picture(i)
      if (!pic) {
        return null
      }
      return await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.addEventListener('load', () => resolve(reader.result))
        reader.addEventListener('error', reject)
        reader.readAsDataURL(pic.blob)
      })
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
    Object.values(bmp).forEach((u) => URL.revokeObjectURL(u))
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
    show: showPicture,
    focused: () => (focusOn ? focusI : null),
    faces,
    poster,
    closeFocus,
    setRewardOpen,
    destroy,
  }
}
