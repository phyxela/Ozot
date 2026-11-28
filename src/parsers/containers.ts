/**
 * Finds the metadata blocks inside each image format and the picture's real size.
 *
 * Each format wraps metadata differently:
 * - JPEG: "APP" segments before the image data (EXIF, XMP, IPTC, Content Credentials)
 * - PNG:  chunks (eXIf, tEXt, zTXt, iTXt, caBX)
 * - WebP: RIFF chunks (EXIF, XMP)
 * - HEIC/AVIF: ISO "boxes"; metadata are "items" located through the iinf and iloc boxes
 */
import {
  check,
  decode,
  fourcc,
  indexOfZero,
  inflateLimited,
  slice,
  startsWithAscii,
  u16,
  u24le,
  u32,
  u64be,
  u8,
} from './bytes'
import type { FormatId } from '../core/types'

export interface TextEntry {
  key: string
  value: string
}

export interface ImageMetadata {
  width?: number
  height?: number
  /** TIFF/EXIF block. */
  exif?: Uint8Array
  /** XMP packets (XML text). */
  xmp: string[]
  /** IPTC-IIM block (Photoshop / older news-photo metadata). */
  iptc?: Uint8Array
  /** PNG text chunks. */
  text: TextEntry[]
  /** Content Credentials (C2PA) data is present. */
  c2pa: boolean
  /** Part of the file couldn't be read. */
  damaged: boolean
}

const MAX_TEXT = 4 << 20 // 4 MB of decompressed text per chunk

export async function readImageMetadata(bytes: Uint8Array, format: FormatId): Promise<ImageMetadata> {
  const meta: ImageMetadata = { xmp: [], text: [], c2pa: false, damaged: false }
  try {
    switch (format) {
      case 'jpeg':
        readJpeg(bytes, meta)
        break
      case 'png':
        await readPng(bytes, meta)
        break
      case 'webp':
        readWebp(bytes, meta)
        break
      case 'heic':
      case 'avif':
        readIsoBmff(bytes, meta)
        break
    }
  } catch {
    meta.damaged = true
  }
  return meta
}

// ---------------------------------------------------------------- JPEG

const EXIF_HEADER = 'Exif\0\0'
const XMP_HEADER = 'http://ns.adobe.com/xap/1.0/\0'
const XMP_EXT_HEADER = 'http://ns.adobe.com/xmp/extension/\0'
const PHOTOSHOP_HEADER = 'Photoshop 3.0\0'

function readJpeg(b: Uint8Array, meta: ImageMetadata) {
  check(b[0] === 0xff && b[1] === 0xd8, 'not a JPEG')
  let o = 2
  const extended = new Map<string, { total: number; parts: Map<number, Uint8Array> }>()

  while (o + 4 <= b.length) {
    if (b[o] !== 0xff) {
      o++ // tolerate padding / garbage between segments
      continue
    }
    const marker = b[o + 1]
    if (marker === 0xff) {
      o++
      continue
    }
    // Markers without a length
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      o += 2
      continue
    }
    if (marker === 0xd9 || marker === 0xda) break // end of image / start of image data
    const len = u16(b, o + 2, false)
    check(len >= 2, 'bad segment length')
    const body = slice(b, o + 4, len - 2)

    if (marker === 0xe1 && startsWithAscii(body, 0, EXIF_HEADER) && !meta.exif) {
      meta.exif = body.subarray(EXIF_HEADER.length)
    } else if (marker === 0xe1 && startsWithAscii(body, 0, XMP_HEADER)) {
      meta.xmp.push(decode.utf8(body.subarray(XMP_HEADER.length)))
    } else if (marker === 0xe1 && startsWithAscii(body, 0, XMP_EXT_HEADER)) {
      // Extended XMP: split across segments, identified by a 32-char GUID.
      const p = XMP_EXT_HEADER.length
      const guid = decode.latin1(slice(body, p, 32))
      const total = u32(body, p + 32, false)
      const offset = u32(body, p + 36, false)
      if (total <= MAX_TEXT) {
        const entry = extended.get(guid) ?? { total, parts: new Map() }
        entry.parts.set(offset, body.subarray(p + 40))
        extended.set(guid, entry)
      }
    } else if (marker === 0xed && startsWithAscii(body, 0, PHOTOSHOP_HEADER)) {
      const iptc = findPhotoshopIptc(body.subarray(PHOTOSHOP_HEADER.length))
      if (iptc) meta.iptc = iptc
    } else if (marker === 0xeb && containsAscii(body, 'c2pa')) {
      meta.c2pa = true
    } else if (isStartOfFrame(marker) && meta.width === undefined) {
      meta.height = u16(body, 1, false)
      meta.width = u16(body, 3, false)
    }
    o += 2 + len
  }

  for (const { total, parts } of extended.values()) {
    const joined = new Uint8Array(total)
    for (const [offset, part] of parts) {
      if (offset + part.length <= total) joined.set(part, offset)
    }
    meta.xmp.push(decode.utf8(joined))
  }
}

function isStartOfFrame(m: number) {
  return m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc
}

/** Photoshop "image resource blocks" (8BIM); resource 0x0404 holds IPTC data. */
function findPhotoshopIptc(b: Uint8Array): Uint8Array | undefined {
  let o = 0
  while (o + 12 <= b.length) {
    if (!startsWithAscii(b, o, '8BIM')) return undefined
    const id = u16(b, o + 4, false)
    const nameLen = u8(b, o + 6)
    let p = o + 6 + 1 + nameLen
    if (p % 2) p++ // name is padded to even length
    const size = u32(b, p, false)
    const data = slice(b, p + 4, size)
    if (id === 0x0404) return data
    o = p + 4 + size + (size % 2)
  }
  return undefined
}

/** Picture size of an embedded JPEG (used for thumbnails). */
export function jpegSize(b: Uint8Array): { width: number; height: number } | undefined {
  const meta: ImageMetadata = { xmp: [], text: [], c2pa: false, damaged: false }
  try {
    readJpeg(b, meta)
  } catch {
    return undefined
  }
  return meta.width && meta.height ? { width: meta.width, height: meta.height } : undefined
}

// ---------------------------------------------------------------- PNG

async function readPng(b: Uint8Array, meta: ImageMetadata) {
  let o = 8
  let chunks = 0
  while (o + 12 <= b.length && chunks++ < 10_000) {
    const len = u32(b, o, false)
    const type = fourcc(b, o + 4)
    const data = slice(b, o + 8, len)
    switch (type) {
      case 'IHDR':
        meta.width = u32(data, 0, false)
        meta.height = u32(data, 4, false)
        break
      case 'eXIf':
        meta.exif ??= startsWithAscii(data, 0, EXIF_HEADER) ? data.subarray(6) : data
        break
      case 'tEXt': {
        const z = indexOfZero(data, 0)
        if (z > 0) addPngText(meta, decode.latin1(data.subarray(0, z)), decode.latin1(data.subarray(z + 1)))
        break
      }
      case 'zTXt': {
        const z = indexOfZero(data, 0)
        if (z > 0) {
          const value = await inflateLimited(data.subarray(z + 2), MAX_TEXT)
          addPngText(meta, decode.latin1(data.subarray(0, z)), decode.latin1(value))
        }
        break
      }
      case 'iTXt': {
        // keyword \0 compressed method lang \0 translated \0 text
        const z1 = indexOfZero(data, 0)
        if (z1 <= 0) break
        const compressed = u8(data, z1 + 1) === 1
        const z2 = indexOfZero(data, z1 + 3)
        const z3 = z2 >= 0 ? indexOfZero(data, z2 + 1) : -1
        if (z3 < 0) break
        let body = data.subarray(z3 + 1)
        if (compressed) body = await inflateLimited(body, MAX_TEXT)
        addPngText(meta, decode.latin1(data.subarray(0, z1)), decode.utf8(body))
        break
      }
      case 'caBX':
        meta.c2pa = true
        break
      case 'IEND':
        return
    }
    o += 12 + len
  }
}

const MAX_TOTAL_TEXT = 16 << 20 // across all chunks, so many small bombs can't add up

function addPngText(meta: ImageMetadata, key: string, value: string) {
  const used = meta.text.reduce((n, t) => n + t.value.length, 0) + meta.xmp.reduce((n, x) => n + x.length, 0)
  check(used + value.length <= MAX_TOTAL_TEXT, 'too much text')
  if (key === 'XML:com.adobe.xmp') meta.xmp.push(value)
  else meta.text.push({ key, value })
}

// ---------------------------------------------------------------- WebP

function readWebp(b: Uint8Array, meta: ImageMetadata) {
  const riffEnd = Math.min(b.length, 8 + u32(b, 4, true))
  let o = 12
  while (o + 8 <= riffEnd) {
    const type = fourcc(b, o)
    const len = u32(b, o + 4, true)
    const data = slice(b, o + 8, len)
    switch (type) {
      case 'VP8X':
        meta.width = u24le(data, 4) + 1
        meta.height = u24le(data, 7) + 1
        break
      case 'VP8 ':
        if (meta.width === undefined) {
          meta.width = u16(data, 6, true) & 0x3fff
          meta.height = u16(data, 8, true) & 0x3fff
        }
        break
      case 'VP8L':
        if (meta.width === undefined) {
          const bits = u32(data, 1, true)
          meta.width = (bits & 0x3fff) + 1
          meta.height = ((bits >>> 14) & 0x3fff) + 1
        }
        break
      case 'EXIF':
        meta.exif = startsWithAscii(data, 0, EXIF_HEADER) ? data.subarray(6) : data
        break
      case 'XMP ':
        meta.xmp.push(decode.utf8(data))
        break
    }
    o += 8 + len + (len % 2) // chunks are padded to even size
  }
}

// ---------------------------------------------------------------- HEIC / AVIF (ISO BMFF)

interface Box {
  type: string
  start: number
  /** Start of the box content (after header). */
  body: number
  end: number
}

function* boxes(b: Uint8Array, start: number, end: number): Generator<Box> {
  let o = start
  let n = 0
  while (o + 8 <= end && n++ < 10_000) {
    let size = u32(b, o, false)
    const type = fourcc(b, o + 4)
    let header = 8
    if (size === 1) {
      size = u64be(b, o + 8)
      header = 16
    } else if (size === 0) {
      size = end - o
    }
    check(size >= header && o + size <= end, 'bad box size')
    yield { type, start: o, body: o + header, end: o + size }
    o += size
  }
}

interface ItemLocation {
  method: number
  baseOffset: number
  extents: { offset: number; length: number }[]
}

function readIsoBmff(b: Uint8Array, meta: ImageMetadata) {
  const metaBox = [...boxes(b, 0, b.length)].find((x) => x.type === 'meta')
  check(!!metaBox, 'no meta box')
  // meta is a "full box": 4 bytes of version/flags before its children.
  const children = [...boxes(b, metaBox.body + 4, metaBox.end)]

  const itemTypes = new Map<number, { type: string; contentType: string }>()
  const locations = new Map<number, ItemLocation>()
  let idat: Box | undefined

  for (const box of children) {
    if (box.type === 'iinf') readIinf(b, box, itemTypes)
    else if (box.type === 'iloc') readIloc(b, box, locations)
    else if (box.type === 'idat') idat = box
    else if (box.type === 'iprp') {
      // Picture size: the largest "ispe" (image spatial extents) property.
      for (const p of boxes(b, box.body, box.end)) {
        if (p.type !== 'ipco') continue
        for (const prop of boxes(b, p.body, p.end)) {
          if (prop.type !== 'ispe') continue
          const w = u32(b, prop.body + 4, false)
          const h = u32(b, prop.body + 8, false)
          if (!meta.width || w * h > meta.width * (meta.height ?? 0)) {
            meta.width = w
            meta.height = h
          }
        }
      }
    }
  }

  const itemData = (id: number): Uint8Array | undefined => {
    const loc = locations.get(id)
    if (!loc || loc.extents.length === 0) return undefined
    const base = loc.method === 1 ? (idat?.body ?? -1) : 0
    if (base < 0 || loc.method > 1) return undefined
    const parts = loc.extents.map((e) => slice(b, base + loc.baseOffset + e.offset, e.length))
    if (parts.length === 1) return parts[0]
    const total = parts.reduce((n, p) => n + p.length, 0)
    check(total <= 64 << 20, 'item too large')
    const joined = new Uint8Array(total)
    let o = 0
    for (const p of parts) {
      joined.set(p, o)
      o += p.length
    }
    return joined
  }

  for (const [id, { type, contentType }] of itemTypes) {
    if (type === 'Exif') {
      const data = itemData(id)
      if (!data) continue
      // First 4 bytes: offset from here to the TIFF header.
      const skip = u32(data, 0, false)
      meta.exif ??= slice(data, 4 + skip, data.length - 4 - skip)
    } else if (type === 'mime' && contentType.includes('rdf+xml')) {
      const data = itemData(id)
      if (data) meta.xmp.push(decode.utf8(data))
    } else if (type === 'mime' && contentType.includes('c2pa')) {
      meta.c2pa = true
    }
  }
}

function readIinf(b: Uint8Array, box: Box, out: Map<number, { type: string; contentType: string }>) {
  const version = u8(b, box.body)
  const start = box.body + 4 + (version === 0 ? 2 : 4)
  for (const infe of boxes(b, start, box.end)) {
    if (infe.type !== 'infe') continue
    const v = u8(b, infe.body)
    if (v < 2) continue
    let p = infe.body + 4
    const id = v === 2 ? u16(b, p, false) : u32(b, p, false)
    p += v === 2 ? 2 : 4
    p += 2 // protection index
    const type = fourcc(b, p)
    p += 4
    let contentType = ''
    if (type === 'mime') {
      const nameEnd = indexOfZero(b, p, infe.end)
      if (nameEnd >= 0) {
        const ctEnd = indexOfZero(b, nameEnd + 1, infe.end)
        contentType = decode.latin1(b.subarray(nameEnd + 1, ctEnd >= 0 ? ctEnd : infe.end))
      }
    }
    out.set(id, { type, contentType })
  }
}

function readIloc(b: Uint8Array, box: Box, out: Map<number, ItemLocation>) {
  let p = box.body
  const version = u8(b, p)
  p += 4
  const sizes = u16(b, p, false)
  p += 2
  const offsetSize = sizes >> 12
  const lengthSize = (sizes >> 8) & 0xf
  const baseOffsetSize = (sizes >> 4) & 0xf
  const indexSize = version === 1 || version === 2 ? sizes & 0xf : 0
  const readN = (size: number): number => {
    let v = 0
    if (size === 4) v = u32(b, p, false)
    else if (size === 8) v = u64be(b, p)
    else check(size === 0, 'bad iloc field size')
    p += size
    return v
  }
  const count = version < 2 ? u16(b, p, false) : u32(b, p, false)
  p += version < 2 ? 2 : 4
  check(count <= 100_000, 'too many items')
  for (let i = 0; i < count; i++) {
    const id = version < 2 ? u16(b, p, false) : u32(b, p, false)
    p += version < 2 ? 2 : 4
    let method = 0
    if (version === 1 || version === 2) {
      method = u16(b, p, false) & 0xf
      p += 2
    }
    p += 2 // data reference index
    const baseOffset = readN(baseOffsetSize)
    const extentCount = u16(b, p, false)
    p += 2
    const extents: ItemLocation['extents'] = []
    for (let e = 0; e < extentCount; e++) {
      readN(indexSize)
      const offset = readN(offsetSize)
      const length = readN(lengthSize)
      extents.push({ offset, length })
    }
    out.set(id, { method, baseOffset, extents })
  }
}

function containsAscii(b: Uint8Array, needle: string): boolean {
  const limit = Math.min(b.length, 4096) - needle.length
  for (let i = 0; i <= limit; i++) if (startsWithAscii(b, i, needle)) return true
  return false
}
