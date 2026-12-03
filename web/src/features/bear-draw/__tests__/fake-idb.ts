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
 * IndexedDB for tests that use several databases at once (jsdom has none):
 * databases with versions, stores with a key path and indexes, and
 * transactions that run one after another per database in the order they
 * were made, as a browser runs two tabs' writes. A transaction stays open
 * while its requests keep coming in the callbacks of earlier ones; a failed
 * request aborts it and undoes its writes. Tests can hold the transactions
 * of a store (to look at the state between two steps) or make its next
 * write fail.
 */

type Row = Record<string, unknown>
type StoreData = {
  keyPath: string
  indexes: Map<string, string>
  rows: Map<string, Row>
}
type DbData = {
  version: number
  stores: Map<string, StoreData>
  name: string
  /** Transactions not started yet, in the order they were made. */
  queue: { scope: string[]; start: () => void }[]
  busy: boolean
}

/** Rows are copied in and out; files (immutable) are shared. */
function copy<T>(x: T): T {
  if (x instanceof Blob || x === null || typeof x !== 'object') return x
  if (Array.isArray(x)) return x.map(copy) as T
  const out: Row = {}
  for (const [k, v] of Object.entries(x as Row)) out[k] = copy(v)
  return out as T
}

const later = (fn: () => void) => setTimeout(fn, 0)

function storeIn(data: DbData | undefined, name: string): StoreData {
  const s = data?.stores.get(name)
  if (!s) throw new DOMException(name, 'NotFoundError')
  return s
}

class Req<T = unknown> extends EventTarget {
  result: T | undefined = undefined
  error: DOMException | null = null
  transaction: unknown = null
}

export function fakeIdb() {
  const dbs = new Map<string, DbData>()
  const held = new Set<string>()
  const failing = new Set<string>()
  const unreadable = new Set<string>()

  /**
   * Starts the first transaction not held, nor behind a held one on a
   * store they share: one runs at a time, in the order they were made.
   */
  const pump = (data: DbData) => {
    if (data.busy) return
    const blocked = new Set<string>()
    for (const [i, tx] of data.queue.entries()) {
      const waits = tx.scope.some(
        (s) => held.has(`${data.name}/${s}`) || blocked.has(s)
      )
      if (waits) {
        for (const s of tx.scope) blocked.add(s)
        continue
      }
      data.queue.splice(i, 1)
      data.busy = true
      tx.start()
      return
    }
  }

  function connection(name: string, data: DbData) {
    return {
      name,
      get version() {
        return data.version
      },
      get objectStoreNames() {
        return [...data.stores.keys()]
      },
      close: () => undefined,
      addEventListener: () => undefined,
      createObjectStore(store: string, opts: { keyPath: string }) {
        const s: StoreData = {
          keyPath: opts.keyPath,
          indexes: new Map(),
          rows: new Map(),
        }
        data.stores.set(store, s)
        return {
          createIndex: (index: string, keyPath: string) =>
            void s.indexes.set(index, keyPath),
        }
      },
      transaction(
        names: string | string[],
        mode: IDBTransactionMode = 'readonly'
      ) {
        const scope = typeof names === 'string' ? [names] : [...names]
        for (const s of scope) {
          if (!data.stores.has(s)) throw new DOMException(s, 'NotFoundError')
        }
        return transaction(name, data, scope, mode)
      },
    }
  }

  function transaction(
    dbName: string,
    data: DbData,
    scope: string[],
    mode: IDBTransactionMode
  ) {
    const tx = Object.assign(new EventTarget(), {
      error: null as DOMException | null,
      mode,
      objectStore: (s: string) => storeOf(s),
      abort: () => abort(new DOMException('aborted', 'AbortError')),
    })
    type Pending = { req: Req; run: () => unknown }
    const pending: Pending[] = []
    let state: 'waiting' | 'active' | 'done' = 'waiting'
    let undo: Map<string, Map<string, Row>> | null = null

    const enqueue = (run: () => unknown) => {
      if (state === 'done') {
        throw new DOMException('finished', 'TransactionInactiveError')
      }
      const req = new Req()
      req.transaction = tx
      pending.push({ req, run })
      return req
    }

    function finish(event: 'complete' | 'abort') {
      state = 'done'
      later(() => {
        tx.dispatchEvent(new Event(event))
        data.busy = false
        pump(data)
      })
    }

    function abort(error: DOMException) {
      if (state === 'done') return
      if (undo) for (const [s, rows] of undo) storeIn(data, s).rows = rows
      tx.error = error
      for (const { req } of pending.splice(0)) {
        req.error = new DOMException('aborted', 'AbortError')
        later(() => req.dispatchEvent(new Event('error')))
      }
      finish('abort')
    }

    function step() {
      if (state !== 'active') return
      const next = pending.shift()
      if (!next) {
        finish('complete')
        return
      }
      try {
        next.req.result = next.run()
      } catch (error) {
        next.req.error = error as DOMException
        const ev = new Event('error', { cancelable: true })
        next.req.dispatchEvent(ev)
        if (!ev.defaultPrevented) abort(next.req.error)
        return
      }
      next.req.dispatchEvent(new Event('success'))
      later(step)
    }

    function start() {
      state = 'active'
      if (mode === 'readwrite') {
        undo = new Map(scope.map((s) => [s, new Map(storeIn(data, s).rows)]))
      }
      later(step)
    }

    const read = (s: string) => {
      if (unreadable.delete(`${dbName}/${s}`)) {
        throw new DOMException('unreadable', 'UnknownError')
      }
    }

    const write = (s: string) => {
      if (mode !== 'readwrite') throw new DOMException(s, 'ReadOnlyError')
      if (failing.delete(`${dbName}/${s}`)) {
        throw new DOMException('full', 'QuotaExceededError')
      }
    }

    function storeOf(s: string) {
      if (!scope.includes(s)) throw new DOMException(s, 'NotFoundError')
      const rows = () => storeIn(data, s).rows
      const keyOf = (row: Row) => row[storeIn(data, s).keyPath] as string
      return {
        get: (key: string) =>
          enqueue(() => {
            read(s)
            return copy(rows().get(key))
          }),
        getAll: () =>
          enqueue(() => {
            read(s)
            return [...rows().values()].map(copy)
          }),
        put: (row: Row) =>
          enqueue(() => {
            write(s)
            rows().set(keyOf(row), copy(row))
            return keyOf(row)
          }),
        add: (row: Row) =>
          enqueue(() => {
            write(s)
            if (rows().has(keyOf(row))) {
              throw new DOMException('exists', 'ConstraintError')
            }
            rows().set(keyOf(row), copy(row))
            return keyOf(row)
          }),
        delete: (key: string) =>
          enqueue(() => {
            write(s)
            rows().delete(key)
          }),
        index: (index: string) => ({
          getAll: (value: unknown) =>
            enqueue(() => {
              const path = storeIn(data, s).indexes.get(index) ?? index
              return [...rows().values()]
                .filter((r) => r[path] === value)
                .map(copy)
            }),
        }),
      }
    }

    data.queue.push({ scope, start })
    queueMicrotask(() => pump(data))
    return tx
  }

  const factory = {
    open(name: string, version?: number) {
      const req = new Req()
      later(() => {
        let data = dbs.get(name)
        const want = version ?? data?.version ?? 1
        if (data && want < data.version) {
          req.error = new DOMException(`${name} is newer`, 'VersionError')
          req.dispatchEvent(new Event('error'))
          return
        }
        if (!data) {
          data = {
            name,
            version: 0,
            stores: new Map(),
            queue: [],
            busy: false,
          }
          dbs.set(name, data)
        }
        req.result = connection(name, data)
        if (want > data.version) {
          data.version = want
          req.dispatchEvent(new Event('upgradeneeded'))
        }
        req.dispatchEvent(new Event('success'))
      })
      return req
    },
  }

  return {
    indexedDB: factory as unknown as IDBFactory,
    /** The rows of a store as stored (empty when there is none yet). */
    rows(db: string, store: string): Row[] {
      return [...(dbs.get(db)?.stores.get(store)?.rows.values() ?? [])].map(
        copy
      )
    },
    /** Changes a stored row in place. */
    patch(db: string, store: string, key: string, fields: Row) {
      const rows = storeIn(dbs.get(db), store).rows
      rows.set(key, { ...rows.get(key), ...fields })
    },
    versionOf: (db: string) => dbs.get(db)?.version ?? null,
    /** Transactions of a database made and not started yet. */
    queued: (db: string) => dbs.get(db)?.queue.length ?? 0,
    /** Empties every store, keeping databases and versions (modules keep their connections). */
    clear() {
      for (const data of dbs.values()) {
        for (const s of data.stores.values()) s.rows.clear()
      }
      held.clear()
      failing.clear()
      unreadable.clear()
    },
    /** Transactions on this store wait until the returned release is called. */
    hold(db: string, store: string): () => void {
      held.add(`${db}/${store}`)
      return () => {
        held.delete(`${db}/${store}`)
        for (const data of dbs.values()) pump(data)
      }
    },
    /** The next whole-store read of this store fails. */
    failNextRead(db: string, store: string) {
      unreadable.add(`${db}/${store}`)
    },
    /** The next write to this store fails as a full disk does. */
    failNextWrite(db: string, store: string) {
      failing.add(`${db}/${store}`)
    },
  }
}
