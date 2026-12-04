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
import { BookOpen, CornerDownRight, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'

import { SKILL_CATEGORIES, SKILLS } from '../../data/skills'
import type { Skill } from '../../types'
import { categoryIcon } from '../library/skill-display'
import { categoryStarters } from './home-text'

type HelpRowProps = {
  /** A starter line was picked: put its skill and text in the composer. */
  onPick: (skill: Skill, text: string) => void
}

/**
 * A category pill and its popover (H-06, H-07, P-04): the category's name
 * and ×, then three starter lines. It opens above the pill when there is
 * no room below; Esc, a click outside or × close it and the focus goes
 * back to the pill. A picked line goes into the composer, which keeps the
 * focus.
 */
function CategoryPill(props: {
  id: string
  name: string
  onPick: HelpRowProps['onPick']
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  // a line was picked: the composer has the focus, the pill must not take it
  const picked = useRef(false)
  const Icon = categoryIcon(props.id)
  const lines = open ? categoryStarters(SKILLS, props.id) : []
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) picked.current = false
        setOpen(next)
      }}
    >
      <PopoverTrigger className='bd-pill'>
        <Icon aria-hidden='true' />
        {props.name}
      </PopoverTrigger>
      <PopoverContent
        align='start'
        className='bd-pop bd-cat-pop'
        finalFocus={() => !picked.current}
      >
        <div className='bd-cat-hd'>
          <PopoverTitle className='bd-cat-t'>{props.name}</PopoverTitle>
          <button
            type='button'
            className='bd-cat-x'
            aria-label={t('Close')}
            onClick={() => setOpen(false)}
          >
            <X aria-hidden='true' />
          </button>
        </div>
        <div className='bd-starters'>
          {lines.map((line) => (
            <button
              key={line.skill.id}
              type='button'
              className='bd-starter'
              onClick={() => {
                picked.current = true
                setOpen(false)
                props.onPick(line.skill, line.text)
              }}
            >
              <CornerDownRight className='bd-starter-ar' aria-hidden='true' />
              <span>{t('Use')}</span>
              <span className='bd-starter-chip'>
                <BookOpen aria-hidden='true' />
                {line.skill.name}
              </span>
              <span>{line.text}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** 「小熊帮你做：」 category pills; a pill opens three starter lines. */
export function HelpRow(props: HelpRowProps) {
  const { t } = useTranslation()
  return (
    <div className='bd-row'>
      <span className='bd-row-l'>{t('The bear can help you make:')}</span>
      <div className='bd-row-items'>
        {SKILL_CATEGORIES.map((c) => (
          <CategoryPill
            key={c.id}
            id={c.id}
            name={c.name}
            onPick={props.onPick}
          />
        ))}
      </div>
    </div>
  )
}
