import type { WorkerRequest, WorkerResponse } from './protocol'
import type { Inventory } from './types'

/**
 * Largest file Ozot will read. Files are read fully into memory on the user's device;
 * beyond this, a browser tab can run out of memory and crash.
 */
export const MAX_FILE_SIZE = 512 * 1024 * 1024

/** If the worker hasn't answered by then, it's stuck (e.g. a file built to hang a parser). */
const INSPECT_TIMEOUT_MS = 60_000

interface Pending {
  resolve: (inv: Inventory) => void
  reject: (err: Error) => void
  timer: ReturnType<typeof setTimeout>
}

/** Promise-based wrapper around the inspection worker. Restarts the worker if it crashes or hangs. */
export class InspectorClient {
  private worker!: Worker
  private nextId = 1
  private pending = new Map<number, Pending>()

  constructor() {
    this.start()
  }

  private start() {
    this.worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data
      const entry = this.pending.get(msg.id)
      if (!entry) return
      this.pending.delete(msg.id)
      clearTimeout(entry.timer)
      if (msg.ok) entry.resolve(msg.inventory)
      else entry.reject(new Error(msg.error))
    }
    this.worker.onerror = (event) => {
      event.preventDefault()
      this.restart(new Error('Something went wrong while reading the file.'))
    }
  }

  /** Kill the worker, fail everything in flight, and start a fresh one. */
  private restart(error: Error) {
    this.worker.terminate()
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer)
      entry.reject(error)
    }
    this.pending.clear()
    this.start()
  }

  inspect(file: File): Promise<Inventory> {
    if (file.size > MAX_FILE_SIZE) {
      return Promise.reject(
        new Error(`This file is ${Math.round(file.size / 1024 / 1024)} MB. Ozot can read files up to ${MAX_FILE_SIZE / 1024 / 1024} MB.`),
      )
    }
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => this.restart(new Error('Reading this file took too long, so Ozot stopped.')),
        INSPECT_TIMEOUT_MS,
      )
      this.pending.set(id, { resolve, reject, timer })
      const request: WorkerRequest = { id, file }
      this.worker.postMessage(request)
    })
  }
}
