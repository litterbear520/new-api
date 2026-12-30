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
import { NIGHT_FILES } from './files'
import { createTickets } from './tickets.js'

/** The bear of the A-3 logo pack, one path on a 24-unit square */
const MARK =
  'M0 11.95H3V4.5H4.5V6H7.5V4.5H9V6H15V4.5H16.5V6H19.5V4.5H21V11.95H24V15.05H21V18.08H19.5V21H16.5V18.08H7.5V21H4.5V18.08H3V15.05H0ZM4.5 4.5V3H7.5V4.5ZM6 9.1V11.95H7.488V9.1ZM16.5 4.5V3H19.5V4.5ZM16.51 9.1V11.95H18V9.1Z'

const MEDIA = { ...NIGHT_FILES, mark: MARK }

let kit: ReturnType<typeof createTickets> | undefined
let loaded: Promise<void> | undefined

/**
 * The tickets' drawing kit, one for the page's life. Its load() fetches the
 * three faces and the three paintings once; a load that failed may run again.
 */
export function nightTickets() {
  if (!kit) {
    const made = createTickets(MEDIA)
    const load = made.load
    made.load = () => {
      if (!loaded) {
        const started = load()
        loaded = started
        started.catch(() => {
          if (loaded === started) loaded = undefined
        })
      }
      return loaded
    }
    kit = made
  }
  return kit
}
