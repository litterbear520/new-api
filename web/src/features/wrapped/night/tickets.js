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
 * 小熊夜车: the year-in-review tickets, drawn on canvas. Ported from the
 * Codex design page (docs/html/wrapped-cards-astra in Littlebear API's
 * design folder) with its drawing unchanged. Each ticket is 600 × 900, its
 * picture 600 × 800; one ticket, the panorama and the saved pictures all
 * come from the same painting. The report it reads is night/report.ts's.
 */

const MARKS = {
  openai:
    'M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z',
  claude:
    'M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z',
  gemini:
    'M20.616 10.835a14.147 14.147 0 01-4.45-3.001 14.111 14.111 0 01-3.678-6.452.503.503 0 00-.975 0 14.134 14.134 0 01-3.679 6.452 14.155 14.155 0 01-4.45 3.001c-.65.28-1.318.505-2.002.678a.502.502 0 000 .975c.684.172 1.35.397 2.002.677a14.147 14.147 0 014.45 3.001 14.112 14.112 0 013.679 6.453.502.502 0 00.975 0c.172-.685.397-1.351.677-2.003a14.145 14.145 0 013.001-4.45 14.113 14.113 0 016.453-3.678.503.503 0 000-.975 13.245 13.245 0 01-2.003-.678z',
  deepseek:
    'M23.748 4.482c-.254-.124-.364.113-.512.234-.051.039-.094.09-.137.136-.372.397-.806.657-1.373.626-.829-.046-1.537.214-2.163.848-.133-.782-.575-1.248-1.247-1.548-.352-.156-.708-.311-.955-.65-.172-.241-.219-.51-.305-.774-.055-.16-.11-.323-.293-.35-.2-.031-.278.136-.356.276-.313.572-.434 1.202-.422 1.84.027 1.436.633 2.58 1.838 3.393.137.093.172.187.129.323-.082.28-.18.552-.266.833-.055.179-.137.217-.329.14a5.526 5.526 0 01-1.736-1.18c-.857-.828-1.631-1.742-2.597-2.458a11.365 11.365 0 00-.689-.471c-.985-.957.13-1.743.388-1.836.27-.098.093-.432-.779-.428-.872.004-1.67.295-2.687.684a3.055 3.055 0 01-.465.137 9.597 9.597 0 00-2.883-.102c-1.885.21-3.39 1.102-4.497 2.623C.082 8.606-.231 10.684.152 12.85c.403 2.284 1.569 4.175 3.36 5.653 1.858 1.533 3.997 2.284 6.438 2.14 1.482-.085 3.133-.284 4.994-1.86.47.234.962.327 1.78.397.63.059 1.236-.03 1.705-.128.735-.156.684-.837.419-.961-2.155-1.004-1.682-.595-2.113-.926 1.096-1.296 2.746-2.642 3.392-7.003.05-.347.007-.565 0-.845-.004-.17.035-.237.23-.256a4.173 4.173 0 001.545-.475c1.396-.763 1.96-2.015 2.093-3.517.02-.23-.004-.467-.247-.588zM11.581 18c-2.089-1.642-3.102-2.183-3.52-2.16-.392.024-.321.471-.235.763.09.288.207.486.371.739.114.167.192.416-.113.603-.673.416-1.842-.14-1.897-.167-1.361-.802-2.5-1.86-3.301-3.307-.774-1.393-1.224-2.887-1.298-4.482-.02-.386.093-.522.477-.592a4.696 4.696 0 011.529-.039c2.132.312 3.946 1.265 5.468 2.774.868.86 1.525 1.887 2.202 2.891.72 1.066 1.494 2.082 2.48 2.914.348.292.625.514.891.677-.802.09-2.14.11-3.054-.614zm1-6.44a.306.306 0 01.415-.287.302.302 0 01.2.288.306.306 0 01-.31.307.303.303 0 01-.304-.308zm3.11 1.596c-.2.081-.399.151-.59.16a1.245 1.245 0 01-.798-.254c-.274-.23-.47-.358-.552-.758a1.73 1.73 0 01.016-.588c.07-.327-.008-.537-.239-.727-.187-.156-.426-.199-.688-.199a.559.559 0 01-.254-.078c-.11-.054-.2-.19-.114-.358.028-.054.16-.186.192-.21.356-.202.767-.136 1.146.016.352.144.618.408 1.001.782.391.451.462.576.685.914.176.265.336.537.445.848.067.195-.019.354-.25.452z',
  zhipu:
    'M11.991 23.503a.24.24 0 00-.244.248.24.24 0 00.244.249.24.24 0 00.245-.249.24.24 0 00-.22-.247l-.025-.001zM9.671 5.365a1.697 1.697 0 011.099 2.132l-.071.172-.016.04-.018.054c-.07.16-.104.32-.104.498-.035.71.47 1.279 1.186 1.314h.366c1.309.053 2.338 1.173 2.286 2.523-.052 1.332-1.152 2.38-2.478 2.327h-.174c-.715.018-1.274.64-1.239 1.368 0 .124.018.23.053.337.209.373.54.658.96.8.75.23 1.517-.125 1.9-.782l.018-.035c.402-.64 1.17-.96 1.92-.711.854.284 1.378 1.226 1.099 2.167a1.661 1.661 0 01-2.077 1.102 1.711 1.711 0 01-.907-.711l-.017-.035c-.2-.323-.463-.58-.851-.711l-.056-.018a1.646 1.646 0 00-1.954.746 1.66 1.66 0 01-1.065.764 1.677 1.677 0 01-1.989-1.279c-.209-.906.332-1.83 1.257-2.043a1.51 1.51 0 01.296-.035h.018c.68-.071 1.151-.622 1.116-1.333a1.307 1.307 0 00-.227-.693 2.515 2.515 0 01-.366-1.403 2.39 2.39 0 01.366-1.208c.14-.195.21-.444.227-.693.018-.71-.506-1.261-1.186-1.332l-.07-.018a1.43 1.43 0 01-.299-.07l-.05-.019a1.7 1.7 0 01-1.047-2.114 1.68 1.68 0 012.094-1.101zm-5.575 10.11c.26-.264.639-.367.994-.27.355.096.633.379.728.74.095.362-.007.748-.267 1.013-.402.41-1.053.41-1.455 0a1.062 1.062 0 010-1.482zm14.845-.294c.359-.09.738.024.992.297.254.274.344.665.237 1.025-.107.36-.396.634-.756.718-.551.128-1.1-.22-1.23-.781a1.05 1.05 0 01.757-1.26zm-.064-4.39c.314.32.49.753.49 1.206 0 .452-.176.886-.49 1.206-.315.32-.74.5-1.185.5-.444 0-.87-.18-1.184-.5a1.727 1.727 0 010-2.412 1.654 1.654 0 012.369 0zm-11.243.163c.364.484.447 1.128.218 1.691a1.665 1.665 0 01-2.188.923c-.855-.36-1.26-1.358-.907-2.228a1.68 1.68 0 011.33-1.038c.593-.08 1.183.169 1.547.652zm11.545-4.221c.368 0 .708.2.892.524.184.324.184.724 0 1.048a1.026 1.026 0 01-.892.524c-.568 0-1.03-.47-1.03-1.048 0-.579.462-1.048 1.03-1.048zm-14.358 0c.368 0 .707.2.891.524.184.324.184.724 0 1.048a1.026 1.026 0 01-.891.524c-.569 0-1.03-.47-1.03-1.048 0-.579.461-1.048 1.03-1.048zm10.031-1.475c.925 0 1.675.764 1.675 1.706s-.75 1.705-1.675 1.705-1.674-.763-1.674-1.705c0-.942.75-1.706 1.674-1.706zm-2.626-.684c.362-.082.653-.356.761-.718a1.062 1.062 0 00-.238-1.028 1.017 1.017 0 00-.996-.294c-.547.14-.881.7-.752 1.257.13.558.675.907 1.225.783zm0 16.876c.359-.087.644-.36.75-.72a1.062 1.062 0 00-.237-1.019 1.018 1.018 0 00-.985-.301 1.037 1.037 0 00-.762.717c-.108.361-.017.754.239 1.028.245.263.606.377.953.305l.043-.01zM17.19 3.5a.631.631 0 00.628-.64c0-.355-.279-.64-.628-.64a.631.631 0 00-.628.64c0 .355.28.64.628.64zm-10.38 0a.631.631 0 00.628-.64c0-.355-.28-.64-.628-.64a.631.631 0 00-.628.64c0 .355.279.64.628.64zm-5.182 7.852a.631.631 0 00-.628.64c0 .354.28.639.628.639a.63.63 0 00.627-.606l.001-.034a.62.62 0 00-.628-.64zm5.182 9.13a.631.631 0 00-.628.64c0 .355.279.64.628.64a.631.631 0 00.628-.64c0-.355-.28-.64-.628-.64zm10.38.018a.631.631 0 00-.628.64c0 .355.28.64.628.64a.631.631 0 00.628-.64c0-.355-.279-.64-.628-.64zm5.182-9.148a.631.631 0 00-.628.64c0 .354.279.639.628.639a.631.631 0 00.628-.64c0-.355-.28-.64-.628-.64zm-.384-4.992a.24.24 0 00.244-.249.24.24 0 00-.244-.249.24.24 0 00-.244.249c0 .142.122.249.244.249zM11.991.497a.24.24 0 00.245-.248A.24.24 0 0011.99 0a.24.24 0 00-.244.249c0 .133.108.236.223.247l.021.001zM2.011 6.36a.24.24 0 00.245-.249.24.24 0 00-.244-.249.24.24 0 00-.244.249.24.24 0 00.244.249zm0 11.263a.24.24 0 00-.243.248.24.24 0 00.244.249.24.24 0 00.244-.249.252.252 0 00-.244-.248zm19.995-.018a.24.24 0 00-.245.248.24.24 0 00.245.25.24.24 0 00.244-.25.252.252 0 00-.244-.248z',
}
/* a model's maker by how its name begins; bear-opus and its like are the site's names for Claude models */
const MAKERS = [
  [/^(gpt|chatgpt|codex|o[1-9])/, 'openai'],
  [/^(claude|bear-(opus|sonnet|haiku)|opus|sonnet|haiku)/, 'claude'],
  [/^gemini/, 'gemini'],
  [/^deepseek/, 'deepseek'],
  [/^glm/, 'zhipu'],
]
/** The mark of the maker of the model so named, as a path on a 24-unit square, or '' */
function makerMark(model) {
  const name = String(model ?? '').toLowerCase()
  const maker = MAKERS.find(([begins]) => begins.test(name))
  return maker ? MARKS[maker[1]] : ''
}

/**
 * The drawing kit over one set of files: media.fonts and media.images map
 * names to URLs, media.mark is the bear's path on a 24-unit square.
 */
export function createTickets(media) {
  const art = {}
  let mark
  const ink = '#172943',
    cream = '#fff6e2',
    amber = '#ebc783'
  const labels = [
    '首次调用',
    '全年调用',
    '全年 Token',
    '主力模型',
    '最晚调用',
    '年度称号',
  ]
  const fmt = (n) => n.toLocaleString('en-US')
  const date = (s) => s.slice(5).replace('-', '.')
  const cn = (s) => +s.slice(5, 7) + ' 月 ' + +s.slice(-2) + ' 日'
  const hour = (h) => String(h).padStart(2, '0')
  const model = (name) =>
    name.replace(
      /^gpt-(\d\.\d)-(\w+)$/,
      (_, v, t) => 'GPT-' + v + ' ' + t[0].toUpperCase() + t.slice(1)
    )
  const Song = 'RailSong,RailManrope,serif',
    Sans = 'RailManrope,RailSong,sans-serif',
    Display = 'RailFraunces,RailSong,serif'
  const albumHeight = 2100
  const share = (part, whole) => (whole > 0 ? part / whole : 0)
  let g

  async function load() {
    mark ??= new Path2D(media.mark)
    await Promise.all([
      ...Object.entries(media.fonts).map(async ([name, src]) => {
        const f = new FontFace(name, 'url(' + src + ')', { weight: '400 850' })
        document.fonts.add(f)
        // a face that fails or hangs leaves its words to the next face
        // named, rather than the whole pack unopened
        await Promise.race([
          f.load().catch(() => undefined),
          new Promise((resolve) => setTimeout(resolve, 8000)),
        ])
      }),
      ...Object.entries(media.images).map(async ([key, src]) => {
        const im = new Image()
        im.src = src
        await im.decode()
        // 首次滑过桥梁时，不再临时展开第二幅大图。
        art[key] =
          typeof createImageBitmap === 'function'
            ? await createImageBitmap(im).catch(() => im)
            : im
      }),
    ])
  }
  function canvas(scale, w = 600, h = 900, alpha = false) {
    const el = document.createElement('canvas')
    el.width = Math.round(w * scale)
    el.height = Math.round(h * scale)
    g = el.getContext('2d', { alpha })
    g.scale(el.width / w, el.height / h)
    g.imageSmoothingQuality = 'high'
    return el
  }
  function rect(x, y, w, h, fill) {
    g.fillStyle = fill
    g.fillRect(x, y, w, h)
  }
  function line(x, y, X, Y, stroke, width = 1) {
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(X, Y)
    g.strokeStyle = stroke
    g.lineWidth = width
    g.stroke()
  }
  function circle(x, y, r, fill, stroke, width = 1) {
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    if (fill) {
      g.fillStyle = fill
      g.fill()
    }
    if (stroke) {
      g.strokeStyle = stroke
      g.lineWidth = width
      g.stroke()
    }
  }
  function tone(x, y, x1, y1, ...colors) {
    const grad = g.createLinearGradient(x, y, x1, y1)
    colors.forEach((c, i) => grad.addColorStop(i / (colors.length - 1), c))
    return grad
  }
  function label(
    s,
    x,
    y,
    size,
    face = Sans,
    weight = 600,
    fill = ink,
    align = 'left',
    tracking = 0,
    max = Infinity
  ) {
    g.save()
    g.font = weight + ' ' + size + 'px ' + face
    g.letterSpacing = tracking + 'px'
    g.textAlign = align
    const width = g.measureText(s).width
    const k = Math.min(1, max / Math.max(1, width))
    g.fillStyle = fill
    g.translate(
      x +
        (align === 'center'
          ? (tracking * k) / 2
          : align === 'right'
            ? tracking * k
            : 0),
      y
    )
    g.scale(k, k)
    g.fillText(s, 0, 0)
    g.restore()
    return width * k
  }
  function bear(x, y, w, fill) {
    g.save()
    g.translate(x - w / 2, y - w / 2)
    g.scale(w / 24, w / 24)
    g.fillStyle = fill
    g.fill((mark ??= new Path2D(media.mark)), 'evenodd')
    g.restore()
  }
  function rule(x1, x2, y, stroke, width = 1) {
    line(x1, y, x2, y, stroke, width)
  }
  function light(x, y, w, h, c) {
    g.save()
    g.translate(x, y)
    g.scale(w, h)
    g.beginPath()
    g.moveTo(0, -1)
    for (let i = 0; i < 4; i++) {
      g.quadraticCurveTo(0.06, -0.07, 1, 0)
      g.rotate(Math.PI / 2)
    }
    g.fillStyle = c
    g.fill()
    g.restore()
  }
  function frame(w, h, r = 23) {
    g.save()
    g.lineWidth = 1.2
    g.strokeStyle = tone(
      0,
      0,
      w,
      h,
      '#ffdb9499',
      '#fff7e877',
      '#f4be7388',
      '#fffbeca8'
    )
    g.beginPath()
    g.roundRect(7, 7, w - 14, h - 14, r)
    g.stroke()
    g.restore()
  }
  function values(r) {
    return [
      date(r.firstRequest.date),
      fmt(r.requests),
      fmt(r.tokens),
      model(r.model.name),
      r.latestCall.time,
      r.title,
    ]
  }
  function pack(r, scale = 2) {
    const el = canvas(scale)
    g.drawImage(art.curve, 0, 0, 600, 900)
    const gold = tone(
      125,
      0,
      425,
      82,
      '#eed19b',
      '#ffefc0',
      '#e5af65',
      '#fff0ba'
    )
    bear(163, 601.7, 29, '#ffdb86')
    g.save()
    g.shadowColor = '#000e2f99'
    g.shadowOffsetY = 2 * scale
    g.shadowBlur = 3 * scale
    const y = 25
    label(
      r.year + '  年度闪卡',
      300,
      y + 66,
      25,
      Sans,
      620,
      '#f7db9f',
      'center',
      3
    )
    rule(127, 182, y + 56, amber, 1.4)
    rule(418, 473, y + 56, amber, 1.4)
    light(121, y + 56, 6, 7, amber)
    light(479, y + 56, 6, 7, amber)
    label('小熊夜车', 300, y + 166, 91, Song, 770, cream, 'center', 10)
    label(r.name, 300, y + 225, 29, Sans, 560, gold, 'center', 1, 334)
    g.restore()
    frame(600, 900, 6)
    return el
  }
  function stub(r) {
    rect(
      0,
      800,
      600,
      100,
      tone(0, 802, 0, 900, '#ede1cc', '#faf3e5', '#f9f3e8', '#f5ebd9')
    )
    rule(0, 600, 800, amber, 3)
    g.save()
    g.setLineDash([7, 6])
    rule(0, 600, 807, '#9b704160', 1.2)
    g.restore()
    bear(59, 851, 43, ink)
    label('小熊API', 92, 860, 25, Song, 730, ink, 'left', 0.6)
    label(r.year, 207, 860, 24, Sans, 620)
    label(r.name, 562, 861, 26, Sans, 630, ink, 'right', 0.4, 255)
  }
  // 模型厂商的单色图形取自 @lobehub/icons 5.22（MIT），与旧版主力模型卡相同。
  const makers = {}
  function maker(x, y, w, name, fill = cream) {
    const d = makerMark(name)
    if (!d) {
      return
    }
    g.save()
    g.fillStyle = fill
    g.translate(x, y)
    g.scale(w / 24, w / 24)
    g.fill((makers[d] ??= new Path2D(d)), 'evenodd')
    g.restore()
  }
  function sky(r, i, small = false) {
    const value = values(r)[i]
    if (small) {
      const y = 271
      label(labels[i], 300, 115, 81, Sans, 700, cream, 'center', 2, 544)
      if (i === 5) {
        label(value, 300, y - 4, 121, Song, 740, cream, 'center', 6, 548)
      } else if (i === 3) {
        label(value, 300, y - 16, 93, Display, 560, cream, 'center', -1.3, 548)
      } else if (i === 1) {
        const w = label(
          value,
          270,
          y,
          142,
          Display,
          500,
          cream,
          'center',
          -4,
          426
        )
        label('次', 270 + w / 2 + 13, y - 5, 61, Song, 705, cream)
      } else {
        label(
          value,
          300,
          i === 2 ? y - 13 : y,
          i === 2 ? 108 : 142,
          Display,
          500,
          cream,
          'center',
          i === 2 ? -2 : -4,
          539
        )
      }
      return
    }
    const w = label(labels[i], 41, 80, 33, Song, 700, cream, 'left', 3)
    const extra =
      i === 0 ? r.firstRequest.time : i === 4 ? cn(r.latestCall.date) : ''
    if (extra) {
      rule(w + 63, w + 107, 67, amber, 1.8)
      label(extra, w + 128, 78, 26, Sans, 590, cream, 'left', 0.3)
    }
    if (i === 3 && makerMark(r.model.name)) {
      rule(w + 63, w + 107, 67, amber, 1.8)
      maker(w + 128, 44, 44, r.model.name)
    }
    if (i === 5) {
      label(value, 37, 210, 106, Song, 750, cream, 'left', 8, 526)
    } else if (i === 3) {
      label(value, 38, 188, 88, Display, 500, cream, 'left', -1.4, 520)
    } else if (i === 2) {
      label(value, 39, 187, 102, Display, 470, cream, 'left', -1.6, 520)
    } else {
      const w = label(
        value,
        34,
        214,
        145,
        Display,
        450,
        cream,
        'left',
        -4,
        i === 1 ? 450 : 530
      )
      if (i === 1) {
        label('次', 51 + w, 211, 40, Song, 670, cream)
      }
    }
  }
  function front(r, i, scale = 2, print = true, scenery = false) {
    const el = canvas(scale)
    const im = i < 3 ? art.dusk : art.dawn
    g.drawImage(
      im,
      ((i % 3) * im.width) / 3,
      0,
      im.width / 3,
      im.height,
      0,
      0,
      600,
      800
    )
    if (!scenery) {
      sky(r, i)
    }
    stub(r)
    if (print) {
      frame(600, 900)
    }
    return el
  }
  // 移动时从原画连续取两站，同一排的海岸中间没有裁切线。
  function journey(r, left, scale) {
    const el = canvas(scale, 1200, 800)
    if (left === 2) {
      const a = art.dusk,
        b = art.dawn
      g.drawImage(
        a,
        (a.width * 2) / 3,
        0,
        a.width / 3,
        a.height,
        0,
        0,
        600,
        800
      )
      g.drawImage(b, 0, 0, b.width / 3, b.height, 600, 0, 600, 800)
    } else {
      const im = left < 3 ? art.dusk : art.dawn
      g.drawImage(
        im,
        ((left % 3) * im.width) / 3,
        0,
        (im.width * 2) / 3,
        im.height,
        0,
        0,
        1200,
        800
      )
    }
    sky(r, left)
    g.save()
    g.translate(600, 0)
    sky(r, left + 1)
    g.restore()
    el.className = 'journey'
    return el
  }
  // 梁柱独立于两侧画面，经过窗口时挡住不同高度的两根铁轨。
  function bridge(scale) {
    const el = canvas(scale, 360, 800, true)
    const black = '#070e20'
    rect(
      0,
      0,
      360,
      800,
      tone(
        0,
        0,
        360,
        0,
        '#07102600',
        '#07112657',
        black,
        '#07112657',
        '#07102600'
      )
    )
    g.save()
    for (const dir of [1, -1]) {
      g.save()
      g.translate(180, 0)
      g.scale(dir, 1)
      g.fillStyle = black
      const shape = new Path2D('M-2 0H179Q57 72 50 206V800H-2Z')
      g.fill(shape)
      const rib = new Path2D('M163 1Q37 61 33 206V800')
      g.strokeStyle = '#456580'
      g.lineWidth = 2.5
      g.stroke(rib)
      g.strokeStyle = '#b69152'
      g.lineWidth = 1.3
      g.translate(-6, 0)
      g.stroke(rib)
      g.restore()
    }
    for (let y = 100; y < 800; y += 78) {
      circle(180, y, 6, '#253750', '#0d192b', 2)
      circle(178, y - 2, 3, '#45617b')
    }
    rect(115, 644, 130, 13, '#2d3952')
    rule(116, 244, 644, '#efc989', 2)
    rule(116, 244, 659, '#b39063', 1.5)
    g.restore()
    el.className = 'bridge'
    return el
  }

  const accents = [
    '#a44026',
    '#87435a',
    '#32568c',
    '#196a62',
    '#56467c',
    '#ac492b',
  ]

  // 票背右上角的小景与正面一一对应。横线跟着远山、房顶和水面走。
  function engraving(i, x, y, w, c) {
    g.save()
    g.translate(x, y)
    g.scale(w / 240, w / 240)
    g.lineCap = 'round'
    g.lineJoin = 'round'
    g.strokeStyle = c
    g.fillStyle = c
    function pen(d, sw = 2, f) {
      const path = new Path2D(d)
      if (f) {
        g.fillStyle = f
        g.fill(path)
      }
      if (sw) {
        g.lineWidth = sw
        g.stroke(path)
      }
    }
    function hatch(x, h, span, n, slope = 0) {
      for (let k = 0; k < n; k++) {
        line(x - k * slope, h + k * 4, x + span + k * slope, h + k * 4, c, 1.55)
      }
    }
    function peak() {
      pen(
        'M5 91L44 70L57 72L94 51L107 54L139 28L155 34L184 61L195 59L231 90M61 87L102 65L118 66L139 28L146 46L155 34L169 63L184 61M145 51L158 79L193 89M95 58L71 76M47 84L73 75L110 59M112 73L130 55L118 77M123 84L139 66L149 83M50 88L69 82M133 86L143 77M155 58L161 69M173 70L207 85M15 92H94M109 92H223'
      )
      pen(
        'M130 44L120 61L113 57L101 64ZM165 51L195 78L177 70L167 68ZM40 76L56 74L25 83Z',
        0,
        c
      )
    }
    if (i === 0) {
      circle(146, 58, 31, null, c, 2.4)
      for (let k = 0; k < 15; k++) {
        const a = ((k - 1) * Math.PI) / 12
        line(
          146 + Math.cos(a) * 38,
          58 - Math.sin(a) * 38,
          146 + Math.cos(a) * (k % 2 ? 44 : 51),
          58 - Math.sin(a) * (k % 2 ? 44 : 51),
          c,
          1.6
        )
      }
      pen(
        'M12 69L36 62L48 67M85 69H223M97 61H111M172 63H213M193 55H228M178 47H191'
      )
      pen('M64 21V73H26Q48 59 64 21ZM72 30Q76 57 95 73H72Z', 2.2, '#f8efdf')
      pen('M19 78H101L91 86H33Z', 0, c)
      pen(
        'M10 92H133M148 92H200M111 81H125M143 81H164M172 81H224M27 99H76M98 99H169M130 74H157'
      )
    } else if (i === 1) {
      pen(
        'M6 90H232M116 17V4M97 88V47H103V32H109V19H123V32H129V47H135V89M102 47H130M104 38H128M108 27H124M108 88V55H123V88M116 57V87M87 89V66H61V89M60 65L74 53L88 65M18 88V74H53V88M13 73L37 63L56 73M142 89V61H184V88M139 60L163 46L187 60M193 88V70H218V88M191 69L205 61L221 69',
        2.4
      )
      for (const n of [
        24, 33, 42, 67, 75, 82, 149, 158, 167, 176, 199, 207, 214,
      ]) {
        line(n, 76, n, 85, c, 3)
      }
      hatch(48, 96, 155, 2, -23)
      hatch(146, 67, 34, 2)
      pen('M11 51H36M30 44H61M54 38H88M172 31H224M148 24H191M122 12H140')
    } else if (i === 2) {
      peak()
      pen('M62 43Q103 14 185 2M80 38Q130 16 169 10')
      light(59, 45, 10, 13, c)
      light(212, 47, 5, 8, c)
      light(38, 27, 4, 6, c)
      pen('M58 99H169M18 98H36M182 98H198')
    } else if (i === 3) {
      peak()
      pen(
        'M15 38C36 7 92 51 126 6M17 45C50 15 63 64 126 14M162 12C177 26 220 10 231 35M191 26Q224 25 228 42'
      )
      for (const [x, h] of [
        [14, 31],
        [31, 52],
        [214, 32],
        [224, 44],
      ]) {
        g.save()
        g.translate(x, 94)
        g.scale(h / 55, h / 55)
        pen('M0-55L-10-29H-6L-16-11H-9L-19 0H19L9-11H16L6-29H10Z', 0, c)
        g.restore()
      }
      hatch(80, 97, 90, 2, -10)
    } else if (i === 4) {
      pen(
        'M5 92H91L116 80L154 77L162 69L188 72L203 82L215 84L235 92M73 99H214M4 74H26M65 85H85M26 82H43M33 64L78 55L114 56M55 45L146 32L55 25'
      )
      pen(
        'M146 77L151 39H164L169 70M145 38H170M149 37V23H166V37M145 22L157 11L170 22ZM157 10V4M156 27V32M162 27V32M171 68V55L181 48L191 55V71M173 56H192M177 69V62H182V69',
        2.5
      )
      pen('M148 54H166L167 64H147ZM144 21H171L157 10Z', 0, c)
      hatch(39, 94, 19, 2)
      light(26, 33, 6, 9, c)
      light(205, 33, 5, 7, c)
      pen('M202 9Q213 24 194 26Q207 35 215 20Q218 9 202 9Z', 0, c)
    } else {
      pen(
        'M9 73H229M24 81H95M127 81H158M191 81H218M35 89H78M89 89H139M157 89H196M68 97H104M126 97H178M10 60L42 49L78 64L92 62M147 65L169 58L178 60L205 49L227 51M83 73A35 35 0 0 1 153 73'
      )
      hatch(104, 53, 30, 5, 3)
      for (const [x, y, r] of [
        [58, 10, 1.25],
        [129, 17, 0.86],
        [175, 29, 0.6],
      ]) {
        g.save()
        g.translate(x, y)
        g.scale(r, r)
        pen('M0 0Q15-2 21 10Q26-2 44 0Q31 2 21 16Q12 2 0 0Z', 1.2, c)
        g.restore()
      }
    }
    g.restore()
  }
  function paper() {
    rect(
      0,
      0,
      600,
      900,
      tone(0, 0, 510, 840, '#f5e7d0', '#fff8eb', '#f9f0df', '#f4e6cf')
    )
    // 细线沿一个周期起伏，印色很浅，给文字留空。
    g.save()
    g.lineWidth = 0.75
    g.strokeStyle = '#a771331d'
    for (let j = 0; j < 26; j++) {
      g.beginPath()
      g.moveTo(0, 12 + j * 2.5)
      g.bezierCurveTo(132, 110 - j * 3, 270, 10 - j * 2, 382, -8 + j * 2)
      g.quadraticCurveTo(500, 82 - j * 3, 600, 9 + j * 3)
      g.stroke()
    }
    g.strokeStyle = '#99663588'
    g.lineWidth = 1.35
    g.beginPath()
    g.roundRect(14, 14, 572, 772, 15)
    g.stroke()
    g.lineWidth = 1
    g.beginPath()
    g.roundRect(20, 20, 560, 760, 9)
    g.stroke()
    g.restore()
  }
  function reverseData(r, i) {
    const m = r.model,
      f = r.firstRequest,
      k = r.peak,
      p = r.peakHour,
      l = r.latestCall
    const active = r.activeDays + ' 天',
      high = fmt(k.requests) + ' 次'
    return [
      [
        date(f.date) + '  ' + f.time,
        ['首个模型', f.model],
        ['活跃天数', active],
        ['最长连续调用', r.streak + ' 天'],
      ],
      [
        fmt(r.requests) + ' 次',
        ['最忙的一天', cn(k.date)],
        ['当天调用', high],
        ['活跃天数', active],
      ],
      [
        fmt(r.tokens),
        ['输入', fmt(r.promptTokens)],
        ['其中缓存命中', fmt(r.cacheTokens)],
        ['输出', fmt(r.completionTokens)],
      ],
      [
        m.name,
        ['调用次数', fmt(m.requests) + ' 次'],
        ['使用天数', m.days + ' 天'],
        ['Token', fmt(m.tokens)],
      ],
      [
        date(l.date) + '  ' + l.time,
        ['调用模型', l.model],
        ['最忙时段', hour(p) + ':00–' + hour(p) + ':59'],
        ['该时段共调用', fmt(r.hours[p]) + ' 次'],
      ],
      [
        r.title,
        ['活跃天数', active],
        ['最长连续调用', r.streak + ' 天'],
        ['用过的模型', r.models + ' 种'],
      ],
    ][i]
  }
  function description(r, i, back) {
    if (!back) {
      if (i === 0) {
        return cn(r.firstRequest.date) + ' ' + r.firstRequest.time
      }
      if (i === 1) {
        return fmt(r.requests) + ' 次'
      }
      if (i === 4) {
        return cn(r.latestCall.date) + ' ' + r.latestCall.time
      }
      return values(r)[i]
    }
    let note = ''
    if (i === 1 && r.biggest) {
      note =
        '，单次最高 ' + fmt(r.biggest.tokens) + ' Token，' + r.biggest.model
    }
    if (i === 2) {
      note =
        '，缓存占输入 ' +
        (100 * share(r.cacheTokens, r.promptTokens)).toFixed(1) +
        '%'
    }
    if (i === 3) {
      note =
        '，占全年 Token ' +
        (100 * share(r.model.tokens, r.tokens)).toFixed(1) +
        '%'
    }
    if (i === 5) {
      note = '，' + closing(r).join(' ')
    }
    return reverseData(r, i).flat().join('，') + note
  }
  function closing(r) {
    if (r.title === '守夜人') {
      return ['凌晨五点前有调用', r.lateNights + ' 天']
    }
    if (r.title === '冲刺手') {
      return ['单日最高', fmt(r.peak.requests) + ' 次']
    }
    if (r.title === '周末党') {
      return ['周末调用占', Math.round(100 * r.weekendShare) + '%']
    }
    return ['全年调用', fmt(r.requests) + ' 次']
  }
  function chart(r, i, c) {
    function axis(useHours) {
      label(
        useHours ? '00:00' : date(r.firstRequest.date),
        54,
        744,
        25,
        Sans,
        590
      )
      label(
        useHours ? '23:00' : date(r.through),
        546,
        744,
        25,
        Sans,
        590,
        ink,
        'right'
      )
    }
    if (i === 0) {
      const hourly = r.daily.length === 1
      label(hourly ? '有调用的时段' : '有调用的日子', 54, 601, 31, Song, 710, c)
      train(hourly ? r.hours : r.daily, 52, 631, 496, 65, c, true)
      axis(hourly)
    } else if (i === 1 && r.biggest) {
      label('单次最高 Token', 54, 601, 31, Song, 710, c)
      label(
        fmt(r.biggest.tokens),
        53,
        692,
        60,
        Display,
        500,
        ink,
        'left',
        -1,
        254
      )
      label(r.biggest.model, 544, 692, 29, Sans, 630, ink, 'right', 0, 224)
    } else if (i === 1 || i === 4) {
      label(i === 1 ? '每日调用' : '各小时调用', 54, 601, 31, Song, 710, c)
      const a = i === 1 ? r.daily : r.hours,
        max = Math.max(...a),
        w = 486 / a.length
      rule(55, 545, 698, '#b29464', 2)
      a.forEach((v, n) => {
        if (!v) {
          return
        }
        const h = Math.max(3, (v / max) * 89)
        const bar = Math.min(w * 0.78, 13)
        g.beginPath()
        g.roundRect(57 + w * (n + 0.5) - bar / 2, 697 - h, bar, h, [
          bar / 2,
          bar / 2,
          0,
          0,
        ])
        g.fillStyle = v === max ? c : ink
        g.fill()
      })
      axis(i === 4)
    } else if (i === 2 || i === 3) {
      const t =
        i === 2
          ? share(r.cacheTokens, r.promptTokens)
          : share(r.model.tokens, r.tokens)
      label(i === 2 ? '缓存占输入' : '占全年 Token', 54, 612, 31, Song, 710, c)
      label(
        (100 * t).toFixed(1) + '%',
        546,
        614,
        49,
        Display,
        520,
        ink,
        'right'
      )
      g.save()
      g.beginPath()
      g.roundRect(54, 655, 492, 40, 18)
      g.clip()
      rect(54, 654, 492, 42, '#e1d6be')
      rect(54, 654, 492 * t, 42, c)
      for (let n = 1; n < 40; n++) {
        line(54 + 12.3 * n, 654, 54 + 12.3 * n, 697, '#fff6e697', 1)
      }
      g.restore()
      for (let n = 0; n <= 20; n++) {
        line(54 + 24.6 * n, 703, 54 + 24.6 * n, n % 5 === 0 ? 721 : 712, c, 1.8)
      }
    } else {
      const note = closing(r)
      label(note[0], 300, 608, 31, Song, 690, c, 'center', 2)
      label(note[1], 300, 702, 72, Display, 570, ink, 'center', 2, 238)
      for (const dir of [1, -1]) {
        g.save()
        g.translate(300, 674)
        g.scale(dir, 1)
        for (let j = 0; j < 4; j++) {
          g.beginPath()
          g.moveTo(148, 7 + j * 9)
          g.quadraticCurveTo(166, -20 + j * 11, 203 - j * 7, -21 + j * 11)
          g.lineTo(244 - j * 12, -21 + j * 11)
          g.strokeStyle = c
          g.lineWidth = 3.5
          g.stroke()
        }
        if (note[1].length <= 4) {
          light(121, 1, 7, 12, c)
        }
        g.restore()
      }
    }
  }
  function back(r, i, scale = 2) {
    const el = canvas(scale),
      c = accents[i]
    const [v, ...rows] = reverseData(r, i)
    paper()
    label(labels[i], 51, 107, 38, Song, 760, c, 'left', 3)
    engraving(i, 335, 43, 216, c)
    label(
      v,
      49,
      222,
      i === 3 ? 67 : 80,
      i === 5 ? Song : i === 3 ? Sans : Display,
      i === 5 ? 760 : i === 3 ? 620 : 520,
      ink,
      'left',
      i === 5 ? 5 : -1,
      500
    )
    for (const y of [268, 539]) {
      rule(52, 281, y, c, 1.8)
      rule(319, 548, y, c, 1.8)
      light(300, y, 11, 8, c)
    }
    rows.forEach(([k, n], j) => {
      const y = 338 + j * 82
      const w = label(k, 53, y, 31, Sans, 580, ink)
      label(
        n,
        547,
        y,
        i === 0 && j === 0 ? 29 : 34,
        Sans,
        680,
        ink,
        'right',
        0,
        475 - w
      )
      if (j < 2) {
        g.save()
        g.setLineDash([3, 5])
        rule(53, 547, y + 29, '#11324d58', 1.2)
        g.restore()
      }
    })
    chart(r, i, c)
    stub(r)
    return el
  }

  // 每扇客窗按日历或小时排序，点灯的窗对应有调用的日子或时段。
  function train(days, x, y, w, h, paint, stamp = false) {
    g.save()
    g.translate(x, y)
    g.scale(h / 100, h / 100)
    w *= 100 / h
    const span = Math.min((w - 110) / days.length, 56)
    const length = days.length * span + 110
    const left = (w - length) / 2,
      body = stamp ? paint : '#8e2c25',
      gold = stamp ? '#fcf2df' : '#f8d692'
    rule(0, w, 88, stamp ? ink : '#544133', 2.4)
    rule(8, w - 8, 94, '#947353', 1.4)
    g.translate(left, 0)
    for (let i = 0; i <= Math.floor((length - 66) / 110); i++) {
      const x =
        24 + (i * (length - 66)) / Math.max(1, Math.floor((length - 66) / 110))
      circle(x, 78, 8, ink)
      circle(x + 20, 78, 8, ink)
      rule(x - 10, x + 30, 74, ink, 6)
    }
    const b = length - 76
    g.beginPath()
    g.moveTo(0, 69)
    g.lineTo(0, 28)
    g.quadraticCurveTo(0, 16, 17, 16)
    g.lineTo(b, 16)
    g.bezierCurveTo(b + 38, 16, length, 54, length, 70)
    g.quadraticCurveTo(length, 78, b + 54, 78)
    g.lineTo(8, 78)
    g.quadraticCurveTo(0, 78, 0, 69)
    g.closePath()
    g.fillStyle = body
    g.fill()
    g.save()
    g.clip()
    rect(0, 27, length, 28, stamp ? '#e4d8c1' : ink)
    rect(b, 15, 84, 65, body)
    g.beginPath()
    g.moveTo(b + 8, 28)
    g.lineTo(b + 43, 28)
    g.lineTo(b + 71, 51)
    g.lineTo(b + 8, 51)
    g.closePath()
    g.fillStyle = stamp ? ink : '#e6b665'
    g.fill()
    rule(0, length, 62, gold, 3.2)
    rule(0, length, 69, gold, 1.6)
    const lit = tone(0, 23, 0, 54, '#ffd466', '#ffffd6', '#ffe99b')
    days.forEach((calls, j) => {
      const width = span * 0.78
      g.beginPath()
      g.roundRect(
        16 + j * span + (span - width) / 2,
        28,
        width,
        26,
        Math.min(4, width / 2)
      )
      g.fillStyle = stamp ? (calls ? body : '#e4d8c1') : calls ? lit : '#354661'
      g.fill()
      if (stamp && !calls) {
        g.strokeStyle = body + '69'
        g.lineWidth = 1
        g.stroke()
      }
    })
    g.restore()
    line(b - 40, 16, b - 50, 7, ink, 2)
    line(b - 50, 7, b - 16, -3, ink, 2)
    rule(b - 22, b - 6, -3, ink, 2)
    circle(length - 7, 63, 4, gold)
    g.restore()
  }

  function colophon(r) {
    rect(0, 0, 1800, 300, tone(0, 0, 0, 300, '#efe2c4', '#fff7e4', '#f5e8d0'))
    rule(0, 1800, 0, amber, 5)
    g.save()
    g.setLineDash([15, 12])
    rule(0, 1800, 15, '#9a6d43aa', 2)
    g.restore()
    bear(93, 105, 95, ink)
    label('小熊API', 157, 127, 65, Song, 760)
    label(r.year, 448, 128, 63, Sans, 670)
    label(
      '活跃 ' + r.activeDays + ' 天',
      918,
      129,
      72,
      Sans,
      680,
      ink,
      'center'
    )
    label(r.name, 1740, 129, 68, Sans, 690, ink, 'right', 0.1, 540)
    train(r.daily, 60, 161, 1680, 109)
  }

  function album(r, scale = 1.2) {
    const el = canvas(scale, 1800, albumHeight)
    // 只延展最上方的空白天色，底下的地平线、车和桥照原比例落位。
    for (const [j, im] of [art.dusk, art.dawn].entries()) {
      g.drawImage(im, 0, 0, im.width, im.height / 8, 0, 900 * j, 1800, 200)
      g.drawImage(
        im,
        0,
        im.height / 8,
        im.width,
        (im.height * 7) / 8,
        0,
        900 * j + 200,
        1800,
        700
      )
    }
    for (let n = 0; n < 6; n++) {
      g.save()
      g.translate((n % 3) * 600, n < 3 ? 0 : 900)
      sky(r, n, true)
      g.restore()
    }
    g.translate(0, 1800)
    colophon(r)
    return el
  }
  function unlit(r, scale) {
    const el = canvas(scale, 1800, 300)
    colophon({ ...r, daily: r.daily.map(() => 0) })
    el.setAttribute('aria-hidden', 'true')
    return el
  }

  // 日历的日期直接来自日序列。只有一天的样本展开为该日的 24 小时。
  function calendarData(r) {
    const hourly = r.daily.length === 1
    const calls = hourly ? r.hours : r.daily
    const start = Date.parse(r.firstRequest.date)
    const days = [],
      rows = []
    // 报表每小时更新一次。年底定稿以后，没有哪一天或哪一小时还在统计。
    const { date: through, hour: cut, final } = r.clock
    for (const [i, count] of calls.entries()) {
      const d = new Date(start + (hourly ? 0 : i * 86400000))
      const day = d.getUTCDate()
      const month = d.getUTCMonth() + 1
      const dateKey = d.toISOString().slice(0, 10)
      const today = !final && dateKey === through
      const pending = today && hourly && i > cut && !count
      const partial = today && (!hourly || i >= cut) && !pending
      const date = hourly
        ? partial
          ? hour(i) + ' 时'
          : hour(i) + ':00–' + hour(i) + ':59'
        : cn(dateKey)
      if (!i || (hourly ? i % 8 === 0 : [1, 11, 21].includes(day))) {
        rows.push([])
      }
      const caption = pending
        ? '尚未统计'
        : (partial ? '暂计' : '调用') + ' ' + fmt(count) + ' 次'
      const v = {
        i,
        month,
        date,
        count,
        partial,
        pending,
        num: hour(hourly ? i : day),
        description: date + '，' + caption,
      }
      days.push(v)
      rows.at(-1).push(v)
    }
    const peak = calls.indexOf(Math.max(...calls))
    // 每月按 1、11、21 日分节，月底那节可能有 11 天。十月中旬就开始的记录要排八节车厢，
    // 车厢随之缩小，日历仍落在同一张纸上。
    const cols = hourly ? 8 : Math.max(10, ...rows.map((row) => row.length))
    const dx = hourly ? 66 : 480 / cols,
      dy = hourly ? 148 : Math.min(65, 390 / Math.max(1, rows.length - 1))
    const x0 = hourly ? 36 : 89,
      y0 = hourly ? 239 : 196
    for (const [k, row] of rows.entries()) {
      const first = cols - row.length
      row.forEach((d, j) => {
        d.x = x0 + (j + first + 0.5) * dx
        d.y = y0 + k * dy
        d.w = dx
        d.h = hourly ? 100 : dy
        d.row = k
      })
    }
    return { days, rows, peak, hourly, cols, x0, dy }
  }
  // 车身和玻璃只印一次。滑动时仅更新选框、日期与调用次数。
  function calendar(r, data, selected, scale = 2, editable = false) {
    const { days, rows, hourly, cols, x0, dy } = data
    const page = canvas(scale, 600, 700)
    const border = '#edbf84',
      hull = '#102440'
    rect(0, 0, 600, 700, tone(0, 0, 365, 720, '#0e2642', '#0b1d37', '#102c4a'))
    g.beginPath()
    g.roundRect(9, 9, 582, 682, 12)
    g.lineWidth = 1.35
    g.strokeStyle = '#d7aa588c'
    g.stroke()
    function panel(x, y, w, h, r, fill, stroke, sw = 1) {
      g.beginPath()
      g.roundRect(x, y, w, h, r)
      if (fill) {
        g.fillStyle = fill
        g.fill()
      }
      if (stroke) {
        g.strokeStyle = stroke
        g.lineWidth = sw
        g.stroke()
      }
    }
    function car(row) {
      const cy = row[0].y
      const first = (cols - row.length) * 48
      const head = first >= 150
      const total = cols * 48
      const axle = '#ae8955'
      g.save()
      g.translate(x0, cy)
      g.scale(row[0].w / 48, row[0].w / 48)
      for (const x of [18, 37, total - 42, total - 23]) {
        circle(x, 19, 6.3, axle)
        circle(x, 19, 2.5, ink)
      }
      rule(4, 51, 19, axle, 2)
      rule(total - 57, total - 5, 19, axle, 2)
      rule(-2, total + 2, 25.5, axle, 1)
      g.beginPath()
      if (head) {
        g.moveTo(-6, 8)
        g.bezierCurveTo(10, -8, 28, -20, 74, -24)
      } else {
        g.moveTo(-4, 9)
        g.lineTo(-4, -16)
        g.quadraticCurveTo(-4, -24, 6, -24)
      }
      g.lineTo(total - 6, -24)
      g.quadraticCurveTo(total + 4, -24, total + 4, -16)
      g.lineTo(total + 4, 10)
      g.quadraticCurveTo(total + 4, 17, total - 3, 17)
      g.lineTo(2, 17)
      if (head) {
        g.quadraticCurveTo(-12, 17, -6, 8)
      } else {
        g.quadraticCurveTo(-4, 17, -4, 9)
      }
      g.closePath()
      g.fillStyle = tone(0, -24, 0, 17, '#3d5264', hull, '#08182e', '#0d223b')
      g.fill()
      g.strokeStyle = border
      g.lineWidth = 1.6
      g.stroke()
      g.save()
      g.clip()
      if (head) {
        g.beginPath()
        g.moveTo(5, 2)
        g.lineTo(31, -15)
        g.lineTo(73, -17)
        g.lineTo(66, 0)
        g.quadraticCurveTo(41, -1, 5, 2)
        g.fillStyle = amber
        g.fill()
        line(39, -18, 33, 2, hull, 3)
        circle(0, 8, 6, amber)
        circle(first - 31, -4, 17.5, amber)
        bear(first - 31, -4, 23, ink)
        for (let k = 0; k < 3; k++) {
          rule(80 + k * 5, first - 62, -10 + k * 6, amber, 1.7)
        }
      }
      rule(0, total, -21.5, border, 1)
      rule(0, total, 14.2, border, 1.5)
      g.restore()
      const shine = tone(0, -18, 0, 12, '#ffd17a', '#fff6cb', '#ffdb87')
      const pane = tone(0, -18, 0, 12, '#1c344f', '#223b55', '#182e48')
      for (const [k, d] of row.entries()) {
        const x = first + k * 48 + 24
        if (d.count) {
          const gl = g.createRadialGradient(x, -3, 6, x, -3, 30)
          gl.addColorStop(0, '#ffbf59b8')
          gl.addColorStop(1, '#ffcb6600')
          rect(x - 32, -33, 64, 58, gl)
        }
        if (d.pending) {
          g.save()
          g.setLineDash([4, 3])
          panel(x - 19, -18, 38, 30, 5, null, '#95a7ba', 1.2)
          g.restore()
        } else {
          panel(x - 19, -18, 38, 30, 5, d.count ? shine : pane)
        }
        label(
          d.num,
          x,
          6,
          23.5,
          Sans,
          720,
          d.count ? ink : '#bbc7d6',
          'center',
          0.1,
          36
        )
      }
      g.restore()
    }
    let priorMonth = 0
    for (const row of rows) {
      const { month, y } = row[0]
      if (!hourly) {
        if (priorMonth !== month) {
          priorMonth = month
          label(month + '月', 44, y + 5, 23.5, Sans, 690, cream, 'center', -0.5)
        } else {
          line(44, y - (dy * 32) / 65, 44, y + (dy * 27) / 65, amber, 1.35)
          circle(44, y, 4.4, ink, amber, 1.5)
        }
      }
      car(row)
    }
    if (hourly) {
      label('00:00', 33, 185, 21, Sans, 600, amber)
      if (days.some((d) => d.pending)) {
        g.save()
        g.setLineDash([5, 4])
        panel(364, 587, 31, 23, 4, null, '#95a7ba', 1.6)
        g.restore()
        label('尚未统计', 413, 608, 25, Sans, 640, cream)
      } else {
        label('23:59', 566, 607, 21, Sans, 600, amber, 'right')
      }
      for (const k of [0, 1]) {
        const y = (rows[k][0].y + rows[k + 1][0].y) / 2
        light(300, y, 7, 8, amber)
        rule(56, 278, y, amber, 1)
        rule(322, 544, y, amber, 1)
      }
    }
    label(
      hourly ? '一小时一窗' : '一日一窗',
      33,
      56,
      32,
      Song,
      720,
      amber,
      'left',
      1.5,
      179
    )
    label(
      hourly ? cn(r.firstRequest.date) : '活跃 ' + r.activeDays + ' 天',
      565,
      56,
      26,
      Sans,
      670,
      amber,
      'right'
    )
    engraving(4, 230, 13, 142, amber)
    for (const y of [150, 632]) {
      rule(27, 278, y, amber)
      rule(322, 573, y, amber)
      light(300, y, 10, 7, amber)
    }
    bear(45, 661, 30, amber)
    label('小熊API  ' + r.year, 70, 670, 24, Sans, 650, cream)
    label(r.name, 570, 670, 24, Sans, 660, cream, 'right', 0, 300)

    const result = editable ? canvas(scale, 600, 700) : page
    const ctx = g
    if (editable) {
      ctx.save()
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.drawImage(page, 0, 0)
      ctx.restore()
    }
    let previous
    function select(index) {
      g = ctx
      const d = days[index]
      if (editable && previous) {
        // 用原始像素复原上一个选框，避免反复缩放影响字迹。
        const sx = page.width / 600,
          sy = page.height / 700
        g.save()
        g.setTransform(1, 0, 0, 1, 0, 0)
        function restore(x, y, w, h) {
          x = Math.floor(x * sx)
          y = Math.floor(y * sy)
          w = Math.ceil(w * sx)
          h = Math.ceil(h * sy)
          g.drawImage(page, x, y, w, h, x, y, w, h)
        }
        restore(19, 74, 562, 71)
        restore(previous.x - 38, previous.y - 53, 76, 89)
        g.restore()
      }
      previous = d
      label(d.date, 30, 127, 43, Sans, 740, cream, 'left', 0, 248)
      if (d.pending) {
        label('尚未统计', 569, 123, 36, Song, 700, cream, 'right', 2)
      } else {
        const width = label(
          fmt(d.count) + ' 次',
          569,
          128,
          57,
          Display,
          540,
          cream,
          'right',
          -1,
          194
        )
        label(
          d.partial ? '暂计' : '调用',
          555 - width,
          122,
          26,
          Sans,
          650,
          cream,
          'right'
        )
      }
      g.save()
      g.translate(d.x, d.y)
      g.scale(d.w / 48, d.w / 48)
      const accent = d.count ? '#bf3824' : '#17314e'
      panel(-20.5, -19.5, 41, 33, 6, accent, d.count ? cream : '#ff7555', 2.6)
      label(d.num, 0, 6, 24, Sans, 760, cream, 'center')
      light(0, -24, 7, 8, d.count ? cream : '#ff7555')
      g.restore()
    }
    select(selected)
    return editable ? { element: result, select } : result
  }
  return {
    calendar,
    calendarData,
    load,
    pack,
    front,
    back,
    album,
    journey,
    bridge,
    unlit,
    labels,
    values,
    description,
  }
}
