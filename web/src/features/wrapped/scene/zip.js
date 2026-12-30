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
 * A ZIP of files stored as they are: the pictures of a nine-picture post are
 * JPEGs, which deflate would not make smaller. Names are UTF-8.
 */
const TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()
export function crc32(bytes) {
  let c = 0xffffffff
  for (const byte of bytes) c = TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const bytesOf = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () =>
      resolve(new Uint8Array(reader.result))
    )
    reader.addEventListener('error', () => reject(reader.error))
    reader.readAsArrayBuffer(blob)
  })

/** files: [{name, blob}], in the archive's order; resolves to the ZIP as a Blob */
export async function zipStored(files, date = new Date()) {
  const encoder = new TextEncoder()
  const time =
    (date.getHours() << 11) |
    (date.getMinutes() << 5) |
    (date.getSeconds() >> 1)
  const day =
    ((date.getFullYear() - 1980) << 9) |
    ((date.getMonth() + 1) << 5) |
    date.getDate()
  const parts = [],
    directory = []
  let offset = 0
  for (const file of files) {
    const name = encoder.encode(file.name)
    const data = await bytesOf(file.blob)
    /* what the local header and the directory entry share: version 2.0, UTF-8 names, stored */
    const common = new DataView(new ArrayBuffer(26))
    common.setUint16(0, 20, true)
    common.setUint16(2, 0x0800, true)
    common.setUint16(4, 0, true)
    common.setUint16(6, time, true)
    common.setUint16(8, day, true)
    common.setUint32(10, crc32(data), true)
    common.setUint32(14, data.length, true)
    common.setUint32(18, data.length, true)
    common.setUint16(22, name.length, true)
    common.setUint16(24, 0, true)
    const local = new DataView(new ArrayBuffer(4))
    local.setUint32(0, 0x04034b50, true)
    parts.push(local.buffer, common.buffer, name, data)
    const entry = new DataView(new ArrayBuffer(6))
    entry.setUint32(0, 0x02014b50, true)
    entry.setUint16(4, 20, true)
    /* no comment, disk 0, no attributes, then where the local header starts */
    const where = new DataView(new ArrayBuffer(14))
    where.setUint32(10, offset, true)
    directory.push(entry.buffer, common.buffer, where.buffer, name)
    offset += 30 + name.length + data.length
  }
  const size = directory.reduce((sum, part) => sum + part.byteLength, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, size, true)
  end.setUint32(16, offset, true)
  return new Blob([...parts, ...directory, end.buffer], {
    type: 'application/zip',
  })
}
