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
import { ChevronLeft, FolderPlus, Link2, Plus, Upload, X } from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useImageUrl } from '@/features/draw/hooks/use-image-url'
import { isQuotaError } from '@/features/draw/lib/storage'

import { startFromKit } from '../../lib/assets/start'
import {
  DESCRIPTION_MAX,
  GROUP_NAME_MAX,
  type Kit,
  type KitGroup,
  type LibraryFile,
  NAME_MAX,
} from '../../lib/assets/types'
import { AssetPicker } from './asset-picker'
import { BrandColors } from './brand-colors'
import { BrandSwitch } from './brand-switch'
import { ImportUrlDialog } from './import-url-dialog'
import { takeInUploads } from './intake'
import { kindTexts } from './kinds'
import { type SaveStatus, useKitEditor } from './use-kit-editor'
import type { Library } from './use-library'

/*
 * A kit's page (L-06 to L-14), top to bottom as the replica's kitEditor:
 * 返回我的素材, the name and the save state; the upload area; the
 * description; the groups with their files. A brand kit's colour and font
 * groups also hold the colours and font names the planner reads.
 */

type KitEditorProps = {
  uid: number
  kitId: string
  library: Library
  reload: () => Promise<void>
}

/** 保存中… / 已保存 / why it failed, or 载入最新内容 after another tab saved. */
function StatusLine(props: { status: SaveStatus; onReload: () => void }) {
  const { t } = useTranslation()
  const s = props.status
  if (s.kind === 'conflict') {
    return (
      <span className='bd-as-status is-stopped' role='alert'>
        {t('This asset was updated in another window')}
        <Button
          type='button'
          size='sm'
          variant='outline'
          onClick={props.onReload}
        >
          {t('Load the latest')}
        </Button>
      </span>
    )
  }
  let text = ''
  if (s.kind === 'saving') text = t('Saving…')
  else if (s.kind === 'saved') text = t('Saved')
  else if (s.kind === 'failed') {
    text = s.quota
      ? t('Not saved: browser storage is full')
      : t('Not saved; it is tried again on your next change')
  }
  return (
    <span
      className='bd-as-status'
      role='status'
      data-failed={s.kind === 'failed' ? '' : undefined}
    >
      {text}
    </span>
  )
}

/**
 * A file in a group, with 从分组移除 (L-14). `main`: the brand kit's logo
 * the planner uses, the logo group's first file (lib/assets/brand-sync).
 */
function Thumb(props: {
  file: LibraryFile
  main?: boolean
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const url = useImageUrl(props.file.id, 'thumb')
  return (
    <div className='bd-as-thumb' data-file={props.file.id}>
      {url ? (
        <img src={url} alt={props.file.name} title={props.file.name} />
      ) : (
        <span className='bd-as-thumb-wait' aria-label={props.file.name} />
      )}
      {props.main && <span className='bd-as-main'>{t('Main logo')}</span>}
      <button
        type='button'
        className='bd-as-thumb-x'
        aria-label={t('Remove from group')}
        title={t('Remove from group')}
        onClick={props.onRemove}
      >
        <X aria-hidden='true' />
      </button>
    </div>
  )
}

/** A group's name (L-12): an emptied name is not saved and comes back on leaving. */
function GroupName(props: {
  name: string
  onRename: (name: string, when: 'typing' | 'now') => void
}) {
  const { t } = useTranslation()
  const [text, setText] = useState(props.name)
  return (
    <input
      className='bd-as-gname'
      aria-label={t('Group name')}
      maxLength={GROUP_NAME_MAX}
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        const name = e.target.value.trim()
        if (name) props.onRename(name, 'typing')
      }}
      onBlur={() => {
        if (!text.trim()) setText(props.name)
        props.onRename(text.trim() || props.name, 'now')
      }}
    />
  )
}

const inGroup = (
  kit: Kit,
  groupId: string,
  change: (g: KitGroup) => KitGroup
) => ({
  ...kit,
  groups: kit.groups.map((g) => (g.id === groupId ? change(g) : g)),
})

export function KitEditor(props: KitEditorProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { page, edit, save, reload } = useKitEditor(props.uid, props.kitId)
  const pickRef = useRef<HTMLInputElement>(null)
  const [importing, setImporting] = useState(false)
  const [dragging, setDragging] = useState(false)
  /** The group whose 添加 is open (L-13). */
  const [adding, setAdding] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  /** Uploads not in their group yet; a project made now waits for them. */
  const uploads = useRef(new Set<Promise<void>>()).current
  const [uploading, setUploading] = useState(0)

  const toList = (tab: string) =>
    void navigate({ to: '/draw', search: { view: 'assets', tab } })

  // Deleted here, in another tab, or never there: back to the list (L-08).
  useEffect(() => {
    if (page.phase !== 'gone') return
    toast(t('This asset is no longer there'))
    void navigate({ to: '/draw', search: { view: 'assets' }, replace: true })
  }, [page.phase, navigate, t])

  if (page.phase !== 'open') return <div className='bd-as-edit' />
  const kit = page.kit
  const texts = kindTexts(t)[kit.kind]
  const files = new Map(props.library.files.map((f) => [f.id, f]))
  /** Saving stopped: another tab saved first (L-08). */
  const stopped = page.status.kind === 'conflict'
  const inUse = props.library.activeBrand === kit.id

  /**
   * Library files into group `groupId`, each once, then saved: uploads and
   * 导入 URL go into the first group (L-10); 添加 (step 5) into its own.
   */
  const addToGroup = (groupId: string, added: LibraryFile[]) => {
    if (!added.length) return
    void props.reload()
    edit((k) =>
      inGroup(k, groupId, (g) => ({
        ...g,
        files: [...new Set([...g.files, ...added.map((f) => f.id)])],
      }))
    )
  }
  const firstGroup = kit.groups[0]?.id ?? ''
  const firstName = kit.groups[0]?.name ?? ''
  const upload = (list: File[]) => {
    if (!list.length) return
    const run = takeInUploads(props.uid, list, (text) =>
      toast.error(text)
    ).then((added) => addToGroup(firstGroup, added))
    uploads.add(run)
    setUploading((n) => n + 1)
    void run.finally(() => {
      uploads.delete(run)
      setUploading((n) => n - 1)
    })
  }
  /**
   * 使用此素材创建项目 (L-15): after the uploads under way, saved first; a
   * project that only opens on the chat, its files on the canvas
   * (lib/assets/start.ts).
   */
  const start = async () => {
    if (starting) return
    setStarting(true)
    try {
      while (uploads.size) await Promise.allSettled(uploads)
      if (!(await save())) return
      const project = await startFromKit(props.uid, kit.id)
      if (project) {
        await navigate({ to: '/draw', search: { p: project.id } })
      }
    } catch (error) {
      toast.error(
        isQuotaError(error)
          ? t('Not saved: browser storage is full')
          : t('The project could not be made. Try again.')
      )
    } finally {
      setStarting(false)
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    upload([...e.dataTransfer.files])
  }

  return (
    <div className='bd-as-edit' data-kit={kit.id} data-kind={kit.kind}>
      <header className='bd-as-ehd'>
        <button
          type='button'
          className='bd-back'
          onClick={() => {
            // Saving stopped: what is here is left behind, as nothing saves it.
            if (stopped) return toList(kit.kind)
            void save().then((ok) => {
              if (ok) toList(kit.kind)
            })
          }}
        >
          <ChevronLeft aria-hidden='true' />
          {t('Back to My assets')}
        </button>
        <div className='bd-as-ename'>
          <input
            className='bd-as-name'
            aria-label={t('Asset name')}
            placeholder={t('Untitled')}
            maxLength={NAME_MAX}
            value={kit.name}
            onChange={(e) => {
              const name = e.target.value
              edit((k) => ({ ...k, name }), 'typing')
            }}
            onBlur={() => void save()}
          />
          <StatusLine status={page.status} onReload={() => void reload()} />
          {kit.kind === 'brand' && (
            <span className='bd-as-inuse'>
              {inUse && <span className='bd-as-badge'>{t('In use')}</span>}
              <BrandSwitch
                uid={props.uid}
                kit={kit}
                active={inUse}
                onSwitched={props.reload}
              />
            </span>
          )}
        </div>
      </header>

      <div
        className='bd-as-drop'
        data-over={dragging ? '' : undefined}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <Upload aria-hidden='true' />
        <span>{t('Drag pictures here, or')}</span>
        <button
          type='button'
          className='bd-as-inline'
          onClick={() => pickRef.current?.click()}
        >
          {t('Upload files')}
        </button>
        <span>{t(', or')}</span>
        <button
          type='button'
          className='bd-as-inline'
          onClick={() => setImporting(true)}
        >
          <Link2 aria-hidden='true' />
          {t('Import URL')}
        </button>
        {firstName && (
          <small className='bd-as-dest'>
            {t('Pictures added here go into “{{name}}”', {
              name: firstName,
            })}
          </small>
        )}
        <input
          ref={pickRef}
          type='file'
          accept='image/*'
          multiple
          hidden
          data-testid='asset-upload'
          onChange={(e) => {
            upload([...(e.target.files ?? [])])
            e.target.value = ''
          }}
        />
      </div>

      <Textarea
        className='bd-as-desc'
        aria-label={t('Asset description')}
        placeholder={texts.placeholder}
        maxLength={DESCRIPTION_MAX}
        value={kit.description}
        onChange={(e) => {
          const description = e.target.value
          edit((k) => ({ ...k, description }), 'typing')
        }}
        onBlur={() => void save()}
      />

      <div className='bd-as-groups'>
        {kit.groups.map((g) => (
          <section key={g.id} className='bd-as-group' data-group={g.role}>
            <div className='bd-as-ghd'>
              <GroupName
                key={`${g.id}.${page.reads}`}
                name={g.name}
                onRename={(name, when) =>
                  edit((k) => inGroup(k, g.id, (x) => ({ ...x, name })), when)
                }
              />
              <Button
                type='button'
                variant='outline'
                size='sm'
                className='bd-as-add'
                aria-label={t('Add pictures to “{{name}}”', { name: g.name })}
                onClick={() => setAdding(g.id)}
              >
                <Plus aria-hidden='true' />
                {t('Add pictures')}
              </Button>
            </div>
            {g.role === 'color' && kit.brand && (
              <BrandColors
                colors={kit.brand.colors}
                onChange={(colors) =>
                  edit(
                    (k) => ({
                      ...k,
                      brand: { fonts: '', ...k.brand, colors },
                    }),
                    'typing'
                  )
                }
              />
            )}
            {g.role === 'font' && kit.brand && (
              <Input
                className='bd-as-fonts'
                aria-label={t('Font names')}
                placeholder={t('For example: Source Han Serif, Futura')}
                maxLength={200}
                value={kit.brand.fonts}
                onChange={(e) => {
                  const fonts = e.target.value
                  edit(
                    (k) => ({ ...k, brand: { colors: [], ...k.brand, fonts } }),
                    'typing'
                  )
                }}
                onBlur={() => void save()}
              />
            )}
            <div className='bd-as-files-in'>
              {g.files.map((id, i) => {
                const file = files.get(id)
                // A file gone from the library: left out, dropped on the next save.
                if (!file) return null
                return (
                  <Thumb
                    key={id}
                    file={file}
                    main={kit.kind === 'brand' && g.role === 'logo' && i === 0}
                    onRemove={() =>
                      edit((k) =>
                        inGroup(k, g.id, (x) => ({
                          ...x,
                          files: x.files.filter((f) => f !== id),
                        }))
                      )
                    }
                  />
                )
              })}
            </div>
          </section>
        ))}
      </div>

      {/* A disabled button takes no pointer, so its hint sits on a wrapper. */}
      <span
        className='bd-as-start-w'
        title={stopped ? t('Load the latest first') : undefined}
      >
        <Button
          type='button'
          className='bd-btn-ink bd-as-start'
          disabled={starting || stopped}
          onClick={() => void start()}
        >
          <FolderPlus aria-hidden='true' />
          {starting && uploading
            ? t('Waiting for the upload…')
            : t('Create a project with this asset')}
        </Button>
      </span>

      <AssetPicker
        open={adding != null}
        onOpenChange={(open) => {
          if (!open) setAdding(null)
        }}
        use='group'
        onPick={(picked) => {
          if (adding) addToGroup(adding, picked)
        }}
      />
      <ImportUrlDialog
        uid={props.uid}
        open={importing}
        onOpenChange={setImporting}
        onAdded={(file) => addToGroup(firstGroup, [file])}
      />
    </div>
  )
}
