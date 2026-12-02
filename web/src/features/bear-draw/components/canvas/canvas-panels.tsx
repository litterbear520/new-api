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
  type CSSProperties,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'

import type { SceneEdit } from '../../lib/canvas/types'
import { setHidden, visibleItems } from '../../lib/scene/ops'
import type { Item, Scene } from '../../types'
import { layerName } from './object-names'
import type { OpenPanel } from './use-canvas-view'

/*
 * The panels over the canvas, loaded the first time one opens: 图层 (every
 * object, top first, shown or hidden; a row selects its object) and 背景
 * (the project's background, or the theme's). What they change is one
 * step of 撤销, as the canvas's own edits.
 */

export type CanvasPanelProps = {
  open: OpenPanel
  scene: Scene
  selection: readonly string[]
  onCommit: (edit: SceneEdit, select?: readonly string[]) => void
  onSelect: (id: string) => void
  /** `refocus`: the focus goes back to the button that opened it. */
  onClose: (refocus: boolean) => void
}

/** Rows drawn above and below the ones in view. */
const ROW = 32
const LIST_H = 352
const SPARE = 4

/** Background colours offered first; any other through the colour field. */
const SWATCHES = [
  '#ffffff',
  '#f4f4f2',
  '#e7e5e4',
  '#fdf2d8',
  '#e3edfb',
  '#e3f4e8',
  '#2b2b2b',
  '#0b0f19',
]

/** Closes on Esc and on a press outside the panel and its button. */
function useDismiss(
  ref: RefObject<HTMLDivElement | null>,
  opener: string,
  onClose: (refocus: boolean) => void
) {
  const close = useRef(onClose)
  useLayoutEffect(() => {
    close.current = onClose
  })
  useEffect(() => {
    const el = ref.current
    el?.querySelector<HTMLElement>('input, button')?.focus({
      preventScroll: true,
    })
    const down = (e: PointerEvent) => {
      const t = e.target
      if (!(t instanceof Element) || el?.contains(t)) return
      // Its own button toggles it (the canvas tells the page).
      if (t.closest(`[data-ui="${opener}"]`)) return
      close.current(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopPropagation()
      close.current(true)
    }
    document.addEventListener('pointerdown', down, true)
    el?.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', down, true)
      el?.removeEventListener('keydown', key)
    }
  }, [ref, opener])
}

/** Above the button that opened it. */
const placed = (p: OpenPanel): CSSProperties => ({
  left: Math.max(8, p.anchor.x),
  top: p.anchor.y - 8,
})

function LayersPanel(props: CanvasPanelProps) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement | null>(null)
  useDismiss(ref, 'layers', props.onClose)
  const { scene, selection, onCommit } = props
  // Top first: the last object in the scene paints above the others.
  const rows = useMemo(() => [...scene.items].reverse(), [scene.items])
  const shown = useMemo(
    () => new Set(visibleItems(scene).map((it) => it.id)),
    [scene]
  )
  const selected = new Set(selection)
  const [top, setTop] = useState(0)
  // Only the rows in view are drawn: a thousand objects open at once.
  const first = Math.max(0, Math.floor(top / ROW) - SPARE)
  const last = Math.min(rows.length, Math.ceil((top + LIST_H) / ROW) + SPARE)

  const toggle = (it: Item) => {
    const hide = !it.hidden
    onCommit(
      (s) => setHidden(s, [it.id], hide),
      hide ? selection.filter((id) => id !== it.id) : selection
    )
  }

  return (
    <div
      ref={ref}
      className='bd-cv-pnl bd-cv-layers'
      role='dialog'
      aria-label={t('Layers')}
      style={placed(props.open)}
    >
      <div className='bd-cv-pnl-h'>{t('Layers')}</div>
      {rows.length === 0 ? (
        <p className='bd-cv-pnl-empty'>{t('No objects yet')}</p>
      ) : (
        <div
          className='bd-cv-layer-list'
          style={{ height: Math.min(LIST_H, rows.length * ROW) }}
          onScroll={(e) => setTop(e.currentTarget.scrollTop)}
        >
          <ul style={{ height: rows.length * ROW }}>
            {rows.slice(first, last).map((it, i) => {
              const name = layerName(it, t)
              return (
                <li
                  key={it.id}
                  className={selected.has(it.id) ? 'is-sel' : undefined}
                  style={{ top: (first + i) * ROW }}
                >
                  <input
                    type='checkbox'
                    checked={!it.hidden}
                    aria-label={`${t('Show')} ${name}`}
                    onChange={() => toggle(it)}
                  />
                  <button
                    type='button'
                    disabled={!shown.has(it.id)}
                    onClick={() => {
                      props.onSelect(it.id)
                      props.onClose(false)
                    }}
                  >
                    {name}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}

function BackgroundPanel(props: CanvasPanelProps) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement | null>(null)
  const field = useRef<HTMLInputElement | null>(null)
  useDismiss(ref, 'bg', props.onClose)
  const bg = props.scene.background
  const { onCommit } = props
  const set = (color: string | null) =>
    onCommit((s) => (s.background === color ? s : { ...s, background: color }))
  // Once the colour is picked, not at every step of picking it.
  const latest = useRef(set)
  useLayoutEffect(() => {
    latest.current = set
  })
  useEffect(() => {
    const el = field.current
    if (!el) return
    const picked = () => latest.current(el.value)
    el.addEventListener('change', picked)
    return () => el.removeEventListener('change', picked)
  }, [])

  return (
    <div
      ref={ref}
      className='bd-cv-pnl bd-cv-bgpnl'
      role='dialog'
      aria-label={t('Canvas background')}
      style={placed(props.open)}
    >
      <div className='bd-cv-pnl-h'>{t('Canvas background')}</div>
      <div className='bd-cv-swatches'>
        {SWATCHES.map((c) => (
          <button
            key={c}
            type='button'
            aria-label={c}
            aria-pressed={bg === c}
            style={{ background: c }}
            onClick={() => set(c)}
          />
        ))}
      </div>
      <label className='bd-cv-bgpnl-row'>
        <span>{t('Custom')}</span>
        <input
          ref={field}
          type='color'
          defaultValue={bg ?? '#ffffff'}
          aria-label={t('Custom')}
        />
      </label>
      <button
        type='button'
        className='bd-cv-bgpnl-theme'
        aria-pressed={bg === null}
        onClick={() => set(null)}
      >
        {t('Follow the theme')}
      </button>
    </div>
  )
}

export default function CanvasPanel(props: CanvasPanelProps) {
  return props.open.kind === 'layers' ? (
    <LayersPanel {...props} />
  ) : (
    <BackgroundPanel {...props} />
  )
}
