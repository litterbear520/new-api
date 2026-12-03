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
import { Archive, PanelLeftOpen } from 'lucide-react'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  mountNightSky,
  type NightSky,
} from '@/features/bear-chat/lib/night-sky'
import { Tip } from '@/features/draw/components/tip'
import { useMoney } from '@/features/draw/hooks/use-money'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import {
  saveNow,
  type SaveState,
  saveState,
  watchSaves,
} from '../../hooks/use-persistence'
import type { MarkInfo } from '../../lib/canvas/types'
import type { Project } from '../../types'
import { lastFinishedFrame } from '../canvas/canvas-actions'
import { CanvasView } from '../canvas/canvas-view'
import { openDialog } from '../dialogs/dialog-bus'
import type { CanvasHandle } from './use-canvas-focus'

// only an open canvas needs these: they load with its chunk
import '../../css/canvas.css'

/**
 * Night sky behind the canvas under the night sea (the chat page's sky,
 * without the sea), drawn once: a twinkling sky would repaint the whole
 * pane, and the canvas's bars over it, 30 times a second while you work.
 * It is built after the pictures show (building the stars and the Milky
 * Way is the heaviest part of opening a project); the pane's gradient
 * stands in until then.
 */
function CanvasSky() {
  const ref = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    let sky: NightSky | null = null
    const build = () => {
      sky = mountNightSky(cv, {
        horizon: () => 1e6,
        lantern: () => null,
        still: true,
      })
    }
    let cancel: () => void
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(build, { timeout: 600 })
      cancel = () => window.cancelIdleCallback(id)
    } else {
      const id = window.setTimeout(build, 200)
      cancel = () => window.clearTimeout(id)
    }
    return () => {
      cancel()
      sky?.dispose()
    }
  }, [])
  return (
    <div className='bd-cvp-sky' aria-hidden='true'>
      <canvas ref={ref} />
    </div>
  )
}

/** An empty canvas (C-65): where to start; only looking, where pictures come. */
function EmptyCanvas(props: { readOnly: boolean }) {
  const { t } = useTranslation()
  return (
    <div className='bd-cvp-empty'>
      <div className='bd-cvp-empty-art' aria-hidden='true'>
        <i />
        <i />
        <i />
      </div>
      <b>
        {props.readOnly
          ? t('Pictures will appear here')
          : t('Type your idea to start creating, or press C to chat')}
      </b>
      <span>
        {t('You can also drag product photos and references straight in')}
      </span>
    </div>
  )
}

const useSaveState = (id: string): SaveState =>
  useSyncExternalStore(watchSaves, () => saveState(id))

/**
 * Where saving the project is (C-66, C-67): 保存中… while a change waits or
 * is written, 已保存, or the failure with 重试保存.
 */
function SaveStatus(props: { projectId: string }) {
  const { t } = useTranslation()
  const state = useSaveState(props.projectId)
  if (state === 'off') return null
  if (state === 'failed') {
    return (
      <>
        <span className='bd-cvp-save is-failed' role='status'>
          {t('Save failed')}
        </span>
        <Button
          type='button'
          variant='ghost'
          size='sm'
          className='bd-cvp-act'
          onClick={() => saveNow(props.projectId)}
        >
          {t('Retry saving')}
        </Button>
      </>
    )
  }
  return (
    <span className='bd-cvp-save' role='status'>
      {state === 'saving' ? t('Saving…') : t('Saved')}
    </span>
  )
}

/**
 * The canvas side of a project: the canvas itself on the studio floor
 * (light) or under the night sky (the night sea), 「图会出现在这里」 while it is
 * empty, a bar with the cost, the brand kit and 导出, and — while the chat
 * is folded away — 展开对话 with the title. It stays mounted while hidden,
 * so coming back is instant.
 */
export function CanvasPane(props: {
  project: Project
  dark: boolean
  hidden: boolean
  /**
   * Narrow cards: the canvas is looked at, and a finished picture changed
   * only with its own tools (裁剪, 调色, 翻转与旋转, 矢量化, 快捷编辑, and
   * those that fill the chat's box).
   */
  narrow: boolean
  chatHidden: boolean
  canvasRef: (handle: CanvasHandle | null) => void
  onShowChat: () => void
  onEdit: (nodeIds: string[], text?: string) => void
  onMarked: (nodeId: string, png: Blob, marks?: MarkInfo[]) => void
  onUpload: (files: File[]) => void
  onExport: (groupId: string) => void
  /** C on the canvas: the chat, its box focused. */
  onChat: () => void
}) {
  const { t } = useTranslation()
  const money = useMoney()
  const kit = useBearDrawStore((s) => s.brandKit)
  const p = props.project
  const finished = lastFinishedFrame(p)
  // A failed save takes no more edits until it is saved (C-67).
  const failed = useSaveState(p.id) === 'failed'
  return (
    <section className='bd-cvp' aria-label={t('Canvas')} hidden={props.hidden}>
      {/* The night sky only while the project has no background of its own. */}
      {props.dark && !p.scene.background && <CanvasSky />}
      <div className='bd-cvp-root'>
        <CanvasView
          ref={props.canvasRef}
          project={p}
          readOnly={failed || (props.narrow && 'pictures')}
          onEdit={props.onEdit}
          onMarked={props.onMarked}
          onUpload={props.onUpload}
          onExport={props.onExport}
          onChat={props.onChat}
        />
      </div>
      {p.scene.items.length === 0 && <EmptyCanvas readOnly={props.narrow} />}
      {props.chatHidden && (
        <div className='bd-cvp-left'>
          <Tip label={t('Show the chat')} side='bottom'>
            <Button
              type='button'
              variant='ghost'
              size='icon-sm'
              className='bd-cvp-btn'
              aria-label={t('Show the chat')}
              onClick={props.onShowChat}
            >
              <PanelLeftOpen aria-hidden='true' />
            </Button>
          </Tip>
          <span className='bd-cvp-title'>
            {p.title || t('Untitled project')}
          </span>
        </div>
      )}
      <div className='bd-cvp-top'>
        <SaveStatus projectId={p.id} />
        {p.cost > 0 && (
          <span className='bd-cvp-cost bd-num'>
            {t('This project {{cost}}', { cost: money.cost(p.cost) })}
          </span>
        )}
        {kit && (
          <Tip label={t('Brand kit')} side='bottom'>
            <Button
              type='button'
              variant='ghost'
              size='sm'
              className='bd-cvp-brand'
              onClick={() => openDialog('brand')}
            >
              <span className='bd-cvp-sw' aria-hidden='true'>
                {kit.colors.slice(0, 3).map((c) => (
                  <i key={c} style={{ background: c }} />
                ))}
              </span>
              {kit.name}
            </Button>
          </Tip>
        )}
        {finished && (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='bd-cvp-act'
            onClick={() => props.onExport(finished)}
          >
            <Archive aria-hidden='true' />
            {t('Export')}
          </Button>
        )}
      </div>
    </section>
  )
}
