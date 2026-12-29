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
import fontUrl from './fonts/gsflex-lb.woff2'

/**
 * The card font's download, kept apart from the scenes so that the route can
 * start it (on the link's hover or touch, and when /wrapped loads) without
 * loading them: this module is a URL and a fetch.
 */
let bytes: Promise<Blob> | undefined

/**
 * A preload link first, so the browser fetches it at once at high priority,
 * then the fetch that reads it (as=fetch with crossorigin matches a default
 * fetch(), so the bytes are fetched once).
 */
function preload() {
  if (document.querySelector('link[data-card-font]')) return
  const link = document.createElement('link')
  link.rel = 'preload'
  link.setAttribute('as', 'fetch')
  link.setAttribute('crossorigin', 'anonymous')
  link.href = fontUrl
  link.dataset.cardFont = ''
  document.head.appendChild(link)
}

/** Starts the download once and returns it; a failed one may start again */
export function fetchCardFont(): Promise<Blob> {
  if (!bytes) {
    preload()
    const started = fetch(fontUrl).then((res) => {
      if (!res.ok) throw new Error(`font ${res.status}`)
      return res.blob()
    })
    bytes = started
    started.catch(() => {
      if (bytes === started) bytes = undefined
    })
  }
  return bytes
}
