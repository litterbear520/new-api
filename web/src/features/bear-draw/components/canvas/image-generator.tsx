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
import { Folder, Frame, Image as ImageIcon, Upload, X } from 'lucide-react'
import {
  type ChangeEvent,
  type KeyboardEvent,
  lazy,
  Suspense,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useTranslation } from 'react-i18next'

import { Tip } from '@/features/draw/components/tip'
import { IMAGE_QUALITY } from '@/features/draw/constants'
import { useImageUrl } from '@/features/draw/hooks/use-image-url'
import { useMoney } from '@/features/draw/hooks/use-money'
import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import { MAX_REFS } from '../../constants'
import { useBearDrawEnv } from '../../hooks/use-env'
import type { LibraryFile } from '../../lib/assets/types'
import {
  fittingRefs,
  MAX_REF_SIZE,
  REFS_TOO_LARGE_TEXT,
  storeFailedText,
  storeFiles,
} from '../../lib/attachments'
import { image } from '../../lib/canvas-model'
import type { CanvasApi, NoteLine } from '../../lib/canvas/types'
import {
  failureNote,
  generateOnCanvas,
  type GeneratorDraft,
  generatorDraft,
  generatorRunning,
  type GeneratorRef,
  showFailuresIn,
  waitingWidth,
  watchGenerator,
} from '../../lib/image-generator'
import {
  autoImageModel,
  pickedImageModel,
  readImageModelPick,
  watchImageModelPicks,
  writeImageModelPick,
} from '../../lib/image-model'
import { estimateDirect } from '../../lib/pictures'
import { MAX_ITEMS } from '../../lib/scene/layout'
import type { Ratio } from '../../types'
import { LowBalance } from '../composer/composer-bar'
import { ImageModelMenu } from '../composer/image-model-menu'
import { RatioMenu } from '../composer/ratio-menu'
import { NoteLines } from '../parts/note-line'

// Loaded with this panel, the first time it opens.
import '../../css/generator.css'

// 我的素材's picker, the first time 我的素材 is picked (G-04).
const AssetPicker = lazy(() => import('../assets/asset-picker'))

/*
 * 图像生成器 over the canvas (G-01 to G-14): the words as written, up to
 * MAX_REFS reference pictures (uploaded, or picked on the canvas), the
 * ratio and the project's image model, then one picture in the middle of
 * the view (lib/image-generator.ts). The panel steps aside while a
 * picture is picked or drawn, and comes back with everything kept when the
 * picture fails; closed meanwhile, it opens with them again.
 */

/** As long as a prompt may be (the replica's limit). */
export const MAX_TEXT = 15800

/** The types the 上传图片 picker offers (G-03). */
const UPLOAD_TYPES = 'image/png,image/jpeg,image/webp,image/gif,image/avif'

/** The keys that start drawing: Enter alone is a new line of the words. */
const SUBMIT_KEYS = /Mac|iP(hone|ad|od)/.test(navigator.platform)
  ? '⌘ Enter'
  : 'Ctrl Enter'

/** Why the panel is out of the way: picking a reference, or drawing. */
type Veil = 'pick' | 'run' | null

export type ImageGeneratorProps = {
  projectId: string
  cv: CanvasApi
  /** Changes each time the tool bar's button is pressed while it is open. */
  call: number
  /** A picture is there and selected; the canvas shows the newest scene first. */
  onDone: (nodeId: string) => void
  /** `refocus`: the focus goes back to the tool bar's button. */
  onClose: (refocus: boolean) => void
}

const fileKey = (f: File) => `${f.name}:${f.size}:${f.lastModified}`
/** A file of 我的素材 as a reference: picked twice, it is there once. */
const assetKey = (f: LibraryFile) => `asset:${f.id}`

/** The draft's references still there: a canvas picture may be gone since. */
function draftRefs(projectId: string): GeneratorRef[] {
  const p = findProject(projectId)
  return (generatorDraft(projectId)?.refs ?? []).filter(
    (r) => r.kind === 'upload' || (p && image(p.scene, r.nodeId)?.img)
  )
}

/** The same picture: one canvas object, or one file. */
const sameRef = (a: GeneratorRef, b: GeneratorRef) =>
  a.kind === 'canvas' && b.kind === 'canvas'
    ? a.nodeId === b.nodeId
    : a.kind === 'upload' && b.kind === 'upload' && a.file === b.file

/** The same words, ratio and references, in the same order. */
const sameDraft = (a: GeneratorDraft, b: GeneratorDraft) =>
  a.text === b.text &&
  a.ratio === b.ratio &&
  a.refs.length === b.refs.length &&
  a.refs.every((r, i) => sameRef(r, b.refs[i]))

const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id, i) => id === b[i])

function RefTile(props: {
  item: GeneratorRef
  n: number
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const url = useImageUrl(props.item.img.id, 'thumb')
  const name = t('Reference picture {{n}}', { n: props.n })
  return (
    <div className='bd-ref' title={props.item.label}>
      {url && <img src={url} alt={name} />}
      <button
        type='button'
        className='bd-ref-x'
        aria-label={t('Remove reference picture {{n}}', { n: props.n })}
        onClick={props.onRemove}
      >
        <X aria-hidden='true' />
      </button>
    </div>
  )
}

/** What is sent besides the words, as requestImage sends it. */
function useSentLine(): string {
  const { t } = useTranslation()
  const named: Record<string, string> = {
    low: t('Low quality'),
    medium: t('Medium quality'),
    high: t('High quality'),
  }
  // No output_format is sent; the reply is PNG (requestImage reads it so).
  return t('PNG · {{quality}} · 1 picture', {
    quality: named[IMAGE_QUALITY] ?? IMAGE_QUALITY,
  })
}

export default function ImageGenerator(props: ImageGeneratorProps) {
  const { t } = useTranslation()
  const money = useMoney()
  const env = useBearDrawEnv()
  const { projectId, cv } = props
  const rootRef = useRef<HTMLFormElement | null>(null)
  const taRef = useRef<HTMLTextAreaElement | null>(null)
  const refBtn = useRef<HTMLButtonElement | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [text, setText] = useState(() => generatorDraft(projectId)?.text ?? '')
  const [ratio, setRatio] = useState<Ratio>(
    () => generatorDraft(projectId)?.ratio ?? 'auto'
  )
  const [refs, setRefs] = useState(() => draftRefs(projectId))
  const full = refs.length >= MAX_REFS
  const fullId = useId()
  const [menu, setMenu] = useState(false)
  const [assets, setAssets] = useState(false)
  const [veil, setVeil] = useState<Veil>(null)
  const [note, setNote] = useState<readonly NoteLine[] | null>(null)
  const [loading, setLoading] = useState(false)
  /** References' sizes being added up after an add (weigh). */
  const [weighing, setWeighing] = useState(0)
  const running = useSyncExternalStore(watchGenerator, generatorRunning)
  const pick = useSyncExternalStore(watchImageModelPicks, () =>
    readImageModelPick(projectId)
  )
  const ids = env.imageModels.map((m) => m.id)
  const picked = pickedImageModel(pick, ids)
  const model = picked ?? autoImageModel(ids)
  const usd = estimateDirect(model, refs.length, ratio)
  const sentLine = useSentLine()
  const noModel = ids.length === 0
  const ready =
    !running &&
    !loading &&
    !weighing &&
    !noModel &&
    text.trim().length > 0 &&
    !veil

  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  // The tool bar's button again: back in view, the words focused (G-01).
  const lastCall = useRef(props.call)
  useLayoutEffect(() => {
    if (props.call === lastCall.current) return
    lastCall.current = props.call
    setVeil((v) => (v === 'run' ? null : v))
    taRef.current?.focus({ preventScroll: true })
  }, [props.call])

  useEffect(() => {
    taRef.current?.focus({ preventScroll: true })
  }, [])

  // What the panel shows now, and what it sent while that request runs:
  // a result is the panel's to show only while it still shows the same.
  const shownNow = useRef<GeneratorDraft>({ text, ratio, refs })
  useLayoutEffect(() => {
    shownNow.current = { text, ratio, refs }
  })
  const asked = useRef<GeneratorDraft | null>(null)

  // A failure is told here while the panel is open with the words it sent
  // (else in a toast, and a newer draft stays as it is).
  useEffect(
    () =>
      showFailuresIn(projectId, (r) => {
        const was = asked.current
        if (!was || !sameDraft(shownNow.current, was)) return false
        setVeil(null)
        setNote(failureNote(r))
        return true
      }),
    [projectId]
  )

  // Closed while picking: the canvas stops asking for a picture.
  const picking = useRef(false)
  useEffect(
    () => () => {
      if (picking.current) cv.cancelPick()
    },
    [cv]
  )

  const closeMenu = (refocus: boolean) => {
    setMenu(false)
    if (refocus) refBtn.current?.focus({ preventScroll: true })
  }

  // The references as they are after the last change, for adds that
  // land after an await.
  const refsNow = useRef(refs)
  const setRefList = (next: GeneratorRef[]) => {
    refsNow.current = next
    setRefs(next)
  }

  /**
   * Drops the last references while they add up to more than
   * MAX_REF_BYTES, counted as stored. A later add weighs them itself; a
   * removal meanwhile only means weighing what is left.
   */
  const weighTicket = useRef(0)
  const weigh = async () => {
    const mine = ++weighTicket.current
    setWeighing((n) => n + 1)
    try {
      for (;;) {
        const now = refsNow.current
        if (!now.length) return
        const fit = await fittingRefs(now.map((r) => r.img.id))
        if (!alive.current || weighTicket.current !== mine) return
        if (refsNow.current !== now) continue
        if (fit < now.length) {
          setRefList(now.slice(0, fit))
          setNote([t(REFS_TOO_LARGE_TEXT, { size: MAX_REF_SIZE })])
        }
        return
      }
    } finally {
      if (alive.current) setWeighing((n) => n - 1)
    }
  }

  /** Adds references after the others; one already there is not added again. */
  const add = (more: GeneratorRef[]) => {
    const next = [...refsNow.current]
    for (const r of more) if (!next.some((x) => sameRef(x, r))) next.push(r)
    if (next.length > MAX_REFS) {
      setNote([t('At most {{count}} reference pictures', { count: MAX_REFS })])
    }
    setRefList(next.slice(0, MAX_REFS))
    void weigh()
  }

  async function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.currentTarget.files ?? [])]
    e.currentTarget.value = ''
    if (!files.length) return
    const have = new Set(
      refsNow.current.flatMap((r) => (r.kind === 'upload' ? [r.file] : []))
    )
    const fresh = files.filter((f) => !have.has(fileKey(f)))
    const room = MAX_REFS - refsNow.current.length
    if (fresh.length > room) {
      setNote([t('At most {{count}} reference pictures', { count: MAX_REFS })])
    }
    const take = fresh.slice(0, Math.max(0, room))
    if (!take.length) return
    setLoading(true)
    try {
      const added: GeneratorRef[] = []
      for (const f of take) {
        // A file of a type the page cannot use is skipped.
        for (const a of await storeFiles([f])) {
          const img = { id: a.id, w: a.w, h: a.h }
          added.push({ kind: 'upload', img, label: f.name, file: fileKey(f) })
        }
      }
      add(added)
    } catch (error) {
      setNote([t(storeFailedText(error))])
    } finally {
      if (alive.current) setLoading(false)
    }
  }

  /** 我的素材 (G-04): each file copied into the project once, after the others. */
  async function fromAssets(files: LibraryFile[]) {
    const uid = useBearDrawStore.getState().uid
    const have = new Set(
      refsNow.current.flatMap((r) => (r.kind === 'upload' ? [r.file] : []))
    )
    const fresh = files.filter((f) => !have.has(assetKey(f)))
    const room = MAX_REFS - refsNow.current.length
    if (fresh.length > room) {
      setNote([t('At most {{count}} reference pictures', { count: MAX_REFS })])
    }
    const take = fresh.slice(0, Math.max(0, room))
    if (uid == null || !take.length) return
    setLoading(true)
    try {
      const { adoptFiles } = await import('../../lib/assets/start')
      const adopted = await adoptFiles(uid, take, projectId)
      add(
        adopted.map(({ file, img }) => ({
          kind: 'upload',
          img,
          label: file.name,
          file: assetKey(file),
        }))
      )
      if (adopted.length < take.length) {
        setNote([t('Some pictures are no longer in this browser')])
      }
    } catch (error) {
      setNote([t(storeFailedText(error))])
    } finally {
      if (alive.current) setLoading(false)
    }
    taRef.current?.focus({ preventScroll: true })
  }

  async function pickFromCanvas() {
    closeMenu(false)
    setNote(null)
    setVeil('pick')
    picking.current = true
    const id = await cv.pickPicture()
    picking.current = false
    if (!alive.current) return
    setVeil((v) => (v === 'pick' ? null : v))
    const p = findProject(projectId)
    const it = id && p ? image(p.scene, id) : undefined
    if (it?.img) {
      add([{ kind: 'canvas', nodeId: it.id, label: it.label, img: it.img }])
    }
    taRef.current?.focus({ preventScroll: true })
  }

  async function generate() {
    if (!ready) return
    const p = findProject(projectId)
    if (!p) return
    if (p.scene.items.length >= MAX_ITEMS) {
      cv.toast(t('At most 1,000 objects'), 2600)
      return
    }
    setNote(null)
    setMenu(false)
    setVeil('run')
    const draft = { text, ratio, refs }
    asked.current = draft
    const chosen = cv.getSelection()
    const res = await generateOnCanvas({
      projectId,
      ...draft,
      model,
      at: cv.viewCenter(),
      width: waitingWidth(cv.el.clientWidth, cv.getCamera().s),
    })
    const same = sameDraft(shownNow.current, draft)
    asked.current = null
    if (!alive.current) return
    if (res.status === 'done') {
      // Selected unless the user picked something else meanwhile; the
      // panel closes unless it holds the next draft by now.
      if (sameIds(cv.getSelection(), chosen)) props.onDone(res.nodeId)
      if (same) props.onClose(false)
      return
    }
    if (!same) return
    setVeil(null)
    if (res.status === 'full') {
      cv.toast(t('At most 1,000 objects'), 2600)
    }
    taRef.current?.focus({ preventScroll: true })
  }

  // ⌘/Ctrl Enter draws; not the Enter that picks a word in an input method.
  const onWordsKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    e.preventDefault()
    void generate()
  }

  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    // Keys of the menus (in portals) are theirs.
    if (e.key !== 'Escape' || !rootRef.current?.contains(e.target as Node)) {
      return
    }
    e.preventDefault()
    e.stopPropagation()
    if (menu) closeMenu(true)
    else props.onClose(true)
  }

  let action = t('Generate 1 picture')
  if (running) action = t('Drawing…')
  else if (usd != null) {
    action = t('Generate · ≈{{cost}}', { cost: money.cost(usd) })
  }

  return (
    <>
      <form
        ref={rootRef}
        className='bd-gen'
        aria-label={t('Draw one directly')}
        hidden={veil != null}
        onKeyDown={onKeyDown}
        onPointerDown={(e) => {
          if (!(e.target as Element).closest('.bd-gen-refs')) setMenu(false)
        }}
        onSubmit={(e) => {
          e.preventDefault()
          void generate()
        }}
      >
        <header className='bd-gen-h'>
          <strong>{t('Draw one directly')}</strong>
          <button
            type='button'
            className='bd-gen-x'
            aria-label={t('Close')}
            onClick={() => props.onClose(true)}
          >
            <X aria-hidden='true' />
          </button>
        </header>
        <div className='bd-gen-refs'>
          {refs.map((r, i) => (
            <RefTile
              key={r.kind === 'canvas' ? r.nodeId : r.file}
              item={r}
              n={i + 1}
              onRemove={() => {
                setNote(null)
                setRefList(refsNow.current.filter((x) => x !== r))
              }}
            />
          ))}
          <button
            ref={refBtn}
            type='button'
            className='bd-ref bd-ref-add bd-gen-add'
            aria-haspopup='menu'
            aria-expanded={menu}
            aria-describedby={full ? fullId : undefined}
            disabled={loading || full}
            onClick={() => setMenu((m) => !m)}
          >
            <ImageIcon aria-hidden='true' />
            <span>{t('Reference pictures')}</span>
          </button>
          {full && (
            <span id={fullId} className='bd-gen-full'>
              {t('At most {{count}} reference pictures', { count: MAX_REFS })}
            </span>
          )}
          {menu && (
            <div className='bd-gen-menu' role='menu'>
              <button
                type='button'
                role='menuitem'
                onClick={() => {
                  closeMenu(false)
                  fileRef.current?.click()
                }}
              >
                <Upload aria-hidden='true' />
                {t('Upload pictures')}
              </button>
              <button
                type='button'
                role='menuitem'
                onClick={() => {
                  closeMenu(false)
                  setAssets(true)
                }}
              >
                <Folder aria-hidden='true' />
                {t('My assets')}
              </button>
              <button
                type='button'
                role='menuitem'
                onClick={() => void pickFromCanvas()}
              >
                <Frame aria-hidden='true' />
                {t('Pick from the canvas')}
              </button>
            </div>
          )}
          <input
            ref={fileRef}
            type='file'
            accept={UPLOAD_TYPES}
            multiple
            hidden
            tabIndex={-1}
            onChange={(e) => void onFiles(e)}
          />
        </div>
        <textarea
          ref={taRef}
          className='bd-gen-ta'
          value={text}
          maxLength={MAX_TEXT}
          placeholder={t(
            'Write the picture you want; it is drawn exactly as written'
          )}
          aria-label={t(
            'Write the picture you want; it is drawn exactly as written'
          )}
          aria-keyshortcuts='Meta+Enter Control+Enter'
          onChange={(e) => setText(e.currentTarget.value)}
          onKeyDown={onWordsKey}
        />
        <footer className='bd-gen-f'>
          <RatioMenu ratio={ratio} onChange={setRatio} finalFocus={taRef} />
          <ImageModelMenu
            models={env.imageModels}
            pick={picked}
            onPick={(next) => writeImageModelPick(projectId, next)}
            finalFocus={taRef}
          />
          <LowBalance model={model} />
          <div className='bd-gen-end'>
            <span className='bd-gen-sent'>{sentLine}</span>
            <Tip label={t('Start drawing ({{keys}})', { keys: SUBMIT_KEYS })}>
              <button
                type='submit'
                className='bd-gen-go'
                disabled={!ready}
                aria-keyshortcuts='Meta+Enter Control+Enter'
              >
                {action}
              </button>
            </Tip>
          </div>
        </footer>
        {(note || noModel) && (
          <p className='bd-gen-note' role='status'>
            {noModel
              ? t(
                  'This account has no image model, so nothing can be drawn here.'
                )
              : note && <NoteLines lines={note} />}
          </p>
        )}
      </form>
      {assets && (
        <Suspense fallback={null}>
          <AssetPicker
            open
            onOpenChange={(open) => {
              if (!open) setAssets(false)
            }}
            use='reference'
            max={Math.max(0, MAX_REFS - refs.length)}
            onPick={(files) => void fromAssets(files)}
          />
        </Suspense>
      )}
    </>
  )
}
