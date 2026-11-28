/**
 * IPTC-IIM reader (the older news-photo metadata format, stored by Photoshop and
 * many photo agencies). Records are: 0x1C, record number, dataset number, 2-byte length, data.
 */
import { decode } from './bytes'

export const IPTC_FIELDS: Record<number, string> = {
  5: 'Title',
  25: 'Keywords',
  80: 'Author',
  85: 'Author title',
  90: 'City',
  92: 'Sublocation',
  95: 'State / province',
  101: 'Country',
  105: 'Headline',
  110: 'Credit',
  115: 'Source',
  116: 'Copyright',
  118: 'Contact',
  120: 'Caption',
  122: 'Caption writer',
}

/** Dataset number (record 2) → values. */
export function parseIptc(b: Uint8Array): Map<number, string[]> {
  const out = new Map<number, string[]>()
  let utf8 = false
  let o = 0
  let n = 0
  while (o + 5 <= b.length && n++ < 10_000) {
    if (b[o] !== 0x1c) {
      o++
      continue
    }
    const record = b[o + 1]
    const dataset = b[o + 2]
    let len = (b[o + 3] << 8) | b[o + 4]
    let start = o + 5
    if (len & 0x8000) {
      // "extended" length: the next (len & 0x7fff) bytes hold the real length — rare; skip safely.
      const size = len & 0x7fff
      if (size > 4 || start + size > b.length) break
      len = 0
      for (let i = 0; i < size; i++) len = len * 256 + b[start + i]
      start += size
    }
    if (start + len > b.length) break
    const data = b.subarray(start, start + len)
    // Record 1, dataset 90: character set. ESC % G means UTF-8.
    if (record === 1 && dataset === 90 && data[0] === 0x1b && data[1] === 0x25 && data[2] === 0x47) utf8 = true
    if (record === 2 && IPTC_FIELDS[dataset]) {
      const value = (utf8 ? decode.utf8(data) : decodeGuess(data)).trim()
      if (value) out.set(dataset, [...(out.get(dataset) ?? []), value])
    }
    o = start + len
  }
  return out
}

/** Many files don't declare their charset: use UTF-8 when it's valid, Latin-1 otherwise. */
function decodeGuess(b: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b)
  } catch {
    return decode.latin1(b)
  }
}
