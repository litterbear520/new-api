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
import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

import { describe, expect, test } from 'vitest'

/*
 * 我的素材 loads when it is used: the home page and the canvas carry only
 * the small brand kit check (lib/assets/brand-watch.ts), and none of its
 * page (components/assets/).
 */

const src = resolve(import.meta.dirname, '../../..')
const here = resolve(import.meta.dirname, '..')

/** Every app file `entry` loads with it: imports and re-exports, not import type or import(). */
function loadedWith(entry: string): Set<string> {
  const seen = new Set<string>()
  const load = (file: string) => {
    if (seen.has(file)) return
    seen.add(file)
    const code = readFileSync(file, 'utf8')
    const from = /^(?:import|export)\s+(?!type\b)[^'"]*?\sfrom\s+'([^']+)'/gm
    for (const [, spec] of code.matchAll(from)) {
      let base: string | null = null
      if (spec.startsWith('@/')) base = resolve(src, spec.slice(2))
      else if (spec.startsWith('.')) base = resolve(dirname(file), spec)
      const found = base
        ? [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find(
            (f) => existsSync(f) && /\.tsx?$/.test(f)
          )
        : undefined
      if (found) load(found)
    }
  }
  load(entry)
  return seen
}

describe('what loads before 我的素材 is opened', () => {
  test.each([
    ['the home page', 'index.tsx'],
    ['the canvas', 'components/project/canvas-pane.tsx'],
  ])('%s carries only the brand kit check', (_, entry) => {
    const seen = loadedWith(resolve(here, entry))
    const assets = [...seen].filter((f) => f.includes('/lib/assets/'))
    expect([...seen].filter((f) => f.includes('/components/assets/'))).toEqual(
      []
    )
    if (entry === 'index.tsx') {
      expect(assets).toEqual([resolve(here, 'lib/assets/brand-watch.ts')])
    } else {
      expect(assets.every((f) => f.endsWith('/brand-watch.ts'))).toBe(true)
    }
  })

  // 我的素材's picker (选图窗口) and the code that copies files out load
  // when 我的素材, 我的素材 or 从我的素材添加 is first pressed.
  test.each([
    ['the home page', 'index.tsx'],
    ['the project page', 'components/project/project-view.tsx'],
    ['the canvas', 'components/project/canvas-pane.tsx'],
    ['the composer', 'components/composer/composer.tsx'],
    ['直接画一张', 'components/canvas/image-generator.tsx'],
  ])('%s does not carry the picker', (_, entry) => {
    const seen = [...loadedWith(resolve(here, entry))]
    expect(
      seen.filter(
        (f) =>
          f.endsWith('/components/assets/asset-picker.tsx') ||
          f.endsWith('/components/assets/canvas-assets.tsx') ||
          f.endsWith('/lib/assets/start.ts') ||
          f.endsWith('/lib/assets/files.ts')
      )
    ).toEqual([])
  })
})
