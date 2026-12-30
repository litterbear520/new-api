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

let ready: Promise<void> | undefined

/**
 * Google Sans Flex (CSS family GSFlex; fonts/OFL.txt), the face of the
 * entry dialog, the waiting screen and the reward's overlay, added to the
 * page once as a FontFace (font-display swap). Never rejects: a face that
 * fails leaves the system fonts. The tickets' own faces come with them
 * (night/load.ts).
 */
export function pageFontReady(): Promise<void> {
  if (!ready) {
    ready =
      typeof FontFace === 'undefined'
        ? Promise.resolve()
        : new FontFace('GSFlex', `url(${flex})`, {
            weight: '400 800',
            display: 'swap',
          })
            .load()
            .then((face) => {
              document.fonts.add(face)
            })
            .catch(() => {
              // a later call may try again
              ready = undefined
            })
  }
  return ready
}
