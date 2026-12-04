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
import { SKILL_CATEGORIES } from '../../data/skills'
import type { Ratio, Skill } from '../../types'

/*
 * The skills page keeps one search param, `tab`: empty for everything, a
 * category id (ecom, brand…) for one category, `fav` or `mine`; and `q`,
 * what is searched for. The 筛选 choices live in the page only.
 */

export type LibraryTab = 'explore' | 'fav' | 'mine'

export function libraryTab(tab: string | undefined): LibraryTab {
  if (tab === 'fav' || tab === 'mine') return tab
  return 'explore'
}

/** The category the explore tab shows, or 'all'. */
export function libraryCategory(
  tab: string | undefined,
  categories: readonly string[]
): string {
  return tab && categories.includes(tab) ? tab : 'all'
}

/** 画幅: the frames a skill's deliverables come in. */
export type SkillShape = 'square' | 'portrait' | 'landscape'

export const SKILL_SHAPES: readonly SkillShape[] = [
  'square',
  'portrait',
  'landscape',
]

/** 筛选 (S-04): any of the picks within a group, every group at once. */
export type SkillPicks = {
  platforms: readonly string[]
  shapes: readonly SkillShape[]
}

export const NO_PICKS: SkillPicks = { platforms: [], shapes: [] }

export const pickCount = (p: SkillPicks): number =>
  p.platforms.length + p.shapes.length

export type SkillFilter = SkillPicks & {
  tab: LibraryTab
  category: string
  query: string
  favorites: readonly string[]
}

function shapeOf(ratio: Ratio): SkillShape | null {
  const [w, h] = ratio.split(':').map(Number)
  if (!(w > 0 && h > 0)) return null
  if (w === h) return 'square'
  return w < h ? 'portrait' : 'landscape'
}

/** The frames of a skill's deliverables; none for skills without them. */
export function skillShapes(skill: Skill): SkillShape[] {
  const shapes = new Set(skill.deliverables.map((d) => shapeOf(d.ratio)))
  return SKILL_SHAPES.filter((s) => shapes.has(s))
}

/** Every platform the skills name, in the order they first come. */
export function skillPlatforms(skills: readonly Skill[]): string[] {
  return [...new Set(skills.flatMap((s) => s.platforms))]
}

const categoryName = (id: string) =>
  SKILL_CATEGORIES.find((c) => c.id === id)?.name ?? ''

function matches(skill: Skill, query: string): boolean {
  const hay = [
    skill.name,
    skill.tagline,
    skill.description,
    skill.platforms.join(' '),
    categoryName(skill.category),
  ]
    .join(' ')
    .toLowerCase()
  return hay.includes(query.toLowerCase())
}

function picked(skill: Skill, p: SkillPicks): boolean {
  if (
    p.platforms.length &&
    !skill.platforms.some((x) => p.platforms.includes(x))
  ) {
    return false
  }
  if (p.shapes.length) {
    const shapes = skillShapes(skill)
    if (!p.shapes.some((s) => shapes.includes(s))) return false
  }
  return true
}

export function filterSkills(
  skills: readonly Skill[],
  filter: SkillFilter
): Skill[] {
  let list: Skill[]
  if (filter.tab === 'fav') {
    list = skills.filter((s) => filter.favorites.includes(s.id))
  } else if (filter.tab === 'mine') {
    list = skills.filter((s) => s.mine)
  } else {
    list = skills.filter((s) => !s.mine)
    if (filter.category !== 'all') {
      list = list.filter((s) => s.category === filter.category)
    }
  }
  const q = filter.query.trim()
  return list.filter((s) => picked(s, filter) && (!q || matches(s, q)))
}
