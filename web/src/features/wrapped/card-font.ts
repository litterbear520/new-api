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
import { fetchCardFonts } from './font-fetch'
import { CARD_FONTS, setCardFonts, type CardFontKey } from './scene/builders.js'

// the prototype's wait: after this the system fonts stand in. It counts
// from the scene's first need of the fonts; the download itself starts
// earlier, with the route (font-fetch.ts).
const PATIENCE_MS = 2500

let ready: Promise<void> | undefined
let done = false

/**
 * The scenes' fonts, fetched once: Google Sans Flex (CSS family GSFlex) for
 * the page's text, and the cards' three faces. The page and the scene's text
 * measuring get each as a FontFace (the script form of @font-face,
 * font-display swap), and a card, an SVG drawn as an image that cannot load
 * a file, gets the same bytes as data URLs. Never rejects: fonts that fail
 * or come late leave the system fonts, and the cards keep them for the
 * page's life so that no two cards differ.
 */
export function cardFontReady(): Promise<void> {
  ready ??= new Promise<void>((resolve) => {
    const finish = () => {
      done = true
      resolve()
    }
    const timer = window.setTimeout(finish, PATIENCE_MS)
    void loadFonts()
      .then(({ urls, faces }) => {
        // late faces stay out of the page as well: the cards' text would be
        // measured in a face the cards do not carry
        if (done) return
        for (const face of faces) document.fonts.add(face)
        setCardFonts(urls)
      })
      .catch(() => undefined)
      .finally(() => {
        window.clearTimeout(timer)
        finish()
      })
  })
  return ready
}

const dataURL = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () =>
      // the server may call it application/octet-stream
      resolve(String(reader.result).replace(/^data:[^;,]*/, 'data:font/woff2'))
    )
    reader.addEventListener('error', () => reject(reader.error))
    reader.readAsDataURL(blob)
  })

/** The cards' faces, loaded but not yet the page's, with their data URLs */
async function loadFonts(): Promise<{
  urls: Record<CardFontKey, string>
  faces: FontFace[]
}> {
  // started by the route already, most of the time
  const blobs = await fetchCardFonts()
  let faces: FontFace[] = []
  if (typeof FontFace !== 'undefined') {
    const [flex, ...cards] = await Promise.all(
      [
        { key: 'flex' as const, family: 'GSFlex', weight: '400 800' },
        ...CARD_FONTS,
      ].map(async ({ key, family, weight }) =>
        new FontFace(family, await blobs[key].arrayBuffer(), {
          weight,
          display: 'swap',
        }).load()
      )
    )
    // the page's own face comes in whenever it arrives
    document.fonts.add(flex)
    faces = cards
  }
  const urls = await Promise.all(
    CARD_FONTS.map(async ({ key }) => [key, await dataURL(blobs[key])] as const)
  )
  return {
    urls: Object.fromEntries(urls) as Record<CardFontKey, string>,
    faces,
  }
}
