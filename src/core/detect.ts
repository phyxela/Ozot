import type { FormatId } from './types'

/**
 * Detect a file's real format from its bytes ("magic numbers"), ignoring its name.
 * A renamed file can't fool this, which is itself a useful finding.
 */
export function detectFormat(bytes: Uint8Array): FormatId {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'jpeg'
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png'
  if (ascii(bytes, 0, 6) === 'GIF87a' || ascii(bytes, 0, 6) === 'GIF89a') return 'gif'
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'webp'
  if (ascii(bytes, 0, 5) === '%PDF-') return 'pdf'
  if (ascii(bytes, 4, 4) === 'ftyp') return detectIsoBmff(bytes)
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return detectZipFlavour(bytes)
  return 'unknown'
}

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'])

/** HEIC and AVIF share a container (ISO BMFF); the "brands" in the ftyp box tell them apart. */
function detectIsoBmff(bytes: Uint8Array): FormatId {
  const boxSize = readUint32(bytes, 0)
  const end = Math.min(boxSize || 32, bytes.length)
  const brands = [ascii(bytes, 8, 4)]
  for (let i = 16; i + 4 <= end; i += 4) brands.push(ascii(bytes, i, 4))
  if (brands.includes('avif') || brands.includes('avis')) return 'avif'
  if (brands.some((b) => HEIC_BRANDS.has(b))) return 'heic'
  return 'unknown'
}

/**
 * Office files are ZIP archives. Their internal file names (stored as plain text in the
 * archive) reveal which kind: Word keeps its content under "word/", Excel under "xl/", etc.
 */
function detectZipFlavour(bytes: Uint8Array): FormatId {
  const hasContentTypes = indexOfAscii(bytes, '[Content_Types].xml') !== -1
  if (hasContentTypes) {
    if (indexOfAscii(bytes, 'word/') !== -1) return 'docx'
    if (indexOfAscii(bytes, 'xl/') !== -1) return 'xlsx'
    if (indexOfAscii(bytes, 'ppt/') !== -1) return 'pptx'
  }
  return 'zip'
}

function startsWith(bytes: Uint8Array, sig: number[]): boolean {
  if (bytes.length < sig.length) return false
  return sig.every((b, i) => bytes[i] === b)
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  if (offset + length > bytes.length) return ''
  return String.fromCharCode(...bytes.subarray(offset, offset + length))
}

function readUint32(bytes: Uint8Array, offset: number): number {
  if (offset + 4 > bytes.length) return 0
  return ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0
}

export function indexOfAscii(bytes: Uint8Array, needle: string): number {
  const n = needle.length
  const first = needle.charCodeAt(0)
  outer: for (let i = 0; i + n <= bytes.length; i++) {
    if (bytes[i] !== first) continue
    for (let j = 1; j < n; j++) if (bytes[i + j] !== needle.charCodeAt(j)) continue outer
    return i
  }
  return -1
}
