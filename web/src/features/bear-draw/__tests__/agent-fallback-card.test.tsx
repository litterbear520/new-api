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
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { ChatRequestError } from '@/features/bear-chat/lib/stream'
import { useAuthStore } from '@/stores/auth-store'
import { findProject, useBearDrawStore } from '@/stores/bear-draw-store'

import { ErrorPart } from '../components/parts/error-part'
import { loop, newRun, setAgentModels, stopRun } from '../lib/agent/run'
import { streamStep } from '../lib/agent/stream'
import type { Part, Project } from '../types'

vi.mock('../lib/agent/stream', async (original) => ({
  ...(await original<typeof import('../lib/agent/stream')>()),
  streamStep: vi.fn(),
}))

const NO_GROUP =
  'Model gpt-6.2-sol is not configured for any group available to this request'
const NO_GROUP_LUNA = '当前请求可用的分组中未配置模型 gpt-6-luna'

const busy = () =>
  new ChatRequestError('Too Many Requests', { status: 429, early: true })
const noGroup = (message: string) =>
  new ChatRequestError(message, {
    status: 404,
    code: 'model_not_found',
    early: true,
  })

function project(): Project {
  return {
    id: 'fallback-test',
    title: 'fallback-test',
    createdAt: 1,
    updatedAt: 1,
    cost: 0,
    messages: [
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
    transcript: [{ role: 'user', content: 'a poster for a tea shop' }],
    scene: { v: 2, background: null, items: [] },
  }
}

function parts(): Part[] {
  const m = findProject('fallback-test')?.messages[0]
  return m?.role === 'agent' ? m.parts : []
}

/** The chosen model fails first, then the one fallback; returns the card. */
async function failBoth(first: Error, second: Error) {
  vi.mocked(streamStep)
    .mockRejectedValueOnce(first)
    .mockRejectedValueOnce(second)
  await loop(newRun('fallback-test', 'agent'))
  expect(vi.mocked(streamStep)).toHaveBeenCalledTimes(2)
  expect(parts().some((x) => x.type === 'status' && x.icon === 'swap')).toBe(
    false
  )
  const card = parts().find(
    (x): x is Extract<Part, { type: 'error' }> => x.type === 'error'
  )
  if (!card) throw new Error('no error card')
  render(<ErrorPart projectId='fallback-test' messageId='agent' part={card} />)
  return card
}

const buttons = () =>
  screen.queryAllByRole('button').map((b) => b.textContent?.trim())

beforeEach(() => {
  localStorage.clear()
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
  setAgentModels(['gpt-6.2-sol', 'gpt-6-luna'])
  useBearDrawStore.setState({ live: {}, mySkills: [] })
  useBearDrawStore.getState().init(1, [project()])
  useBearDrawStore.getState().setPrefs({ brain: 'gpt-6.2-sol', auto: false })
})

afterEach(() => {
  stopRun('fallback-test')
  useBearDrawStore.setState({
    uid: null,
    loaded: false,
    projects: [],
    live: {},
  })
  vi.mocked(streamStep).mockReset()
  useAuthStore.getState().auth.reset()
})

describe('every planner model failed', () => {
  test('the card gives the chosen model its own reason: busy, not the fallback’s group refusal', async () => {
    const card = await failBoth(busy(), noGroup(NO_GROUP_LUNA))
    expect(card).toMatchObject({
      kind: 'busy',
      model: 'gpt-6.2-sol',
      message: 'Too Many Requests',
    })
    expect(screen.getByText('Too many requests at once')).toBeTruthy()
    expect(buttons()).toEqual(['Retry this step', 'Switch model'])
  })

  test('the chosen model the account has no group for says so, and offers only another model', async () => {
    const card = await failBoth(noGroup(NO_GROUP), busy())
    expect(card).toMatchObject({
      kind: 'model',
      model: 'gpt-6.2-sol',
      message: NO_GROUP,
    })
    expect(screen.getByText('Your account cannot use gpt-6.2-sol')).toBeTruthy()
    expect(
      screen.getByText('Pick another model. If none works, contact the admin.')
    ).toBeTruthy()
    expect(screen.getByText(NO_GROUP)).toBeTruthy()
    expect(buttons()).toEqual(['Switch model'])
  })
})
