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
  useImperativeHandle,
  type ChangeEvent,
} from 'react'

import { sentPromptOf } from '../../lib/pictures'
import { SaveSheet } from './save-sheet'
import { type CanvasViewProps, useCanvasView } from './use-canvas-view'

export type { CanvasViewProps } from './use-canvas-view'

// Loaded the first time a panel opens: most visits never open one.
const CanvasPanel = lazy(() => import('./canvas-panels'))
// Loaded the first time a text, shape, line, frame or group is selected.
const ObjectBar = lazy(() => import('./canvas-object-bar'))
// Loaded the first time 实际生图提示词 opens.
const SentPrompt = lazy(() => import('./sent-prompt-dialog'))
// Loaded the first time the 图像生成器 opens.
const ImageGenerator = lazy(() => import('./image-generator'))
// Loaded the first time 我的素材 opens (with 我的素材's picker).
const CanvasAssets = lazy(() => import('../assets/canvas-assets'))

export type CanvasViewHandle = {
  /** Moves the camera to these frames or pictures and selects them. */
  focus: (ids: string[]) => void
  fit: () => void
  /**
   * Opens 对比 on two pictures (once their files are read); false while
   * either is not there or not finished.
   */
  compare: (a: string, b: string) => boolean
}

/**
 * The project's infinite canvas (lib/canvas) inside React: it shows the
 * project's scene, 「点阵显影」 while pictures draw, and writes the user's
 * moves into the project on release. Fills its parent.
 */
export const CanvasView = forwardRef<CanvasViewHandle, CanvasViewProps>(
  function CanvasView(props, ref) {
    const view = useCanvasView(props)

    useImperativeHandle(
      ref,
      () => ({
        focus: (ids) => {
          const cv = view.cvRef.current
          if (!cv || !ids.length) return
          cv.focus(ids, { animate: true })
          cv.select(ids)
        },
        fit: () => view.cvRef.current?.fit(),
        compare: (a, b) => view.cvRef.current?.compare(a, b) ?? false,
      }),
      [view.cvRef]
    )

    const onFiles = (e: ChangeEvent<HTMLInputElement>) => {
      const files = [...(e.currentTarget.files ?? [])]
      e.currentTarget.value = ''
      // The picker may have stayed open while the canvas became only looking.
      if (files.length && !props.readOnly) props.onUpload(files)
    }

    // One object that is not a picture: its controls on the toolbar.
    const only = view.selection.length === 1 ? view.selection[0] : null
    const barFor =
      only && !props.readOnly
        ? props.project.scene.items.find((it) => it.id === only)
        : undefined
    const slot = view.slot
    const sent = view.sentOf ? sentPromptOf(props.project, view.sentOf) : null

    return (
      <div ref={view.hostRef} className='bd-cv-host'>
        <input
          ref={view.fileRef}
          type='file'
          accept='image/*'
          multiple
          hidden
          tabIndex={-1}
          onChange={onFiles}
        />
        <SaveSheet />
        {view.generator && view.api && !props.readOnly && (
          <Suspense fallback={null}>
            <ImageGenerator
              key={props.project.id}
              projectId={props.project.id}
              cv={view.api}
              call={view.generator.call}
              onDone={view.generated}
              onClose={(refocus) => {
                view.closeGenerator()
                if (!refocus) return
                view.cvRef.current?.el
                  .querySelector<HTMLElement>('[data-ui="generator"]')
                  ?.focus({ preventScroll: true })
              }}
            />
          </Suspense>
        )}
        {view.assets && view.api && !props.readOnly && (
          <Suspense fallback={null}>
            <CanvasAssets
              projectId={props.project.id}
              cv={view.api}
              onCommit={(edit, select) =>
                view.commitTo(props.project.id, edit, select)
              }
              onClose={() => {
                view.closeAssets()
                view.cvRef.current?.el
                  .querySelector<HTMLElement>('[data-ui="assets"]')
                  ?.focus({ preventScroll: true })
              }}
            />
          </Suspense>
        )}
        {view.sentOf && (
          <Suspense fallback={null}>
            <SentPrompt view={sent} onClose={view.closeSent} />
          </Suspense>
        )}
        {barFor && barFor.kind !== 'image' && slot && (
          <Suspense fallback={null}>
            <ObjectBar
              key={barFor.id}
              scene={props.project.scene}
              id={barFor.id}
              slot={slot}
              onCommit={view.commit}
            />
          </Suspense>
        )}
        {view.panel && (
          <Suspense fallback={null}>
            <CanvasPanel
              open={view.panel}
              scene={props.project.scene}
              selection={view.selection}
              onCommit={view.commit}
              onSelect={(id) => {
                view.cvRef.current?.select([id])
                view.cvRef.current?.el.focus({ preventScroll: true })
              }}
              onClose={(refocus) => {
                view.closePanel()
                if (!refocus) return
                const ui = view.panel?.kind === 'layers' ? 'layers' : 'bg'
                view.cvRef.current?.el
                  .querySelector<HTMLElement>(`[data-ui="${ui}"]`)
                  ?.focus({ preventScroll: true })
              }}
            />
          </Suspense>
        )}
      </div>
    )
  }
)
