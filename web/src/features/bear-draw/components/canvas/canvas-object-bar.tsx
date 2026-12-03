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
  type KeyboardEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

import { laidOutHeight } from '../../lib/canvas/text-lines'
import type { SceneEdit } from '../../lib/canvas/types'
import { FRAME_PRESETS, type FramePresetName } from '../../lib/scene/layout'
import {
  adjustItem,
  applyFramePreset,
  type ItemChanges,
  lockedIn,
  setAspectLocked,
  setFrameFit,
  setFrameLayout,
  setFrameSize,
  textFonts,
} from '../../lib/scene/ops'
import type { FrameItem, Item, Scene } from '../../types'
import { kindName } from './object-names'

/*
 * The controls on the selection's toolbar for one text, shape, line, frame
 * or group (C-59, C-61): its kind, how it looks, and 编辑对象 for where it
 * is and its size. Loaded the first time such an object is selected; the
 * canvas places the toolbar and hides it during gestures. Every change is
 * one step of 撤销: a field when Enter is pressed or it loses the focus, a
 * colour once it is picked. A locked object shows its values only.
 */

export type ObjectBarProps = {
  scene: Scene
  /** The one object selected (the page keys the bar by it: 编辑对象 starts closed). */
  id: string
  /** The canvas's toolbar slot (CanvasApi.propsSlot). */
  slot: HTMLElement
  onCommit: (edit: SceneEdit) => void
}

const SIZE_MAX = 32768

/**
 * A number typed in: kept while typing, sent on Enter or leaving. A field
 * only visited sends nothing, so it keeps a change another tab made.
 */
function NumberField(props: {
  label: string
  value: number
  min: number
  max: number
  onSet: (n: number) => void
  className?: string
}) {
  const { value, min, max, onSet } = props
  const [draft, setDraft] = useState<string | null>(null)
  const shown = Math.round(value * 100) / 100

  const send = () => {
    if (draft === null) return
    setDraft(null)
    const n = Number(draft)
    if (draft.trim() === '' || !Number.isFinite(n) || n < min || n > max) return
    if (n !== shown) onSet(n)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      send()
    } else if (e.key === 'Escape' && draft !== null) {
      // Back to the value; the canvas keeps its Esc for the next press.
      e.preventDefault()
      setDraft(null)
    }
  }
  return (
    <input
      className={props.className ?? 'bd-cv-pf-num'}
      type='number'
      inputMode='decimal'
      min={min}
      max={max}
      step='any'
      aria-label={props.label}
      title={props.label}
      value={draft ?? String(shown)}
      onChange={(e) => setDraft(e.currentTarget.value)}
      onKeyDown={onKeyDown}
      onBlur={send}
    />
  )
}

/** Words typed in, sent on Enter or leaving (Esc puts them back). */
function TextField(props: {
  label: string
  value: string
  onSet: (text: string) => void
}) {
  const { value, onSet } = props
  const [draft, setDraft] = useState<string | null>(null)
  const send = () => {
    if (draft === null) return
    setDraft(null)
    if (draft !== value) onSet(draft)
  }
  return (
    <input
      className='bd-cv-pf-text'
      type='text'
      maxLength={200}
      aria-label={props.label}
      title={props.label}
      placeholder={props.label}
      value={draft ?? value}
      onChange={(e) => setDraft(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          send()
        } else if (e.key === 'Escape' && draft !== null) {
          e.preventDefault()
          setDraft(null)
        }
      }}
      onBlur={send}
    />
  )
}

/**
 * A colour: sent once it is picked (the native change event), not at
 * every step of dragging through the picker.
 */
function ColorField(props: {
  label: string
  value: string
  onSet: (color: string) => void
}) {
  const ref = useRef<HTMLInputElement | null>(null)
  const latest = useRef(props.onSet)
  useLayoutEffect(() => {
    latest.current = props.onSet
  })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const picked = () => latest.current(el.value)
    el.addEventListener('change', picked)
    return () => el.removeEventListener('change', picked)
  }, [])
  // Uncontrolled while picking; the scene's colour once it changes.
  useEffect(() => {
    if (ref.current && document.activeElement !== ref.current) {
      ref.current.value = props.value
    }
  }, [props.value])
  return (
    <input
      ref={ref}
      className='bd-cv-pf-color'
      type='color'
      aria-label={props.label}
      title={props.label}
      defaultValue={props.value}
    />
  )
}

/** #rgb or #rrggbb as the colour field takes it; else the fallback. */
const hex = (color: string | undefined, fallback: string) =>
  color && /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : fallback

/** Degrees typed in, kept to 0 ≤ deg < 360. */
const turn = (deg: number) => ((deg % 360) + 360) % 360

function FrameControls(props: {
  frame: FrameItem
  edit: (fn: (s: Scene) => Scene) => void
}) {
  const { t } = useTranslation()
  const { frame: f, edit } = props
  const auto = f.layoutMode === 'auto'
  const id = f.id
  const sides = [
    ['w', 'W', t('Width'), t('Width options'), 'fixedWidth'],
    ['h', 'H', t('Height'), t('Height options'), 'fixedHeight'],
  ] as const
  const presetNames: Partial<Record<FramePresetName, string>> = {
    A4: t('A4 1024*1754'),
    网页: t('Web page 1366*768'),
  }
  return (
    <>
      <ColorField
        label={t('Fill color')}
        value={hex(f.color, '#ffffff')}
        onSet={(color) => edit((s) => adjustItem(s, id, { color }))}
      />
      <ColorField
        label={t('Stroke color')}
        value={hex(f.strokeColor, '#444444')}
        onSet={(strokeColor) => edit((s) => adjustItem(s, id, { strokeColor }))}
      />
      <span className='bd-cv-pf-name'>{t('Layout')}</span>
      {(
        [
          ['auto', t('Auto')],
          ['manual', t('Manual')],
        ] as const
      ).map(([mode, name]) => (
        <button
          key={mode}
          type='button'
          className='bd-cv-pf-btn'
          aria-pressed={(mode === 'auto') === auto}
          onClick={() => {
            if ((mode === 'auto') !== auto) {
              edit((s) => setFrameLayout(s, id, mode))
            }
          }}
        >
          {name}
        </button>
      ))}
      <select
        className='bd-cv-pf-select'
        aria-label={t('Frame preset')}
        title={t('Frame preset')}
        value={f.layoutPreset ?? ''}
        onChange={(e) => {
          const name = e.currentTarget.value as FramePresetName | ''
          edit((s) => applyFramePreset(s, id, name || undefined))
        }}
      >
        <option value=''>{t('Custom')}</option>
        {FRAME_PRESETS.map((p) => (
          <option key={p.name} value={p.name}>
            {presetNames[p.name] ?? p.name}
          </option>
        ))}
      </select>
      {sides.map(([axis, letter, name, options, fixed]) => (
        <span key={axis} className='bd-cv-pf-side'>
          <span className='bd-cv-pf-name' aria-hidden='true'>
            {letter}
          </span>
          {(!auto || f[fixed]) && (
            <NumberField
              label={name}
              value={f[axis]}
              min={1}
              max={SIZE_MAX}
              onSet={(n) => edit((s) => setFrameSize(s, id, axis, n))}
            />
          )}
          {auto && (
            <select
              className='bd-cv-pf-select'
              aria-label={options}
              title={options}
              value={f[fixed] ? 'fixed' : 'fit'}
              onChange={(e) => {
                const on = e.currentTarget.value === 'fixed'
                edit((s) => setFrameFit(s, id, axis, on))
              }}
            >
              <option value='fit'>{t('Fit content')}</option>
              <option value='fixed'>
                {axis === 'w'
                  ? t('Fixed width ({{n}})', { n: Math.round(f.w) })
                  : t('Fixed height ({{n}})', { n: Math.round(f.h) })}
              </option>
            </select>
          )}
        </span>
      ))}
      <button
        type='button'
        className='bd-cv-pf-btn'
        aria-pressed={!!f.aspectLocked}
        disabled={auto && !(f.fixedWidth && f.fixedHeight)}
        onClick={() => edit((s) => setAspectLocked(s, id, !f.aspectLocked))}
      >
        {t('Lock aspect ratio')}
      </button>
    </>
  )
}

/** A text's font or size, and the height its lines take then. */
type Restyle = (look: { size?: number; font?: string }) => void

/** How the object looks: a text's font, size, colour; a shape's fill, words. */
function LookControls(props: {
  it: Item
  change: (changes: ItemChanges) => void
  restyle: Restyle
}) {
  const { t } = useTranslation()
  const { it, change, restyle } = props
  switch (it.kind) {
    case 'text':
      return (
        <>
          <select
            className='bd-cv-pf-select'
            aria-label={t('Font')}
            title={t('Font')}
            value={it.font ?? 'Arial'}
            onChange={(e) => restyle({ font: e.currentTarget.value })}
          >
            {textFonts.map((font) => (
              <option key={font} value={font}>
                {font}
              </option>
            ))}
          </select>
          <NumberField
            label={t('Font size')}
            value={it.size}
            min={6}
            max={500}
            onSet={(size) => restyle({ size })}
          />
          <ColorField
            label={t('Color')}
            value={hex(it.color, '#222222')}
            onSet={(color) => change({ color })}
          />
        </>
      )
    case 'shape':
      return (
        <>
          <ColorField
            label={t('Fill color')}
            value={hex(it.color, '#e2e1de')}
            onSet={(color) => change({ color })}
          />
          <TextField
            label={t('Text in the shape')}
            value={it.text ?? ''}
            onSet={(text) => change({ text: text || undefined })}
          />
        </>
      )
    case 'line':
      return (
        <ColorField
          label={t('Color')}
          value={hex(it.color, '#393939')}
          onSet={(color) => change({ color })}
        />
      )
    default:
      return null
  }
}

/** 编辑对象: where the object is, its size and turn (C-59). */
function PlaceFields(props: {
  it: Item
  change: (changes: ItemChanges) => void
}) {
  const { t } = useTranslation()
  const { it, change } = props
  const sized = it.kind !== 'frame'
  const turns = it.kind === 'text' || it.kind === 'shape' || it.kind === 'line'
  const at = 1e6
  return (
    <>
      <label>
        <span>X</span>
        <NumberField
          label={t('X position')}
          value={it.x}
          min={-at}
          max={at}
          onSet={(x) => change({ x })}
        />
      </label>
      <label>
        <span>Y</span>
        <NumberField
          label={t('Y position')}
          value={it.y}
          min={-at}
          max={at}
          onSet={(y) => change({ y })}
        />
      </label>
      {sized && (
        <>
          <label>
            <span>W</span>
            <NumberField
              label={t('Width')}
              value={it.w}
              min={1}
              max={SIZE_MAX}
              onSet={(w) => change({ w })}
            />
          </label>
          <label>
            <span>H</span>
            <NumberField
              label={t('Height')}
              value={it.h}
              min={1}
              max={SIZE_MAX}
              onSet={(h) => change({ h })}
            />
          </label>
        </>
      )}
      {turns && (
        <label>
          <span>°</span>
          <NumberField
            label={t('Rotation')}
            value={it.rotation ?? 0}
            min={-3600}
            max={3600}
            onSet={(deg) => change({ rotation: turn(deg) || undefined })}
          />
        </label>
      )}
    </>
  )
}

export default function ObjectBar(props: ObjectBarProps) {
  const { t } = useTranslation()
  const { scene, id, onCommit } = props
  const [placing, setPlacing] = useState(false)
  const popId = useId()
  const it = scene.items.find((x) => x.id === id)
  if (!it || it.kind === 'image') return null
  const locked = lockedIn(scene, id)
  // On the newest scene, where the operations keep what got locked since.
  const change = (changes: ItemChanges) =>
    onCommit((s) => adjustItem(s, id, changes))
  // Its box as tall as its lines then, as typing sets it (create.ts).
  const restyle: Restyle = (look) => {
    const tall = laidOutHeight(props.slot, id, look)
    change(tall ? { ...look, h: tall } : look)
  }

  return createPortal(
    <div className='bd-cv-props' inert={locked}>
      <span className='bd-cv-pf-kind'>{kindName(it, t)}</span>
      {it.kind === 'frame' ? (
        <FrameControls frame={it} edit={onCommit} />
      ) : (
        <LookControls it={it} change={change} restyle={restyle} />
      )}
      <button
        type='button'
        className='bd-cv-pf-btn'
        aria-expanded={placing}
        aria-controls={popId}
        onClick={() => setPlacing((on) => !on)}
      >
        {t('Edit object')}
      </button>
      {placing && (
        <div
          id={popId}
          className='bd-cv-props-pop'
          role='group'
          aria-label={t('Edit object')}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !e.defaultPrevented) {
              e.preventDefault()
              setPlacing(false)
            }
          }}
        >
          <PlaceFields it={it} change={change} />
        </div>
      )}
    </div>,
    props.slot
  )
}
