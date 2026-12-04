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
import { deflateRawSync } from 'node:zlib'

import { describe, expect, test } from 'vitest'

import {
  BAD_ZIP,
  MAX_FILE_BYTES,
  NOT_ONE_SKILL,
  TOO_LARGE,
  ZIP_METHOD,
} from '../lib/skill-import'
import { readSkillZip } from '../lib/skill-zip'
import { makeZip, zipBytes } from '../lib/zip'

/*
 * 导入技能 from a ZIP (S-23, S-24), after the replica's skills.test.mjs
 * (“invalid ZIP fails without applying a skill”, “ZIP import reads stored
 * and deflated SKILL.md from a folder”): only the one SKILL.md is read.
 */

const enc = new TextEncoder()
const SKILL = '---\nname: 春季上新\n---\n\n# 流程\n画一张海报。'

/**
 * A one-file ZIP whose file is deflated (method 8): makeZip only stores,
 * so the entry is packed again here and its sizes and method patched.
 */
function deflatedZip(path: string, text: string): Blob {
  const raw = enc.encode(text)
  const packed = new Uint8Array(deflateRawSync(raw))
  const stored = zipBytes([{ name: path, data: raw }])
  const name = enc.encode(path)
  const local = stored.slice(0, 30)
  const dir = stored.slice(30 + name.length + raw.length)
  const lv = new DataView(local.buffer)
  lv.setUint16(8, 8, true)
  lv.setUint32(18, packed.length, true)
  const dv = new DataView(dir.buffer)
  dv.setUint16(10, 8, true)
  dv.setUint32(20, packed.length, true)
  const end = dir.length - 22
  dv.setUint32(end + 16, 30 + name.length + packed.length, true)
  return new Blob([local, name, packed, dir])
}

const file = (name: string, text: string) => ({ name, data: enc.encode(text) })

describe('readSkillZip', () => {
  test('reads a stored and a deflated SKILL.md, with its path', async () => {
    const stored = makeZip([
      file('demo/README.md', '说明'),
      file('demo/SKILL.md', SKILL),
      file('demo/assets/a.txt', 'x'),
    ])
    expect(await readSkillZip(stored)).toEqual({
      path: 'demo/SKILL.md',
      text: SKILL,
    })
    expect(await readSkillZip(deflatedZip('demo/SKILL.md', SKILL))).toEqual({
      path: 'demo/SKILL.md',
      text: SKILL,
    })
  })

  test('skips the copies macOS puts in __MACOSX/', async () => {
    const zip = makeZip([
      file('__MACOSX/demo/SKILL.md', '\u0000\u0005'),
      file('demo/SKILL.md', SKILL),
    ])
    expect((await readSkillZip(zip)).path).toBe('demo/SKILL.md')
  })

  test('fails for none or two SKILL.md', async () => {
    await expect(readSkillZip(makeZip([file('a.md', SKILL)]))).rejects.toThrow(
      NOT_ONE_SKILL
    )
    const two = makeZip([file('a/SKILL.md', SKILL), file('b/skill.md', SKILL)])
    await expect(readSkillZip(two)).rejects.toThrow(NOT_ONE_SKILL)
  })

  test('fails for something that is not a ZIP, or a cut-off one', async () => {
    await expect(readSkillZip(new Blob([new Uint8Array(10)]))).rejects.toThrow(
      BAD_ZIP
    )
    const whole = zipBytes([file('demo/SKILL.md', SKILL)])
    // the end record is there, the entries it points at are not
    const cut = whole.slice(whole.length - 22)
    await expect(readSkillZip(new Blob([cut]))).rejects.toThrow(BAD_ZIP)
  })

  test('fails for a SKILL.md over the size limit, stored or deflated', async () => {
    const big = `# 大\n${'字'.repeat(MAX_FILE_BYTES / 3 + 10)}`
    await expect(
      readSkillZip(makeZip([file('demo/SKILL.md', big)]))
    ).rejects.toThrow(TOO_LARGE)
    // the directory says it is small; the text inflates past the limit
    const lying = deflatedZip('demo/SKILL.md', big)
    const bytes = new Uint8Array(await lying.arrayBuffer())
    const view = new DataView(bytes.buffer)
    const end = bytes.length - 22
    const dir = view.getUint32(end + 16, true)
    view.setUint32(dir + 24, 100, true)
    await expect(readSkillZip(new Blob([bytes]))).rejects.toThrow(TOO_LARGE)
  })

  test('fails for a packing other than stored or deflate', async () => {
    const bytes = zipBytes([file('demo/SKILL.md', SKILL)])
    const view = new DataView(bytes.buffer)
    const end = bytes.length - 22
    view.setUint16(view.getUint32(end + 16, true) + 10, 12, true)
    await expect(readSkillZip(new Blob([bytes]))).rejects.toThrow(ZIP_METHOD)
  })
})
