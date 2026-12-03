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
import { NotAPicture, TooLarge } from './files'
import { FILE_MAX_BYTES } from './types'

/*
 * 导入 URL (L-11): the browser reads a picture off another site, without
 * cookies or a referrer, as the replica does. Most picture hosts do not
 * let other pages read their files; the browser does not tell a page
 * whether that or the network failed, so both are one failure.
 */

/** Not an https: link. */
export class NotHttps extends Error {}
/** The site could not be read (refused to other pages, offline, 404, slow). */
export class Unreachable extends Error {}

const TIMEOUT_MS = 20_000

/** The picture type the first bytes say, or null for anything else (video, SVG, a page). */
export function sniffPicture(head: Uint8Array): string | null {
  const at = (i: number, ...bytes: number[]) =>
    bytes.every((b, j) => head[i + j] === b)
  const text = (i: number, s: string) =>
    at(i, ...[...s].map((c) => c.charCodeAt(0)))
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png'
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (text(0, 'GIF8')) return 'image/gif'
  if (text(0, 'RIFF') && text(8, 'WEBP')) return 'image/webp'
  if (text(0, 'BM')) return 'image/bmp'
  if (text(4, 'ftyp')) {
    // ISO media: pictures by their brand; mp4, mov and the rest are video.
    const brand = String.fromCharCode(...head.slice(8, 12))
    if (brand === 'avif' || brand === 'avis') return 'image/avif'
    if (/^(heic|heix|heim|heis|mif1|msf1)$/.test(brand)) return 'image/heic'
  }
  return null
}

/** The file name a link gives: its last path segment. */
function nameOf(url: URL): string {
  const last = url.pathname.split('/').pop() ?? ''
  try {
    return decodeURIComponent(last) || 'image'
  } catch {
    return last || 'image'
  }
}

/** Reads `res`'s body, stopping past FILE_MAX_BYTES. */
async function readBody(res: Response): Promise<Uint8Array<ArrayBuffer>> {
  const parts: Uint8Array[] = []
  let length = 0
  const reader = res.body?.getReader()
  if (!reader) {
    const whole = new Uint8Array(await res.arrayBuffer())
    if (whole.byteLength > FILE_MAX_BYTES) throw new TooLarge()
    return whole
  }
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    length += value.byteLength
    if (length > FILE_MAX_BYTES) {
      await reader.cancel().catch(() => undefined)
      throw new TooLarge()
    }
    parts.push(value)
  }
  const out = new Uint8Array(length)
  let at = 0
  for (const p of parts) {
    out.set(p, at)
    at += p.byteLength
  }
  return out
}

/**
 * The picture at `href`, typed by its first bytes. Throws NotHttps,
 * Unreachable, TooLarge or NotAPicture; the bytes still go through
 * takeIn, which decodes them. `signal` stops the read.
 */
export async function fetchPicture(
  href: string,
  signal?: AbortSignal
): Promise<{ blob: Blob; name: string }> {
  let url: URL
  try {
    url = new URL(href.trim())
  } catch {
    throw new NotHttps()
  }
  if (url.protocol !== 'https:') throw new NotHttps()
  let res: Response
  try {
    res = await fetch(url.href, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.any([
        AbortSignal.timeout(TIMEOUT_MS),
        ...(signal ? [signal] : []),
      ]),
    })
  } catch {
    throw new Unreachable()
  }
  if (!res.ok) throw new Unreachable()
  const said = Number(res.headers.get('content-length'))
  if (said > FILE_MAX_BYTES) throw new TooLarge()
  const type = res.headers.get('content-type') ?? ''
  if (/^(video|audio)\/|^image\/svg/i.test(type)) throw new NotAPicture()
  let bytes: Uint8Array<ArrayBuffer>
  try {
    bytes = await readBody(res)
  } catch (error) {
    if (error instanceof TooLarge) throw error
    throw new Unreachable()
  }
  const sniffed = sniffPicture(bytes.subarray(0, 16))
  if (!sniffed) throw new NotAPicture()
  return { blob: new Blob([bytes], { type: sniffed }), name: nameOf(url) }
}
