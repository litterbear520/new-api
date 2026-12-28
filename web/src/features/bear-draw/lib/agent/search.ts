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
import { v5 as uuidv5 } from 'uuid'

import { classifyError } from '@/features/draw/api'
import { getDrawKey } from '@/features/draw/lib/draw-key'
import { findProject } from '@/stores/bear-draw-store'

import {
  BRAIN_FALLBACKS,
  MAX_SEARCHES,
  SEARCH_ENDPOINT_TYPE,
  SEARCH_USD,
} from '../../constants'
import type { Part, Phrase, Project, SourceLink } from '../../types'
import { picturesEnv, refreshBalance } from '../pictures'
import {
  addCost,
  addPart,
  agentMessage,
  editMessage,
  editPart,
} from '../project-edit'
import type { SearchCommands } from './tools'

/*
 * search_web, run the way Codex runs web.run (codex-rs/ext/web-search): the
 * call's arguments go out as the `commands` of one POST /v1/alpha/search,
 * with the end of the conversation as `input`. The reply's `output` text is
 * the tool result; its `results` are the pages listed under the status
 * line and never reach the planner. The console session cannot call /v1,
 * so the request carries the page's own token (draw-key.ts), which is given
 * the model the search is billed to. The gateway bills every answered
 * search as one tool call (SEARCH_USD) and an unanswered one not at all.
 */

export const SEARCH_ENDPOINT = '/v1/alpha/search'

/** Codex's default: answers come from the search index, no live fetches. */
const SETTINGS = { allowed_callers: ['direct'], external_web_access: false }
/** Tokens one search may answer with. */
const OUTPUT_TOKENS = 3000
/** The most of an answer the planner gets, whatever the server sent. */
const OUTPUT_CHARS = 16_000
/** The most of a failure's reason the planner gets. */
const ERROR_CHARS = 500
/** The search answers in seconds; past this it counts as failed. */
const TIMEOUT_MS = 60_000
/** Pages listed under one status line. */
const MAX_LINKS = 12
/** What of the assistant's words goes out with a search (Codex: 1k tokens). */
const SAID_CHARS = 2000
/** The most of one user message that goes out with a search. */
const ASKED_CHARS = 4000

/** How long an account the gateway turned down is not offered the tool. */
const TURNED_DOWN_MS = 10 * 60_000

const UNAVAILABLE =
  'Web search is not available right now. Do not call search_web again in this turn. Tell the user so in one sentence, then go on with what you know, or ask them to paste the material.'

type StatusPart = Extract<Part, { type: 'status' }>

/**
 * Accounts the gateway turned down, and until when they are not offered the
 * tool. A group with no channel that serves the search endpoint (a
 * dedicated group) is turned down every time, which the pricing rows do not
 * show. A group that has one gets the same answer when that channel fails:
 * the gateway tries the group's next channel, which cannot search. The
 * page cannot tell the two apart, so it asks once more before it believes
 * the answer (runSearch) and believes it for TURNED_DOWN_MS only.
 */
const turnedDown = new Map<number, number>()

function isTurnedDown(uid: number): boolean {
  const until = turnedDown.get(uid)
  if (until === undefined) return false
  if (Date.now() < until) return true
  turnedDown.delete(uid)
  return false
}

/** The namespace of the search session ids (name-based UUIDs, RFC 9562). */
const SESSIONS = '6b96d419-c4a3-416f-9418-1669c316744c'

/**
 * The id a project's searches go out under: what Codex sends as its session
 * id, one for a whole conversation. A reference id in an answer
 * (turn0search0) opens only under the id its search went out under, and
 * the planner keeps those answers across reloads. So the id is made from
 * the account and the project: the same on every visit and in every tab.
 */
export function searchSessionId(uid: number, projectId: string): string {
  return uuidv5(`${uid}:${projectId}`, SESSIONS)
}

/** Tests start from an account that was never turned down. */
export function forgetSearchState() {
  turnedDown.clear()
}

/**
 * The model a search is billed to, null when this account cannot search:
 * the planner's own model when its pricing row lists the search endpoint,
 * else the first chat model of the account that does.
 */
export function searchModelFor(
  planner: string,
  chatModels: string[]
): string | null {
  const env = picturesEnv()
  if (!env || isTurnedDown(env.uid)) return null
  const can = (m: string) =>
    env.prices
      .get(m)
      ?.supported_endpoint_types?.includes(SEARCH_ENDPOINT_TYPE) ?? false
  if (can(planner)) return planner
  const mine = [...BRAIN_FALLBACKS, ...chatModels].filter((m) =>
    chatModels.includes(m)
  )
  return mine.find(can) ?? null
}

/* ---------- the request ---------- */

type InputItem = {
  type: 'message'
  role: 'user' | 'assistant'
  content: Array<{ type: 'input_text' | 'output_text'; text: string }>
}

/**
 * The end of the conversation, as Codex sends it with a search: the user
 * message before this one, what the assistant wrote since, and this user
 * message. Text only.
 */
export function recentInput(p: Project): InputItem[] {
  const said: Array<{ role: 'user' | 'assistant'; text: string }> = []
  for (const m of p.messages) {
    if (m.role === 'user') {
      const text = m.text.trim().slice(0, ASKED_CHARS)
      if (text) said.push({ role: 'user', text })
      continue
    }
    const text = m.parts
      .flatMap((x) =>
        x.type === 'text' && x.text.trim() ? [x.text.trim()] : []
      )
      .join('\n\n')
    if (text) said.push({ role: 'assistant', text })
  }
  const asked = said.flatMap((m, i) => (m.role === 'user' ? [i] : []))
  const tail = said.slice(asked.at(-2) ?? 0)
  // The newest words of the assistant are kept when they don't all fit.
  let left = SAID_CHARS
  for (let i = tail.length - 1; i >= 0; i--) {
    const m = tail[i]
    if (m.role !== 'assistant') continue
    m.text = m.text.slice(Math.max(0, m.text.length - left))
    left -= m.text.length
  }
  return tail
    .filter((m) => m.text)
    .map((m) => ({
      type: 'message',
      role: m.role,
      content: [
        {
          type: m.role === 'user' ? 'input_text' : 'output_text',
          text: m.text,
        },
      ],
    }))
}

type SearchKind = 'unavailable' | 'auth' | 'balance' | 'busy' | 'other'

export class SearchError extends Error {
  constructor(
    public kind: SearchKind,
    message: string,
    /** The gateway answered 2xx, so the search was billed. */
    public billed = false
  ) {
    super(message)
  }
}

type SearchReply = {
  output?: unknown
  results?: unknown
  error?: { message?: unknown; code?: unknown }
}

function failureKind(
  status: number,
  message: string,
  code: string
): SearchKind {
  // No channel of the account's group serves the endpoint, or none has the
  // model: the gateway's two answers for a group without a search channel.
  if (
    code === 'model_not_found' ||
    message.includes(`does not support ${SEARCH_ENDPOINT}`)
  ) {
    return 'unavailable'
  }
  const kind = classifyError(status, message, code)
  return kind === 'auth' || kind === 'balance' || kind === 'busy'
    ? kind
    : 'other'
}

/**
 * Markdown pictures become plain links. The planner's words can repeat
 * text from a web search, and a picture loads its address the moment it
 * shows: a page could have the reply send something out that way. The
 * page's own pictures are on the canvas, never in the text.
 */
export function withoutPictures(text: string): string {
  // every "!" before the bracket: "!![" would leave a picture behind
  return text.replaceAll(/!+(?=\[)/g, '')
}

/**
 * The pages of a reply's `results`: http(s) links, each page once. The
 * results list a long document once per place in it (file.pdf#page=7,
 * file.pdf#page=8); the first stays.
 */
export function sourceLinks(results: unknown): SourceLink[] {
  const links: SourceLink[] = []
  for (const r of Array.isArray(results) ? results : []) {
    if (!r || typeof r !== 'object') continue
    const { url, title } = r as { url?: unknown; title?: unknown }
    if (typeof url !== 'string') continue
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      continue
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue
    const page = parsed.href.split('#')[0]
    if (links.some((l) => l.url.split('#')[0] === page)) continue
    const name = typeof title === 'string' ? title.trim().slice(0, 120) : ''
    links.push({ title: name || parsed.hostname, url: parsed.href })
    if (links.length >= MAX_LINKS) break
  }
  return links
}

/** `work`, or an AbortError as soon as `signal` stops it. */
function orStopped<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  let stop: () => void = () => undefined
  const stopped = new Promise<never>((_resolve, reject) => {
    stop = () => reject(new DOMException('Aborted', 'AbortError'))
    if (signal.aborted) stop()
    else signal.addEventListener('abort', stop, { once: true })
  })
  return Promise.race([work, stopped]).finally(() =>
    signal.removeEventListener('abort', stop)
  )
}

async function post(
  key: string,
  body: unknown,
  signal: AbortSignal
): Promise<{ output: string; links: SourceLink[] }> {
  let res: Response
  try {
    res = await fetch(SEARCH_ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      // the token, not the console session (see draw/api.ts)
      credentials: 'omit',
      signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error
    }
    throw new SearchError('busy', 'Network error')
  }
  let reply: SearchReply = {}
  try {
    reply = (await res.json()) as SearchReply
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error
    }
    // An HTML error page (a proxy timeout) is classified by its status.
  }
  if (!res.ok) {
    const message =
      typeof reply.error?.message === 'string' && reply.error.message
        ? reply.error.message
        : res.statusText || `HTTP ${res.status}`
    const code = typeof reply.error?.code === 'string' ? reply.error.code : ''
    throw new SearchError(failureKind(res.status, message, code), message)
  }
  if (typeof reply.output !== 'string' || !reply.output.trim()) {
    throw new SearchError('other', 'The search returned no text', true)
  }
  return { output: reply.output, links: sourceLinks(reply.results) }
}

/* ---------- the status line ---------- */

const short = (s: string) => (s.length > 40 ? `${s.slice(0, 40)}…` : s)

function siteOf(ref: string): string | null {
  try {
    const url = new URL(ref)
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.hostname
      : null
  } catch {
    return null
  }
}

/** What the line says while the search runs, and once it has answered. */
export function searchWords(c: SearchCommands): {
  doing: Phrase
  done: Phrase
} {
  const queries = c.search_query ?? []
  if (queries.length > 1) {
    const params = { query: short(queries[0].q), n: queries.length - 1 }
    return {
      doing: {
        key: 'Searching the web for “{{query}}” and {{n}} more…',
        params,
      },
      done: {
        key: 'Searched the web for “{{query}}” and {{n}} more',
        params,
      },
    }
  }
  if (queries.length === 1) {
    const params = { query: short(queries[0].q) }
    return {
      doing: { key: 'Searching the web for “{{query}}”…', params },
      done: { key: 'Searched the web for “{{query}}”', params },
    }
  }
  const ref = c.open?.[0]?.ref_id ?? c.find?.[0]?.ref_id ?? ''
  const site = siteOf(ref)
  if (site) {
    return {
      doing: { key: 'Reading {{site}}…', params: { site } },
      done: { key: 'Read {{site}}', params: { site } },
    }
  }
  return {
    doing: { key: 'Reading a page from the search…' },
    done: { key: 'Read a page from the search' },
  }
}

/** Searches this agent message has run: each left a globe line. */
function searchesIn(projectId: string, messageId: string): number {
  const m = agentMessage(findProject(projectId), messageId)
  return (m?.parts ?? []).filter(
    (x) => x.type === 'status' && x.icon === 'globe'
  ).length
}

/** USD this agent message has spent on searches. */
export function searchSpend(projectId: string, messageId: string): number {
  const ratio = picturesEnv()?.groupRatio ?? 1
  return searchesIn(projectId, messageId) * SEARCH_USD * ratio
}

/* ---------- the tool ---------- */

export type SearchRun = {
  projectId: string
  messageId: string
  /** Stops the search with the turn. */
  signal: AbortSignal
}

/**
 * Runs one search_web call and returns the tool result. `model` is the one
 * searchModelFor gave for this step; null when the planner called a tool it
 * was not offered.
 */
export async function runSearch(
  run: SearchRun,
  model: string | null,
  commands: SearchCommands
): Promise<unknown> {
  const env = picturesEnv()
  if (!env || !model) return { error: UNAVAILABLE }
  if (searchesIn(run.projectId, run.messageId) >= MAX_SEARCHES) {
    return {
      error: `This turn has run ${MAX_SEARCHES} searches, the most one turn may run. Go on with what they found, and tell the user what is still open.`,
    }
  }
  const p = findProject(run.projectId)
  const words = searchWords(commands)
  const line = addPart<StatusPart>(run.projectId, run.messageId, {
    type: 'status',
    icon: 'globe',
    text: words.doing,
    live: true,
  })
  const settle = (patch: Partial<StatusPart>) =>
    editPart(run.projectId, line.id, 'status', (x) => ({
      ...x,
      live: false,
      ...patch,
    }))
  const body = {
    id: searchSessionId(env.uid, run.projectId),
    model,
    input: p ? recentInput(p) : [],
    commands,
    settings: SETTINGS,
    max_output_tokens: OUTPUT_TOKENS,
  }
  // One clock for the key and the request, both tries; the turn's stop
  // ends them too.
  const ctrl = new AbortController()
  let timedOut = false
  const stop = () => ctrl.abort()
  run.signal.addEventListener('abort', stop, { once: true })
  if (run.signal.aborted) ctrl.abort()
  const timer = setTimeout(() => {
    timedOut = true
    ctrl.abort()
  }, TIMEOUT_MS)
  const send = async (fresh = false) => {
    const key = await orStopped(
      getDrawKey(env.uid, env.imageModels, model, fresh),
      ctrl.signal
    )
    return post(key, body, ctrl.signal)
  }
  const billed = () => {
    addCost(run.projectId, run.messageId, SEARCH_USD * env.groupRatio)
    void refreshBalance()
  }
  try {
    let found: { output: string; links: SourceLink[] }
    try {
      found = await send()
    } catch (error) {
      if (!(error instanceof SearchError)) throw error
      if (error.kind === 'auth') {
        // A token that was deleted, or edited to leave the model out: once
        // more with the token looked up again.
        found = await send(true)
      } else if (error.kind === 'unavailable') {
        // Maybe the search channel failed and the gateway's retry landed
        // on one that cannot search (see turnedDown): once more.
        found = await send()
      } else {
        throw error
      }
    }
    billed()
    settle({
      text: words.done,
      ...(found.links.length ? { links: found.links } : {}),
    })
    const output =
      found.output.length > OUTPUT_CHARS
        ? `${found.output.slice(0, OUTPUT_CHARS)}… [truncated]`
        : found.output
    return { status: 'ok', output }
  } catch (error) {
    const aborted = error instanceof DOMException && error.name === 'AbortError'
    if (aborted && !timedOut) {
      // stopped with the turn: the line goes, like the thinking line
      editMessage(run.projectId, run.messageId, (m) => ({
        ...m,
        parts: m.parts.filter((x) => x.id !== line.id),
      }))
      return { status: 'interrupted' }
    }
    // An answered search stays a globe line: it is billed, so it counts.
    const answered = error instanceof SearchError && error.billed
    if (answered) billed()
    if (error instanceof SearchError && error.kind === 'unavailable') {
      turnedDown.set(env.uid, Date.now() + TURNED_DOWN_MS)
      settle({
        icon: 'info',
        text: { key: 'Web search is not available right now' },
      })
      return { error: UNAVAILABLE }
    }
    settle({
      icon: answered ? 'globe' : 'info',
      text: { key: 'The web search did not work' },
    })
    let reason = 'The search failed'
    if (timedOut) reason = 'The search timed out'
    else if (error instanceof Error && error.message) reason = error.message
    return {
      error: `The search failed: ${reason.slice(0, ERROR_CHARS)}. Tell the user it failed, then go on with what you know, or ask them to paste the material.`,
    }
  } finally {
    clearTimeout(timer)
    run.signal.removeEventListener('abort', stop)
  }
}
