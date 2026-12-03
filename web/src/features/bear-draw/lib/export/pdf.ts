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
import { PDFDocument } from 'pdf-lib'

import type { Drawing } from './drawing'
import { paint } from './paint'
import { pngOf } from './png'

/*
 * PDF (E-07): a page for each of the drawing's pages, as big as it, holding
 * it as one PNG.
 */

/** PDF readers refuse pages longer than 200 inches (14400 points). */
const MAX_PAGE = 14_400

export async function pdf(d: Drawing): Promise<Blob> {
  const doc = await PDFDocument.create()
  doc.setTitle(d.name)
  for (const page of d.pages) {
    const png = await pngOf(await paint(page.layers, page.box, d.scale))
    const img = await doc.embedPng(new Uint8Array(await png.arrayBuffer()))
    const k = Math.min(1, MAX_PAGE / page.box.w, MAX_PAGE / page.box.h)
    const width = page.box.w * k
    const height = page.box.h * k
    doc.addPage([width, height]).drawImage(img, { x: 0, y: 0, width, height })
  }
  const bytes = await doc.save()
  return new Blob([bytes as BlobPart], { type: 'application/pdf' })
}
