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
import { useCanGoBack, useNavigate, useRouter } from '@tanstack/react-router'
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import type { GalleryItem } from '../../data/gallery'
import { useKept } from '../library/use-skills'
import { GalleryWall, WallPlaceholder } from './gallery-wall'
import { useGallery } from './use-gallery'

const StartDialog = lazy(() => import('../start/start-dialog'))

const ALL = 'all'
/** The 已收藏 category, there while some ideas are saved. */
const SAVED = '\u0000saved'

/**
 * The 创意 tab of the home feed: prompts from open-source collections, as
 * a wall. An idea's 开始制作 window is open while the address names it
 * (`?idea=<id>`, H-25, H-26).
 */
export function GalleryPanel(props: { idea?: string }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const router = useRouter()
  const canGoBack = useCanGoBack()
  const gallery = useGallery()
  const panel = useRef<HTMLDivElement>(null)
  const [picked, setCat] = useState(ALL)
  const favorites = useBearDrawStore((s) => s.ideaFavorites)

  const items = gallery.status === 'ready' ? gallery.data.GALLERY : null
  const cats = gallery.status === 'ready' ? gallery.data.GALLERY_CATEGORIES : []
  // saved ones the wall no longer has are left out
  const saved = useMemo(() => {
    const byId = new Map((items ?? []).map((it) => [it.id, it]))
    return favorites.flatMap((id) => byId.get(id) ?? [])
  }, [items, favorites])
  // the last one unsaved: 已收藏 goes, and the wall shows 全部
  if (picked === SAVED && items && !saved.length) setCat(ALL)
  const cat = picked === SAVED && !saved.length ? ALL : picked
  const shown = useMemo(() => {
    if (cat === SAVED) return saved
    return (items ?? []).filter((it) => cat === ALL || it.category === cat)
  }, [items, saved, cat])

  const { idea } = props
  const item = (idea && items?.find((it) => it.id === idea)) || null
  const open = useKept(item)
  const at = open ? shown.indexOf(open) : -1
  // the idea the window shows when it closes: its card gets the focus back
  const last = useRef<string | null>(null)
  const openId = open?.id ?? null
  useEffect(() => {
    last.current = openId
  }, [openId])

  useEffect(() => {
    // an idea the wall does not have: the address drops it
    if (idea && items && !item) {
      void navigate({ to: '/draw', search: {}, replace: true })
    }
  }, [idea, items, item, navigate])
  useEffect(() => {
    // opened from its address, or taken out of 已收藏: shown among 全部
    if (item && !shown.includes(item)) setCat(ALL)
  }, [item, shown])

  const onOpen = useCallback(
    (it: GalleryItem) =>
      void navigate({ to: '/draw', search: { idea: it.id } }),
    [navigate]
  )
  const onStep = useCallback(
    (it: GalleryItem) =>
      void navigate({ to: '/draw', search: { idea: it.id }, replace: true }),
    [navigate]
  )
  // the entry being left: a second close before the address changes is not
  // a second step back
  const leaving = useRef<unknown>(null)
  const onClose = useCallback(() => {
    const here = router.history.location
    if (leaving.current === here) return
    // opened on this page: back to the entry it was opened from; opened
    // from a link, nothing came before it here: the home page in its place
    if (canGoBack) {
      leaving.current = here
      router.history.back()
    } else void navigate({ to: '/draw', search: {}, replace: true })
  }, [router, canGoBack, navigate])
  const finalFocus = useCallback(() => {
    const box = panel.current
    const cards = box?.querySelectorAll<HTMLElement>('[data-idea]') ?? []
    const card = [...cards].find((c) => c.dataset.idea === last.current)
    // opened from the address: no card was pressed
    const tab = box
      ?.closest('.bd-feed')
      ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
    return card ?? tab ?? null
  }, [])

  return (
    <div ref={panel}>
      <p className='bd-muted bd-feed-note'>
        {t(
          'From open-source prompt collections on GitHub; authors are in the details.'
        )}
      </p>
      {gallery.status === 'loading' && <WallPlaceholder />}
      {gallery.status === 'failed' && (
        <div className='bd-gal-failed' role='alert'>
          <span>{t('The ideas did not load.')}</span>
          <Button
            type='button'
            variant='outline'
            size='sm'
            onClick={gallery.retry}
          >
            {t('Try again')}
          </Button>
        </div>
      )}
      {gallery.status === 'ready' && (
        <Tabs
          value={cat}
          onValueChange={(v) => setCat(String(v))}
          className='bd-tabs-root'
        >
          <TabsList
            variant='line'
            className='bd-tabs bd-cats'
            aria-label={t('Idea categories')}
          >
            <TabsTrigger value={ALL} className='bd-tab'>
              {t('All')}
            </TabsTrigger>
            {saved.length > 0 && (
              <TabsTrigger value={SAVED} className='bd-tab'>
                {t('Favourites')}
              </TabsTrigger>
            )}
            {cats.map((c) => (
              <TabsTrigger key={c} value={c} className='bd-tab'>
                {c}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value={cat} className='bd-tabpanel'>
            <GalleryWall key={cat} items={shown} onOpen={onOpen} />
          </TabsContent>
        </Tabs>
      )}
      {open && (
        <Suspense fallback={null}>
          <StartDialog
            item={open}
            open={item != null}
            prev={at > 0 ? shown[at - 1] : null}
            next={at >= 0 && at < shown.length - 1 ? shown[at + 1] : null}
            onStep={onStep}
            onClose={onClose}
            finalFocus={finalFocus}
          />
        </Suspense>
      )}
    </div>
  )
}
