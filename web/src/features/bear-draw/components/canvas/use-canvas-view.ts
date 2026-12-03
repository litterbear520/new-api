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
import type { TFunction } from 'i18next'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'

import { useTheme } from '@/context/theme-provider'
import { useMoney } from '@/features/draw/hooks/use-money'
import { cachedImageUrl, loadImageUrl } from '@/features/draw/lib/images'
import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'
import { useNightSeaStore } from '@/stores/night-sea-store'

import { image } from '../../lib/canvas-model'
import { createCanvas } from '../../lib/canvas/canvas'
import type { CanvasLabels } from '../../lib/canvas/labels'
import type {
  CanvasApi,
  CanvasOptions,
  CommitBurst,
  MarkState,
  MarkStore,
  NoteLine,
  Point,
  ReadOnly,
  SceneEdit,
} from '../../lib/canvas/types'
import { projectImageModel } from '../../lib/image-model'
import {
  estimateDirect,
  picturesEnv,
  progressOf,
  sentPromptOf,
} from '../../lib/pictures'
import { editCanvas } from '../../lib/project-edit'
import { settleScene } from '../../lib/scene/settle'
import type { CanvasCamera, Project } from '../../types'
import { failureLines } from '../parts/failure-text'
import {
  type CanvasCallbacks,
  lastFinishedFrame,
  runCanvasAction,
} from './canvas-actions'
import {
  historySteps,
  recordStep,
  stepCanvas,
  watchHistory,
} from './canvas-history'
import { canvasLabels } from './canvas-labels'
import { createHalftones, type Halftones } from './halftones'

export type CanvasViewProps = CanvasCallbacks & {
  project: Project
  /**
   * Only looking: pan, zoom, select, nothing that changes it; 'pictures'
   * (narrow cards): also a finished picture's own tools.
   */
  readOnly?: ReadOnly
}

/**
 * 圈选 marks not sent yet, by project and picture: they stay while the
 * canvas closes and opens again, and go when the page reloads.
 */
const markDrafts = new Map<string, Map<string, MarkState[]>>()

function markStore(projectId: string): MarkStore {
  return {
    get: (id) => markDrafts.get(projectId)?.get(id),
    set: (id, marks) => {
      const table = markDrafts.get(projectId) ?? new Map()
      if (marks.length) table.set(id, marks)
      else table.delete(id)
      if (table.size) markDrafts.set(projectId, table)
      else markDrafts.delete(projectId)
    },
  }
}

/** The pictures' files: object URLs once read (draw/lib/images). */
const pictureFiles: Pick<CanvasOptions, 'fileUrl' | 'loadFile'> = {
  fileUrl: (it, size) => (it.img ? cachedImageUrl(it.img.id, size) : null),
  loadFile: (it, size) =>
    it.img ? loadImageUrl(it.img.id, size) : Promise.resolve(null),
}

/** Why a picture on the canvas was not drawn, from the chat's record of it. */
export function failedNote(
  p: Project,
  t: TFunction,
  nodeId: string
): NoteLine[] | null {
  const it = progressOf(p, nodeId)
  return it ? failureLines(t, it) : null
}

const sameCamera = (a: CanvasCamera | null, b: CanvasCamera | null) =>
  a === b || (!!a && !!b && a.x === b.x && a.y === b.y && a.s === b.s)

/**
 * Where the user left the camera, or null when it only followed fits (the
 * next visit fits again). Not an edit: updatedAt stays.
 */
function saveCamera(projectId: string, camera: CanvasCamera | null) {
  useBearDrawStore
    .getState()
    .updateProject(projectId, (p) =>
      sameCamera(p.camera ?? null, camera) ? p : { ...p, camera }
    )
}

/**
 * Keeps one canvas showing one project: a fresh canvas for it on the first
 * show and whenever the view moves to another project, then each new
 * scene. Pictures just uploaded get the camera; copies the user made of
 * uploaded ones (their own edit, `own`) stay where the user put them.
 */
function createCanvasLink(cv: CanvasApi, halftones: Halftones) {
  let shown: Project | null = null
  /** Whose camera the canvas reports: the last project's until reset is done. */
  let cameraOf: string | null = null
  /** The scene changing now is the user's own edit (see mine). */
  let editing = false

  function show(next: Project, own = editing) {
    const was = shown
    shown = next
    if (!was || was.id !== next.id) {
      cv.reset(next.scene, next.camera ?? null, markStore(next.id))
      cameraOf = next.id
      halftones.update(next)
      return
    }
    if (was.scene === next.scene) return
    const added = cv.setScene(next.scene, own)
    halftones.update(next)
    if (own) return
    const uploads = added.filter((id) => image(next.scene, id)?.meta.upload)
    if (uploads.length) cv.focus(uploads, { animate: true })
  }

  /** The page changed the project itself (an edit, an action): show it now. */
  function catchUp() {
    const now = shown && findProject(shown.id)
    if (now) show(now, true)
  }

  /** Runs the user's own edit of the project: what it adds gets no camera. */
  function mine<T>(edit: () => T): T {
    editing = true
    try {
      return edit()
    } finally {
      editing = false
    }
  }

  return {
    show,
    catchUp,
    mine,
    project: () => shown,
    cameraOf: () => cameraOf,
  }
}

/** What connectCanvas reads from the page, always its latest. */
export type CanvasPage = {
  props: () => CanvasViewProps
  t: () => TFunction
  labels?: Partial<CanvasLabels>
  formatCost?: (usd: number) => string
  /** Opens the file picker (上传图片). */
  pickFiles: () => void
  /** Opens the background or layers panel above `anchor` (canvas px). */
  openPanel?: (kind: PanelKind, anchor: Point) => void
  /** The user changed the selection. */
  onSelect?: (ids: string[]) => void
  /** 实际生图提示词 of this picture. */
  openSentPrompt?: (id: string) => void
  /** The tool bar's 图像生成器. */
  openGenerator?: () => void
  /** The tool bar's 我的素材. */
  openAssets?: () => void
}

/** The panels the page shows over the canvas (canvas-panels.tsx). */
export type PanelKind = 'background' | 'layers'

/** A panel open above the button that opened it (canvas px). */
export type OpenPanel = { kind: PanelKind; anchor: Point }

/**
 * A canvas in `host` showing the page's project: the user's moves go into
 * the project on release (each a step of 撤销), the camera when it rests,
 * actions to the page.
 */
export function connectCanvas(host: HTMLElement, page: CanvasPage) {
  let link: ReturnType<typeof createCanvasLink> | null = null
  const project = () => link?.project() ?? page.props().project
  const halftones = createHalftones(project)

  /** ⌘Z, ⌘⇧Z: the step's change on the scene now, then its selection. */
  function stepBack(which: 'undo' | 'redo') {
    const step = () => stepCanvas(project().id, which)
    const done = link ? link.mine(step) : step()
    link?.catchUp()
    if (!done) return
    cv.select([...done.selection])
    if (done.conflicts.length) {
      cv.toast(page.t()('Later changes kept'), 3200)
    }
  }

  /** The user's edit into the newest project as one step of 撤销, then shown. */
  function commitEdit(
    edit: SceneEdit,
    selection: readonly string[],
    burst?: CommitBurst
  ): boolean {
    const id = project().id
    const before = findProject(id)?.scene
    const selBefore = cv.getSelection()
    const apply = () => editCanvas(id, edit)
    if (link) link.mine(apply)
    else apply()
    const after = findProject(id)?.scene
    if (before && after) {
      const step = { before, after, selBefore, selAfter: selection }
      recordStep(id, step, burst)
    }
    link?.catchUp()
    return !!after && after !== before
  }

  const cv: CanvasApi = createCanvas(host, {
    labels: page.labels,
    readOnly: page.props().readOnly ?? false,
    formatCost: page.formatCost,
    // As 直接画一张 estimates its picture drawn from one picture.
    estimateEdit: (ratio) => {
      const ids = picturesEnv()?.imageModels ?? []
      if (!ids.length) return null
      return estimateDirect(projectImageModel(project().id, ids), 1, ratio)
    },
    ...pictureFiles,
    renderPending: (slot, it) => halftones.mount(slot, it.id),
    failedNote: (it) => failedNote(project(), page.t(), it.id),
    sentPrompt: (it) => sentPromptOf(project(), it.id) != null,
    revealer: (media, img, _old, it) => halftones.reveal(it.id, img, media),
    // Loaded with 快捷编辑's first picture, as the 图像生成器's code is.
    quickEdit: async (request) => {
      const id = project().id
      const { quickEdit } = await import('../../lib/image-generator')
      const result = await quickEdit(id, request)
      link?.catchUp()
      return result
    },
    // 改文字, loaded when its panel first opens.
    readText: async (it, signal) => {
      const id = project().id
      const { readPictureText } = await import('../../lib/picture-text')
      return readPictureText(id, it, signal)
    },
    editText: async (request) => {
      const id = project().id
      const { editPictureText, waitingWidth } =
        await import('../../lib/image-generator')
      const width = waitingWidth(cv.el.clientWidth, cv.getCamera().s)
      const result = await editPictureText(id, request, cv.viewCenter(), width)
      link?.catchUp()
      return result
    },
    // 拆分图层's layers and 合并图层's picture, stored as uploads are.
    storePicture: async (png) => {
      const { storePicture } = await import('../../lib/attachments')
      const { id, w, h, clear } = await storePicture(png)
      return { id, w, h, ...(clear ? { clear } : {}) }
    },
    onRendered: (_el, it, status) => halftones.settle(it.id, status),
    // 导出: files named after the project; 套图打包 with nothing selected.
    exportName: () => project().title,
    latestSet: () => lastFinishedFrame(project()),
    // On release: into the newest project, then shown at once.
    onCommit: (edit, selection, burst) => commitEdit(edit, selection, burst),
    onCamera: (camera) => saveCamera(link?.cameraOf() ?? project().id, camera),
    onSelect: (ids) => page.onSelect?.(ids),
    onAction: (id, payload) => {
      if (id === 'undo' || id === 'redo') {
        stepBack(id)
        return false
      }
      if (id === 'background' || id === 'layers') {
        page.openPanel?.(id, payload.anchor ?? { x: 0, y: 0 })
        return false
      }
      if (id === 'sent-prompt') {
        if (payload.image) page.openSentPrompt?.(payload.image.id)
        return false
      }
      if (id === 'generator') {
        page.openGenerator?.()
        return false
      }
      if (id === 'assets') {
        page.openAssets?.()
        return false
      }
      const result = runCanvasAction(
        {
          project: project(),
          cb: page.props(),
          cv,
          t: page.t(),
          pickFiles: page.pickFiles,
        },
        id,
        payload
      )
      link?.catchUp()
      return result
    },
  })
  link = createCanvasLink(cv, halftones)
  link.show(page.props().project)
  // 撤销 and 重做 are off while the shown project has nothing to take.
  const steps = () => cv.setSteps(historySteps(project().id))
  steps()
  const unwatch = watchHistory(steps)
  return {
    cv,
    link,
    /** Shows another project, or its newest copy. */
    show: (p: Project) => {
      link?.show(p)
      steps()
    },
    commit: commitEdit,
    destroy: () => {
      unwatch()
      cv.destroy()
      halftones.destroyAll()
    },
  }
}

export function useCanvasView(props: CanvasViewProps) {
  const { t } = useTranslation()
  const theme = useTheme().resolvedTheme
  const nightOn = useNightSeaStore((s) => s.on)
  const money = useMoney()
  const labels = useMemo(() => canvasLabels(t), [t])
  const hostRef = useRef<HTMLDivElement | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const cvRef = useRef<CanvasApi | null>(null)
  const viewRef = useRef<ReturnType<typeof connectCanvas> | null>(null)
  const [panel, setPanel] = useState<OpenPanel | null>(null)
  /** The picture whose 实际生图提示词 is open. */
  const [sentOf, setSentOf] = useState<string | null>(null)
  /** The 图像生成器, open; `call` counts presses of its button since. */
  const [generator, setGenerator] = useState<{ call: number } | null>(null)
  /** 我的素材's picker is open. */
  const [assets, setAssets] = useState(false)
  const [selection, setSelection] = useState<readonly string[]>([])
  /** The toolbar's slot for the selection's controls (CanvasApi.propsSlot). */
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  /** The canvas, for the panels rendered with it. */
  const [api, setApi] = useState<CanvasApi | null>(null)
  // The latest render's values, for the canvas's callbacks.
  const latest = useRef({ props, labels, money, t })
  useLayoutEffect(() => {
    latest.current = { props, labels, money, t }
  })

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const get = () => latest.current
    const view = connectCanvas(host, {
      props: () => get().props,
      t: () => get().t,
      labels: get().labels,
      formatCost: (usd) => get().money.cost(usd),
      pickFiles: () => fileRef.current?.click(),
      // The same button again closes it.
      openPanel: (kind, anchor) =>
        setPanel((was) => (was?.kind === kind ? null : { kind, anchor })),
      onSelect: setSelection,
      openSentPrompt: setSentOf,
      openGenerator: () =>
        setGenerator((was) => ({ call: was ? was.call + 1 : 0 })),
      openAssets: () => setAssets(true),
    })
    cvRef.current = view.cv
    viewRef.current = view
    setSelection(view.cv.getSelection())
    setSlot(view.cv.propsSlot)
    setApi(view.cv)
    return () => {
      setSlot(null)
      setApi(null)
      view.destroy()
      cvRef.current = null
      viewRef.current = null
    }
  }, [])

  useEffect(() => {
    viewRef.current?.show(props.project)
  }, [props.project])

  // Another project: its panels are not open.
  const shownId = props.project.id
  useEffect(() => {
    setPanel(null)
    setSentOf(null)
    setGenerator(null)
    setAssets(false)
  }, [shownId])

  // Only looking: no panel that changes the canvas, no 图像生成器.
  useEffect(() => {
    cvRef.current?.setReadOnly(props.readOnly ?? false)
    if (props.readOnly) {
      setPanel(null)
      setGenerator(null)
      setAssets(false)
    }
  }, [props.readOnly])

  // the canvas reads the night sea when its theme is applied
  useEffect(() => {
    cvRef.current?.setTheme(theme)
  }, [theme, nightOn])

  useEffect(() => {
    cvRef.current?.setLabels(labels)
  }, [labels])

  /**
   * The user's edit from a panel or the toolbar's controls: one step of
   * 撤销, settled as the canvas's own edits are.
   */
  const commit = useCallback((edit: SceneEdit, select?: readonly string[]) => {
    const view = viewRef.current
    if (!view || latest.current.props.readOnly) return
    const settled: SceneEdit = (s) => settleScene(edit(s))
    view.commit(settled, select ?? view.cv.getSelection())
  }, [])

  /** commit, while the canvas still shows project `id` (after an await). */
  const commitTo = useCallback(
    (id: string, edit: SceneEdit, select?: readonly string[]) => {
      if (viewRef.current?.link.project()?.id !== id) return false
      commit(edit, select)
      return true
    },
    [commit]
  )

  return {
    hostRef,
    fileRef,
    cvRef,
    panel,
    closePanel: () => setPanel(null),
    sentOf,
    closeSent: () => setSentOf(null),
    generator,
    closeGenerator: () => setGenerator(null),
    assets,
    closeAssets: () => setAssets(false),
    /** The 图像生成器's picture is there: shown at once, and selected. */
    generated: (id: string) => {
      viewRef.current?.link.catchUp()
      cvRef.current?.select([id])
    },
    selection,
    slot,
    api,
    commit,
    commitTo,
  }
}
