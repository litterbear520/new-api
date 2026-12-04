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
import { Check, ExternalLink, FolderOpen, Link2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { useImageUrl } from '@/features/draw/hooks/use-image-url'
import { useBearDrawStore } from '@/stores/bear-draw-store'

import { fileRows, shownName } from '../../lib/assets/derive'
import { takeIn } from '../../lib/assets/files'
import type { KitKind, LibraryFile } from '../../lib/assets/types'
import type { ImageRef } from '../../types'
import { ImportUrlDialog } from './import-url-dialog'
import { intakeFailure, takeInUploads } from './intake'
import { KIT_KINDS, kindTexts, quotedNames } from './kinds'
import { type Library, useLibrary } from './use-library'

// the picker loads on its own (home page, canvas, 直接画一张): its styles with it
import '../../css/asset-picker.css'

/*
 * One window to pick files of 我的素材, for four uses (batch ⑥ design,
 * 选图窗口):
 *
 * - group: a kit's 添加 (L-13): the library's files and the pictures of
 *   this tab's projects, with uploading and 导入 URL; a project's picture
 *   is taken into the library when it is picked;
 * - canvas, reference, composer: 我的素材 on the canvas (C-55), 我的素材 of
 *   直接画一张 (G-04) and 从我的素材添加 (L-21): the library's files kit by
 *   kit, then the ones in no kit. Projects' pictures are not listed: the
 *   canvas and the composer reach them with 从画布选择 and @.
 * - one: the same, for a single picture that is not a reference (你的照片,
 *   a home tool's picture).
 *
 * It hands back library files; the caller copies them out (takeOut).
 */

export type PickerUse = 'group' | 'canvas' | 'reference' | 'composer' | 'one'

/** 我的素材 in a new tab, so nothing here is left. */
export const ASSETS_PAGE = '/draw?view=assets'
const openAssetsPage = () => window.open(ASSETS_PAGE, '_blank', 'noopener')

export type AssetPickerProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  use: PickerUse
  /** How many can be picked at most (the references' room left). */
  max?: number
  /** The files picked, in the order picked. */
  onPick: (files: LibraryFile[]) => void
}

type Tile = {
  /** File id, or `p:` and the picture id for a project's picture. */
  key: string
  id: string
  name: string
  file?: LibraryFile
  /** A project's picture: taken into the library when picked. */
  picture?: ImageRef
  /** A project's picture: its name and its projects', for the hint and screen readers. */
  label?: string
}

type Section = { key: string; title: string; tiles: Tile[] }

const fileTile = (file: LibraryFile): Tile => ({
  key: file.id,
  id: file.id,
  name: file.name,
  file,
})

/** The library's files kit by kit (each once per kit), then the ones in no kit. */
function kitSections(
  library: Library,
  kind: KitKind | 'all',
  noKit: string
): Section[] {
  const byId = new Map(library.files.map((f) => [f.id, f]))
  const used = new Set<string>()
  const sections: Section[] = []
  for (const { kit } of library.kits) {
    const ids = [...new Set(kit.groups.flatMap((g) => g.files))]
    for (const id of ids) used.add(id)
    if (kind !== 'all' && kit.kind !== kind) continue
    const tiles = ids.flatMap((id) => {
      const f = byId.get(id)
      return f ? [fileTile(f)] : []
    })
    if (tiles.length) {
      sections.push({ key: kit.id, title: shownName(kit), tiles })
    }
  }
  const loose = library.files.filter((f) => !used.has(f.id))
  if (kind === 'all' && loose.length) {
    sections.push({ key: 'loose', title: noKit, tiles: loose.map(fileTile) })
  }
  return sections
}

function TileButton(props: {
  tile: Tile
  on: boolean
  disabled: boolean
  onToggle: () => void
}) {
  const url = useImageUrl(props.tile.id, 'thumb')
  return (
    <button
      type='button'
      className='bd-ap-tile'
      aria-pressed={props.on}
      aria-label={props.tile.label ?? props.tile.name}
      title={props.tile.label ?? props.tile.name}
      disabled={props.disabled}
      data-file={props.tile.id}
      onClick={props.onToggle}
    >
      <span className='bd-ap-img'>
        {url && <img src={url} alt='' />}
        {props.on && (
          <span className='bd-ap-on' aria-hidden='true'>
            <Check />
          </span>
        )}
      </span>
      <span className='bd-ap-name'>{props.tile.name}</span>
    </button>
  )
}

function PickerBody(props: AssetPickerProps & { uid: number }) {
  const { t, i18n } = useTranslation()
  const { uid, use } = props
  const { library, failed, reload } = useLibrary(uid)
  const projects = useBearDrawStore((s) => s.projects)
  const [kind, setKind] = useState<KitKind | 'all'>('all')
  const [picked, setPicked] = useState<Tile[]>([])
  const [busy, setBusy] = useState(false)
  const [importing, setImporting] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const max = props.max ?? Number.POSITIVE_INFINITY
  const texts = kindTexts(t)
  const full = picked.length >= max

  if (!library) {
    if (!failed) return <LoadingState className='bd-loading' />
    return (
      <p className='bd-ap-empty' role='alert'>
        {t('My assets could not be read in this browser')}
      </p>
    )
  }

  let sections: Section[]
  if (use === 'group') {
    const rows = fileRows(library.files, [], projects)
    sections = [
      {
        key: 'library',
        title: t('Files in My assets'),
        tiles: library.files.map(fileTile),
      },
      {
        key: 'projects',
        title: t('Pictures in your projects'),
        tiles: rows.flatMap((r) =>
          r.where === 'project'
            ? [
                {
                  key: `p:${r.img.id}`,
                  id: r.img.id,
                  name: r.name,
                  picture: r.img,
                  label: t('{{name}} in the project {{projects}}', {
                    name: r.name,
                    projects: quotedNames(
                      t,
                      i18n.language,
                      r.projects.map((p) => p.name)
                    ),
                  }),
                },
              ]
            : []
        ),
      },
    ].filter((s) => s.tiles.length)
  } else {
    sections = kitSections(library, kind, t('Not in any asset'))
  }
  const empty = use !== 'group' && !library.files.length

  const toggle = (tile: Tile) =>
    setPicked((was) => {
      if (was.some((x) => x.key === tile.key)) {
        return was.filter((x) => x.key !== tile.key)
      }
      return was.length >= max ? was : [...was, tile]
    })

  /** Files that came in here (upload, 导入 URL) are picked at once. */
  const cameIn = async (files: LibraryFile[]) => {
    if (!files.length) return
    await reload()
    setPicked((was) => [...was, ...files.map(fileTile)].slice(0, max))
  }

  const finish = async () => {
    if (!picked.length) return
    setBusy(true)
    const out: LibraryFile[] = []
    for (const tile of picked) {
      if (tile.file) {
        out.push(tile.file)
        continue
      }
      if (!tile.picture) continue
      try {
        const { file } = await takeIn(uid, {
          origin: 'picture',
          img: tile.picture,
          name: tile.name,
        })
        out.push(file)
      } catch (error) {
        toast.error(intakeFailure(error, tile.name))
      }
    }
    setBusy(false)
    props.onPick(out)
    props.onOpenChange(false)
  }

  const go = {
    group: t('Add to group'),
    canvas: t('Put on the canvas'),
    reference: t('Use as references'),
    composer: t('Use as references'),
    one: t('Use this picture'),
  }[use]

  return (
    <div className='bd-ap' data-use={use}>
      {use === 'group' && (
        <div className='bd-ap-acts'>
          <Button
            type='button'
            variant='outline'
            size='sm'
            onClick={() => fileRef.current?.click()}
          >
            <Upload aria-hidden='true' />
            {t('Upload files')}
          </Button>
          <Button
            type='button'
            variant='outline'
            size='sm'
            onClick={() => setImporting(true)}
          >
            <Link2 aria-hidden='true' />
            {t('Import URL')}
          </Button>
          <input
            ref={fileRef}
            type='file'
            accept='image/*'
            multiple
            hidden
            data-testid='picker-upload'
            onChange={(e) => {
              const list = [...(e.target.files ?? [])]
              e.target.value = ''
              void takeInUploads(uid, list, (text) => toast.error(text)).then(
                cameIn
              )
            }}
          />
          <ImportUrlDialog
            uid={uid}
            open={importing}
            onOpenChange={setImporting}
            onAdded={(file) => void cameIn([file])}
          />
        </div>
      )}
      {use !== 'group' && !empty && (
        <div
          className='bd-ap-kinds'
          role='group'
          aria-label={t('Kind of asset')}
        >
          {(['all', ...KIT_KINDS] as const).map((k) => (
            <button
              key={k}
              type='button'
              className='bd-ap-kind'
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
            >
              {k === 'all' ? t('All') : texts[k].tab}
            </button>
          ))}
        </div>
      )}
      {empty ? (
        <div className='bd-ap-empty'>
          <FolderOpen aria-hidden='true' />
          <p>
            {t(
              'Nothing in My assets yet. Add pictures there, then pick them here.'
            )}
          </p>
          <Button
            type='button'
            variant='outline'
            size='sm'
            onClick={openAssetsPage}
          >
            {t('Open My assets')}
          </Button>
        </div>
      ) : (
        <div className='bd-ap-list'>
          {sections.map((s) => (
            <section key={s.key} className='bd-ap-sec' aria-label={s.title}>
              <h3>{s.title}</h3>
              <div className='bd-ap-grid'>
                {s.tiles.map((tile) => {
                  const on = picked.some((x) => x.key === tile.key)
                  return (
                    <TileButton
                      key={tile.key}
                      tile={tile}
                      on={on}
                      disabled={busy || (full && !on)}
                      onToggle={() => toggle(tile)}
                    />
                  )
                })}
              </div>
            </section>
          ))}
          {!sections.length && (
            <p className='bd-ap-none'>
              {use === 'group'
                ? t('No files yet. Upload some, or import a link.')
                : t('No files of this kind yet.')}
            </p>
          )}
        </div>
      )}
      <footer className='bd-ap-foot'>
        {/* A kit's 添加 is on 我的素材 already. */}
        {use !== 'group' && (
          <button type='button' className='bd-link' onClick={openAssetsPage}>
            {t('Manage My assets')}
            <ExternalLink aria-hidden='true' />
          </button>
        )}
        <span className='bd-ap-count bd-num' role='status'>
          {full && Number.isFinite(max)
            ? t('At most {{count}} pictures', { count: max })
            : picked.length > 0 &&
              t('{{count}} picked', { count: picked.length })}
        </span>
        <Button
          type='button'
          className='bd-btn-ink'
          disabled={!picked.length || busy}
          onClick={() => void finish()}
        >
          {go}
        </Button>
      </footer>
    </div>
  )
}

/** 我的素材's picker (选图窗口): picks library files for one of four uses. */
export function AssetPicker(props: AssetPickerProps) {
  const { t } = useTranslation()
  const uid = useBearDrawStore((s) => s.uid)
  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={props.use === 'group' ? t('Add pictures') : t('My assets')}
      contentClassName='bd-pop bd-dlg bd-dlg-lg bd-ap-dlg'
      titleClassName='bd-dlg-t'
    >
      {props.open && uid != null && <PickerBody {...props} uid={uid} />}
    </Dialog>
  )
}

export default AssetPicker
