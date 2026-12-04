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
import { toast } from 'sonner'

import { revokeImageUrls } from '@/features/draw/lib/images'
import { deleteImages } from '@/features/draw/lib/storage'
import { findProject, newId, useBearDrawStore } from '@/stores/bear-draw-store'

import type {
  AgentMessage,
  ApiMessage,
  Attachment,
  Part,
  PlanItem,
  Project,
  QuestionAnswer,
  Ratio,
  Scene,
  UserMessage,
} from '../types'
import { applyAdLawFixes, findPromptAdLaw } from './adlaw'
import { finishTurn, refreshResult } from './agent/finish'
import { drawnPictures, drawPlan, lostInput, setPlanState } from './agent/plan'
import {
  activeRun,
  closeOpenCalls,
  loop,
  newRun,
  type Opening,
  resume,
  setLive,
  setToolResult,
  stopRun,
} from './agent/run'
import { findSkill, loadSkillForModel } from './agent/skills'
import { ratioRule, userTurnText } from './agent/transcript'
import { storeFiles, storePicture } from './attachments'
import {
  addFrame,
  appendImages,
  deleteImage,
  frames,
  image,
  type NewImage,
} from './canvas-model'
import type { MarkInfo } from './canvas/types'
import { writeComposerDraft } from './composer-draft'
import { markSpots } from './mark-spots'
import { drawPicture, estimatePicture as estimate } from './pictures'
import { dropSpelling, planTexts, replacePlanText } from './plan-text'
import {
  addMessage,
  addPart,
  agentMessage,
  edit,
  editImage,
  editMessage,
  editPart,
  editScene,
  editProgressItem,
  findPart,
} from './project-edit'
import { imageIdsOf, removeProjectRecord } from './storage'

/*
 * What the page can ask the engine to do. The engine runs outside React
 * (the agent and the pictures keep going when the user leaves the page)
 * and writes everything into stores/bear-draw-store.ts.
 */

export { onPictureFinished, type PictureFinished } from './pictures'

export type SendInput = {
  text: string
  refs: Attachment[]
  skillId?: string
  /** A 玩法 from the gallery: `text` is drawn as written. */
  presetId?: string
  presetTitle?: string
  /** The ratio picked for this message; left out when the planner chooses. */
  ratio?: Ratio
  /** The image model picked in the composer; left out for 自动. */
  imageModel?: string
}

function titleFrom(text: string): string {
  const flat = text.replaceAll(/\s+/g, ' ').trim()
  return flat.length > 16 ? `${flat.slice(0, 16)}…` : flat
}

/** Pictures being drawn again, per project (they keep the bear busy). */
const retrying = new Map<string, number>()

/** Bumped by stop(); work that started before a stop doesn't carry on. */
const stopEpoch = new Map<string, number>()
const epochOf = (projectId: string) => stopEpoch.get(projectId) ?? 0

/** A new project in this tab; `more` sets its id, canvas or kit note. */
export function createProject(
  title?: string,
  more: Partial<Pick<Project, 'id' | 'scene' | 'assetNote'>> = {}
): Project {
  const now = Date.now()
  const p: Project = {
    id: newId('p'),
    title: title ?? '',
    createdAt: now,
    updatedAt: now,
    cost: 0,
    messages: [],
    transcript: [],
    scene: { v: 2, background: null, items: [] },
    camera: null,
    ...more,
  }
  useBearDrawStore.getState().putProject(p)
  return p
}

/** True while the agent of this project thinks or draws (not while it waits for you). */
export function isBusy(projectId: string): boolean {
  if (activeRun(projectId)) return true
  if ((retrying.get(projectId) ?? 0) > 0) return true
  const p = findProject(projectId)
  return Boolean(
    p?.messages.some((m) => m.role === 'agent' && m.status === 'running')
  )
}

function clearLiveIfIdle(projectId: string) {
  const idle = !activeRun(projectId) && (retrying.get(projectId) ?? 0) === 0
  if (idle) {
    const p = findProject(projectId)
    const waiting = p?.messages.some(
      (m) => m.role === 'agent' && m.status === 'waiting'
    )
    setLive(projectId, waiting ? 'wait' : null)
  }
}

function newAgentMessage(projectId: string): AgentMessage {
  const m: AgentMessage = {
    id: newId('m'),
    role: 'agent',
    mode: 'agent',
    parts: [],
    status: 'running',
    startedAt: Date.now(),
    cost: 0,
  }
  addMessage(projectId, m)
  return m
}

/** The agent message waiting on a card, with that card. */
function waitingCard(p: Project | null) {
  const m = [...(p?.messages ?? [])].reverse().find((x) => x.role === 'agent')
  if (!m || m.role !== 'agent' || m.status !== 'waiting') return null
  const card = [...m.parts]
    .reverse()
    .find(
      (x) =>
        (x.type === 'questions' && !x.answers && !x.skipped) ||
        (x.type === 'plan' && x.state === 'pending')
    )
  return card ? { message: m, card } : null
}

function userMessageOf(input: SendInput): UserMessage {
  const store = useBearDrawStore.getState()
  const prefs = store.prefs
  return {
    id: newId('m'),
    role: 'user',
    at: Date.now(),
    mode: 'agent',
    text: input.text.trim(),
    refs: input.refs,
    skillId: input.skillId,
    presetId: input.presetId,
    presetTitle: input.presetTitle,
    // a 玩法 is drawn as written, without the brand kit
    brand: !input.presetId && prefs.brand && Boolean(store.brandKit),
    ...(input.ratio && input.ratio !== 'auto' ? { ratio: input.ratio } : {}),
    ...(input.imageModel ? { imageModel: input.imageModel } : {}),
  }
}

async function startAgentTurn(projectId: string, user: UserMessage) {
  const message = newAgentMessage(projectId)
  const store = useBearDrawStore.getState()
  const skill = user.skillId ? findSkill(user.skillId) : null
  const brand = user.brand ? (store.brandKit?.name ?? null) : null
  edit(projectId, (p) => ({
    ...p,
    transcript: [
      ...p.transcript,
      {
        role: 'user',
        content: userTurnText(user, { skill, brand }),
        ...(user.refs.length ? { images: user.refs.map((r) => r.id) } : {}),
      },
    ],
  }))
  if (brand) {
    addPart(projectId, message.id, {
      type: 'status',
      icon: 'brand',
      text: { key: 'Using the brand kit “{{name}}”', params: { name: brand } },
    })
  }
  // A skill picked with "/" is read up front, as if the planner had asked for it.
  if (skill) {
    setLive(projectId, 'skill')
    const callId = `pre_${message.id}`
    const epoch = epochOf(projectId)
    const content = await loadSkillForModel(projectId, message.id, skill.id)
    // Stopped while the skill was loading: no run exists yet to stop.
    if (epochOf(projectId) !== epoch) return
    edit(projectId, (p) => ({
      ...p,
      transcript: [
        ...p.transcript,
        {
          role: 'assistant',
          content: null,
          tool_calls: [
            {
              id: callId,
              type: 'function',
              function: {
                name: 'load_skill',
                arguments: JSON.stringify({ skill_id: skill.id }),
              },
            },
          ],
        },
        {
          role: 'tool',
          tool_call_id: callId,
          content: JSON.stringify(content),
        },
      ],
    }))
  }
  if (user.refs.length) {
    addPart(projectId, message.id, {
      type: 'status',
      icon: 'scan',
      text: {
        key: 'Looked at your {{count}} pictures',
        params: { count: user.refs.length },
      },
    })
  }
  await loop(newRun(projectId, message.id), presetPlan(user, message.id))
  clearLiveIfIdle(projectId)
}

/**
 * A 玩法 from the gallery: its prompt is ready-made, so the page writes the
 * one-picture plan itself, with the text as the user sent it and the
 * pictures that came with it. Other messages have no opening plan.
 */
function presetPlan(user: UserMessage, messageId: string): Opening | undefined {
  if (!user.presetId || !user.text) return undefined
  const title = (user.presetTitle || titleFrom(user.text)).slice(0, 40)
  const args: Opening['args'] = {
    title,
    items: [
      {
        label: title.slice(0, 16),
        prompt: user.text,
        ratio: user.ratio ?? 'auto',
        refs: user.refs.map((_, i) => i + 1),
        inputs: undefined,
      },
    ],
  }
  return {
    args,
    call: {
      id: `pre_plan_${messageId}`,
      type: 'function',
      function: { name: 'propose_plan', arguments: JSON.stringify(args) },
    },
  }
}

/**
 * Sends a message: the planner answers (it may ask a question card or show
 * a plan). A 玩法 from the gallery is drawn as written first, and the
 * planner takes over from the result. While a question card or a plan
 * waits, the text answers it instead.
 * Returns false (and tells the user) when the agent is still busy.
 */
export function send(projectId: string, input: SendInput): boolean {
  const p = findProject(projectId)
  if (!p) return false
  const user = userMessageOf(input)
  if (!p.title && user.text) {
    edit(projectId, (x) => ({
      ...x,
      title: titleFrom(user.text),
      autoTitle: true,
    }))
  }
  const waiting = waitingCard(p)
  if (waiting) {
    user.reply = true
    addMessage(projectId, user)
    const { message, card } = waiting
    let content: unknown
    if (card.type === 'questions') {
      editPart(projectId, card.id, 'questions', (x) => ({
        ...x,
        answers: [
          { q: x.items.map((i) => i.q).join(' / '), answer: user.text },
        ],
      }))
      content = {
        answers: [{ question: '(typed by the user)', answer: user.text }],
        ...(user.ratio ? { aspect_ratio: ratioRule(user.ratio) } : {}),
      }
    } else {
      setPlanState(projectId, card.id, 'changed')
      content = {
        status: 'not_drawn',
        user_says: user.text,
        ...(user.ratio ? { aspect_ratio: ratioRule(user.ratio) } : {}),
      }
    }
    finishTurn(projectId, message.id, 'done')
    // The rest of the turn shows under the user's words.
    const next = newAgentMessage(projectId)
    setLive(projectId, 'think')
    // Pictures sent with the answer reach the planner as a user turn.
    const after: ApiMessage[] = user.refs.length
      ? [
          {
            role: 'user',
            content: userTurnText(
              { ...user, text: '(These pictures came with my answer above.)' },
              {}
            ),
            images: user.refs.map((r) => r.id),
          },
        ]
      : []
    if (card.type === 'plan' || card.type === 'questions') {
      void resume(projectId, next.id, card.callId, content, after).then(() =>
        clearLiveIfIdle(projectId)
      )
    }
    return true
  }
  if (activeRun(projectId)) {
    toast(t('The agent is still working. Wait for it, or stop it first.'))
    return false
  }
  addMessage(projectId, user)
  setLive(projectId, 'think')
  void startAgentTurn(projectId, user)
  return true
}

/** Stops the agent: queued pictures are not sent (and not charged). */
export function stop(projectId: string, opts?: { quiet?: boolean }): void {
  stopEpoch.set(projectId, epochOf(projectId) + 1)
  stopRun(projectId)
  const p = findProject(projectId)
  if (!p) return
  // The planner's conversation must stay valid for the next message.
  closeOpenCalls(projectId, { status: 'stopped_by_user' })
  let queued = 0
  let drawing = 0
  for (const m of p.messages) {
    if (m.role !== 'agent') continue
    for (const part of m.parts) {
      if (part.type !== 'progress') continue
      for (const it of part.items) {
        if (it.status === 'drawing') drawing++
        if (it.status !== 'queued') continue
        queued++
        editProgressItem(projectId, part.id, it.id, { status: 'stopped' })
        editImage(projectId, it.nodeId, (n) => ({ ...n, status: 'stopped' }))
      }
    }
    if (m.status === 'running' || m.status === 'waiting') {
      for (const part of m.parts) {
        if (part.type === 'plan' && part.state === 'pending') {
          setPlanState(projectId, part.id, 'cancelled')
        }
        if (part.type === 'questions' && !part.answers) {
          editPart(projectId, part.id, 'questions', (x) => ({
            ...x,
            skipped: true,
          }))
        }
      }
      finishTurn(projectId, m.id, 'stopped')
    }
  }
  // Pictures already drawing finish on their own; the conversation is free.
  setLive(projectId, null)
  if (opts?.quiet) return
  toast(
    queued || drawing
      ? t(
          'Stopped. Pictures that had not started are not drawn and not charged; the ones already drawing will finish.'
        )
      : t('Stopped.')
  )
}

/** Answers a question card; 'skip' lets the agent go on with its own defaults. */
export function answer(
  projectId: string,
  partId: string,
  answers: QuestionAnswer[] | 'skip'
): void {
  const found = findPart(findProject(projectId), partId)
  if (!found || found.part.type !== 'questions') return
  if (found.part.answers || found.part.skipped) return
  const callId = found.part.callId
  editPart(projectId, partId, 'questions', (x) =>
    answers === 'skip' ? { ...x, skipped: true } : { ...x, answers }
  )
  const content =
    answers === 'skip'
      ? {
          skipped: true,
          hint: 'The user skipped the questions; use sensible defaults and say which ones.',
        }
      : { answers: answers.map((a) => ({ question: a.q, answer: a.answer })) }
  setLive(projectId, 'think')
  void resume(projectId, found.message.id, callId, content).then(() =>
    clearLiveIfIdle(projectId)
  )
}

/** A plan waiting for 开始画: start all ticked items, only the first one, or cancel. */
export function decide(
  projectId: string,
  partId: string,
  decision: 'start' | 'first' | 'cancel'
): void {
  const found = findPart(findProject(projectId), partId)
  if (!found || found.part.type !== 'plan' || found.part.state !== 'pending') {
    return
  }
  const messageId = found.message.id
  const callId = found.part.callId
  if (decision === 'cancel') {
    setPlanState(projectId, partId, 'cancelled')
    setToolResult(projectId, callId, { status: 'cancelled_by_user', drawn: 0 })
    finishTurn(projectId, messageId, 'done')
    clearLiveIfIdle(projectId)
    return
  }
  // What this press draws: everything ticked, or only the first of it.
  const firstOn = found.part.items.find((it) => it.on)
  const drawing: PlanItem[] =
    decision === 'first' && firstOn ? [firstOn] : found.part.items
  const now = findProject(projectId)
  const lost = now ? lostInput(now, { ...found.part, items: drawing }) : null
  if (lost) {
    setPlanState(projectId, partId, 'cancelled')
    setLive(projectId, 'think')
    void resume(projectId, messageId, callId, {
      status: 'not_drawn',
      error: lost,
    }).then(() => clearLiveIfIdle(projectId))
    return
  }
  // 只画第一张: the rest wait until the user has seen it.
  const held =
    decision === 'first'
      ? found.part.items
          .filter((it) => it.on)
          .slice(1)
          .map((it) => it.label)
      : []
  // The planner only knows the words it wrote: tell it what the user made of them.
  const changed = found.part.items
    .filter((it) => it.on && it.edited)
    .map((it) => ({ label: it.label, text: planTexts(it.prompt) }))
  if (decision === 'first') {
    let first = true
    editPart(projectId, partId, 'plan', (x) => ({
      ...x,
      items: x.items.map((it) => {
        const on = it.on && first
        if (it.on) first = false
        return { ...it, on }
      }),
    }))
  }
  setPlanState(projectId, partId, 'confirmed')
  editMessage(projectId, messageId, (m) => ({ ...m, status: 'running' }))
  setLive(projectId, 'draw')
  const epoch = epochOf(projectId)
  const plan = findPart(findProject(projectId), partId)?.part
  if (!plan || plan.type !== 'plan') return
  void drawPlan(projectId, messageId, plan).then((drawn) => {
    if (epochOf(projectId) !== epoch) {
      // Stopped while drawing: record what got drawn, don't ask the planner.
      setToolResult(projectId, callId, { status: 'stopped_by_user', ...drawn })
      refreshResult(projectId, messageId)
      clearLiveIfIdle(projectId)
      return
    }
    void resume(
      projectId,
      messageId,
      callId,
      {
        status: 'drawn',
        ...drawn,
        ...(held.length ? { preview_first: true, not_drawn: held } : {}),
        ...(changed.length ? { user_changed_text: changed } : {}),
      },
      drawnPictures(projectId, drawn)
    ).then(() => clearLiveIfIdle(projectId))
  })
}

/** Ticks or unticks one picture of a waiting plan. */
export function togglePlanItem(
  projectId: string,
  partId: string,
  itemId: string,
  on: boolean
): void {
  editPart(projectId, partId, 'plan', (x) =>
    x.state !== 'pending'
      ? x
      : {
          ...x,
          items: x.items.map((it) => (it.id === itemId ? { ...it, on } : it)),
        }
  )
}

/**
 * Changes one of the strings a planned picture will show, while the plan
 * waits. The advertising-law check runs again on the new words.
 */
export function editPlanText(
  projectId: string,
  partId: string,
  itemId: string,
  index: number,
  text: string
): void {
  editPart(projectId, partId, 'plan', (x) => {
    if (x.state !== 'pending') return x
    const items = x.items.map((it) =>
      it.id === itemId
        ? {
            ...it,
            prompt: replacePlanText(it.prompt, index, text),
            edited: true,
          }
        : it
    )
    if (items.every((it, i) => it.prompt === x.items[i].prompt)) return x
    return {
      ...x,
      items,
      adlawFixed: false,
      adlawUndo: undefined,
      adlaw: items.flatMap((it) =>
        findPromptAdLaw(it.prompt).map((m) => ({
          itemId: it.id,
          word: m.word,
          fix: m.fix,
          reason: m.reason,
        }))
      ),
    }
  })
}

/** Replaces the words the advertising law forbids in a waiting plan. */
export function fixAdLaw(projectId: string, partId: string): void {
  editPart(projectId, partId, 'plan', (x) => {
    const before: Record<string, string> = {}
    const items = x.items.map((it) => {
      const hits = x.adlaw.filter((h) => h.itemId === it.id)
      if (!hits.length) return it
      before[it.id] = it.prompt
      return { ...it, prompt: dropSpelling(applyAdLawFixes(it.prompt, hits)) }
    })
    return { ...x, adlawFixed: true, adlawUndo: before, items }
  })
}

/** 撤销 after 「全部替换」: the replaced prompts come back as they were. */
export function undoAdLaw(projectId: string, partId: string): void {
  editPart(projectId, partId, 'plan', (x) => {
    const before = x.adlawUndo
    if (!before) return x
    return {
      ...x,
      adlawFixed: false,
      adlawUndo: undefined,
      items: x.items.map((it) =>
        before[it.id] == null ? it : { ...it, prompt: before[it.id] }
      ),
    }
  })
}

/** Draws a failed or stopped picture again (same description, same place). */
export function retryPicture(projectId: string, nodeId: string): void {
  const p = findProject(projectId)
  if (!p) return
  for (const m of p.messages) {
    if (m.role !== 'agent') continue
    for (const part of m.parts) {
      if (part.type !== 'progress') continue
      const it = part.items.find((x) => x.nodeId === nodeId)
      if (!it?.job || it.status === 'done' || it.status === 'drawing') continue
      editProgressItem(projectId, part.id, it.id, {
        status: 'queued',
        error: undefined,
      })
      editImage(projectId, nodeId, (n) => ({ ...n, status: 'pending' }))
      refreshResult(projectId, m.id)
      setLive(projectId, 'draw')
      retrying.set(projectId, (retrying.get(projectId) ?? 0) + 1)
      void drawPicture(
        { projectId, messageId: m.id, partId: part.id, itemId: it.id, nodeId },
        it.job
      ).then(() => {
        retrying.set(projectId, Math.max(0, (retrying.get(projectId) ?? 1) - 1))
        refreshResult(projectId, m.id)
        clearLiveIfIdle(projectId)
      })
      return
    }
  }
}

/** The planner failed: ask it again from the same point. */
export function retryStep(projectId: string, messageId: string): void {
  const m = agentMessage(findProject(projectId), messageId)
  if (!m || m.status !== 'error' || activeRun(projectId)) return
  editMessage(projectId, messageId, (x) => ({
    ...x,
    status: 'running',
    endedAt: undefined,
    parts: x.parts.filter(
      (part) =>
        part.type !== 'error' &&
        part.type !== 'result' &&
        !(part.type === 'status' && part.icon === 'swap')
    ),
  }))
  setLive(projectId, 'think')
  const run = newRun(projectId, messageId)
  // Pictures of this turn are drawn already (the step that failed came
  // after them): a plan made now waits for the user, as it would have.
  run.drew = m.parts.some((part) => part.type === 'progress')
  void loop(run).then(() => clearLiveIfIdle(projectId))
}

/** Removes a picture from the canvas (its message keeps showing it). */
export function deletePicture(projectId: string, nodeId: string): void {
  editScene(projectId, (s) => deleteImage(s, nodeId))
}

export function renameProject(projectId: string, title: string): void {
  const clean = title.trim().slice(0, 40)
  if (!clean) return
  edit(projectId, (p) => ({ ...p, title: clean, autoTitle: false }))
}

/** Deletes a project and the pictures only it uses. */
export async function deleteProject(projectId: string): Promise<void> {
  const store = useBearDrawStore.getState()
  const p = findProject(projectId)
  if (!p) return
  stop(projectId, { quiet: true })
  store.removeProject(projectId)
  try {
    await removeProjectRecord(projectId)
  } catch {
    // The record is still stored and would come back on reload, so the
    // project and its pictures stay.
    if (!findProject(projectId)) useBearDrawStore.getState().putProject(p)
    toast.error(t('Delete failed'))
    return
  }
  writeComposerDraft(projectId, null)
  // Pictures copied from the classic page still belong to its conversations.
  if (p.migrated) return
  const keep = new Set<string>()
  for (const other of useBearDrawStore.getState().projects) {
    for (const id of imageIdsOf(other)) keep.add(id)
  }
  const logo = store.brandKit?.logo?.id
  if (logo) keep.add(logo)
  const drop = [...imageIdsOf(p)].filter((id) => !keep.has(id))
  revokeImageUrls(drop)
  await deleteImages(drop).catch(() => undefined)
}

/**
 * Stored pictures as new pictures of `scene`, in its 「你的图」 frame (made
 * when there is none): the new scene and the pictures placed, in order.
 */
export function placeUploads(
  scene: Scene,
  stored: readonly Attachment[]
): { scene: Scene; placed: NewImage[] } {
  const placed = stored.map((a): NewImage => ({
    id: newId('n'),
    status: 'ready',
    img: { id: a.id, w: a.w, h: a.h },
    natural: { w: a.w, h: a.h },
    label: (a.name ?? t('Picture')).replace(/\.\w+$/, '').slice(0, 14),
    meta: { upload: true },
  }))
  if (!placed.length) return { scene, placed }
  const uploads = frames(scene).find((f) => f.platform === '__uploads')
  if (uploads) {
    return { scene: appendImages(scene, uploads.id, placed), placed }
  }
  const frame = {
    id: newId('g'),
    title: t('Your pictures'),
    subtitle: t('References and product photos'),
    platform: '__uploads',
  }
  return { scene: addFrame(scene, frame, placed), placed }
}

/**
 * Puts uploaded pictures on the canvas, in the 「你的图」 frame; returns how
 * many were placed (files of other types are skipped).
 */
export async function uploadToCanvas(
  projectId: string,
  files: File[]
): Promise<number> {
  const stored = await storeFiles(files)
  if (!stored.length) return 0
  editScene(projectId, (s) => placeUploads(s, stored).scene)
  return stored.length
}

/**
 * Stores pictures the user attaches in the composer (upload, paste, drop)
 * and returns them as attachments. Throws when a file can't be read.
 */
export function storeAttachments(files: File[]): Promise<Attachment[]> {
  return storeFiles(files)
}

/** A canvas picture marked with red circles, stored as an attachment. */
export async function storeMarked(
  projectId: string,
  nodeId: string,
  png: Blob,
  marks: MarkInfo[] = []
): Promise<Attachment | null> {
  const p = findProject(projectId)
  const node = p && image(p.scene, nodeId)
  if (!node) return null
  const stored = await storePicture(png).catch(() => null)
  if (!stored) return null
  const spots = markSpots(marks, node.natural.w, node.natural.h)
  return {
    ...stored,
    nodeId,
    label: node.label,
    marked: true,
    ...(spots.length ? { spots } : {}),
  }
}

/** Rough USD for one picture before it is drawn (model, edit or not). */
export function estimatePicture(
  model: string,
  opts: { edit: boolean; refs: number; transparent: boolean }
): number | null {
  return estimate(model, opts)
}

export type { Part }
