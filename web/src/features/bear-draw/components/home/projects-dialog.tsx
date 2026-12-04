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
import { Image as ImageIcon, Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useImageUrl } from '@/features/draw/hooks/use-image-url'
import { toIntlLocale } from '@/i18n/languages'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import { persistNewProject } from '../../hooks/use-persistence'
import { images } from '../../lib/canvas-model'
import { createProject, deleteProject, renameProject } from '../../lib/engine'
import type { Project } from '../../types'
import { RenameField } from '../project/rename-field'
import { useProjectNav } from '../project/use-project-nav'

/** More projects than this: 「搜索项目」 shows (C-84). */
const SEARCH_FROM = 4

/** The projects whose name holds `query` (any case); all for an empty one. */
function matchProjects(
  projects: Project[],
  query: string,
  untitled: string
): Project[] {
  const q = query.trim().toLowerCase()
  if (!q) return projects
  return projects.filter((p) => (p.title || untitled).toLowerCase().includes(q))
}

/** A project's cover: its first finished picture on the canvas. */
function Cover(props: { project: Project }) {
  const first = images(props.project.scene).find(
    (n) => n.status === 'ready' && n.img
  )
  const url = useImageUrl(first?.img?.id, 'thumb')
  return (
    <span className='bd-pd-cover' aria-hidden='true'>
      {url ? <img src={url} alt='' /> : <ImageIcon />}
    </span>
  )
}

function ProjectCard(props: {
  project: Project
  onOpen: (id: string) => void
  onDelete: (project: Project) => void
}) {
  const { t, i18n } = useTranslation()
  const [renaming, setRenaming] = useState(false)
  const renameRef = useRef<HTMLButtonElement>(null)
  const p = props.project
  const title = p.title || t('Untitled project')
  const date = new Date(p.updatedAt).toLocaleDateString(
    toIntlLocale(i18n.language)
  )
  return (
    <article className='bd-pd-card'>
      {/* the cover and the name open it; 改名 is the pencil's */}
      <button
        type='button'
        className='bd-pd-open'
        aria-label={t('Open “{{title}}”', { title })}
        onClick={() => props.onOpen(p.id)}
      >
        <Cover project={p} />
        {!renaming && (
          <strong className='bd-pd-name' title={title}>
            {title}
          </strong>
        )}
      </button>
      {renaming && (
        <RenameField
          className='bd-pd-in'
          value={p.title}
          onDone={(next) => {
            setRenaming(false)
            if (next != null && next.trim() !== p.title) {
              renameProject(p.id, next)
            }
            requestAnimationFrame(() => renameRef.current?.focus())
          }}
        />
      )}
      <div className='bd-pd-row'>
        <small>{date}</small>
        <button
          ref={renameRef}
          type='button'
          className='bd-pd-act'
          aria-label={t('Rename “{{title}}”', { title })}
          title={t('Rename')}
          onClick={() => setRenaming(true)}
        >
          <Pencil aria-hidden='true' />
        </button>
        <button
          type='button'
          className='bd-pd-act'
          aria-label={t('Delete project “{{title}}”', { title })}
          title={t('Delete')}
          onClick={() => props.onDelete(p)}
        >
          <Trash2 aria-hidden='true' />
        </button>
      </div>
    </article>
  )
}

export type ProjectsDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Where the focus goes back to: 「全部」, or nothing once it is gone. */
  finalFocus: () => HTMLElement | false
}

/**
 * 「全部项目」 (C-81 to C-84): 新建项目, then a card for each project, newest
 * first, with its cover, name and date; each can be renamed in place and
 * deleted (asked first). With more than four, 「搜索项目」 filters them by
 * name.
 */
export default function ProjectsDialog(props: ProjectsDialogProps) {
  const { t } = useTranslation()
  const nav = useProjectNav()
  const projects = useBearDrawStore((s) => s.projects)
  const [query, setQuery] = useState('')
  const [doomed, setDoomed] = useState<Project | null>(null)
  const [making, setMaking] = useState(false)
  const newRef = useRef<HTMLButtonElement>(null)
  // a card deleted: the focus goes to 新建项目, its delete button is gone
  const deleted = useRef(false)
  const untitled = t('Untitled project')
  const searching = projects.length > SEARCH_FROM
  // the words filter only while their box shows
  const shown = useMemo(
    () => matchProjects(projects, searching ? query : '', untitled),
    [projects, searching, query, untitled]
  )

  const open = (id: string) => {
    props.onOpenChange(false)
    nav.open(id)
  }

  /** A new project, stored at once (it has nothing in it yet), then opened. */
  const make = async () => {
    if (making) return
    setMaking(true)
    const p = createProject()
    await persistNewProject(p.id)
    open(p.id)
  }

  const doomedTitle = doomed ? doomed.title || untitled : ''

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent
        className='bd-pop bd-dlg bd-dlg-lg bd-pd'
        finalFocus={props.finalFocus}
      >
        <div className='bd-pd-hd'>
          <DialogTitle className='bd-dlg-t'>{t('All projects')}</DialogTitle>
          {searching && (
            <Input
              type='search'
              className='bd-pd-search'
              value={query}
              placeholder={t('Search projects')}
              aria-label={t('Search projects')}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
        </div>
        <div className='bd-pd-grid'>
          <button
            ref={newRef}
            type='button'
            className='bd-pd-new'
            disabled={making}
            onClick={() => void make()}
          >
            <Plus aria-hidden='true' />
            <span>{t('New project')}</span>
          </button>
          {shown.map((p) => (
            <ProjectCard
              key={p.id}
              project={p}
              onOpen={open}
              onDelete={(x) => {
                deleted.current = false
                setDoomed(x)
              }}
            />
          ))}
        </div>
        {searching && shown.length === 0 && (
          <p className='bd-pd-none' role='status'>
            {t('No project has this name')}
          </p>
        )}
        <ConfirmDialog
          open={doomed != null}
          onOpenChange={(next) => {
            if (!next) setDoomed(null)
          }}
          title={t('Delete “{{title}}”?', { title: doomedTitle })}
          desc={t(
            'The conversation and the pictures only this project uses are deleted. This cannot be undone.'
          )}
          confirmText={t('Delete')}
          destructive
          finalFocus={() => (deleted.current ? newRef.current : true)}
          handleConfirm={() => {
            deleted.current = true
            if (doomed) void deleteProject(doomed.id)
            setDoomed(null)
          }}
        />
      </DialogContent>
    </Dialog>
  )
}
