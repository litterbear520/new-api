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
import { t } from 'i18next'

import { MAX_REFS } from '../../constants'
import type { GalleryItem } from '../../data/gallery'
import type { StartDraft, StartSource } from '../../lib/start-draft'
import type { StartInput } from '../../lib/start-project'
import type { Ratio, Skill } from '../../types'
import type { Preset } from '../composer/composer-chips'
import { presetOf } from '../composer/use-handle'
import { parseTemplate, type PromptPart } from '../gallery/prompt-template'

/*
 * The 开始制作 form of an idea (its window) or a skill (its page) as
 * data, and its answers as the message startProject leaves in the new
 * project's box (batch ⑦ design 3.2, 3.3).
 */

export type StartField =
  /** A blank of an idea's prompt template; `initial` is its default. */
  | {
      kind: 'text'
      key: string
      label: string
      required: boolean
      initial: string
    }
  /** A skill's question: one option or several, maybe 其他 typed in. */
  | {
      kind: 'choice'
      key: string
      label: string
      multi: boolean
      options: string[]
      other: boolean
    }
  | {
      kind: 'upload'
      key: string
      label: string
      required: boolean
      max: number
    }
  /** 补充描述: added to the message as written; may stay empty. */
  | { kind: 'note'; key: 'note'; label: string }

export type StartDeliverable = { key: string; label: string; sub: string }

export type StartSpec = {
  source: StartSource
  title: string
  /** A skill's deliverables, all made unless some are unticked. */
  deliverables: StartDeliverable[]
  fields: StartField[]
  /** An idea: its prompt (blanks filled by the text fields), 玩法, ratio. */
  idea?: { parts: PromptPart[]; preset: Preset; ratio: Ratio }
}

/** The option standing for 其他 in `picks`; its text is the field's value. */
export const OTHER = '\u0000other'

const slotKey = (at: number) => `slot:${at}`

export function ideaSpec(item: GalleryItem): StartSpec {
  const parts: PromptPart[] = item.template
    ? parseTemplate(item.template)
    : [{ kind: 'text', at: 0, text: item.prompt }]
  const preset = presetOf(item)
  const fields: StartField[] = []
  for (const p of parts) {
    if (p.kind !== 'slot') continue
    fields.push({
      kind: 'text',
      key: slotKey(p.at),
      // the blanks are named in English (hair color): shown translated
      label: t(p.name),
      required: true,
      initial: p.value,
    })
  }
  if (item.needsPhoto) {
    fields.push({
      kind: 'upload',
      key: 'photo',
      label: preset.hint || t('Your photo'),
      required: true,
      max: 1,
    })
  }
  fields.push({ kind: 'note', key: 'note', label: t('More details') })
  return {
    source: { kind: 'idea', id: item.id },
    title: item.title,
    deliverables: [],
    fields,
    idea: { parts, preset, ratio: item.ratio },
  }
}

export function skillSpec(skill: Skill): StartSpec {
  return {
    source: { kind: 'skill', id: skill.id },
    title: skill.name,
    deliverables: skill.deliverables.map((d, i) => ({
      key: `d${i}`,
      label: d.label,
      sub: [d.size, d.ratio].filter(Boolean).join(' · '),
    })),
    fields: [
      ...skill.questions.map((q, i): StartField => ({
        kind: 'choice',
        key: `q${i}`,
        label: q.q,
        multi: q.multi,
        options: q.options,
        other: q.other,
      })),
      {
        kind: 'upload',
        key: 'refs',
        label: t('Product or reference pictures'),
        required: false,
        max: MAX_REFS,
      },
      { kind: 'note', key: 'note', label: t('More details') },
    ],
  }
}

/** A text field's answer: what was typed, or its default before that. */
export const textOf = (
  field: Extract<StartField, { kind: 'text' }>,
  draft: StartDraft
): string => draft.values[field.key] ?? field.initial

/** A choice's answer: the options picked, then 其他 as typed, joined. */
function choiceOf(
  field: Extract<StartField, { kind: 'choice' }>,
  d: StartDraft
) {
  const picked = d.picks[field.key] ?? []
  const other = picked.includes(OTHER) ? (d.values[field.key] ?? '').trim() : ''
  return [...picked.filter((o) => o !== OTHER), other]
    .filter(Boolean)
    .join('、')
}

/** The deliverables ticked, in their order. */
export function pickedDeliverables(
  spec: StartSpec,
  draft: StartDraft
): StartDeliverable[] {
  const keys = draft.deliverables
  return keys
    ? spec.deliverables.filter((d) => keys.includes(d.key))
    : spec.deliverables
}

/** The required fields left empty (H-19): it is sent once there are none. */
export function missing(spec: StartSpec, draft: StartDraft): StartField[] {
  return spec.fields.filter((f) => {
    if (f.kind === 'text') return f.required && !textOf(f, draft).trim()
    if (f.kind === 'upload') return f.required && draft.files.length === 0
    return false
  })
}

/** What the start button says it still waits for: 还差：你的照片. */
export const missingText = (fields: StartField[]): string =>
  t('Still needed: {{list}}', {
    list: fields.map((f) => f.label).join(t('、')),
  })

/** A question as the start of its answer's line: 整套风格？ → 整套风格. */
const lead = (question: string) => question.replace(/[?？]+$/, '')

type More = {
  /** An idea read in its other language: that prompt, as it is. */
  alt?: string | null
  /** A skill's starter line picked: added last. */
  say?: string
}

/** What startProject makes from the form. */
export function toStart(
  spec: StartSpec,
  draft: StartDraft,
  more: More = {}
): StartInput {
  const note = (draft.values.note ?? '').trim()
  if (spec.idea) {
    const { parts, preset, ratio } = spec.idea
    const prompt =
      more.alt ??
      parts
        .map((p) => {
          if (p.kind === 'text') return p.text
          return (draft.values[slotKey(p.at)] ?? p.value).trim() || p.value
        })
        .join('')
    const text = note ? `${prompt}\n${note}` : prompt
    return {
      title: spec.title,
      draft: {
        text,
        // the 玩法 takes its text away with it while it is untouched
        preset: { ...preset, prompt: text },
        ...(ratio === 'auto' ? {} : { ratio }),
      },
      pictures: draft.files,
    }
  }
  const lines: string[] = []
  for (const f of spec.fields) {
    if (f.kind !== 'choice') continue
    const answer = choiceOf(f, draft)
    if (answer) lines.push(`${lead(f.label)}：${answer}`)
  }
  const made = pickedDeliverables(spec, draft)
  if (made.length < spec.deliverables.length) {
    lines.push(
      t('To make: {{list}}', { list: made.map((d) => d.label).join('、') })
    )
  }
  if (note) lines.push(note)
  if (more.say?.trim()) lines.push(more.say.trim())
  return {
    title: spec.title,
    draft: { text: lines.join('\n'), skillId: spec.source.id },
    pictures: draft.files,
  }
}
