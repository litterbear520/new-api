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
import { useEffect, useRef, useState, type ReactNode } from 'react'

import { GlassButton } from '@/components/liquid-glass/glass-button'

import type { PackScene, SavedPicture } from '../scene/pack.js'
import { QUIET } from './tint'

/**
 * What a press saves: one of the scene's pictures, the picture of all seven,
 * or the card open in the focus view
 */
export type SaveTarget = SavedPicture | 'all' | 'open'

const BLANK =
  'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='

const one = (src: string, key?: string) => (
  <span className='sv-pic'>
    <img alt='' src={src} data-k={key} draggable={false} />
  </span>
)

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
 * 保存图片, over the album: the three sets (all seven in one square picture,
 * the nine pictures of a nine-grid post, and those nine on one picture), then
 * each of the nine on its own. A press saves that and the sheet stays, so
 * several can be saved in a row. Modal like the enlarged card; the page
 * behind is made inert by PackScene.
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
  const [nine] = useState(() => props.scene.nineFaces())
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
  // the nine at once: as the squares of a post, or whole on one picture
  const all = (className: string) => (
    <span className={className}>
      {nine.map((face) => (
        <img
          key={face.key}
          alt=''
          src={face.src}
          data-k={face.key}
          draggable={false}
        />
      ))}
    </span>
  )
  const tile = (target: SaveTarget, name: string, picture: ReactNode) => (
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
        {picture}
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
        <ul className='sv-grid sv-sets'>
          {tile('all', '全套合图', one(poster ?? BLANK))}
          {tile('nine', '九宫格', all('sv-pic sv-nine'))}
          {tile('grid', '九宫格合图', all('sv-pic sv-whole'))}
        </ul>
        <ul className='sv-grid'>
          {faces.map((face) =>
            tile(face.target, face.name, one(face.src, face.key))
          )}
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

/** A picture to press long: its data URL and what it shows */
export interface ShownPicture {
  src: string
  name: string
}

/**
 * Pictures at full size on a phone, to press long: a phone's browser, and
 * WeChat's above all, saves a picture that way and takes no download. One
 * picture fills the view; the nine of a post scroll.
 */
export function SavePicture(props: {
  pictures: ShownPicture[]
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
  const picture = (shown: ShownPicture) => (
    <img
      key={shown.name}
      alt={shown.name}
      src={shown.src}
      onClick={(event) => event.stopPropagation()}
    />
  )

  return (
    <div
      className='sp'
      role='dialog'
      aria-modal='true'
      aria-labelledby='wp-sp-h'
      onClick={props.onClose}
    >
      <h2 id='wp-sp-h'>长按保存</h2>
      {props.pictures.length === 1 ? (
        picture(props.pictures[0])
      ) : (
        <div className='sp-many'>{props.pictures.map(picture)}</div>
      )}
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
