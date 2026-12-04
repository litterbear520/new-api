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
import { Sparkles, Upload } from 'lucide-react'
import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import type { GalleryItem } from '../../data/gallery'
import {
  cardBadge,
  COVER_SMALL_W,
  COVER_W,
  coverRatio,
  shownPrompt,
} from './gallery-item'
import { promptSnippet } from './prompt-template'

type GalleryCardProps = {
  item: GalleryItem
  /** The card's width on screen (`sizes`), for picking the picture size. */
  sizes: string
  /** In the wall's top row: loads at once, before the rest. */
  top: boolean
  /** One of the first two covers of the top row. */
  lead?: boolean
  onTopLoaded?: () => void
  /** The card or its 开始制作 was pressed: the idea's window opens. */
  onOpen: (item: GalleryItem) => void
}

/** One picture on the 玩法 wall: it and its 「开始制作」 open the idea's window. */
export const GalleryCard = memo(function GalleryCard(props: GalleryCardProps) {
  const { t, i18n } = useTranslation()
  const it = props.item
  const badge = cardBadge(it)
  return (
    <figure className='bd-gc'>
      <div className='bd-gc-media' style={{ aspectRatio: coverRatio(it) }}>
        <button
          type='button'
          className='bd-gc-open'
          data-idea={it.id}
          aria-label={t('Open the idea “{{title}}”', { title: it.title })}
          onClick={() => props.onOpen(it)}
        >
          <img
            src={it.cover}
            srcSet={
              it.coverSmall === it.cover
                ? undefined
                : `${it.coverSmall} ${COVER_SMALL_W}w, ${it.cover} ${COVER_W}w`
            }
            sizes={props.sizes}
            alt=''
            // The top row loads at once. Only its first two covers ask for
            // a high priority (one of them is the page's largest paint on a
            // common screen); more than that and they compete with each other.
            loading={props.top ? 'eager' : 'lazy'}
            fetchPriority={props.lead ? 'high' : undefined}
            decoding='async'
            onLoad={props.onTopLoaded}
            onError={props.onTopLoaded}
          />
        </button>
        {badge === 'photo' && (
          <span className='bd-gc-ba'>
            <Upload aria-hidden='true' />
            {t('Uses your photo')}
          </span>
        )}
        {badge === 'native' && (
          <span className='bd-gc-ba bd-gc-native'>
            {t('GPT Image 2.5 original')}
          </span>
        )}
        <div className='bd-gc-hover'>
          <p aria-hidden='true'>
            {promptSnippet(shownPrompt(it, i18n.language))}
          </p>
          <button
            type='button'
            className='bd-gc-use'
            aria-label={t('Start making “{{title}}”', { title: it.title })}
            onClick={() => props.onOpen(it)}
          >
            <Sparkles aria-hidden='true' />
            {t('Start making')}
          </button>
        </div>
      </div>
      <figcaption>
        <b>{it.title}</b>
        <span>{it.category}</span>
      </figcaption>
    </figure>
  )
})
