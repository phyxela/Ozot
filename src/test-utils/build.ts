/**
 * Builders for test images with known metadata. Test-only: never imported by the app.
 */

export type TiffValue = { tag: number; type: number; data: number[] | string | Uint8Array }

export const T = { BYTE: 1, ASCII: 2, SHORT: 3, LONG: 4, RATIONAL: 5, UNDEFINED: 7 } as const

export const ascii = (tag: number, s: string): TiffValue => ({ tag, type: T.ASCII, data: s })
export const rational = (tag: number, ...v: number[]): TiffValue => ({ tag, type: T.RATIONAL, data: v })
export const short = (tag: number, ...v: number[]): TiffValue => ({ tag, type: T.SHORT, data: v })
export const undef = (tag: number, b: Uint8Array): TiffValue => ({ tag, type: T.UNDEFINED, data: b })
export const xp = (tag: number, s: string): TiffValue => {
  const b = new Uint8Array((s.length + 1) * 2)
  for (let i = 0; i < s.length; i++) {
    b[i * 2] = s.charCodeAt(i) & 0xff
    b[i * 2 + 1] = s.charCodeAt(i) >> 8
  }
  return { tag, type: T.BYTE, data: b }
}

const SIZE: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1 }

function encode(v: TiffValue, little: boolean): Uint8Array {
  if (typeof v.data === 'string') return new TextEncoder().encode(v.data + '\0')
  if (v.data instanceof Uint8Array) return v.data
  const out = new Uint8Array(v.data.length * SIZE[v.type])
  const dv = new DataView(out.buffer)
  v.data.forEach((n, i) => {
    if (v.type === T.SHORT) dv.setUint16(i * 2, n, little)
    else if (v.type === T.LONG) dv.setUint32(i * 4, n, little)
    else if (v.type === T.RATIONAL) {
      const den = 10000
      dv.setUint32(i * 8, Math.round(n * den), little)
      dv.setUint32(i * 8 + 4, den, little)
    } else out[i] = n
  })
  return out
}

export interface TiffSpec {
  little?: boolean
  ifd0?: TiffValue[]
  exif?: TiffValue[]
  gps?: TiffValue[]
  thumbnail?: Uint8Array
}

/** Build a TIFF/EXIF block. */
export function buildTiff(spec: TiffSpec): Uint8Array {
  const little = spec.little ?? true
  type Dir = { entries: (TiffValue & { bytes: Uint8Array; at?: number })[]; offset: number }
  const mk = (vals: TiffValue[] = []): Dir => ({
    entries: vals.map((v) => ({ ...v, bytes: encode(v, little) })),
    offset: 0,
  })
  const ifd0 = mk(spec.ifd0)
  const exif = spec.exif ? mk(spec.exif) : undefined
  const gps = spec.gps ? mk(spec.gps) : undefined
  const ifd1 = spec.thumbnail ? mk([]) : undefined
  const ptr = (tag: number): TiffValue & { bytes: Uint8Array } => ({ tag, type: T.LONG, data: [0], bytes: new Uint8Array(4) })
  if (exif) ifd0.entries.push(ptr(0x8769))
  if (gps) ifd0.entries.push(ptr(0x8825))
  if (ifd1) ifd1.entries.push(ptr(0x0201), ptr(0x0202))
  const dirs = [ifd0, exif, gps, ifd1].filter((d): d is Dir => !!d)
  for (const d of dirs) d.entries.sort((a, b) => a.tag - b.tag)

  let offset = 8
  for (const d of dirs) {
    d.offset = offset
    offset += 2 + d.entries.length * 12 + 4
    for (const e of d.entries) {
      if (e.bytes.length > 4) {
        e.at = offset
        offset += e.bytes.length + (e.bytes.length % 2)
      }
    }
  }
  const thumbAt = offset
  const total = offset + (spec.thumbnail?.length ?? 0)

  const setPtr = (d: Dir | undefined, tag: number, value: number) => {
    const e = d?.entries.find((x) => x.tag === tag)
    if (e) new DataView(e.bytes.buffer, e.bytes.byteOffset).setUint32(0, value, little)
  }
  setPtr(ifd0, 0x8769, exif?.offset ?? 0)
  setPtr(ifd0, 0x8825, gps?.offset ?? 0)
  setPtr(ifd1, 0x0201, thumbAt)
  setPtr(ifd1, 0x0202, spec.thumbnail?.length ?? 0)

  const out = new Uint8Array(total)
  const dv = new DataView(out.buffer)
  out.set(little ? [0x49, 0x49] : [0x4d, 0x4d], 0)
  dv.setUint16(2, 42, little)
  dv.setUint32(4, 8, little)
  for (const d of dirs) {
    dv.setUint16(d.offset, d.entries.length, little)
    d.entries.forEach((e, i) => {
      const p = d.offset + 2 + i * 12
      dv.setUint16(p, e.tag, little)
      dv.setUint16(p + 2, e.type, little)
      dv.setUint32(p + 4, e.bytes.length / SIZE[e.type], little)
      if (e.at !== undefined) {
        dv.setUint32(p + 8, e.at, little)
        out.set(e.bytes, e.at)
      } else out.set(e.bytes, p + 8)
    })
    const next = d === ifd0 && ifd1 ? ifd1.offset : 0
    dv.setUint32(d.offset + 2 + d.entries.length * 12, next, little)
  }
  if (spec.thumbnail) out.set(spec.thumbnail, thumbAt)
  return out
}

const enc = (s: string) => new TextEncoder().encode(s)
const latin = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))

export function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

function be16(n: number) {
  return new Uint8Array([n >> 8, n & 0xff])
}
function be32(n: number) {
  return new Uint8Array([n >>> 24, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff])
}
function le32(n: number) {
  return new Uint8Array([n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, n >>> 24])
}

// ---- JPEG

export function jpegSegment(marker: number, body: Uint8Array): Uint8Array {
  return concat(new Uint8Array([0xff, marker]), be16(body.length + 2), body)
}

export const exifSegment = (tiff: Uint8Array) => jpegSegment(0xe1, concat(latin('Exif\0\0'), tiff))
export const xmpSegment = (xml: string) => jpegSegment(0xe1, concat(latin('http://ns.adobe.com/xap/1.0/\0'), enc(xml)))

export function iptcSegment(fields: [number, string][]): Uint8Array {
  const records = concat(
    ...fields.map(([ds, value]) => {
      const v = enc(value)
      return concat(new Uint8Array([0x1c, 2, ds]), be16(v.length), v)
    }),
  )
  const resource = concat(latin('8BIM'), be16(0x0404), new Uint8Array([0, 0]), be32(records.length), records, records.length % 2 ? new Uint8Array([0]) : new Uint8Array())
  return jpegSegment(0xed, concat(latin('Photoshop 3.0\0'), resource))
}

/** A structurally valid (but image-less) JPEG with the given segments and size. */
export function buildJpeg(segments: Uint8Array[], width = 4032, height = 3024): Uint8Array {
  const sof = jpegSegment(0xc0, new Uint8Array([8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0]))
  return concat(new Uint8Array([0xff, 0xd8]), ...segments, sof, new Uint8Array([0xff, 0xd9]))
}

// ---- PNG

export function pngChunk(type: string, data: Uint8Array): Uint8Array {
  return concat(be32(data.length), latin(type), data, new Uint8Array(4))
}

export async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export function buildPng(chunks: Uint8Array[], width = 800, height = 600): Uint8Array {
  const ihdr = concat(be32(width), be32(height), new Uint8Array([8, 2, 0, 0, 0]))
  return concat(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', ihdr), ...chunks, pngChunk('IEND', new Uint8Array()))
}

export const tEXt = (key: string, value: string) => pngChunk('tEXt', concat(latin(key), new Uint8Array([0]), latin(value)))

export async function iTXt(key: string, value: string, compress: boolean): Promise<Uint8Array> {
  const body = compress ? await deflate(enc(value)) : enc(value)
  return pngChunk('iTXt', concat(latin(key), new Uint8Array([0, compress ? 1 : 0, 0, 0, 0]), body))
}

// ---- WebP

export function riffChunk(type: string, data: Uint8Array): Uint8Array {
  return concat(latin(type), le32(data.length), data, data.length % 2 ? new Uint8Array([0]) : new Uint8Array())
}

export function buildWebp(chunks: Uint8Array[], width = 1600, height = 1200): Uint8Array {
  const vp8x = new Uint8Array(10)
  vp8x[0] = 0x08 // EXIF flag
  const w = width - 1
  const h = height - 1
  vp8x.set([w & 0xff, (w >> 8) & 0xff, (w >> 16) & 0xff, h & 0xff, (h >> 8) & 0xff, (h >> 16) & 0xff], 4)
  const body = concat(latin('WEBP'), riffChunk('VP8X', vp8x), ...chunks)
  return concat(latin('RIFF'), le32(body.length), body)
}

// ---- HEIC (ISO BMFF)

function box(type: string, ...content: Uint8Array[]): Uint8Array {
  const body = concat(...content)
  return concat(be32(body.length + 8), latin(type), body)
}
const full = (version: number) => new Uint8Array([version, 0, 0, 0])

/** A HEIC file whose only metadata item is EXIF (with a 4-byte offset prefix, as the spec requires). */
export function buildHeic(tiff: Uint8Array, width = 4032, height = 3024): Uint8Array {
  const exifItem = concat(be32(0), tiff)
  const infe = (id: number, type: string) => box('infe', full(2), be16(id), be16(0), latin(type), new Uint8Array([0]))
  const iinf = box('iinf', full(0), be16(2), infe(1, 'hvc1'), infe(2, 'Exif'))
  const ispe = box('ispe', full(0), be32(width), be32(height))
  const iprp = box('iprp', box('ipco', ispe))
  const hdlr = box('hdlr', full(0), be32(0), latin('pict'), new Uint8Array(12), new Uint8Array([0]))
  const ftyp = box('ftyp', latin('heic'), be32(0), latin('mif1'), latin('heic'))

  // iloc v0: offset_size=4, length_size=4, base_offset_size=0; 2 items with 1 extent each.
  const ilocFor = (exifOffset: number) =>
    box(
      'iloc',
      full(0),
      new Uint8Array([0x44, 0x00]),
      be16(2),
      be16(1), be16(0), be16(1), be32(0), be32(0),
      be16(2), be16(0), be16(1), be32(exifOffset), be32(exifItem.length),
    )
  const metaFor = (exifOffset: number) => box('meta', full(0), hdlr, iinf, ilocFor(exifOffset), iprp)
  const metaLen = metaFor(0).length
  const exifOffset = ftyp.length + metaLen + 8 // inside mdat, after its header
  return concat(ftyp, metaFor(exifOffset), box('mdat', exifItem))
}
