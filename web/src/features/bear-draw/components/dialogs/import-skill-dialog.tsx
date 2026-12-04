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
import { CircleAlert, CircleCheck, Folder, FolderOpen } from 'lucide-react'
import { useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import {
  BAD_ZIP,
  MAX_FILE_BYTES,
  NOT_ONE_SKILL,
  parseSkillMd,
  skillMdPath,
  TOO_LARGE,
  ZIP_METHOD,
} from '../../lib/skill-import'
import type { Skill } from '../../types'

/** What reading a folder or a ZIP can say is wrong with it. */
const FILE_ERRORS = new Set([TOO_LARGE, NOT_ONE_SKILL, BAD_ZIP, ZIP_METHOD])

/** A folder's file and its path from the folder's name: demo/SKILL.md. */
type FolderFile = { path: string; file: () => Promise<File> }

/** Folders searched at most, so a dropped home folder does not run forever. */
const MAX_ENTRIES = 5000

const readBatch = (reader: FileSystemDirectoryReader) =>
  new Promise<FileSystemEntry[]>((resolve, reject) =>
    reader.readEntries(resolve, reject)
  )

/** The SKILL.md files in a dropped folder (nothing else is read). */
async function droppedSkillFiles(
  dir: FileSystemDirectoryEntry
): Promise<FolderFile[]> {
  const found: FolderFile[] = []
  const queue = [dir]
  let seen = 0
  while (queue.length && seen < MAX_ENTRIES) {
    const reader = queue.shift()?.createReader()
    if (!reader) break
    for (let batch = await readBatch(reader); batch.length;) {
      for (const e of batch) {
        seen++
        if (e.isDirectory) {
          if (e.name !== '__MACOSX') queue.push(e as FileSystemDirectoryEntry)
        } else if (/^skill\.md$/i.test(e.name)) {
          const entry = e as FileSystemFileEntry
          found.push({
            path: e.fullPath.replace(/^\//, ''),
            file: () => new Promise((ok, fail) => entry.file(ok, fail)),
          })
        }
      }
      batch = await readBatch(reader)
    }
  }
  return found
}

type DialogProps = { open: boolean; onOpenChange: (open: boolean) => void }

type Parsed = { ok: true; skill: Skill } | { ok: false; reason: string }

/** A SKILL.md read from a file, and its path (demo/SKILL.md). */
type Read = { text: string; path: string }

async function readZip(zip: File): Promise<Read> {
  const { readSkillZip } = await import('../../lib/skill-zip')
  const { path, text } = await readSkillZip(zip)
  // a SKILL.md at the top of the ZIP is named after the ZIP
  const folder = zip.name.replace(/\.zip$/i, '')
  return { text, path: path.includes('/') ? path : `${folder}/${path}` }
}

/** Null when there is no file; rejects with what is wrong with it. */
async function readFile(
  file: File | undefined,
  path = file?.name
): Promise<Read | null> {
  if (!file || !path) return null
  if (/\.zip$/i.test(file.name)) return readZip(file)
  // too big to be a skill: not read into memory at all
  if (file.size > MAX_FILE_BYTES) throw new Error(TOO_LARGE)
  return { text: await file.text(), path }
}

async function readFolder(files: FolderFile[]): Promise<Read | null> {
  const path = skillMdPath(files.map((f) => f.path))
  const one = files.find((f) => f.path === path)
  return readFile(await one?.file(), path)
}

function tryParse(text: string, fileName?: string): Parsed | null {
  if (!text.trim()) return null
  try {
    return { ok: true, skill: parseSkillMd(text, fileName) }
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) }
  }
}

function ImportForm(props: { formId: string; onDone: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const putMySkill = useBearDrawStore((s) => s.putMySkill)
  const [text, setText] = useState('')
  const [fileName, setFileName] = useState<string | undefined>()
  const [over, setOver] = useState(false)
  // A parse error shows once the text is in (the box left, a file, 导入),
  // not on every key while it is still being typed or pasted.
  const [checked, setChecked] = useState(false)
  const [fileError, setFileError] = useState<string | null>(null)
  // Each pick and each edit is a new read: what an older one finds is
  // dropped, and 导入 waits while one is under way.
  const reads = useRef(0)
  const [reading, setReading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const folderRef = useRef<HTMLInputElement>(null)
  const dropRef = useRef<HTMLButtonElement>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const errorId = useId()
  const parsed = useMemo(() => tryParse(text, fileName), [text, fileName])
  const parseError = checked && parsed && !parsed.ok ? parsed.reason : null
  const error = fileError ?? parseError

  /** A file's text in the box; `path` names its folder (demo/SKILL.md). */
  const show = (text: string, path: string) => {
    setText(text)
    setFileName(path)
    setFileError(null)
    setChecked(true)
  }

  /** Errors of reading a folder or a ZIP show on the drop zone. */
  const failed = (error: unknown) => {
    const message = error instanceof Error ? error.message : ''
    if (FILE_ERRORS.has(message)) setFileError(message)
    else toast.error(t('This file could not be read'))
  }

  /** Shows what `job` reads, unless something newer came first. */
  const take = (job: () => Promise<Read | null>) => {
    const n = ++reads.current
    setReading(true)
    const latest = () => {
      if (n !== reads.current) return false
      setReading(false)
      return true
    }
    job()
      .then((read) => {
        if (latest() && read) show(read.text, read.path)
      })
      .catch((error: unknown) => {
        if (latest()) failed(error)
      })
  }

  const onDrop = (data: DataTransfer) => {
    const entry = data.items[0]?.webkitGetAsEntry?.()
    if (entry?.isDirectory) {
      take(() =>
        droppedSkillFiles(entry as FileSystemDirectoryEntry).then(readFolder)
      )
      return
    }
    const file = data.files[0]
    take(() => readFile(file))
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (reading) return
    if (fileError) {
      dropRef.current?.focus()
      return
    }
    if (!parsed) {
      toast(t('Put a SKILL.md in first'))
      return
    }
    if (!parsed.ok) {
      // the box is described by the error, so focus reads it out
      setChecked(true)
      taRef.current?.focus()
      return
    }
    const skill = parsed.skill
    if (!putMySkill(skill)) {
      toast.error(
        t(
          'Browser storage is full, so the skill was not saved. Delete skills you no longer use, then try again.'
        )
      )
      return
    }
    toast.success(t('Imported “{{name}}”', { name: skill.name }), {
      action: {
        label: t('Take a look'),
        onClick: () =>
          void navigate({
            to: '/draw',
            search: { view: 'skills', tab: 'mine' },
          }),
      },
    })
    props.onDone()
  }

  return (
    <form id={props.formId} className='bd-imp' onSubmit={submit}>
      <button
        ref={dropRef}
        type='button'
        className={cn('bd-imp-drop', over && 'bd-on')}
        aria-describedby={fileError ? errorId : undefined}
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          onDrop(e.dataTransfer)
        }}
      >
        <FolderOpen aria-hidden='true' />
        <b>
          {t('Drop a SKILL.md, its folder or a ZIP here, or click to pick')}
        </b>
        <span>{t('The same skill format as Claude Code and Codex')}</span>
      </button>
      <button
        type='button'
        className='bd-link bd-imp-folder'
        onClick={() => folderRef.current?.click()}
      >
        <Folder aria-hidden='true' />
        {t('Pick a skill folder')}
      </button>
      <input
        ref={fileRef}
        type='file'
        accept='.md,.markdown,text/markdown,text/plain,.zip,application/zip'
        hidden
        aria-label={t('SKILL.md or ZIP file')}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          take(() => readFile(file))
        }}
      />
      <input
        ref={(el) => {
          folderRef.current = el
          // not in React's input props: the folder picker of every browser
          el?.setAttribute('webkitdirectory', '')
        }}
        type='file'
        hidden
        aria-label={t('Skill folder')}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          take(() =>
            readFolder(
              files.map((f) => ({
                path: f.webkitRelativePath || f.name,
                file: async () => f,
              }))
            )
          )
        }}
      />
      <div className='bd-imp-or'>{t('Or paste it here')}</div>
      <Textarea
        ref={taRef}
        className='bd-imp-ta'
        rows={8}
        value={text}
        aria-label={t('SKILL.md text')}
        aria-invalid={parseError != null}
        aria-describedby={parseError ? errorId : undefined}
        placeholder={t(
          '---\nname: my-poster-skill\ndescription: when to use it\n---\n\n# How to do it\n…'
        )}
        onChange={(e) => {
          // typed over: a file still being read is not wanted any more
          reads.current++
          setReading(false)
          setText(e.target.value)
          setFileName(undefined)
          setChecked(false)
          setFileError(null)
        }}
        onBlur={() => setChecked(true)}
      />
      {parsed?.ok && !fileError && (
        <div className='bd-imp-prev' role='status'>
          <CircleCheck aria-hidden='true' />
          <div>
            <b>{parsed.skill.name}</b>
            <span>
              {parsed.skill.description ||
                t('No description; the start of the text is used instead')}
            </span>
          </div>
        </div>
      )}
      {error && (
        <div id={errorId} className='bd-imp-prev bd-bad' role='status'>
          <CircleAlert aria-hidden='true' />
          <div>
            <b>
              {fileError
                ? t('Could not read the file')
                : t('This does not read as a SKILL.md')}
            </b>
            {/* parseSkillMd's messages are i18n keys */}
            <span>{t(error)}</span>
          </div>
        </div>
      )}
    </form>
  )
}

/** 导入技能: a SKILL.md file or pasted text becomes one of 「我的技能」. */
export function ImportSkillDialog(props: DialogProps) {
  const { t } = useTranslation()
  const formId = useId()
  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Import a skill')}
      description={t('Imported skills work only on this device.')}
      contentClassName='bd-pop bd-dlg bd-dlg-md'
      titleClassName='bd-dlg-t'
      footer={
        <Button type='submit' form={formId} className='bd-btn-ink'>
          {t('Import to My skills')}
        </Button>
      }
    >
      <ImportForm formId={formId} onDone={() => props.onOpenChange(false)} />
    </Dialog>
  )
}
