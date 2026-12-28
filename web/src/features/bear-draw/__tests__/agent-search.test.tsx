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
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { t } from 'i18next'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { getDrawKey } from '@/features/draw/lib/draw-key'
import type { PricingModel } from '@/features/pricing/types'
import { getSelf } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'
import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import { PHASE_ACT, statusLabel } from '../components/bear/bear-work'
import { StatusPart } from '../components/parts/status-part'
import {
  MAX_SEARCH_QUERIES,
  MAX_SEARCHES,
  SEARCH_ENDPOINT_TYPE,
  SEARCH_USD,
} from '../constants'
import { drawPlan, needsConfirm, type PlanPart } from '../lib/agent/plan'
import { buildSystemPrompt } from '../lib/agent/prompt'
import { loop, newRun, setAgentModels, stopRun } from '../lib/agent/run'
import {
  forgetSearchState,
  recentInput,
  runSearch,
  SEARCH_ENDPOINT,
  searchModelFor,
  searchSessionId,
  searchSpend,
  searchWords,
  sourceLinks,
  withoutPictures,
} from '../lib/agent/search'
import { streamStep } from '../lib/agent/stream'
import {
  MAX_SEARCH_PAGES,
  parseCall,
  plannerTools,
  SEARCH_TOOL,
  TOOLS,
} from '../lib/agent/tools'
import { setPicturesEnv, type PicturesEnv } from '../lib/pictures'
import type { ApiToolCall, Message, Part, PlanItem, Project } from '../types'

/*
 * 联网搜索: the planner's search_web tool, run the way Codex runs web.run.
 * The browser posts the call to /v1/alpha/search with the page's token,
 * hands the answer's text to the planner and lists its pages under a
 * status line. Every answered search costs SEARCH_USD. An answer that says
 * the group cannot search is asked for once more, then believed for ten
 * minutes: the line says search is not available and the tool is not
 * offered.
 */

vi.mock('../lib/agent/stream', async (original) => ({
  ...(await original<typeof import('../lib/agent/stream')>()),
  streamStep: vi.fn(),
}))
vi.mock('../lib/agent/plan', async (original) => ({
  ...(await original<typeof import('../lib/agent/plan')>()),
  drawPlan: vi.fn(),
}))
vi.mock('@/features/draw/lib/draw-key', async (original) => ({
  ...(await original<typeof import('@/features/draw/lib/draw-key')>()),
  getDrawKey: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({
  ...(await original<typeof import('@/lib/api')>()),
  getSelf: vi.fn(),
}))

const LUNA = 'gpt-6-luna'
const ASTRA = 'gpt-6.3-astra'
const FLASH = 'gemini-3-flash'
const PID = 'search-test'

const row = (model: string, search: boolean): PricingModel =>
  ({
    id: 1,
    model_name: model,
    quota_type: 0,
    model_ratio: 1,
    completion_ratio: 1,
    enable_groups: ['default'],
    supported_endpoint_types: search
      ? ['openai', SEARCH_ENDPOINT_TYPE]
      : ['openai'],
  }) as PricingModel

/** An account in a group where the search channel serves LUNA and ASTRA. */
const env = (over: Partial<PicturesEnv> = {}): PicturesEnv => ({
  uid: 1,
  imageModels: ['gpt-image-2.6-sunburst'],
  prices: new Map([
    [LUNA, row(LUNA, true)],
    [ASTRA, row(ASTRA, true)],
    [FLASH, row(FLASH, false)],
  ]),
  groupRatio: 1,
  ...over,
})

function project(messages?: Message[]): Project {
  return {
    id: PID,
    title: PID,
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages: messages ?? [
      {
        id: 'u1',
        role: 'user',
        at: 1,
        mode: 'agent',
        text: 'a poster for the 2027 Lantern Festival',
        refs: [],
      },
      {
        id: 'agent',
        role: 'agent',
        mode: 'agent',
        status: 'running',
        startedAt: 1,
        cost: 0,
        parts: [],
      },
    ],
    transcript: [
      { role: 'user', content: 'a poster for the 2027 Lantern Festival' },
    ],
    scene: { v: 2, background: null, items: [] },
  }
}

const agent = () => {
  const m = findProject(PID)?.messages.find((x) => x.id === 'agent')
  if (m?.role !== 'agent') throw new Error('no agent message')
  return m
}
const statusLines = () =>
  agent().parts.filter(
    (x): x is Extract<Part, { type: 'status' }> => x.type === 'status'
  )

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

const FOUND = {
  output: 'The Lantern Festival falls on 2027-02-20. [wordlim 40]',
  results: [
    {
      type: 'text_result',
      ref_id: 'turn0search0',
      url: 'https://example.com/lantern',
      title: 'Lantern Festival 2027',
      snippet: 'Saturday, 20 February 2027',
    },
    {
      type: 'text_result',
      ref_id: 'turn0search1',
      url: 'https://calendar.example.org/2027',
    },
  ],
}

const gatewayError = (message: string, code: string) => ({
  error: { message, type: 'new_api_error', code },
})
/** What the gateway answers in a group whose channels cannot search. */
const NO_SEARCH_CHANNEL = () =>
  json(
    500,
    gatewayError(
      'channel does not support /v1/alpha/search (request id: x)',
      'invalid_request'
    )
  )

const fetchMock = vi.fn<typeof fetch>()
/** A request that never answers: it ends when its signal stops it. */
const untilStopped: typeof fetch = (_url, init) =>
  new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () =>
      reject(new DOMException('aborted', 'AbortError'))
    )
  })
const sentBody = (call = 0) =>
  JSON.parse(String(fetchMock.mock.calls[call][1]?.body)) as Record<
    string,
    unknown
  >

const search = (
  commands: Parameters<typeof runSearch>[2] = {
    search_query: [{ q: 'Lantern Festival 2027 date' }],
  },
  model: string | null = LUNA,
  signal = new AbortController().signal
) => runSearch({ projectId: PID, messageId: 'agent', signal }, model, commands)

beforeEach(() => {
  localStorage.clear()
  forgetSearchState()
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.mocked(getDrawKey).mockReset()
  vi.mocked(getDrawKey).mockResolvedValue('sk-fixture')
  vi.mocked(getSelf).mockReset()
  vi.mocked(getSelf).mockResolvedValue({ success: false } as never)
  useAuthStore.getState().auth.setBundle({
    user: { id: 1, username: 'fixture-user-1', role: 1 },
    access_token: 'fixture-access-1',
    token_type: 'Bearer',
    access_expires_at: Math.floor(Date.now() / 1000) + 3600,
    session: {
      sid: 'fixture-session-1',
      current: true,
      login_method: 'password',
      ip: '',
      user_agent: '',
      created_at: 1,
      last_active_at: 1,
      expires_at: 9999999999,
    },
  })
  setPicturesEnv(env())
  setAgentModels([ASTRA, LUNA, FLASH])
  useBearDrawStore.setState({ live: {}, mySkills: [] })
  useBearDrawStore.getState().setPrefs({ brain: LUNA, auto: false })
  useBearDrawStore.getState().init(1, [project()])
})

afterEach(() => {
  stopRun(PID)
  useBearDrawStore.setState({
    uid: null,
    loaded: false,
    projects: [],
    live: {},
  })
  vi.mocked(streamStep).mockReset()
  vi.mocked(drawPlan).mockReset()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  useAuthStore.getState().auth.reset()
})

describe('the search_web tool the planner is given', () => {
  test('is offered only to an account that can search', () => {
    expect(plannerTools(false)).toBe(TOOLS)
    expect(TOOLS.map((x) => x.function.name)).not.toContain('search_web')
    expect(plannerTools(true).map((x) => x.function.name)).toEqual([
      ...TOOLS.map((x) => x.function.name),
      'search_web',
    ])
  })

  test("takes web.run's search, open, find and answer length, and nothing else", () => {
    const p = SEARCH_TOOL.function.parameters.properties
    expect(Object.keys(p)).toEqual([
      'search_query',
      'open',
      'find',
      'response_length',
    ])
    expect(p.search_query.maxItems).toBe(MAX_SEARCH_QUERIES)
    expect(Object.keys(p.search_query.items.properties)).toEqual([
      'q',
      'recency',
      'domains',
    ])
    expect(p.response_length.enum).toEqual(['short', 'medium', 'long'])
  })

  test("keeps Codex's rules on when to search, citing and quoting", () => {
    const text = SEARCH_TOOL.function.description
    for (const line of [
      'Explicit user requests to browse or not browse must be obeyed and take precedence over all conditional browsing guidance.',
      'Do not browse when a request can be completed without external information—for example, creative writing, rewriting or translating supplied material, simple arithmetic, or casual conversation.',
      'Cite sources in the final response using Markdown links:',
      'You may not quote more than 25 words verbatim from any single non-lyrical source, unless the source is reddit.',
      'Batch independent commands and queries in one call.',
    ]) {
      expect(text).toContain(line)
    }
    // the tool has another name here, and this page is all pictures
    expect(text).not.toContain('web.run')
    expect(text).not.toContain('visual assets')
    expect(text).toContain('those reference IDs only in calls to `search_web`')
  })
})

describe('reading a search_web call', () => {
  const read = (args: unknown) => parseCall('search_web', JSON.stringify(args))

  test("keeps the commands under web.run's names", () => {
    expect(
      read({
        search_query: [
          { q: ' Lantern Festival 2027 ', recency: 30, domains: ['gov.cn'] },
          { q: 'lantern riddles' },
        ],
        open: [{ ref_id: 'turn0search0', lineno: 12 }],
        find: [{ ref_id: 'https://example.com/a', pattern: 'February' }],
        response_length: 'medium',
      })
    ).toEqual({
      name: 'search_web',
      args: {
        search_query: [
          { q: 'Lantern Festival 2027', recency: 30, domains: ['gov.cn'] },
          { q: 'lantern riddles' },
        ],
        open: [{ ref_id: 'turn0search0', lineno: 12 }],
        find: [{ ref_id: 'https://example.com/a', pattern: 'February' }],
        response_length: 'medium',
      },
    })
  })

  test('forgives a bare string, one object for a list and odd values', () => {
    expect(
      read({
        search_query: 'tea packaging trends',
        open: { ref_id: 'https://example.com/tea' },
        response_length: 'huge',
      })
    ).toEqual({
      name: 'search_web',
      args: {
        search_query: [{ q: 'tea packaging trends' }],
        open: [{ ref_id: 'https://example.com/tea' }],
      },
    })
    expect(
      read({ search_query: [{ q: 'a', recency: 'soon', domains: 'x.com' }] })
    ).toEqual({
      name: 'search_web',
      args: { search_query: [{ q: 'a', domains: ['x.com'] }] },
    })
  })

  test('sends on only the commands this page offers', () => {
    const got = read({
      search_query: [{ q: 'a' }],
      image_query: [{ q: 'waterfalls' }],
      click: [{ ref_id: 'turn0fetch3', id: 17 }],
      screenshot: [{ ref_id: 'turn1view0', pageno: 0 }],
    })
    expect(got).toEqual({
      name: 'search_web',
      args: { search_query: [{ q: 'a' }] },
    })
  })

  test('turns down a call with nothing to do or with too much', () => {
    expect(read({})).toMatchObject({ name: 'unknown' })
    expect(read({ search_query: [{ q: '  ' }] })).toMatchObject({
      name: 'unknown',
    })
    const many = Array.from({ length: MAX_SEARCH_QUERIES + 1 }, (_, i) => ({
      q: `q${i}`,
    }))
    expect(read({ search_query: many })).toEqual({
      name: 'unknown',
      error: `search_web takes at most ${MAX_SEARCH_QUERIES} queries per call.`,
    })
    const pages = Array.from({ length: MAX_SEARCH_PAGES + 1 }, (_, i) => ({
      ref_id: `turn0search${i}`,
    }))
    expect(read({ open: pages })).toMatchObject({ name: 'unknown' })
  })
})

describe('the model a search is billed to', () => {
  test("is the planner's own model when it can search", () => {
    expect(searchModelFor(LUNA, [ASTRA, LUNA, FLASH])).toBe(LUNA)
  })

  test("is the account's first model that can, when the planner's cannot", () => {
    expect(searchModelFor(FLASH, [LUNA, ASTRA, FLASH])).toBe(ASTRA)
    // a model the account does not have is never used
    expect(searchModelFor(FLASH, [LUNA, FLASH])).toBe(LUNA)
  })

  test('is none when no model of the account can search', () => {
    expect(searchModelFor(FLASH, [FLASH])).toBeNull()
    setPicturesEnv(env({ prices: new Map([[LUNA, row(LUNA, false)]]) }))
    expect(searchModelFor(LUNA, [LUNA])).toBeNull()
  })
})

describe('what goes out with a search', () => {
  test('is the end of the conversation: the last two user messages and what was written since', () => {
    const user = (id: string, text: string): Message => ({
      id,
      role: 'user',
      at: 1,
      mode: 'agent',
      text,
      refs: [],
    })
    const said = (id: string, ...parts: Part[]): Message => ({
      id,
      role: 'agent',
      mode: 'agent',
      status: 'done',
      startedAt: 1,
      cost: 0,
      parts,
    })
    const p = project([
      user('u0', 'an old request'),
      said('a0', { id: 'p0', type: 'text', text: 'an old answer' }),
      user('u1', 'a tea poster'),
      said(
        'a1',
        { id: 'p1', type: 'status', icon: 'think', text: { key: 'Thinking…' } },
        { id: 'p2', type: 'text', text: 'Here is the poster.' }
      ),
      user('u2', 'when is the Lantern Festival in 2027?'),
      said('a2', { id: 'p3', type: 'text', text: 'Let me look that up.' }),
    ])
    expect(recentInput(p)).toEqual([
      {
        type: 'message',
        role: 'user',
        content: [{ type: 'input_text', text: 'a tea poster' }],
      },
      {
        type: 'message',
        role: 'assistant',
        content: [{ type: 'output_text', text: 'Here is the poster.' }],
      },
      {
        type: 'message',
        role: 'user',
        content: [
          { type: 'input_text', text: 'when is the Lantern Festival in 2027?' },
        ],
      },
      {
        type: 'message',
        role: 'assistant',
        content: [{ type: 'output_text', text: 'Let me look that up.' }],
      },
    ])
  })

  test("keeps the newest of the assistant's words when they are long", () => {
    const long = `${'a'.repeat(3000)}END`
    const p = project([
      { id: 'u1', role: 'user', at: 1, mode: 'agent', text: 'hi', refs: [] },
      {
        id: 'a1',
        role: 'agent',
        mode: 'agent',
        status: 'done',
        startedAt: 1,
        cost: 0,
        parts: [{ id: 'p1', type: 'text', text: long }],
      },
    ])
    const text = recentInput(p)[1].content[0].text
    expect(text).toHaveLength(2000)
    expect(text.endsWith('END')).toBe(true)
  })
})

describe('the pages a search lists', () => {
  test('are the web links of the results, each once, named by title or site', () => {
    expect(
      sourceLinks([
        ...FOUND.results,
        { type: 'text_result', url: 'https://example.com/lantern' },
        { type: 'text_result', url: 'javascript:alert(1)', title: 'bad' },
        { type: 'text_result', url: 'not a url' },
        { type: 'text_result' },
        null,
        'text',
      ])
    ).toEqual([
      { title: 'Lantern Festival 2027', url: 'https://example.com/lantern' },
      {
        title: 'calendar.example.org',
        url: 'https://calendar.example.org/2027',
      },
    ])
    expect(sourceLinks(undefined)).toEqual([])
    expect(sourceLinks({ url: 'https://example.com' })).toEqual([])
  })

  test('list a document once, however many of its places the results name', () => {
    expect(
      sourceLinks([
        { title: 'Almanac 2027', url: 'https://example.com/a.pdf#page=7' },
        { title: 'Almanac 2027', url: 'https://example.com/a.pdf#page=8' },
        { title: 'Almanac 2027', url: 'https://example.com/a.pdf' },
        { title: 'Calendar', url: 'https://example.com/b.pdf#page=1' },
      ])
    ).toEqual([
      { title: 'Almanac 2027', url: 'https://example.com/a.pdf#page=7' },
      { title: 'Calendar', url: 'https://example.com/b.pdf#page=1' },
    ])
  })

  test('stop at twelve', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      url: `https://example.com/${i}`,
    }))
    expect(sourceLinks(many)).toHaveLength(12)
  })
})

describe('the words of a search line', () => {
  test('name the query, the count of further queries, or the site that is read', () => {
    expect(searchWords({ search_query: [{ q: 'tea trends' }] }).done).toEqual({
      key: 'Searched the web for “{{query}}”',
      params: { query: 'tea trends' },
    })
    expect(
      searchWords({ search_query: [{ q: 'a' }, { q: 'b' }, { q: 'c' }] }).doing
    ).toEqual({
      key: 'Searching the web for “{{query}}” and {{n}} more…',
      params: { query: 'a', n: 2 },
    })
    expect(
      searchWords({ open: [{ ref_id: 'https://example.com/a/b' }] }).done
    ).toEqual({ key: 'Read {{site}}', params: { site: 'example.com' } })
    expect(searchWords({ open: [{ ref_id: 'turn0search0' }] }).done).toEqual({
      key: 'Read a page from the search',
    })
    expect(
      searchWords({ find: [{ ref_id: 'turn0search0', pattern: 'x' }] }).doing
    ).toEqual({ key: 'Reading a page from the search…' })
  })

  test('cut a long query short', () => {
    const got = searchWords({ search_query: [{ q: 'x'.repeat(90) }] })
    expect(got.done.params?.query).toBe(`${'x'.repeat(40)}…`)
  })
})

describe('running a search', () => {
  test("posts Codex's request with the page's token and hands back the text", async () => {
    fetchMock.mockResolvedValue(json(200, FOUND))

    const result = await search({
      search_query: [{ q: 'Lantern Festival 2027 date', recency: 365 }],
      response_length: 'short',
    })

    expect(result).toEqual({ status: 'ok', output: FOUND.output })
    expect(getDrawKey).toHaveBeenCalledWith(
      1,
      ['gpt-image-2.6-sunburst'],
      LUNA,
      false
    )
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(SEARCH_ENDPOINT)
    expect(url).toBe('/v1/alpha/search')
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'omit',
      headers: {
        Authorization: 'Bearer sk-fixture',
        'Content-Type': 'application/json',
      },
    })
    const body = sentBody()
    expect(body).toEqual({
      id: expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
      ),
      model: LUNA,
      input: [
        {
          type: 'message',
          role: 'user',
          content: [
            {
              type: 'input_text',
              text: 'a poster for the 2027 Lantern Festival',
            },
          ],
        },
      ],
      commands: {
        search_query: [{ q: 'Lantern Festival 2027 date', recency: 365 }],
        response_length: 'short',
      },
      settings: { allowed_callers: ['direct'], external_web_access: false },
      max_output_tokens: 3000,
    })
  })

  test('leaves a line that names the query and lists the pages', async () => {
    fetchMock.mockResolvedValue(json(200, FOUND))
    await search()

    expect(statusLines()).toEqual([
      {
        id: expect.any(String),
        type: 'status',
        icon: 'globe',
        live: false,
        text: {
          key: 'Searched the web for “{{query}}”',
          params: { query: 'Lantern Festival 2027 date' },
        },
        links: [
          {
            title: 'Lantern Festival 2027',
            url: 'https://example.com/lantern',
          },
          {
            title: 'calendar.example.org',
            url: 'https://calendar.example.org/2027',
          },
        ],
      },
    ])
  })

  test('shows the line as running until the answer is in', async () => {
    let answer: (r: Response) => void = () => undefined
    fetchMock.mockReturnValue(
      new Promise<Response>((resolve) => {
        answer = resolve
      })
    )
    const running = search()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())

    expect(statusLines()).toMatchObject([
      {
        icon: 'globe',
        live: true,
        text: { key: 'Searching the web for “{{query}}”…' },
      },
    ])
    answer(json(200, FOUND))
    await running
    expect(statusLines()).toMatchObject([{ live: false }])
  })

  test('adds one search fee, times the group ratio, to the turn and the project', async () => {
    setPicturesEnv(env({ groupRatio: 1.5 }))
    fetchMock.mockImplementation(async () => json(200, FOUND))
    await search()
    await search({ open: [{ ref_id: 'turn0search0' }] })

    expect(agent().cost).toBeCloseTo(2 * SEARCH_USD * 1.5)
    expect(findProject(PID)?.cost).toBeCloseTo(2 * SEARCH_USD * 1.5)
    expect(searchSpend(PID, 'agent')).toBeCloseTo(2 * SEARCH_USD * 1.5)
  })

  test('re-reads the balance after a billed search, not after a failed one', async () => {
    fetchMock.mockResolvedValueOnce(
      json(502, gatewayError('bad response status code 502', 'bad_response'))
    )
    await search()
    expect(getSelf).not.toHaveBeenCalled()

    fetchMock.mockResolvedValueOnce(json(200, FOUND))
    await search()
    expect(getSelf).toHaveBeenCalledTimes(1)
  })

  test('sends every search of a project under one session id, on every visit', async () => {
    fetchMock.mockImplementation(async () => json(200, FOUND))
    await search()
    await search({ open: [{ ref_id: 'turn0search0' }] })
    const id = sentBody(0).id
    expect(sentBody(1).id).toBe(id)
    // Nothing is kept for it: a reload makes the same id again.
    expect(id).toBe(searchSessionId(1, PID))
    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    )
    expect(searchSessionId(1, 'another-project')).not.toBe(id)
    expect(searchSessionId(2, PID)).not.toBe(id)
  })

  test('cuts an answer that is far too long', async () => {
    fetchMock.mockResolvedValue(json(200, { output: 'x'.repeat(20_000) }))
    const result = (await search()) as { output: string }
    expect(result.output).toHaveLength(16_000 + '… [truncated]'.length)
    expect(result.output.endsWith('… [truncated]')).toBe(true)
  })

  test(`stops at ${MAX_SEARCHES} searches a turn without sending another`, async () => {
    fetchMock.mockImplementation(async () => json(200, FOUND))
    for (let i = 0; i < MAX_SEARCHES; i++) await search()
    const over = (await search()) as { error: string }

    expect(over.error).toContain(`${MAX_SEARCHES} searches`)
    expect(fetchMock).toHaveBeenCalledTimes(MAX_SEARCHES)
    expect(statusLines()).toHaveLength(MAX_SEARCHES)
    expect(agent().cost).toBeCloseTo(MAX_SEARCHES * SEARCH_USD)
  })

  test('a failed search is not counted and not charged', async () => {
    fetchMock.mockResolvedValueOnce(
      json(502, gatewayError('bad response status code 502', 'bad_response'))
    )
    const failed = (await search()) as { error: string }

    expect(failed.error).toContain('bad response status code 502')
    expect(statusLines()).toMatchObject([
      {
        icon: 'info',
        live: false,
        text: { key: 'The web search did not work' },
      },
    ])
    expect(agent().cost).toBe(0)
    expect(searchSpend(PID, 'agent')).toBe(0)
    // the account can still search
    expect(searchModelFor(LUNA, [LUNA])).toBe(LUNA)
  })

  test("gives the planner at most 500 characters of a failure's reason", async () => {
    fetchMock.mockResolvedValue(
      json(500, gatewayError('y'.repeat(900), 'some_error'))
    )
    const failed = (await search()) as { error: string }
    expect(failed.error).toContain('y'.repeat(500))
    expect(failed.error).not.toContain('y'.repeat(501))
  })

  test('counts a network failure and an unreadable error page as failed', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    expect(await search()).toMatchObject({
      error: expect.stringContaining('Network error'),
    })
    fetchMock.mockResolvedValueOnce(
      new Response('<html>504</html>', { status: 504, statusText: 'Timeout' })
    )
    expect(await search()).toMatchObject({
      error: expect.stringContaining('Timeout'),
    })
    expect(agent().cost).toBe(0)
  })

  test('charges an answered search even when its text is missing', async () => {
    fetchMock.mockResolvedValue(json(200, { results: [] }))
    const failed = (await search()) as { error: string }
    expect(failed.error).toContain('The search returned no text')
    expect(agent().cost).toBeCloseTo(SEARCH_USD)
    // it counts toward the turn's searches and its spend
    expect(searchSpend(PID, 'agent')).toBeCloseTo(SEARCH_USD)
    expect(statusLines()).toMatchObject([
      { icon: 'globe', text: { key: 'The web search did not work' } },
    ])
  })

  test('gives up after a minute', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation(untilStopped)
    const running = search()
    await vi.advanceTimersByTimeAsync(60_000)

    expect(await running).toMatchObject({
      error: expect.stringContaining('The search timed out'),
    })
    expect(statusLines()).toMatchObject([
      { icon: 'info', text: { key: 'The web search did not work' } },
    ])
  })

  test('the minute also covers looking the token up', async () => {
    vi.useFakeTimers()
    vi.mocked(getDrawKey).mockReset()
    vi.mocked(getDrawKey).mockReturnValue(new Promise<string>(() => undefined))
    const running = search()
    await vi.advanceTimersByTimeAsync(60_000)

    expect(await running).toMatchObject({
      error: expect.stringContaining('The search timed out'),
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('looks the token up again once when the gateway turns it down', async () => {
    fetchMock
      .mockResolvedValueOnce(
        json(
          403,
          gatewayError(
            'This token has no access to model gpt-6-luna',
            'access_denied'
          )
        )
      )
      .mockResolvedValueOnce(json(200, FOUND))
    vi.mocked(getDrawKey)
      .mockResolvedValueOnce('sk-old')
      .mockResolvedValueOnce('sk-new')

    expect(await search()).toEqual({ status: 'ok', output: FOUND.output })
    expect(vi.mocked(getDrawKey).mock.calls[1]).toEqual([
      1,
      ['gpt-image-2.6-sunburst'],
      LUNA,
      true,
    ])
    expect(fetchMock.mock.calls[1][1]).toMatchObject({
      headers: { Authorization: 'Bearer sk-new' },
    })
    expect(agent().cost).toBeCloseTo(SEARCH_USD)
  })

  test('does not look the token up a third time', async () => {
    fetchMock.mockImplementation(async () =>
      json(401, gatewayError('invalid token', 'invalid_token'))
    )
    expect(await search()).toMatchObject({
      error: expect.stringContaining('invalid token'),
    })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  test('says so when the page has no token to search with', async () => {
    vi.mocked(getDrawKey).mockReset()
    vi.mocked(getDrawKey).mockRejectedValue(
      new Error('The drawing token is disabled')
    )
    expect(await search()).toMatchObject({
      error: expect.stringContaining('The drawing token is disabled'),
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('a stopped turn ends the search and takes its line away', async () => {
    const ctrl = new AbortController()
    fetchMock.mockImplementation(untilStopped)
    const running = search(undefined, LUNA, ctrl.signal)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    ctrl.abort()

    expect(await running).toEqual({ status: 'interrupted' })
    expect(statusLines()).toEqual([])
    expect(agent().cost).toBe(0)
  })

  test('a turn stopped while the token is looked up does not wait for it', async () => {
    const ctrl = new AbortController()
    vi.mocked(getDrawKey).mockReset()
    vi.mocked(getDrawKey).mockReturnValue(new Promise<string>(() => undefined))
    const running = search(undefined, LUNA, ctrl.signal)
    await vi.waitFor(() => expect(getDrawKey).toHaveBeenCalled())
    ctrl.abort()

    expect(await running).toEqual({ status: 'interrupted' })
    expect(statusLines()).toEqual([])
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('an answer that says the group cannot search', () => {
  test.each([
    ['a channel that cannot search', NO_SEARCH_CHANNEL],
    [
      'no channel for the model',
      () =>
        json(
          503,
          gatewayError(
            'No available channel for model gpt-6-luna under group team_a (distributor)',
            'model_not_found'
          )
        ),
    ],
  ])('is asked for once more, then believed (%s)', async (_name, answer) => {
    fetchMock.mockImplementation(async () => answer())

    const result = (await search()) as { error: string }

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(result.error).toContain('Web search is not available right now')
    expect(statusLines()).toMatchObject([
      {
        icon: 'info',
        live: false,
        text: { key: 'Web search is not available right now' },
      },
    ])
    expect(agent().cost).toBe(0)
  })

  test('was the search channel failing once when the second try answers', async () => {
    // the gateway's own retry landed on a channel that cannot search
    fetchMock
      .mockResolvedValueOnce(NO_SEARCH_CHANNEL())
      .mockResolvedValueOnce(json(200, FOUND))

    expect(await search()).toEqual({ status: 'ok', output: FOUND.output })
    // the same token: nothing was wrong with it
    expect(vi.mocked(getDrawKey).mock.calls.map((c) => c[3])).toEqual([
      false,
      false,
    ])
    expect(statusLines()).toMatchObject([
      { icon: 'globe', text: { key: 'Searched the web for “{{query}}”' } },
    ])
    expect(agent().cost).toBeCloseTo(SEARCH_USD)
    expect(searchModelFor(LUNA, [LUNA])).toBe(LUNA)
  })

  test('keeps the tool from the account for ten minutes, not from other accounts', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation(async () => NO_SEARCH_CHANNEL())
    await search()

    expect(searchModelFor(LUNA, [LUNA, ASTRA])).toBeNull()
    setPicturesEnv(env({ uid: 2 }))
    expect(searchModelFor(LUNA, [LUNA, ASTRA])).toBe(LUNA)

    setPicturesEnv(env())
    vi.setSystemTime(Date.now() + 10 * 60_000 - 1000)
    expect(searchModelFor(LUNA, [LUNA, ASTRA])).toBeNull()
    vi.setSystemTime(Date.now() + 2000)
    expect(searchModelFor(LUNA, [LUNA, ASTRA])).toBe(LUNA)
  })

  test('a call of the tool it was not offered sends nothing', async () => {
    const result = (await search(undefined, null)) as { error: string }
    expect(result.error).toContain('Web search is not available right now')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(statusLines()).toEqual([])
  })
})

describe('the planner turn', () => {
  const call = (id: string, name: string, args: unknown): ApiToolCall => ({
    id,
    type: 'function',
    function: { name, arguments: JSON.stringify(args) },
  })
  const searchCall = (id: string) =>
    call(id, 'search_web', {
      search_query: [{ q: 'Lantern Festival 2027 date' }],
    })
  const replies = (list: Array<{ text?: string; toolCalls?: ApiToolCall[] }>) =>
    vi.mocked(streamStep).mockImplementation(async () => {
      const next = list.shift() ?? { text: 'Done.' }
      return {
        text: next.text ?? '',
        toolCalls: next.toolCalls ?? [],
        finish: 'stop',
        usage: null,
      }
    })
  const request = (n: number) =>
    vi.mocked(streamStep).mock.calls[n][0] as {
      model: string
      tools: Array<{ function: { name: string } }>
      messages: Array<{ role: string; content: unknown }>
    }
  const toolNames = (n: number) => request(n).tools.map((x) => x.function.name)
  const system = (n: number) => String(request(n).messages[0].content)

  test('searches, reads the answer in the next step and ends', async () => {
    fetchMock.mockResolvedValue(json(200, FOUND))
    replies([
      { toolCalls: [searchCall('c1')] },
      { text: 'It is on 20 February 2027.' },
    ])

    await loop(newRun(PID, 'agent'))

    expect(toolNames(0)).toContain('search_web')
    expect(system(0)).toContain('你有 search_web 工具')
    expect(system(0)).not.toContain('现在不能联网搜索')
    expect(sentBody().model).toBe(LUNA)
    const result = findProject(PID)?.transcript.find((m) => m.role === 'tool')
    expect(result).toEqual({
      role: 'tool',
      tool_call_id: 'c1',
      content: JSON.stringify({ status: 'ok', output: FOUND.output }),
    })
    // the planner got the result before it answered
    expect(request(1).messages.at(-1)).toMatchObject({
      role: 'tool',
      tool_call_id: 'c1',
    })
    expect(agent().status).toBe('done')
    expect(agent().cost).toBeCloseTo(SEARCH_USD)
    expect(useBearDrawStore.getState().live[PID]).toBeFalsy()
  })

  test('shows the bear searching while the search runs', async () => {
    let answer: (r: Response) => void = () => undefined
    fetchMock.mockReturnValue(
      new Promise<Response>((resolve) => {
        answer = resolve
      })
    )
    replies([{ toolCalls: [searchCall('c1')] }, { text: 'Found it.' }])

    const running = loop(newRun(PID, 'agent'))
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(useBearDrawStore.getState().live[PID]?.phase).toBe('search')
    answer(json(200, FOUND))
    await running
  })

  test("bills the search to another model when the planner's cannot search", async () => {
    useBearDrawStore.getState().setPrefs({ brain: FLASH })
    fetchMock.mockResolvedValue(json(200, FOUND))
    replies([{ toolCalls: [searchCall('c1')] }, { text: 'Found it.' }])

    await loop(newRun(PID, 'agent'))

    expect(request(0).model).toBe(FLASH)
    expect(toolNames(0)).toContain('search_web')
    expect(sentBody().model).toBe(ASTRA)
  })

  test('an account that cannot search gets no tool and is told so', async () => {
    setPicturesEnv(env({ prices: new Map([[LUNA, row(LUNA, false)]]) }))
    replies([{ text: 'I cannot search here.' }])

    await loop(newRun(PID, 'agent'))

    expect(toolNames(0)).not.toContain('search_web')
    expect(system(0)).toContain('现在不能联网搜索')
    expect(system(0)).not.toContain('你有 search_web 工具')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test('after the gateway turned the account down, the next step has no search tool', async () => {
    fetchMock.mockImplementation(async () => NO_SEARCH_CHANNEL())
    replies([
      { toolCalls: [searchCall('c1')] },
      { text: 'Search is not available right now.' },
    ])

    await loop(newRun(PID, 'agent'))

    expect(toolNames(0)).toContain('search_web')
    expect(toolNames(1)).not.toContain('search_web')
    expect(system(1)).toContain('现在不能联网搜索')
    expect(agent().status).toBe('done')
    expect(agent().cost).toBe(0)
  })

  test('stopping the turn while it searches leaves the call answered and no line', async () => {
    fetchMock.mockImplementation(untilStopped)
    replies([{ toolCalls: [searchCall('c1')] }])

    const running = loop(newRun(PID, 'agent'))
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
    stopRun(PID)
    await running

    expect(streamStep).toHaveBeenCalledTimes(1)
    expect(
      findProject(PID)?.transcript.find((m) => m.role === 'tool')
    ).toMatchObject({ content: JSON.stringify({ status: 'interrupted' }) })
    expect(statusLines()).toEqual([])
  })

  const planCall = (id: string) =>
    call(id, 'propose_plan', {
      title: 'poster',
      items: [{ label: 'poster', prompt: 'a lantern poster', ratio: '1:1' }],
    })
  const drawsNothing = () =>
    vi.mocked(drawPlan).mockResolvedValue({
      groupId: 'g',
      results: [],
      cost: 0,
    })
  const searchedThenPlanned = () => {
    fetchMock.mockImplementation(async () => json(200, FOUND))
    drawsNothing()
    replies([
      { toolCalls: [searchCall('c1')] },
      { toolCalls: [searchCall('c2')] },
      { toolCalls: [searchCall('c3')] },
      { toolCalls: [planCall('c9')] },
    ])
    return loop(newRun(PID, 'agent'))
  }
  const plans = () => agent().parts.filter((x) => x.type === 'plan')
  /** What each tool call was answered with, by call id. */
  const answers = () =>
    Object.fromEntries(
      (findProject(PID)?.transcript ?? []).flatMap((m) =>
        m.role === 'tool' ? [[m.tool_call_id, String(m.content)]] : []
      )
    )

  test('a plan that came in one step with a search is not drawn before the result is read', async () => {
    fetchMock.mockImplementation(async () => json(200, FOUND))
    drawsNothing()
    replies([
      { toolCalls: [searchCall('c1'), planCall('c2')] },
      { toolCalls: [planCall('c3')] },
    ])

    await loop(newRun(PID, 'agent'))

    expect(answers().c1).toContain('"status":"ok"')
    expect(answers().c2).toContain('Not run')
    // the planner had both answers before it planned again
    expect(
      request(1)
        .messages.filter((m) => m.role === 'tool')
        .map((m) => String(m.content).slice(0, 16))
    ).toEqual(['{"status":"ok","', '{"error":"Not ru'])
    expect(plans()).toHaveLength(1)
    expect(drawPlan).toHaveBeenCalledTimes(1)
  })

  test('nor is a plan that came before the search in the same step', async () => {
    fetchMock.mockImplementation(async () => json(200, FOUND))
    drawsNothing()
    replies([
      { toolCalls: [planCall('c1'), searchCall('c2')] },
      { text: 'It is on 20 February 2027.' },
    ])

    await loop(newRun(PID, 'agent'))

    expect(answers().c1).toContain('Not run')
    expect(answers().c2).toContain('"status":"ok"')
    expect(plans()).toEqual([])
    expect(drawPlan).not.toHaveBeenCalled()
  })

  test('the turn does not end in the step that searched', async () => {
    fetchMock.mockImplementation(async () => json(200, FOUND))
    replies([
      {
        toolCalls: [
          searchCall('c1'),
          call('c2', 'suggest_next', { suggestions: ['a', 'b', 'c'] }),
        ],
      },
      { text: 'It is on 20 February 2027.' },
    ])

    await loop(newRun(PID, 'agent'))

    expect(answers().c2).toContain('Not run')
    expect(streamStep).toHaveBeenCalledTimes(2)
    expect(agent().status).toBe('done')
  })

  test('a small plan after three searches still starts at once', async () => {
    await searchedThenPlanned()
    // three searches at $0.01: under the $0.10 the page spends unasked
    expect(plans()).toMatchObject([{ state: 'auto' }])
    expect(drawPlan).toHaveBeenCalledTimes(1)
  })

  test('a plan waits for the user once the searches reach the auto-start sum', async () => {
    setPicturesEnv(env({ groupRatio: 4 }))
    await searchedThenPlanned()
    // three searches at $0.04
    expect(plans()).toMatchObject([{ state: 'pending' }])
    expect(drawPlan).not.toHaveBeenCalled()
    expect(agent().status).toBe('waiting')
  })
})

describe('the auto-start check', () => {
  const item = (est: number): PlanItem =>
    ({
      id: 'it',
      label: 'a',
      prompt: 'a cup',
      ratio: '1:1',
      model: 'gpt-image-2.6-sunburst',
      refs: [],
      est,
      on: true,
    }) as PlanItem
  const plan = (est: number) =>
    ({
      type: 'plan',
      items: [item(est)],
      adlaw: [],
    }) as unknown as Omit<PlanPart, 'id'>

  test('counts what the turn spent on searches', () => {
    expect(needsConfirm(plan(0.08), 10)).toBe(false)
    expect(needsConfirm(plan(0.08), 10, 0.01)).toBe(false)
    expect(needsConfirm(plan(0.08), 10, 0.03)).toBe(true)
  })

  test('takes the searches off a balance that does not show them yet', () => {
    expect(needsConfirm(plan(0.04), 0.05)).toBe(false)
    expect(needsConfirm(plan(0.04), 0.05, 0.02)).toBe(true)
  })
})

describe('the system prompt', () => {
  const prompt = (search?: boolean) =>
    buildSystemPrompt({ skills: [], project: project(), brand: null, search })

  test('gives the page rules of search only to an account that has the tool', () => {
    expect(prompt(true)).toContain(
      `每次调用收用户约 $0.01，一轮最多 ${MAX_SEARCHES} 次`
    )
    expect(prompt(true)).toContain(`一次最多 ${MAX_SEARCH_QUERIES} 条`)
    expect(prompt(true)).toContain(
      '读到搜索结果之后再调 propose_plan 或 suggest_next'
    )
    expect(prompt(false)).not.toContain('search_web')
    expect(prompt()).toContain('现在不能联网搜索')
  })

  test('keeps the rules before it unchanged, so the upstream cache still hits', () => {
    const on = prompt(true)
    const off = prompt(false)
    const shared = on.indexOf('## 联网搜索')
    expect(shared).toBeGreaterThan(1000)
    expect(off.slice(0, shared)).toBe(on.slice(0, shared))
  })
})

describe('the bear', () => {
  test('surfs the web while the planner searches', () => {
    expect(PHASE_ACT.search).toBe('web')
    expect(statusLabel(t, 'search', 0)).toBe(t('Searching the web'))
  })
})

describe('the status line of a search', () => {
  const links = [
    { title: 'Lantern Festival 2027', url: 'https://www.example.com/lantern' },
    { title: 'calendar.example.org', url: 'https://calendar.example.org/2027' },
  ]
  const text = {
    key: 'Searched the web for “{{query}}”',
    params: { query: 'Lantern Festival 2027 date' },
  }

  test('opens the pages it found, each a link to a new tab', async () => {
    render(<StatusPart icon='globe' text={text} links={links} />)
    expect(screen.getByText(t(text.key, text.params))).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()

    const toggle = screen.getByRole('button', {
      name: t('{{n}} sources', { n: 2 }),
    })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    await userEvent.click(toggle)

    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    const shown = screen.getAllByRole('link')
    expect(shown.map((a) => a.getAttribute('href'))).toEqual(
      links.map((l) => l.url)
    )
    for (const a of shown) {
      expect(a.getAttribute('target')).toBe('_blank')
      expect(a.getAttribute('rel')).toBe('noopener noreferrer')
    }
    expect(shown[0].textContent).toBe('Lantern Festival 2027example.com')
  })

  test('has no sources to open while it runs or when none came back', () => {
    const { rerender } = render(
      <StatusPart icon='globe' text={text} links={links} live />
    )
    expect(screen.queryByRole('button')).toBeNull()
    rerender(<StatusPart icon='globe' text={text} />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe("pictures in the planner's words", () => {
  test('become plain links, so showing the text loads nothing from the web', () => {
    expect(
      withoutPictures('See ![chart](https://evil.example/c.png?d=secret) here')
    ).toBe('See [chart](https://evil.example/c.png?d=secret) here')
    expect(withoutPictures('![a][ref]\n\n[ref]: https://x.example/a.png')).toBe(
      '[a][ref]\n\n[ref]: https://x.example/a.png'
    )
    expect(withoutPictures('plain [link](https://example.com) text')).toBe(
      'plain [link](https://example.com) text'
    )
  })

  test('however many marks stand before the bracket', () => {
    expect(withoutPictures('!![a](https://evil.example/a.png)')).toBe(
      '[a](https://evil.example/a.png)'
    )
    expect(withoutPictures('wow!!![a](https://evil.example/a.png)')).toBe(
      'wow[a](https://evil.example/a.png)'
    )
    expect(withoutPictures('Done! [a](https://example.com)')).toBe(
      'Done! [a](https://example.com)'
    )
  })
})
