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
import {
  Bookmark,
  ChevronDown,
  FileUp,
  ListFilter,
  Pencil,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'

import { SKILL_CATEGORIES } from '../../data/skills'
import { openDialog } from '../dialogs/dialog-bus'
import { categoryIcon } from './skill-display'
import type { LibraryTab } from './skill-filter'

/** 创建, with 导入技能 under its arrow (S-22). */
export function CreateMenu() {
  const { t } = useTranslation()
  return (
    <div className='bd-lib-create'>
      <Button
        type='button'
        className='bd-btn-ink'
        onClick={() => openDialog('new-skill')}
      >
        <Plus aria-hidden='true' />
        {t('New skill')}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type='button'
              className='bd-btn-ink bd-lib-more'
              aria-label={t('Other ways to add a skill')}
            />
          }
        >
          <ChevronDown aria-hidden='true' />
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='bd-pmenu w-44'>
          <DropdownMenuItem onClick={() => openDialog('import-skill')}>
            <FileUp aria-hidden='true' />
            {t('Import a skill')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

type SearchProps = { value: string; onChange: (value: string) => void }

/**
 * 搜索 (S-03): an icon that opens into a box; Esc empties and closes it.
 * Open from the start when there is something searched for.
 */
export function LibrarySearch(props: SearchProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(props.value !== '')
  const input = useRef<HTMLInputElement>(null)
  if (!open && props.value !== '') setOpen(true)
  const close = () => {
    props.onChange('')
    setOpen(false)
  }
  if (!open) {
    return (
      <Button
        type='button'
        variant='ghost'
        size='icon'
        className='bd-lib-tool'
        aria-label={t('Search skills')}
        onClick={() => {
          setOpen(true)
          requestAnimationFrame(() => input.current?.focus())
        }}
      >
        <Search aria-hidden='true' />
      </Button>
    )
  }
  return (
    <div className='bd-lib-search'>
      <Search aria-hidden='true' />
      <Input
        ref={input}
        type='search'
        className='bd-lib-q'
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          e.preventDefault()
          close()
        }}
        placeholder={t('Search skills, platforms…')}
        aria-label={t('Search skills')}
      />
      <button
        type='button'
        className='bd-lib-search-x'
        aria-label={t('Close the search')}
        onClick={close}
      >
        <X aria-hidden='true' />
      </button>
    </div>
  )
}

type CategoryPillsProps = { value: string; onChange: (value: string) => void }

/** 全部 / 电商 / 品牌…: narrows the explore tab to one category. */
export function CategoryPills(props: CategoryPillsProps) {
  const { t } = useTranslation()
  return (
    <ToggleGroup
      value={[props.value]}
      onValueChange={(value: unknown[]) => {
        const next = value.find((v) => v !== props.value)
        if (typeof next === 'string') props.onChange(next)
      }}
      aria-label={t('Skill categories')}
      className='bd-cats'
      spacing={2}
    >
      <ToggleGroupItem value='all' className='bd-cat'>
        {t('All')}
      </ToggleGroupItem>
      {SKILL_CATEGORIES.map((c) => {
        const Icon = categoryIcon(c.id)
        return (
          <ToggleGroupItem key={c.id} value={c.id} className='bd-cat'>
            <Icon aria-hidden='true' />
            {c.name}
          </ToggleGroupItem>
        )
      })}
    </ToggleGroup>
  )
}

type EmptyProps = {
  tab: LibraryTab
  searching: boolean
  /** 筛选 has picks: they, not the tab, are why nothing is shown. */
  filtered: boolean
  onClearFilters: () => void
}

/** Nothing to show: no own skills yet, no favourites, or no hits. */
export function LibraryEmpty(props: EmptyProps) {
  const { t } = useTranslation()
  if (props.filtered) {
    return (
      <EmptyState
        className='bd-empty'
        icon={ListFilter}
        title={t('No skills match these filters')}
        action={
          <Button
            type='button'
            variant='outline'
            onClick={props.onClearFilters}
          >
            {t('Clear filters')}
          </Button>
        }
      />
    )
  }
  if (props.searching || props.tab === 'explore') {
    return (
      <EmptyState
        className='bd-empty'
        icon={Search}
        title={t('Nothing found')}
        description={t('Try another word.')}
      />
    )
  }
  if (props.tab === 'mine') {
    return (
      <EmptyState
        className='bd-empty'
        icon={Pencil}
        title={t('You have no skills of your own yet')}
        description={t('Import a SKILL.md, or write one yourself.')}
        action={
          <div className='bd-empty-a'>
            <Button
              type='button'
              variant='outline'
              onClick={() => openDialog('import-skill')}
            >
              <FileUp aria-hidden='true' />
              {t('Import a skill')}
            </Button>
            <Button
              type='button'
              className='bd-btn-ink'
              onClick={() => openDialog('new-skill')}
            >
              <Plus aria-hidden='true' />
              {t('New skill')}
            </Button>
          </div>
        }
      />
    )
  }
  return (
    <EmptyState
      className='bd-empty'
      icon={Bookmark}
      title={t('No favourites yet')}
      description={t('Press the bookmark on a skill to keep it here.')}
    />
  )
}
