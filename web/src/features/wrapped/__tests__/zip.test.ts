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
import { describe, expect, test } from 'vitest'

import { crc32, zipStored } from '../scene/zip.js'

const bytesOf = (blob: Blob) =>
  new Promise<Uint8Array>((resolve) => {
    const reader = new FileReader()
    reader.addEventListener('load', () =>
      resolve(new Uint8Array(reader.result as ArrayBuffer))
    )
    reader.readAsArrayBuffer(blob)
  })
const text = (s: string) => new TextEncoder().encode(s)

describe('the ZIP of a nine-picture post', () => {
  test('the checksum is the one every unzip program computes', () => {
    expect(crc32(text('hello'))).toBe(0x3610a686)
    expect(crc32(new Uint8Array())).toBe(0)
  })

  test('holds each file whole, under its UTF-8 name, in the order given', async () => {
    const zip = await zipStored(
      [
        { name: '九宫格1-封面.jpg', blob: new Blob(['first']) },
        { name: '九宫格2-总调用.jpg', blob: new Blob(['second!']) },
      ],
      new Date(2026, 11, 30, 10, 30, 0)
    )
    expect(zip.type).toBe('application/zip')
    const bytes = await bytesOf(zip)
    const view = new DataView(bytes.buffer)
    const names = [text('九宫格1-封面.jpg'), text('九宫格2-总调用.jpg')]
    // the first local header: signature, UTF-8 flag, stored, sizes, name, then the bytes themselves
    expect(view.getUint32(0, true)).toBe(0x04034b50)
    expect(view.getUint16(6, true)).toBe(0x0800)
    expect(view.getUint16(8, true)).toBe(0)
    expect(view.getUint32(14, true)).toBe(crc32(text('first')))
    expect(view.getUint32(18, true)).toBe(5)
    expect(view.getUint16(26, true)).toBe(names[0].length)
    const data = 30 + names[0].length
    expect([...bytes.subarray(30, data)]).toEqual([...names[0]])
    expect([...bytes.subarray(data, data + 5)]).toEqual([...text('first')])
    // the end record counts two files and points at a directory of two entries
    const end = bytes.length - 22
    expect(view.getUint32(end, true)).toBe(0x06054b50)
    expect(view.getUint16(end + 10, true)).toBe(2)
    const dir = view.getUint32(end + 16, true)
    expect(view.getUint32(end + 12, true)).toBe(end - dir)
    expect(view.getUint32(dir, true)).toBe(0x02014b50)
    const second = dir + 46 + names[0].length
    expect(view.getUint32(second, true)).toBe(0x02014b50)
    // the second entry says where its local header starts
    expect(view.getUint32(second + 42, true)).toBe(data + 5)
    expect(view.getUint32(data + 5, true)).toBe(0x04034b50)
  })
})
