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
import { Tabs as TabsPrimitive } from '@base-ui/react/tabs'
import { Link } from '@tanstack/react-router'
import {
  BookOpen,
  ChevronRight,
  FileUp,
  Folder,
  Pencil,
  Sparkles,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

import type { Skill } from '../../types'
import { openDialog } from '../dialogs/dialog-bus'
import { GalleryPanel } from '../gallery/gallery-section'
import { SkillsPanel } from './skills-feed'
import { barHeight, pageScroller } from './use-home'

export type FeedTab = 'ideas' | 'skills' | 'assets'

const feedTab = (v: unknown): FeedTab =>
  v === 'skills' || v === 'assets' ? v : 'ideas'

/** The tab last shown; kept while the page is open, so a project and back keeps it. */
let lastTab: FeedTab = 'ideas'

type HomeFeedProps = {
  /** An idea whose window is open (`?idea=`): the 创意 tab shows. */
  idea?: string
  onOpenSkill: (skill: Skill) => void
  onTrySkill: (skill: Skill) => void
}

/** 创意 | 技能 | 我的素材 under the hero; the tab bar goes up with the wall. */
export function HomeFeed(props: HomeFeedProps) {
  const { t } = useTranslation()
  const { idea } = props
  const [tab, setTab] = useState<FeedTab>(idea ? 'ideas' : lastTab)
  const ref = useRef<HTMLElement>(null)

  useEffect(() => {
    if (!idea) return
    lastTab = 'ideas'
    setTab('ideas')
  }, [idea])

  const pick = useCallback((next: FeedTab) => {
    lastTab = next
    setTab(next)
    const feed = ref.current
    const box = feed && pageScroller(feed)
    if (!feed || !box) return
    const top =
      feed.getBoundingClientRect().top -
      box.getBoundingClientRect().top -
      barHeight(box)
    // the feed's top has gone up under the site bar: the other tab starts there
    if (top < 0) {
      box.scrollTo({ top: box.scrollTop + top, behavior: 'instant' })
    }
  }, [])

  return (
    <section ref={ref} className='bd-sec bd-feed'>
      <Tabs
        value={tab}
        onValueChange={(v) => pick(feedTab(v))}
        className='bd-tabs-root'
      >
        <div className='bd-feed-bar'>
          <TabsList
            className='bd-feed-tabs'
            aria-label={t('Ideas, skills and My assets')}
          >
            <TabsPrimitive.Indicator className='bd-feed-ind' />
            <TabsTrigger value='ideas' className='bd-feed-tab'>
              <Sparkles aria-hidden='true' />
              {t('Ideas')}
            </TabsTrigger>
            <TabsTrigger value='skills' className='bd-feed-tab'>
              <BookOpen aria-hidden='true' />
              {t('Skills')}
            </TabsTrigger>
            <TabsTrigger value='assets' className='bd-feed-tab'>
              <Folder aria-hidden='true' />
              {t('My assets')}
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value='ideas' className='bd-tabpanel'>
          <GalleryPanel idea={idea} />
        </TabsContent>
        <TabsContent value='skills' className='bd-tabpanel'>
          <div className='bd-feed-acts'>
            <Link
              to='/draw'
              search={{ view: 'skills', tab: 'mine' }}
              className='bd-feed-act'
            >
              <Pencil aria-hidden='true' />
              {t('My skills')}
            </Link>
            <button
              type='button'
              className='bd-feed-act'
              onClick={() => openDialog('import-skill')}
            >
              <FileUp aria-hidden='true' />
              {t('Import')}
            </button>
            <Link
              to='/draw'
              search={{ view: 'skills' }}
              className='bd-link bd-feed-all'
            >
              {t('All skills')}
              <ChevronRight aria-hidden='true' />
            </Link>
          </div>
          <SkillsPanel onOpen={props.onOpenSkill} onTry={props.onTrySkill} />
        </TabsContent>
        {/* L-24: what it is and the way there; the library is not read here. */}
        <TabsContent value='assets' className='bd-tabpanel'>
          <div className='bd-feed-assets'>
            <h2>{t('My assets')}</h2>
            <p>
              {t(
                'Keep brand kits, characters, products and your own references, then use them in any project.'
              )}
            </p>
            <Link
              to='/draw'
              search={{ view: 'assets' }}
              className='bd-feed-act'
            >
              <Folder aria-hidden='true' />
              {t('Open My assets')}
            </Link>
          </div>
        </TabsContent>
      </Tabs>
    </section>
  )
}
