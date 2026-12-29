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
 * The sealed foil pack: its markup and its zigzag cut, shared by the page and
 * the console's entry dialog (which shows it resting, never torn).
 */
import { logoSVG, STAR_OF, UMI, UMI_LINES } from './builders.js'

export const UP = (k) => [UMI[k][0] * 100, UMI[k][1] * 100]
/* the foil pack's face, the same in the scene and in the entry dialog */
export function packHTML() {
  const lines = UMI_LINES.map(
    ([a, b]) => `M${UP(a).join(' ')}L${UP(b).join(' ')}`
  ).join('')
  const stars = STAR_OF.map((k) => {
    const [x, y] = UP(k)
    return `<circle cx="${x}" cy="${y}" r="${k === 'a' ? 3 : 2}"/>`
  }).join('')
  const packDip = `<svg class="pk-dip" viewBox="-14 -14 128 114" aria-hidden="true"><path d="${lines}"/>${stars}</svg>`
  return `<div class="pk-shadow"></div><div class="pk-float">
  <div class="pk-body"><div class="pk-cyl"></div><div class="pk-face">
    <div class="pk-word">${logoSVG()}小熊API</div>${packDip}
    <div class="pk-mark">${logoSVG()}</div>
    <div class="pk-set">小熊座 · 2026 年度卡包</div>
    <div class="pk-ct">7 张 · 含 1 张传说</div>
    <div class="pk-seal"><b>传说</b><span>×1</span></div>
  </div><div class="pk-crimp b"><span>LB26</span></div><div class="pk-sheen"></div></div>
  <div class="pk-strip"><div class="pk-crimp t"></div><div class="pk-cyl"></div><div class="pk-sheen"></div></div>
  <div class="pk-seam"></div><div class="pk-glow"></div></div>`
}
function zigTop(h, teeth) {
  const d = (3 / h) * 100,
    st = 100 / teeth,
    pts = []
  for (let i = 0; i <= teeth; i++) {
    pts.push(`${i * st}% 0%`)
    if (i < teeth) {
      pts.push(`${i * st + st / 2}% ${d}%`)
    }
  }
  pts.push('100% 100%', '0% 100%')
  return `polygon(${pts.join(',')})`
}
function zigBottom(h, teeth) {
  const d = (3 / h) * 100,
    st = 100 / teeth,
    pts = ['0% 0%', '100% 0%']
  for (let i = teeth; i >= 0; i--) {
    pts.push(`${i * st}% 100%`)
    if (i > 0) {
      pts.push(`${i * st - st / 2}% ${100 - d}%`)
    }
  }
  return `polygon(${pts.join(',')})`
}
export function cutPack(pack, PW, PH, SH) {
  const teeth = Math.max(20, Math.round(PW / 5))
  pack.querySelector('.pk-body').style.clipPath = zigBottom(PH - SH, teeth)
  pack.querySelector('.pk-strip').style.clipPath = zigTop(SH, teeth)
}

/* The sealed pack alone, `width` px wide, for the entry dialog: it rests, nothing tears.
   It is drawn at a phone's page size and scaled down, so its text keeps the page's proportions */
const FACE_W = 260

export function mountMiniPack(el, width) {
  const PW = FACE_W,
    PH = Math.round(PW * 1.6),
    SH = Math.round(PH * 0.1),
    k = width / PW
  ;[
    ['--PW', PW],
    ['--PH', PH],
    ['--SH', SH],
    ['--SY', PH / 2],
  ].forEach(([n, v]) => el.style.setProperty(n, v + 'px'))
  el.style.setProperty('--MK', String(k))
  el.style.width = Math.round(PW * k) + 'px'
  el.style.height = Math.round(PH * k) + 'px'
  const pack = document.createElement('div')
  pack.className = 'pack'
  pack.innerHTML = packHTML()
  el.appendChild(pack)
  cutPack(pack, PW, PH, SH)
  return () => pack.remove()
}
