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
import { SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'

import {
  NO_PICKS,
  pickCount,
  SKILL_SHAPES,
  type SkillPicks,
  type SkillShape,
} from './skill-filter'

function Chips<T extends string>(props: {
  label: string
  options: readonly T[]
  picked: readonly T[]
  name: (option: T) => string
  onChange: (picked: T[]) => void
}) {
  return (
    <div className='bd-lf-group' role='group' aria-label={props.label}>
      <span className='bd-lf-l'>{props.label}</span>
      <div className='bd-lf-chips'>
        {props.options.map((o) => {
          const on = props.picked.includes(o)
          return (
            <button
              key={o}
              type='button'
              className={cn('bd-sf-opt', on && 'is-on')}
              aria-pressed={on}
              onClick={() =>
                props.onChange(
                  on
                    ? props.picked.filter((x) => x !== o)
                    : props.options.filter(
                        (x) => x === o || props.picked.includes(x)
                      )
                )
              }
            >
              {props.name(o)}
            </button>
          )
        })}
      </div>
    </div>
  )
}

type SkillFiltersProps = {
  value: SkillPicks
  /** Every platform the skills name. */
  platforms: readonly string[]
  onChange: (value: SkillPicks) => void
}

/**
 * 筛选 (S-04): platforms and frames in a popover; a pick narrows the list
 * at once, 清除 drops them all, 完成 closes it.
 */
export function SkillFilters(props: SkillFiltersProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const { value, onChange } = props
  const count = pickCount(value)
  const shapeNames: Record<SkillShape, string> = {
    square: t('Square pictures'),
    portrait: t('Tall pictures'),
    landscape: t('Wide pictures'),
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type='button'
            variant='ghost'
            className={cn('bd-lib-tool', count > 0 && 'is-on')}
          />
        }
      >
        <SlidersHorizontal aria-hidden='true' />
        {t('Filter')}
        {count > 0 && <span className='bd-lib-count'>{count}</span>}
      </PopoverTrigger>
      <PopoverContent
        align='end'
        sideOffset={6}
        className='bd-pop bd-lf w-[min(340px,calc(100vw-24px))]'
        aria-label={t('Filter skills')}
      >
        <Chips
          label={t('Platform')}
          options={props.platforms}
          picked={value.platforms}
          name={(p) => p}
          onChange={(platforms) => onChange({ ...value, platforms })}
        />
        <Chips
          label={t('Aspect ratio')}
          options={SKILL_SHAPES}
          picked={value.shapes}
          name={(s) => shapeNames[s]}
          onChange={(shapes) => onChange({ ...value, shapes })}
        />
        <div className='bd-lf-foot'>
          <Button
            type='button'
            variant='ghost'
            disabled={count === 0}
            onClick={() => onChange(NO_PICKS)}
          >
            {t('Clear')}
          </Button>
          <Button
            type='button'
            className='bd-btn-ink'
            onClick={() => setOpen(false)}
          >
            {t('Done')}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
