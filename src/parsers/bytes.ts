/**
 * Bounds-checked byte reading.
 *
 * Every file Ozot opens is treated as hostile: offsets and lengths inside a file can point
 * anywhere. All reads go through these helpers, which throw a ParseError instead of reading
 * out of range, so a malformed file can only end a parse early — never crash or hang it.
 */

export class ParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ParseError'
  }
}

export function check(condition: boolean, message: string): asserts condition {
  if (!condition) throw new ParseError(message)
}

export function u8(b: Uint8Array, o: number): number {
  check(o >= 0 && o < b.length, 'read past end')
  return b[o]
}

export function u16(b: Uint8Array, o: number, little: boolean): number {
  check(o >= 0 && o + 2 <= b.length, 'read past end')
  return little ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]
}

export function u24be(b: Uint8Array, o: number): number {
  check(o >= 0 && o + 3 <= b.length, 'read past end')
  return (b[o] << 16) | (b[o + 1] << 8) | b[o + 2]
}

export function u24le(b: Uint8Array, o: number): number {
  check(o >= 0 && o + 3 <= b.length, 'read past end')
  return b[o] | (b[o + 1] << 8) | (b[o + 2] << 16)
}

export function u32(b: Uint8Array, o: number, little: boolean): number {
  check(o >= 0 && o + 4 <= b.length, 'read past end')
  const v = little
    ? b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)
    : (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]
  return v >>> 0
}

/** 64-bit unsigned as a JS number; throws if it can't be represented exactly. */
export function u64be(b: Uint8Array, o: number): number {
  const hi = u32(b, o, false)
  const lo = u32(b, o + 4, false)
  check(hi < 0x200000, 'value too large')
  return hi * 0x100000000 + lo
}

/** A checked sub-view (no copy). */
export function slice(b: Uint8Array, start: number, length: number): Uint8Array {
  check(start >= 0 && length >= 0 && start + length <= b.length, 'slice past end')
  return b.subarray(start, start + length)
}

/** Four ASCII characters, e.g. a box or chunk type. */
export function fourcc(b: Uint8Array, o: number): string {
  check(o >= 0 && o + 4 <= b.length, 'read past end')
  return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3])
}

export function startsWithAscii(b: Uint8Array, o: number, text: string): boolean {
  if (o < 0 || o + text.length > b.length) return false
  for (let i = 0; i < text.length; i++) if (b[o + i] !== text.charCodeAt(i)) return false
  return true
}

/** Index of the first zero byte at or after `from`, or -1. */
export function indexOfZero(b: Uint8Array, from: number, to = b.length): number {
  for (let i = Math.max(0, from); i < Math.min(to, b.length); i++) if (b[i] === 0) return i
  return -1
}

const latin1 = new TextDecoder('latin1')
const utf8 = new TextDecoder('utf-8')
const utf16le = new TextDecoder('utf-16le')
const utf16be = new TextDecoder('utf-16be')

export const decode = {
  latin1: (b: Uint8Array) => latin1.decode(b),
  utf8: (b: Uint8Array) => utf8.decode(b),
  utf16le: (b: Uint8Array) => utf16le.decode(b),
  utf16be: (b: Uint8Array) => utf16be.decode(b),
}

/** Trim trailing NULs and whitespace, collapse control characters. */
export function cleanText(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/\u0000+$/g, '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').trim()
}

/**
 * Inflate zlib data with a hard cap on output size, so a tiny compressed chunk
 * can't expand into gigabytes (a "zip bomb").
 */
export async function inflateLimited(data: Uint8Array, maxBytes: number): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'))
  const reader = stream.getReader()
  const parts: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.length
      check(total <= maxBytes, 'decompressed data too large')
      parts.push(value)
    }
  } finally {
    reader.cancel().catch(() => {})
  }
  const out = new Uint8Array(total)
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}
