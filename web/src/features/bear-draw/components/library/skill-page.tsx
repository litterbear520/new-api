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
  Bookmark,
  Ellipsis,
  FileCode,
  Link2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useBearDrawStore } from '@/stores/bear-draw-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

import type { Skill } from '../../types'
import { stripSkillPrefix } from '../home/home-text'
import { MediaStrip } from '../start/media-strip'
import { MissingHint, StartForm } from '../start/start-form'
import { skillSpec } from '../start/start-spec'
import { useStartForm } from '../start/use-start-form'
import { SkillNotes, SkillStarters, SkillTags } from './skill-detail-body'
import { SkillSourceBody } from './skill-source'

/** The address of a built-in skill's page (S-12). */
const skillLink = (id: string): string => {
  const url = new URL('/draw', window.location.origin)
  url.searchParams.set('view', 'skills')
  url.searchParams.set('skill', id)
  return url.href
}

function Byline(props: { skill: Skill }) {
  const { t } = useTranslation()
  const logo = useSystemConfigStore((s) => s.config.logo)
  const s = props.skill
  const src = s.sources[0]
  return (
    <div className='bd-sd-meta'>
      {s.mine ? (
        <span>{s.author || t('My skill')}</span>
      ) : (
        <>
          <img src={logo} alt='' />
          <span>{t('{{author}} official', { author: s.author })}</span>
        </>
      )}
      {src && (
        <span>
          {'· '}
          {t('Adapted from')} <b>{src.repo}</b> ({src.license})
        </span>
      )}
    </div>
  )
}

/** ···: 复制链接 (built-in skills only), 查看原文, and 删除 for the user's own. */
function MoreMenu(props: {
  skill: Skill
  onSource: () => void
  onDelete: () => void
}) {
  const { t } = useTranslation()
  const s = props.skill
  const onShare = async () => {
    try {
      await navigator.clipboard.writeText(skillLink(s.id))
      toast(t('Link copied'))
    } catch {
      toast(t('Copy failed; copy the link from the address bar'))
    }
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type='button'
            variant='ghost'
            size='icon'
            aria-label={t('More actions')}
          />
        }
      >
        <Ellipsis aria-hidden='true' />
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='bd-pmenu w-44'>
        {!s.mine && (
          <DropdownMenuItem onClick={() => void onShare()}>
            <Link2 aria-hidden='true' />
            {t('Copy link')}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={props.onSource}>
          <FileCode aria-hidden='true' />
          {t('View the source')}
        </DropdownMenuItem>
        {s.mine && (
          <DropdownMenuItem variant='destructive' onClick={props.onDelete}>
            <Trash2 aria-hidden='true' />
            {t('Delete this skill')}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

type SkillPageProps = {
  skill: Skill
  /** ×, and after the skill is deleted. */
  onClose: () => void
}

/**
 * A skill in full, over the skills list (S-11 to S-20, P-08): its samples,
 * a 开始制作 form of its deliverables and questions, lines to start with,
 * and its text. 试用此技能 sends the form, filled in or not.
 */
export function SkillPage(props: SkillPageProps) {
  const { t } = useTranslation()
  const s = props.skill
  const spec = useMemo(() => skillSpec(s), [s])
  const form = useStartForm(spec)
  const saved = useBearDrawStore((st) => st.favorites.includes(s.id))
  const toggleFavorite = useBearDrawStore((st) => st.toggleFavorite)
  const removeMySkill = useBearDrawStore((st) => st.removeMySkill)
  const [sourceOpen, setSourceOpen] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const title = useRef<HTMLHeadingElement>(null)
  const hintId = useId()
  const source = useRef<HTMLDetailsElement>(null)
  const media = useMemo(() => s.covers.map((src) => ({ src })), [s.covers])

  // the page takes the focus from the card that opened it
  useEffect(() => title.current?.focus({ preventScroll: true }), [])

  const showSource = () => {
    setSourceOpen(true)
    requestAnimationFrame(() =>
      source.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    )
  }

  const tryLabel = form.busy ? t('Starting…') : t('Try this skill')

  return (
    <article className='bd-sp' aria-labelledby={`bd-sp-${s.id}`}>
      <Button
        type='button'
        variant='ghost'
        size='icon'
        className='bd-sp-x'
        aria-label={t('Close')}
        onClick={props.onClose}
      >
        <X aria-hidden='true' />
      </Button>
      <header className='bd-sp-hd'>
        <h1 ref={title} id={`bd-sp-${s.id}`} tabIndex={-1}>
          {s.name}
        </h1>
        <div className='bd-sp-act'>
          <MoreMenu
            skill={s}
            onSource={showSource}
            onDelete={() => setConfirm(true)}
          />
          <Button
            type='button'
            variant='ghost'
            size='icon'
            className='bd-sp-fav'
            aria-pressed={saved}
            aria-label={t('Favourite')}
            onClick={() => toggleFavorite(s.id)}
          >
            <Bookmark
              aria-hidden='true'
              fill={saved ? 'currentColor' : 'none'}
            />
          </Button>
          <Button
            type='button'
            className='bd-btn-ink bd-sp-try'
            disabled={!form.ready}
            aria-busy={form.busy || undefined}
            onClick={() => void form.submit()}
          >
            <Sparkles aria-hidden='true' />
            {tryLabel}
          </Button>
        </div>
      </header>
      {(s.description || s.tagline) && (
        <p className='bd-sp-desc'>{s.description || s.tagline}</p>
      )}
      <Byline skill={s} />
      {/* no samples (a skill of the user's own): the form comes first */}
      {media.length > 0 && (
        <MediaStrip items={media} title={s.name} mode='row' />
      )}
      <section className='bd-sp-sec'>
        <h2>{t('Start making')}</h2>
        <StartForm form={form} />
        {/* under the form on a wide screen; a bar at the bottom on a phone (P-08) */}
        <div className='bd-sp-go'>
          <Button
            type='button'
            className='bd-btn-ink'
            disabled={!form.ready}
            aria-busy={form.busy || undefined}
            aria-describedby={form.missing.length ? hintId : undefined}
            onClick={() => void form.submit()}
          >
            <Sparkles aria-hidden='true' />
            {tryLabel}
          </Button>
          <MissingHint form={form} id={hintId} />
        </div>
      </section>
      <SkillStarters
        skill={s}
        disabled={!form.ready}
        onPick={(text) => void form.submit({ say: stripSkillPrefix(text) })}
      />
      <SkillTags skill={s} />
      <SkillNotes skill={s} />
      <details
        ref={source}
        className='bd-sp-src'
        open={sourceOpen}
        onToggle={(e) => setSourceOpen(e.currentTarget.open)}
      >
        <summary>{t('Skill text and sources')}</summary>
        {sourceOpen && <SkillSourceBody skill={s} />}
      </details>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('Delete “{{name}}”?', { name: s.name })}
        desc={t('It is removed from this device. This cannot be undone.')}
        confirmText={t('Delete')}
        destructive
        handleConfirm={() => {
          setConfirm(false)
          removeMySkill(s.id)
          toast(t('Deleted “{{name}}”', { name: s.name }))
          props.onClose()
        }}
      />
    </article>
  )
}
