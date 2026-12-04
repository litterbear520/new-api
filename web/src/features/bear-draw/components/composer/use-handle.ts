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
import i18next from 'i18next'
import { useImperativeHandle, type ForwardedRef, type RefObject } from 'react'

import type { GalleryItem } from '../../data/gallery'
import type { Attachment } from '../../types'
import type { Preset } from './composer-chips'

/** What the page can do to the composer: starters, skills, canvas edits. */
export type ComposerHandle = {
  focus(): void
  setText(text: string): void
  /**
   * Adds to what is already typed (the notes of a 圈选). `replaces` is the
   * text this one takes the place of when it is still there.
   */
  appendText(text: string, replaces?: string): void
  setSkill(skillId: string | null): void
  /** False when the message already holds as many pictures as it can. */
  addRefs(refs: Attachment[]): boolean
  /** Picture files dropped on the page: stored, then attached. */
  addFiles(files: File[]): void
}

/** The 玩法's photo hint without markdown and its 「输入：」 lead. */
const cleanHint = (hint: unknown) =>
  String(hint ?? '')
    .replaceAll('**', '')
    .replace(/^(Input|输入)[:：]\s*/i, '')
    .trim()

/**
 * The photo hint is in the language of the item's prompt; in another
 * language than the page's it is left out, and the page says it its own way.
 */
const hintOf = (item: GalleryItem): string => {
  const hint = cleanHint(item.inputHint)
  const page = i18next.language?.toLowerCase()
  if (!hint || !item.lang || !page) return hint
  return page.startsWith(item.lang.toLowerCase()) ? hint : ''
}

/** A gallery item as the 玩法 of a message. */
export const presetOf = (item: GalleryItem): Preset => ({
  id: item.id,
  title: item.title,
  needsPhoto: Boolean(item.needsPhoto),
  hint: hintOf(item),
  prompt: item.prompt,
})

export function useComposerHandle(
  ref: ForwardedRef<ComposerHandle>,
  taRef: RefObject<HTMLTextAreaElement | null>,
  write: (value: string, caret: number) => void,
  setSkillId: (id: string | null) => void,
  leavePreset: () => void,
  addRefs: (list: Attachment[]) => boolean,
  addFiles: (files: File[]) => Promise<unknown>
) {
  useImperativeHandle(
    ref,
    () => ({
      focus: () => taRef.current?.focus({ preventScroll: true }),
      setText: (value) => {
        write(value, value.length)
        taRef.current?.focus({ preventScroll: true })
      },
      appendText: (value, replaces) => {
        const typed = taRef.current?.value.trim() ?? ''
        let next = value
        if (replaces && typed.includes(replaces)) {
          next = typed.replace(replaces, value)
        } else if (typed.includes(value)) next = typed
        else if (typed) next = `${typed}\n${value}`
        write(next, next.length)
        taRef.current?.focus({ preventScroll: true })
      },
      setSkill: (id) => {
        setSkillId(id)
        if (id) leavePreset()
        taRef.current?.focus({ preventScroll: true })
      },
      addRefs: (list) => {
        const added = addRefs(list)
        taRef.current?.focus({ preventScroll: true })
        return added
      },
      addFiles: (files) => {
        void addFiles(files)
        taRef.current?.focus({ preventScroll: true })
      },
    }),
    [taRef, write, setSkillId, leavePreset, addRefs, addFiles]
  )
}
