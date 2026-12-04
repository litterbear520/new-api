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
  busyHere,
  findProject,
  type HomeToolId,
  newId,
  useBearDrawStore,
} from '@/stores/bear-draw-store'

import { MAX_REFS, STORAGE_KEYS } from '../constants'
import { persistNewProject } from '../hooks/use-persistence'
import type { Attachment, Project, Scene } from '../types'
import { ownRefs } from './assets/start'
import {
  type ComposerDraft,
  readComposerDraft,
  writeComposerDraft,
} from './composer-draft'
import { createProject, placeUploads } from './engine'
import { writeImageModelPick } from './image-model'
import { edit } from './project-edit'

/*
 * The one way a page starts something to make (试用此技能, a skill's
 * starter line, 开始制作, a home tool): a project with the pictures on its
 * canvas and the message waiting in its box, unsent. Loaded only by the
 * pages that call it, never with the home page.
 */

export type StartInput = {
  /** The project's title: the skill's, the idea's or the tool's name. */
  title: string
  /** The message left in the project's box; its pictures are `pictures`. */
  draft: Omit<ComposerDraft, 'v' | 'refs'>
  /**
   * Its pictures: put in the canvas's 「你的图」 frame and attached to the
   * message as those canvas pictures. Files of 我的素材 are copied in.
   */
  pictures: Attachment[]
  /** A home tool: it opens on the first picture, which stays out of the box. */
  tool?: HomeToolId
}

const emptyScene = (): Scene => ({ v: 2, background: null, items: [] })

/** Nothing written in the box: at most a skill, 玩法 or ratio left there. */
const nothingWritten = (d: ComposerDraft | null) =>
  !d || (d.text.trim() === '' && d.refs.length === 0)

/**
 * The projects this tab started (sessionStorage): only its own are used
 * again. The projects are shared by every tab, but what is written in
 * another tab's box is not seen here.
 */
function startedHere(): string[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEYS.started)
    const ids: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(ids)
      ? ids.filter((x): x is string => typeof x === 'string')
      : []
  } catch {
    return []
  }
}

function keepStarted(id: string) {
  // the ones deleted since are let go
  const ids = startedHere().filter((x) => x !== id && findProject(x))
  try {
    sessionStorage.setItem(STORAGE_KEYS.started, JSON.stringify([...ids, id]))
  } catch {
    // not kept: the next start makes a project of its own
  }
}

/**
 * A project this tab started that nothing has happened in since (started
 * and left, 试用 pressed again): it is used again instead of making another.
 */
function isBlank(p: Project): boolean {
  return (
    startedHere().includes(p.id) &&
    p.messages.length === 0 &&
    p.scene.items.length === 0 &&
    p.scene.background === null &&
    !p.assetNote &&
    nothingWritten(readComposerDraft(p.id)) &&
    !busyHere(p.id)
  )
}

const blankProject = (): Project | null =>
  useBearDrawStore.getState().projects.find(isBlank) ?? null

/**
 * Makes the project (or takes a blank one, opened as a new one would be:
 * chat only, its box holding this start's message and nothing left from
 * before) and returns its id for the caller to open. Null, with a toast,
 * when the pictures could not be copied in (full storage), or when a
 * tool's picture is gone; then no project is made or changed.
 */
export async function startProject(input: StartInput): Promise<string | null> {
  let id = blankProject()?.id ?? newId('p')
  let pictures = await ownRefs(input.pictures, id)
  // used meanwhile (written in, a message sent): a project of its own
  const taken = (x: string) => {
    const p = findProject(x)
    return p != null && !isBlank(p)
  }
  if (pictures && taken(id)) {
    id = newId('p')
    pictures = await ownRefs(input.pictures, id)
  }
  if (!pictures) return null
  if (input.tool && pictures.length === 0) return null
  const { scene, placed } = placeUploads(emptyScene(), pictures)
  if (findProject(id)) {
    edit(id, (p) => ({
      ...p,
      title: input.title,
      scene,
      camera: null,
      layout: 'chat',
    }))
    // opened as a new one: 自动, as the window priced it
    writeImageModelPick(id, null)
  } else createProject(input.title, { id, scene })
  keepStarted(id)
  const refs = input.tool
    ? []
    : placed.slice(0, MAX_REFS).map((n, i) => ({
        ...pictures[i],
        nodeId: n.id,
        label: n.label,
      }))
  writeComposerDraft(id, { v: 1, ...input.draft, refs })
  if (input.tool) {
    const [first] = placed
    const { setArrival } = useBearDrawStore.getState()
    setArrival({ projectId: id, nodeId: first.id, tool: input.tool })
  }
  await persistNewProject(id)
  return id
}
