/**
 * Runs inspection off the main thread so large files never freeze the page.
 * Everything happens here, in the browser — there is no server.
 */
import { inspect } from './inspect'
import type { WorkerRequest, WorkerResponse } from './protocol'

// Typed narrowly so this file compiles alongside the DOM types used by the rest of the app.
const ctx = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
  postMessage(message: WorkerResponse): void
}

ctx.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, file } = event.data
  let response: WorkerResponse
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    const inventory = await inspect({
      bytes,
      facts: {
        name: file.name,
        size: file.size,
        declaredType: file.type,
        lastModified: file.lastModified,
      },
    })
    response = { id, ok: true, inventory }
  } catch (err) {
    response = { id, ok: false, error: err instanceof Error ? err.message : String(err) }
  }
  ctx.postMessage(response)
}
