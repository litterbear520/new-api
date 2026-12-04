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
import { ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react'
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

const Lightbox = lazy(() => import('./lightbox'))

export type MediaItem = {
  src: string
  /** Shown under the picture, e.g. 原图. */
  label?: string
}

type MediaStripProps = {
  items: readonly MediaItem[]
  /** What the pictures show: their names are this and their number. */
  title: string
  /**
   * `stage`: one picture at a time, with thumbnails under it (an idea's
   * window). `row`: all of them in a row that scrolls sideways (a skill's
   * page).
   */
  mode?: 'stage' | 'row'
}

/** Where a row's arrows show: away from its start, short of its end. */
type RowEnds = { back: boolean; on: boolean }

function rowEnds(el: HTMLElement): RowEnds {
  const left = el.scrollLeft
  return { back: left > 1, on: left + el.clientWidth < el.scrollWidth - 1 }
}

/**
 * The row's arrows, from where it is scrolled (a swipe, a trackpad and a
 * wheel scroll it too); none while every picture is in view.
 */
function useRowEnds(
  slides: RefObject<HTMLDivElement | null>,
  row: boolean,
  items: readonly MediaItem[]
): RowEnds {
  const [ends, setEnds] = useState<RowEnds>({ back: false, on: false })
  useEffect(() => {
    const el = slides.current
    if (!row || !el) return
    const update = () =>
      setEnds((was) => {
        const now = rowEnds(el)
        return now.back === was.back && now.on === was.on ? was : now
      })
    update()
    el.addEventListener('scroll', update, { passive: true })
    // the pictures widen the row as they load; the view can change too
    const sizes = new ResizeObserver(update)
    sizes.observe(el)
    for (const slide of el.children) sizes.observe(slide)
    return () => {
      el.removeEventListener('scroll', update)
      sizes.disconnect()
    }
  }, [slides, row, items])
  return ends
}

/** Scrolls the row to the next picture not fully in view (`by` 1 or -1). */
function stepRow(el: HTMLElement, by: 1 | -1) {
  const start = el.getBoundingClientRect().left
  const kids = [...el.children]
  // the first one past the start, or the last one before it
  const order = by > 0 ? kids : kids.reverse()
  const to = order.find((slide) => {
    const x = slide.getBoundingClientRect().left - start
    return by > 0 ? x > 1 : x < -1
  })
  to?.scrollIntoView({ block: 'nearest', inline: 'start' })
}

/**
 * The samples of an idea or a skill (H-22, S-14): arrows step through
 * them and hide at the ends; 放大查看 opens the one shown in a Lightbox.
 */
export function MediaStrip(props: MediaStripProps) {
  const { t } = useTranslation()
  const { items, title } = props
  const row = props.mode === 'row'
  const [at, setAt] = useState(0)
  const [zoomed, setZoomed] = useState<number | null>(null)
  const [lightbox, setLightbox] = useState(false)
  if (zoomed != null && !lightbox) setLightbox(true)
  const slides = useRef<HTMLDivElement>(null)
  const ends = useRowEnds(slides, row, items)
  const last = items.length - 1
  const current = items[Math.min(at, last)]
  const back = row ? ends.back : at > 0
  const on = row ? ends.on : at < last
  const step = (by: 1 | -1) => {
    if (row && slides.current) stepRow(slides.current, by)
    else setAt((i) => Math.min(last, Math.max(0, i + by)))
  }

  if (!current) return null
  const nameOf = (i: number) => (items.length > 1 ? `${title} ${i + 1}` : title)

  return (
    <div className={cn('bd-ms', row ? 'bd-ms-row' : 'bd-ms-stage')}>
      <div className='bd-ms-view'>
        {row ? (
          <div ref={slides} className='bd-ms-slides'>
            {items.map((it, i) => (
              <button
                key={it.src}
                type='button'
                className='bd-ms-slide'
                aria-label={t('View “{{name}}” full size', {
                  name: nameOf(i),
                })}
                onClick={() => {
                  setAt(i)
                  setZoomed(i)
                }}
              >
                <img src={it.src} alt='' loading='lazy' decoding='async' />
                {it.label && <span className='bd-ms-label'>{it.label}</span>}
              </button>
            ))}
          </div>
        ) : (
          <figure className='bd-ms-one'>
            <img src={current.src} alt={nameOf(at)} decoding='async' />
            {current.label && (
              <figcaption className='bd-ms-label'>{current.label}</figcaption>
            )}
          </figure>
        )}
        {back && (
          <button
            type='button'
            className='bd-ms-step bd-ms-prev'
            aria-label={t('Previous picture')}
            onClick={() => step(-1)}
          >
            <ChevronLeft aria-hidden='true' />
          </button>
        )}
        {on && (
          <button
            type='button'
            className='bd-ms-step bd-ms-next'
            aria-label={t('Next picture')}
            onClick={() => step(1)}
          >
            <ChevronRight aria-hidden='true' />
          </button>
        )}
        {!row && (
          <button
            type='button'
            className='bd-ms-zoom'
            aria-label={t('View full size')}
            onClick={() => setZoomed(at)}
          >
            <Maximize2 aria-hidden='true' />
          </button>
        )}
      </div>
      {!row && items.length > 1 && (
        <div className='bd-ms-thumbs'>
          {items.map((it, i) => (
            <button
              key={it.src}
              type='button'
              aria-label={nameOf(i)}
              aria-current={i === at ? 'true' : undefined}
              onClick={() => setAt(i)}
            >
              <img src={it.src} alt='' loading='lazy' decoding='async' />
            </button>
          ))}
        </div>
      )}
      {/* kept once opened, so it fades out and gives the focus back */}
      {lightbox && (
        <Suspense fallback={null}>
          <Lightbox
            src={zoomed == null ? null : (items[zoomed]?.src ?? null)}
            alt={nameOf(zoomed ?? at)}
            onClose={() => setZoomed(null)}
          />
        </Suspense>
      )}
    </div>
  )
}
