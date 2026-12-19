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
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ForwardedRef,
  type KeyboardEvent,
} from 'react'
import { flushSync } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import { useBearDrawEnv } from '../../hooks/use-env'
import {
  goneRefs,
  HOME_DRAFT,
  readComposerDraft,
  writeComposerDraft,
} from '../../lib/composer-draft'
import { isBusy, type SendInput } from '../../lib/engine'
import {
  autoImageModel,
  type ImageModelPick,
  pickedImageModel,
  readImageModelPick,
  watchImageModelPicks,
  writeImageModelPick,
} from '../../lib/image-model'
import type { Ratio } from '../../types'
import type { Preset } from './composer-chips'
import { findSkill, getExamples, useRotation } from './examples'
import { insertTrigger, replaceTrigger } from './trigger'
import { useAttachments } from './use-attachments'
import { useComposerHandle, type ComposerHandle } from './use-handle'
import { usePicker, type PickItem } from './use-picker'

export type ComposerProps = {
  variant: 'home' | 'dock'
  projectId?: string
  busy?: boolean
  /** False when the message was not taken: the box keeps what was written. */
  onSend: (input: SendInput) => boolean | void
  onStop?: () => void
  /** Meteors in the sky (home, plain dark): the bear has noticed them */
  notice?: boolean
  /** The bear was clicked about them: its tip to wish on one */
  hint?: boolean
  onNotice?: () => void
}

const MAX_HEIGHT = { home: 200, dock: 180 }

/** A touch screen: its keyboard has no Shift+Enter, so Enter is a new line. */
const touchFirst = () =>
  window.matchMedia?.('(pointer: coarse)').matches ?? false

/** A mouse or trackpad: Tab in the empty home box takes the example (H-03). */
const finePointer = () =>
  window.matchMedia?.('(pointer: fine)').matches ?? false

/**
 * What the composer holds and does: the text, skill, 玩法 and pictures of
 * the message being written, the pickers, sending, and the handle the page
 * uses to fill it in.
 */
export function useComposer(
  props: ComposerProps,
  ref: ForwardedRef<ComposerHandle>,
  focused: boolean
) {
  const { t } = useTranslation()
  const mySkills = useBearDrawStore((s) => s.mySkills)
  // re-render on every phase so isBusy below stays fresh
  const live = useBearDrawStore((s) =>
    props.projectId ? s.live[props.projectId] : null
  )
  // A box starts from what was left in it (lib/composer-draft.ts): its
  // project's, or the home page's.
  const draftId =
    props.projectId ?? (props.variant === 'home' ? HOME_DRAFT : null)
  const [saved] = useState(() => (draftId ? readComposerDraft(draftId) : null))
  const [text, setText] = useState(saved?.text ?? '')
  const [skillId, setSkillId] = useState<string | null>(saved?.skillId ?? null)
  const [preset, setPreset] = useState<Preset | null>(saved?.preset ?? null)
  // The ratio belongs to the message being written: it goes back to 自动
  // once that message is sent.
  const [ratio, setRatio] = useState<Ratio>(saved?.ratio ?? 'auto')
  // The image model stays picked for the next messages too: per project in
  // this tab (the canvas's 图像生成器 shares it); on the home page until the
  // project it starts.
  const [homePick, setHomePick] = useState<ImageModelPick>(null)
  const projectPick = useSyncExternalStore(watchImageModelPicks, () =>
    props.projectId ? readImageModelPick(props.projectId) : null
  )
  const imagePick = props.projectId ? projectPick : homePick
  const env = useBearDrawEnv()
  const imageIds = env.imageModels.map((m) => m.id)
  const picked = pickedImageModel(imagePick, imageIds)
  const presetOn = useRef(false)
  presetOn.current = preset != null
  const taRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const caret = useRef<number | null>(null)
  const att = useAttachments(saved?.refs)
  const removeRef = att.remove

  const busy = props.busy ?? (props.projectId ? isBusy(props.projectId) : false)
  const skill = findSkill(skillId, mySkills)
  const examples = useMemo(() => getExamples(t), [t])
  const exampleOn = props.variant === 'home' && !skill && !preset
  const turn = useRotation(exampleOn && !text && !focused)
  const example = exampleOn ? examples[turn % examples.length] : null
  const refs = att.refs
  const needPhoto = preset?.needsPhoto === true && refs.length === 0
  const hasBody = text.trim() !== '' || (preset != null && refs.length > 0)

  /** A skill takes the place of the 玩法: the ratio it brought goes with it. */
  const leavePreset = useCallback(() => {
    if (!presetOn.current) return
    setPreset(null)
    setRatio('auto')
  }, [])

  /** Sets the text and where the caret goes after the render. */
  const write = useCallback((value: string, at: number) => {
    const ta = taRef.current
    if (ta && ta.value === value) {
      // same text: no render will come to place the caret
      ta.setSelectionRange(at, at)
      return
    }
    setText(value)
    caret.current = at
  }, [])

  const picker = usePicker({
    projectId: props.projectId,
    onChoose: (item: PickItem, trigger) => {
      if (item.kind === 'skill') {
        const next = replaceTrigger(text, trigger, '')
        write(next.value, next.caret)
        setSkillId(item.skill.id)
        leavePreset()
        return
      }
      const img = item.pick.node.img
      if (!img) return
      const label = item.pick.label
      if (!att.add([{ ...img, nodeId: item.pick.node.id, label }])) return
      const spaced = /^\s/.test(text.slice(trigger.end))
      const next = replaceTrigger(
        text,
        trigger,
        `@${label}${spaced ? '' : ' '}`
      )
      write(next.value, next.caret)
    },
  })

  // every change is kept; a sent message empties the box
  useEffect(() => {
    if (!draftId) return
    writeComposerDraft(draftId, {
      v: 1,
      text,
      refs,
      ...(skillId ? { skillId } : {}),
      ...(preset ? { preset } : {}),
      ...(ratio !== 'auto' ? { ratio } : {}),
    })
  }, [draftId, text, refs, skillId, preset, ratio])

  // the draft's pictures deleted since, or gone from the canvas: out, told once
  useEffect(() => {
    if (!saved?.refs.length) return
    let on = true
    const scene = findProject(props.projectId)?.scene ?? null
    void goneRefs(saved.refs, scene).then((gone) => {
      if (!on || !gone.length) return
      for (const id of gone) removeRef(id)
      toast(t('Some pictures are no longer in this browser'))
    })
    return () => {
      on = false
    }
  }, [props.projectId, saved, removeRef, t])

  // grow with the text; put the caret where an edit left it
  useLayoutEffect(() => {
    const ta = taRef.current
    if (!ta) return
    ta.style.height = 'auto'
    ta.style.height = `${Math.min(ta.scrollHeight, MAX_HEIGHT[props.variant])}px`
    if (caret.current != null) {
      ta.setSelectionRange(caret.current, caret.current)
      caret.current = null
    }
  }, [text, props.variant])

  const send = () => {
    // A picture still being copied in or weighed goes with the message: wait.
    if (busy || att.waiting) return
    if (needPhoto) {
      toast(t('Add a photo of your own first for this preset'))
      fileRef.current?.click()
      return
    }
    if (!hasBody) {
      taRef.current?.focus()
      return
    }
    const input: SendInput = { text: text.trim(), refs }
    if (skill) input.skillId = skill.id
    if (preset) {
      input.presetId = preset.id
      input.presetTitle = preset.title
    }
    if (ratio !== 'auto') input.ratio = ratio
    if (picked) input.imageModel = picked
    if (props.onSend(input) === false) return
    setText('')
    setSkillId(null)
    setPreset(null)
    setRatio('auto')
    att.clear()
    picker.close()
  }

  /** "/" or "@" from the + menu, typed into the text so typing filters. */
  const startPicker = (mark: '/' | '@') => {
    const at = taRef.current?.selectionStart ?? text.length
    const next = insertTrigger(text, at, mark)
    write(next.value, next.caret)
    picker.evaluate(next.value, next.caret)
  }

  /** 「使用示例」: the example and its skill go in; back to the box, caret at the end. */
  const fillExample = () => {
    if (!example) return
    const value = example.text
    const s = findSkill(example.skillId, mySkills)
    flushSync(() => {
      setText(value)
      if (s) setSkillId(s.id)
    })
    const ta = taRef.current
    if (!ta) return
    ta.focus({ preventScroll: true })
    ta.setSelectionRange(value.length, value.length)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // the Enter that ends an IME composition is not a send
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (picker.onKey(e)) return
    // The example in grey takes Tab, as in the replica; with text in the
    // box, or on touch screens (「使用示例」 is for them), Tab moves on.
    if (
      e.key === 'Tab' &&
      !e.shiftKey &&
      example &&
      text === '' &&
      finePointer()
    ) {
      e.preventDefault()
      fillExample()
      return
    }
    if (e.key === 'Enter' && !e.shiftKey && !touchFirst()) {
      e.preventDefault()
      send()
    }
  }

  useComposerHandle(
    ref,
    taRef,
    write,
    setSkillId,
    leavePreset,
    att.add,
    att.addFiles
  )

  /** 「×」 on the 玩法: its untouched text and the ratio it brought go too. */
  const clearPreset = () => {
    if (!preset) return
    if (text === preset.prompt) setText('')
    setRatio('auto')
    setPreset(null)
  }

  return {
    live,
    busy,
    text,
    setText,
    skill,
    clearSkill: () => setSkillId(null),
    preset,
    clearPreset,
    example,
    turn,
    att,
    needPhoto,
    ready: !busy && !att.waiting && !needPhoto && hasBody,
    ratio,
    setRatio,
    imageModels: env.imageModels,
    /** The picked image model, null for 自动 (or a model the account lost). */
    imagePick: picked,
    pickImage: (next: ImageModelPick) => {
      if (props.projectId) writeImageModelPick(props.projectId, next)
      else setHomePick(next)
    },
    /** What a picture sent now is drawn with. */
    imageModel: picked ?? autoImageModel(imageIds),
    picker,
    taRef,
    fileRef,
    send,
    startPicker,
    fillExample,
    onKeyDown,
  }
}
