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
import type { TFunction } from 'i18next'
import { describe, expect, test } from 'vitest'

import en from '@/i18n/locales/en.json'
import fr from '@/i18n/locales/fr.json'
import ja from '@/i18n/locales/ja.json'
import ru from '@/i18n/locales/ru.json'
import vi from '@/i18n/locales/vi.json'
import zhTW from '@/i18n/locales/zh-TW.json'
import zh from '@/i18n/locales/zh.json'

import { canvasLabels } from '../components/canvas/canvas-labels'

/*
 * The canvas's words in all 7 languages: none of the 5 translated ones
 * still shows the English text, save names and sizes that read the same
 * there (the list below, each with why).
 */

/** The canvas's own text: every key its labels ask for. */
function labelKeys(): string[] {
  const keys: string[] = []
  const t = ((k: string) => {
    keys.push(k)
    return k
  }) as unknown as TFunction
  const L = canvasLabels(t)
  // The labels that take a value ask for their key when called.
  for (const v of Object.values(L)) if (typeof v === 'function') v(1 as never)
  return keys
}

/** What the panels and the toolbar's controls say (canvas-panels, canvas-object-bar). */
const PAGE_KEYS = [
  'Layers',
  'No objects yet',
  'Show',
  'Canvas background',
  'Custom',
  'Follow the theme',
  'Picture',
  'Group (layer)',
  'Edit object',
  'Font',
  'Font size',
  'Color',
  'Fill color',
  'Stroke color',
  'Text in the shape',
  'Layout',
  'Auto',
  'Manual',
  'Frame preset',
  'A4 1024*1754',
  'Web page 1366*768',
  'Width',
  'Height',
  'Width options',
  'Height options',
  'Fit content',
  'Fixed width ({{n}})',
  'Fixed height ({{n}})',
  'Lock aspect ratio',
  'X position',
  'Y position',
  'Rotation',
]

/** The same as English there, and right: by language, key → why. */
const SAME: Record<string, Record<string, string>> = {
  all: { 'A4 1024*1754': 'a paper size and its pixels' },
  fr: {
    'Rectangle (R)': 'French spells it so',
    'Ellipse (O)': 'French spells it so',
    Auto: 'French says auto',
    Zoom: 'French says zoom',
    '{{count}} s': 's is the French unit too',
    Vibrance: 'French photo editors say vibrance',
    Saturation: 'French spells it so',
    Grain: 'French says grain',
  },
  ru: { Zoom: 'kept as in the rest of the Russian interface' },
  vi: { Zoom: 'kept as in the rest of the Vietnamese interface' },
}

const LOCALES = { fr, ja, ru, vi, 'zh-TW': zhTW } as const
const english = en.translation as Record<string, string>

describe('the canvas in 7 languages', () => {
  const keys = [...new Set([...labelKeys(), ...PAGE_KEYS])]

  test('every key is in English and Chinese', () => {
    const chinese = zh.translation as Record<string, string>
    expect(keys.filter((k) => !(k in english))).toEqual([])
    expect(
      keys.filter((k) => !chinese[k] || chinese[k] === english[k])
    ).toEqual([])
  })

  test.each(Object.entries(LOCALES))(
    '%s: nothing left in English',
    (lang, file) => {
      const words = file.translation as Record<string, string>
      const same = { ...SAME.all, ...SAME[lang] }
      const left = keys.filter((k) => words[k] === english[k] && !(k in same))
      expect(left).toEqual([])
    }
  )

  test('the tool bar’s export is called what the pane’s 导出 is; no 「导出 PNG」 is left', () => {
    const all = { en, zh, ...LOCALES }
    for (const file of Object.values(all)) {
      expect(file.translation).not.toHaveProperty(['Export PNG'])
    }
    const L = canvasLabels(
      ((k: string) =>
        (zh.translation as Record<string, string>)[k] ??
        k) as unknown as TFunction
    )
    expect(L.export).toBe('导出')
  })

  test('a kind keeps its key letter, which the layers list cuts off', () => {
    for (const file of Object.values(LOCALES)) {
      const words = file.translation as Record<string, string>
      for (const [k, letter] of [
        ['Text (T)', 'T'],
        ['Rectangle (R)', 'R'],
        ['Line (L)', 'L'],
        ['Frame (F)', 'F'],
      ]) {
        expect(words[k]).toMatch(new RegExp(`\\s\\(${letter}\\)$`))
      }
    }
  })
})
