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
import {
  TRACE_OPTIONS,
  type TraceReply,
  type TraceRequest,
} from './vector-trace'
// ImageTracer 1.2.6, upstream https://github.com/jankovicsandras/imagetracerjs
// (Unlicense, vendor/imagetracer-LICENSE.txt): only this worker loads it.
// The bundler takes the file as CommonJS: its module.exports is the tracer.
import tracer from './vendor/imagetracer-1.2.6.js'

/*
 * 矢量化 (T-43) off the main thread: ImageTracer traces the picture's
 * pixels into an SVG of paths, with the replica's settings
 * (studio/vector-worker.js).
 */

const scope = self as unknown as {
  addEventListener: (
    type: 'message',
    fn: (e: MessageEvent<TraceRequest>) => void
  ) => void
  postMessage: (message: TraceReply) => void
}

scope.addEventListener('message', (e) => {
  const { pixels, colors } = e.data
  try {
    const options = { ...TRACE_OPTIONS, numberofcolors: colors }
    scope.postMessage({ svg: tracer.imagedataToSVG(pixels, options) })
  } catch (err) {
    scope.postMessage({ error: String(err) })
  }
})
