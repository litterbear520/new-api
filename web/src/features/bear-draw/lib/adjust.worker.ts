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
import type { Adjustments } from '../types'
import { adjustPixels } from './image-adjust'

/*
 * 调色 of a picture's pixels off the main thread (picture-raster.ts), so
 * that working them out never holds up a drag.
 */

export type AdjustRequest = { pixels: ImageData; settings: Adjustments }

const scope = self as unknown as {
  addEventListener: (
    type: 'message',
    fn: (e: MessageEvent<AdjustRequest>) => void
  ) => void
  postMessage: (message: unknown, transfer: Transferable[]) => void
}

scope.addEventListener('message', (e) => {
  const { pixels, settings } = e.data
  adjustPixels(pixels, settings)
  scope.postMessage({ pixels }, [pixels.data.buffer])
})
