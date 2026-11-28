/**
 * EXIF (TIFF structure) parser.
 *
 * EXIF data is a small TIFF file: a header, then "IFDs" (directories) of tagged entries.
 * IFD0 describes the main image and points to the EXIF and GPS directories; IFD1 usually
 * holds a small JPEG preview ("thumbnail").
 *
 * Hardening: every offset is bounds-checked, directories already visited are skipped
 * (no infinite loops), and entry counts and value sizes are capped.
 */
import { check, decode, slice, u16, u32 } from './bytes'

export interface TiffEntry {
  tag: number
  type: number
  count: number
  /** The raw value bytes, in the file's byte order. */
  data: Uint8Array
  little: boolean
}

export type Ifd = Map<number, TiffEntry>

export interface ExifData {
  ifd0: Ifd
  exif: Ifd
  gps: Ifd
  ifd1: Ifd
  /** Embedded preview image (JPEG), if present. */
  thumbnail?: Uint8Array
  /** Set when part of the data couldn't be read. */
  damaged: boolean
}

const TYPE_SIZE: Record<number, number> = {
  1: 1, // BYTE
  2: 1, // ASCII
  3: 2, // SHORT
  4: 4, // LONG
  5: 8, // RATIONAL
  6: 1, // SBYTE
  7: 1, // UNDEFINED
  8: 2, // SSHORT
  9: 4, // SLONG
  10: 8, // SRATIONAL
  11: 4, // FLOAT
  12: 8, // DOUBLE
  129: 1, // UTF-8 (EXIF 3.0)
}

const MAX_ENTRIES = 1000
const MAX_VALUE_BYTES = 1 << 20

export const TAG = {
  // IFD0
  ImageDescription: 0x010e,
  Make: 0x010f,
  Model: 0x0110,
  Software: 0x0131,
  DateTime: 0x0132,
  Artist: 0x013b,
  HostComputer: 0x013c,
  Copyright: 0x8298,
  ExifIFD: 0x8769,
  GPSIFD: 0x8825,
  XPTitle: 0x9c9b,
  XPComment: 0x9c9c,
  XPAuthor: 0x9c9d,
  XPKeywords: 0x9c9e,
  XPSubject: 0x9c9f,
  CameraSerialNumber: 0xc62f,
  // EXIF
  DateTimeOriginal: 0x9003,
  DateTimeDigitized: 0x9004,
  OffsetTimeOriginal: 0x9011,
  MakerNote: 0x927c,
  UserComment: 0x9286,
  PixelXDimension: 0xa002,
  PixelYDimension: 0xa003,
  ImageUniqueID: 0xa420,
  CameraOwnerName: 0xa430,
  BodySerialNumber: 0xa431,
  LensMake: 0xa433,
  LensModel: 0xa434,
  LensSerialNumber: 0xa435,
  // GPS
  GPSLatitudeRef: 0x0001,
  GPSLatitude: 0x0002,
  GPSLongitudeRef: 0x0003,
  GPSLongitude: 0x0004,
  GPSAltitudeRef: 0x0005,
  GPSAltitude: 0x0006,
  GPSTimeStamp: 0x0007,
  GPSSpeed: 0x000d,
  GPSImgDirection: 0x0011,
  GPSDateStamp: 0x001d,
  // IFD1
  ThumbnailOffset: 0x0201,
  ThumbnailLength: 0x0202,
} as const

/** Parse a TIFF/EXIF block (starting at the "II*\0" or "MM\0*" header). */
export function parseExif(tiff: Uint8Array): ExifData {
  const result: ExifData = { ifd0: new Map(), exif: new Map(), gps: new Map(), ifd1: new Map(), damaged: false }

  const order = String.fromCharCode(tiff[0] ?? 0, tiff[1] ?? 0)
  check(order === 'II' || order === 'MM', 'not a TIFF header')
  const little = order === 'II'
  check(u16(tiff, 2, little) === 42, 'bad TIFF magic')

  const visited = new Set<number>()
  const readIfd = (offset: number): { ifd: Ifd; next: number } => {
    check(!visited.has(offset), 'directory loop')
    visited.add(offset)
    const ifd: Ifd = new Map()
    const count = u16(tiff, offset, little)
    check(count <= MAX_ENTRIES, 'too many entries')
    for (let i = 0; i < count; i++) {
      const e = offset + 2 + i * 12
      const tag = u16(tiff, e, little)
      const type = u16(tiff, e + 2, little)
      const n = u32(tiff, e + 4, little)
      const size = TYPE_SIZE[type]
      if (!size) continue // unknown type: skip entry
      const total = size * n
      if (total > MAX_VALUE_BYTES) continue
      try {
        const data = total <= 4 ? slice(tiff, e + 8, total) : slice(tiff, u32(tiff, e + 8, little), total)
        ifd.set(tag, { tag, type, count: n, data, little })
      } catch {
        result.damaged = true
      }
    }
    const nextPos = offset + 2 + count * 12
    const next = nextPos + 4 <= tiff.length ? u32(tiff, nextPos, little) : 0
    return { ifd, next }
  }

  const safely = (fn: () => void) => {
    try {
      fn()
    } catch {
      result.damaged = true
    }
  }

  let ifd1Offset = 0
  safely(() => {
    const first = readIfd(u32(tiff, 4, little))
    result.ifd0 = first.ifd
    ifd1Offset = first.next
  })

  const exifPtr = result.ifd0.get(TAG.ExifIFD)
  if (exifPtr) safely(() => (result.exif = readIfd(numbers(exifPtr)[0]).ifd))

  const gpsPtr = result.ifd0.get(TAG.GPSIFD)
  if (gpsPtr) safely(() => (result.gps = readIfd(numbers(gpsPtr)[0]).ifd))

  if (ifd1Offset) {
    safely(() => {
      result.ifd1 = readIfd(ifd1Offset).ifd
      const off = result.ifd1.get(TAG.ThumbnailOffset)
      const len = result.ifd1.get(TAG.ThumbnailLength)
      if (off && len) {
        const start = numbers(off)[0]
        const length = numbers(len)[0]
        if (length > 0) result.thumbnail = slice(tiff, start, length)
      }
    })
  }

  return result
}

/** Numeric values of an entry (rationals become decimals). */
export function numbers(e: TiffEntry): number[] {
  const { data, little, type, count } = e
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const out: number[] = []
  const limit = Math.min(count, 64)
  for (let i = 0; i < limit; i++) {
    switch (type) {
      case 1:
      case 7:
        out.push(view.getUint8(i))
        break
      case 6:
        out.push(view.getInt8(i))
        break
      case 3:
        out.push(view.getUint16(i * 2, little))
        break
      case 8:
        out.push(view.getInt16(i * 2, little))
        break
      case 4:
        out.push(view.getUint32(i * 4, little))
        break
      case 9:
        out.push(view.getInt32(i * 4, little))
        break
      case 5: {
        const d = view.getUint32(i * 8 + 4, little)
        out.push(d === 0 ? NaN : view.getUint32(i * 8, little) / d)
        break
      }
      case 10: {
        const d = view.getInt32(i * 8 + 4, little)
        out.push(d === 0 ? NaN : view.getInt32(i * 8, little) / d)
        break
      }
      case 11:
        out.push(view.getFloat32(i * 4, little))
        break
      case 12:
        out.push(view.getFloat64(i * 8, little))
        break
      default:
        return out
    }
  }
  return out
}

/** Text value of an ASCII / UTF-8 / UNDEFINED entry. */
export function text(e: TiffEntry | undefined): string {
  if (!e) return ''
  const raw = e.type === 129 ? decode.utf8(e.data) : decode.latin1(e.data)
  return tidy(raw)
}

/** Windows "XP" tags are UTF-16LE stored as BYTE arrays. */
export function xpText(e: TiffEntry | undefined): string {
  if (!e) return ''
  return tidy(decode.utf16le(e.data))
}

/** EXIF UserComment: 8-byte charset prefix, then the text. */
export function userComment(e: TiffEntry | undefined): string {
  if (!e || e.data.length <= 8) return ''
  const prefix = decode.latin1(e.data.subarray(0, 8))
  const body = e.data.subarray(8)
  if (prefix.startsWith('UNICODE')) return tidy(e.little ? decode.utf16le(body) : decode.utf16be(body))
  return tidy(decode.utf8(body))
}

function tidy(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/\u0000[\s\S]*$/, '').replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').trim()
}
