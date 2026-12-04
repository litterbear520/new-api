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
import { useNavigate } from '@tanstack/react-router'
import { useCallback, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useBearDrawStore } from '@/stores/bear-draw-store'

import { SKILLS, skillById } from '../../data/skills'
import { storeFailedText } from '../../lib/attachments'
import type { Skill } from '../../types'

/** Built-in skills first, then the user's own (imported or written here). */
export function useAllSkills(): Skill[] {
  const mine = useBearDrawStore((s) => s.mySkills)
  return useMemo(
    () => [
      ...SKILLS,
      ...mine.map((s): Skill => ({ ...s, mine: true, category: 'mine' })),
    ],
    [mine]
  )
}

/** One skill by id, built-in or the user's own. */
export function useSkill(id: string | null | undefined): Skill | null {
  const mine = useBearDrawStore((s) =>
    id ? s.mySkills.find((x) => x.id === id) : undefined
  )
  return useMemo<Skill | null>(() => {
    if (!id) return null
    if (mine) return { ...mine, mine: true, category: 'mine' }
    return skillById(id) ?? null
  }, [id, mine])
}

/**
 * 试用此技能 (S-07) and a skill's starter lines: a project (startProject)
 * with the skill and `text` in its box, unsent, opened on the chat.
 */
export function useTrySkill(): (skill: Skill, text?: string) => void {
  const { t } = useTranslation()
  const navigate = useNavigate()
  // a second press while the first one starts its project does nothing
  const starting = useRef(false)
  return useCallback(
    (skill: Skill, text = '') => {
      if (starting.current) return
      starting.current = true
      void (async () => {
        try {
          const { startProject } = await import('../../lib/start-project')
          const id = await startProject({
            title: skill.name,
            draft: { text, skillId: skill.id },
            pictures: [],
          })
          if (id) void navigate({ to: '/draw', search: { p: id } })
        } catch (error) {
          toast.error(t(storeFailedText(error)))
        } finally {
          starting.current = false
        }
      })()
    },
    [navigate, t]
  )
}

/** The last value that was not null, so a closing dialog keeps its content. */
export function useKept<T>(value: T | null): T | null {
  const [kept, setKept] = useState(value)
  if (value != null && value !== kept) setKept(value)
  return value ?? kept
}
