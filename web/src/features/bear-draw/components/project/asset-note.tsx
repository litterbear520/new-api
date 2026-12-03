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
import { Folder, PanelRight } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useImageUrl } from '@/features/draw/hooks/use-image-url'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import { images } from '../../lib/canvas-model'
import type { ImageItem, Project } from '../../types'
import { usePartActions } from '../parts/part-actions'

/*
 * The top of the chat. A project made from one of 我的素材 shows what it
 * was (素材参考, L-15): its name, its description (six lines until opened),
 * its pictures and 在画布里查看. An empty project without a brand kit in
 * use offers 设置品牌套件 (L-18). Neither is a message: the planner reads
 * the note itself (lib/agent/prompt.ts).
 */

/** Thumbnails shown before 「+N」. */
const SHOWN = 6

function Thumb(props: { it: ImageItem }) {
  const url = useImageUrl(props.it.img?.id, 'thumb')
  return (
    <span className='bd-anote-th'>
      {url && <img src={url} alt={props.it.label} title={props.it.label} />}
    </span>
  )
}

/** A description of six lines at most, until 展开. */
function Description(props: { text: string }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLParagraphElement>(null)
  const [open, setOpen] = useState(false)
  const [long, setLong] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (el && !open) setLong(el.scrollHeight > el.clientHeight + 1)
  }, [props.text, open])
  return (
    <>
      <p ref={ref} className='bd-anote-desc' data-open={open ? '' : undefined}>
        {props.text}
      </p>
      {(long || open) && (
        <button
          type='button'
          className='bd-link bd-anote-more'
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? t('Show less') : t('Show more')}
        </button>
      )}
    </>
  )
}

export function AssetNoteCard(props: { project: Project }) {
  const { t } = useTranslation()
  const parts = usePartActions()
  const note = props.project.assetNote
  if (!note) return null
  const pictures = note.frame
    ? images(props.project.scene).filter(
        (it) => it.frameId === note.frame && it.img
      )
    : []
  const description = note.description.trim()
  return (
    <section className='bd-anote' aria-label={t('Asset reference')}>
      <header className='bd-anote-hd'>
        <Folder aria-hidden='true' />
        <span>{t('Asset reference')}</span>
      </header>
      <strong className='bd-anote-name'>{note.name}</strong>
      {description && <Description text={description} />}
      {pictures.length > 0 && (
        <div className='bd-anote-ths'>
          {pictures.slice(0, SHOWN).map((it) => (
            <Thumb key={it.id} it={it} />
          ))}
          {pictures.length > SHOWN && (
            <span className='bd-anote-th bd-anote-n bd-num'>
              +{pictures.length - SHOWN}
            </span>
          )}
        </div>
      )}
      {note.frame && pictures.length > 0 && (
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='bd-anote-go'
          onClick={() => parts.openCanvas([note.frame as string])}
        >
          <PanelRight aria-hidden='true' />
          {t('View on the canvas')}
        </Button>
      )}
    </section>
  )
}

/** An empty project with no brand kit in use: 设置品牌套件, in a new tab. */
export function ProjectWelcome(props: { project: Project }) {
  const { t } = useTranslation()
  const brandKit = useBearDrawStore((s) => s.brandKit)
  if (props.project.messages.length || brandKit) return null
  return (
    <div className='bd-welcome'>
      <Button
        type='button'
        variant='outline'
        size='sm'
        onClick={() =>
          window.open('/draw?view=assets&tab=brand', '_blank', 'noopener')
        }
      >
        <Folder aria-hidden='true' />
        {t('Set up a brand kit')}
      </Button>
    </div>
  )
}
