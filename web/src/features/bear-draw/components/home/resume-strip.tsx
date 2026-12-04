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
import { Link } from '@tanstack/react-router'
import {
  ChevronRight,
  Ellipsis,
  Image as ImageIcon,
  Pencil,
  Trash2,
} from 'lucide-react'
import { lazy, Suspense, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useRelativeTime } from '@/features/draw/components/relative-time'
import { useImageUrl } from '@/features/draw/hooks/use-image-url'
import { useMoney } from '@/features/draw/hooks/use-money'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import { images } from '../../lib/canvas-model'
import { deleteProject, renameProject } from '../../lib/engine'
import type { Project } from '../../types'
import { RenameField } from '../project/rename-field'
import { useWarmOnUse } from './use-home'

// Loaded the first time they are asked for.
const ProjectsDialog = lazy(() => import('./projects-dialog'))
const ConfirmDialog = lazy(() =>
  import('@/components/confirm-dialog').then((m) => ({
    default: m.ConfirmDialog,
  }))
)

/** Recent projects shown as buttons; all of them are in 「全部」. */
const RECENT = 3

/**
 * One recent project: the link opens it; 「···」 renames it in place or
 * deletes it (asked first). `onDeleted` puts the focus somewhere still
 * on the page.
 */
function ResumeItem(props: { project: Project; onDeleted: () => void }) {
  const { t } = useTranslation()
  const ago = useRelativeTime()
  const money = useMoney()
  const [renaming, setRenaming] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const deleted = useRef(false)
  const p = props.project
  const first = images(p.scene).find((n) => n.status === 'ready' && n.img)
  const url = useImageUrl(first?.img?.id, 'thumb')
  const title = p.title || t('Untitled project')
  return (
    <span className='bd-resume-c'>
      {renaming ? (
        <RenameField
          className='bd-resume-in'
          value={p.title}
          onDone={(next) => {
            setRenaming(false)
            if (next != null && next.trim() !== p.title) {
              renameProject(p.id, next)
            }
          }}
        />
      ) : (
        <Link
          to='/draw'
          search={{ p: p.id }}
          className='bd-resume-i'
          title={title}
        >
          {url ? (
            <img src={url} alt='' />
          ) : (
            <span className='bd-resume-e' aria-hidden='true'>
              <ImageIcon />
            </span>
          )}
          <span className='bd-resume-t'>{title}</span>
          <span className='bd-resume-m'>
            {ago(p.updatedAt)}
            {p.cost > 0 ? ` · ${money.cost(p.cost)}` : ''}
          </span>
        </Link>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          className='bd-resume-more'
          aria-label={t('Actions for “{{title}}”', { title })}
        >
          <Ellipsis aria-hidden='true' />
        </DropdownMenuTrigger>
        <DropdownMenuContent align='start' className='bd-pmenu'>
          <DropdownMenuItem onClick={() => setRenaming(true)}>
            <Pencil aria-hidden='true' />
            {t('Rename')}
          </DropdownMenuItem>
          <DropdownMenuItem
            variant='destructive'
            onClick={() => {
              deleted.current = false
              setConfirming(true)
            }}
          >
            <Trash2 aria-hidden='true' />
            {t('Delete')}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {confirming && (
        <Suspense fallback={null}>
          <ConfirmDialog
            open
            onOpenChange={(open) => {
              if (!open) setConfirming(false)
            }}
            title={t('Delete “{{title}}”?', { title })}
            desc={t(
              'The conversation and the pictures only this project uses are deleted. This cannot be undone.'
            )}
            confirmText={t('Delete')}
            destructive
            finalFocus={() => !deleted.current}
            handleConfirm={() => {
              deleted.current = true
              setConfirming(false)
              void deleteProject(p.id)
              requestAnimationFrame(props.onDeleted)
            }}
          />
        </Suspense>
      )}
    </span>
  )
}

/**
 * 「继续上次」: the latest projects in one line under the composer, and
 * 「全部」, which opens every project in a window (projects-dialog.tsx).
 * The strip goes away with the last project; `onEmptied` then takes the
 * focus.
 */
export function ResumeStrip(props: { onEmptied?: () => void }) {
  const { t } = useTranslation()
  const projects = useBearDrawStore((s) => s.projects)
  const ref = useRef<HTMLElement>(null)
  const allRef = useRef<HTMLButtonElement>(null)
  // opened once: the window stays mounted to fade out
  const [all, setAll] = useState<boolean | null>(null)
  useWarmOnUse(ref)

  /** A project went: the first one left takes the focus, else `onEmptied`. */
  const afterDelete = () => {
    const next = ref.current?.querySelector<HTMLElement>('.bd-resume-i')
    if (next?.isConnected) next.focus()
    else props.onEmptied?.()
  }

  const dialog = all != null && (
    <Suspense fallback={null}>
      <ProjectsDialog
        open={all}
        onOpenChange={(open) => {
          setAll(open)
          // its last project deleted there: 全部 is gone with the strip
          if (!open && !useBearDrawStore.getState().projects.length) {
            requestAnimationFrame(() => props.onEmptied?.())
          }
        }}
        finalFocus={() =>
          allRef.current?.isConnected ? allRef.current : false
        }
      />
    </Suspense>
  )

  // the window stays where it is when the strip goes with the last project
  return (
    <>
      {projects.length > 0 && (
        <nav ref={ref} className='bd-row' aria-label={t('Recent projects')}>
          <span className='bd-row-l'>{t('Pick up where you left off:')}</span>
          <div className='bd-row-items bd-resume'>
            {projects.slice(0, RECENT).map((p) => (
              <ResumeItem key={p.id} project={p} onDeleted={afterDelete} />
            ))}
            <button
              ref={allRef}
              type='button'
              className='bd-resume-all'
              aria-haspopup='dialog'
              onClick={() => setAll(true)}
            >
              {t('All {{count}}', { count: projects.length })}
              <ChevronRight aria-hidden='true' />
            </button>
          </div>
        </nav>
      )}
      {dialog}
    </>
  )
}
