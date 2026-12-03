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

import {
  changedLines,
  MAX_LINE,
  MAX_LINES,
  parseTextLines,
  READ_PROMPT,
  textEditBrief,
  type TextLine,
} from '../lib/text-edit'

/*
 * 改文字's words (M-10 … M-12): the planner model's reply is untrusted
 * text, read into lines only where it is the JSON asked for, line by line;
 * the image model is told only what changed, with where.
 */

const line = (text: string, over: Partial<TextLine> = {}): TextLine => ({
  text,
  x: 0.1,
  y: 0.2,
  w: 0.4,
  h: 0.1,
  ...over,
})

describe('the reply read as lines', () => {
  test('the JSON asked for, also inside a ``` block or other words', () => {
    const json =
      '{"lines":[{"text":"春季上新","x":0.1,"y":0.2,"w":0.4,"h":0.1}]}'
    expect(parseTextLines(json)).toEqual([line('春季上新')])
    expect(parseTextLines(`\`\`\`json\n${json}\n\`\`\``)).toEqual([
      line('春季上新'),
    ])
    expect(parseTextLines(`Here it is: ${json} — done.`)).toEqual([
      line('春季上新'),
    ])
    expect(parseTextLines('{"lines":[]}')).toEqual([])
  })

  test('no JSON, or not that shape: null', () => {
    expect(parseTextLines('I see a poster that says 春季上新.')).toBeNull()
    expect(parseTextLines('{"lines": [ {"text": "a"')).toBeNull()
    expect(parseTextLines('{"text":"a"}')).toBeNull()
    expect(parseTextLines('{"lines":"a"}')).toBeNull()
    expect(parseTextLines('[]')).toBeNull()
  })

  test('lines with wrong fields, no words, or a box out of the picture are left out', () => {
    const reply = JSON.stringify({
      lines: [
        line('ok'),
        { text: 3, x: 0, y: 0, w: 0.1, h: 0.1 },
        line('   '),
        line('no x', { x: undefined }),
        line('in px', { x: 120, y: 40, w: 300, h: 20 }),
        line('below zero', { x: -0.1 }),
        line('past the right edge', { x: 0.8, w: 0.3 }),
        line('past the bottom', { y: 0.95, h: 0.1 }),
        line('no height', { h: 0 }),
        line('NaN', { w: Number.NaN }),
        'a string',
        null,
        line('at the edge', { x: 0, y: 0, w: 1, h: 1 }),
      ],
    })
    expect(parseTextLines(reply)?.map((l) => l.text)).toEqual([
      'ok',
      'at the edge',
    ])
  })

  test('a line over 600 characters is left out; past 96 lines the rest are', () => {
    const long = 'x'.repeat(MAX_LINE + 1)
    const many = Array.from({ length: 120 }, (_, i) => line(`line ${i}`))
    const reply = JSON.stringify({ lines: [line(long), ...many] })
    const read = parseTextLines(reply)
    expect(read).toHaveLength(MAX_LINES)
    expect(read?.[0].text).toBe('line 0')
    expect(read?.at(-1)?.text).toBe('line 95')
    expect(
      parseTextLines(JSON.stringify({ lines: [line('字'.repeat(600))] }))
    ).toHaveLength(1)
  })

  test('the question asks for that JSON, 0..1 boxes from the top left, at most 96 lines', () => {
    expect(READ_PROMPT).toContain('"lines"')
    expect(READ_PROMPT).toContain('0 to 1')
    expect(READ_PROMPT).toContain('top-left')
    expect(READ_PROMPT).toContain('At most 96 lines')
  })
})

describe('what the image model is told', () => {
  const lines = [
    line('春季上新', { x: 0.1, y: 0.1, w: 0.4, h: 0.1 }),
    line('全场五折', { x: 0.2, y: 0.7, w: 0.3, h: 0.2 }),
    line('限时三天', { x: 0.6, y: 0.85, w: 0.3, h: 0.1 }),
  ]

  test('only the lines changed; an emptied one is a removal', () => {
    expect(changedLines(lines, ['春季上新', '全场五折', '限时三天'])).toEqual(
      []
    )
    expect(changedLines(lines, ['夏季上新', '', '限时三天'])).toEqual([
      { line: lines[0], to: '夏季上新' },
      { line: lines[1], to: '' },
    ])
  })

  test('line breaks written either way count as the same: a line left alone is no change (H)', () => {
    const read = parseTextLines(
      JSON.stringify({
        lines: [
          {
            text: '春季上新\r\n全场五折\r限时',
            x: 0.1,
            y: 0.1,
            w: 0.4,
            h: 0.2,
          },
        ],
      })
    )
    expect(read?.[0].text).toBe('春季上新\n全场五折\n限时')
    const two = [line('春季上新\r\n全场五折')]
    expect(changedLines(two, ['春季上新\n全场五折'])).toEqual([])
    expect(changedLines(two, ['春季上新\r\n全场五折'])).toEqual([])
    expect(changedLines(two, ['夏季上新\r\n全场五折'])).toEqual([
      { line: two[0], to: '夏季上新\n全场五折' },
    ])
  })

  test('the note, then the changes as JSON with the middle of each line in whole percent', () => {
    const brief = textEditBrief(
      changedLines(lines, ['夏季上新', '', '限时三天'])
    )
    const [note, json] = brief.split('\n')
    expect(note).toContain('Change only the text at the places listed below')
    expect(note).toContain('lettering style, size, color, texture and layout')
    expect(note).toContain('An empty "to" means: take that text out')
    expect(JSON.parse(json)).toEqual([
      { from: '春季上新', to: '夏季上新', at: [30, 15] },
      { from: '全场五折', to: '', at: [35, 80] },
    ])
    expect(textEditBrief([])).toBe('')
  })
})
