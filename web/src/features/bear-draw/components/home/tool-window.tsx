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
import { useNavigate } from '@tanstack/react-router'
import { Folder, Upload } from 'lucide-react'
import { lazy, Suspense, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog'
import type { HomeToolId } from '@/stores/bear-draw-store'

import { SKIPPED_PICTURES_TEXT, storeFailedText } from '../../lib/attachments'
import { isPromptTool } from '../../lib/canvas/image-tools'
import { storeAttachments } from '../../lib/engine'
import { homeToolName } from '../../lib/tool-words'
import type { Attachment } from '../../types'
import { RefThumb } from '../composer/composer-refs'
import { isImageFile } from '../composer/use-attachments'
import { TOOL_ICONS } from './tool-icons'

const AssetPicker = lazy(() => import('../assets/asset-picker'))

type ToolWindowProps = {
  tool: HomeToolId
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * A home tool's window (H-30, H-31): pick one picture (upload, drop,
 * paste, or 我的素材), then 开始 starts a project with it on the canvas
 * and opens the tool there (startProject's arrival).
 */
export default function ToolWindow(props: ToolWindowProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const [picture, setPicture] = useState<Attachment | null>(null)
  /** The picture is being stored: the window stays open until it is. */
  const [coming, setComing] = useState(false)
  /** The project is being made: the window stays open and read-only. */
  const [busy, setBusy] = useState(false)
  const [assets, setAssets] = useState(false)
  const name = homeToolName(t, props.tool)
  const Icon = TOOL_ICONS[props.tool]
  const chat = props.tool !== 'quick' && isPromptTool(props.tool)

  const addFiles = async (files: File[]) => {
    if (busy || coming) return
    const file = files.find(isImageFile)
    if (!file) {
      if (files.length) toast(t('Only pictures can be added here'))
      return
    }
    setComing(true)
    try {
      const [stored] = await storeAttachments([file])
      if (stored) setPicture(stored)
      else toast(t(SKIPPED_PICTURES_TEXT))
    } catch (error) {
      toast.error(t(storeFailedText(error)))
    } finally {
      setComing(false)
    }
  }

  const start = async () => {
    if (!picture || busy || coming) return
    setBusy(true)
    try {
      const { startProject } = await import('../../lib/start-project')
      const id = await startProject({
        title: name,
        draft: { text: '' },
        pictures: [picture],
        tool: props.tool,
      })
      if (id) {
        void navigate({ to: '/draw', search: { p: id } })
        return
      }
    } catch (error) {
      toast.error(t(storeFailedText(error)))
    }
    setBusy(false)
  }

  /** The picture picked, one on its way, or the ways to pick one. */
  const pickArea = () => {
    if (picture) {
      return <RefThumb att={picture} onRemove={() => setPicture(null)} />
    }
    if (coming) {
      return (
        <div
          className='bd-ref bd-ref-coming'
          role='status'
          aria-label={t('Adding picture…')}
        />
      )
    }
    return (
      <>
        <button
          type='button'
          className='bd-ref bd-ref-add'
          onClick={() => input.current?.click()}
        >
          <Upload aria-hidden='true' />
          <span>{t('Upload')}</span>
        </button>
        <button
          type='button'
          className='bd-ref bd-ref-add'
          onClick={() => setAssets(true)}
        >
          <Folder aria-hidden='true' />
          <span>{t('My assets')}</span>
        </button>
        <p className='bd-tw-hint'>{t('Or drop or paste a picture here.')}</p>
      </>
    )
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (open || !(busy || coming)) props.onOpenChange(open)
      }}
    >
      <DialogContent
        className='bd-pop bd-dlg bd-dlg-md bd-tw'
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          void addFiles([...e.dataTransfer.files])
        }}
        onPaste={(e) => {
          const files = [...e.clipboardData.files]
          if (!files.length) return
          e.preventDefault()
          void addFiles(files)
        }}
      >
        <DialogTitle className='bd-dlg-t bd-tw-t'>
          <Icon aria-hidden='true' />
          {name}
        </DialogTitle>
        <DialogDescription>
          {chat
            ? t(
                'Pick a picture. A new project puts it on its canvas, and the chat box gets the picture with what to do, for you to send.'
              )
            : t(
                'Pick a picture. A new project puts it on its canvas and opens this tool on it.'
              )}
        </DialogDescription>
        <fieldset className='bd-tw-pick' disabled={busy}>
          {pickArea()}
        </fieldset>
        <input
          ref={input}
          type='file'
          accept='image/*'
          hidden
          aria-label={t('Upload')}
          onChange={(e) => {
            const picked = [...(e.target.files ?? [])]
            e.target.value = ''
            void addFiles(picked)
          }}
        />
        <DialogFooter>
          <Button
            type='button'
            className='bd-btn-ink'
            disabled={!picture || coming || busy}
            aria-busy={busy || undefined}
            onClick={() => void start()}
          >
            {busy ? t('Starting…') : t('Start')}
          </Button>
        </DialogFooter>
        {assets && (
          <Suspense fallback={null}>
            <AssetPicker
              open
              onOpenChange={(open) => {
                if (!open) setAssets(false)
              }}
              use='one'
              max={1}
              onPick={([f]) => {
                if (!f) return
                setPicture({
                  id: f.id,
                  w: f.w,
                  h: f.h,
                  ...(f.clear ? { clear: true } : {}),
                  name: f.name,
                  library: true,
                })
              }}
            />
          </Suspense>
        )}
      </DialogContent>
    </Dialog>
  )
}
