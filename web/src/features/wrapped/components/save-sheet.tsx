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
import { useEffect, useRef, useState } from 'react'

import { GlassButton } from '@/components/liquid-glass/glass-button'

import type { PackScene } from '../scene/pack.js'
import { QUIET } from './tint'

/** A card by its place among the cards, the poster of all seven, or the card open in the focus view */
export type SaveTarget = number | 'all' | 'open'

const BLANK =
  'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='

/** Escape closes the layer wherever the focus is, and nothing under it hears the key */
function useEscape(on: boolean, close: () => void) {
  const latest = useRef(close)
  latest.current = close
  useEffect(() => {
    if (!on) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      latest.current()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [on])
}

/**
 * 保存图片, over the album: the poster of all seven cards and each card on
 * its own. A press saves that picture and the sheet stays, so several can be
 * saved in a row. Modal like the enlarged card; the page behind is made
 * inert by PackScene.
 */
export function SaveSheet(props: {
  scene: PackScene
  saving: SaveTarget | null
  /** The picture that has just been saved: its tile says so for a moment */
  saved: SaveTarget | null
  /** A picture is shown over the sheet: the sheet is out of reach */
  under: boolean
  onSave: (target: SaveTarget) => void
  onClose: () => void
}) {
  const sheet = useRef<HTMLDivElement>(null)
  const [faces] = useState(() => props.scene.faces())
  const [poster, setPoster] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    void props.scene.poster().then((url) => {
      if (live && url) setPoster(url)
    })
    return () => {
      live = false
    }
  }, [props.scene])
  useEffect(() => {
    sheet.current
      ?.querySelector<HTMLElement>('.sv-tile')
      ?.focus({ preventScroll: true })
  }, [])
  useEscape(!props.under, props.onClose)

  const busy = props.saving !== null
  const tile = (
    target: SaveTarget,
    name: string,
    src: string,
    key?: string
  ) => (
    <li key={target}>
      <button
        type='button'
        className='sv-tile'
        // not disabled: a disabled button drops the keyboard's focus
        aria-disabled={busy || undefined}
        aria-busy={props.saving === target || undefined}
        onClick={() => {
          if (!busy) props.onSave(target)
        }}
      >
        <span className='sv-pic'>
          <img alt='' src={src} data-k={key} draggable={false} />
        </span>
        <span className='sv-name' aria-live='polite'>
          {props.saved === target ? '已保存' : name}
        </span>
      </button>
    </li>
  )

  return (
    <div
      ref={sheet}
      className='sv'
      role='dialog'
      aria-modal='true'
      aria-labelledby='wp-sv-h'
      inert={props.under}
      onClick={props.onClose}
    >
      <div className='sv-in' onClick={(event) => event.stopPropagation()}>
        <h2 id='wp-sv-h'>保存图片</h2>
        <ul className='sv-grid'>
          {tile('all', '全套七张', poster ?? BLANK)}
          {faces.map((face) => tile(face.i, face.name, face.src, face.key))}
        </ul>
      </div>
      <div className='fx-acts' onClick={(event) => event.stopPropagation()}>
        <GlassButton
          material='tinted'
          size='md'
          className={QUIET}
          onClick={props.onClose}
        >
          关闭
        </GlassButton>
      </div>
    </div>
  )
}

/**
 * One picture at full size on a phone, to press long: a phone's browser, and
 * WeChat's above all, saves a picture that way and takes no download.
 */
export function SavePicture(props: {
  src: string
  name: string
  onClose: () => void
}) {
  const close = useRef<HTMLButtonElement>(null)
  // the focus goes to 关闭, and back to the tile or button that opened this
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null
    close.current?.focus({ preventScroll: true })
    return () => {
      if (from?.isConnected) from.focus({ preventScroll: true })
    }
  }, [])
  useEscape(true, props.onClose)

  return (
    <div
      className='sp'
      role='dialog'
      aria-modal='true'
      aria-labelledby='wp-sp-h'
      onClick={props.onClose}
    >
      <h2 id='wp-sp-h'>长按保存</h2>
      <img
        alt={props.name}
        src={props.src}
        onClick={(event) => event.stopPropagation()}
      />
      <div className='fx-acts' onClick={(event) => event.stopPropagation()}>
        <GlassButton
          ref={close}
          material='tinted'
          size='md'
          className={QUIET}
          onClick={props.onClose}
        >
          关闭
        </GlassButton>
      </div>
    </div>
  )
}
