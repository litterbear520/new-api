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
import flex from './fonts/gsflex-lb.woff2'
import num from './fonts/lbnum.woff2'
import song from './fonts/lbsong.woff2'
import text from './fonts/lbtext.woff2'

/**
 * The fonts' download, kept apart from the scenes so that the route can
 * start it (on the link's hover or touch, and when /wrapped loads) without
 * loading them: this module is four URLs and their fetches. flex is the
 * page's face (Google Sans Flex); num, text and song are the cards'
 * (fonts/OFL.txt), about 100 KB together.
 */
const FILES = { flex, num, text, song }
export type FontKey = keyof typeof FILES
export type FontBlobs = Record<FontKey, Blob>

let bytes: Promise<FontBlobs> | undefined

/**
 * A preload link first, so the browser fetches each at once at high priority,
 * then the fetch that reads it (as=fetch with crossorigin matches a default
 * fetch(), so the bytes are fetched once).
 */
function preload() {
  if (document.querySelector('link[data-card-font]')) return
  for (const href of Object.values(FILES)) {
    // the build inlines a file of a few KB as a data URL: nothing to fetch early
    if (href.startsWith('data:')) continue
    const link = document.createElement('link')
    link.rel = 'preload'
    link.setAttribute('as', 'fetch')
    link.setAttribute('crossorigin', 'anonymous')
    link.href = href
    link.dataset.cardFont = ''
    document.head.appendChild(link)
  }
}

async function one(key: FontKey): Promise<[FontKey, Blob]> {
  const res = await fetch(FILES[key])
  if (!res.ok) throw new Error(`font ${key} ${res.status}`)
  return [key, await res.blob()]
}

/**
 * Starts the downloads once and returns them, all or none: a card with only
 * some of its faces would not match the others. A failed start may start
 * again.
 */
export function fetchCardFonts(): Promise<FontBlobs> {
  if (!bytes) {
    preload()
    const started = Promise.all(
      (Object.keys(FILES) as FontKey[]).map(one)
    ).then((pairs) => Object.fromEntries(pairs) as FontBlobs)
    bytes = started
    started.catch(() => {
      if (bytes === started) bytes = undefined
    })
  }
  return bytes
}
