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
import type { Scene } from '../types'
import { CONFLICT, mergeScenes } from './project-merge'
import { legacyFromScene, sceneFromLegacy } from './scene/migrate'

/*
 * Read only after a rollback to an older build that saved the project
 * (storage.ts toRecord): loaded then, so the home page does not carry the
 * merge.
 */

/**
 * The scene with what an older build changed since it was stored: the
 * groups and nodes as that build left them, against those the scene was
 * stored with, made on the scene (a merge, its side winning a clash). The
 * new sets and pictures, their state and files, deletions and titles come
 * in; everything they have no place for stays as the scene has it.
 */
export function withLegacyChanges(scene: Scene, now: Scene): Scene {
  const was = legacyFromScene(scene)
  const base = sceneFromLegacy(was.groups, was.nodes)
  const merged = mergeScenes(base, scene, now, true)
  return merged === CONFLICT ? now : merged
}
