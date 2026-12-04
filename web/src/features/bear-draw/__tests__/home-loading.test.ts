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
 * What the home page does not carry (batch ⑦ design 3.9): the windows and
 * the code behind 开始制作, the tools and the skills load when they are
 * first used. Paths of later parts are listed too; a file that does not
 * exist is never loaded.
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

const LATER = [
  'components/start/start-dialog.tsx',
  'components/start/lightbox.tsx',
  'components/home/tool-window.tsx',
  'components/home/projects-dialog.tsx',
  'components/dialogs/import-skill-dialog.tsx',
  'components/dialogs/new-skill-dialog.tsx',
  'components/dialogs/credits-dialog.tsx',
  'components/library/skill-page.tsx',
  'lib/skill-zip.ts',
  'lib/start-project.ts',
]

describe('what the home page loads', () => {
  test('none of the windows and code that load on first use', () => {
    const seen = loadedWith(resolve(here, 'index.tsx'))
    expect(LATER.filter((f) => seen.has(resolve(here, f)))).toEqual([])
  })
})
