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

import { buildSkillMd } from '../components/dialogs/skill-md-text'
import { LICENSE_FILES, SKILL_CREDITS } from '../data/credits'
import { SKILLS } from '../data/skills'
import {
  loadLicenseText,
  loadSkillReferences,
  loadSkillText,
  parseFrontmatter,
} from '../lib/skill-text'

describe('loadSkillText', () => {
  test('every built-in skill has its SKILL.md, named after the skill id', async () => {
    expect(SKILLS).toHaveLength(12)
    for (const skill of SKILLS) {
      const text = await loadSkillText(skill.id)
      const fm = parseFrontmatter(text ?? '')
      expect(fm.name).toBe(skill.id)
      expect(fm.description).toBeTruthy()
      expect(fm.body.startsWith('# ')).toBe(true)
    }
  })

  test('an id that is not built in gives null', async () => {
    expect(await loadSkillText('mine-poster-abc123')).toBeNull()
    expect(await loadSkillText('__proto__')).toBeNull()
  })
})

describe('loadSkillReferences', () => {
  test('returns the notes under the paths the SKILL.md names', async () => {
    const skill = (await loadSkillText('brand-vi')) ?? ''
    const refs = await loadSkillReferences('brand-vi')
    expect(refs.map((r) => r.path)).toEqual([
      'references/visual-modes.md',
      'references/theme-presets.md',
    ])
    for (const r of refs) {
      expect(skill).toContain(r.path)
      expect(r.text.length).toBeGreaterThan(1000)
    }
  })

  test('a skill without notes gives an empty list', async () => {
    expect(await loadSkillReferences('taobao-main-set')).toEqual([])
  })
})

describe('loadLicenseText', () => {
  test('every licence file the credits name loads', async () => {
    const named = new Set(SKILL_CREDITS.flatMap((c) => c.licenseFiles))
    expect([...named].sort()).toEqual([...LICENSE_FILES].sort())
    for (const file of LICENSE_FILES) {
      expect(await loadLicenseText(file)).toMatch(
        /License|Permission is hereby granted/
      )
    }
  })
})

describe('parseFrontmatter', () => {
  test('reads name and description and returns the text after the header', () => {
    const fm = parseFrontmatter(
      '---\nname: my-poster\ndescription: 做海报用\nlicense: MIT\n---\n\n# 海报\n正文'
    )
    expect(fm).toEqual({
      name: 'my-poster',
      description: '做海报用',
      body: '# 海报\n正文',
    })
  })

  test('quoted values and folded descriptions read as plain text', () => {
    const fm = parseFrontmatter(
      '---\nname: "a: b"\ndescription: >-\n  Line one\n  line two.\n\n  Second part.\nmetadata:\n  author: x\n---\nbody'
    )
    expect(fm.name).toBe('a: b')
    expect(fm.description).toBe('Line one line two.\nSecond part.')
  })

  test('a literal block keeps its line breaks', () => {
    const fm = parseFrontmatter('---\ndescription: |\n  one\n  two\n---\n')
    expect(fm.description).toBe('one\ntwo')
    expect(fm.body).toBe('')
  })

  test('a BOM and Windows line ends are handled', () => {
    const fm = parseFrontmatter('﻿---\r\nname: x\r\n---\r\nbody\r\n')
    expect(fm).toEqual({ name: 'x', body: 'body\n' })
  })

  test('without a closed header the whole text is the body', () => {
    expect(parseFrontmatter('# Title\ntext')).toEqual({ body: '# Title\ntext' })
    expect(parseFrontmatter('---\nname: x\nno end')).toEqual({
      body: '---\nname: x\nno end',
    })
  })
})

describe('parseFrontmatter: a skill’s own notes (S-19)', () => {
  test('reads scenario, usage and output', () => {
    const fm = parseFrontmatter(
      "---\nname: 上新海报\ndescription: 做海报\nscenario: '店里上新: 大促前'\nusage: 发商品照片\noutput: 一张主图\n---\n\n正文"
    )
    expect(fm).toEqual({
      name: '上新海报',
      description: '做海报',
      scenario: '店里上新: 大促前',
      usage: '发商品照片',
      output: '一张主图',
      body: '正文',
    })
  })

  test('a SKILL.md without them reads as before', () => {
    expect(
      parseFrontmatter('---\nname: my-poster\nmetadata:\n  usage: x\n---\nbody')
    ).toEqual({ name: 'my-poster', body: 'body' })
  })
})

describe('新建技能 written, then read back', () => {
  test.each([
    String.raw`it's at: C:\new\folder`,
    String.raw`Don't: 把图放进 D:\new\图`,
    `say "hi": it's ok`,
    '- 第一步：上传 #1',
    `'quoted' start`,
    'ends with colon:',
    String.raw`"a\b"`,
    String.raw`a \u0041 \x41: it's`,
    '😀: it’s fine',
  ])('every field reads back as written: %s', (value) => {
    const md = buildSkillMd({
      name: value,
      description: value,
      instructions: 'do it',
      scenario: value,
      usage: value,
      output: value,
    })
    const fm = parseFrontmatter(md)
    expect([fm.name, fm.description, fm.scenario, fm.usage, fm.output]).toEqual(
      Array(5).fill(value)
    )
  })

  test('a "…" value from elsewhere: its escapes read once, left to right', () => {
    const fm = parseFrontmatter(
      '---\nname: x\ndescription: "a\\\\nb \\u4e2d \\"q\\" \\tc"\n---\nbody'
    )
    expect(fm.description).toBe('a\\nb 中 "q" \tc')
  })
})
