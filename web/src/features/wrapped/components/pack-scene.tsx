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
import { Link } from '@tanstack/react-router'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'

import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassToaster, toast } from '@/components/liquid-glass/glass-toast'

import { claimEnd, type WrappedState } from '../api'
import {
  mountPack,
  type PackScene as Scene,
  type PackUi,
  type SavedPicture,
} from '../scene/pack.js'
import { AlbumBar } from './album-bar'
import { BrandMark } from './brand'
import { useRewardHistory } from './reward-history'
import { RewardOverlay } from './reward-overlay'
import {
  SavePicture,
  SaveSheet,
  type SaveTarget,
  type ShownPicture,
} from './save-sheet'
import { PRIMARY, QUIET } from './tint'

import '../scene/pack.css'

/** A phone or tablet: no pointer that hovers, a finger that presses */
const TOUCH = '(hover: none) and (pointer: coarse)'

const FIRST_UI: PackUi = {
  phase: 'pack',
  tear: true,
  next: null,
  keep: false,
  skip: false,
  who: true,
  album: false,
  focus: false,
}

/**
 * The card pack: the scene draws and moves the cards (scene/pack.js), React
 * owns every control around it. The dock's one primary button stays the same
 * element from 撕开 to 收下, so the keyboard's focus stays on it. An account
 * that has picked its reward opens on the album.
 */
export function PackScene(props: {
  uid: number
  state: WrappedState
  /** Settles once the card font is in or its wait is over */
  fontReady?: Promise<void>
}) {
  const root = useRef<HTMLDivElement>(null)
  const scene = useRef<Scene | null>(null)
  const primary = useRef<HTMLButtonElement>(null)
  const [ui, setUi] = useState<PackUi>(FIRST_UI)
  const [rewardOpen, openReward, closeReward] = useRewardHistory()
  const closing = useRef(closeReward)
  closing.current = closeReward
  // what is being saved now: one card, one of the two sets, or nothing
  const [saving, setSaving] = useState<SaveTarget | null>(null)
  const [picking, setPicking] = useState(false)
  // the picture just saved (its button says 已保存 for a moment), and on a
  // phone the pictures shown to press long
  const [saved, setSaved] = useState<SaveTarget | null>(null)
  const savedTimer = useRef(0)
  const [shown, setShown] = useState<ShownPicture[] | null>(null)
  // the album stops rendering under the overlay once the overlay has faded in
  const [covered, setCovered] = useState(false)
  // the scene is drawn once from the first report; later answers only move the round
  const [report] = useState(() => props.state.report)
  const [start] = useState(() => ({
    at: props.state.round?.picked ? ('album' as const) : ('pack' as const),
    fontReady: props.fontReady,
  }))

  useLayoutEffect(() => {
    if (!root.current || !report) return
    const mounted = mountPack(root.current, {
      report,
      onUi: setUi,
      closeReward: () => closing.current(),
      fontReady: start.fontReady,
      start: start.at,
    })
    scene.current = mounted
    return () => {
      mounted.destroy()
      scene.current = null
    }
  }, [report, start])

  useEffect(() => {
    scene.current?.setRewardOpen(rewardOpen)
    if (!rewardOpen) {
      setCovered(false)
      return
    }
    const id = window.setTimeout(() => setCovered(true), 320)
    return () => window.clearTimeout(id)
  }, [rewardOpen])

  let label: string | null = null
  if (ui.tear) label = '撕开'
  else if (ui.next) label = ui.next
  else if (ui.keep) label = '收下'
  const hasPrimary = label !== null
  // a step that hid the button took the focus with it: give it back
  useEffect(() => {
    if (hasPrimary && document.activeElement === document.body) {
      primary.current?.focus({ preventScroll: true })
    }
  }, [hasPrimary, label])

  const onPrimary = () => {
    const s = scene.current
    if (!s) return
    if (ui.tear) s.tear()
    else if (ui.next) s.advance()
    else if (ui.keep) s.keep()
  }

  // A picture takes a moment to draw. Its result counts only while the view
  // that asked for it is still the one open: closing the sheet or the card,
  // or opening another, makes it late.
  const saveTurn = useRef(0)
  const save = async (target: SaveTarget) => {
    const s = scene.current
    if (!s || saving !== null) return
    // with no place, the scene saves the picture of all seven
    let place: SavedPicture | undefined
    if (target === 'open') {
      const open = s.focused()
      if (open === null) return
      place = open
    } else if (target !== 'all') place = target
    const turn = saveTurn.current
    setSaving(target)
    setSaved(null)
    // a phone shows the pictures to press long; a computer downloads them
    if (window.matchMedia(TOUCH).matches) {
      const pictures = await s.show(place)
      // the page was left while the pictures were drawn: nothing to say
      if (scene.current !== s) return
      setSaving(null)
      if (turn !== saveTurn.current) return
      if (!pictures) {
        toast.error('保存失败')
        return
      }
      setShown(pictures)
      return
    }
    const ok = await s.save(place)
    if (scene.current !== s) return
    setSaving(null)
    if (!ok) {
      toast.error('保存失败')
      return
    }
    if (turn !== saveTurn.current) return
    setSaved(target)
    window.clearTimeout(savedTimer.current)
    savedTimer.current = window.setTimeout(() => setSaved(null), 1600)
  }
  useEffect(() => () => window.clearTimeout(savedTimer.current), [])
  // the focus view's own 保存图片 forgets 已保存 with the card it was for
  useEffect(() => {
    saveTurn.current += 1
    if (!ui.focus) setSaved((was) => (was === 'open' ? null : was))
  }, [ui.focus])
  useEffect(() => {
    saveTurn.current += 1
  }, [picking])

  // The sheet is modal like the enlarged card: the album the scene owns goes
  // out of reach with the rest, and the focus returns to 保存图片 after it.
  const saveFrom = useRef<HTMLElement | null>(null)
  const openPicker = () => {
    saveFrom.current = document.activeElement as HTMLElement | null
    setPicking(true)
  }
  useEffect(() => {
    const album = root.current?.querySelector<HTMLElement>('[data-wp="album"]')
    if (!album || !picking) return
    album.inert = true
    return () => {
      album.inert = false
      if (saveFrom.current?.isConnected) {
        saveFrom.current.focus({ preventScroll: true })
      }
      saveFrom.current = null
    }
  }, [picking])
  const away = ui.focus || picking || shown !== null

  const round = props.state.round
  const picked = !!round?.picked
  const canClaim =
    picked || (props.state.open && Date.now() < claimEnd(props.state))

  if (!report) return null
  return (
    <>
      <div
        ref={root}
        className='wp'
        lang='zh-CN'
        inert={rewardOpen}
        data-covered={covered ? '' : undefined}
      >
        <div className='bg' aria-hidden='true' />
        <div className='warm' data-wp='warm' aria-hidden='true' />
        {/* the enlarged card is modal: the page around it is out of reach */}
        <header className='top' inert={away}>
          <Link
            to='/dashboard'
            className='brand'
            aria-label='小熊API · 2026，回到控制台'
          >
            <BrandMark />
            小熊API · 2026
          </Link>
          {ui.skip ? (
            <span className='acts'>
              <GlassButton
                material='tinted'
                size='md'
                className={QUIET}
                onClick={() => scene.current?.skip()}
              >
                跳过
              </GlassButton>
            </span>
          ) : (
            ui.who && <div className='who'>{report.name}</div>
          )}
        </header>
        <main
          className='stage'
          data-wp='stage'
          aria-label='年度卡包'
          inert={away}
        >
          <div className='bloom' data-wp='bloom' />
        </main>
        <div className='gflash' data-wp='gflash' aria-hidden='true' />
        <div data-wp='skyHost' aria-hidden='true' />
        <section className='album' data-wp='album' aria-label='卡册' />
        <div className='focus' data-wp='focus' />
        {ui.focus && (
          <div className='fx-acts' inert={shown !== null}>
            <GlassButton
              material='tinted'
              size='md'
              className={PRIMARY}
              aria-disabled={saving !== null || undefined}
              onClick={() => void save('open')}
            >
              <span aria-live='polite'>
                {saved === 'open' ? '已保存' : '保存图片'}
              </span>
            </GlassButton>
            <GlassButton
              material='tinted'
              size='md'
              className={QUIET}
              onClick={() => scene.current?.closeFocus()}
            >
              关闭
            </GlassButton>
          </div>
        )}
        {picking && scene.current && (
          <SaveSheet
            scene={scene.current}
            saving={saving}
            saved={saved}
            under={shown !== null}
            onSave={(target) => void save(target)}
            onClose={() => setPicking(false)}
          />
        )}
        {shown && (
          <SavePicture pictures={shown} onClose={() => setShown(null)} />
        )}
        <nav className='dock' aria-label='卡包操作' inert={away}>
          {hasPrimary && (
            <GlassButton
              ref={primary}
              material='tinted'
              size='lg'
              className={PRIMARY}
              onClick={onPrimary}
            >
              {label}
            </GlassButton>
          )}
          {ui.album && (
            <AlbumBar
              reward={canClaim}
              claimed={picked}
              onReward={openReward}
              onSave={openPicker}
              onAgain={() => scene.current?.again()}
              rewardOpen={rewardOpen}
            />
          )}
        </nav>
      </div>
      <RewardOverlay
        uid={props.uid}
        state={props.state}
        open={rewardOpen}
        onClose={closeReward}
      />
      <GlassToaster side='top' align='center' />
    </>
  )
}
