/**
 * Core data model for Ozot.
 *
 * Every supported format has a Handler that turns a file into an Inventory.
 * The same inventory answers two questions:
 *   - "What does this file reveal?"   → findings
 *   - "What will a conversion lose?"  → LossReport (planned, then verified by re-inspecting the output)
 * See docs/PLAN.md.
 */

/** Stable identifiers for the formats Ozot knows how to recognise. */
export type FormatId =
  | 'jpeg'
  | 'png'
  | 'webp'
  | 'gif'
  | 'heic'
  | 'avif'
  | 'pdf'
  | 'docx'
  | 'xlsx'
  | 'pptx'
  | 'zip'
  | 'unknown'

export interface FormatInfo {
  id: FormatId
  /** Human name, e.g. "JPEG image". */
  label: string
  /** Typical extensions, lowercase, without the dot. */
  extensions: string[]
  mime: string
}

/**
 * How much a finding matters to the person sharing the file.
 * - critical: identifies a person or place, or exposes content they likely meant to remove
 * - warning:  reveals something personal or about how the file was made
 * - info:     neutral facts worth knowing
 */
export type Severity = 'critical' | 'warning' | 'info'

export type FindingCategory =
  | 'location'
  | 'identity'
  | 'device'
  | 'history'
  | 'hidden-content'
  | 'file'

export interface Finding {
  /** Stable id within a handler, e.g. "exif.gps". Used for cleaning options and diffs. */
  id: string
  category: FindingCategory
  severity: Severity
  /** Short title in plain language: "Exact location". */
  title: string
  /** One or two sentences a non-expert understands. */
  explanation: string
  /** Raw technical fields for experts (field name → value). */
  raw?: Record<string, string>
  /** An image hidden inside the file (e.g. an embedded preview), shown to the user. */
  preview?: { mime: string; bytes: Uint8Array; alt: string }
  /** An optional outside link. Only followed if the user clicks it. */
  link?: { href: string; label: string }
}

export interface FileFacts {
  name: string
  size: number
  /** The MIME type the browser/OS claims; may be empty or wrong. */
  declaredType: string
  lastModified: number
}

export interface Inventory {
  file: FileFacts
  /** Format detected from the file's bytes, not its name. */
  format: FormatInfo
  findings: Finding[]
  /** Which handler produced this inventory. */
  handler: string
}

/** What happens to one aspect of the file in a conversion. */
export type LossOutcome = 'kept' | 'approximated' | 'lost'

export interface LossItem {
  id: string
  outcome: LossOutcome
  title: string
  explanation: string
}

export interface LossReport {
  from: FormatId
  to: FormatId
  items: LossItem[]
}

/** Input passed to handlers: the file's bytes plus its facts. Workers can't keep File objects cheaply. */
export interface FileInput {
  bytes: Uint8Array
  facts: FileFacts
}

export interface Handler {
  /** Unique handler id, e.g. "basic", "image", "docx". */
  id: string
  /** Formats this handler can inspect, or 'all' for checks that apply to every file. */
  formats: FormatId[] | 'all'
  inspect(input: FileInput, format: FormatInfo): Promise<Finding[]>
  /** Formats this handler can convert to, given a source format. Later milestones. */
  targets?(from: FormatId): FormatId[]
  /** Predict what a conversion will keep or lose. Later milestones. */
  plan?(inventory: Inventory, to: FormatId): Promise<LossReport>
  /** Produce a cleaned copy with the chosen findings removed. Later milestones. */
  clean?(input: FileInput, findingIds: string[]): Promise<Uint8Array>
  /** Convert to another format. Later milestones. */
  convert?(input: FileInput, to: FormatId): Promise<Uint8Array>
}
