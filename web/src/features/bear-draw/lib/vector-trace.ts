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
/*
 * 矢量化's tracing settings and messages (vector.worker.ts), apart from the
 * worker so that the dialog and the tests read them without loading
 * ImageTracer.
 */

export type TraceRequest = { pixels: ImageData; colors: number }
export type TraceReply = { svg: string } | { error: string }

/** ImageTracer's options; numberofcolors is the dialog's 颜色数量. */
export const TRACE_OPTIONS = {
  colorsampling: 2,
  colorquantcycles: 3,
  mincolorratio: 0,
  pathomit: 0,
  ltres: 0.7,
  qtres: 0.7,
  roundcoords: 2,
  strokewidth: 0,
  viewbox: true,
}

/** What vector.worker.ts uses of ImageTracer. */
export type Tracer = {
  imagedataToSVG: (pixels: ImageData, options: object) => string
}
