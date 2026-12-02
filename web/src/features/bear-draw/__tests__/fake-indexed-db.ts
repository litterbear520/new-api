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

/*
 * Just enough of IndexedDB for lib/storage.ts (jsdom has none): one store,
 * its records kept in a map the test reads and writes directly. Requests
 * answer in microtasks; a transaction ends after them.
 */

export type Row = Record<string, unknown>

export function fakeIndexedDb(rows: Map<string, Row>) {
  const copy = <T>(x: T): T => structuredClone(x)
  const request = <T>(answer: () => T) => {
    const req = Object.assign(new EventTarget(), {
      result: undefined as T | undefined,
      error: null,
    })
    queueMicrotask(() => {
      req.result = answer()
      req.dispatchEvent(new Event('success'))
    })
    return req
  }
  const all = () => [...rows.values()].map(copy)
  const store = {
    get: (id: string) => request(() => copy(rows.get(id))),
    put: (row: Row) => void rows.set(row.id as string, copy(row)),
    delete: (id: string) => void rows.delete(id),
    getAll: () => request(all),
    index: () => ({
      getAll: (uid: number) =>
        request(() => all().filter((r) => r.uid === uid)),
    }),
  }
  const db = {
    transaction: () => {
      const tx = Object.assign(new EventTarget(), {
        error: null,
        objectStore: () => store,
      })
      setTimeout(() => tx.dispatchEvent(new Event('complete')), 0)
      return tx
    },
  }
  return { open: () => request(() => db) }
}
