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

*/
import { fetchCardFont } from './font-fetch'
import { setCardFont } from './scene/builders.js'

// the prototype's wait: after this the system fonts stand in. It counts
// from the scene's first need of the font; the download itself starts
// earlier, with the route (font-fetch.ts).
const PATIENCE_MS = 2500

let ready: Promise<void> | undefined
let done = false

/**
 * Google Sans Flex (CSS family GSFlex) for the scenes, fetched once: the
 * page's text and the scene's text measuring get it as a FontFace (the
 * script form of @font-face, font-display swap), and a card, an SVG drawn as
 * an image that cannot load a file, gets the same bytes as a data URL. Never
 * rejects: a font that fails or comes late leaves the system fonts, and the
 * cards keep them for the page's life so that no two cards differ.
 */
export function cardFontReady(): Promise<void> {
  ready ??= new Promise<void>((resolve) => {
    const finish = () => {
      done = true
      resolve()
    }
    const timer = window.setTimeout(finish, PATIENCE_MS)
    void loadFont()
      .then((url) => {
        if (!done) setCardFont(url)
      })
      .catch(() => undefined)
      .finally(() => {
        window.clearTimeout(timer)
        finish()
      })
  })
  return ready
}

async function loadFont(): Promise<string> {
  // started by the route already, most of the time
  const blob = await fetchCardFont()
  if (typeof FontFace !== 'undefined') {
    const face = new FontFace('GSFlex', await blob.arrayBuffer(), {
      weight: '400 800',
      display: 'swap',
    })
    document.fonts.add(await face.load())
  }
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => resolve(String(reader.result)))
    reader.addEventListener('error', () => reject(reader.error))
    reader.readAsDataURL(blob)
  })
  // the server may call it application/octet-stream
  return url.replace(/^data:[^;,]*/, 'data:font/woff2')
}
