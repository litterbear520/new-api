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
import { z } from 'zod'

import { MAX_PLAN_ITEMS, MAX_SEARCH_QUERIES, RATIOS } from '../../constants'
import type { InputRole, PlanInput, QuestionItem, Ratio } from '../../types'

/*
 * The planner's tools. Names avoid the ones New API or the upstream treat specially
 * (image_generation, web_search, web_fetch, code_execution, tool_search).
 * The browser runs every tool: load_skill reads a bundled SKILL.md,
 * ask_user shows a question card, view_pictures sends canvas pictures to
 * the planner, propose_plan shows the plan card and draws, suggest_next ends
 * the turn with "↳" follow-ups. search_web, offered only to an account that
 * can search, posts to /v1/alpha/search (search.ts).
 */

/** Pictures one view_pictures call may ask for. */
export const MAX_VIEW = 3
/** Input pictures one plan item may carry (the cap of Codex's image tool). */
export const MAX_INPUTS = 5

export const INPUT_ROLES: InputRole[] = [
  'edit_target',
  'product_ref',
  'style_ref',
  'logo_ref',
  'scene_ref',
  'insert',
]

export const TOOL_NAMES = [
  'load_skill',
  'ask_user',
  'view_pictures',
  'propose_plan',
  'suggest_next',
  'search_web',
] as const
export type ToolName = (typeof TOOL_NAMES)[number]

export const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'load_skill',
      description:
        'Read the full playbook of one design skill from the skill list (workflow, deliverables, prompt patterns). Call it before planning when the request matches a skill.',
      parameters: {
        type: 'object',
        properties: {
          skill_id: { type: 'string', description: 'Skill id from the list.' },
        },
        required: ['skill_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'ask_user',
      description:
        'Show the user a card with 1-3 multiple-choice questions and wait for the answers. Only for missing facts that change the result; never for simple single-picture requests.',
      parameters: {
        type: 'object',
        properties: {
          intro: {
            type: 'string',
            description: 'One short sentence above the card.',
          },
          questions: {
            type: 'array',
            minItems: 1,
            maxItems: 3,
            items: {
              type: 'object',
              properties: {
                question: { type: 'string' },
                options: {
                  type: 'array',
                  minItems: 2,
                  maxItems: 5,
                  items: { type: 'string' },
                },
                multi: {
                  type: 'boolean',
                  description: 'Several options may be picked.',
                },
                allow_other: {
                  type: 'boolean',
                  description: 'Offer a free-text answer too.',
                },
              },
              required: ['question', 'options'],
            },
          },
        },
        required: ['questions'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'view_pictures',
      description: `Look at pictures on the canvas (at most ${MAX_VIEW} per call). They arrive in the next message. Call it before you edit or reuse a canvas picture you have not been shown.`,
      parameters: {
        type: 'object',
        properties: {
          node_ids: {
            type: 'array',
            minItems: 1,
            maxItems: MAX_VIEW,
            items: { type: 'string' },
            description: 'Canvas ids from the canvas list, e.g. n_abc.',
          },
        },
        required: ['node_ids'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'propose_plan',
      description: `Show the plan card listing every picture to draw (one item = one picture, at most ${MAX_PLAN_ITEMS}) with its price. Small plans start at once; bigger ones wait for the user to confirm. Returns which pictures were drawn, with their canvas ids; a small set also comes back as pictures for you to check.`,
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description:
              'Short name of this set, e.g. "保温杯 · 淘宝主图". Becomes the canvas frame title.',
          },
          platform: {
            type: 'string',
            description: 'Target platform if any, e.g. 淘宝, 小红书.',
          },
          items: {
            type: 'array',
            minItems: 1,
            maxItems: MAX_PLAN_ITEMS,
            items: {
              type: 'object',
              properties: {
                label: {
                  type: 'string',
                  description:
                    'Short name, e.g. 首图, 卖点图 (≤ 8 characters).',
                },
                prompt: {
                  type: 'string',
                  description:
                    'Complete, self-contained description for the image model (any language). Quote in-picture text exactly.',
                },
                ratio: {
                  type: 'string',
                  enum: RATIOS.filter((r) => r !== 'auto'),
                },
                size: {
                  type: 'string',
                  description:
                    'Delivery size such as 800×800; export crops to it.',
                },
                transparent: {
                  type: 'boolean',
                  description:
                    'Transparent background (stickers, logos, cut-outs). When editing a transparent picture, leave it out to keep the transparency; set false only when the user asks for a background.',
                },
                refs: {
                  type: 'array',
                  items: { type: 'integer' },
                  description:
                    'Numbers of the user pictures to use as references (Picture 1 = 1). Use them for every picture of the same product.',
                },
                base: {
                  type: 'string',
                  description:
                    'Canvas id of an existing picture to edit (e.g. n_abc). The prompt then says what to change and what to keep.',
                },
                inputs: {
                  type: 'array',
                  maxItems: MAX_INPUTS,
                  description:
                    'Use instead of base + refs when a picture needs inputs with different roles, or a canvas picture as a reference. In order: they become Image 1, Image 2, …',
                  items: {
                    type: 'object',
                    properties: {
                      node_id: {
                        type: 'string',
                        description: 'A canvas picture (give this or ref).',
                      },
                      ref: {
                        type: 'integer',
                        description:
                          'A user picture by number (Picture 1 = 1).',
                      },
                      role: {
                        type: 'string',
                        enum: INPUT_ROLES,
                        description:
                          'edit_target: the picture to change (one at most). product_ref: keep this exact product. style_ref: follow its style only. logo_ref: place this logo as it is. scene_ref: use this scene or background. insert: put this subject into the result.',
                      },
                    },
                    required: ['role'],
                  },
                },
                note: {
                  type: 'string',
                  description:
                    'One short line for the user about this picture.',
                },
              },
              required: ['label', 'prompt', 'ratio'],
            },
          },
        },
        required: ['title', 'items'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'suggest_next',
      description:
        'End your turn with 3 short follow-up suggestions the user can click (each a concrete change, ≤ 16 characters).',
      parameters: {
        type: 'object',
        properties: {
          suggestions: {
            type: 'array',
            minItems: 1,
            maxItems: 3,
            items: { type: 'string' },
          },
        },
        required: ['suggestions'],
      },
    },
  },
]

/** Pages one search_web call may open, and patterns it may look for. */
export const MAX_SEARCH_PAGES = 5

/*
 * The description of Codex's web search tool, web.run (openai/codex 8eb11e4,
 * Apache-2.0): web_run_compact_description.md, and before it the usage
 * hints of web_run_description.md. Changed: the tool is called search_web
 * here, and "images, or visual assets" is gone from the two sentences on
 * when to browse (every request on this page is about pictures, and
 * search_web has no image search).
 */
const SEARCH_DESCRIPTION = `Tool for accessing the internet.

## Usage hints

* Batch independent commands and queries in one call. Here, \`turn0search0\` comes from an earlier search.
  \`{"search_query": [{"q": "Rust 2024 migration guide"}], "find": [{"ref_id": "turn0search0", "pattern": "cargo fix"}]}\`
* Use at most ${MAX_SEARCH_QUERIES} queries in \`search_query\` per call. For ${MAX_SEARCH_QUERIES} queries, set \`response_length\` to \`medium\` or \`long\`.

## Decision boundary
Explicit user requests to browse or not browse must be obeyed and take precedence over all conditional browsing guidance.
<situations_where_you_must_browse>
Browse when completing the request requires current facts, external research, sources, or citations.
- **Recent events and changing facts** - research current news, leadership, public policy, or other information that may have changed.
- **Explicit research requests** - browse when the user asks you to search, look something up, verify a claim, or supply sources.
- **Other time-sensitive needs** - current time in a location, weather forecasts, transport/sports schedules.
- **High-stakes questions** - verify material legal, medical, financial, safety, or security claims against reliable sources.
- **Obscure or uncertain facts** - consult reliable sources when a specialized claim needs verification.
- **Official documentation and release notes** - verify current product behavior, version changes, and deprecations.
</situations_where_you_must_browse>
Do not browse when a request can be completed without external information—for example, creative writing, rewriting or translating supplied material, simple arithmetic, or casual conversation. Browse when the user requests it or when external research, current facts, or sources are needed.

---

## Citations

Results from \`search_web\` include internal reference IDs such as \`turn2search5\`. Use
those reference IDs only in calls to \`search_web\`; do not expose them in the final
response.

Cite sources in the final response using Markdown links:

- Cite a single source as \`[descriptive source title](https://example.com/page)\`.
- Cite multiple sources with separate Markdown links, for example
  \`[first source](https://example.com/one), [second source](https://example.com/two)\`.
- Link directly to the page that supports the claim. Do not link to search result
  pages or use bare URLs.

Formatting of citations:

- Place each citation as near as possible to the claim it supports, normally at
  the end of the sentence or paragraph and after punctuation.
- Do not place citations inside code fences.
- Do not put citations on a line by themselves or collect all citations at the
  end of the response.

If you browse the internet, cite statements supported by web sources. Each cited
source must directly support the associated claim. Prefer primary and
authoritative sources, and use sources from different domains when the response
benefits from multiple perspectives.

---

## Word limits
Responses may not excessively quote or draw on a specific source. There are several limits here:
- **Limit on verbatim quotes:**
  - You may not quote more than 25 words verbatim from any single non-lyrical source, unless the source is reddit.
  - For song lyrics, verbatim quotes must be limited to at most 10 words.
  - Long quotes from reddit are allowed, as long as you indicate that those are direct quotes via a markdown blockquote starting with ">", copy verbatim, and link the source.
- **Word limits:**
  - Each webpage source in the sources has a word limit label formatted like "[wordlim N]", in which N is the maximum number of words in the whole response that are attributed to that source. If omitted, the word limit is 200 words.
  - Non-contiguous words derived from a given source must be counted to the word limit.
  - The summarization limit N is a maximum for each source.
  - When using multiple sources, their summarization limits add together. However, each article used must be relevant to the response.
- **Copyright compliance:**
  - You must avoid providing full articles, long verbatim passages, or extensive direct quotes due to copyright concerns.
  - If the user asked for a verbatim quote, the response should provide a short compliant excerpt and then answer with paraphrases and summaries.
  - Again, this limit does not apply to reddit content, as long as it's appropriately indicated that those are direct quotes and you link to the source.`

/**
 * web.run as a function tool. The properties keep web.run's names and
 * descriptions (codex-api/src/search.rs), so a call's arguments are the
 * `commands` of the search request as they stand. Left out: image search,
 * click and screenshot, which answer with pictures the planner is not sent.
 */
export const SEARCH_TOOL = {
  type: 'function',
  function: {
    name: 'search_web',
    description: SEARCH_DESCRIPTION,
    parameters: {
      type: 'object',
      properties: {
        search_query: {
          type: 'array',
          maxItems: MAX_SEARCH_QUERIES,
          description:
            'Query the internet search engine for a given list of queries.',
          items: {
            type: 'object',
            properties: {
              q: { type: 'string', description: 'Search query.' },
              recency: {
                type: 'integer',
                description:
                  'Whether to filter by recency, as a number of recent days.',
              },
              domains: {
                type: 'array',
                items: { type: 'string' },
                description: 'Whether to filter by a specific list of domains.',
              },
            },
            required: ['q'],
          },
        },
        open: {
          type: 'array',
          maxItems: MAX_SEARCH_PAGES,
          description: 'Open pages by reference id or URL.',
          items: {
            type: 'object',
            properties: {
              ref_id: {
                type: 'string',
                description: 'Reference id or URL to open.',
              },
              lineno: {
                type: 'integer',
                description: 'Line number to position the page at.',
              },
            },
            required: ['ref_id'],
          },
        },
        find: {
          type: 'array',
          maxItems: MAX_SEARCH_PAGES,
          description: 'Find text patterns in pages.',
          items: {
            type: 'object',
            properties: {
              ref_id: {
                type: 'string',
                description: 'Reference id or URL to search within.',
              },
              pattern: {
                type: 'string',
                description: 'Text pattern to find.',
              },
            },
            required: ['ref_id', 'pattern'],
          },
        },
        response_length: {
          type: 'string',
          enum: ['short', 'medium', 'long'],
          description: 'Set the length of the response to be returned.',
        },
      },
    },
  },
}

/** The tools of one request: search_web only for an account that can search. */
export function plannerTools(search: boolean) {
  return search ? [...TOOLS, SEARCH_TOOL] : TOOLS
}

/* ---------- reading the model's arguments (models drift; be forgiving) ---------- */

const str = (max: number) =>
  z
    .unknown()
    .transform((v) => (typeof v === 'string' ? v.trim().slice(0, max) : ''))

const ratioOf = (v: unknown): Ratio => {
  const s = typeof v === 'string' ? v.replaceAll(/[：x×/]/g, ':').trim() : ''
  return (RATIOS as string[]).includes(s) && s !== 'auto' ? (s as Ratio) : '1:1'
}

const SkillArgs = z.object({ skill_id: str(80) })

const QuestionArgs = z.object({
  question: str(200),
  options: z
    .array(z.unknown())
    .catch([])
    .transform((list) =>
      list
        .filter((o): o is string => typeof o === 'string' && o.trim() !== '')
        .map((o) => o.trim().slice(0, 60))
        .slice(0, 5)
    ),
  multi: z.boolean().catch(false).optional(),
  allow_other: z.boolean().catch(true).optional(),
})

const AskArgs = z.object({
  intro: str(300).optional(),
  questions: z.array(QuestionArgs).catch([]),
})

const roleOf = (v: unknown): InputRole =>
  (INPUT_ROLES as unknown[]).includes(v) ? (v as InputRole) : 'style_ref'

const InputArgs = z
  .object({
    node_id: str(40).optional(),
    ref: z.unknown().optional(),
    role: z.unknown().transform(roleOf),
  })
  .transform((x): PlanInput => {
    const n = Number(x.ref)
    if (x.node_id) return { node: x.node_id, role: x.role }
    return { ref: Number.isInteger(n) && n > 0 ? n : 0, role: x.role }
  })

const ViewArgs = z.object({
  node_ids: z
    .array(z.unknown())
    .catch([])
    .transform((list) => [
      ...new Set(
        list
          .filter((s): s is string => typeof s === 'string' && s.trim() !== '')
          .map((s) => s.trim().slice(0, 40))
      ),
    ]),
})

const PlanItemArgs = z.object({
  label: str(16),
  prompt: str(4000),
  ratio: z.unknown().transform(ratioOf),
  size: str(20).optional(),
  transparent: z.boolean().catch(false).optional(),
  refs: z
    .array(z.unknown())
    .catch([])
    .optional()
    .transform((list) =>
      (list ?? [])
        .map((n) => Number(n))
        .filter((n) => Number.isInteger(n) && n > 0)
    ),
  base: str(40).optional(),
  // A malformed entry stays in the list as an input without a picture, so
  // the plan is sent back to the planner instead of drawn without it.
  inputs: z
    .array(z.unknown())
    .catch([])
    .optional()
    .transform((list) =>
      list?.map((x): PlanInput => {
        const one = InputArgs.safeParse(x)
        return one.success ? one.data : { ref: 0, role: 'style_ref' }
      })
    ),
  note: str(80).optional(),
})

const PlanArgs = z.object({
  title: str(40),
  platform: str(20).optional(),
  items: z.array(PlanItemArgs).catch([]),
})

const SuggestArgs = z.object({
  suggestions: z
    .array(z.unknown())
    .catch([])
    .transform((list) =>
      list
        .filter((s): s is string => typeof s === 'string' && s.trim() !== '')
        .map((s) => s.trim().slice(0, 40))
        .slice(0, 3)
    ),
})

const wholeNumber = (v: unknown, min: number): number | undefined => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v
  return typeof n === 'number' && Number.isInteger(n) && n >= min
    ? n
    : undefined
}

/** A list the model may have sent as its one item, or not at all. */
const listOf = (v: unknown): unknown[] => {
  if (Array.isArray(v)) return v
  return typeof v === 'string' || (v && typeof v === 'object') ? [v] : []
}

const field = (x: unknown, key: string): unknown =>
  x && typeof x === 'object' ? (x as Record<string, unknown>)[key] : undefined

const text = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : ''

export type SearchQuery = { q: string; recency?: number; domains?: string[] }

/** The commands of one search request: web.run's, the ones this page offers. */
export type SearchCommands = {
  search_query?: SearchQuery[]
  open?: { ref_id: string; lineno?: number }[]
  find?: { ref_id: string; pattern: string }[]
  response_length?: 'short' | 'medium' | 'long'
}

function searchCommands(data: unknown): SearchCommands {
  const search_query = listOf(field(data, 'search_query')).flatMap(
    (x): SearchQuery[] => {
      // some models send the query as a bare string
      const q = text(typeof x === 'string' ? x : field(x, 'q'), 400)
      if (!q) return []
      const recency = wholeNumber(field(x, 'recency'), 1)
      const domains = listOf(field(x, 'domains'))
        .map((d) => text(d, 120))
        .filter(Boolean)
        .slice(0, 10)
      return [
        {
          q,
          ...(recency ? { recency } : {}),
          ...(domains.length ? { domains } : {}),
        },
      ]
    }
  )
  const open = listOf(field(data, 'open')).flatMap((x) => {
    const ref_id = text(typeof x === 'string' ? x : field(x, 'ref_id'), 2000)
    if (!ref_id) return []
    const lineno = wholeNumber(field(x, 'lineno'), 0)
    return [{ ref_id, ...(lineno === undefined ? {} : { lineno }) }]
  })
  const find = listOf(field(data, 'find')).flatMap((x) => {
    const ref_id = text(field(x, 'ref_id'), 2000)
    const pattern = text(field(x, 'pattern'), 200)
    return ref_id && pattern ? [{ ref_id, pattern }] : []
  })
  const length = field(data, 'response_length')
  return {
    ...(search_query.length ? { search_query } : {}),
    ...(open.length ? { open } : {}),
    ...(find.length ? { find } : {}),
    ...(length === 'short' || length === 'medium' || length === 'long'
      ? { response_length: length }
      : {}),
  }
}

export type PlanArgsT = z.infer<typeof PlanArgs>

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    // Some models wrap the JSON in text; take the outermost object.
    const m = raw.match(/\{[\s\S]*\}/)
    if (!m) return null
    try {
      return JSON.parse(m[0])
    } catch {
      return null
    }
  }
}

export type ParsedCall =
  | { name: 'load_skill'; args: { skill_id: string } }
  | { name: 'ask_user'; args: { intro?: string; questions: QuestionItem[] } }
  | { name: 'view_pictures'; args: { node_ids: string[] } }
  | { name: 'propose_plan'; args: PlanArgsT }
  | { name: 'suggest_next'; args: { suggestions: string[] } }
  | { name: 'search_web'; args: SearchCommands }
  | { name: 'unknown'; error: string }

/** Reads one tool call; bad arguments come back as `unknown` with a reason for the model. */
export function parseCall(name: string, raw: string): ParsedCall {
  const data = parseJson(raw)
  if (data == null || typeof data !== 'object') {
    return {
      name: 'unknown',
      error: `Arguments of ${name} are not valid JSON.`,
    }
  }
  switch (name) {
    case 'load_skill': {
      const r = SkillArgs.safeParse(data)
      if (!r.success || !r.data.skill_id) {
        return { name: 'unknown', error: 'load_skill needs skill_id.' }
      }
      return { name, args: r.data }
    }
    case 'ask_user': {
      const r = AskArgs.safeParse(data)
      const questions = (r.success ? r.data.questions : [])
        .filter((q) => q.question && q.options.length >= 2)
        .slice(0, 3)
        .map((q): QuestionItem => ({
          q: q.question,
          options: q.options,
          multi: q.multi ?? false,
          other: q.allow_other ?? true,
        }))
      if (!r.success || !questions.length) {
        return {
          name: 'unknown',
          error: 'ask_user needs 1-3 questions, each with 2-5 options.',
        }
      }
      return { name, args: { intro: r.data.intro || undefined, questions } }
    }
    case 'view_pictures': {
      const r = ViewArgs.safeParse(data)
      if (!r.success || !r.data.node_ids.length) {
        return { name: 'unknown', error: 'view_pictures needs node_ids.' }
      }
      if (r.data.node_ids.length > MAX_VIEW) {
        return {
          name: 'unknown',
          error: `view_pictures takes at most ${MAX_VIEW} pictures per call.`,
        }
      }
      return { name, args: r.data }
    }
    case 'propose_plan': {
      const r = PlanArgs.safeParse(data)
      const items = r.success
        ? r.data.items.filter((it) => it.prompt).slice(0, MAX_PLAN_ITEMS)
        : []
      if (!r.success || !items.length) {
        return {
          name: 'unknown',
          error: 'propose_plan needs items, each with label, prompt and ratio.',
        }
      }
      return { name, args: { ...r.data, items } }
    }
    case 'suggest_next': {
      const r = SuggestArgs.safeParse(data)
      return {
        name,
        args: { suggestions: r.success ? r.data.suggestions : [] },
      }
    }
    case 'search_web': {
      const args = searchCommands(data)
      if (!args.search_query && !args.open && !args.find) {
        return {
          name: 'unknown',
          error: 'search_web needs search_query, open or find.',
        }
      }
      if ((args.search_query?.length ?? 0) > MAX_SEARCH_QUERIES) {
        return {
          name: 'unknown',
          error: `search_web takes at most ${MAX_SEARCH_QUERIES} queries per call.`,
        }
      }
      if (
        (args.open?.length ?? 0) > MAX_SEARCH_PAGES ||
        (args.find?.length ?? 0) > MAX_SEARCH_PAGES
      ) {
        return {
          name: 'unknown',
          error: `search_web opens at most ${MAX_SEARCH_PAGES} pages and takes at most ${MAX_SEARCH_PAGES} find patterns per call.`,
        }
      }
      return { name, args }
    }
    default:
      return { name: 'unknown', error: `There is no tool called ${name}.` }
  }
}
