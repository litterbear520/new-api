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
  BAD_ZIP,
  MAX_FILE_BYTES,
  skillMdPath,
  TOO_LARGE,
  ZIP_METHOD,
} from './skill-import'
import { entryName } from './zip'

/*
 * 导入技能 from a ZIP (S-23, S-24): reads the archive's directory, then
 * only its one SKILL.md, stored or deflated (the browser's own
 * DecompressionStream). Only the parts it needs are read from the file;
 * nothing is unpacked anywhere. Loaded when a ZIP is picked. Errors are
 * English sentences that are also i18n keys.
 */

const END_SIG = 0x06054b50
const DIR_SIG = 0x02014b50
const LOCAL_SIG = 0x04034b50
/** The end record is 22 bytes, after it a comment of up to 64 KB. */
const END_MAX = 22 + 0xffff

type Entry = {
  path: string
  flags: number
  method: number
  packed: number
  size: number
  header: number
}

async function bytes(zip: Blob, from: number, to: number) {
  if (from < 0 || to > zip.size || from > to) throw new Error(BAD_ZIP)
  return new Uint8Array(await zip.slice(from, to).arrayBuffer())
}

const viewOf = (b: Uint8Array) =>
  new DataView(b.buffer, b.byteOffset, b.byteLength)

/** The archive's directory: every entry's name, sizes and where it is. */
async function entries(zip: Blob): Promise<Entry[]> {
  const start = Math.max(0, zip.size - END_MAX)
  const tail = await bytes(zip, start, zip.size)
  const tv = viewOf(tail)
  let end = tail.length - 22
  while (end >= 0 && tv.getUint32(end, true) !== END_SIG) end--
  if (end < 0) throw new Error(BAD_ZIP)
  const count = tv.getUint16(end + 10, true)
  const dirSize = tv.getUint32(end + 12, true)
  const dirAt = tv.getUint32(end + 16, true)
  const dir = await bytes(zip, dirAt, dirAt + dirSize)
  const dv = viewOf(dir)
  const names = new TextDecoder()
  const list: Entry[] = []
  let at = 0
  for (let i = 0; i < count; i++) {
    if (at + 46 > dir.length || dv.getUint32(at, true) !== DIR_SIG) {
      throw new Error(BAD_ZIP)
    }
    const nameLen = dv.getUint16(at + 28, true)
    if (at + 46 + nameLen > dir.length) throw new Error(BAD_ZIP)
    list.push({
      path: entryName(names.decode(dir.subarray(at + 46, at + 46 + nameLen))),
      flags: dv.getUint16(at + 8, true),
      method: dv.getUint16(at + 10, true),
      packed: dv.getUint32(at + 20, true),
      size: dv.getUint32(at + 24, true),
      header: dv.getUint32(at + 42, true),
    })
    at +=
      46 + nameLen + dv.getUint16(at + 30, true) + dv.getUint16(at + 32, true)
  }
  return list
}

/** Inflates `data`, stopping as soon as it grows past MAX_FILE_BYTES. */
async function inflate(data: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(c) {
      c.enqueue(data)
      c.close()
    },
  })
  const reader = source
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.byteLength
      if (length > MAX_FILE_BYTES) {
        void reader.cancel().catch(() => undefined)
        throw new Error(TOO_LARGE)
      }
      chunks.push(value)
    }
  } catch (error) {
    if (error instanceof Error && error.message === TOO_LARGE) throw error
    throw new Error(BAD_ZIP, { cause: error })
  }
  const out = new Uint8Array(length)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.byteLength
  }
  return out
}

/**
 * The SKILL.md in a ZIP and its path inside it. Throws (i18n keys) for a
 * damaged archive, none or several SKILL.md, a text over the size limit,
 * or a packing other than stored or deflate.
 */
export async function readSkillZip(
  zip: Blob
): Promise<{ path: string; text: string }> {
  const list = await entries(zip)
  const path = skillMdPath(list.map((e) => e.path))
  const entry = list.find((e) => e.path === path)
  if (!entry) throw new Error(BAD_ZIP)
  // bit 0: encrypted
  if (entry.flags & 1 || (entry.method !== 0 && entry.method !== 8)) {
    throw new Error(ZIP_METHOD)
  }
  if (entry.size > MAX_FILE_BYTES) throw new Error(TOO_LARGE)
  const local = await bytes(zip, entry.header, entry.header + 30)
  const lv = viewOf(local)
  if (lv.getUint32(0, true) !== LOCAL_SIG) throw new Error(BAD_ZIP)
  const from =
    entry.header + 30 + lv.getUint16(26, true) + lv.getUint16(28, true)
  const data = await bytes(zip, from, from + entry.packed)
  const raw = entry.method === 0 ? data : await inflate(data)
  if (raw.byteLength > MAX_FILE_BYTES) throw new Error(TOO_LARGE)
  return { path, text: new TextDecoder().decode(raw) }
}
