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
import type { LogOtherData } from '../types'

export type ResponseModelObservation = NonNullable<
  LogOtherData['response_model']
>

/**
 * Decide whether an upstream response model deserves a mismatch warning.
 *
 * Mirrors relay/common/response_model.go: ignoring case, the returned name is
 * compatible when it starts with the requested or upstream model (dated
 * versions, variants) or ends with it (provider paths such as
 * "deepseek/deepseek-v4.1-flash"). Nothing is stored; every row is judged
 * with the current rule. Unlike the backend, a returned name equal to an
 * expected name without its routing prefix also matches: a channel mapped to
 * "team_a/gemini-3.1-flash-lite" is answered as "gemini-3.1-flash-lite" (see
 * isMappedResponse). A Codex Fast
 * request answered under its base model name is not a mismatch either (see
 * isCodexFastResponse).
 */
export function isResponseModelMismatch(
  observation: ResponseModelObservation | undefined
): boolean {
  if (!observation) return false
  const returned = (observation.returned_model ?? '').toLowerCase()
  if (returned.trim() === '') return false
  for (const candidate of [
    observation.requested_model,
    observation.upstream_model,
  ]) {
    if (isCompatibleName(returned, candidate)) return false
  }
  return !isCodexFastResponse(observation)
}

// Codex Fast names: "<base>-fast" runs the base model with service_tier
// "priority", so the upstream answers with the base name. A dedicated
// channel may add an account prefix ("team_a/...").
const CODEX_FAST_NAME = /^(?:.*\/)?(gpt-.+)-fast$/i

/**
 * True when a Codex Fast request came back under its base model name, which
 * is the expected answer for Fast and not a model substitution.
 */
export function isCodexFastResponse(
  observation: ResponseModelObservation | undefined
): boolean {
  if (!observation) return false
  const returned = (observation.returned_model ?? '').toLowerCase()
  if (returned.trim() === '') return false
  return [observation.requested_model, observation.upstream_model].some(
    (candidate) =>
      isCompatibleName(returned, CODEX_FAST_NAME.exec(candidate ?? '')?.[1])
  )
}

/**
 * True when the log records a channel model mapping (`is_model_mapped`) and
 * the returned name differs from the requested model only because the
 * upstream answered as the mapped model. Not a mismatch: the mapping is
 * configured. Without the flag the upstream name may come from elsewhere,
 * such as a reasoning suffix ("gpt-5.1-high" sent as "gpt-5.1").
 */
export function isMappedResponse(
  observation: ResponseModelObservation | undefined,
  channelMapped: boolean
): boolean {
  if (!observation || !channelMapped) return false
  const returned = (observation.returned_model ?? '').toLowerCase()
  if (returned.trim() === '') return false
  if (isCodexFastResponse(observation)) return false
  return (
    !isCompatibleName(returned, observation.requested_model) &&
    isCompatibleName(returned, observation.upstream_model)
  )
}

function isCompatibleName(returned: string, candidate: string | undefined) {
  const expected = (candidate ?? '').toLowerCase()
  if (expected === '') return false
  if (returned.startsWith(expected) || returned.endsWith(expected)) return true
  // A routing prefix such as a CPA account ("team_a/") is not part of the
  // model the upstream answers with. Only the exact name counts, so
  // "team_a/gpt-4o" answered as "gpt-4o-mini" stays a mismatch.
  const slash = expected.lastIndexOf('/')
  return slash >= 0 && returned === expected.slice(slash + 1)
}
