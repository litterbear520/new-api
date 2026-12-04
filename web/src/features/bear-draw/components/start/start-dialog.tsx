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
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Info,
  Link2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog'
import { useMoney } from '@/features/draw/hooks/use-money'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import { IMAGE_MODEL_META } from '../../constants'
import type { GalleryItem } from '../../data/gallery'
import { estimatePicture } from '../../lib/engine'
import { autoImageModel } from '../../lib/image-model'
import { picturesEnv } from '../../lib/pictures'
import { altPrompt, foreignModel, startsInAlt } from '../gallery/gallery-item'
import { GalleryPrompt } from '../gallery/gallery-prompt'
import { ModelIcon } from '../model-icon'
import { type MediaItem, MediaStrip } from './media-strip'
import { MissingHint, StartForm } from './start-form'
import { ideaSpec } from './start-spec'
import { useStartForm } from './use-start-form'

/** The address that opens this idea's window (H-25). */
const ideaLink = (id: string): string => {
  const url = new URL('/draw', window.location.origin)
  url.searchParams.set('idea', id)
  return url.href
}

/** The large picture, the photo it was made from, then the other samples. */
function mediaOf(it: GalleryItem, original: string): MediaItem[] {
  const items: MediaItem[] = [{ src: it.coverLarge || it.cover }]
  const before = it.beforeLarge || it.before
  if (before) items.push({ src: before, label: original })
  for (const src of it.more) items.push({ src })
  // the same file twice would be one thumbnail key
  return items.filter((m, i) => items.findIndex((x) => x.src === m.src) === i)
}

function Credit(props: { item: GalleryItem }) {
  const { t } = useTranslation()
  const it = props.item
  const author = it.author?.name || t('Unknown')
  return (
    <p className='bd-gd-credit'>
      {t('Author')}{' '}
      {it.author?.url ? (
        <a href={it.author.url} target='_blank' rel='noreferrer'>
          {author}
        </a>
      ) : (
        author
      )}
      {it.post && (
        <>
          {' · '}
          <a href={it.post} target='_blank' rel='noreferrer'>
            {t('Original post')}
            <ExternalLink aria-hidden='true' />
          </a>
        </>
      )}
      <br />
      {t('Collected in')}{' '}
      <a href={it.url || it.repoUrl} target='_blank' rel='noreferrer'>
        {it.repo}
      </a>
      {it.license ? ` (${it.license})` : ''}
    </p>
  )
}

/** What a picture of it costs with the model the home page draws with. */
function Price(props: { item: GalleryItem }) {
  const { t } = useTranslation()
  const money = useMoney()
  // 自动: what the home composer draws with until a model is picked
  const model = autoImageModel(picturesEnv()?.imageModels ?? [])
  const it = props.item
  const usd = estimatePicture(model, {
    edit: it.needsPhoto,
    refs: it.needsPhoto ? 1 : 0,
    transparent: false,
  })
  return (
    <dl className='bd-gd-meta'>
      <dt>{t('Aspect ratio')}</dt>
      <dd>{it.ratio === 'auto' ? t('Follows the original') : it.ratio}</dd>
      <dt>{t('Image model')}</dt>
      <dd>
        <ModelIcon model={model} size={14} />
        {IMAGE_MODEL_META[model]?.name ?? model}
      </dd>
      {usd != null && (
        <>
          <dt>{t('Roughly')}</dt>
          <dd>
            {t('{{price}} per picture; failed ones are free', {
              price: money.cost(usd),
            })}
          </dd>
        </>
      )}
    </dl>
  )
}

/**
 * 上一个 / 下一个: at the first or last idea it is not there to see, press
 * or read, yet keeps its place, so × does not move under the pointer.
 */
function StepButton(props: {
  to: GalleryItem | null
  label: string
  held: boolean
  onStep: (item: GalleryItem) => void
  children: ReactNode
}) {
  const { to } = props
  return (
    <Button
      type='button'
      variant='ghost'
      size='icon-sm'
      aria-label={props.label}
      disabled={props.held || !to}
      style={to ? undefined : { visibility: 'hidden' }}
      onClick={() => to && props.onStep(to)}
    >
      {props.children}
    </Button>
  )
}

type BodyProps = {
  item: GalleryItem
  prev: GalleryItem | null
  next: GalleryItem | null
  onStep: (item: GalleryItem) => void
  /** Set while the form is sent or a picture is stored: it cannot close. */
  held: RefObject<boolean>
}

function Body(props: BodyProps) {
  const { t, i18n } = useTranslation()
  const it = props.item
  const spec = useMemo(() => ideaSpec(it), [it])
  const form = useStartForm(spec)
  const hintId = useId()
  const saved = useBearDrawStore((s) => s.ideaFavorites.includes(it.id))
  const toggleSaved = useBearDrawStore((s) => s.toggleIdeaFavorite)
  // the prompt in the other language, when that one is read: at first
  // the Chinese one of an English prompt in a Chinese interface
  const [alt, setAlt] = useState<string | null>(() =>
    startsInAlt(it, i18n.language) ? altPrompt(it) : null
  )
  const media = useMemo(() => mediaOf(it, t('Original')), [it, t])
  const foreign = foreignModel(it)
  const held = form.busy || form.coming > 0
  const onShare = async () => {
    const url = ideaLink(it.id)
    try {
      await navigator.clipboard.writeText(url)
      toast(t('Link copied'))
    } catch {
      toast(t('Copy this link: {{url}}', { url }))
    }
  }
  const { held: heldRef } = props
  useEffect(() => {
    heldRef.current = held
  }, [heldRef, held])

  return (
    <div className='bd-gd'>
      <div className='bd-gd-hd'>
        <DialogTitle className='bd-gd-title'>{it.title}</DialogTitle>
        <div className='bd-gd-acts'>
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label={t('Save this idea')}
            aria-pressed={saved}
            onClick={() => toggleSaved(it.id)}
          >
            <Bookmark
              aria-hidden='true'
              fill={saved ? 'currentColor' : 'none'}
            />
          </Button>
          <Button
            type='button'
            variant='ghost'
            size='icon-sm'
            aria-label={t('Copy link')}
            onClick={() => void onShare()}
          >
            <Link2 aria-hidden='true' />
          </Button>
          <StepButton
            to={props.prev}
            label={t('Previous idea')}
            held={held}
            onStep={props.onStep}
          >
            <ChevronLeft aria-hidden='true' />
          </StepButton>
          <StepButton
            to={props.next}
            label={t('Next idea')}
            held={held}
            onStep={props.onStep}
          >
            <ChevronRight aria-hidden='true' />
          </StepButton>
          <DialogClose
            render={
              <Button
                type='button'
                variant='ghost'
                size='icon-sm'
                aria-label={t('Close')}
              />
            }
          >
            <X aria-hidden='true' />
          </DialogClose>
        </div>
      </div>
      <div className='bd-gd-l'>
        <MediaStrip items={media} title={it.title} />
      </div>
      <div className='bd-gd-r'>
        <div className='bd-gd-tags'>
          <span className='bd-tag'>{it.category}</span>
          {it.needsPhoto && (
            <span className='bd-tag bd-tag-accent'>
              <Upload aria-hidden='true' />
              {t('Needs your photo')}
            </span>
          )}
        </div>
        {it.why ? (
          <DialogDescription className='bd-gd-why'>{it.why}</DialogDescription>
        ) : null}
        <details className='bd-gd-more-prompt'>
          <summary>{t('See the prompt')}</summary>
          <GalleryPrompt item={it} alt={alt} onAlt={setAlt} />
        </details>
        <StartForm form={form} />
        <Price item={it} />
        {foreign && (
          <p className='bd-gd-note'>
            <Info aria-hidden='true' />
            {t(
              'This one was written for {{model}}; gpt-image draws it a little differently.',
              { model: foreign }
            )}
          </p>
        )}
        <Credit item={it} />
        <div className='bd-gd-go'>
          <Button
            type='button'
            className='bd-btn-ink bd-gd-use'
            disabled={!form.ready}
            aria-busy={form.busy || undefined}
            aria-describedby={form.missing.length ? hintId : undefined}
            onClick={() => void form.submit({ alt })}
          >
            <Sparkles aria-hidden='true' />
            {form.busy ? t('Starting…') : t('Start making')}
          </Button>
          <MissingHint form={form} id={hintId} />
        </div>
      </div>
    </div>
  )
}

export type StartDialogProps = {
  /** Kept after closing, so the window fades out with its content. */
  item: GalleryItem | null
  open: boolean
  /** The ideas before and after it in the category shown (H-23). */
  prev: GalleryItem | null
  next: GalleryItem | null
  onStep: (item: GalleryItem) => void
  onClose: () => void
  /** Where the focus goes back to: the idea's card, or the 创意 tab. */
  finalFocus: () => HTMLElement | null
}

/**
 * 开始制作 for an idea of the 创意 wall (H-13 to H-28): its samples, its
 * prompt, a form for its blanks and photo, and a button that starts a
 * project with them. It does not close while that is under way.
 */
export function StartDialog(props: StartDialogProps) {
  const held = useRef(false)
  const { onClose } = props
  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open && !held.current) onClose()
      }}
    >
      <DialogContent
        className='bd-pop bd-dlg bd-dlg-xl bd-dlg-gal'
        showCloseButton={false}
        finalFocus={props.finalFocus}
      >
        {props.item && (
          <Body
            key={props.item.id}
            item={props.item}
            prev={props.prev}
            next={props.next}
            onStep={props.onStep}
            held={held}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

export default StartDialog
