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
import { CornerDownRight } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { parseFrontmatter, type SkillNoteKey } from '../../lib/skill-text'
import type { Skill } from '../../types'
import { keyed } from '../home/home-text'

/*
 * The parts of a skill's page under its form: 可以这样说, the platform
 * tags, and what a skill of the user's own says about itself.
 */

/** 可以这样说: a line is sent with the form's answers (without the prefix). */
export function SkillStarters(props: {
  skill: Skill
  disabled: boolean
  onPick: (text: string) => void
}) {
  const { t } = useTranslation()
  const starters = keyed(props.skill.starters)
  if (!starters.length) return null
  return (
    <section className='bd-sp-sec'>
      <h2>{t('You can say')}</h2>
      <div className='bd-sd-st'>
        {starters.map((x) => (
          <button
            key={x.key}
            type='button'
            disabled={props.disabled}
            onClick={() => props.onPick(x.text)}
          >
            <CornerDownRight aria-hidden='true' />
            {x.text}
          </button>
        ))}
      </div>
    </section>
  )
}

/** The platforms the skill is made for (S-18). */
export function SkillTags(props: { skill: Skill }) {
  const { t } = useTranslation()
  const platforms = props.skill.platforms
  if (!platforms.length) return null
  return (
    <ul className='bd-sp-tags' aria-label={t('Platforms')}>
      {platforms.map((p) => (
        <li key={p} className='bd-tag'>
          {p}
        </li>
      ))}
    </ul>
  )
}

/**
 * 使用场景, 如何使用, 输出内容 of a skill of the user's own (S-19), from
 * its SKILL.md's front matter; the ones it has.
 */
export function SkillNotes(props: { skill: Skill }) {
  const { t } = useTranslation()
  const text = props.skill.text
  const fm = useMemo(() => (text ? parseFrontmatter(text) : null), [text])
  if (!fm) return null
  const notes: Array<{ key: SkillNoteKey; title: string }> = [
    { key: 'scenario', title: t('When to use it') },
    { key: 'usage', title: t('How to use it') },
    { key: 'output', title: t('What it makes') },
  ]
  const shown = notes.filter((n) => fm[n.key])
  if (!shown.length) return null
  return (
    <>
      {shown.map((n) => (
        <section key={n.key} className='bd-sp-sec'>
          <h2>{n.title}</h2>
          <p className='bd-sp-note'>{fm[n.key]}</p>
        </section>
      ))}
    </>
  )
}
