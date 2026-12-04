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
  Link,
  useCanGoBack,
  useNavigate,
  useRouter,
} from '@tanstack/react-router'
import { ChevronLeft, Images } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import { SKILL_CATEGORIES } from '../../data/skills'
import type { Skill } from '../../types'
import { openDialog } from '../dialogs/dialog-bus'
import { pageScroller } from '../home/use-home'
import {
  CategoryPills,
  CreateMenu,
  LibraryEmpty,
  LibrarySearch,
} from './library-parts'
import { SkillCard } from './skill-card'
import {
  filterSkills,
  libraryCategory,
  libraryTab,
  NO_PICKS,
  pickCount,
  skillPlatforms,
  type SkillPicks,
} from './skill-filter'
import { SkillFilters } from './skill-filters'
import { SkillPage } from './skill-page'
import { useAllSkills, useSkill, useTrySkill } from './use-skills'

const CATEGORY_IDS = SKILL_CATEGORIES.map((c) => c.id)

const scrollerOf = (el: HTMLElement | null) => el && pageScroller(el)

type LibraryViewProps = { tab?: string; skillId?: string; q?: string }

/**
 * The skills page: built-in skills, favourites and the user's own. An
 * open skill's page covers the list, which stays as it was under it.
 */
export function LibraryView(props: LibraryViewProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const router = useRouter()
  const canGoBack = useCanGoBack()
  const all = useAllSkills()
  const favorites = useBearDrawStore((s) => s.favorites)
  const removeMySkill = useBearDrawStore((s) => s.removeMySkill)
  // the box owns what is typed, so no letter waits on the address; `q`
  // keeps it there (S-03)
  const [query, setQuery] = useState(props.q ?? '')
  // the words the box put in the address that have not come back yet
  const written = useRef<(string | undefined)[]>([])
  const [picks, setPicks] = useState<SkillPicks>(NO_PICKS)
  const [toDelete, setToDelete] = useState<Skill | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  // where the list was scrolled to when a skill's page covered it
  const listTop = useRef(0)
  const tab = libraryTab(props.tab)
  const category = libraryCategory(props.tab, CATEGORY_IDS)
  const list = useMemo(
    () => filterSkills(all, { tab, category, query, favorites, ...picks }),
    [all, tab, category, query, favorites, picks]
  )
  const platforms = useMemo(() => skillPlatforms(all), [all])
  const skill = useSkill(props.skillId)
  const { tab: tabParam } = props
  const q = query === '' ? undefined : query

  // `q` changed from elsewhere (看一看 after a new skill, back): the box
  // and the list follow it
  useEffect(() => {
    const at = written.current.indexOf(props.q)
    if (at >= 0) written.current.splice(0, at + 1)
    else {
      written.current = []
      setQuery(props.q ?? '')
    }
  }, [props.q])

  // the skill's page starts at its top; the list comes back where it was
  const paged = skill != null
  useLayoutEffect(() => {
    const box = scrollerOf(rootRef.current)
    if (box) box.scrollTop = paged ? 0 : listTop.current
  }, [paged])

  const showTab = (next: string | undefined) =>
    void navigate({
      to: '/draw',
      search: { view: 'skills', tab: next, q },
      replace: true,
    })
  const search = (text: string) => {
    setQuery(text)
    written.current.push(text || undefined)
    void navigate({
      to: '/draw',
      search: { view: 'skills', tab: tabParam, q: text || undefined },
      replace: true,
    })
  }
  const open = useCallback(
    (s: Skill) => {
      listTop.current = scrollerOf(rootRef.current)?.scrollTop ?? 0
      void navigate({
        to: '/draw',
        search: { view: 'skills', tab: tabParam, q, skill: s.id },
      })
    },
    [navigate, tabParam, q]
  )
  // back where it was opened from (the list, the home page), else the list
  const close = () => {
    if (canGoBack) router.history.back()
    else {
      void navigate({
        to: '/draw',
        search: { view: 'skills', tab: tabParam, q },
        replace: true,
      })
    }
  }
  const tryIt = useTrySkill()

  return (
    <div ref={rootRef} className='bd-lib'>
      {skill && <SkillPage key={skill.id} skill={skill} onClose={close} />}
      <div className='bd-lib-in' hidden={paged}>
        <header className='bd-lib-hd'>
          <div>
            <Link to='/draw' search={{}} className='bd-back'>
              <ChevronLeft aria-hidden='true' />
              {t('Draw pictures')}
            </Link>
            <h1>{t('Skills')}</h1>
          </div>
          <div className='bd-lib-act'>
            <Link
              to='/draw'
              search={{ view: 'assets' }}
              className='bd-link bd-lib-link'
            >
              <Images aria-hidden='true' />
              {t('My assets')}
            </Link>
            <CreateMenu />
          </div>
        </header>
        <Tabs
          value={tab}
          onValueChange={(v) =>
            showTab(v === 'explore' ? undefined : String(v))
          }
          className='bd-lib-tabsroot'
        >
          <div className='bd-lib-bar'>
            <TabsList variant='line' className='bd-tabs bd-lib-tabs'>
              <TabsTrigger value='explore' className='bd-tab'>
                {t('Explore')}
              </TabsTrigger>
              <TabsTrigger value='fav' className='bd-tab'>
                {t('Favourites')}
              </TabsTrigger>
              <TabsTrigger value='mine' className='bd-tab'>
                {t('Mine')}
              </TabsTrigger>
            </TabsList>
            <div className='bd-lib-tools'>
              <LibrarySearch value={query} onChange={search} />
              <SkillFilters
                value={picks}
                platforms={platforms}
                onChange={setPicks}
              />
            </div>
          </div>
          <TabsContent value={tab} className='bd-tabpanel'>
            {tab === 'explore' && (
              <CategoryPills
                value={category}
                onChange={(c) => {
                  showTab(c === 'all' ? undefined : c)
                  scrollerOf(rootRef.current)?.scrollTo({
                    top: 0,
                    behavior: 'smooth',
                  })
                }}
              />
            )}
            {list.length ? (
              <div className='bd-grid'>
                {list.map((s) => (
                  <SkillCard
                    key={s.id}
                    skill={s}
                    onOpen={open}
                    onTry={tryIt}
                    onDelete={tab === 'mine' ? setToDelete : undefined}
                  />
                ))}
              </div>
            ) : (
              <LibraryEmpty
                tab={tab}
                searching={query.trim() !== ''}
                filtered={pickCount(picks) > 0}
                onClearFilters={() => setPicks(NO_PICKS)}
              />
            )}
          </TabsContent>
        </Tabs>
        <footer className='bd-lib-foot'>
          {t(
            'Skill texts are adapted from public methods in open-source projects by OpenAI, Anthropic and others, used under their licences.'
          )}
          <button
            type='button'
            className='bd-link'
            onClick={() => openDialog('credits')}
          >
            {t('See sources and licences')}
          </button>
        </footer>
      </div>
      <ConfirmDialog
        open={toDelete != null}
        onOpenChange={(o) => {
          if (!o) setToDelete(null)
        }}
        title={t('Delete “{{name}}”?', { name: toDelete?.name ?? '' })}
        desc={t('It is removed from this device. This cannot be undone.')}
        confirmText={t('Delete')}
        destructive
        handleConfirm={() => {
          if (toDelete) {
            removeMySkill(toDelete.id)
            toast(t('Deleted “{{name}}”', { name: toDelete.name }))
          }
          setToDelete(null)
        }}
      />
    </div>
  )
}
