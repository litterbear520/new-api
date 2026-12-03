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
  forwardRef,
  lazy,
  Suspense,
  useId,
  useRef,
  useState,
  type DragEvent,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useTheme } from '@/context/theme-provider'
import { useGlass, useGlassLight } from '@/features/draw/hooks/use-glass'
import { useHalo } from '@/features/draw/hooks/use-halo'
import { cn } from '@/lib/utils'
import { useBearDrawStore } from '@/stores/bear-draw-store'
import { useNightSeaStore } from '@/stores/night-sea-store'

import { MAX_REFS } from '../../constants'
import type { LibraryFile } from '../../lib/assets/types'
import { storeFailedText } from '../../lib/attachments'
import { images } from '../../lib/canvas-model'
import { DrawBear } from '../bear/draw-bear'
import { lastAgent, useDrawBear } from '../bear/use-draw-bear'
import { AuroraBack, AuroraRing } from './aurora'
import { ComposerBar } from './composer-bar'
import { ComposerChips } from './composer-chips'
import { ComposerPicker } from './composer-picker'
import { ComposerRefs } from './composer-refs'
import { Placeholder } from './placeholder'
import { isImageFile } from './use-attachments'
import { useComposer, type ComposerProps } from './use-composer'
import type { ComposerHandle } from './use-handle'

export type { ComposerProps } from './use-composer'
export type { ComposerHandle } from './use-handle'

// 我的素材's picker, the first time 从我的素材添加 is picked (L-21).
const AssetPicker = lazy(() => import('../assets/asset-picker'))

const GLASS = { bezel: 32, depth: 16, frost: 8 }
const hasFiles = (e: DragEvent) => [...e.dataTransfer.types].includes('Files')

/**
 * The input box on the home page and docked in a project: text with "/"
 * skills and "@" canvas pictures, attached pictures, the mode and model
 * menus, liquid glass with the aurora while the agent works, and the pixel
 * bear on its rim.
 */
export const Composer = forwardRef<ComposerHandle, ComposerProps>(
  function Composer(props, ref) {
    const { t } = useTranslation()
    const dark = useTheme().resolvedTheme === 'dark'
    // the night sea is found by wishing on a meteor (bear-chat Meteors)
    const nightOn = useNightSeaStore((s) => s.on)
    const night = dark && nightOn
    const [focused, setFocused] = useState(false)
    // the examples hold still while the box or 「使用示例」 has the focus
    const [onExample, setOnExample] = useState(false)
    const [drop, setDrop] = useState(false)
    const [assets, setAssets] = useState(false)
    const wrapRef = useRef<HTMLDivElement>(null)
    const listId = useId()
    const c = useComposer(props, ref, focused || onExample)
    const bear = useDrawBear({ projectId: props.projectId, dark: night })
    const glass = useGlass<HTMLDivElement>(
      night ? { ...GLASS, tint: [0.3, 0.55], tone: 'sea' } : GLASS
    )
    useGlassLight(wrapRef, '.bd-glass')
    const working = c.busy || (c.live != null && c.live.phase !== 'wait')
    const halo = useHalo(
      working,
      () => lastAgent(props.projectId)?.status === 'done'
    )
    const home = props.variant === 'home'
    // "@" needs a finished picture to point at
    const hasPictures = useBearDrawStore((s) => {
      const p = props.projectId
        ? s.projects.find((x) => x.id === props.projectId)
        : undefined
      return Boolean(p && images(p.scene).some((n) => n.status === 'ready'))
    })
    const picker = c.picker
    const ta = c.taRef

    /**
     * Files of 我的素材 as this message's pictures: copied into the project
     * now; on the home page, held by their library ids until the message
     * starts its project (home-view's onSend).
     */
    const fromAssets = async (files: LibraryFile[]) => {
      const pid = props.projectId
      const uid = useBearDrawStore.getState().uid
      if (!pid) {
        c.att.add(
          files.map((f) => ({
            id: f.id,
            w: f.w,
            h: f.h,
            ...(f.clear ? { clear: true } : {}),
            name: f.name,
            library: true,
          }))
        )
        return
      }
      if (uid == null) return
      await c.att.addWhenCopied(files.length, async () => {
        const { adoptFiles } = await import('../../lib/assets/start')
        let adopted
        try {
          adopted = await adoptFiles(uid, files, pid)
        } catch (error) {
          toast.error(t(storeFailedText(error)))
          return []
        }
        // Deleted in another tab while the picker was open.
        if (adopted.length < files.length) {
          toast.error(t('Some pictures are no longer in this browser'))
        }
        return adopted.map(({ file, img }) => ({ ...img, name: file.name }))
      })
    }

    return (
      <div
        ref={wrapRef}
        className={cn('bd-comp', home ? 'bd-comp-home' : 'bd-comp-dock')}
        data-focus={focused ? '' : undefined}
        data-drop={drop ? '' : undefined}
      >
        <DrawBear
          bear={bear}
          notice={props.notice}
          hint={props.hint}
          onNotice={props.onNotice}
        />
        <AuroraBack mounted={halo.mounted} on={halo.on} flash={halo.flash} />
        <div
          ref={glass}
          className='bd-comp-box bd-glass'
          onClick={(e) => {
            const el = e.target as HTMLElement
            if (
              el === e.currentTarget ||
              el.classList.contains('bd-comp-field')
            ) {
              ta.current?.focus()
            }
          }}
          onDragOver={(e) => {
            if (!hasFiles(e)) return
            e.preventDefault()
            setDrop(true)
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setDrop(false)
            }
          }}
          onDrop={(e) => {
            if (!hasFiles(e)) return
            e.preventDefault()
            setDrop(false)
            void c.att.addFiles([...e.dataTransfer.files])
          }}
        >
          <AuroraRing mounted={halo.mounted} on={halo.on} flash={halo.flash} />
          <ComposerRefs
            refs={c.att.refs}
            coming={c.att.coming}
            needPhoto={c.needPhoto}
            photoHint={c.preset?.hint}
            onAdd={() => c.fileRef.current?.click()}
            onRemove={c.att.remove}
          />
          <ComposerChips
            skill={c.skill}
            preset={c.preset}
            onClearSkill={() => {
              c.clearSkill()
              ta.current?.focus()
            }}
            onClearPreset={() => {
              c.clearPreset()
              ta.current?.focus()
            }}
          />
          <div className='bd-comp-field'>
            <textarea
              ref={ta}
              className='bd-comp-ta'
              rows={home ? 2 : 1}
              value={c.text}
              aria-label={t('Describe what you want to design')}
              aria-autocomplete='list'
              aria-controls={picker.kind ? listId : undefined}
              aria-activedescendant={
                picker.kind && picker.items.length
                  ? `${listId}-${picker.active}`
                  : undefined
              }
              onChange={(e) => {
                const v = e.target.value
                c.setText(v)
                picker.evaluate(v, e.target.selectionStart ?? v.length)
                bear.director?.typing()
              }}
              onSelect={(e) => {
                const el = e.currentTarget
                picker.evaluate(el.value, el.selectionStart ?? el.value.length)
              }}
              onKeyDown={c.onKeyDown}
              onPaste={(e) => {
                const files = [...e.clipboardData.files].filter(isImageFile)
                if (!files.length) return
                e.preventDefault()
                void c.att.addFiles(files)
              }}
              onFocus={() => {
                setFocused(true)
                bear.director?.focus(() => !ta.current?.value.trim())
              }}
              onBlur={() => {
                setFocused(false)
                bear.director?.blur()
                picker.close()
              }}
            />
            {!c.text && (
              <Placeholder
                skillName={c.skill?.name ?? null}
                example={c.example}
                exampleKey={c.turn}
                onUseExample={() => {
                  // the button goes away without a blur event
                  setOnExample(false)
                  c.fillExample()
                }}
                onExampleFocus={setOnExample}
              />
            )}
          </div>
          <ComposerBar
            variant={props.variant}
            canvas={hasPictures}
            busy={c.busy}
            ready={c.ready}
            ratio={c.ratio}
            onRatio={c.setRatio}
            imageModels={c.imageModels}
            imagePick={c.imagePick}
            onImagePick={c.pickImage}
            imageModel={c.imageModel}
            taRef={ta}
            onUpload={() => c.fileRef.current?.click()}
            onAssets={() => {
              // as for uploads: a full message says so instead
              if (c.att.refs.length < MAX_REFS) setAssets(true)
              else {
                toast(
                  t('Up to {{count}} pictures per message', {
                    count: MAX_REFS,
                  })
                )
              }
            }}
            onSkill={() => c.startPicker('/')}
            onCanvas={() => c.startPicker('@')}
            onSend={c.send}
            onStop={props.onStop}
          />
          <input
            ref={c.fileRef}
            type='file'
            accept='image/*'
            multiple
            hidden
            onChange={(e) => {
              const files = [...(e.target.files ?? [])]
              e.target.value = ''
              void c.att.addFiles(files)
            }}
          />
        </div>
        {assets && (
          <Suspense fallback={null}>
            <AssetPicker
              open
              onOpenChange={(open) => {
                if (open) return
                setAssets(false)
                ta.current?.focus({ preventScroll: true })
              }}
              use='composer'
              max={Math.max(0, MAX_REFS - c.att.refs.length)}
              onPick={(files) => void fromAssets(files)}
            />
          </Suspense>
        )}
        {picker.kind && (
          <ComposerPicker
            id={listId}
            kind={picker.kind}
            items={picker.items}
            active={picker.active}
            hasPictures={hasPictures}
            onChoose={picker.choose}
            onHover={picker.hover}
          />
        )}
      </div>
    )
  }
)
