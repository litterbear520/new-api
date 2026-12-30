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
/* The design page's expressions are kept as Codex wrote them, its nested
   choices and joined strings included, so that this file reads against it. */
/* eslint-disable no-nested-ternary, prefer-template */

/*
 * 小熊夜车's page: the pack, the ride through the six tickets and the album,
 * ported from the Codex design page's page.js with its moves unchanged. The
 * design page's notes, its sample switcher and its link to the first version
 * stay out; the brand goes back to the console and, once the pack is open,
 * the header offers the year's reward (the host's overlay).
 */

const SYMBOLS = `<svg class="symbols" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
 <symbol id="nr-i-arrow" viewBox="0 0 24 24"><path d="M4 12h16m-7-7 7 7-7 7"/></symbol>
 <symbol id="nr-i-album" viewBox="0 0 24 24"><rect x="3" y="4" width="7" height="7" rx="1.5"/><rect x="14" y="4" width="7" height="7" rx="1.5"/><rect x="3" y="15" width="7" height="5" rx="1.4"/><rect x="14" y="15" width="7" height="5" rx="1.4"/></symbol>
 <symbol id="nr-i-star" viewBox="0 0 24 24"><path d="m12 2 3.14 6.44 7.11 1.03-5.14 4.99 1.22 7.06L12 18.2l-6.33 3.32 1.22-7.06-5.14-4.99 7.11-1.03z"/></symbol>
 <symbol id="nr-i-flip" viewBox="0 0 24 24"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M4 9c-5 3-1 6 7 6h2m-2-2 2 2-2 2m9-8c3 1.6 3 4 0 5"/></symbol>
 <symbol id="nr-i-save" viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></symbol>
 <symbol id="nr-i-close" viewBox="0 0 24 24"><path d="m5 5 14 14M19 5 5 19"/></symbol>
 <symbol id="nr-i-gift" viewBox="0 0 24 24"><rect x="3.5" y="8" width="17" height="4.5" rx="1"/><path d="M5 12.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7.5M12 8v13M12 8C9.5 8 7 7.2 7 5.2 7 3.8 8.3 3 9.4 3.4 11 4 12 6.5 12 8Zm0 0c2.5 0 5-.8 5-2.8 0-1.4-1.3-2.2-2.4-1.8C13 4 12 6.5 12 8Z"/></symbol>
 <symbol id="nr-i-replay" viewBox="0 0 24 24"><path d="M3 5v6h6M3 11a9 9 0 1 1 2 7"/></symbol>
</svg>`

const BEAR = `<svg viewBox="0 0 24 24" aria-hidden="true" class="bear"><path d="M0 11.95H3V4.5H4.5V6H7.5V4.5H9V6H15V4.5H16.5V6H19.5V4.5H21V11.95H24V15.05H21V18.08H19.5V21H16.5V18.08H7.5V21H4.5V18.08H3V15.05H0ZM4.5 4.5V3H7.5V4.5ZM6 9.1V11.95H7.488V9.1ZM16.5 4.5V3H19.5V4.5ZM16.51 9.1V11.95H18V9.1Z" fill="currentColor" fill-rule="evenodd"/></svg>`

const PAGE = `${SYMBOLS}
<header>
  <a id="nr-home" href="/dashboard" aria-label="小熊API，回到控制台">${BEAR}小熊API</a>
  <nav><button id="nr-reward" class="reward" hidden><svg><use href="#nr-i-gift"/></svg><span>领取年度奖励</span></button><button id="nr-toAlbum" hidden><svg><use href="#nr-i-album"/></svg>卡册</button>
   <button id="nr-again" hidden><svg><use href="#nr-i-replay"/></svg>重新拆包</button></nav>
</header>
<main id="nr-app">
  <section id="nr-pack" aria-label="小熊夜车 · 2026 年度闪卡">
    <div class="slot">
      <div id="nr-peek"></div>
      <button class="sleeve" id="nr-sleeve" aria-label="拆开卡包">
        <span id="nr-wrap"></span><span class="lustre"></span>
      </button>
    </div>
    <button class="primary" id="nr-open">拆开卡包<svg><use href="#nr-i-arrow"/></svg></button>
  </section>
  <section id="nr-ride" hidden aria-label="年度闪卡">
    <div id="nr-stops" aria-label="选择卡片"></div>
    <div class="slot" id="nr-deck">
      <button class="arrow left" id="nr-prev" aria-label="上一张"><svg><use href="#nr-i-arrow"/></svg></button>
      <button id="nr-card" aria-label="翻面"><span class="rotor"><span id="nr-front"></span><span id="nr-back"></span></span></button>
      <button class="arrow" id="nr-next" aria-label="下一张"><svg><use href="#nr-i-arrow"/></svg></button>
    </div>
    <div id="nr-tools">
      <button id="nr-flip"><svg><use href="#nr-i-flip"/></svg>翻面</button>
      <button id="nr-keep"><svg><use href="#nr-i-star"/></svg><span>收藏</span></button>
      <button id="nr-save"><svg><use href="#nr-i-save"/></svg>保存</button>
    </div>
  </section>
  <section id="nr-album" hidden aria-label="我的卡册">
    <div class="bookBar">
      <button id="nr-earlier" hidden><svg class="left"><use href="#nr-i-arrow"/></svg><span>前一天</span></button>
      <h1 id="nr-bookHeading">我的卡册</h1>
      <button id="nr-later" hidden><span>后一天</span><svg><use href="#nr-i-arrow"/></svg></button>
    </div>
    <div id="nr-book">
      <div id="nr-leaves">
        <div id="nr-mosaic"></div>
        <div id="nr-calendar" inert role="group" aria-label="车窗日历"></div>
      </div>
    </div>
    <div class="albumTools"><button id="nr-turnBook"><svg><use href="#nr-i-flip"/></svg><span>翻看日历</span></button>
      <button class="primary" id="nr-all"><svg><use href="#nr-i-save"/></svg><span>保存全景</span></button></div>
  </section>
  <div id="nr-signal">
    <svg viewBox="0 0 244 56" aria-hidden="true" class="van">
  <defs>
    <linearGradient id="nr-signalInk" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffd47d"/><stop offset=".42" stop-color="#fff7cb"/><stop offset="1" stop-color="#ffc571"/></linearGradient>
    <linearGradient id="nr-signalRed" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#dc6043"/><stop offset=".52" stop-color="#771f26"/><stop offset="1" stop-color="#b33328"/></linearGradient>
  </defs>
  <path d="M4 48H240M14 52H230M144 17L137 10 160 5M156 5H166M5 28H22M16 35H26" opacity=".85"/>
  <path d="M15 23H28M20 39H29" opacity=".5"/>
  <g stroke="#bc9462" stroke-width="1.2"><circle cx="51" cy="43" r="4"/><circle cx="63" cy="43" r="4"/><circle cx="171" cy="43" r="4"/><circle cx="183" cy="43" r="4"/></g>
  <path fill="url(#nr-signalRed)" d="M35 39V22Q35 16 42 16H171Q188 16 204 31Q212 38 212 40T206 43H40Q35 43 35 39Z"/>
  <path stroke="none" fill="#13253f" d="M36 21H158V35H36Z"/>
  <path d="M36 37H208M36 40H211" stroke-width="1.2"/>
  <path stroke="none" fill="url(#nr-signalInk)" d="M164 21H185L202 33H164Z"/>
  <path d="M185 20L189 33" stroke="#902b27" stroke-width="2"/>
  <g fill="url(#nr-signalInk)" stroke="none">
    <rect x="42" y="22" width="15" height="12" rx="1.7" style="--n:0"/>
    <rect x="61" y="22" width="15" height="12" rx="1.7" style="--n:1"/>
    <rect x="80" y="22" width="15" height="12" rx="1.7" style="--n:2"/>
    <rect x="99" y="22" width="15" height="12" rx="1.7" style="--n:3"/>
    <rect x="118" y="22" width="15" height="12" rx="1.7" style="--n:4"/>
    <rect x="137" y="22" width="15" height="12" rx="1.7" style="--n:5"/>
    <circle cx="210" cy="39" r="2.4"/>
  </g>
</svg>
    <p id="nr-status" role="status">正在装车…</p>
    <button class="primary" id="nr-reloadPack" hidden><svg><use href="#nr-i-replay"/></svg>重新加载</button>
  </div>
</main>
<dialog id="nr-sheet" aria-labelledby="nr-caption">
  <div class="dialogTop"><h2 id="nr-caption" aria-live="polite">保存图片</h2><button id="nr-close" aria-label="关闭"><svg><use href="#nr-i-close"/></svg></button></div>
  <div id="nr-tabs"><button id="nr-single">当前卡面</button><button id="nr-entire">全景合图</button><button id="nr-daily" hidden>车窗日历</button><button id="nr-jacket">封面</button></div>
  <div id="nr-result"><img id="nr-preview" alt="可长按保存的图片"></div>
  <button id="nr-retry" class="primary" hidden><svg><use href="#nr-i-replay"/></svg>重新生成</button>
  <a class="primary" id="nr-download" download><svg><use href="#nr-i-save"/></svg>下载图片</a>
</dialog>`

const tiles = ['#dc6747', '#c17057', '#5a87c2', '#47b2ae', '#615eac', '#d58a54']
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
// an animation's end only tidies up: a node already gone needs nothing
const quiet = () => undefined
const touch = () =>
  matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0
const dataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })

/**
 * Builds the page in root and runs it until destroy(). options: report (the
 * tickets' record), tickets (createTickets' kit, loaded here), key (where
 * the account's place, open state and starred tickets are kept),
 * onHome(event) for the brand's link, onReward() for the header's reward.
 */
export function mountNight(root, options) {
  const { report, tickets, key } = options
  root.innerHTML = PAGE
  const $ = (id) => root.querySelector('#nr-' + id)
  let pos = 0,
    side = false,
    opened = false,
    view = 'pack',
    fav = [],
    busy = false,
    ready = false
  let gesture,
    blockTap = false,
    url = '',
    exportId = 0
  let gone = false,
    rewardShown = false,
    resize = 0
  let reward = { show: false, label: '领取年度奖励' }

  function remember() {
    try {
      localStorage.setItem(key, JSON.stringify({ pos, opened, fav }))
    } catch {
      /* private mode */
    }
  }
  function restore() {
    let data = {}
    try {
      data = JSON.parse(localStorage.getItem(key)) || {}
    } catch {
      /* none kept */
    }
    pos =
      Number.isInteger(data.pos) && data.pos >= 0 && data.pos < 6 ? data.pos : 0
    opened = data.opened === true
    fav = Array.isArray(data.fav)
      ? data.fav.filter((i) => Number.isInteger(i) && i >= 0 && i < 6)
      : []
  }
  // the year's reward rides in the header once the pack has been opened
  function showReward() {
    const b = $('reward')
    rewardShown = ready && reward.show && opened
    b.hidden = !rewardShown
    b.lastElementChild.textContent = reward.label
  }
  function loadingFailed() {
    $('signal').classList.add('trouble')
    $('status').textContent = '卡包加载失败'
    $('reloadPack').hidden = false
  }

  function focusCurrent() {
    const target =
      view === 'pack'
        ? $('open')
        : view === 'ride'
          ? $('card')
          : readingCalendar
            ? $('calendar').children[selectedDate + 1]
            : $('mosaic').children[pos]
    target?.focus({ preventScroll: true })
  }
  function show(page) {
    const moveFocus =
      ready &&
      view !== page &&
      document.activeElement?.matches(':focus-visible')
    const leaving = view === 'album' && page !== 'album'
    const opening = view !== 'album' && page === 'album'
    if (opening) {
      $('album').inert = false
      $('album')
        .getAnimations()
        .forEach((a) => a.cancel())
    }
    view = page
    root.classList.toggle('morning', page === 'album')
    for (const id of ['pack', 'ride', 'album']) {
      $(id).hidden = id !== page
    }
    $('toAlbum').hidden = !opened || view === 'album'
    $('again').hidden = page !== 'album'
    showReward()
    if (opening) {
      motion($('again'), [{ opacity: 0 }, { opacity: 1 }], 200, 410)
    }
    if (leaving) {
      motion($('toAlbum'), [{ opacity: 0 }, { opacity: 1 }], 170, 190)
    }
    if (page !== 'album' && calendarInfo) {
      resetCalendar()
    }
    if (view === 'ride') {
      paint()
    }
    if (view === 'album') {
      paintAlbum()
    }
    if (view === 'pack') {
      renderCover()
      $('status').textContent = '小熊夜车，' + report.name + ' 的年度卡包'
    }
    if (moveFocus) {
      focusCurrent()
    }
  }
  function buttonLabel(i) {
    return tickets.labels[i] + ' ' + tickets.values(report)[i]
  }
  function pixels(element) {
    const size = element.clientWidth || Math.min(innerWidth - 54, 410)
    return Math.round(size * Math.max(2, Math.min(3, devicePixelRatio || 1)))
  }
  function renderCover() {
    const scale = pixels($('sleeve')) / 600
    $('wrap').replaceChildren(tickets.pack(report, scale))
    $('peek').replaceChildren(tickets.front(report, 0, scale))
  }
  function surfaces() {
    const scale = pixels($('deck')) / 600
    $('front').replaceChildren(tickets.front(report, pos, scale, false))
    $('back').replaceChildren(tickets.back(report, pos, scale))
    updateStar()
  }
  function refresh() {
    if (!ready || busy || gone) {
      return
    }
    if (view === 'album') {
      paintAlbum()
      if (calendarInfo) {
        paintCalendar()
      }
      if (readingCalendar) {
        $('status').textContent = dateAnnouncement()
      }
    }
    if (view === 'pack') {
      renderCover()
    }
    if (view === 'ride') {
      surfaces()
    }
  }
  function readCard() {
    const message = tickets.description(report, pos, side)
    const label = tickets.labels[pos] + '，' + message
    $('status').textContent = label
    $('card').setAttribute(
      'aria-label',
      label + '，翻到' + (side ? '正面' : '背面')
    )
  }
  function paint() {
    const card = $('card')
    card.classList.remove('turned')
    side = false
    $('deck').style.setProperty('--tint', tiles[pos])
    surfaces()
    $('prev').setAttribute('aria-label', pos === 0 ? '回到封面' : '上一张')
    $('next').setAttribute('aria-label', pos === 5 ? '打开卡册' : '下一张')
    readCard()
  }
  function station(index, drag = false, duration = 505) {
    const line = $('stops')
    line.classList.toggle('tracking', drag)
    line.style.setProperty('--station-duration', duration + 'ms')
    line.style.setProperty('--station', index)
  }
  function updateStar() {
    for (const face of [$('front'), $('back')]) {
      face.querySelector('.punch')?.remove()
      if (fav.includes(pos)) {
        const cut = document.createElement('i')
        cut.className = 'punch'
        cut.setAttribute('aria-hidden', 'true')
        face.append(cut)
      }
    }
    station(pos)
    $('keep').setAttribute('aria-pressed', fav.includes(pos))
    $('keep').querySelector('span').textContent = fav.includes(pos)
      ? '已收藏'
      : '收藏'
    ;[...$('stops').children].forEach((b, i) => {
      b.setAttribute('aria-current', pos === i)
      b.classList.toggle('marked', fav.includes(i))
      b.setAttribute(
        'aria-label',
        buttonLabel(i) + (fav.includes(i) ? '，已收藏' : '')
      )
    })
  }
  function paintAlbum() {
    // 按整张的宽度绘制，三列共用等宽切口，和保存时的单幅画完全对应。
    const focused = [...$('mosaic').children].indexOf(document.activeElement)
    const unit = Math.max(1, Math.round(pixels($('mosaic')) / 18))
    const whole = tickets.album(report, unit / 100)
    const strip = (x, y, w, h) => {
      const c = document.createElement('canvas')
      c.width = w * unit
      c.height = h * unit
      c.getContext('2d').drawImage(
        whole,
        x * unit,
        y * unit,
        c.width,
        c.height,
        0,
        0,
        c.width,
        c.height
      )
      return c
    }
    $('mosaic').replaceChildren()
    for (let n = 0; n < 6; n++) {
      const b = document.createElement('button')
      b.setAttribute(
        'aria-label',
        buttonLabel(n) + (fav.includes(n) ? '，已收藏' : '')
      )
      b.classList.toggle('marked', fav.includes(n))
      b.append(strip((n % 3) * 6, Math.floor(n / 3) * 9, 6, 9))
      if (fav.includes(n)) {
        const star = $('keep').querySelector('svg').cloneNode(true)
        star.setAttribute('aria-hidden', 'true')
        b.append(star)
      }
      b.onclick = () => go(n)
      $('mosaic').append(b)
    }
    const foot = strip(0, 18, 18, 3)
    foot.setAttribute('role', 'img')
    foot.setAttribute(
      'aria-label',
      report.name +
        '，活跃 ' +
        report.activeDays +
        ' 天，一扇亮窗代表一个活跃日'
    )
    const tail = document.createElement('button')
    tail.setAttribute(
      'aria-label',
      '活跃 ' + report.activeDays + ' 天，翻看车窗日历'
    )
    tail.onclick = turnBook
    tail.className = 'tail'
    tail.append(foot)
    $('mosaic').append(tail)
    if (focused >= 0) {
      $('mosaic').children[focused].focus({ preventScroll: true })
    }
    whole.width = whole.height = 0
    $('status').textContent = '六张闪卡已拼成全景'
  }
  // 卡册翻面以后，点亮的车窗显示对应日期或小时的调用数。
  let calendarInfo = null,
    calendarPrint = null,
    selectedDate = 0,
    readingCalendar = false
  function resetCalendar() {
    calendarInfo = null
    calendarPrint = null
    selectedDate = 0
    readingCalendar = false
    $('calendar').replaceChildren()
    $('book').classList.remove('reversed')
    bookButtons()
  }
  function bookButtons() {
    $('turnBook').lastElementChild.textContent = readingCalendar
      ? '回到全景'
      : '翻看日历'
    $('all').lastElementChild.textContent = readingCalendar
      ? '保存日历'
      : '保存全景'
    $('mosaic').inert = readingCalendar
    $('calendar').inert = !readingCalendar
    $('bookHeading').textContent = readingCalendar ? '车窗日历' : '我的卡册'
    $('bookHeading').parentElement.classList.toggle('dated', readingCalendar)
    $('earlier').hidden = $('later').hidden = !readingCalendar
    if (readingCalendar) {
      const step = calendarInfo.hourly ? '小时' : '天'
      $('earlier').lastElementChild.textContent = '前一' + step
      $('later').firstElementChild.textContent = '后一' + step
      dayButtons()
    }
  }
  function dayButtons() {
    $('earlier').setAttribute('aria-disabled', selectedDate === 0)
    $('later').setAttribute(
      'aria-disabled',
      selectedDate === calendarInfo.days.length - 1
    )
  }
  function dateAnnouncement() {
    return calendarInfo.days[selectedDate].description
  }
  function pickDate(i, focus = false) {
    const days = calendarInfo.days
    if (!days[i]) {
      return
    }
    const buttons = $('calendar').children
    if (i !== selectedDate) {
      buttons[selectedDate + 1].tabIndex = -1
      buttons[selectedDate + 1].setAttribute('aria-pressed', 'false')
      selectedDate = i
      buttons[i + 1].tabIndex = 0
      buttons[i + 1].setAttribute('aria-pressed', 'true')
      calendarPrint.select(i)
      dayButtons()
      $('status').textContent = dateAnnouncement()
    }
    if (focus) {
      buttons[i + 1].focus({ preventScroll: true })
    }
  }
  function calendarKeys(e) {
    const d = calendarInfo.days[selectedDate]
    let n = selectedDate
    if (e.key === 'ArrowRight') {
      n++
    } else if (e.key === 'ArrowLeft') {
      n--
    } else if (e.key === 'Home') {
      n = 0
    } else if (e.key === 'End') {
      n = calendarInfo.days.length - 1
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const row = calendarInfo.rows[d.row + (e.key === 'ArrowDown' ? 1 : -1)]
      if (row) {
        n = row.find((t) => t.x === d.x)?.i ?? row[0].i
      }
    } else {
      return
    }
    e.preventDefault()
    pickDate(n, true)
  }
  function paintCalendar() {
    const block = $('calendar')
    const focused = block.contains(document.activeElement)
    if (!calendarInfo) {
      calendarInfo = tickets.calendarData(report)
      selectedDate = calendarInfo.peak
    }
    calendarPrint = tickets.calendar(
      report,
      calendarInfo,
      selectedDate,
      pixels(block) / 600,
      true
    )
    calendarPrint.element.setAttribute('aria-hidden', 'true')
    block.replaceChildren(calendarPrint.element)
    for (const d of calendarInfo.days) {
      const b = document.createElement('button')
      b.setAttribute('aria-label', d.description)
      b.tabIndex = d.i === selectedDate ? 0 : -1
      b.setAttribute('aria-pressed', d.i === selectedDate)
      b.style.cssText =
        'left:' +
        (d.x - d.w / 2) / 6 +
        '%;top:' +
        (d.y - d.h / 2) / 7 +
        '%;width:' +
        d.w / 6 +
        '%;height:' +
        d.h / 7 +
        '%'
      b.onclick = () => pickDate(d.i)
      block.append(b)
    }
    if (focused) {
      focusCurrent()
    }
  }
  function turnBook() {
    if (view !== 'album' || busy) {
      return
    }
    const moveFocus = $('leaves').contains(document.activeElement)
    readingCalendar = !readingCalendar
    if (readingCalendar && !calendarPrint) {
      paintCalendar()
    }
    $('book').classList.toggle('reversed', readingCalendar)
    bookButtons()
    $('status').textContent = readingCalendar
      ? '车窗日历，' + dateAnnouncement()
      : '六张闪卡已拼成全景'
    if (moveFocus) {
      $('turnBook').focus({ preventScroll: true })
    }
  }
  function windowGesture() {
    let pointer = null,
      box
    const block = $('calendar')
    function read(e) {
      if (e.pointerId !== pointer || !readingCalendar) {
        return
      }
      const x = ((e.clientX - box.left) * 600) / box.width
      const y = ((e.clientY - box.top) * 700) / box.height
      const d = calendarInfo.days.find(
        (d) => Math.abs(x - d.x) <= d.w / 2 && Math.abs(y - d.y) <= d.h / 2
      )
      if (d) {
        pickDate(d.i)
      }
    }
    block.onpointerdown = (e) => {
      if (!e.isPrimary || e.button || !readingCalendar) {
        return
      }
      pointer = e.pointerId
      block.setPointerCapture(pointer)
      box = block.getBoundingClientRect()
      read(e)
    }
    block.onpointermove = read
    block.onpointerup = (e) => {
      if (e.pointerId !== pointer) {
        return
      }
      pointer = null
      if (readingCalendar) {
        pickDate(selectedDate, true)
      }
    }
    block.onlostpointercapture = block.onpointercancel = () => {
      pointer = null
    }
  }

  function motion(
    node,
    frames,
    duration,
    delay = 0,
    easing = 'cubic-bezier(.2,.72,.22,1)'
  ) {
    if (reduced() || !node.animate) {
      return Promise.resolve()
    }
    const a = node.animate(frames, { duration, delay, easing, fill: 'both' })
    return a.finished.catch(() => {}).then(() => a.cancel())
  }
  async function unpack() {
    if (busy || !ready || view !== 'pack') {
      return
    }
    busy = true
    pos = 0
    opened = true
    remember()
    // 先量出阅览态的位置，封套中的那张票直接停在相同的像素上。
    const peek = $('peek'),
      ride = $('ride')
    ride.style.visibility = 'hidden'
    ride.hidden = false
    const end = $('deck').getBoundingClientRect()
    ride.hidden = true
    ride.style.visibility = ''
    const start = peek.parentElement.getBoundingClientRect()
    const dx = end.x - start.x + (end.width - start.width) / 2
    const dy = end.y - start.y + (end.height - start.height) / 2
    const landing =
      'translate(' +
      dx +
      'px,' +
      dy +
      'px) scale(' +
      end.width / start.width +
      ')'
    const lift = Math.max(
      0,
      Math.min(
        start.height * 0.125,
        start.top - $('app').getBoundingClientRect().top - 6
      )
    )
    const travel = Math.max(innerHeight - start.top + 28, start.height * 1.16)
    await Promise.all([
      motion(
        $('sleeve'),
        [
          { transform: 'none' },
          { transform: 'translateY(7%)', offset: 0.28 },
          { opacity: 1, offset: 0.94 },
          {
            transform: 'translateY(' + travel + 'px) rotate(3deg)',
            opacity: 0,
          },
        ],
        780,
        0,
        'cubic-bezier(.44,.03,.32,1)'
      ),
      motion(
        $('peek'),
        [
          { transform: 'translateY(-2.7%) scale(.972)' },
          {
            transform: 'translateY(-' + lift + 'px) scale(.978)',
            offset: 0.44,
            boxShadow: 'none',
          },
          { transform: landing, boxShadow: 'none' },
        ],
        780,
        0,
        'cubic-bezier(.34,.15,.27,1)'
      ),
      motion(
        $('open'),
        [{ opacity: 1 }, { opacity: 0, offset: 0.25 }, { opacity: 0 }],
        780
      ),
    ])
    if (gone) {
      return
    }
    busy = false
    show('ride')
    $('card').focus({ preventScroll: true })
    for (const id of ['stops', 'tools', 'next', 'prev']) {
      motion($(id), [{ opacity: 0 }, { opacity: 1 }], 190)
    }
  }
  function frameOffset(from, to, excludeStub = true) {
    const scale = to.width / from.width
    const dx = to.left + to.width / 2 - from.left - from.width / 2
    const dy =
      to.top +
      (excludeStub ? to.width / 6 : 0) +
      (scale * from.height) / 2 -
      from.top -
      from.height / 2
    return 'translate(' + dx + 'px,' + dy + 'px) scale(' + scale + ')'
  }
  function openAlbum() {
    const pin =
      view === 'ride' && !reduced() ? $('deck').getBoundingClientRect() : null
    const print = pin
      ? tickets[side ? 'back' : 'front'](report, pos, pixels($('deck')) / 600)
      : null
    show('album')
    if (reduced()) {
      return
    }
    const mosaic = $('mosaic'),
      tiles = [...mosaic.querySelectorAll('button:not(.tail)')]
    if (pin) {
      const target = tiles[pos].getBoundingClientRect()
      const flight = document.createElement('div')
      const bare = tickets.front(report, pos, print.width / 600, false, true)
      flight.append(bare, print)
      Object.assign(flight.style, {
        position: 'fixed',
        zIndex: 3,
        pointerEvents: 'none',
        borderRadius: 'var(--radius)',
        left: pin.left + 'px',
        top: pin.top + 'px',
        width: pin.width + 'px',
        height: pin.height + 'px',
      })
      flight.className = 'arrival'
      root.append(flight)
      const fold = 'perspective(1900px) rotateY('
      const trim = 'inset(0 0 11.111% 0)'
      const travel = 'cubic-bezier(.32,.09,.32,1)'
      if (side) {
        flight.classList.add('fold')
        print.style.visibility = 'hidden'
        motion(
          print,
          [
            { visibility: 'visible', transform: fold + '0deg)' },
            { visibility: 'visible', transform: fold + '90deg)' },
          ],
          143,
          0,
          'cubic-bezier(.43,.01,.77,.35)'
        )
        bare.style.clipPath = trim
        motion(
          bare,
          [
            { transform: fold + '-90deg)', clipPath: 'inset(0 0 0 0)' },
            { transform: fold + '0deg)', clipPath: trim },
          ],
          181,
          143,
          'cubic-bezier(.15,.52,.38,1)'
        )
      } else {
        // 缩到票格之前，原来的大字就已退场。填充动画结束也保持这一面透明。
        print.style.opacity = '0'
        motion(print, [{ opacity: 1 }, { opacity: 0 }], 155, 126)
        flight.style.clipPath = trim
        motion(
          flight,
          [
            { clipPath: 'inset(0 0 0 0)' },
            { clipPath: trim, offset: 0.86 },
            { clipPath: trim },
          ],
          520,
          0,
          travel
        )
      }
      const offset = frameOffset(pin, target)
      motion(
        flight,
        [
          { transform: 'none', opacity: 1 },
          { opacity: 1, offset: 0.65 },
          { transform: offset, opacity: 0.96, offset: 0.86 },
          { transform: offset, opacity: 0 },
        ],
        520,
        0,
        travel
      )
        .then(() => flight.remove())
        .catch(quiet)
    }
    for (const el of $('album').querySelectorAll('.bookBar,.albumTools')) {
      motion(el, [{ opacity: 0 }, { opacity: 1 }], 300, 375)
    }
    tiles.forEach((b, j) => {
      const delay = pin && j === pos ? 285 : 80 + Math.abs(j - pos) * 27
      motion(
        b,
        [
          {
            transform:
              'translate(' +
              ((j % 3) - 1) * 14 +
              '%,' +
              (j < 3 ? -7 : 7) +
              '%) scale(.94)',
            opacity: 0.08,
          },
          { transform: 'none', opacity: 1 },
        ],
        j === pos ? 220 : 400,
        delay
      )
    })
    const foot = mosaic.lastElementChild
    const unlit = tickets.unlit(report, foot.firstElementChild.width / 1800)
    foot.append(unlit)
    motion(
      foot,
      [
        { transform: 'translateY(25%)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      310,
      200
    )
    const a = report.daily.length < 4 ? 44 : 0
    motion(
      unlit,
      [
        { clipPath: 'inset(0 0 0 ' + a + '%)' },
        { clipPath: 'inset(0 0 0 ' + (100 - a) + '%)' },
      ],
      620,
      410,
      'cubic-bezier(.22,.1,.53,1)'
    )
      .then(() => unlit.remove())
      .catch(quiet)
  }

  // 所有位移用同一对车站的进度表示。左站为 0，右站为 1。
  function travelingLayer(next) {
    const advance = next > pos,
      first = advance ? pos : next
    const scale = pixels($('deck')) / 600,
      track = document.createElement('span')
    track.className = 'track'
    track.append(tickets.journey(report, first, scale))
    const pier = first === 2 ? tickets.bridge(scale) : null
    if (pier) {
      track.append(pier)
    }
    return {
      track,
      pier,
      start: advance ? 0 : 1,
      progress: advance ? 0 : 1,
      next,
    }
  }
  const railAt = (t) => 'translate3d(' + -50 * t + '%,0,0)'
  const bridgeAt = (t) => Math.min(1, 12 * t, 12 * (1 - t))

  function hold(layer, t) {
    layer.progress = Math.min(1, Math.max(0, t))
    station(layer.next - 1 + layer.start + layer.progress, true)
    layer.track.style.transform = railAt(layer.progress)
    if (layer.pier) {
      layer.pier.style.opacity = bridgeAt(layer.progress)
    }
  }
  function glide(layer, forward = true) {
    const { track, pier, progress, start } = layer
    const end = forward ? 1 - start : start
    const ease = 'cubic-bezier(.31,.09,.2,1)'
    const duration = Math.max(
      130,
      (pier ? 595 : 505) * Math.abs(end - progress)
    )
    station(pos, false, duration)
    if (pier) {
      const alpha = Array.from({ length: 25 }, (_, i) => ({
        opacity: bridgeAt(progress + ((end - progress) * i) / 24),
      }))
      motion(pier, alpha, duration, 0, ease)
    }
    motion(
      track,
      [{ transform: railAt(progress) }, { transform: railAt(end) }],
      duration,
      0,
      ease
    )
      .then(() => track.remove())
      .catch(quiet)
  }
  function go(n, drag) {
    if (busy || !ready) {
      return
    }
    if (n < 0) {
      show('pack')
      return
    }
    if (n > 5) {
      openAlbum()
      return
    }
    const move = n >= pos ? 1 : -1
    const adjacent =
      view === 'ride' && !side && Math.abs(n - pos) === 1 && !reduced()
    const layer = adjacent ? drag || travelingLayer(n) : null
    const fromAlbum =
      view === 'album' ? $('mosaic').children[n].getBoundingClientRect() : null
    pos = n
    remember()
    const rotor = $('card').firstElementChild
    rotor.style.transition = 'none'
    show('ride')
    rotor.getBoundingClientRect()
    rotor.style.transition = ''
    if (layer) {
      $('front').append(layer.track)
      glide(layer)
    } else if (fromAlbum && !reduced()) {
      const deck = $('deck').getBoundingClientRect()
      const album = $('album')
      const offset = frameOffset(deck, fromAlbum, false)
      album.inert = true
      album.hidden = false
      const retire = Symbol()
      album.retire = retire
      motion(
        album,
        [
          { transform: 'none', opacity: 1 },
          { transform: 'scale(.96)', opacity: 0 },
        ],
        265,
        0,
        'cubic-bezier(.34,.05,.4,1)'
      )
        .then(() => {
          if (album.retire !== retire) {
            return
          }
          if (view !== 'album') {
            album.hidden = true
          }
          album.inert = false
        })
        .catch(quiet)
      const scenery = tickets.front(
        report,
        n,
        pixels($('deck')) / 600,
        false,
        true
      )
      scenery.className = 'lifting'
      $('front').append(scenery)
      motion(scenery, [{ opacity: 1 }, { opacity: 0 }], 145, 88)
        .then(() => scenery.remove())
        .catch(quiet)
      motion(
        $('card'),
        [
          { transform: offset, opacity: 0 },
          { opacity: 1, offset: 0.2 },
          { transform: 'none', opacity: 1 },
        ],
        460,
        0,
        'cubic-bezier(.32,.07,.22,1)'
      )
      for (const id of ['prev', 'next', 'stops', 'tools']) {
        motion($(id), [{ opacity: 0 }, { opacity: 1 }], 210, 218)
      }
    } else {
      motion(
        $('card'),
        [
          { transform: 'translateX(' + move * 10 + '%)', opacity: 0.25 },
          { transform: 'none', opacity: 1 },
        ],
        290
      )
    }
  }

  function setupGesture() {
    const card = $('card')
    card.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0 || busy) {
        return
      }
      blockTap = false
      gesture = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        width: card.clientWidth,
        start: performance.now(),
      }
      card.setPointerCapture(e.pointerId)
    }
    card.onpointermove = (e) => {
      if (!gesture || e.pointerId !== gesture.id) {
        return
      }
      const dx = e.clientX - gesture.x,
        dy = e.clientY - gesture.y
      if (
        !gesture.dragging &&
        Math.abs(dx) > 7 &&
        Math.abs(dx) > Math.abs(dy)
      ) {
        gesture.dragging = true
        blockTap = true
        $('front').querySelector('.track')?.remove()
      }
      if (!gesture.dragging || reduced()) {
        return
      }
      const n = pos + (dx < 0 ? 1 : -1)
      if (gesture.layer && gesture.layer.next !== n) {
        gesture.layer.track.remove()
        gesture.layer = null
        station(pos)
      }
      if (side || n < 0 || n > 5) {
        card.style.transform =
          'translateX(' + Math.min(19, Math.max(-19, dx * 0.18)) + 'px)'
        return
      }
      card.style.transform = ''
      if (!gesture.layer) {
        gesture.layer = travelingLayer(n)
        $('front').append(gesture.layer.track)
      }
      hold(gesture.layer, gesture.layer.start - dx / gesture.width)
    }
    function stop(e, cancel = false) {
      if (!gesture || e.pointerId !== gesture.id) {
        return
      }
      const { x, y, start, width, layer, dragging } = gesture
      const dx = e.clientX - x,
        dy = e.clientY - y
      const dist = Math.abs(dx)
      const speed = dist / Math.max(1, performance.now() - start)
      gesture = null
      card.style.transform = ''
      const n = pos + (dx < 0 ? 1 : -1)
      if (
        !cancel &&
        dist > Math.abs(dy) &&
        (dist > width * 0.23 || (dist > 35 && speed > 0.27))
      ) {
        blockTap = true
        go(n, layer?.next === n ? layer : null)
      } else if (dragging && layer) {
        glide(layer, false)
      } else {
        station(pos)
      }
    }
    card.onpointerup = (e) => stop(e)
    card.onpointercancel = (e) => stop(e, true)
    card.onlostpointercapture = (e) => stop(e, true)
    card.onclick = (e) => {
      if (!e.detail || !blockTap) {
        flip()
      }
    }
  }

  function flip() {
    if (busy || view !== 'ride') {
      return
    }
    side = !side
    $('card').classList.toggle('turned', side)
    readCard()
  }
  function keep() {
    if (fav.includes(pos)) {
      fav = fav.filter((n) => n !== pos)
    } else {
      fav.push(pos)
    }
    remember()
    updateStar()
    const punch = $(side ? 'back' : 'front').querySelector('.punch')
    if (punch) {
      motion(
        punch,
        [
          { transform: 'scale(2.8) rotate(-16deg)', opacity: 0 },
          { transform: 'scale(.74)', offset: 0.6 },
          { transform: 'none' },
        ],
        315
      )
    }
    motion(
      $('keep').querySelector('svg'),
      [
        { transform: 'none' },
        { transform: 'scale(1.38) rotate(9deg)' },
        { transform: 'none' },
      ],
      280
    )
  }
  function clearPrint() {
    const draft = $('result').querySelector('canvas')
    if (draft) {
      draft.remove()
      draft.width = draft.height = 0
    }
  }
  function release() {
    exportId++
    clearPrint()
    $('preview').removeAttribute('src')
    $('download').removeAttribute('href')
    if (url) {
      URL.revokeObjectURL(url)
    }
    url = ''
  }
  async function save(all, cover = false, calendar = false) {
    const sheet = $('sheet')
    release()
    const id = exportId
    $('retry').hidden = true
    // WeChat's browser on a phone takes no download: there the long press saves
    $('download').hidden =
      /MicroMessenger/i.test(navigator.userAgent) && touch()
    $('preview').hidden = true
    $('single').hidden = view === 'album'
    $('single').setAttribute('aria-pressed', !all && !cover && !calendar)
    $('daily').hidden = view !== 'album'
    $('daily').setAttribute('aria-pressed', calendar)
    $('jacket').setAttribute('aria-pressed', cover)
    $('entire').setAttribute('aria-pressed', all)
    $('caption').textContent = '正在生成图片…'
    $('download').setAttribute('aria-disabled', 'true')
    if (!sheet.open) {
      sheet.showModal()
    }
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    )
    if (id !== exportId) {
      return
    }
    try {
      if (calendar && !calendarInfo) {
        paintCalendar()
      }
      const image = calendar
        ? tickets.calendar(report, calendarInfo, selectedDate, 3.6)
        : cover
          ? tickets.pack(report, 2)
          : all
            ? tickets.album(report)
            : tickets[side ? 'back' : 'front'](report, pos, 2)
      image.setAttribute('aria-hidden', 'true')
      $('result').append(image)
      const blob = await new Promise((resolve) =>
        image.toBlob(resolve, 'image/jpeg', 0.95)
      )
      if (id !== exportId) {
        return
      }
      if (!blob) {
        throw new Error('图片生成失败')
      }
      url = URL.createObjectURL(blob)
      // a phone saves by a long press, which in-app browsers (WeChat) may
      // refuse on a blob URL: the picture shows as a data URL there
      $('preview').src = touch() ? await dataUrl(blob) : url
      if (id !== exportId) {
        return
      }
      await $('preview').decode()
      if (id !== exportId) {
        return
      }
      clearPrint()
      $('preview').hidden = false
      $('preview').alt = calendar
        ? '车窗日历，' + dateAnnouncement()
        : cover
          ? '小熊夜车封面，' + report.name
          : all
            ? '小熊夜车年度全景，' +
              tickets.labels.map((_, n) => buttonLabel(n)).join('，')
            : tickets.labels[pos] +
              '，' +
              tickets.description(report, pos, side)
      $('download').download =
        '小熊夜车-' +
        report.year +
        '-' +
        (calendar
          ? '车窗日历'
          : cover
            ? '封面'
            : all
              ? '全景'
              : tickets.labels[pos] + (side ? '-背面' : '')) +
        (blob.type === 'image/png' ? '.png' : '.jpg')
      $('download').href = url
      $('download').removeAttribute('aria-disabled')
      $('caption').textContent = touch() ? '长按图片保存' : '保存图片'
    } catch {
      if (id === exportId) {
        $('caption').textContent = '图片生成失败'
        $('download').hidden = true
        $('retry').hidden = false
        $('retry').onclick = () => save(all, cover, calendar)
      }
    }
  }

  function setup() {
    $('home').onclick = (e) => options.onHome?.(e)
    $('reward').onclick = () => options.onReward?.()
    $('open').onclick = $('sleeve').onclick = unpack
    $('prev').onclick = () => go(pos - 1)
    $('next').onclick = () => go(pos + 1)
    $('toAlbum').onclick = () => go(6)
    $('again').onclick = () => show('pack')
    $('flip').onclick = flip
    $('keep').onclick = keep
    $('save').onclick = $('single').onclick = () => save(false)
    $('turnBook').onclick = turnBook
    $('earlier').onclick = () => {
      if (readingCalendar) {
        pickDate(selectedDate - 1)
      }
    }
    $('later').onclick = () => {
      if (readingCalendar) {
        pickDate(selectedDate + 1)
      }
    }
    $('all').onclick = () => save(!readingCalendar, false, readingCalendar)
    $('entire').onclick = () => save(true)
    $('daily').onclick = () => save(false, false, true)
    $('jacket').onclick = () => save(false, true)
    $('close').onclick = () => $('sheet').close()
    $('sheet').onclose = () => {
      if (!$('sheet').open) {
        release()
      }
    }
    $('sheet').onclick = (e) => {
      if (e.target !== $('sheet')) {
        return
      }
      const b = $('sheet').getBoundingClientRect()
      if (
        e.clientX < b.left ||
        e.clientX > b.right ||
        e.clientY < b.top ||
        e.clientY > b.bottom
      ) {
        $('sheet').close()
      }
    }
    for (let i = 0; i < 6; i++) {
      const b = document.createElement('button')
      b.onclick = () => go(i)
      $('stops').append(b)
    }
    setupGesture()
    windowGesture()
    addEventListener('keydown', onKey)
    addEventListener('resize', onResize)
    addEventListener('storage', onStorage)
  }
  // another tab of the same account starred or unstarred a ticket: take its
  // list, so that this tab's next save does not undo it; the place stays
  function onStorage(e) {
    if (e.key !== key || !ready || gone) {
      return
    }
    let data = {}
    try {
      data = JSON.parse(e.newValue) || {}
    } catch {
      return
    }
    if (!Array.isArray(data.fav)) {
      return
    }
    fav = data.fav.filter((i) => Number.isInteger(i) && i >= 0 && i < 6)
    updateStar()
    if (view === 'album' && !busy) {
      paintAlbum()
    }
  }
  function onKey(e) {
    // the reward's overlay, or anything else, has the page out of reach
    if (root.closest('[inert]')) {
      return
    }
    if (
      !ready ||
      busy ||
      $('sheet').open ||
      e.metaKey ||
      e.ctrlKey ||
      e.altKey ||
      e.repeat
    ) {
      return
    }
    if (view === 'ride') {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault()
        go(pos + (e.key === 'ArrowRight' ? 1 : -1))
      } else if (e.key === 'Escape') {
        go(6)
      }
    } else if (view === 'album' && readingCalendar) {
      if (e.key === 'Escape') {
        turnBook()
      } else {
        calendarKeys(e)
      }
    } else if (view === 'album' && e.key === 'Escape') {
      go(pos)
    } else if (view === 'pack' && e.key === 'ArrowRight') {
      unpack()
    }
  }
  function onResize() {
    clearTimeout(resize)
    resize = setTimeout(refresh, 150)
  }
  async function init() {
    await tickets.load()
    if (gone) {
      return
    }
    restore()
    setup()
    ready = true
    show(opened ? 'ride' : 'pack')
    $('app').classList.add('ready')
    // a face that came after load() stopped waiting: draw again with it
    if (document.fonts?.status === 'loading') {
      document.fonts.ready.then(refresh).catch(quiet)
    }
  }
  init().catch((e) => {
    if (gone) {
      return
    }
    loadingFailed()
    console.error(e)
  })
  $('reloadPack').onclick = () => location.reload()

  return {
    /** Whether the header offers the year's reward, and in what words */
    setReward(next) {
      reward = { ...reward, ...next }
      showReward()
    },
    /** Whether the reward button is on screen now */
    rewardShown: () => rewardShown,
    destroy() {
      gone = true
      clearTimeout(resize)
      removeEventListener('keydown', onKey)
      removeEventListener('resize', onResize)
      removeEventListener('storage', onStorage)
      const sheet = $('sheet')
      if (sheet) {
        // its close event comes after the page is gone: nothing to tidy then
        sheet.onclose = null
        if (sheet.open) {
          sheet.close()
        }
      }
      release()
      root.replaceChildren()
    },
  }
}
