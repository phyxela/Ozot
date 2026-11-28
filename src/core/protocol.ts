import type { Inventory } from './types'

/** Messages between the page and the inspection worker. */
export interface WorkerRequest {
  id: number
  file: File
}

export type WorkerResponse =
  | { id: number; ok: true; inventory: Inventory }
  | { id: number; ok: false; error: string }
