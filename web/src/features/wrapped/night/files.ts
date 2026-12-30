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
import curve from './assets/curve.webp'
import dawn from './assets/dawn.webp'
import dusk from './assets/dusk.webp'
import morning from './assets/morning.webp'
import night from './assets/night.webp'
import fraunces from './assets/rail-fraunces.woff2'
import manrope from './assets/rail-manrope.woff2'
import song from './assets/rail-song.woff2'

/**
 * The tickets' files, apart from the drawing so that the route can start
 * them without loading it: this module is six URLs and their preload links.
 */
export const NIGHT_FILES = {
  fonts: { RailSong: song, RailFraunces: fraunces, RailManrope: manrope },
  images: { curve, dusk, dawn },
}

/**
 * Starts the downloads early, on the link's hover or touch and when /wrapped
 * loads: preload links, so that the load() later finds them in the cache.
 */
export function prefetchNight() {
  if (document.querySelector('link[data-night]')) return
  const files: [string, string][] = [
    ...Object.values(NIGHT_FILES.fonts).map(
      (f) => [f, 'font'] as [string, string]
    ),
    ...Object.values(NIGHT_FILES.images).map(
      (f) => [f, 'image'] as [string, string]
    ),
    // the page's two skies (night.css)
    [night, 'image'],
    [morning, 'image'],
  ]
  for (const [href, as] of files) {
    // the build inlines a file of a few KB as a data URL: nothing to fetch early
    if (href.startsWith('data:')) continue
    const link = document.createElement('link')
    link.rel = 'preload'
    link.setAttribute('as', as)
    if (as === 'font') link.setAttribute('crossorigin', 'anonymous')
    link.href = href
    link.dataset.night = ''
    document.head.appendChild(link)
  }
}
