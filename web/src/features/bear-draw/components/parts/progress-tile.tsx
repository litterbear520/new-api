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
  Download,
  FileText,
  Sparkles,
  Square,
  TriangleAlert,
} from 'lucide-react'
import { lazy, Suspense, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Tip } from '@/features/draw/components/tip'
import { useImageUrl } from '@/features/draw/hooks/use-image-url'
import { useMoney } from '@/features/draw/hooks/use-money'
import { useNow } from '@/features/draw/hooks/use-now'
import { downloadImage, fullImageBlob } from '@/features/draw/lib/images'
import { cn } from '@/lib/utils'
import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import { image } from '../../lib/canvas-model'
import { retryPicture } from '../../lib/engine'
import { halftonePhase } from '../../lib/halftone'
import { sentPromptOf } from '../../lib/pictures'
import type { ProgressItem } from '../../types'
import { blocksDownloads, openSaveSheet } from '../canvas/save-sheet-state'
import { failureLines, noteText } from './failure-text'
import { sizeAspect } from './format'
import { NoteLineText } from './note-line'
import { useHalftone } from './use-halftone'

const SentPrompt = lazy(() => import('../canvas/sent-prompt-dialog'))

/** Shape of the tile: the picture, else the delivery size, else the frame. */
function useTileAspect(projectId: string, it: ProgressItem): string {
  const frame = useBearDrawStore((s) => {
    const p = s.projects.find((x) => x.id === projectId)
    const node = p && image(p.scene, it.nodeId)
    return node ? `${node.natural.w} / ${node.natural.h}` : null
  })
  if (it.img) return `${it.img.w} / ${it.img.h}`
  return sizeAspect(it.size) ?? frame ?? '1 / 1'
}

/** 「开始画」→「画细节」→「收尾」, refreshed every second while drawing. */
function DrawingWord(props: { item: ProgressItem }) {
  const { t } = useTranslation()
  const now = useNow(true, 1000)
  const it = props.item
  const secs = (now - (it.startedAt ?? now)) / 1000
  const phase = halftonePhase(secs, it.model, it.edit)
  if (phase === 'start') return t('Starting')
  if (phase === 'details') return t('Adding details')
  if (phase === 'finish') return t('Finishing up')
  return t('Slower than usual, still drawing')
}

function CaptionRight(props: { item: ProgressItem }) {
  const { t } = useTranslation()
  const money = useMoney()
  const it = props.item
  switch (it.status) {
    case 'done': {
      const bits = [
        it.secs != null ? t('{{count}} s', { count: it.secs }) : '',
        it.cost != null ? money.cost(it.cost) : '',
      ]
      return bits.filter(Boolean).join(' · ')
    }
    case 'drawing':
      return <DrawingWord item={it} />
    case 'queued':
      return t('Queued')
    case 'stopped':
      return t('Stopped · not charged')
    case 'lost':
      return t('Not finished')
    default:
      // No answer read: it may have been charged (failure-text.ts says so).
      return it.error?.reach === 'unanswered'
        ? t('Failed')
        : t('Failed · not charged')
  }
}

/**
 * A failed, lost or stopped picture: why, a way to draw it again, and
 * what its request sent (实际生图提示词).
 */
function TileProblem(props: {
  projectId: string
  item: ProgressItem
  aspect: string
  onSentPrompt: () => void
}) {
  const { t } = useTranslation()
  const it = props.item
  const stopped = it.status === 'stopped'
  const Icon = stopped ? Square : TriangleAlert
  // why, then which model, so the user can try again or pick another
  const lines = failureLines(t, it)
  const model = lines.at(-1) ?? ''
  const reason = lines.length > 1 ? noteText(lines[0]) : null
  // the server's own words, for the errors without a kind of their own
  const said = it.error?.message
  return (
    <div
      className='bd-tile-box bd-tile-prob'
      style={{ aspectRatio: props.aspect }}
      title={[reason, said].filter(Boolean).join('\n') || undefined}
    >
      <Icon className='bd-tile-pi' aria-hidden='true' />
      {reason && <span className='bd-tile-why'>{reason}</span>}
      <span className='bd-tile-model'>
        <NoteLineText line={model} />
      </span>
      {it.job && (
        <Button
          type='button'
          size='xs'
          variant='outline'
          className='bd-tile-retry'
          aria-label={
            stopped
              ? t('Draw “{{label}}”', { label: it.label })
              : t('Retry “{{label}}”', { label: it.label })
          }
          onClick={() => retryPicture(props.projectId, it.nodeId)}
        >
          {stopped ? t('Draw it') : t('Retry')}
        </Button>
      )}
      {it.job && (
        <Tip label={t('Prompt sent to the image model')}>
          <button
            type='button'
            className='bd-tile-sent'
            aria-label={t('Prompt sent to the image model')}
            onClick={props.onSentPrompt}
          >
            <FileText aria-hidden='true' />
          </button>
        </Tip>
      )}
    </div>
  )
}

/**
 * 下载 and 接着改 on a finished picture, so the two things people do most
 * need no canvas, and its 实际生图提示词. They show on hover or focus;
 * always on touch screens. 接着改 needs the picture on the canvas: it goes
 * when the picture was deleted there.
 */
function TileActions(props: {
  item: ProgressItem
  onCanvas: boolean
  onEdit: () => void
  /** WeChat and QQ ignore downloads: the canvas has the long-press sheet. */
  onSaveSheet: () => void
  onSentPrompt: () => void
}) {
  const { t } = useTranslation()
  const img = props.item.img
  if (!img) return null
  const save = () => {
    if (blocksDownloads(navigator.userAgent)) {
      openSaveSheet([
        {
          key: img.id,
          label: props.item.label,
          w: img.w,
          h: img.h,
          read: () => fullImageBlob(img.id),
        },
      ])
      props.onSaveSheet()
      return
    }
    void downloadImage(img.id).catch(() => toast.error(t('Download failed')))
  }
  return (
    <div className='bd-tile-acts'>
      {props.onCanvas && (
        <Tip label={t('Keep editing')}>
          <button
            type='button'
            aria-label={t('Keep editing “{{label}}”', {
              label: props.item.label,
            })}
            onClick={props.onEdit}
          >
            <Sparkles aria-hidden='true' />
          </button>
        </Tip>
      )}
      <Tip label={t('Download')}>
        <button
          type='button'
          aria-label={t('Download “{{label}}”', { label: props.item.label })}
          onClick={save}
        >
          <Download aria-hidden='true' />
        </button>
      </Tip>
      {props.item.job && (
        <Tip label={t('Prompt sent to the image model')}>
          <button
            type='button'
            aria-label={t('Prompt sent to the image model')}
            onClick={props.onSentPrompt}
          >
            <FileText aria-hidden='true' />
          </button>
        </Tip>
      )}
    </div>
  )
}

/**
 * One picture of a set in the chat: the dot screen while it waits or
 * draws, the picture once done (click to see it on the canvas), or why it
 * was not drawn with 重试.
 */
export function ProgressTile(props: {
  projectId: string
  item: ProgressItem
  index: number
  onOpen: (nodeId: string) => void
  onEdit: (nodeId: string) => void
}) {
  const { t } = useTranslation()
  const it = props.item
  const aspect = useTileAspect(props.projectId, it)
  const { hostRef, shown } = useHalftone(it, props.index)
  const onCanvas = useBearDrawStore((st) => {
    const p = st.projects.find((x) => x.id === props.projectId)
    return Boolean(p && image(p.scene, it.nodeId)?.status === 'ready')
  })
  const url = useImageUrl(shown ? it.img?.id : undefined, 'thumb')
  const [sentOpen, setSentOpen] = useState(false)
  const project = sentOpen ? findProject(props.projectId) : null
  const problem =
    it.status === 'failed' || it.status === 'lost' || it.status === 'stopped'
  return (
    <div className={cn('bd-tile', `is-${it.status}`)}>
      {problem ? (
        <TileProblem
          projectId={props.projectId}
          item={it}
          aspect={aspect}
          onSentPrompt={() => setSentOpen(true)}
        />
      ) : (
        <button
          type='button'
          className='bd-tile-box'
          style={{ aspectRatio: aspect }}
          aria-label={t('{{label}}, show on the canvas', { label: it.label })}
          onClick={() => props.onOpen(it.nodeId)}
        >
          <span ref={hostRef} className='bd-tile-ht' aria-hidden='true' />
          {shown && url && <img src={url} alt='' draggable={false} />}
        </button>
      )}
      {it.status === 'done' && shown && (
        <TileActions
          item={it}
          onCanvas={onCanvas}
          onEdit={() => props.onEdit(it.nodeId)}
          onSaveSheet={() => props.onOpen(it.nodeId)}
          onSentPrompt={() => setSentOpen(true)}
        />
      )}
      {sentOpen && (
        <Suspense fallback={null}>
          <SentPrompt
            view={project ? sentPromptOf(project, it.nodeId) : null}
            onClose={() => setSentOpen(false)}
          />
        </Suspense>
      )}
      <div className='bd-tile-cap'>
        <b>{it.label}</b>
        <span className='bd-tile-r bd-num'>
          <CaptionRight item={it} />
        </span>
      </div>
    </div>
  )
}
