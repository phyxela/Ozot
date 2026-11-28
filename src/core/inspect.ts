import { basicHandler } from '../handlers/basic'
import { detectFormat } from './detect'
import { FORMATS } from './formats'
import type { Finding, FileInput, Handler, Inventory, Severity } from './types'

/** All registered handlers. Format-specific handlers (image, docx, pdf) are added in later milestones. */
export const HANDLERS: Handler[] = [basicHandler]

const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, warning: 1, info: 2 }

/** Build the inventory for a file by running every handler that applies to its real format. */
export async function inspect(input: FileInput, handlers: Handler[] = HANDLERS): Promise<Inventory> {
  const format = FORMATS[detectFormat(input.bytes)]
  const applicable = handlers.filter((h) => h.formats === 'all' || h.formats.includes(format.id))

  const findings: Finding[] = []
  for (const handler of applicable) {
    findings.push(...(await handler.inspect(input, format)))
  }
  findings.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])

  const specific = applicable.find((h) => h.formats !== 'all')
  return {
    file: input.facts,
    format,
    findings,
    handler: specific?.id ?? basicHandler.id,
  }
}
