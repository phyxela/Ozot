import { DEEP_FORMATS, extensionOf, FORMATS, PLANNED_FORMATS } from '../core/formats'
import type { Finding, FormatInfo, Handler } from '../core/types'

/**
 * Checks that apply to every file, whatever its format:
 * - the name lies about the real type
 * - the name itself reveals a date/time
 * - whether Ozot can look deeper yet
 */
export const basicHandler: Handler = {
  id: 'basic',
  formats: 'all',

  async inspect(input, format) {
    const findings: Finding[] = []
    const { name } = input.facts
    const ext = extensionOf(name)

    const mismatch = extensionMismatch(ext, format)
    if (mismatch) findings.push(mismatch)

    const stamp = dateInName(name)
    if (stamp) {
      findings.push({
        id: 'basic.name-date',
        category: 'history',
        severity: 'info',
        title: 'The file name contains a date',
        explanation: `The name "${name}" includes ${stamp.human}. Whoever receives it can tell when it was created, even if the hidden data is removed. Consider renaming it before sharing.`,
        raw: { 'Matched text': stamp.match },
      })
    }

    if (format.id === 'unknown') {
      findings.push({
        id: 'basic.unknown-format',
        category: 'file',
        severity: 'info',
        title: 'Ozot doesn’t recognise this type of file',
        explanation: 'Ozot couldn’t identify this file from its contents, so it can’t check it for hidden data yet.',
      })
    } else if (DEEP_FORMATS.includes(format.id)) {
      // A format-specific handler reports on this file.
    } else if (PLANNED_FORMATS.includes(format.id)) {
      findings.push({
        id: 'basic.deep-pending',
        category: 'file',
        severity: 'info',
        title: 'Deep inspection is coming soon',
        explanation: `Ozot recognised this ${format.label.toLowerCase()}. Checks for location, author, edit history and other hidden data are being built and will show up here.`,
      })
    } else {
      findings.push({
        id: 'basic.not-planned',
        category: 'file',
        severity: 'info',
        title: 'This format isn’t supported yet',
        explanation: `Ozot recognised this ${format.label.toLowerCase()}, but doesn’t check this format for hidden data yet.`,
      })
    }

    return findings
  },
}

function extensionMismatch(ext: string, format: FormatInfo): Finding | null {
  if (format.id === 'unknown' || !ext) return null
  if (format.extensions.includes(ext)) return null

  const claimed = Object.values(FORMATS).find((f) => f.extensions.includes(ext))
  const claimedLabel = claimed ? `a ${claimed.label}` : `a “.${ext}” file`
  return {
    id: 'basic.extension-mismatch',
    category: 'file',
    severity: 'warning',
    title: 'The file name doesn’t match what’s inside',
    explanation: `The name says it’s ${claimedLabel}, but its contents show it’s actually a ${format.label}. It may have been renamed. Some apps will refuse to open it, and it could be hiding what it really is.`,
    raw: { 'Name extension': `.${ext}`, 'Detected format': format.label },
  }
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/**
 * Finds dates like the ones phones and screenshot tools put in names:
 * IMG_20240512_143022, Screenshot 2024-05-12 at 14.30.22, PXL_20240512…, 2024-05-12.
 */
export function dateInName(name: string): { match: string; human: string } | null {
  const re = /(?<!\d)(20\d{2}|19\d{2})[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?:[ _T\-]+(?:at[ _])?([01]\d|2[0-3])[.:\-_h]?([0-5]\d)(?:[.:\-_m]?([0-5]\d)\d{0,3})?)?(?!\d)/
  const m = re.exec(name)
  if (!m) return null
  const [match, y, mo, d, h, mi] = m
  let human = `the date ${Number(d)} ${MONTHS[Number(mo) - 1]} ${y}`
  if (h && mi) human += ` at ${h}:${mi}`
  return { match, human }
}
