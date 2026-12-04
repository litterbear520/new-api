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
import { useEffect } from 'react'

/**
 * Opening a project: the composer gets the focus. (A message from the home
 * page is sent before the project opens; one left by startProject waits
 * in the box.)
 */
export function useFirstSend(projectId: string, focus: () => void): void {
  useEffect(() => {
    const timer = window.setTimeout(focus, 60)
    return () => window.clearTimeout(timer)
  }, [projectId, focus])
}
